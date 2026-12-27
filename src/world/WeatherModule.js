import * as THREE from 'three';
import { timeSystem } from '../systems/TimeSystem.js';
import { audioModule } from './AudioModule.js';

const WEATHER_STATES = {
  clear:    { rain: 0,    snow: 0,    fog: 0,    cloud: 0,    sunRed: 0    },
  overcast: { rain: 0,    snow: 0,    fog: 0.15, cloud: 0.55, sunRed: 0.35 },
  rain:     { rain: 0.75, snow: 0,    fog: 0.25, cloud: 0.7,  sunRed: 0.55 },
  storm:    { rain: 1.0,  snow: 0,    fog: 0.4,  cloud: 0.9,  sunRed: 0.8  },
  fog:      { rain: 0,    snow: 0,    fog: 0.85, cloud: 0.4,  sunRed: 0.55 },
  snow:     { rain: 0,    snow: 0.85, fog: 0.2,  cloud: 0.6,  sunRed: 0.45 }
};

export class WeatherModule {
  static tryAttach(scene) {
    if (!scene || !scene.isScene) return null;
    const prev = scene.userData?._weather;
    if (prev && !prev._disposed) return prev;
    try {
      const w = new WeatherModule(scene);
      scene.userData._weather = w;
      return w;
    } catch (e) {
      console.warn('[Weather] init failed', e);
      return null;
    }
  }

  constructor(scene) {
    this.scene = scene;
    this._disposed = false;
    this._rootEl = document.querySelector('.gs-root');

    this._cur = { rain: 0, snow: 0, fog: 0, cloud: 0, sunRed: 0 };
    this._target = { rain: 0, snow: 0, fog: 0, cloud: 0, sunRed: 0 };
    this._targetStateName = 'clear';

    this._lastTick = performance.now();
    this._lastMinute = -1;
    this._nextWeatherAt = 0;
    this._camera = null;

    this._rainSys = null;
    this._snowSys = null;
    this._rainSound = null;
    this._rainFilter = null;
    this._rainSoundGain = null;

    this._initRain();
    this._initSnow();
    this._publish();

    this._tick = this._tick.bind(this);
    this._rafId = requestAnimationFrame(this._tick);
  }

  _getBusBounds() {
    return this.scene.userData?._busBounds || null;
  }

  _isInsideBusBox(x, y, z, pad = 0.25) {
    const b = this._getBusBounds();
    if (b) {
      const maxY = b.maxY ?? 3.25;
      return (
        y < maxY &&
        x > b.minX - pad &&
        x < b.maxX + pad &&
        z > b.minZ - pad &&
        z < b.maxZ + pad
      );
    }
    if (this.scene.userData?._insideBus) {
      return y < 3.2 && Math.abs(x) < 2.2 && Math.abs(z) < 5.0;
    }
    return false;
  }

  _isCameraInsideBus() {
    if (this.scene.userData?._insideBus) return true;
    const b = this._getBusBounds();
    if (!b || !this._camera) return false;
    const p = this._camera.position;
    return (
      p.y < (b.maxY ?? 3.25) &&
      p.x > b.minX &&
      p.x < b.maxX &&
      p.z > b.minZ &&
      p.z < b.maxZ
    );
  }

  _initRain() {
    const count = 1000;
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 6);
    const lengths = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 32;
      const y = Math.random() * 16 + 1;
      const z = (Math.random() - 0.5) * 32;
      const len = 0.62 + Math.random() * 0.35;
      lengths[i] = len;

      positions[i * 6] = x;
      positions[i * 6 + 1] = y;
      positions[i * 6 + 2] = z;
      positions[i * 6 + 3] = x;
      positions[i * 6 + 4] = y - len;
      positions[i * 6 + 5] = z;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.LineBasicMaterial({
      color: '#b8d4e8',
      transparent: true,
      opacity: 0
    });

    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    lines.visible = false;
    lines.renderOrder = 5;

    this._rainSys = { lines, mat, positions, lengths, count, fallSpeed: 26 };
    this.scene.add(lines);
  }

  _updateRain(dt) {
    const sys = this._rainSys;
    if (!sys) return;

    const intensity = this._cur.rain;
    if (intensity < 0.01) {
      sys.lines.visible = false;
      return;
    }

    sys.lines.visible = true;
    sys.mat.opacity = 0.62 * Math.min(1, intensity * 1.3);

    this._ensureCamera();
    const cx = this._camera ? this._camera.position.x : 0;
    const cz = this._camera ? this._camera.position.z : 0;
    const busBox = this._getBusBounds();
    const legacyBus = Boolean(!busBox && this.scene.userData?._insideBus);

    let windX = -2.5 * intensity;
    let windZ = 0.4 * intensity;
    if (busBox?.riding) {
      // Rain streams diagonally past the bus windows along -X while driving
      windX = -(busBox.speedX || 15) * 0.65;
      windZ = 0.25 * intensity;
    } else if (legacyBus) {
      windX = 0;
      windZ = 12.0;
    }

    const fall = sys.fallSpeed * (0.7 + intensity * 0.5);
    const ddx = windX * dt;
    const ddy = fall * dt;
    const ddz = windZ * dt;
    const slantX = windX * 0.026;
    const slantZ = windZ * 0.026;

    const pos = sys.positions;
    const lens = sys.lengths;

    for (let i = 0; i < sys.count; i++) {
      const idx = i * 6;
      const len = lens[i];

      let x = pos[idx] + ddx;
      let y = pos[idx + 1] - ddy;
      let z = pos[idx + 2] + ddz;

      // Wrap around camera volume
      const dx = x - cx;
      if (dx > 16) x -= 32;
      else if (dx < -16) x += 32;

      const dz = z - cz;
      if (dz > 16) z -= 32;
      else if (dz < -16) z += 32;

      // Respawn drops that hit the ground OR hit the walkable bus roof/sides
      if (y < 0 || this._isInsideBusBox(x, y, z, 0.3) || this._isInsideBusBox(x + slantX, y - len, z + slantZ, 0.3)) {
        y = 15.5 + Math.random() * 4.5;
        x = (Math.random() - 0.5) * 32 + cx;
        z = (Math.random() - 0.5) * 32 + cz;
      }

      pos[idx] = x;
      pos[idx + 1] = y;
      pos[idx + 2] = z;
      pos[idx + 3] = x + slantX;
      pos[idx + 4] = y - len;
      pos[idx + 5] = z + slantZ;
    }

    sys.lines.geometry.attributes.position.needsUpdate = true;
  }

  _initSnow() {
    const count = 800;
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 32;
      positions[i * 3 + 1] = Math.random() * 16 + 1;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 32;
      phases[i] = Math.random() * Math.PI * 2;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    const gr = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.7)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 64, 64);
    const snowTex = new THREE.CanvasTexture(c);
    snowTex.colorSpace = THREE.SRGBColorSpace;

    const mat = new THREE.PointsMaterial({
      color: '#ffffff',
      size: 0.18,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      sizeAttenuation: true,
      map: snowTex,
      alphaTest: 0.1
    });

    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.visible = false;
    points.renderOrder = 5;

    this._snowSys = { points, mat, positions, phases, count, fallSpeed: 2.2 };
    this.scene.add(points);
  }

  _updateSnow(dt) {
    const sys = this._snowSys;
    if (!sys) return;

    const intensity = this._cur.snow;
    if (intensity < 0.01) {
      sys.points.visible = false;
      return;
    }

    sys.points.visible = true;
    sys.mat.opacity = 0.85 * Math.min(1, intensity * 1.3);

    this._ensureCamera();
    const cx = this._camera ? this._camera.position.x : 0;
    const cz = this._camera ? this._camera.position.z : 0;
    const busBox = this._getBusBounds();
    const legacyBus = Boolean(!busBox && this.scene.userData?._insideBus);

    const t = performance.now() / 1000;
    const pos = sys.positions;
    const phases = sys.phases;
    const fall = sys.fallSpeed * (0.8 + intensity * 0.4);
    const rideWindX = busBox?.riding ? -(busBox.speedX || 14) * 0.45 : 0;

    for (let i = 0; i < sys.count; i++) {
      const idx = i * 3;
      const phase = phases[i];

      let x = pos[idx] + (Math.sin(t * 1.5 + phase) * 0.6 + rideWindX) * dt;
      let y = pos[idx + 1] - fall * dt;
      let z = pos[idx + 2] + (legacyBus ? 9.0 : Math.cos(t * 1.2 + phase * 0.7) * 0.4) * dt;

      const dx = x - cx;
      if (dx > 16) x -= 32;
      else if (dx < -16) x += 32;

      const dz = z - cz;
      if (dz > 16) z -= 32;
      else if (dz < -16) z += 32;

      if (y < 0 || this._isInsideBusBox(x, y, z, 0.3)) {
        y = 15.5 + Math.random() * 4.5;
        x = (Math.random() - 0.5) * 32 + cx;
        z = (Math.random() - 0.5) * 32 + cz;
      }

      pos[idx] = x;
      pos[idx + 1] = y;
      pos[idx + 2] = z;
    }

    sys.points.geometry.attributes.position.needsUpdate = true;
  }

  _ensureRainSound() {
    if (this._rainSound) return;
    if (!audioModule.ctx) {
      try { audioModule._ensureCtx(); } catch {}
    }
    const ctx = audioModule.ctx;
    if (!ctx) return;
    try { audioModule._resume(); } catch {}

    const bufSize = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2400;
    filter.Q.value = 0.5;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    const master = audioModule.masterGain || ctx.destination;
    gain.connect(master);
    src.start();

    this._rainSound = src;
    this._rainFilter = filter;
    this._rainSoundGain = gain;
  }

  _updateRainSound(dt) {
    const intensity = this._cur.rain;
    if (intensity < 0.05) {
      if (this._rainSoundGain) this._rainSoundGain.gain.value = 0;
      return;
    }
    if (!this._rainSound) this._ensureRainSound();
    if (this._rainSoundGain) {
      const inside = this._isCameraInsideBus();
      const targetGain = 0.08 * intensity * (inside ? 0.38 : 1.0);
      const targetFreq = inside ? 950 : 2400;
      const k = Math.min(1, dt * 6);
      this._rainSoundGain.gain.value += (targetGain - this._rainSoundGain.gain.value) * k;
      if (this._rainFilter) {
        this._rainFilter.frequency.value += (targetFreq - this._rainFilter.frequency.value) * k;
      }
    }
  }

  _getMonth() {
    const d = timeSystem.getFormattedDate();
    if (d) {
      const parts = d.split('.');
      if (parts.length === 3) return parseInt(parts[1], 10) || 9;
    }
    return 9;
  }

  _getHour() {
    return timeSystem.getNormalizedDayTime() * 24;
  }

  _pickWeatherState() {
    const month = this._getMonth();
    const hour = this._getHour();
    const isWinter = month === 12 || month <= 2;
    const isAutumn = month >= 9 && month <= 11;
    const isSpring = month >= 3 && month <= 5;
    const isSummer = month >= 6 && month <= 8;
    const isMorning = hour >= 5 && hour < 10;

    let weights = { clear: 40, overcast: 25, rain: 15, fog: 5, storm: 5, snow: 0 };
    if (isWinter) weights = { clear: 20, overcast: 25, rain: 5, fog: 10, storm: 0, snow: 40 };
    else if (isAutumn) weights = { clear: 25, overcast: 30, rain: 25, fog: 15, storm: 5, snow: 0 };
    else if (isSpring) weights = { clear: 40, overcast: 20, rain: 20, fog: 10, storm: 10, snow: 0 };
    else if (isSummer) weights = { clear: 55, overcast: 15, rain: 15, fog: 5, storm: 10, snow: 0 };

    if (isMorning) {
      weights.fog += 15;
      weights.clear = Math.max(0, weights.clear - 10);
    }

    if (this._targetStateName !== 'clear') {
      weights[this._targetStateName] = Math.max(0, (weights[this._targetStateName] || 0) * 0.3);
    }

    const total = Object.values(weights).reduce((a, b) => a + b, 0);
    const roll = Math.random() * total;
    let acc = 0;
    for (const [state, w] of Object.entries(weights)) {
      acc += w;
      if (roll <= acc) return state;
    }
    return 'clear';
  }

  _rollWeather() {
    const state = this._pickWeatherState();
    const params = WEATHER_STATES[state] || WEATHER_STATES.clear;
    this._targetStateName = state;
    this._target = { ...params };
    this._nextWeatherAt = this._getHour() * 60 + 8 + Math.random() * 8;
  }

  _ensureCamera() {
    if (this._camera) return;
    this.scene.traverse((o) => {
      if (o.isCamera && !this._camera) this._camera = o;
    });
  }

  _publish() {
    if (!this.scene.userData) this.scene.userData = {};
    this.scene.userData._weatherParams = {
      rain: this._cur.rain,
      snow: this._cur.snow,
      fog: this._cur.fog,
      cloud: this._cur.cloud,
      sunRed: this._cur.sunRed
    };
  }

  _tick() {
    if (this._disposed) return;

    if (this._rootEl && !this._rootEl.isConnected) {
      this.dispose();
      return;
    }

    this._rafId = requestAnimationFrame(this._tick);

    const now = performance.now();
    if (
      document.hidden ||
      document.querySelector('.ed-root, .wi-root, #pause-overlay')
    ) {
      if (this._rainSoundGain && this._rainSoundGain.gain) {
        this._rainSoundGain.gain.value = 0;
      }
      this._lastTick = now;
      return;
    }

    const dt = Math.min((now - this._lastTick) / 1000, 0.05);
    this._lastTick = now;

    const minute = this._getHour() * 60;
    if (this._nextWeatherAt === 0) {
      this._nextWeatherAt = minute + 5;
      this._rollWeather();
    } else if (minute >= this._nextWeatherAt || (this._lastMinute >= 0 && minute < this._lastMinute)) {
      this._rollWeather();
    }
    this._lastMinute = minute;

    const lerpSpeed = 1 - Math.exp(-dt * 0.28);
    this._cur.rain += (this._target.rain - this._cur.rain) * lerpSpeed;
    this._cur.snow += (this._target.snow - this._cur.snow) * lerpSpeed;
    this._cur.fog += (this._target.fog - this._cur.fog) * lerpSpeed;
    this._cur.cloud += (this._target.cloud - this._cur.cloud) * lerpSpeed;
    this._cur.sunRed += (this._target.sunRed - this._cur.sunRed) * lerpSpeed;

    this._publish();
    this._updateRain(dt);
    this._updateSnow(dt);
    this._updateRainSound(dt);
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;

    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }

    if (this._rainSound) {
      try { this._rainSound.stop(); } catch {}
      try { this._rainSound.disconnect(); } catch {}
    }
    if (this._rainFilter) {
      try { this._rainFilter.disconnect(); } catch {}
    }
    if (this._rainSoundGain) {
      try { this._rainSoundGain.disconnect(); } catch {}
    }

    if (this._rainSys) {
      this.scene.remove(this._rainSys.lines);
      this._rainSys.lines.geometry.dispose();
      this._rainSys.mat.dispose();
    }
    if (this._snowSys) {
      this.scene.remove(this._snowSys.points);
      this._snowSys.points.geometry.dispose();
      if (this._snowSys.mat.map) this._snowSys.mat.map.dispose();
      this._snowSys.mat.dispose();
    }

    if (this.scene.userData?._weather === this) {
      delete this.scene.userData._weather;
      delete this.scene.userData._weatherParams;
    }
  }
}
