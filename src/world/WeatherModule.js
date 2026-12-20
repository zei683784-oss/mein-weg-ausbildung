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
    this._rainSoundGain = null;

    this._initRain();
    this._initSnow();
    this._publish();

    this._tick = this._tick.bind(this);
    this._rafId = requestAnimationFrame(this._tick);
  }

  _initRain() {
    const count = 1000;
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 6);

    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 32;
      const y = Math.random() * 16 + 1;
      const z = (Math.random() - 0.5) * 32;
      const len = 0.65 + Math.random() * 0.35;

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

    this._rainSys = { lines, mat, positions, count, fallSpeed: 26 };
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
    sys.mat.opacity = 0.65 * Math.min(1, intensity * 1.3);

    this._ensureCamera();
    const cx = this._camera ? this._camera.position.x : 0;
    const cz = this._camera ? this._camera.position.z : 0;
    const insideBus = Boolean(this.scene.userData?._insideBus);

    const pos = sys.positions;
    const windX = insideBus ? 0 : -2.5 * intensity;
    const windZ = insideBus ? 12.0 : 0.4 * intensity;
    const fall = sys.fallSpeed * (0.7 + intensity * 0.5);
    const ddx = windX * dt;
    const ddy = fall * dt;
    const ddz = windZ * dt;

    for (let i = 0; i < sys.count; i++) {
      const idx = i * 6;

      pos[idx] += ddx;
      pos[idx + 1] -= ddy;
      pos[idx + 2] += ddz;
      pos[idx + 3] += ddx;
      pos[idx + 4] -= ddy;
      pos[idx + 5] += ddz;

      if (pos[idx + 1] < 0) {
        const len = pos[idx + 1] - pos[idx + 4];
        const newY = 16 + Math.random() * 4;
        let newX = (Math.random() - 0.5) * 32 + cx;
        const newZ = (Math.random() - 0.5) * 32 + cz;
        // Keep every drop strictly outside the bus cabin windows
        if (insideBus && Math.abs(newX) < 2.4) {
          newX = newX >= 0 ? 2.4 + Math.random() * 10 : -2.4 - Math.random() * 10;
        }
        pos[idx] = newX;
        pos[idx + 1] = newY;
        pos[idx + 2] = newZ;
        pos[idx + 3] = newX;
        pos[idx + 4] = newY - len;
        pos[idx + 5] = newZ;
      }

      if (insideBus && Math.abs(pos[idx]) < 2.4 && Math.abs(pos[idx + 2]) < 5.0) {
        const shift = pos[idx] >= 0 ? 3.2 : -3.2;
        pos[idx] += shift;
        pos[idx + 3] += shift;
      }

      const dx = pos[idx] - cx;
      if (dx > 16) {
        pos[idx] -= 32;
        pos[idx + 3] -= 32;
      } else if (dx < -16) {
        pos[idx] += 32;
        pos[idx + 3] += 32;
      }

      const dz = pos[idx + 2] - cz;
      if (dz > 16) {
        pos[idx + 2] -= 32;
        pos[idx + 5] -= 32;
      } else if (dz < -16) {
        pos[idx + 2] += 32;
        pos[idx + 5] += 32;
      }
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
    const insideBus = Boolean(this.scene.userData?._insideBus);

    const t = performance.now() / 1000;
    const pos = sys.positions;
    const phases = sys.phases;
    const fall = sys.fallSpeed * (0.8 + intensity * 0.4);

    for (let i = 0; i < sys.count; i++) {
      const idx = i * 3;
      const phase = phases[i];

      pos[idx + 1] -= fall * dt;
      const drift = Math.sin(t * 1.5 + phase) * 0.6;
      pos[idx] += drift * dt;
      pos[idx + 2] += (insideBus ? 9.0 : Math.cos(t * 1.2 + phase * 0.7) * 0.4) * dt;

      if (pos[idx + 1] < 0) {
        pos[idx + 1] = 16 + Math.random() * 4;
        pos[idx] = (Math.random() - 0.5) * 32 + cx;
        pos[idx + 2] = (Math.random() - 0.5) * 32 + cz;
      }

      if (insideBus && Math.abs(pos[idx]) < 2.4 && Math.abs(pos[idx + 2]) < 5.0) {
        pos[idx] = pos[idx] >= 0 ? 2.8 + Math.random() * 6 : -2.8 - Math.random() * 6;
      }

      const dx = pos[idx] - cx;
      if (dx > 16) pos[idx] -= 32;
      else if (dx < -16) pos[idx] += 32;

      const dz = pos[idx + 2] - cz;
      if (dz > 16) pos[idx + 2] -= 32;
      else if (dz < -16) pos[idx + 2] += 32;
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
    this._rainSoundGain = gain;
  }

  _updateRainSound() {
    const intensity = this._cur.rain;
    if (intensity < 0.05) {
      if (this._rainSoundGain) this._rainSoundGain.gain.value = 0;
      return;
    }
    if (!this._rainSound) this._ensureRainSound();
    if (this._rainSoundGain) {
      const muffle = this.scene.userData?._insideBus ? 0.45 : 1;
      this._rainSoundGain.gain.value = 0.08 * intensity * muffle;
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

    const now = performance.now();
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
    this._updateRainSound();

    this._rafId = requestAnimationFrame(() => this._tick());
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
