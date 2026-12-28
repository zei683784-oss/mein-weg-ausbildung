import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { ausbildungSystem } from './AusbildungSystem.js';
import { getEffectiveSfxVolume } from './SettingsSystem.js';
import { getFridgeMeals, addFridgeMeals } from './LifeEconomyModule.js';
import {
  getRendererThermalConfig,
  isFullScreenUIOverlayOpen,
  shouldRenderFrame
} from './SmartThermalOptimizer.js';
import { getSharedAudioContext, resumeSharedAudioContext } from './AudioAndPhone.js';
import {
  playSnap,
  playSizzle,
  playSuccess,
  playError,
  spawnFloatingPop
} from './JuiceFeedbackSystem.js';

/* ============================================================================
 * KitchenCook3DMode.js
 * True 3D Interactive German WG Ceranfeld Stove Cooking (Replaces 2D Modal!):
 *  - Drag 1 finger to orbit around the Ceranfeld glass cooktop & cast-iron pan
 *  - Tap 3D Ingredient Bowls (left) to swap recipe (Pasta / Omelett / Pfanne)
 *  - Tap the physical 3D Rotary Stove Knob to ignite the red radiant burner
 *  - Watch 3D food pieces visibly brown from raw -> golden -> charred + 3D steam
 *    and a physical 3D analog Doneness Gauge beside the stove!
 *  - Tap the 3D Frying Pan to toss/flip food mid-air & regulate heat
 *  - Tap the glowing 3D Ceramic Plate (right) in the Green Zone to serve!
 *  - Uses class 'kc-backdrop' so SmartThermalOptimizer pauses background shadows.
 * ============================================================================ */

let activeCook3D = null;

const RECIPES = [
  {
    id: 'pasta',
    nameAr: 'باستا بيستو',
    shortDe: 'PASTA',
    speed: 22,
    sweetMin: 64,
    sweetMax: 84,
    rawColor: '#f5e6b3',
    cookedColor: '#d99b38',
    burntColor: '#1f1612',
    accentColor: '#22c55e',
    bowlColor: '#16a34a'
  },
  {
    id: 'omelet',
    nameAr: 'أومليت جبنة',
    shortDe: 'OMELETT',
    speed: 26,
    sweetMin: 68,
    sweetMax: 85,
    rawColor: '#fef08a',
    cookedColor: '#eab308',
    burntColor: '#291711',
    accentColor: '#f97316',
    bowlColor: '#eab308'
  },
  {
    id: 'pfanne',
    nameAr: 'دجاج وخضار',
    shortDe: 'PFANNE',
    speed: 30,
    sweetMin: 70,
    sweetMax: 86,
    rawColor: '#f3d1bf',
    cookedColor: '#b45309',
    burntColor: '#1c1412',
    accentColor: '#dc2626',
    bowlColor: '#ea580c'
  }
];

const _tmpCol = new THREE.Color();
const _rawCol = new THREE.Color();
const _cookedCol = new THREE.Color();
const _burntCol = new THREE.Color();

function injectCook3DStyles() {
  if (document.getElementById('azubi-kc3d-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-kc3d-styles';
  s.textContent = `
    .kc3d-root {
      position: fixed;
      inset: 0;
      z-index: 9757;
      background: #0d0c0b;
      overflow: hidden;
      pointer-events: auto !important;
      user-select: none;
      -webkit-user-select: none;
      touch-action: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .kc3d-canvas { position: absolute; inset: 0; z-index: 1; }
    .kc3d-canvas canvas { width: 100% !important; height: 100% !important; display: block; }

    .kc3d-top {
      position: absolute;
      top: calc(10px + env(safe-area-inset-top, 0px));
      left: calc(12px + env(safe-area-inset-left, 0px));
      right: calc(12px + env(safe-area-inset-right, 0px));
      z-index: 5;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      pointer-events: none;
    }
    .kc3d-pill {
      background: rgba(12, 10, 9, 0.86);
      border: 1px solid rgba(251, 146, 60, 0.5);
      border-radius: 12px;
      padding: 6px 12px;
      font-size: 0.76rem;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      pointer-events: auto;
      white-space: nowrap;
      max-width: min(68vw, 320px);
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .kc3d-btn {
      border: 1px solid rgba(148, 163, 184, 0.42);
      background: rgba(24, 24, 27, 0.90);
      color: #f8fafc;
      border-radius: 11px;
      padding: 7px 12px;
      font-size: 0.76rem;
      font-weight: 800;
      cursor: pointer;
      pointer-events: auto;
      touch-action: manipulation;
    }
    .kc3d-btn:active { transform: scale(0.95); }
    .kc3d-btn.danger {
      background: rgba(185, 28, 28, 0.84);
      border-color: rgba(248, 113, 113, 0.65);
    }
    .kc3d-btn.success {
      background: linear-gradient(135deg, #22c55e, #15803d);
      border-color: #86efac;
      color: #022c22;
      padding: 9px 15px;
      font-size: 0.81rem;
    }

    .kc3d-bottom {
      position: absolute;
      left: 50%;
      bottom: calc(14px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%);
      z-index: 5;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 7px;
      pointer-events: none;
      width: min(540px, 94vw);
    }
    .kc3d-hint {
      background: rgba(12, 10, 9, 0.88);
      border: 1.5px solid rgba(251, 146, 60, 0.62);
      border-radius: 999px;
      padding: 7px 15px;
      font-size: 0.77rem;
      font-weight: 800;
      text-align: center;
      box-shadow: 0 8px 22px rgba(0, 0, 0, 0.55);
    }
    .kc3d-hint.good { border-color: #4ade80; color: #86efac; }
    .kc3d-hint.burn { border-color: #ef4444; color: #fca5a5; }
    .kc3d-actions {
      display: none;
      gap: 8px;
      pointer-events: auto;
    }
    .kc3d-actions.show { display: inline-flex; }
  `;
  document.head.appendChild(s);
}

class KitchenCook3DSession {
  constructor({ onClose = () => {}, recipeIdx = null } = {}) {
    this.onClose = onClose;
    this._active = true;
    this._geos = [];
    this._mats = [];
    this._texs = [];

    this._recipeIdx =
      typeof recipeIdx === 'number' && recipeIdx >= 0 && recipeIdx < RECIPES.length
        ? recipeIdx
        : 0;
    this._state = 'ready'; // 'ready' | 'cooking' | 'served' | 'burnt'
    this._progress = 0; // 0..100
    this._flipAnim = 0;
    this._serveAnim = 0;
    this._burnerGlow = 0;

    // Smooth camera orbit
    this._yaw = 0.06;
    this._pitch = 0.56;
    this._dist = 1.28;
    this._targetYaw = 0.06;
    this._targetPitch = 0.56;
    this._targetDist = 1.28;
    this._lookAt = new THREE.Vector3(0.02, 0.14, 0.0);
    this._targetLookAt = new THREE.Vector3(0.02, 0.14, 0.0);

    this._interactables = [];
    this._bowlRefs = [];
    this._steamPuffs = [];
    this._foodPieces = [];

    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._clock = new THREE.Clock();

    this._audioCtx = null;
    this._sizzleSrc = null;
    this._sizzleGain = null;

    this._mount();
  }

  _g(geo) { this._geos.push(geo); return geo; }
  _m(opts) { const m = new THREE.MeshStandardMaterial(opts); this._mats.push(m); return m; }
  _bm(opts) { const m = new THREE.MeshBasicMaterial(opts); this._mats.push(m); return m; }

  _makeTex(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this._texs.push(t);
    return t;
  }

  _put(geo, mat, x, y, z, parent, rot = null) {
    const mesh = new THREE.Mesh(this._g(geo), mat);
    mesh.position.set(x, y, z);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(mesh);
    return mesh;
  }

  _tagHit(mesh, payload) {
    mesh.userData.hit = payload;
    this._interactables.push(mesh);
    return mesh;
  }

  _startSizzle() {
    try {
      const ctx = resumeSharedAudioContext?.() || getSharedAudioContext?.();
      if (!ctx || ctx.state === 'closed') return;
      this._audioCtx = ctx;

      const len = Math.floor(ctx.sampleRate * 1.5);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.24;

      this._sizzleSrc = ctx.createBufferSource();
      this._sizzleSrc.buffer = buf;
      this._sizzleSrc.loop = true;

      const volScale = getEffectiveSfxVolume();
      if (volScale <= 0.001) return;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.value = 1800;
      hp.Q.value = 0.7;

      this._sizzleGain = ctx.createGain();
      this._sizzleGain.gain.value = 0.048 * volScale;

      this._sizzleFilter = hp;
      this._sizzleSrc.connect(hp).connect(this._sizzleGain).connect(ctx.destination);
      this._sizzleSrc.start();
    } catch {
      // Ignore audio errors
    }
  }

  _stopSizzle() {
    if (this._sizzleSrc) {
      try { this._sizzleSrc.stop(); } catch { /* ignore */ }
      try { this._sizzleSrc.disconnect(); } catch { /* ignore */ }
      this._sizzleSrc = null;
    }
    if (this._sizzleFilter) {
      try { this._sizzleFilter.disconnect(); } catch { /* ignore */ }
      this._sizzleFilter = null;
    }
    if (this._sizzleGain) {
      try { this._sizzleGain.disconnect(); } catch { /* ignore */ }
      this._sizzleGain = null;
    }
  }

  _sfx(type) {
    if (type === 'knob') {
      playSnap();
      playSizzle();
    } else if (type === 'bowl') {
      playSnap();
    } else if (type === 'flip') {
      playSizzle();
    } else if (type === 'serve') {
      playSuccess();
    } else if (type === 'burn') {
      playError();
    }
  }

  _mount() {
    injectCook3DStyles();
    ausbildungSystem.ensure();

    this.root = document.createElement('div');
    // Includes 'kc-backdrop' so SmartThermalOptimizer pauses background shadows
    this.root.className = 'kc3d-root kc-backdrop';
    this.root.dir = 'rtl';
    this.root.innerHTML = `
      <div class="kc3d-canvas" id="kc3d-canvas"></div>

      <div class="kc3d-top">
        <div class="kc3d-pill">
          <span style="color:#fdba74;">🍳 مطبخ الغاز</span>
          <span>·</span>
          <span id="kc3d-meals"></span>
          <span>·</span>
          <span id="kc3d-recname" style="color:#fde047;"></span>
        </div>
        <button type="button" class="kc3d-btn danger" id="kc3d-exit">✕ خروج</button>
      </div>

      <div class="kc3d-bottom">
        <div class="kc3d-hint" id="kc3d-hint"></div>
        <div class="kc3d-actions" id="kc3d-actions">
          <button type="button" class="kc3d-btn success" id="kc3d-again">🔥 طبخ وجبة أخرى</button>
          <button type="button" class="kc3d-btn" id="kc3d-done-exit">✅ العودة للشقة</button>
        </div>
      </div>
    `;
    document.body.appendChild(this.root);

    this._init3D();
    this._bindEvents();
    this._syncRecipeVisuals();
    this._updateTopAndHint();

    this._clock.start();
    this._loop();
  }

  _init3D() {
    const wrap = this.root.querySelector('#kc3d-canvas');
    const w = Math.max(window.innerWidth, 320);
    const h = Math.max(window.innerHeight, 240);

    this._scene = new THREE.Scene();
    this._scene.background = new THREE.Color('#14110f');
    this._scene.fog = new THREE.Fog('#14110f', 2.8, 7.2);

    this._camera = new THREE.PerspectiveCamera(44, w / h, 0.04, 18);
    this._scene.add(this._camera);

    const thermalCfg = getRendererThermalConfig();
    this._renderer = new THREE.WebGLRenderer({
      antialias: thermalCfg.antialias,
      powerPreference: thermalCfg.powerPreference
    });
    this._renderer.setPixelRatio(thermalCfg.pixelRatio);
    this._renderer.setSize(w, h);
    this._renderer.outputColorSpace = THREE.SRGBColorSpace;
    this._renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this._renderer.toneMappingExposure = 1.06;
    wrap.appendChild(this._renderer.domElement);

    // Warm German WG Kitchen Under-Cabinet Lighting
    const amb = new THREE.AmbientLight('#fef3c7', 0.62);
    const hemi = new THREE.HemisphereLight('#fff7ed', '#292524', 0.58);
    const hoodLight = new THREE.DirectionalLight('#fff5db', 1.45);
    hoodLight.position.set(0.6, 2.2, 1.4);
    this._burnerPoint = new THREE.PointLight('#f97316', 0.0, 2.4, 1.8);
    this._burnerPoint.position.set(0, 0.14, 0.04);
    this._scene.add(amb, hemi, hoodLight, this._burnerPoint);

    this._buildKitchenCounter();
    this._buildCeranStoveAndKnob();
    this._buildFryingPanAndFood();
    this._buildIngredientBowls();
    this._buildServingPlateAndGauge();
  }

  _buildKitchenCounter() {
    // Warm German oak kitchen counter + white ceramic tiled backsplash
    const woodTex = this._makeTex(256, 256, (g, w, h) => {
      g.fillStyle = '#8b6343'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 32) {
        g.fillStyle = y % 64 === 0 ? 'rgba(255,235,205,0.08)' : 'rgba(40,20,5,0.12)';
        g.fillRect(0, y, w, 30);
        g.fillStyle = 'rgba(30,15,5,0.28)';
        g.fillRect(0, y + 30, w, 2);
      }
    });
    const tileTex = this._makeTex(256, 256, (g, w, h) => {
      g.fillStyle = '#e7e5e4'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#a8a29e'; g.lineWidth = 4;
      for (let y = 0; y <= h; y += 64) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
        const off = (y / 64) % 2 === 0 ? 0 : 64;
        for (let x = off; x <= w; x += 128) {
          g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 64); g.stroke();
        }
      }
    });

    this._put(new THREE.BoxGeometry(2.8, 0.08, 1.3), this._m({ map: woodTex, roughness: 0.65 }), 0, -0.04, 0, this._scene);
    this._put(new THREE.PlaneGeometry(3.2, 1.8), this._m({ map: tileTex, roughness: 0.42 }), 0, 0.85, -0.56, this._scene);
  }

  _buildCeranStoveAndKnob() {
    const mSteel = this._m({ color: '#94a3b8', roughness: 0.26, metalness: 0.82 });
    const mGlass = this._m({ color: '#09090b', roughness: 0.14, metalness: 0.35 });

    // Authentic German Stainless-Trimmed Ceranfeld Electric Cooktop
    this._put(new RoundedBoxGeometry(0.74, 0.022, 0.64, 2, 0.006), mSteel, 0, 0.011, -0.02, this._scene);
    this._put(new THREE.BoxGeometry(0.70, 0.024, 0.60), mGlass, 0, 0.012, -0.02, this._scene);

    // Secondary idle rear burner ring
    const mIdleRing = this._bm({ color: '#52525b', transparent: true, opacity: 0.55, side: THREE.DoubleSide });
    this._put(new THREE.RingGeometry(0.085, 0.095, 24), mIdleRing, -0.17, 0.026, -0.17, this._scene, [-Math.PI / 2, 0, 0]);
    this._put(new THREE.RingGeometry(0.075, 0.085, 24), mIdleRing, 0.18, 0.026, -0.16, this._scene, [-Math.PI / 2, 0, 0]);

    // Active Radiant Red Heating Element under the Frying Pan!
    this._coilMat = this._m({
      color: '#27272a',
      emissive: '#ef4444',
      emissiveIntensity: 0.0,
      roughness: 0.35
    });
    this._put(new THREE.CylinderGeometry(0.165, 0.165, 0.004, 28), this._coilMat, 0, 0.024, 0.04, this._scene);
    this._put(new THREE.RingGeometry(0.175, 0.184, 32), mIdleRing, 0, 0.026, 0.04, this._scene, [-Math.PI / 2, 0, 0]);

    // Physical 3D Rotary Stove Control Knob on Front-Right of Ceranfeld
    this._knobGroup = new THREE.Group();
    this._knobGroup.position.set(0.27, 0.026, 0.22);
    this._scene.add(this._knobGroup);

    this._knobLedMat = this._m({ color: '#f97316', emissive: '#f97316', emissiveIntensity: 0.8 });
    this._put(new THREE.CylinderGeometry(0.042, 0.046, 0.028, 20), mSteel, 0, 0.014, 0, this._knobGroup);
    this._knobDial = new THREE.Group();
    this._knobDial.position.y = 0.028;
    this._knobGroup.add(this._knobDial);
    this._put(new THREE.CylinderGeometry(0.036, 0.038, 0.024, 20), this._m({ color: '#18181b', roughness: 0.4 }), 0, 0.012, 0, this._knobDial);
    this._put(new THREE.BoxGeometry(0.008, 0.012, 0.030), this._knobLedMat, 0, 0.022, -0.012, this._knobDial);

    const knobLbl = this._makeTex(192, 64, (g, w, h) => {
      g.fillStyle = '#09090b'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#fb923c'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center';
      g.fillText('🔥 START', w / 2, 42);
    });
    this._put(new THREE.PlaneGeometry(0.13, 0.045), this._bm({ map: knobLbl }), 0.27, 0.026, 0.285, this._scene, [-Math.PI / 2, 0, 0]);

    const knobHit = this._put(new THREE.CylinderGeometry(0.085, 0.085, 0.12, 14), this._bm({ visible: false }), 0, 0.04, 0, this._knobGroup);
    this._tagHit(knobHit, { kind: 'knob' });
  }

  _buildFryingPanAndFood() {
    this._panHome = new THREE.Vector3(0, 0.032, 0.04);
    this._panGroup = new THREE.Group();
    this._panGroup.position.copy(this._panHome);
    this._scene.add(this._panGroup);

    const mIron = this._m({ color: '#1c1917', roughness: 0.44, metalness: 0.65 });
    const mCopper = this._m({ color: '#b45309', roughness: 0.32, metalness: 0.72 });
    const mHandle = this._m({ color: '#292524', roughness: 0.78 });

    // Lathe Cast-Iron Skillet profile (sloped rim + recessed interior!)
    const pts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.165, 0.0),
      new THREE.Vector2(0.195, 0.048),
      new THREE.Vector2(0.185, 0.052),
      new THREE.Vector2(0.156, 0.012),
      new THREE.Vector2(0.0, 0.012)
    ];
    this._put(new THREE.LatheGeometry(pts, 28), mIron, 0, 0, 0, this._panGroup);
    // Copper rivet collar + ergonomic wooden/rubber pan handle facing front-left
    this._put(new THREE.BoxGeometry(0.032, 0.018, 0.06), mCopper, 0, 0.042, 0.205, this._panGroup, [0.18, 0, 0]);
    this._put(new RoundedBoxGeometry(0.034, 0.024, 0.21, 2, 0.008), mHandle, 0, 0.062, 0.31, this._panGroup, [0.16, 0, 0]);

    // 3D Food Contents inside the pan
    this._foodGroup = new THREE.Group();
    this._foodGroup.position.y = 0.022;
    this._panGroup.add(this._foodGroup);

    this._foodMainMat = this._m({ color: '#f5e6b3', roughness: 0.58 });
    this._foodAccentMat = this._m({ color: '#22c55e', roughness: 0.62 });

    // Sizzling oil base disc
    this._put(new THREE.CylinderGeometry(0.145, 0.145, 0.008, 22), this._foodMainMat, 0, 0.004, 0, this._foodGroup);

    // 14 tactile 3D food chunks that jump mid-air when you flip the pan!
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2 + (i % 3) * 0.2;
      const rad = 0.028 + ((i * 37) % 10) * 0.010;
      const px = Math.cos(angle) * rad;
      const pz = Math.sin(angle) * rad;
      const isAccent = i % 3 === 0;
      const geo = isAccent
        ? new THREE.SphereGeometry(0.016, 8, 6)
        : new RoundedBoxGeometry(0.044, 0.018, 0.028, 2, 0.005);
      const mesh = this._put(geo, isAccent ? this._foodAccentMat : this._foodMainMat, px, 0.016, pz, this._foodGroup, [0, angle, 0]);
      this._foodPieces.push({ mesh, baseY: 0.016, phase: i * 0.7 });
    }

    // Rising 3D Steam Puffs
    this._steamMat = this._m({ color: '#ffffff', transparent: true, opacity: 0.0, depthWrite: false });
    for (let i = 0; i < 6; i++) {
      const puff = this._put(new THREE.SphereGeometry(0.026, 8, 7), this._steamMat, 0, 0.08, 0, this._panGroup);
      this._steamPuffs.push({ mesh: puff, offset: i / 6, ax: (i % 3 - 1) * 0.055, az: (Math.floor(i / 3) - 0.5) * 0.05 });
    }

    // Generous Pan Touch Hitbox (tap to flip/stir while cooking!)
    const panHit = this._put(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 16), this._bm({ visible: false }), 0, 0.06, 0.06, this._panGroup);
    this._tagHit(panHit, { kind: 'pan' });
  }

  _buildIngredientBowls() {
    // 3 tactile 3D Ingredient Bowls lined up on the left wooden counter
    const bowlZs = [-0.22, 0.03, 0.28];
    const mBowlOut = this._m({ color: '#f5f5f4', roughness: 0.24 });

    RECIPES.forEach((rec, idx) => {
      const grp = new THREE.Group();
      grp.position.set(-0.56, 0.0, bowlZs[idx]);
      this._scene.add(grp);

      const pts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.058, 0.0),
        new THREE.Vector2(0.085, 0.056),
        new THREE.Vector2(0.076, 0.058),
        new THREE.Vector2(0.052, 0.012),
        new THREE.Vector2(0.0, 0.012)
      ];
      this._put(new THREE.LatheGeometry(pts, 18), mBowlOut, 0, 0, 0, grp);
      this._put(new THREE.SphereGeometry(0.062, 12, 8), this._m({ color: rec.rawColor, roughness: 0.65 }), 0, 0.042, 0, grp);
      this._put(new THREE.SphereGeometry(0.022, 8, 6), this._m({ color: rec.accentColor, roughness: 0.6 }), 0.02, 0.078, 0.01, grp);

      // Selection ring under active recipe bowl
      const ringMat = this._bm({ color: '#fb923c', transparent: true, opacity: 0.0, side: THREE.DoubleSide });
      this._put(new THREE.RingGeometry(0.088, 0.104, 22), ringMat, 0, 0.004, 0, grp, [-Math.PI / 2, 0, 0]);

      // Small printed German label tag beside bowl
      const lblTex = this._makeTex(192, 64, (g, w, h) => {
        g.fillStyle = '#18181b'; g.fillRect(0, 0, w, h);
        g.strokeStyle = rec.bowlColor; g.lineWidth = 5; g.strokeRect(3, 3, w - 6, h - 6);
        g.fillStyle = '#ffffff'; g.font = 'bold 28px sans-serif'; g.textAlign = 'center';
        g.fillText(rec.shortDe, w / 2, 42);
      });
      this._put(new THREE.PlaneGeometry(0.14, 0.046), this._bm({ map: lblTex }), 0, 0.005, 0.108, grp, [-Math.PI / 2, 0, 0]);

      const hit = this._put(new THREE.CylinderGeometry(0.11, 0.11, 0.13, 12), this._bm({ visible: false }), 0, 0.05, 0, grp);
      this._tagHit(hit, { kind: 'bowl', idx });

      this._bowlRefs.push({ group: grp, ringMat });
    });
  }

  _buildServingPlateAndGauge() {
    // 1. White Porcelain Dinner Plate on the right counter (tap in Green Zone to serve!)
    this._plateGroup = new THREE.Group();
    this._plateGroup.position.set(0.58, 0.004, 0.12);
    this._scene.add(this._plateGroup);

    const mPlate = this._m({ color: '#f8fafc', roughness: 0.18, metalness: 0.05 });
    const platePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.11, 0.0),
      new THREE.Vector2(0.165, 0.022),
      new THREE.Vector2(0.158, 0.026),
      new THREE.Vector2(0.105, 0.008),
      new THREE.Vector2(0.0, 0.008)
    ];
    this._put(new THREE.LatheGeometry(platePts, 28), mPlate, 0, 0, 0, this._plateGroup);

    this._plateRingMat = this._bm({ color: '#4ade80', transparent: true, opacity: 0.0, side: THREE.DoubleSide });
    this._put(new THREE.RingGeometry(0.172, 0.194, 28), this._plateRingMat, 0, 0.004, 0, this._plateGroup, [-Math.PI / 2, 0, 0]);

    const serveTex = this._makeTex(256, 64, (g, w, h) => {
      g.fillStyle = '#052e16'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#4ade80'; g.lineWidth = 4; g.strokeRect(3, 3, w - 6, h - 6);
      g.fillStyle = '#86efac'; g.font = 'bold 28px sans-serif'; g.textAlign = 'center';
      g.fillText('🍽️ SERVIEREN', w / 2, 42);
    });
    this._put(new THREE.PlaneGeometry(0.20, 0.052), this._bm({ map: serveTex }), 0, 0.005, 0.21, this._plateGroup, [-Math.PI / 2, 0, 0]);

    const plateHit = this._put(new THREE.CylinderGeometry(0.20, 0.20, 0.14, 16), this._bm({ visible: false }), 0, 0.05, 0, this._plateGroup);
    this._tagHit(plateHit, { kind: 'plate' });

    // 2. Physical 3D Analog Kitchen Doneness Gauge standing behind-right of the Ceranfeld!
    const gauge = new THREE.Group();
    gauge.position.set(0.55, 0.18, -0.26);
    gauge.rotation.y = -0.35;
    this._scene.add(gauge);

    const mChrome = this._m({ color: '#cbd5e1', roughness: 0.24, metalness: 0.85 });
    this._put(new THREE.CylinderGeometry(0.05, 0.065, 0.02, 16), mChrome, 0, -0.17, 0, gauge);
    this._put(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 10), mChrome, 0, -0.11, 0, gauge);
    this._put(new THREE.CylinderGeometry(0.145, 0.145, 0.036, 28), mChrome, 0, 0, 0, gauge, [Math.PI / 2, 0, 0]);

    this._gaugeCanvas = document.createElement('canvas');
    this._gaugeCanvas.width = 256;
    this._gaugeCanvas.height = 256;
    this._gaugeTex = new THREE.CanvasTexture(this._gaugeCanvas);
    this._gaugeTex.colorSpace = THREE.SRGBColorSpace;
    this._texs.push(this._gaugeTex);

    this._put(new THREE.CircleGeometry(0.132, 28), this._bm({ map: this._gaugeTex }), 0, 0, 0.020, gauge);

    // Physical 3D rotating gauge needle
    this._needlePivot = new THREE.Group();
    this._needlePivot.position.set(0, 0, 0.025);
    gauge.add(this._needlePivot);
    this._put(new THREE.BoxGeometry(0.010, 0.105, 0.006), this._m({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 0.6 }), 0, 0.044, 0, this._needlePivot);
    this._put(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 12), this._m({ color: '#0f172a', roughness: 0.3 }), 0, 0, 0, this._needlePivot, [Math.PI / 2, 0, 0]);
  }

  _redrawGaugeFace() {
    if (!this._gaugeCanvas || !this._gaugeTex) return;
    const rec = RECIPES[this._recipeIdx];
    const g = this._gaugeCanvas.getContext('2d');
    const cx = 128, cy = 128, r = 104;

    g.clearRect(0, 0, 256, 256);
    g.fillStyle = '#0f172a';
    g.beginPath(); g.arc(cx, cy, 124, 0, Math.PI * 2); g.fill();

    // Arc spans from -210 deg to +30 deg (240 deg total sweep)
    const startA = Math.PI * 0.83;
    const sweep = Math.PI * 1.34;
    const toRad = (pct) => startA + (pct / 100) * sweep;

    // Blue-Amber Raw/Warming Zone
    g.lineWidth = 22;
    g.strokeStyle = '#f59e0b';
    g.beginPath(); g.arc(cx, cy, r, toRad(0), toRad(rec.sweetMin)); g.stroke();

    // Bright Green Chef Golden Zone!
    g.strokeStyle = '#22c55e';
    g.beginPath(); g.arc(cx, cy, r, toRad(rec.sweetMin), toRad(rec.sweetMax)); g.stroke();

    // Red Burn Zone
    g.strokeStyle = '#ef4444';
    g.beginPath(); g.arc(cx, cy, r, toRad(rec.sweetMax), toRad(100)); g.stroke();

    g.fillStyle = '#f8fafc';
    g.font = 'bold 24px sans-serif';
    g.textAlign = 'center';
    g.fillText('HITZE', cx, 186);
    g.fillStyle = '#4ade80';
    g.font = 'bold 20px sans-serif';
    g.fillText('PERFEKT', cx, 214);

    this._gaugeTex.needsUpdate = true;
  }

  _syncRecipeVisuals() {
    const rec = RECIPES[this._recipeIdx];
    this._bowlRefs.forEach((b, i) => {
      b.ringMat.opacity = i === this._recipeIdx ? 0.92 : 0.0;
    });
    this._foodAccentMat.color.set(rec.accentColor);
    this._updateFoodColor();
    this._redrawGaugeFace();
  }

  _updateFoodColor() {
    const rec = RECIPES[this._recipeIdx];
    _rawCol.set(rec.rawColor);
    _cookedCol.set(rec.cookedColor);
    _burntCol.set(rec.burntColor);

    const midSweet = (rec.sweetMin + rec.sweetMax) * 0.5;
    if (this._progress <= midSweet) {
      const f = Math.max(0, Math.min(1, this._progress / midSweet));
      _tmpCol.copy(_rawCol).lerp(_cookedCol, f);
    } else {
      const f = Math.max(0, Math.min(1, (this._progress - midSweet) / (100 - midSweet)));
      _tmpCol.copy(_cookedCol).lerp(_burntCol, f);
    }
    this._foodMainMat.color.copy(_tmpCol);
  }

  _updateTopAndHint(customMsg = '', mode = '') {
    const meals = getFridgeMeals();
    const rec = RECIPES[this._recipeIdx];
    const mEl = this.root.querySelector('#kc3d-meals');
    const rEl = this.root.querySelector('#kc3d-recname');
    const hEl = this.root.querySelector('#kc3d-hint');
    const actEl = this.root.querySelector('#kc3d-actions');

    if (mEl) {
      mEl.innerHTML = `الثلاجة: <strong style="color:${meals > 0 ? '#4ade80' : '#f87171'};">${meals} 🥘</strong>`;
    }
    if (rEl) rEl.textContent = rec.nameAr;

    if (hEl) {
      hEl.classList.remove('good', 'burn');
      if (mode) hEl.classList.add(mode);

      if (customMsg) {
        hEl.textContent = customMsg;
      } else if (this._state === 'ready') {
        hEl.textContent = meals > 0
          ? '1️⃣ اختر وعاء المكونات (يسار) ثم اضغط مفتاح الغاز (🔥 START)'
          : '🧊 الثلاجة فاضية — اشترِ وجبات من سوبرماركت EDEKA أولاً!';
      } else if (this._state === 'cooking') {
        hEl.textContent = '2️⃣ اضغط المقلاة للتقليب — واضغط الصحن (يمين) فور وصول العقرب للأخضر!';
      }
    }

    actEl?.classList.toggle('show', this._state === 'served' || this._state === 'burnt');
  }

  _startCooking() {
    if (this._state !== 'ready') return;
    if (getFridgeMeals() <= 0) {
      this._sfx('burn');
      this._updateTopAndHint('🧊 لا توجد وجبات بالثلاجة — تسوّق من EDEKA أولاً!', 'burn');
      return;
    }

    addFridgeMeals(-1);
    this._state = 'cooking';
    this._progress = 0;
    this._sfx('knob');
    this._startSizzle();
    eventBus.emit('hud:refresh');
    this._updateTopAndHint();
  }

  _finishCooking(burnt = false) {
    if (this._state !== 'cooking') return;
    this._stopSizzle();

    const rec = RECIPES[this._recipeIdx];
    const p = gameState.state.player;
    const needs = p.needs || {};
    const c = ausbildungSystem.ensure();

    let msg = '';
    let mode = '';

    if (burnt || this._progress >= 97) {
      this._state = 'burnt';
      this._sfx('burn');
      spawnFloatingPop('🔥 احترقت! -6 مزاج', { tone: 'err', y: 112 });
      needs.mood = Math.max(0, (needs.mood ?? 75) - 6);
      msg = '🔥 احترقت الوجبة بالمقلاة! انتبه لعقرب الحرارة بالمرة الجاية.';
      mode = 'burn';
    } else {
      this._state = 'served';
      this._serveAnim = 1.0;
      this._sfx('serve');
      // Visually transfer the 3D food into the ceramic plate!
      this._plateGroup.add(this._foodGroup);
      this._foodGroup.position.set(0, 0.016, 0);

      if (this._progress >= rec.sweetMin && this._progress <= rec.sweetMax) {
        needs.hunger = Math.min(100, (needs.hunger ?? 70) + 55);
        needs.energy = Math.min(100, (needs.energy ?? 75) + 20);
        needs.mood = Math.min(100, (needs.mood ?? 75) + 14);
        needs.stress = Math.max(0, (needs.stress ?? 15) - 8);
        c.xp += 10;
        if (gameState.state.meta) gameState.state.meta.ausbildungXp = c.xp;
        spawnFloatingPop('👨‍🍳 +55 شبع · +14 مزاج · +10 XP', { tone: 'ok', y: 108 });
        msg = '👨‍🍳 وجبة شيف بالمنطقة الخضراء! (+55 شبع · +20 طاقة · +14 مزاج · +10 XP)';
        mode = 'good';
      } else if (this._progress < rec.sweetMin) {
        needs.hunger = Math.min(100, (needs.hunger ?? 70) + 28);
        needs.energy = Math.min(100, (needs.energy ?? 75) + 8);
        spawnFloatingPop('🍽️ +28 شبع', { tone: 'info', y: 108 });
        msg = '🍽️ استوت نص استواء (+28 شبع · +8 طاقة)';
      } else {
        needs.hunger = Math.min(100, (needs.hunger ?? 70) + 36);
        needs.energy = Math.min(100, (needs.energy ?? 75) + 10);
        spawnFloatingPop('🍳 +36 شبع', { tone: 'info', y: 108 });
        msg = '🍳 تحمّصت شوي زيادة بس طيبة (+36 شبع · +10 طاقة)';
      }
    }

    timeSystem.advanceMinutes(18);
    eventBus.emit('hud:refresh');
    eventBus.emit('ui:toast', msg);
    this._updateTopAndHint(msg, mode);
  }

  _resetForAnotherMeal() {
    this._state = 'ready';
    this._progress = 0;
    this._flipAnim = 0;
    this._serveAnim = 0;
    this._panGroup.add(this._foodGroup);
    this._foodGroup.position.set(0, 0.022, 0);
    this._syncRecipeVisuals();
    this._updateTopAndHint();
  }

  _handleHit(hit) {
    if (!hit) return;

    if (hit.kind === 'bowl' && this._state === 'ready') {
      this._recipeIdx = hit.idx;
      this._sfx('bowl');
      this._syncRecipeVisuals();
      this._updateTopAndHint();
    } else if (hit.kind === 'knob' && this._state === 'ready') {
      this._startCooking();
    } else if (hit.kind === 'pan' && this._state === 'cooking') {
      this._flipAnim = 1.0;
      this._progress = Math.max(0, this._progress - 6.5);
      this._sfx('flip');
    } else if (hit.kind === 'plate' && this._state === 'cooking') {
      if (this._progress < 20) {
        this._sfx('knob');
        this._updateTopAndHint('⏳ ما زالت الوجبة نيئة — انتظر حتى تدخل المنطقة الخضراء!', '');
        return;
      }
      this._finishCooking(false);
    }
  }

  _bindEvents() {
    const dom = this._renderer.domElement;
    let pointerDown = false;
    let downX = 0, downY = 0, lastX = 0, lastY = 0;
    let moved = false;

    const onDown = (e) => {
      pointerDown = true;
      moved = false;
      downX = lastX = e.clientX;
      downY = lastY = e.clientY;
    };

    const onMove = (e) => {
      if (!pointerDown) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 10) moved = true;
      if (moved) {
        this._targetYaw = THREE.MathUtils.clamp(this._targetYaw - dx * 0.0055, -0.62, 0.62);
        this._targetPitch = THREE.MathUtils.clamp(this._targetPitch + dy * 0.005, 0.24, 0.92);
      }
    };

    const onUp = (e) => {
      if (!pointerDown) return;
      pointerDown = false;
      if (moved) return;

      const rect = dom.getBoundingClientRect();
      this._ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this._ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this._raycaster.setFromCamera(this._ndc, this._camera);

      const hits = this._raycaster.intersectObjects(this._interactables, false);
      if (hits.length > 0) this._handleHit(hits[0].object?.userData?.hit);
    };

    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);

    const onExit = () => this.destroy();
    const onAgain = () => this._resetForAnotherMeal();
    const onResize = () => {
      if (!this._renderer || !this._camera) return;
      const w = Math.max(window.innerWidth, 320);
      const h = Math.max(window.innerHeight, 240);
      this._camera.aspect = w / h;
      this._camera.updateProjectionMatrix();
      this._renderer.setSize(w, h);
    };

    this.root.querySelector('#kc3d-exit')?.addEventListener('click', onExit);
    this.root.querySelector('#kc3d-done-exit')?.addEventListener('click', onExit);
    this.root.querySelector('#kc3d-again')?.addEventListener('click', onAgain);
    window.addEventListener('resize', onResize);

    this._unbind = () => {
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('resize', onResize);
    };
  }

  _loop() {
    if (!this._active) return;
    this._rafId = requestAnimationFrame(() => this._loop());
    const now = performance.now();
    if (document.hidden || isFullScreenUIOverlayOpen(this.root)) {
      if (this._sizzleGain && this._audioCtx) {
        this._sizzleGain.gain.setTargetAtTime(0.0001, this._audioCtx.currentTime, 0.08);
      }
      this._clock.getDelta();
      this._lastRenderTime = 0;
      return;
    }
    if (this._sizzleGain && this._audioCtx) {
      this._sizzleGain.gain.setTargetAtTime(0.048 * getEffectiveSfxVolume(), this._audioCtx.currentTime, 0.12);
    }
    if (!shouldRenderFrame(this._lastRenderTime || 0, now)) return;
    this._lastRenderTime = now;

    const dt = Math.min(this._clock.getDelta(), 0.05);
    const t = this._clock.elapsedTime;
    const rec = RECIPES[this._recipeIdx];

    // 1. Smooth Camera Orbit
    const lf = Math.min(1, dt * 8.0);
    this._yaw += (this._targetYaw - this._yaw) * lf;
    this._pitch += (this._targetPitch - this._pitch) * lf;
    this._dist += (this._targetDist - this._dist) * lf;
    this._lookAt.lerp(this._targetLookAt, lf);

    const cx = this._lookAt.x + Math.sin(this._yaw) * Math.cos(this._pitch) * this._dist;
    const cy = this._lookAt.y + Math.sin(this._pitch) * this._dist;
    const cz = this._lookAt.z + Math.cos(this._yaw) * Math.cos(this._pitch) * this._dist;
    this._camera.position.set(cx, cy, cz);
    this._camera.lookAt(this._lookAt);

    // 2. Cooking Heat Simulation
    if (this._state === 'cooking') {
      this._progress = Math.min(100, this._progress + rec.speed * dt);
      this._updateFoodColor();
      if (this._progress >= 100) this._finishCooking(true);
    }

    // 3. Radiant Red Ceranfeld Burner & Rotary Knob Angle
    const targetGlow = this._state === 'cooking' ? 1.0 : 0.0;
    this._burnerGlow += (targetGlow - this._burnerGlow) * Math.min(1, dt * 4.5);
    this._coilMat.emissiveIntensity = this._burnerGlow * (1.85 + Math.sin(t * 7) * 0.2);
    this._burnerPoint.intensity = this._burnerGlow * 2.2;

    const targetKnobAngle = this._state === 'cooking' ? -1.9 : 0.0;
    this._knobDial.rotation.y += (targetKnobAngle - this._knobDial.rotation.y) * Math.min(1, dt * 10);
    this._knobLedMat.emissiveIntensity = this._state === 'ready' ? 0.6 + Math.sin(t * 5) * 0.5 : 1.6;

    // 4. Physical 3D Pan Toss / Serve Tilt Animation
    if (this._flipAnim > 0) {
      this._flipAnim = Math.max(0, this._flipAnim - dt * 3.4);
      const arc = Math.sin(this._flipAnim * Math.PI);
      this._panGroup.position.set(this._panHome.x, this._panHome.y + arc * 0.095, this._panHome.z);
      this._panGroup.rotation.x = -arc * 0.34;
      for (let i = 0; i < this._foodPieces.length; i++) {
        const fp = this._foodPieces[i];
        fp.mesh.position.y = fp.baseY + arc * (0.09 + (i % 3) * 0.025);
        fp.mesh.rotation.x = arc * 2.4;
      }
    } else if (this._serveAnim > 0) {
      this._serveAnim = Math.max(0, this._serveAnim - dt * 2.4);
      const arc = Math.sin(this._serveAnim * Math.PI);
      this._panGroup.position.set(this._panHome.x + arc * 0.28, this._panHome.y + arc * 0.14, this._panHome.z + arc * 0.06);
      this._panGroup.rotation.z = -arc * 0.55;
    } else {
      this._panGroup.position.copy(this._panHome);
      this._panGroup.rotation.set(0, 0, 0);
      // Subtle sizzling food vibration while hot
      if (this._state === 'cooking') {
        for (let i = 0; i < this._foodPieces.length; i++) {
          const fp = this._foodPieces[i];
          fp.mesh.position.y = fp.baseY + Math.abs(Math.sin(t * 16 + fp.phase)) * 0.004;
        }
      }
    }

    // 5. Rising 3D Steam Puffs
    this._steamMat.opacity = this._state === 'cooking' ? 0.36 : 0.0;
    if (this._state === 'cooking') {
      for (let i = 0; i < this._steamPuffs.length; i++) {
        const sp = this._steamPuffs[i];
        const cyc = (t * 0.72 + sp.offset) % 1.0;
        sp.mesh.position.set(sp.ax + Math.sin(t * 2 + i) * 0.018, 0.05 + cyc * 0.28, sp.az);
        sp.mesh.scale.setScalar(0.55 + cyc * 1.15);
      }
    }

    // 6. 3D Analog Gauge Needle & Glowing Plate Sweet-Spot Cue
    // Needle sweeps from +120 deg (left, 0%) to -120 deg (right, 100%)
    const needleAngle = (Math.PI * 0.67) - (this._progress / 100) * (Math.PI * 1.34);
    this._needlePivot.rotation.z = needleAngle;

    const inSweet = this._state === 'cooking' && this._progress >= rec.sweetMin && this._progress <= rec.sweetMax;
    if (this._plateRingMat) {
      if (inSweet) {
        this._plateRingMat.color.set('#4ade80');
        this._plateRingMat.opacity = 0.65 + Math.sin(t * 10) * 0.32;
      } else if (this._state === 'cooking') {
        this._plateRingMat.color.set('#fbbf24');
        this._plateRingMat.opacity = 0.25;
      } else {
        this._plateRingMat.opacity = 0.0;
      }
    }

    this._renderer.render(this._scene, this._camera);
  }

  destroy() {
    if (!this._active) return;
    this._active = false;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this._state === 'cooking' && this._progress < 20) {
      addFridgeMeals(1);
      eventBus.emit('ui:toast', '🧊 تم إلغاء الطبخ وإعادة الوجبة إلى الثلاجة');
      eventBus.emit('hud:refresh');
    }
    this._unbind?.();
    this._stopSizzle();
    this._audioCtx = null;
    this._geos.forEach((g) => g?.dispose?.());
    this._mats.forEach((m) => m?.dispose?.());
    this._texs.forEach((t) => t?.dispose?.());
    if (this._renderer) {
      this._renderer.dispose();
      this._renderer.forceContextLoss();
      this._renderer = null;
    }
    this.root?.remove();
    if (activeCook3D === this) activeCook3D = null;
    this.onClose?.();
  }
}

export function closeKitchenCook3D() {
  if (activeCook3D) {
    activeCook3D.destroy();
    activeCook3D = null;
  }
}

export function openKitchenCook3D(opts = {}) {
  closeKitchenCook3D();
  activeCook3D = new KitchenCook3DSession(opts);
  return activeCook3D;
}
