import * as THREE from 'three';
import {
  createPlasterTexture,
  createWoodTexture
} from '../assets/ProceduralTextures.js';
import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { i18n } from '../systems/I18nSystem.js';

/* ==================================================================== */
/*  Dimensions (Treppenhaus: 1. OG -> EG, zwei Läufe + Zwischenpodest)   */
/* ==================================================================== */

const HALF_W = 1.2;               // x: -1.2 .. +1.2
const EYE = 1.62;
const STEP_RISE = 0.175;
const STEP_RUN = 0.27;
const STEPS_PER_FLIGHT = 8;
const FLIGHT_RISE = STEP_RISE * STEPS_PER_FLIGHT; // 1.4
const FLIGHT_RUN = STEP_RUN * STEPS_PER_FLIGHT;   // 2.16
const FLIGHT_LEN = Math.hypot(FLIGHT_RISE, FLIGHT_RUN); // ~2.574
const SLOPE = Math.atan2(FLIGHT_RISE, FLIGHT_RUN);      // ~0.575 rad

const TOP_Z = 2.2;                // edge where stairs begin (top landing)
const MID_Z0 = TOP_Z - FLIGHT_RUN;    // 0.04
const MID_DEPTH = 1.0;
const MID_Z1 = MID_Z0 - MID_DEPTH;    // -0.96
const BOT_Z0 = MID_Z1 - FLIGHT_RUN;   // -3.12
const GROUND_Y = -2 * FLIGHT_RISE;    // -2.8
const CORRIDOR_END_Z = -5.15;         // wall with building entrance door
const TOP_WALL_Z = 3.7;               // wall behind apartment door
const CEIL_H = 2.8;

function floorYAt(z) {
  if (z >= TOP_Z) return 0;
  if (z >= MID_Z0) return -FLIGHT_RISE * ((TOP_Z - z) / FLIGHT_RUN);
  if (z >= MID_Z1) return -FLIGHT_RISE;
  if (z >= BOT_Z0) return -FLIGHT_RISE - FLIGHT_RISE * ((MID_Z1 - z) / FLIGHT_RUN);
  return GROUND_Y;
}

/* ==================================================================== */

export class StairwellScene {
  constructor(options = {}) {
    this.onBackToApartment = options.onBackToApartment || (() => {});
    this.onReachStreet = options.onReachStreet || (() => {});

    this._active = true;
    this._textures = [];
    this._lamps = [];

    this._playerPos = new THREE.Vector3(0, 0, 2.8);
    this._yaw = 0;        // looking toward -Z (down the stairs)
    this._pitch = -0.16;
    this._walkBob = 0;

    this._joyPointerId = null;
    this._lookPointerId = null;
    this._joyOrigin = { x: 0, y: 0 };
    this._joyVec = { x: 0, y: 0 };
    this._lastLook = { x: 0, y: 0 };
    this._keys = {};
    this._currentInteract = null;

    this._audioCtx = null;
    this._clock = new THREE.Clock();
    this._rafId = null;

    this._lastFloor = '';
    this._lastClock = '';

    this._mount();
  }

  /* ------------------------------------------------------------------ */
  /*  i18n helpers                                                       */
  /* ------------------------------------------------------------------ */

  _lang() {
    const sample = String(i18n.t('creation.title') || '');
    if (/[\u0600-\u06FF]/.test(sample)) return 'ar';
    const raw = String(
      i18n.lang ||
      i18n.currentLang ||
      document.documentElement.lang ||
      gameState.state.settings?.language ||
      'ar'
    ).toLowerCase();
    if (raw.startsWith('ar') || document.documentElement.dir === 'rtl') return 'ar';
    if (raw.startsWith('de')) return 'de';
    return 'en';
  }

  _tr(ar, de, en) {
    const l = this._lang();
    return l === 'de' ? de : l === 'en' ? en : ar;
  }

  /* ------------------------------------------------------------------ */
  /*  Lightweight WebAudio SFX                                           */
  /* ------------------------------------------------------------------ */

  _sfx(type) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!this._audioCtx) this._audioCtx = new Ctx();
      if (this._audioCtx.state === 'suspended') this._audioCtx.resume();
      const ctx = this._audioCtx;
      const now = ctx.currentTime;

      if (type === 'door') {
        const len = Math.floor(ctx.sampleRate * 0.45);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filt = ctx.createBiquadFilter();
        filt.type = 'bandpass';
        filt.frequency.value = 1600;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.07, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        src.connect(filt).connect(g).connect(ctx.destination);
        src.start(now);
      } else if (type === 'step') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(120, now);
        osc.frequency.exponentialRampToValueAtTime(70, now + 0.07);
        g.gain.setValueAtTime(0.045, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
        osc.connect(g).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.1);
      }
    } catch {
      // Ignore audio errors
    }
  }

  /* ------------------------------------------------------------------ */
  /*  DOM & Styles                                                       */
  /* ------------------------------------------------------------------ */

  _injectStyles() {
    document.getElementById('st-stair-styles')?.remove();
    const s = document.createElement('style');
    s.id = 'st-stair-styles';
    s.textContent = `
      .st-root {
        position: fixed; inset: 0; z-index: 9500;
        background: #0b0e13; overflow: hidden;
        pointer-events: auto !important;
        user-select: none; -webkit-user-select: none;
        touch-action: none;
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
        color: #f8fafc;
      }
      .st-root * { box-sizing: border-box; }
      .st-canvas-wrap { position: absolute; inset: 0; z-index: 1; }
      .st-canvas-wrap canvas { width: 100% !important; height: 100% !important; display: block; }

      .st-hud-top {
        position: absolute; top: calc(10px + env(safe-area-inset-top, 0px));
        left: 12px; right: 12px; z-index: 5;
        display: flex; justify-content: space-between; align-items: flex-start; gap: 10px;
        pointer-events: none;
      }
      .st-chip {
        background: rgba(15, 23, 42, 0.82);
        border: 1px solid rgba(148, 163, 184, 0.28);
        backdrop-filter: blur(10px);
        padding: 7px 12px; border-radius: 12px;
        font-size: 0.78rem; font-weight: 700;
        display: flex; align-items: center; gap: 8px;
        pointer-events: auto;
      }
      .st-objective {
        background: rgba(15, 23, 42, 0.86);
        border: 1px solid rgba(56, 189, 248, 0.4);
        backdrop-filter: blur(10px);
        padding: 7px 14px; border-radius: 999px;
        font-size: 0.8rem; font-weight: 700; color: #e0f2fe;
        text-align: center; max-width: 55%;
      }
      .st-back-btn {
        background: rgba(30, 41, 59, 0.88);
        border: 1px solid rgba(148, 163, 184, 0.32);
        color: #f8fafc; padding: 7px 12px; border-radius: 10px;
        font-size: 0.76rem; font-weight: 700; cursor: pointer;
        pointer-events: auto !important;
      }
      .st-crosshair {
        position: absolute; top: 50%; left: 50%;
        width: 7px; height: 7px; margin: -3.5px 0 0 -3.5px;
        border-radius: 50%; background: rgba(255, 255, 255, 0.8);
        box-shadow: 0 0 6px rgba(0, 0, 0, 0.6);
        z-index: 4; pointer-events: none;
      }
      .st-toast {
        position: absolute; top: calc(58px + env(safe-area-inset-top, 0px));
        left: 50%; transform: translateX(-50%);
        z-index: 9;
        background: rgba(15, 23, 42, 0.92);
        border: 1px solid rgba(56, 189, 248, 0.5);
        color: #f8fafc; padding: 8px 16px; border-radius: 999px;
        font-size: 0.82rem; font-weight: 700;
        opacity: 0; transition: opacity 0.25s ease;
        pointer-events: none; white-space: nowrap;
      }
      .st-toast.show { opacity: 1; }

      .st-joy-zone {
        position: absolute; left: 18px;
        bottom: calc(18px + env(safe-area-inset-bottom, 0px));
        width: 118px; height: 118px; border-radius: 50%;
        background: rgba(15, 23, 42, 0.42);
        border: 2px solid rgba(255, 255, 255, 0.2);
        z-index: 6; display: flex; align-items: center; justify-content: center;
        pointer-events: auto !important; touch-action: none;
      }
      .st-joy-knob {
        width: 48px; height: 48px; border-radius: 50%;
        background: radial-gradient(circle at 35% 35%, #7dd3fc, #0284c7);
        border: 2px solid rgba(255, 255, 255, 0.7);
        box-shadow: 0 4px 14px rgba(2, 132, 199, 0.45);
        pointer-events: none; transform: translate(0, 0);
      }

      .st-action-wrap {
        position: absolute; right: 18px;
        bottom: calc(26px + env(safe-area-inset-bottom, 0px));
        z-index: 6; display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
        pointer-events: none;
      }
      .st-interact-btn {
        display: none;
        background: linear-gradient(135deg, #38bdf8, #0284c7);
        color: #020617;
        border: 2px solid rgba(255, 255, 255, 0.65);
        padding: 12px 18px; border-radius: 14px;
        font-size: 0.88rem; font-weight: 800;
        box-shadow: 0 8px 24px rgba(14, 165, 233, 0.45);
        cursor: pointer; pointer-events: auto !important;
        animation: stPulse 1.4s infinite;
      }
      .st-interact-btn.visible { display: inline-flex; align-items: center; gap: 7px; }
      @keyframes stPulse {
        0%, 100% { transform: scale(1); }
        50% { transform: scale(1.04); }
      }
    `;
    document.head.appendChild(s);
  }

  _mount() {
    this._injectStyles();
    const isRtl = this._lang() === 'ar';
    const objText = this._tr(
      '🚪 انزل الدرج واخرج من باب العمارة (Haus Nr. 14)',
      '🚪 Treppenhaus — hinunter zur Haustür (EG)',
      '🚪 Stairwell — go down to the building entrance (EG)'
    );

    this.root = document.createElement('div');
    this.root.className = 'st-root';
    this.root.innerHTML = `
      <div class="st-canvas-wrap" id="st-canvas-wrap"></div>
      <div class="st-crosshair"></div>

      <div class="st-hud-top" dir="${isRtl ? 'rtl' : 'ltr'}">
        <div class="st-chip">
          <span>🏢 <span id="st-floor">1. OG</span></span>
          <span>·</span>
          <span>🕒 <span id="st-clock">${timeSystem.getFormattedTime()}</span></span>
        </div>
        <div class="st-objective">${objText}</div>
        <button type="button" class="st-back-btn" id="st-back-btn">
          🏠 ${this._tr('رجوع للشقة', 'Zur Wohnung', 'Apartment')}
        </button>
      </div>

      <div class="st-toast" id="st-toast"></div>

      <div class="st-joy-zone" id="st-joy-zone">
        <div class="st-joy-knob" id="st-joy-knob"></div>
      </div>

      <div class="st-action-wrap">
        <button type="button" class="st-interact-btn" id="st-interact-btn"></button>
      </div>
    `;
    document.body.appendChild(this.root);

    this._init3D();
    this._bindControls();

    setTimeout(() => {
      this._toast(this._tr('🚪 خرجت من الشقة — انزل الدرج للطابق الأرضي (EG)', '🚪 Wohnung verlassen — Treppe hinunter ins EG', '🚪 Left apartment — take the stairs down to EG'));
    }, 500);

    this._clock.start();
    this._loop();
  }

  _toast(msg) {
    const el = this.root?.querySelector('#st-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  /* ------------------------------------------------------------------ */
  /*  Textures                                                           */
  /* ------------------------------------------------------------------ */

  _trackTex(t) {
    if (t) this._textures.push(t);
    return t;
  }

  _canvasTex(w, h, draw, repX = 1, repY = 1) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    if (repX > 1 || repY > 1) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repX, repY);
    }
    const maxAniso = this._renderer?.capabilities?.getMaxAnisotropy?.() || 1;
    t.anisotropy = Math.min(4, maxAniso);
    return this._trackTex(t);
  }

  /* ------------------------------------------------------------------ */
  /*  3D Init                                                            */
  /* ------------------------------------------------------------------ */

  _init3D() {
    const wrap = this.root.querySelector('#st-canvas-wrap');
    const w = Math.max(window.innerWidth, 320);
    const h = Math.max(window.innerHeight, 240);

    this._scene = new THREE.Scene();
    this._scene.background = new THREE.Color('#0d1016');
    this._scene.fog = new THREE.Fog('#0d1016', 10, 26);

    this._camera = new THREE.PerspectiveCamera(64, w / h, 0.08, 45);
    this._camera.rotation.order = 'YXZ';

    this._renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this._renderer.setSize(w, h);
    this._renderer.outputColorSpace = THREE.SRGBColorSpace;
    this._renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this._renderer.toneMappingExposure = 1.05;
    wrap.appendChild(this._renderer.domElement);

    this._ambient = new THREE.AmbientLight('#c9d2e0', 0.42);
    this._hemi = new THREE.HemisphereLight('#dfe8f5', '#2e2c28', 0.5);
    this._scene.add(this._ambient, this._hemi);

    this._group = new THREE.Group();
    this._scene.add(this._group);

    this._buildMaterials();
    this._buildStructure();
    this._buildStairs();
    this._buildCeilings();
    this._buildApartmentDoor();
    this._buildEntrance();
    this._buildDetails();
    this._buildLamps();
  }

  _put(geo, mat, x, y, z, ry = 0, rx = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    this._group.add(m);
    return m;
  }

  _buildMaterials() {
    const S = (o) => new THREE.MeshStandardMaterial(o);

    const plasterTex = this._trackTex(createPlasterTexture('#e9e4d8', 3, 3));
    const greenTex = this._trackTex(createPlasterTexture('#75816f', 2, 2));
    const woodTex = this._trackTex(createWoodTexture('#7a5230', '#4e321a', 1, 2));

    const terrazzoTex = this._canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#b9b6ae';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        const c = ['#8f8c85', '#d6d3cc', '#6f6c66', '#a39f97'][i % 4];
        g.fillStyle = c;
        g.globalAlpha = 0.45 + Math.random() * 0.35;
        const s = 1 + Math.random() * 3;
        g.fillRect(Math.random() * w, Math.random() * h, s, s);
      }
      g.globalAlpha = 1;
      g.strokeStyle = '#6e6b64';
      g.lineWidth = 2;
      g.strokeRect(1, 1, w - 2, h - 2);
    }, 2, 8);

    this._m = {
      wall: S({ map: plasterTex, roughness: 0.94 }),
      wainscot: S({ map: greenTex, roughness: 0.82 }),
      trim: S({ color: '#f1ede4', roughness: 0.55 }),
      ceiling: S({ color: '#f3f1ea', roughness: 0.96 }),
      floor: S({ map: terrazzoTex, roughness: 0.55 }),
      step: S({ map: terrazzoTex, color: '#dcd9d2', roughness: 0.6 }),
      nosing: S({ color: '#3b404c', roughness: 0.35, metalness: 0.7 }),
      concrete: S({ color: '#95938d', roughness: 0.92 }),
      rail: S({ color: '#2c3140', roughness: 0.32, metalness: 0.75 }),
      wood: S({ map: woodTex, roughness: 0.6 }),
      woodDark: S({ color: '#5b3d24', roughness: 0.7 }),
      metal: S({ color: '#c9ced6', roughness: 0.28, metalness: 0.85 }),
      steel: S({ color: '#8d949e', roughness: 0.4, metalness: 0.6 }),
      doorGlass: S({ color: '#3b4a5c', roughness: 0.12, metalness: 0.35 }),
      red: S({ color: '#b91c1c', roughness: 0.45 }),
      black: S({ color: '#111827', roughness: 0.5 }),
      mat: S({ color: '#2f3a4a', roughness: 0.95 })
    };

    this._winMat = S({
      color: '#d8e6f6',
      emissive: '#9fc1e8',
      emissiveIntensity: 0.55,
      roughness: 0.35
    });

    const hour = timeSystem.getNormalizedDayTime() * 24;
    const isNight = hour < 6 || hour >= 20.5;
    this._winMat.emissiveIntensity = isNight ? 0.12 : 0.6;
    this._winMat.color.set(isNight ? '#334155' : '#d8e6f6');
  }

  /* ------------------------------------------------------------------ */
  /*  Structure: floors, walls, wainscot                                 */
  /* ------------------------------------------------------------------ */

  _buildStructure() {
    const M = this._m;
    const W = HALF_W * 2;

    // Floors (top landing, mid landing, ground corridor)
    this._put(new THREE.BoxGeometry(W, 0.12, TOP_WALL_Z - TOP_Z), M.floor, 0, -0.06, (TOP_Z + TOP_WALL_Z) / 2);
    this._put(new THREE.BoxGeometry(W, 0.12, MID_DEPTH), M.floor, 0, -FLIGHT_RISE - 0.06, (MID_Z0 + MID_Z1) / 2);
    this._put(new THREE.BoxGeometry(W, 0.12, BOT_Z0 - CORRIDOR_END_Z), M.floor, 0, GROUND_Y - 0.06, (BOT_Z0 + CORRIDOR_END_Z) / 2);

    // End walls (top behind apartment door, bottom with building entrance)
    this._put(new THREE.BoxGeometry(W + 0.3, 3.4, 0.14), M.wall, 0, 1.4, TOP_WALL_Z + 0.07);
    this._put(new THREE.BoxGeometry(W + 0.3, 3.4, 0.14), M.wall, 0, GROUND_Y + 1.4, CORRIDOR_END_Z - 0.07);

    // Side walls
    const wallLen = TOP_WALL_Z - CORRIDOR_END_Z;
    const wallZ = (TOP_WALL_Z + CORRIDOR_END_Z) / 2;
    this._put(new THREE.BoxGeometry(0.14, 6.0, wallLen), M.wall, -HALF_W - 0.07, 0, wallZ);
    this._put(new THREE.BoxGeometry(0.14, 6.0, wallLen), M.wall, HALF_W + 0.07, 0, wallZ);

    // Wainscot panels + chair rail on landings/corridor side walls
    const wains = (z0, z1, yFloor) => {
      const len = z1 - z0;
      const zc = (z0 + z1) / 2;
      [-1, 1].forEach((s) => {
        this._put(new THREE.BoxGeometry(0.02, 1.05, len), M.wainscot, s * (HALF_W - 0.011), yFloor + 0.525, zc);
        this._put(new THREE.BoxGeometry(0.035, 0.045, len), M.trim, s * (HALF_W - 0.018), yFloor + 1.07, zc);
      });
    };
    wains(TOP_Z, TOP_WALL_Z - 0.07, 0);
    wains(MID_Z1, MID_Z0, -FLIGHT_RISE);
    wains(CORRIDOR_END_Z + 0.07, BOT_Z0, GROUND_Y);
  }

  /* ------------------------------------------------------------------ */
  /*  Stairs: steps, slabs, nosings, handrails                           */
  /* ------------------------------------------------------------------ */

  _buildStairs() {
    const M = this._m;
    const W = HALF_W * 2;

    const addStep = (i, zStart, baseY) => {
      const zc = zStart - (i + 0.5) * STEP_RUN;
      const topY = baseY - (i + 1) * STEP_RISE;
      const h = STEP_RISE + 0.02;
      this._put(new THREE.BoxGeometry(W, h, STEP_RUN + 0.01), M.step, 0, topY - h / 2, zc);
      // metal nosing strip at front edge
      this._put(new THREE.BoxGeometry(W, 0.012, 0.05), M.nosing, 0, topY + 0.003, zc - STEP_RUN / 2 + 0.025);
    };

    for (let i = 0; i < STEPS_PER_FLIGHT; i++) addStep(i, TOP_Z, 0);
    for (let i = 0; i < STEPS_PER_FLIGHT; i++) addStep(i, MID_Z1, -FLIGHT_RISE);

    // Sloped support slabs underneath each flight
    const addSlab = (zStart, baseY) => {
      this._put(
        new THREE.BoxGeometry(W, 0.12, FLIGHT_LEN + 0.15),
        M.concrete,
        0,
        baseY - FLIGHT_RISE / 2 - 0.13,
        zStart - FLIGHT_RUN / 2,
        0,
        -SLOPE
      );
    };
    addSlab(TOP_Z, 0);
    addSlab(MID_Z1, -FLIGHT_RISE);
// Wall-mounted handrails along both flights
    const addRail = (zStart, baseY) => {
      [-1, 1].forEach((s) => {
        this._put(
          new THREE.BoxGeometry(0.045, 0.05, FLIGHT_LEN + 0.3),
          M.rail,
          s * (HALF_W - 0.06),
          baseY - FLIGHT_RISE / 2 + 0.95,
          zStart - FLIGHT_RUN / 2,
          0,
          -SLOPE
        );
        // wall brackets
        [zStart - 0.25, zStart - FLIGHT_RUN / 2, zStart - FLIGHT_RUN + 0.25].forEach((bz) => {
          const by = floorYAt(bz) + 0.95;
          this._put(
            new THREE.BoxGeometry(0.07, 0.03, 0.03),
            M.rail,
            s * (HALF_W - 0.035),
            by,
            bz
          );
        });
      });
    };
    addRail(TOP_Z, 0);
    addRail(MID_Z1, -FLIGHT_RISE);

    // Short horizontal rails on landings
    [
      [TOP_Z + 0.1, TOP_WALL_Z - 0.15, 0],
      [MID_Z1 + 0.05, MID_Z0 - 0.05, -FLIGHT_RISE]
    ].forEach(([z0, z1, yF]) => {
      const len = z1 - z0;
      [-1, 1].forEach((s) => {
        this._put(
          new THREE.BoxGeometry(0.045, 0.05, len),
          M.rail,
          s * (HALF_W - 0.06),
          yF + 0.95,
          (z0 + z1) / 2
        );
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Ceilings (following the stair slope)                               */
  /* ------------------------------------------------------------------ */

  _buildCeilings() {
    const M = this._m;
    const W = HALF_W * 2 + 0.2;

    const addCeil = (depth, yBottom, z, rx = 0) => {
      this._put(new THREE.BoxGeometry(W, 0.1, depth), M.ceiling, 0, yBottom + 0.05, z, 0, rx);
    };

    // Top landing ceiling
    addCeil(TOP_WALL_Z - TOP_Z + 0.2, CEIL_H, (TOP_Z + TOP_WALL_Z) / 2);
    // Flight 1 sloped ceiling: (TOP_Z, 2.8) -> (MID_Z0, 1.4)
    addCeil(FLIGHT_LEN + 0.2, CEIL_H - FLIGHT_RISE / 2, TOP_Z - FLIGHT_RUN / 2, -SLOPE);
    // Mid landing ceiling at 1.4
    addCeil(MID_DEPTH + 0.2, -FLIGHT_RISE + CEIL_H, (MID_Z0 + MID_Z1) / 2);
    // Flight 2 sloped ceiling: (MID_Z1, 1.4) -> (BOT_Z0, 0)
    addCeil(FLIGHT_LEN + 0.2, -FLIGHT_RISE + CEIL_H - FLIGHT_RISE / 2, MID_Z1 - FLIGHT_RUN / 2, -SLOPE);
    // Ground corridor ceiling at 0
    addCeil(BOT_Z0 - CORRIDOR_END_Z + 0.2, 0, (BOT_Z0 + CORRIDOR_END_Z) / 2);
  }

  /* ------------------------------------------------------------------ */
  /*  Apartment door (Nr. 14) on the top landing                         */
  /* ------------------------------------------------------------------ */

  _buildApartmentDoor() {
    const M = this._m;
    const z = TOP_WALL_Z - 0.05; // 3.65

    // Frame
    this._put(new THREE.BoxGeometry(0.12, 2.16, 0.1), M.trim, -0.56, 1.08, z);
    this._put(new THREE.BoxGeometry(0.12, 2.16, 0.1), M.trim, 0.56, 1.08, z);
    this._put(new THREE.BoxGeometry(1.24, 0.12, 0.1), M.trim, 0, 2.2, z);

    // Door leaf
    this._put(new THREE.BoxGeometry(1.0, 2.1, 0.06), M.wood, 0, 1.05, z);

    // Recessed panels
    this._put(new THREE.BoxGeometry(0.76, 0.72, 0.02), M.woodDark, 0, 0.62, z - 0.04);
    this._put(new THREE.BoxGeometry(0.76, 0.72, 0.02), M.woodDark, 0, 1.5, z - 0.04);

    // Handle + knob + peephole
    this._put(new THREE.BoxGeometry(0.13, 0.025, 0.03), M.metal, 0.36, 1.02, z - 0.055);
    this._put(new THREE.CylinderGeometry(0.028, 0.028, 0.015, 12), M.metal, 0.4, 1.02, z - 0.05, 0, Math.PI / 2);
    this._put(new THREE.CylinderGeometry(0.015, 0.015, 0.02, 10), M.metal, 0, 1.62, z - 0.04, 0, Math.PI / 2);

    // Nameplate "14 + Azubi"
    const pName = String(gameState.state.player?.name || 'Azubi').slice(0, 12);
    const plateTex = this._canvasTex(256, 128, (g, w, h) => {
      g.fillStyle = '#16357a';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#e5e7eb';
      g.lineWidth = 6;
      g.strokeRect(5, 5, w - 10, h - 10);
      g.fillStyle = '#ffffff';
      g.font = 'bold 52px sans-serif';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText('14', 18, h / 2 + 2);
      g.font = 'bold 22px sans-serif';
      g.fillText(pName, 108, h / 2 - 14);
      g.font = '16px sans-serif';
      g.fillStyle = '#cbd5e1';
      g.fillText('Azubi', 108, h / 2 + 18);
    });
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 0.14),
      new THREE.MeshBasicMaterial({ map: plateTex })
    );
    plate.position.set(0, 1.84, z - 0.036);
    plate.rotation.y = Math.PI;
    this._group.add(plate);

    // Doorbell panel on wall next to door
    const bellTex = this._canvasTex(96, 128, (g, w, h) => {
      g.fillStyle = '#b9c0c9';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#6b7280';
      g.lineWidth = 4;
      g.strokeRect(2, 2, w - 4, h - 4);
      g.fillStyle = '#f8fafc';
      g.fillRect(18, 18, 60, 30);
      g.fillStyle = '#111827';
      g.font = 'bold 12px sans-serif';
      g.textAlign = 'center';
      g.fillText(pName.slice(0, 8), 48, 37);
      g.fillStyle = '#374151';
      g.beginPath();
      g.arc(48, 78, 14, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#e5e7eb';
      g.beginPath();
      g.arc(48, 78, 9, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#22c55e';
      g.beginPath();
      g.arc(48, 108, 4, 0, Math.PI * 2);
      g.fill();
    });
    this._put(new THREE.BoxGeometry(0.1, 0.14, 0.025), M.steel, 0.78, 1.38, TOP_WALL_Z - 0.015);
    const bell = new THREE.Mesh(
      new THREE.PlaneGeometry(0.095, 0.135),
      new THREE.MeshBasicMaterial({ map: bellTex })
    );
    bell.position.set(0.78, 1.38, TOP_WALL_Z - 0.03);
    bell.rotation.y = Math.PI;
    this._group.add(bell);
  }

  /* ------------------------------------------------------------------ */
  /*  Building entrance (EG): glass door, mailboxes, intercom, signs     */
  /* ------------------------------------------------------------------ */

  _buildEntrance() {
    const M = this._m;
    const zIn = CORRIDOR_END_Z; // -5.15 inner wall face
    const gY = GROUND_Y;        // -2.8

    const doorW = 1.12;
    const doorH = 2.16;

    // Metal frame
    this._put(new THREE.BoxGeometry(0.09, doorH + 0.1, 0.12), M.steel, -doorW / 2 - 0.045, gY + doorH / 2, zIn + 0.05);
    this._put(new THREE.BoxGeometry(0.09, doorH + 0.1, 0.12), M.steel, doorW / 2 + 0.045, gY + doorH / 2, zIn + 0.05);
    this._put(new THREE.BoxGeometry(doorW + 0.3, 0.1, 0.12), M.steel, 0, gY + doorH + 0.05, zIn + 0.05);

    // Glass leaves + kick plate + push bar
    this._put(new THREE.BoxGeometry(doorW / 2 - 0.03, doorH - 0.12, 0.05), M.doorGlass, -doorW / 4, gY + doorH / 2, zIn + 0.05);
    this._put(new THREE.BoxGeometry(doorW / 2 - 0.03, doorH - 0.12, 0.05), M.doorGlass, doorW / 4, gY + doorH / 2, zIn + 0.05);
    this._put(new THREE.BoxGeometry(doorW - 0.06, 0.24, 0.06), M.steel, 0, gY + 0.16, zIn + 0.05);
    this._put(new THREE.BoxGeometry(doorW - 0.2, 0.045, 0.045), M.metal, 0, gY + 1.05, zIn + 0.11);
    this._put(new THREE.BoxGeometry(0.04, 0.045, 0.08), M.metal, -(doorW / 2 - 0.16), gY + 1.05, zIn + 0.08);
    this._put(new THREE.BoxGeometry(0.04, 0.045, 0.08), M.metal, doorW / 2 - 0.16, gY + 1.05, zIn + 0.08);

    // Transom glass above door
    this._put(new THREE.BoxGeometry(doorW, 0.32, 0.05), M.doorGlass, 0, gY + doorH + 0.3, zIn + 0.05);

    // "HAUS NR. 14" plaque
    const hausTex = this._canvasTex(512, 96, (g, w, h) => {
      g.fillStyle = '#1b2432';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#b48a3c';
      g.lineWidth = 6;
      g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = '#e6c67c';
      g.font = 'bold 46px Georgia, serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('HAUS NR. 14', w / 2, h / 2 + 2);
    });
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 0.2),
      new THREE.MeshBasicMaterial({ map: hausTex })
    );
    plaque.position.set(0, gY + doorH + 0.56, zIn + 0.09);
    this._group.add(plaque);

    // Mailboxes (Briefkastenanlage) — left of door
    const mailTex = this._canvasTex(256, 320, (g, w, h) => {
      g.fillStyle = '#9aa2ab';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#6b7280';
      g.lineWidth = 4;
      g.strokeRect(2, 2, w - 4, h - 4);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 2; c++) {
          const bx = 14 + c * 120;
          const by = 14 + r * 100;
          g.fillStyle = '#c8ced6';
          g.fillRect(bx, by, 108, 86);
          g.strokeStyle = '#69707a';
          g.strokeRect(bx, by, 108, 86);
          g.fillStyle = '#1f2937';
          g.fillRect(bx + 10, by + 12, 88, 6);
          g.fillStyle = '#f8fafc';
          g.fillRect(bx + 12, by + 28, 80, 22);
          g.fillStyle = '#334155';
          g.font = 'bold 14px sans-serif';
          g.fillText(String(12 + r * 2 + c), bx + 14, by + 44);
          g.fillStyle = '#374151';
          g.fillRect(bx + 22, by + 64, 64, 10);
        }
      }
    });
    this._put(new THREE.BoxGeometry(0.56, 0.8, 0.1), M.steel, -0.87, gY + 1.35, zIn + 0.06);
    const mailFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.54, 0.78),
      new THREE.MeshBasicMaterial({ map: mailTex })
    );
    mailFace.position.set(-0.87, gY + 1.35, zIn + 0.115);
    this._group.add(mailFace);

    // Intercom (Klingelanlage) — right of door
    const intercomTex = this._canvasTex(128, 192, (g, w, h) => {
      g.fillStyle = '#b9c0c9';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#6b7280';
      g.lineWidth = 4;
      g.strokeRect(2, 2, w - 4, h - 4);
      g.fillStyle = '#4b5563';
      for (let i = 0; i < 5; i++) g.fillRect(22, 22 + i * 8, 84, 4);
      for (let i = 0; i < 4; i++) {
        g.fillStyle = '#e5e7eb';
        g.fillRect(22, 76 + i * 24, 84, 16);
        g.fillStyle = '#111827';
        g.font = 'bold 11px sans-serif';
        g.fillText((12 + i) + '. OG', 28, 88 + i * 24);
        g.fillStyle = '#22c55e';
        g.beginPath();
        g.arc(98, 84 + i * 24, 4, 0, Math.PI * 2);
        g.fill();
      }
    });
    this._put(new THREE.BoxGeometry(0.2, 0.32, 0.06), M.steel, 0.9, gY + 1.42, zIn + 0.04);
    const intercom = new THREE.Mesh(
      new THREE.PlaneGeometry(0.19, 0.3),
      new THREE.MeshBasicMaterial({ map: intercomTex })
    );
    intercom.position.set(0.9, gY + 1.42, zIn + 0.075);
    this._group.add(intercom);

    // Schwarzes Brett (notice board) on right wall near entrance
    const boardTex = this._canvasTex(256, 320, (g, w, h) => {
      g.fillStyle = '#d9cbb0';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#8a5a2b';
      g.fillRect(0, 0, w, 26);
      g.fillStyle = '#fef3c7';
      g.font = 'bold 15px sans-serif';
      g.fillText('SCHWARZES BRETT', 10, 18);
      const notes = [
        ['#fef9c3', 'Müllabfuhr: Di 7:00', 'Restmüll + Gelber Sack'],
        ['#dbeafe', 'Treppenhaus putzen', 'Woche: Familie Müller (3. OG)'],
        ['#fce7f3', 'Paket für Nr. 15', 'beim Nachbarn abgeben!'],
        ['#dcfce7', 'Fahrradkeller', 'Bitte Tür schließen']
      ];
      notes.forEach(([c, t1, t2], i) => {
        const y = 42 + i * 66;
        g.fillStyle = c;
        g.fillRect(14, y, 228, 56);
        g.strokeStyle = 'rgba(0,0,0,0.15)';
        g.strokeRect(14, y, 228, 56);
        g.fillStyle = '#111827';
        g.font = 'bold 13px sans-serif';
        g.fillText(t1, 22, y + 22);
        g.fillStyle = '#374151';
        g.font = '11px sans-serif';
        g.fillText(t2, 22, y + 42);
      });
    });
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.78),
      new THREE.MeshBasicMaterial({ map: boardTex })
    );
    board.position.set(HALF_W - 0.012, gY + 1.55, -4.35);
    board.rotation.y = -Math.PI / 2;
    this._group.add(board);

    // Notausgang sign on right wall above notice board
    const exitTex = this._canvasTex(256, 96, (g, w, h) => {
      g.fillStyle = '#15803d';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#ffffff';
      g.lineWidth = 5;
      g.strokeRect(5, 5, w - 10, h - 10);
      g.fillStyle = '#ffffff';
      g.font = 'bold 32px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('NOTAUSGANG', w / 2, h / 2 + 2);
    });
    const exitSign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5, 0.19),
      new THREE.MeshBasicMaterial({ map: exitTex })
    );
    exitSign.position.set(HALF_W - 0.012, gY + 2.38, -4.35);
    exitSign.rotation.y = -Math.PI / 2;
    this._group.add(exitSign);
  }

  /* ------------------------------------------------------------------ */
  /*  Details: windows, floor signs, doormat, fire extinguisher          */
  /* ------------------------------------------------------------------ */

  _buildDetails() {
    const M = this._m;

    // Frosted stairwell windows on the left wall (top landing + mid landing)
    const winFrame = (y, z) => {
      this._put(new THREE.BoxGeometry(0.06, 1.5, 1.1), M.trim, -HALF_W + 0.03, y, z);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 1.34), this._winMat);
      glass.position.set(-HALF_W + 0.065, y, z);
      glass.rotation.y = Math.PI / 2;
      this._group.add(glass);
      this._put(new THREE.BoxGeometry(0.03, 1.34, 0.05), M.trim, -HALF_W + 0.08, y, z);
    };
    winFrame(1.75, 2.95);
    winFrame(0.35, -0.46);

    // Floor signs
    const floorTex = (label) =>
      this._canvasTex(256, 128, (g, w, h) => {
        g.fillStyle = '#f8fafc';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#1e3a8a';
        g.lineWidth = 8;
        g.strokeRect(6, 6, w - 12, h - 12);
        g.fillStyle = '#1e3a8a';
        g.font = 'bold 64px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(label, w / 2, h / 2 + 4);
      });

    const ogSign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.34, 0.17),
      new THREE.MeshBasicMaterial({ map: floorTex('1. OG') })
    );
    ogSign.position.set(HALF_W - 0.012, 2.0, 2.85);
    ogSign.rotation.y = -Math.PI / 2;
    this._group.add(ogSign);

    const egSign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.34, 0.17),
      new THREE.MeshBasicMaterial({ map: floorTex('EG') })
    );
    egSign.position.set(HALF_W - 0.012, GROUND_Y + 1.9, -3.6);
    egSign.rotation.y = -Math.PI / 2;
    this._group.add(egSign);

    // Doormat in front of apartment door
    this._put(new THREE.BoxGeometry(0.92, 0.02, 0.52), M.mat, 0, 0.012, 3.25);

    // Fire extinguisher near building entrance
    this._put(new THREE.CylinderGeometry(0.075, 0.075, 0.5, 16), M.red, 1.0, GROUND_Y + 0.75, -4.82);
    this._put(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 10), M.black, 1.0, GROUND_Y + 1.05, -4.82);
    this._put(new THREE.BoxGeometry(0.1, 0.05, 0.08), M.steel, 1.0, GROUND_Y + 0.95, -4.87);
  }

  /* ------------------------------------------------------------------ */
  /*  Ceiling lamps with motion sensor                                   */
  /* ------------------------------------------------------------------ */

  _buildLamps() {
    const M = this._m;
    const spots = [
      { x: 0, y: CEIL_H, z: 2.95 },
      { x: 0, y: -FLIGHT_RISE + CEIL_H, z: (MID_Z0 + MID_Z1) / 2 },
      { x: 0, y: 0, z: -4.0 }
    ];

    spots.forEach((s) => {
      // Base fixture
      this._put(new THREE.CylinderGeometry(0.16, 0.18, 0.05, 20), M.trim, s.x, s.y - 0.03, s.z);

      // Hanging dome
      const domeMat = new THREE.MeshStandardMaterial({
        color: '#fff7e0',
        emissive: '#ffe4b0',
        emissiveIntensity: 0.12,
        roughness: 0.35
      });
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 18, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
        domeMat
      );
      dome.position.set(s.x, s.y - 0.06, s.z);
      this._group.add(dome);

      const light = new THREE.PointLight('#ffe6b8', 0.05, 7.5, 1.8);
      light.position.set(s.x, s.y - 0.35, s.z);
      this._group.add(light);

      this._lamps.push({
        light,
        domeMat,
        pos: new THREE.Vector3(s.x, s.y, s.z)
      });
    });
  }

  _updateLamps(dt) {
    const cam = this._camera.position;
    this._lamps.forEach((l) => {
      const near = cam.distanceTo(l.pos) < 4.0;
      const targetI = near ? 1.15 : 0.05;
      const targetE = near ? 1.1 : 0.12;
      const k = Math.min(1, dt * 5);
      l.light.intensity += (targetI - l.light.intensity) * k;
      l.domeMat.emissiveIntensity += (targetE - l.domeMat.emissiveIntensity) * k;
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Controls (joystick + drag look + WASD + E)                         */
  /* ------------------------------------------------------------------ */

  _bindControls() {
    const joyZone = this.root.querySelector('#st-joy-zone');
    const joyKnob = this.root.querySelector('#st-joy-knob');
    const canvasWrap = this.root.querySelector('#st-canvas-wrap');

    const onJoyDown = (e) => {
      e.stopPropagation();
      this._joyPointerId = e.pointerId;
      const r = joyZone.getBoundingClientRect();
      this._joyOrigin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      this._updateJoy(e.clientX, e.clientY, joyKnob);
    };

    const onPointerMove = (e) => {
      if (e.pointerId === this._joyPointerId) {
        this._updateJoy(e.clientX, e.clientY, joyKnob);
      } else if (e.pointerId === this._lookPointerId) {
        const dx = e.clientX - this._lastLook.x;
        const dy = e.clientY - this._lastLook.y;
        this._lastLook = { x: e.clientX, y: e.clientY };
        this._yaw -= dx * 0.0045;
        this._pitch = Math.max(-0.85, Math.min(0.6, this._pitch - dy * 0.0038));
      }
    };

    const onPointerUp = (e) => {
      if (e.pointerId === this._joyPointerId) {
        this._joyPointerId = null;
        this._joyVec = { x: 0, y: 0 };
        joyKnob.style.transform = 'translate(0px, 0px)';
      }
      if (e.pointerId === this._lookPointerId) {
        this._lookPointerId = null;
      }
    };

    const onLookDown = (e) => {
      if (e.target.closest('button') || e.target.closest('#st-joy-zone')) return;
      this._lookPointerId = e.pointerId;
      this._lastLook = { x: e.clientX, y: e.clientY };
    };

    joyZone.addEventListener('pointerdown', onJoyDown);
    canvasWrap.addEventListener('pointerdown', onLookDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    const onKeyDown = (e) => {
      this._keys[e.code] = true;
      if (e.code === 'KeyE' && this._currentInteract) {
        this._triggerInteract(this._currentInteract.id);
      }
    };
    const onKeyUp = (e) => {
      this._keys[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      if (!this._renderer || !this._camera) return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      this._camera.aspect = w / h;
      this._camera.updateProjectionMatrix();
      this._renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    this.root.querySelector('#st-interact-btn').addEventListener('click', () => {
      if (this._currentInteract) this._triggerInteract(this._currentInteract.id);
    });

    this.root.querySelector('#st-back-btn').addEventListener('click', () => {
      this._sfx('door');
      this._goBack();
    });

    this._unbind = () => {
      joyZone.removeEventListener('pointerdown', onJoyDown);
      canvasWrap.removeEventListener('pointerdown', onLookDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
    };
  }

  _updateJoy(cx, cy, knob) {
    const maxR = 38;
    let dx = cx - this._joyOrigin.x;
    let dy = cy - this._joyOrigin.y;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    this._joyVec = { x: dx / maxR, y: dy / maxR };
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  /* ------------------------------------------------------------------ */
  /*  Interactions                                                       */
  /* ------------------------------------------------------------------ */

  _checkInteractables() {
    const p = this._playerPos;
    let found = null;

    if (p.z > 3.05 && Math.abs(p.x) < 0.9) {
      found = {
        id: 'aptDoor',
        label: this._tr('🚪 العودة إلى الشقة (رقم 14)', '🚪 Zurück in Wohnung Nr. 14', '🚪 Back to Apartment Nr. 14')
      };
    } else if (p.z < CORRIDOR_END_Z + 0.75) {
      found = {
        id: 'streetDoor',
        label: this._tr('🚪 الخروج إلى الشارع (EG)', '🚪 Hinaus auf die Straße (EG)', '🚪 Exit to Street (EG)')
      };
    }

    this._currentInteract = found;
    const btn = this.root?.querySelector('#st-interact-btn');
    if (btn) {
      if (found) {
        btn.textContent = found.label;
        btn.classList.add('visible');
      } else {
        btn.classList.remove('visible');
      }
    }
  }

  _triggerInteract(id) {
    if (id === 'aptDoor') {
      this._sfx('door');
      this._goBack();
    } else if (id === 'streetDoor') {
      this._sfx('door');
      this._goStreet();
    }
  }

  _goBack() {
    if (!this._active) return;
    const cb = this.onBackToApartment;
    this.destroy();
    cb();
  }

  _goStreet() {
    if (!this._active) return;
    const cb = this.onReachStreet;
    this.destroy();
    cb();
  }

  /* ------------------------------------------------------------------ */
  /*  Loop                                                               */
  /* ------------------------------------------------------------------ */

  _loop() {
    if (!this._active) return;
    this._rafId = requestAnimationFrame(() => this._loop());

    const dt = Math.min(this._clock.getDelta(), 0.05);
    this._updateWalk(dt);
    this._updateLamps(dt);
    this._updateHud();

    this._renderer.render(this._scene, this._camera);
  }

  _updateWalk(dt) {
    let moveZ = this._joyVec.y;
    let moveX = this._joyVec.x;
    if (this._keys.KeyW || this._keys.ArrowUp) moveZ -= 1;
    if (this._keys.KeyS || this._keys.ArrowDown) moveZ += 1;
    if (this._keys.KeyA || this._keys.ArrowLeft) moveX -= 1;
    if (this._keys.KeyD || this._keys.ArrowRight) moveX += 1;

    const len = Math.hypot(moveX, moveZ);
    if (len > 0.08) {
      const nX = moveX / Math.max(1, len);
      const nZ = moveZ / Math.max(1, len);
      const speed = 2.6 * dt;

      const sin = Math.sin(this._yaw);
      const cos = Math.cos(this._yaw);
      // Forward = (-sin, -cos), Right = (cos, -sin)
      const dx = (-sin * -nZ + cos * nX) * speed;
      const dz = (-cos * -nZ - sin * nX) * speed;

      let nextX = this._playerPos.x + dx;
      let nextZ = this._playerPos.z + dz;

      nextX = Math.max(-0.95, Math.min(0.95, nextX));
      nextZ = Math.max(CORRIDOR_END_Z + 0.38, Math.min(TOP_WALL_Z - 0.35, nextZ));

      this._playerPos.x = nextX;
      this._playerPos.z = nextZ;
      this._walkBob += dt * 8.5 * Math.min(1, len);

      // Footstep thud every half cycle
      const stepPhase = Math.floor(this._walkBob / Math.PI);
      if (stepPhase !== this._lastStepPhase) {
        this._lastStepPhase = stepPhase;
        this._sfx('step');
      }
    } else {
      this._walkBob = 0;
    }

    this._playerPos.y = floorYAt(this._playerPos.z);

    const bob = len > 0.08 ? Math.sin(this._walkBob) * 0.04 : 0;
    this._camera.position.set(
      this._playerPos.x,
      this._playerPos.y + EYE + bob,
      this._playerPos.z
    );
    this._camera.rotation.y = this._yaw;
    this._camera.rotation.x = this._pitch;

    this._checkInteractables();
  }

  _updateHud() {
    const fl =
      this._playerPos.z >= MID_Z0
        ? '1. OG'
        : this._playerPos.z >= MID_Z1
          ? 'Podest'
          : 'EG';
    if (fl !== this._lastFloor) {
      this._lastFloor = fl;
      const el = this.root?.querySelector('#st-floor');
      if (el) el.textContent = fl;
    }

    const t = timeSystem.getFormattedTime();
    if (t !== this._lastClock) {
      this._lastClock = t;
      const el = this.root?.querySelector('#st-clock');
      if (el) el.textContent = t;
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Cleanup                                                            */
  /* ------------------------------------------------------------------ */

  destroy() {
    this._active = false;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this._unbind) {
      this._unbind();
      this._unbind = null;
    }
    if (this._audioCtx) {
      this._audioCtx.close().catch(() => {});
      this._audioCtx = null;
    }
    if (this._scene) {
      this._scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      this._scene = null;
    }
    this._textures.forEach((t) => t?.dispose());
    this._textures = [];
    if (this._renderer) {
      this._renderer.dispose();
      this._renderer.forceContextLoss();
      this._renderer = null;
    }
    this.root?.remove();
    document.getElementById('st-stair-styles')?.remove();
  }
}

/* ==================================================================== */
/*  Launcher (same pattern as WorkdayModule)                             */
/* ==================================================================== */

let activeStairwell = null;

export function destroyStairwell() {
  if (activeStairwell) {
    activeStairwell.destroy();
    activeStairwell = null;
  }
}

export function launchStairwell({
  onBackToApartment = () => {},
  onReachStreet = () => {}
} = {}) {
  destroyStairwell();
  activeStairwell = new StairwellScene({
    onBackToApartment: () => {
      activeStairwell = null;
      onBackToApartment();
    },
    onReachStreet: () => {
      activeStairwell = null;
      onReachStreet();
    }
  });
}
    
