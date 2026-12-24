import * as THREE from 'three';
import { timeSystem } from '../systems/TimeSystem.js';
import { eventBus } from '../core/EventBus.js';
import { StreetClutterModule } from './StreetClutterModule.js';
import { WeatherModule } from './WeatherModule.js';

const HOUR_KEYS = [
  { h: 0,    top: '#050914', hor: '#0e1a33', sun: '#93b0e0', sunI: 0.35, hs: '#2e3c5c', hg: '#14161d', hi: 0.35, fogN: 24, fogF: 72, fogD: 0.014, night: 1.00 },
  { h: 4.5,  top: '#050914', hor: '#0e1a33', sun: '#93b0e0', sunI: 0.35, hs: '#2e3c5c', hg: '#14161d', hi: 0.35, fogN: 24, fogF: 72, fogD: 0.014, night: 1.00 },
  { h: 5.6,  top: '#1f2e54', hor: '#8c5a62', sun: '#e0a57c', sunI: 0.55, hs: '#686b86', hg: '#282530', hi: 0.48, fogN: 20, fogF: 64, fogD: 0.016, night: 0.80 },
  { h: 6.8,  top: '#446aa4', hor: '#f2b886', sun: '#ffc788', sunI: 0.92, hs: '#afc0d8', hg: '#49423c', hi: 0.72, fogN: 24, fogF: 74, fogD: 0.012, night: 0.30 },
  { h: 8.5,  top: '#4b86cc', hor: '#d9ecfb', sun: '#fff1cc', sunI: 1.22, hs: '#cfe1f5', hg: '#5b564d', hi: 0.90, fogN: 30, fogF: 88, fogD: 0.0085, night: 0.02 },
  { h: 12.5, top: '#3574c9', hor: '#cce3f8', sun: '#fffaf0', sunI: 1.38, hs: '#deecfc', hg: '#6c685d', hi: 1.02, fogN: 34, fogF: 94, fogD: 0.0072, night: 0.00 },
  { h: 16.2, top: '#4a7cbd', hor: '#edd9bc', sun: '#ffe3b0', sunI: 1.22, hs: '#d3dceb', hg: '#625a50', hi: 0.92, fogN: 30, fogF: 88, fogD: 0.0088, night: 0.02 },
  { h: 18.4, top: '#5a4d84', hor: '#f59c5b', sun: '#ff9e4a', sunI: 0.96, hs: '#c9b0ba', hg: '#4f403b', hi: 0.74, fogN: 24, fogF: 76, fogD: 0.0115, night: 0.24 },
  { h: 19.8, top: '#2f275a', hor: '#c96f5d', sun: '#e58a5e', sunI: 0.62, hs: '#7d6e8c', hg: '#372e30', hi: 0.50, fogN: 20, fogF: 68, fogD: 0.0135, night: 0.62 },
  { h: 21.0, top: '#0a0f22', hor: '#1a1e3d', sun: '#93b0e0', sunI: 0.35, hs: '#2e3c5c', hg: '#14161d', hi: 0.35, fogN: 24, fogF: 72, fogD: 0.014, night: 0.95 },
  { h: 24.0, top: '#050914', hor: '#0e1a33', sun: '#93b0e0', sunI: 0.35, hs: '#2e3c5c', hg: '#14161d', hi: 0.35, fogN: 24, fogF: 72, fogD: 0.014, night: 1.00 }
];

// Reusable scratch colors/vectors — zero per-frame allocations!
const _tmpA = new THREE.Color();
const _tmpB = new THREE.Color();
const _kTop = new THREE.Color();
const _kHor = new THREE.Color();
const _kSun = new THREE.Color();
const _kHs = new THREE.Color();
const _kHg = new THREE.Color();
const _kOutTop = new THREE.Color();
const _kOutHor = new THREE.Color();
const _cloudCol = new THREE.Color('#8895a8');
const _tmpDir = new THREE.Vector3();
const _tmpK = {
  top: _kTop,
  hor: _kHor,
  sunCol: _kSun,
  sunI: 1,
  hemiSky: _kHs,
  hemiGround: _kHg,
  hemiI: 1,
  fogNear: 28,
  fogFar: 86,
  fogDensity: 0.008,
  night: 0
};

function makeRng(seed) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function lerpColorInto(out, hexA, hexB, t) {
  _tmpA.set(hexA);
  _tmpB.set(hexB);
  return out.copy(_tmpA).lerp(_tmpB, t);
}

function lerpKeysInto(hour, out) {
  let a = HOUR_KEYS[0];
  let b = HOUR_KEYS[HOUR_KEYS.length - 1];
  for (let i = 0; i < HOUR_KEYS.length - 1; i++) {
    if (hour >= HOUR_KEYS[i].h && hour <= HOUR_KEYS[i + 1].h) {
      a = HOUR_KEYS[i];
      b = HOUR_KEYS[i + 1];
      break;
    }
  }
  const span = Math.max(0.0001, b.h - a.h);
  const t = THREE.MathUtils.clamp((hour - a.h) / span, 0, 1);

  lerpColorInto(out.top, a.top, b.top, t);
  lerpColorInto(out.hor, a.hor, b.hor, t);
  lerpColorInto(out.sunCol, a.sun, b.sun, t);
  lerpColorInto(out.hemiSky, a.hs, b.hs, t);
  lerpColorInto(out.hemiGround, a.hg, b.hg, t);
  out.sunI = THREE.MathUtils.lerp(a.sunI, b.sunI, t);
  out.hemiI = THREE.MathUtils.lerp(a.hi, b.hi, t);
  out.fogNear = THREE.MathUtils.lerp(a.fogN, b.fogN, t);
  out.fogFar = THREE.MathUtils.lerp(a.fogF, b.fogF, t);
  out.fogDensity = THREE.MathUtils.lerp(a.fogD, b.fogD, t);
  out.night = THREE.MathUtils.lerp(a.night, b.night, t);
  return out;
}

export class AtmosphereModule {
  constructor(scene) {
    this.scene = scene;
    window.__atmosphere = this;

    this._disposed = false;
    this._lastUpdate = 0;
    this._lastClockText = '';
    this._clutterTried = false;
    this._weatherTried = false;

    this._rootEl = document.querySelector('.gs-root');
    this._sunLight = null;
    this._hemiLight = null;
    this._windowMats = [];
    this._lampBulbMats = [];
    this._lampLights = [];

    this._glassDay = new THREE.Color();
    this._cGlassBase = new THREE.Color('#46607c');
    this._cDayBody = new THREE.Color('#b6b2a8');
    this._cNightBody = new THREE.Color('#0a0f1c');
    this._cDayRoof = new THREE.Color('#9a5a45');
    this._cNightRoof = new THREE.Color('#0d111b');
    this._cCloudTint = new THREE.Color('#8c95a3');

    this._collectLights();
    this._collectMaterials();
    this._buildSky();
    this._buildSunMoon();
    this._buildStars();
    this._buildSkyline();
    this._buildLampLights();

    this.scene.background = null;
    this._applyTime();

    this._unsubTime = eventBus.on('time:tick', () => {
      if (!this._disposed && !document.hidden) {
        this._updateStreetClock();
      }
    });

    this._tick = this._tick.bind(this);
    this._rafId = requestAnimationFrame(this._tick);
  }

  static tryAttach(scene) {
    if (!scene || !scene.isScene) return null;
    const prev = scene.userData?._atmosphere;
    if (prev && !prev._disposed) return prev;
    const fog = scene.fog;
    if (!fog || (!fog.isFogExp2 && fog.far < 50)) return null;
    try {
      const atm = new AtmosphereModule(scene);
      scene.userData._atmosphere = atm;
      return atm;
    } catch (e) {
      console.warn('[Atmosphere] init failed', e);
      return null;
    }
  }

  _collectLights() {
    this.scene.traverse((o) => {
      if (o.isDirectionalLight && !this._sunLight) this._sunLight = o;
      if (o.isHemisphereLight && !this._hemiLight) this._hemiLight = o;
    });
  }

  _collectMaterials() {
    const winSet = new Set();
    const bulbSet = new Set();
    this.scene.traverse((o) => {
      if (!o.isMesh || !o.material || !o.material.isMeshStandardMaterial) return;
      const m = o.material;
      const emHex = m.emissive ? m.emissive.getHex() : 0;
      const ei = typeof m.emissiveIntensity === 'number' ? m.emissiveIntensity : 0;
      const v2Win = emHex === 0xf59e0b && Math.abs(ei - 0.85) < 0.1;
      const legacyWin = emHex === 0xfacc15 && ei > 0.5;
      if (v2Win || legacyWin) winSet.add(m);
      else if (emHex === 0xfde047) bulbSet.add(m);
    });

    this._windowMats = [...winSet].map((m) => {
      if (!m.userData._nightColor) {
        m.userData._nightColor = m.color.clone();
      }
      if (typeof m.userData._baseEmissiveI !== 'number') {
        m.userData._baseEmissiveI = m.emissiveIntensity || 0.85;
      }
      return m;
    });
    this._lampBulbMats = [...bulbSet];
  }

  _buildSky() {
    const geo = new THREE.SphereGeometry(88, 24, 16);
    this._skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color('#3574c9') },
        horizonColor: { value: new THREE.Color('#cce3f8') },
        bottomColor: { value: new THREE.Color('#7d8898') }
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 bottomColor;
        varying vec3 vPos;
        void main() {
          float h = normalize(vPos).y;
          vec3 col;
          if (h >= 0.0) {
            col = mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.55));
          } else {
            col = mix(horizonColor, bottomColor, pow(clamp(-h, 0.0, 1.0), 0.6));
          }
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `
    });
    this._skyMesh = new THREE.Mesh(geo, this._skyMat);
    this._skyMesh.renderOrder = -1000;
    this._skyMesh.frustumCulled = false;
    this.scene.add(this._skyMesh);
  }

  _makeGlowTexture(inner, outer) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    g.addColorStop(0, inner);
    g.addColorStop(0.45, outer);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  _buildSunMoon() {
    const sunTex = this._makeGlowTexture('rgba(255,250,230,1)', 'rgba(255,210,130,0.75)');
    const moonTex = this._makeGlowTexture('rgba(235,240,255,1)', 'rgba(170,195,235,0.55)');

    this._sunSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: sunTex,
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.95
      })
    );
    this._sunSprite.scale.set(16, 16, 1);
    this._sunSprite.position.set(40, 40, 20);
    this.scene.add(this._sunSprite);

    this._moonSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: moonTex,
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
        opacity: 0
      })
    );
    this._moonSprite.scale.set(9, 9, 1);
    this._moonSprite.position.set(-30, 35, -20);
    this.scene.add(this._moonSprite);
  }

  _buildStars() {
    const count = 420;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.08 + Math.random() * 0.88);
      const r = 82;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: '#e6ecf5',
      size: 0.6,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false
    });
    this._stars = new THREE.Points(geo, mat);
    this._stars.frustumCulled = false;
    this._stars.visible = false;
    this.scene.add(this._stars);
  }

  /* Distant German skyline ring pushed out to 68..80m so it never cuts across the road */
  _buildSkyline() {
    const rng = makeRng(77);
    const candidates = [];
    const totalAngles = 54;

    for (let i = 0; i < totalAngles; i++) {
      const a = (i / totalAngles) * Math.PI * 2 + (rng() - 0.5) * 0.06;
      const r = 68 + rng() * 12;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (Math.abs(z) < 16) continue;
      candidates.push({
        a, x, z,
        w: 9 + rng() * 7,
        d: 9 + rng() * 7,
        h: 12 + rng() * 12,
        roofH: 3 + rng() * 3,
        hue: 0.09 + rng() * 0.05,
        sat: 0.08 + rng() * 0.1,
        lig: 0.78 + rng() * 0.2,
        roofLig: 0.8 + rng() * 0.2
      });
    }

    const N = candidates.length;
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const roofGeo = new THREE.ConeGeometry(1, 1, 4, 1);
    roofGeo.rotateY(Math.PI / 4);

    this._skyBodyMat = new THREE.MeshBasicMaterial({ color: '#b6b2a8' });
    this._skyRoofMat = new THREE.MeshBasicMaterial({ color: '#9a5a45' });

    const bodies = new THREE.InstancedMesh(boxGeo, this._skyBodyMat, N);
    const roofs = new THREE.InstancedMesh(roofGeo, this._skyRoofMat, N);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const bottom = -8;

    candidates.forEach((b, i) => {
      dummy.position.set(b.x, bottom + (b.h - bottom) / 2, b.z);
      dummy.rotation.set(0, -b.a, 0);
      dummy.scale.set(b.w, b.h - bottom, b.d);
      dummy.updateMatrix();
      bodies.setMatrixAt(i, dummy.matrix);
      bodies.setColorAt(i, tint.setHSL(b.hue, b.sat, b.lig));

      dummy.position.set(b.x, b.h + b.roofH / 2, b.z);
      dummy.rotation.set(0, -b.a, 0);
      dummy.scale.set((b.w * 1.04) / 1.4142, b.roofH, (b.d * 1.04) / 1.4142);
      dummy.updateMatrix();
      roofs.setMatrixAt(i, dummy.matrix);
      roofs.setColorAt(i, tint.setHSL(0, 0, b.roofLig));
    });

    bodies.instanceMatrix.needsUpdate = true;
    roofs.instanceMatrix.needsUpdate = true;
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    if (roofs.instanceColor) roofs.instanceColor.needsUpdate = true;
    bodies.frustumCulled = false;
    roofs.frustumCulled = false;

    this._skyline = new THREE.Group();
    this._skyline.name = 'distant-skyline';
    this._skyline.add(bodies, roofs);
    this.scene.add(this._skyline);
  }

  _buildLampLights() {
    // Lean mobile light budget: max 2 warm accent PointLights (ground pools illuminate all poles)
    const xs = [-9, 10.6];
    for (const x of xs) {
      const l = new THREE.PointLight('#ffdca0', 0, 20, 1.5);
      l.position.set(x, 4.45, 1.35);
      this.scene.add(l);
      this._lampLights.push(l);
    }
  }

  _applyTime() {
    if (this._disposed) return;

    const hour = timeSystem.getNormalizedDayTime() * 24;
    const k = lerpKeysInto(hour, _tmpK);

    const w = this.scene.userData?._weatherParams;
    const wCloud = w?.cloud || 0;
    const wSunRed = w?.sunRed || 0;
    const wFog = w?.fog || 0;

    _kOutTop.copy(k.top);
    _kOutHor.copy(k.hor);
    if (wCloud > 0.01) {
      _kOutTop.lerp(_cloudCol, wCloud * 0.75);
      _kOutHor.lerp(_cloudCol, wCloud * 0.5);
    }

    if (this._skyMat) {
      this._skyMat.uniforms.topColor.value.copy(_kOutTop);
      this._skyMat.uniforms.horizonColor.value.copy(_kOutHor);
      this._skyMat.uniforms.bottomColor.value.copy(_kOutHor).multiplyScalar(0.55);
    }

    if (this.scene.fog) {
      this.scene.fog.color.copy(_kOutHor);
      if (this.scene.fog.isFogExp2) {
        this.scene.fog.density = Math.min(0.042, k.fogDensity * (1 + wFog * 1.45));
      } else {
        const fogFar = k.fogFar * (1 - wFog * 0.68);
        const fogNear = k.fogNear * (1 - wFog * 0.35);
        this.scene.fog.near = Math.max(4, fogNear);
        this.scene.fog.far = Math.max(24, fogFar);
      }
    }

    const sunPhase = ((hour - 6) / 12) * Math.PI;
    const elev = Math.sin(sunPhase);
    const azim = Math.cos(sunPhase);

    if (this._sunLight) {
      this._sunLight.color.copy(k.sunCol);
      this._sunLight.intensity = k.sunI * (1 - wSunRed * 0.8);

      if (elev > 0.06) {
        _tmpDir.set(azim * 0.8, Math.max(elev, 0.18), 0.42).normalize();
      } else if (elev > -0.25) {
        _tmpDir.set(azim * 0.8, 0.22, 0.42).normalize();
      } else {
        _tmpDir.set(-azim * 0.55, 0.75, 0.35).normalize();
      }
      this._sunLight.position.copy(_tmpDir).multiplyScalar(60);
    }

    if (this._hemiLight) {
      this._hemiLight.color.copy(k.hemiSky);
      this._hemiLight.groundColor.copy(k.hemiGround);
      this._hemiLight.intensity = k.hemiI * (1 - wSunRed * 0.4);
    }

    if (this._sunSprite) {
      _tmpDir.set(azim * 0.85, elev, 0.35).normalize();
      this._sunSprite.position.copy(_tmpDir).multiplyScalar(78);
      const dayVis = THREE.MathUtils.smoothstep(elev, -0.22, 0.02);
      const wf = Math.max(0, 1 - wCloud * 0.9 - wSunRed * 0.5);
      const op = 0.95 * dayVis * wf;
      this._sunSprite.material.opacity = op;
      this._sunSprite.visible = op > 0.02;
    }

    if (this._moonSprite) {
      _tmpDir.set(-azim * 0.6, Math.max(0.35, -elev * 0.8), -0.4).normalize();
      this._moonSprite.position.copy(_tmpDir).multiplyScalar(78);
      const moonVis = THREE.MathUtils.smoothstep(k.night, 0.35, 0.85);
      const wf = Math.max(0, 1 - wCloud * 0.85);
      const op = 0.9 * moonVis * wf;
      this._moonSprite.material.opacity = op;
      this._moonSprite.visible = op > 0.02;
    }

    if (this._stars) {
      const so = THREE.MathUtils.smoothstep(k.night, 0.45, 0.9) * 0.9;
      const wf = Math.max(0, 1 - wCloud);
      const op = so * wf;
      this._stars.material.opacity = op;
      this._stars.visible = op > 0.02;
    }

    const night = k.night;

    this._glassDay.copy(_kOutHor).lerp(this._cGlassBase, 0.5);
    for (let i = 0; i < this._windowMats.length; i++) {
      const m = this._windowMats[i];
      m.color.copy(this._glassDay).lerp(m.userData._nightColor, night);
      m.emissiveIntensity = (m.userData._baseEmissiveI || 0.85) * night;
    }

    if (this._skyline) {
      this._skyline.visible = !this.scene.userData?._insideBus;
    }

    if (this._skyBodyMat && this._skyRoofMat) {
      this._skyBodyMat.color.copy(this._cDayBody).lerp(this._cNightBody, night);
      this._skyRoofMat.color.copy(this._cDayRoof).lerp(this._cNightRoof, night);
      if (wCloud > 0.01) {
        this._skyBodyMat.color.lerp(this._cCloudTint, wCloud * 0.35 * (1 - night));
        this._skyRoofMat.color.lerp(this._cCloudTint, wCloud * 0.25 * (1 - night));
      }
    }

    for (let i = 0; i < this._lampBulbMats.length; i++) {
      this._lampBulbMats[i].emissiveIntensity = 0.15 + 1.9 * night;
    }
    for (let i = 0; i < this._lampLights.length; i++) {
      this._lampLights[i].intensity = 1.95 * night;
    }
  }

  _updateStreetClock() {
    const root = this._rootEl;
    if (!root || !root.isConnected) return;
    const gsClock = root.querySelector('#gs-clock');
    if (!gsClock) return;
    const txt = `🕒 ${timeSystem.getFormattedTime()}`;
    if (txt !== this._lastClockText) {
      this._lastClockText = txt;
      gsClock.textContent = txt;
    }
  }

  _tick() {
    if (this._disposed) return;
    this._rafId = requestAnimationFrame(this._tick);

    if (document.hidden || document.querySelector('.ed-root')) return;

    if (!this._clutterTried) {
      this._clutterTried = true;
      try {
        StreetClutterModule.attach(this.scene);
      } catch (e) {
        console.warn('[Atmosphere] StreetClutter attach failed', e);
      }
    }

    if (!this._weatherTried) {
      this._weatherTried = true;
      try {
        WeatherModule.tryAttach(this.scene);
      } catch (e) {
        console.warn('[Atmosphere] Weather attach failed', e);
      }
    }

    const now = performance.now();
    if (now - this._lastUpdate > 120) {
      this._lastUpdate = now;
      if (this._rootEl && !this._rootEl.isConnected) {
        this.dispose();
        return;
      }
      this._applyTime();
      this._updateStreetClock();
    }
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    if (window.__atmosphere === this) window.__atmosphere = null;

    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this._unsubTime) {
      this._unsubTime();
      this._unsubTime = null;
    }

    const disposeObj = (obj) => {
      if (!obj) return;
      this.scene.remove(obj);
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m.map) m.map.dispose();
          m.dispose();
        }
      }
    };

    disposeObj(this._skyMesh);
    disposeObj(this._sunSprite);
    disposeObj(this._moonSprite);
    disposeObj(this._stars);

    if (this._skyline) {
      this._skyline.children.forEach((c) => {
        if (c.geometry) c.geometry.dispose();
        if (c.material) c.material.dispose();
        if (c.dispose) c.dispose();
      });
      this.scene.remove(this._skyline);
      this._skyline = null;
    }

    for (const l of this._lampLights) this.scene.remove(l);
    this._lampLights = [];
    this._windowMats = [];
    this._lampBulbMats = [];

    if (this.scene.userData?._atmosphere === this) {
      delete this.scene.userData._atmosphere;
    }
  }
}
