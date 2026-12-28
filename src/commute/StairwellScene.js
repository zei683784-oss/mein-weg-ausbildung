import * as THREE from 'three';
import {
  createPlasterTexture,
  createWoodTexture
} from '../assets/ProceduralTextures.js';
import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { getEffectiveSfxVolume } from '../systems/SettingsSystem.js';
import { getUiLang, tr } from '../systems/I18nSystem.js';
import { FPSHandsModule } from '../player/FPSHandsModule.js';
import { safeDisposeGeo, safeDisposeMat, safeDisposeTex, disposeRendererPMREM } from '../core/GraphicsCache.js';
import {
  getRendererThermalConfig,
  isFullScreenUIOverlayOpen,
  shouldRenderFrame
} from '../systems/SmartThermalOptimizer.js';
import { getSharedAudioContext, resumeSharedAudioContext } from '../systems/AudioAndPhone.js';
import { buildStylizedNPC } from '../world/StylizedNPCBuilder.js';
import {
  RECURRING_CHARACTERS,
  getRecurringCharacterSlot,
  getScheduleClockSnapshot,
  getEncounterRecord,
  recordEncounterOpen,
  recordEncounterTopic
} from '../world/RecurringCharacters.js';
import { buildCharacterDialogue } from '../world/RecurringDialogues.js';
import { RecurringDialogueUI } from '../world/RecurringDialogueUI.js';
import { mailboxSystem } from '../systems/MailboxSystem.js';

/* ==================================================================== */
/*  Dimensions (Treppenhaus: 1. OG -> EG, zwei Läufe + Zwischenpodest)   */
/* ==================================================================== */

const HALF_W = 1.2;
const EYE = 1.62;
const STEP_RISE = 0.175;
const STEP_RUN = 0.27;
const STEPS_PER_FLIGHT = 8;
const FLIGHT_RISE = STEP_RISE * STEPS_PER_FLIGHT;
const FLIGHT_RUN = STEP_RUN * STEPS_PER_FLIGHT;
const FLIGHT_LEN = Math.hypot(FLIGHT_RISE, FLIGHT_RUN);
const SLOPE = Math.atan2(FLIGHT_RISE, FLIGHT_RUN);

const TOP_Z = 2.2;
const MID_Z0 = TOP_Z - FLIGHT_RUN;
const MID_DEPTH = 1.0;
const MID_Z1 = MID_Z0 - MID_DEPTH;
const BOT_Z0 = MID_Z1 - FLIGHT_RUN;
const GROUND_Y = -2 * FLIGHT_RISE;
const CORRIDOR_END_Z = -5.15;
const TOP_WALL_Z = 3.7;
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
    this.startAt = options.startAt || 'top';
    this.onBackToApartment = options.onBackToApartment || (() => {});
    this.onReachStreet = options.onReachStreet || (() => {});

    this._active = true;
    this._textures = [];
    this._lamps = [];
    this._outsideCars = [];
    this._aptPreviewGroup = null;
    this._streetPreviewGroup = null;
    this._recurringNpc = null;
    this._recurringScheduleAccum = 0;
    this._recurringLockTimer = 0;
    this._recurringLocked = false;
    this._dialogueOpen = false;
    this._dialogueUI = null;
    this._currentTalkTarget = null;

    this._playerPos =
      this.startAt === 'bottom'
        ? new THREE.Vector3(0, GROUND_Y, -4.55)
        : new THREE.Vector3(0, 0, 3.12);

    this._yaw =
      typeof options.initialYaw === 'number'
        ? options.initialYaw
        : this.startAt === 'bottom'
          ? Math.PI
          : 0;
    this._pitch =
      typeof options.initialPitch === 'number'
        ? options.initialPitch
        : this.startAt === 'bottom'
          ? 0.06
          : -0.14;

    this._walkBob = 0;
    this._lastStepPhase = 0;

    // Start the door you just walked through open, then gently close it behind you
    this._aptDoorPivot = null;
    this._aptDoorOpen = false;
    this._aptDoorAngle = this.startAt === 'top' ? -1.32 : 0;
    this._aptDoorTarget = 0;

    this._streetDoorPivot = null;
    this._streetDoorOpen = false;
    this._streetDoorAngle = this.startAt === 'bottom' ? 1.25 : 0;
    this._streetDoorTarget = 0;

    this._transitioning = false;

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

  _lang() {
    return getUiLang();
  }

  _tr(ar, de, en) {
    return tr(ar, de, en);
  }

  _dayPhase() {
    const h = timeSystem.getNormalizedDayTime() * 24;
    if (h >= 6 && h < 10) return 'morning';
    if (h >= 10 && h < 17) return 'noon';
    if (h >= 17 && h < 20) return 'sunset';
    return 'night';
  }

  _sfx(type) {
    try {
      const ctx = resumeSharedAudioContext?.() || getSharedAudioContext?.();
      if (!ctx) return;
      this._audioCtx = ctx;
      const now = ctx.currentTime;

      const volScale = getEffectiveSfxVolume();
      if (volScale <= 0.001) return;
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
        g.gain.setValueAtTime(Math.max(0.0002, 0.07 * volScale), now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        src.connect(filt).connect(g).connect(ctx.destination);
        src.onended = () => {
          try { src.disconnect(); } catch { /* ignore */ }
          try { filt.disconnect(); } catch { /* ignore */ }
          try { g.disconnect(); } catch { /* ignore */ }
        };
        src.start(now);
      } else if (type === 'step') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(120, now);
        osc.frequency.exponentialRampToValueAtTime(70, now + 0.07);
        g.gain.setValueAtTime(Math.max(0.0002, 0.045 * volScale), now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
        osc.connect(g).connect(ctx.destination);
        osc.onended = () => {
          try { osc.disconnect(); } catch { /* ignore */ }
          try { g.disconnect(); } catch { /* ignore */ }
        };
        osc.start(now);
        osc.stop(now + 0.1);
      }
    } catch {
      // Ignore audio errors
    }
  }

  _crossfadeSwap(fn) {
    const veil = document.createElement('div');
    veil.style.cssText = `
      position: fixed; inset: 0; z-index: 9999;
      background: #0b0e13; opacity: 0; pointer-events: none;
      transition: opacity 0.28s ease;
    `;
    document.body.appendChild(veil);
    this._swapVeil = veil;
    requestAnimationFrame(() => { veil.style.opacity = '1'; });
    clearTimeout(this._swapTimer);
    this._swapTimer = setTimeout(() => {
      this._swapTimer = null;
      if (!this._active) {
        veil.remove();
        return;
      }
      try { fn(); } finally {
        veil.style.opacity = '0';
        setTimeout(() => veil.remove(), 300);
      }
    }, 280);
  }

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
        left: calc(12px + env(safe-area-inset-left, 0px));
        right: calc(12px + env(safe-area-inset-right, 0px)); z-index: 5;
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
        text-align: center; max-width: 62%;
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
        font-size: 0.8rem; font-weight: 700;
        opacity: 0; transition: opacity 0.25s ease;
        pointer-events: none;
        max-width: calc(100vw - 28px);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .st-toast.show { opacity: 1; }
      @media (max-height: 520px) {
        .st-hud-top { top: calc(6px + env(safe-area-inset-top, 0px)); }
        .st-chip { padding: 5px 10px; font-size: 0.72rem; }
        .st-objective { padding: 4px 10px; font-size: 0.72rem; max-width: 52%; }
        .st-toast { top: calc(44px + env(safe-area-inset-top, 0px)); font-size: 0.72rem; padding: 5px 12px; }
      }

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
        position: absolute; right: calc(18px + env(safe-area-inset-right, 0px));
        bottom: calc(80px + env(safe-area-inset-bottom, 0px));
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
    const objText = this.startAt === 'bottom'
      ? this._tr(
          '🚪 اصعد الدرج للطابق الأول (1. OG) وافتح باب شقتك (رقم 14)',
          '🚪 Treppenhaus hinauf zur Wohnung Nr. 14 (1. OG)',
          '🚪 Go upstairs to Apartment Nr. 14 (1. OG)'
        )
      : this._tr(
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
          <span>🏢 <span id="st-floor">${this.startAt === 'bottom' ? 'EG' : '1. OG'}</span></span>
          <span>·</span>
          <span>🕒 <span id="st-clock">${timeSystem.getFormattedTime()}</span></span>
        </div>
        <div class="st-objective">${objText}</div>
      </div>

      <div class="st-toast" id="st-toast"></div>

      <div class="st-joy-zone" id="st-joy-zone">
        <div class="st-joy-knob" id="st-joy-knob"></div>
      </div>

      <div class="st-action-wrap">
        <button type="button" class="st-interact-btn" id="st-talk-btn" style="background:linear-gradient(135deg,#34d399,#059669);color:#022c22;"></button>
        <button type="button" class="st-interact-btn" id="st-interact-btn"></button>
      </div>
    `;
    document.body.appendChild(this.root);
    this._dialogueUI = new RecurringDialogueUI(this.root);

    this._init3D();
    this._bindControls();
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

  _init3D() {
    const wrap = this.root.querySelector('#st-canvas-wrap');
    const w = Math.max(window.innerWidth, 320);
    const h = Math.max(window.innerHeight, 240);

    const dp = this._dayPhase();
    const skyColors = {
      morning: '#c7e2f7',
      noon: '#93c5fd',
      sunset: '#f5b07c',
      night: '#0b1124'
    };
    const skyCol = new THREE.Color(skyColors[dp]);

    this._scene = new THREE.Scene();
    this._scene.background = skyCol;
    this._scene.fog = new THREE.Fog(skyCol, 28, 72);

    this._camera = new THREE.PerspectiveCamera(64, w / h, 0.08, 85);
    this._camera.rotation.order = 'YXZ';

    const thermalCfg = getRendererThermalConfig();
    this._renderer = new THREE.WebGLRenderer({
      antialias: thermalCfg.antialias,
      powerPreference: thermalCfg.powerPreference
    });
    this._renderer.setPixelRatio(thermalCfg.pixelRatio);
    this._renderer.setSize(w, h);
    this._renderer.outputColorSpace = THREE.SRGBColorSpace;
    this._renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this._renderer.toneMappingExposure = dp === 'night' ? 0.96 : 1.06;
    wrap.appendChild(this._renderer.domElement);

    this._hands = new FPSHandsModule(this._camera, this._scene);

    this._ambient = new THREE.AmbientLight('#c9d2e0', dp === 'night' ? 0.35 : 0.5);
    this._hemi = new THREE.HemisphereLight(
      dp === 'night' ? '#334155' : dp === 'sunset' ? '#fed7aa' : '#dfe8f5',
      '#2e2c28',
      dp === 'night' ? 0.42 : 0.65
    );
    this._scene.add(this._ambient, this._hemi);

    this._group = new THREE.Group();
    this._scene.add(this._group);

    this._buildMaterials();
    this._buildStructure();
    this._buildStairs();
    this._buildCeilings();
    this._buildApartmentDoor();
    this._buildApartmentHallPreview();
    this._buildEntrance();
    this._buildStreetOutsidePreview(dp);
    this._buildDetails();
    this._buildLamps();
    this._buildRecurringNeighbor();
  }

  _buildRecurringNeighbor() {
    if (this._recurringNpc) return;
    const slot = getRecurringCharacterSlot('herr_becker', 'stairwell');
    if (!slot) return;
    const def = RECURRING_CHARACTERS.herr_becker;
    const rig = buildStylizedNPC({
      ...def.appearance,
      includeShadow: true
    });
    rig.group.name = 'recurring-herr-becker';
    rig.group.position.set(slot.x, GROUND_Y, slot.z);
    rig.group.rotation.y = slot.yaw || 0;
    this._group.add(rig.group);
    this._recurringNpc = {
      ...rig,
      charId: def.id,
      name: def.name,
      x: slot.x,
      z: slot.z,
      baseYaw: slot.yaw || 0,
      phase: 0
    };
  }

  _updateRecurringNeighbor(dt) {
    if (this._recurringLockTimer > 0) {
      this._recurringLockTimer = Math.max(0, this._recurringLockTimer - dt);
    }

    // Throttled check inside existing RAF loop (zero setInterval, zero allocations)
    this._recurringScheduleAccum += dt;
    if (this._recurringScheduleAccum >= 5.0) {
      this._recurringScheduleAccum = 0;
      const slot = getRecurringCharacterSlot('herr_becker', 'stairwell');
      const farUpstairs = this._playerPos.z > 1.2;
      if (!slot && this._recurringNpc && !this._recurringLocked && this._recurringLockTimer <= 0 && farUpstairs) {
        this._group?.remove(this._recurringNpc.group);
        this._recurringNpc = null;
      } else if (slot && !this._recurringNpc && farUpstairs) {
        this._buildRecurringNeighbor();
      }
    }

    const n = this._recurringNpc;
    if (!n) return;
    n.phase += dt * 1.9;
    if (n.torso) {
      n.torso.position.y = n.baseY + Math.sin(n.phase) * 0.009;
    }
    if (n.headPivot) {
      const dx = this._playerPos.x - n.x;
      const dz = this._playerPos.z - n.z;
      const dist = Math.hypot(dx, dz);
      let targetY = 0;
      if (this._recurringLocked || dist < 4.0) {
        const rel = Math.atan2(dx, dz) - n.baseYaw;
        targetY = Math.max(-0.75, Math.min(0.75, Math.atan2(Math.sin(rel), Math.cos(rel))));
      }
      n.headPivot.rotation.y += (targetY - n.headPivot.rotation.y) * Math.min(1, dt * 4);
    }
  }

  _put(geo, mat, x, y, z, ry = 0, rx = 0, parent = this._group) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    parent.add(m);
    return m;
  }

  _buildMaterials() {
    const S = (o) => new THREE.MeshStandardMaterial(o);

    const plasterTex = this._trackTex(createPlasterTexture('#e9e4d8', 3, 3));
    const greenTex = this._trackTex(createPlasterTexture('#75816f', 2, 2));
    const woodTex = this._trackTex(createWoodTexture('#7a5230', '#4e321a', 1, 2));
    const aptFloorTex = this._trackTex(createWoodTexture('#c8a073', '#a07a4e', 3, 3));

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
      aptFloor: S({ map: aptFloorTex, roughness: 0.66 }),
      step: S({ map: terrazzoTex, color: '#dcd9d2', roughness: 0.6 }),
      nosing: S({ color: '#3b404c', roughness: 0.35, metalness: 0.7 }),
      concrete: S({ color: '#95938d', roughness: 0.92 }),
      rail: S({ color: '#2c3140', roughness: 0.32, metalness: 0.75 }),
      wood: S({ map: woodTex, roughness: 0.6 }),
      woodDark: S({ color: '#5b3d24', roughness: 0.7 }),
      metal: S({ color: '#c9ced6', roughness: 0.28, metalness: 0.85 }),
      steel: S({ color: '#8d949e', roughness: 0.4, metalness: 0.6 }),
      doorGlass: S({
        color: '#bae6fd',
        transparent: true,
        opacity: 0.24,
        roughness: 0.08,
        metalness: 0.25
      }),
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

  _buildStructure() {
    const M = this._m;
    const W = HALF_W * 2;

    this._put(new THREE.BoxGeometry(W, 0.12, TOP_WALL_Z - TOP_Z), M.floor, 0, -0.06, (TOP_Z + TOP_WALL_Z) / 2);
    this._put(new THREE.BoxGeometry(W, 0.12, MID_DEPTH), M.floor, 0, -FLIGHT_RISE - 0.06, (MID_Z0 + MID_Z1) / 2);
    this._put(new THREE.BoxGeometry(W, 0.12, BOT_Z0 - CORRIDOR_END_Z), M.floor, 0, GROUND_Y - 0.06, (BOT_Z0 + CORRIDOR_END_Z) / 2);

    // Top wall (1. OG) with REAL doorway cutout at x in [-0.50, 0.50], y in [0, 2.12]
    this._put(new THREE.BoxGeometry(0.85, 3.4, 0.14), M.wall, -0.925, 1.4, TOP_WALL_Z + 0.07);
    this._put(new THREE.BoxGeometry(0.85, 3.4, 0.14), M.wall, 0.925, 1.4, TOP_WALL_Z + 0.07);
    this._put(new THREE.BoxGeometry(1.0, 0.98, 0.14), M.wall, 0, 2.61, TOP_WALL_Z + 0.07);

    // Bottom wall (EG) with REAL doorway + transom cutout at x in [-0.56, 0.56], y in [GROUND_Y, GROUND_Y + 2.52]
    this._put(new THREE.BoxGeometry(0.79, 3.2, 0.14), M.wall, -0.955, GROUND_Y + 1.5, CORRIDOR_END_Z - 0.07);
    this._put(new THREE.BoxGeometry(0.79, 3.2, 0.14), M.wall, 0.955, GROUND_Y + 1.5, CORRIDOR_END_Z - 0.07);
    this._put(new THREE.BoxGeometry(1.12, 0.58, 0.14), M.wall, 0, GROUND_Y + 2.81, CORRIDOR_END_Z - 0.07);

    const wallLen = TOP_WALL_Z - CORRIDOR_END_Z;
    const wallZ = (TOP_WALL_Z + CORRIDOR_END_Z) / 2;
    this._put(new THREE.BoxGeometry(0.14, 6.0, wallLen), M.wall, -HALF_W - 0.07, 0, wallZ);
    this._put(new THREE.BoxGeometry(0.14, 6.0, wallLen), M.wall, HALF_W + 0.07, 0, wallZ);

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

  _buildStairs() {
    const M = this._m;
    const W = HALF_W * 2;

    const addStep = (i, zStart, baseY) => {
      const zc = zStart - (i + 0.5) * STEP_RUN;
      const topY = baseY - (i + 1) * STEP_RISE;
      const h = STEP_RISE + 0.02;
      this._put(new THREE.BoxGeometry(W, h, STEP_RUN + 0.01), M.step, 0, topY - h / 2, zc);
      this._put(new THREE.BoxGeometry(W, 0.012, 0.05), M.nosing, 0, topY + 0.003, zc - STEP_RUN / 2 + 0.025);
    };

    for (let i = 0; i < STEPS_PER_FLIGHT; i++) addStep(i, TOP_Z, 0);
    for (let i = 0; i < STEPS_PER_FLIGHT; i++) addStep(i, MID_Z1, -FLIGHT_RISE);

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

  _buildCeilings() {
    const M = this._m;
    const W = HALF_W * 2 + 0.2;

    const addCeil = (depth, yBottom, z, rx = 0) => {
      this._put(new THREE.BoxGeometry(W, 0.1, depth), M.ceiling, 0, yBottom + 0.05, z, 0, rx);
    };

    addCeil(TOP_WALL_Z - TOP_Z + 0.2, CEIL_H, (TOP_Z + TOP_WALL_Z) / 2);
    addCeil(FLIGHT_LEN + 0.2, CEIL_H - FLIGHT_RISE / 2, TOP_Z - FLIGHT_RUN / 2, -SLOPE);
    addCeil(MID_DEPTH + 0.2, -FLIGHT_RISE + CEIL_H, (MID_Z0 + MID_Z1) / 2);
    addCeil(FLIGHT_LEN + 0.2, -FLIGHT_RISE + CEIL_H - FLIGHT_RISE / 2, MID_Z1 - FLIGHT_RUN / 2, -SLOPE);
    addCeil(BOT_Z0 - CORRIDOR_END_Z + 0.2, 0, (BOT_Z0 + CORRIDOR_END_Z) / 2);
  }

  _buildApartmentDoor() {
    const M = this._m;
    const z = TOP_WALL_Z - 0.02;

    // Deep full-wall door frame
    this._put(new THREE.BoxGeometry(0.12, 2.16, 0.22), M.trim, -0.56, 1.08, TOP_WALL_Z + 0.04);
    this._put(new THREE.BoxGeometry(0.12, 2.16, 0.22), M.trim, 0.56, 1.08, TOP_WALL_Z + 0.04);
    this._put(new THREE.BoxGeometry(1.24, 0.12, 0.22), M.trim, 0, 2.2, TOP_WALL_Z + 0.04);

    this._aptDoorPivot = new THREE.Group();
    this._aptDoorPivot.position.set(-0.5, 0, z);
    this._aptDoorPivot.rotation.y = this._aptDoorAngle;
    this._group.add(this._aptDoorPivot);

    this._put(new THREE.BoxGeometry(1.0, 2.1, 0.06), M.wood, 0.5, 1.05, 0, 0, 0, this._aptDoorPivot);
    this._put(new THREE.BoxGeometry(0.76, 0.72, 0.02), M.woodDark, 0.5, 0.62, -0.04, 0, 0, this._aptDoorPivot);
    this._put(new THREE.BoxGeometry(0.76, 0.72, 0.02), M.woodDark, 0.5, 1.5, -0.04, 0, 0, this._aptDoorPivot);
    this._put(new THREE.BoxGeometry(0.13, 0.025, 0.03), M.metal, 0.86, 1.02, -0.055, 0, 0, this._aptDoorPivot);
    this._put(new THREE.CylinderGeometry(0.028, 0.028, 0.015, 12), M.metal, 0.9, 1.02, -0.05, 0, Math.PI / 2, this._aptDoorPivot);
    this._put(new THREE.CylinderGeometry(0.015, 0.015, 0.02, 10), M.metal, 0.5, 1.62, -0.04, 0, Math.PI / 2, this._aptDoorPivot);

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
    plate.position.set(0.5, 1.84, -0.036);
    plate.rotation.y = Math.PI;
    this._aptDoorPivot.add(plate);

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

  /**
   * Warm interior hallway of Apartment Nr. 14 visible immediately when opening the apartment door!
   */
  _buildApartmentHallPreview() {
    const M = this._m;
    const g = new THREE.Group();
    g.visible = Math.abs(this._aptDoorAngle) > 0.02;
    this._group.add(g);
    this._aptPreviewGroup = g;

    const zStart = TOP_WALL_Z + 0.14;
    const depth = 3.8;
    const zMid = zStart + depth / 2;

    this._put(new THREE.PlaneGeometry(3.2, depth), M.aptFloor, 0, 0.005, zMid, 0, -Math.PI / 2, g);
    this._put(new THREE.PlaneGeometry(3.2, depth), M.ceiling, 0, CEIL_H, zMid, 0, Math.PI / 2, g);
    this._put(new THREE.BoxGeometry(0.12, CEIL_H, depth), M.wall, -1.12, CEIL_H / 2, zMid, 0, 0, g);
    this._put(new THREE.BoxGeometry(0.12, CEIL_H, depth), M.wall, 1.12, CEIL_H / 2, zMid, 0, 0, g);
    this._put(new THREE.BoxGeometry(2.4, CEIL_H, 0.12), M.wall, 0, CEIL_H / 2, zStart + depth, 0, 0, g);

    // Hallway welcome mat & shoe rack + hanging jacket matching ApartmentModule Flur
    this._put(new THREE.BoxGeometry(0.76, 0.016, 0.46), M.mat, 0, 0.01, zStart + 0.55, 0, 0, g);
    this._put(new THREE.BoxGeometry(0.42, 0.4, 0.28), M.woodDark, -0.72, 0.2, zStart + 0.24, 0, 0, g);
    this._put(new THREE.BoxGeometry(0.12, 0.56, 0.34), M.black, -0.96, 1.4, zStart + 0.52, 0, 0, g);

    // Warm apartment Flur ceiling light
    const ledMat = new THREE.MeshStandardMaterial({
      color: '#fff7e6',
      emissive: '#fff1d6',
      emissiveIntensity: 1.0
    });
    this._put(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 18), ledMat, 0, CEIL_H - 0.02, zStart + 1.4, 0, 0, g);
    const flurLight = new THREE.PointLight('#fff1d6', 1.35, 7.5, 1.6);
    flurLight.position.set(0, CEIL_H - 0.35, zStart + 1.4);
    g.add(flurLight);
  }

  _buildEntrance() {
    const M = this._m;
    const zIn = CORRIDOR_END_Z;
    const gY = GROUND_Y;

    const doorW = 1.12;
    const doorH = 2.16;

    // Outer steel frame around doorway & transom
    this._put(new THREE.BoxGeometry(0.09, doorH + 0.42, 0.18), M.steel, -doorW / 2 - 0.045, gY + (doorH + 0.42) / 2, zIn - 0.02);
    this._put(new THREE.BoxGeometry(0.09, doorH + 0.42, 0.18), M.steel, doorW / 2 + 0.045, gY + (doorH + 0.42) / 2, zIn - 0.02);
    this._put(new THREE.BoxGeometry(doorW + 0.24, 0.08, 0.18), M.steel, 0, gY + doorH + 0.04, zIn - 0.02);
    this._put(new THREE.BoxGeometry(doorW + 0.24, 0.08, 0.18), M.steel, 0, gY + doorH + 0.44, zIn - 0.02);

    this._streetDoorPivot = new THREE.Group();
    this._streetDoorPivot.position.set(-doorW / 2, 0, zIn - 0.04);
    this._streetDoorPivot.rotation.y = this._streetDoorAngle;
    this._group.add(this._streetDoorPivot);

    const leafW = doorW - 0.04;
    // Clear glass pane framed by sleek steel stiles & bottom kickplate
    this._put(new THREE.BoxGeometry(leafW - 0.16, doorH - 0.4, 0.03), M.doorGlass, doorW / 2, gY + 1.24, 0, 0, 0, this._streetDoorPivot);
    this._put(new THREE.BoxGeometry(0.08, doorH - 0.04, 0.06), M.steel, 0.06, gY + doorH / 2, 0, 0, 0, this._streetDoorPivot);
    this._put(new THREE.BoxGeometry(0.08, doorH - 0.04, 0.06), M.steel, doorW - 0.06, gY + doorH / 2, 0, 0, 0, this._streetDoorPivot);
    this._put(new THREE.BoxGeometry(leafW, 0.1, 0.06), M.steel, doorW / 2, gY + doorH - 0.07, 0, 0, 0, this._streetDoorPivot);
    this._put(new THREE.BoxGeometry(leafW, 0.28, 0.06), M.steel, doorW / 2, gY + 0.16, 0, 0, 0, this._streetDoorPivot);
    // Horizontal push bar
    this._put(new THREE.BoxGeometry(leafW - 0.12, 0.045, 0.045), M.metal, doorW / 2, gY + 1.05, 0.07, 0, 0, this._streetDoorPivot);
    this._put(new THREE.BoxGeometry(0.04, 0.045, 0.09), M.metal, 0.14, gY + 1.05, 0.03, 0, 0, this._streetDoorPivot);
    this._put(new THREE.BoxGeometry(0.04, 0.045, 0.09), M.metal, doorW - 0.14, gY + 1.05, 0.03, 0, 0, this._streetDoorPivot);

    // Clear glass transom window above door
    this._put(new THREE.BoxGeometry(doorW - 0.06, 0.34, 0.03), M.doorGlass, 0, gY + doorH + 0.24, zIn - 0.02);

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

    // Lightweight static wayfinding cues (MeshBasicMaterial, no lights/shadows/rAF; disposed on scene traverse)
    const mailAccentMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
    const mailFrame = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.86), mailAccentMat);
    mailFrame.position.set(-0.87, gY + 1.35, zIn + 0.112);
    this._group.add(mailFrame);
    const mailTab = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.045), mailAccentMat);
    mailTab.position.set(-0.87, gY + 1.805, zIn + 0.116);
    this._group.add(mailTab);

    const exitMatMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.42
    });
    const exitMat = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.62), exitMatMat);
    exitMat.rotation.x = -Math.PI / 2;
    exitMat.position.set(0, gY + 0.008, zIn + 0.42);
    this._group.add(exitMat);
    const exitBorderMat = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0.78
    });
    const exitEdge = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.055), exitBorderMat);
    exitEdge.rotation.x = -Math.PI / 2;
    exitEdge.position.set(0, gY + 0.01, zIn + 0.13);
    this._group.add(exitEdge);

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

  /**
   * Real living German street (sidewalk, Radweg, asphalt road, passing cars, trees & buildings)
   * visible directly through the transparent glass Haustür as you descend the stairs!
   */
  _buildStreetOutsidePreview(dp) {
    const S = (o) => new THREE.MeshStandardMaterial(o);
    const g = new THREE.Group();
    this._group.add(g);
    this._streetPreviewGroup = g;

    const zDoor = CORRIDOR_END_Z - 0.14; // -5.29
    const gY = GROUND_Y;                 // -2.8
    const isNight = dp === 'night';
    const isSunset = dp === 'sunset';

    // Daylight / evening directional sun lighting the street outside
    const sun = new THREE.DirectionalLight(
      isNight ? '#93c5fd' : isSunset ? '#fb923c' : '#fffbeb',
      isNight ? 0.45 : 1.35
    );
    sun.position.set(12, 18, -14);
    g.add(sun);

    const paveMat = S({ color: '#9ca3af', roughness: 0.88 });
    const curbMat = S({ color: '#cbd5e1', roughness: 0.8 });
    const radMat = S({ color: '#991b1b', roughness: 0.85 });
    const roadMat = S({ color: '#374151', roughness: 0.9 });
    const dashMat = S({ color: '#f3f4f6', roughness: 0.7 });
    const trunkMat = S({ color: '#5c4033', roughness: 0.9 });
    const leafMat = S({ color: isNight ? '#1e4620' : '#2f6f3e', roughness: 0.85 });
    const poleMat = S({ color: '#334155', roughness: 0.45, metalness: 0.4 });
    const bulbMat = S({
      color: '#fef9c3',
      emissive: '#fde047',
      emissiveIntensity: isNight || isSunset ? 1.8 : 0.12
    });

    // Near sidewalk outside Haus Nr. 14
    this._put(new THREE.BoxGeometry(56, 0.14, 4.35), paveMat, 0, gY - 0.07, zDoor - 2.18, 0, 0, g);
    this._put(new THREE.BoxGeometry(56, 0.16, 0.18), curbMat, 0, gY - 0.06, zDoor - 4.35, 0, 0, g);
    // Red German Radweg (bike lane)
    this._put(new THREE.PlaneGeometry(56, 0.95), radMat, 0, gY + 0.008, zDoor - 3.75, 0, -Math.PI / 2, g);

    // Asphalt road + white dashed lane center line
    this._put(new THREE.PlaneGeometry(56, 8.2), roadMat, 0, gY - 0.14, zDoor - 8.5, 0, -Math.PI / 2, g);
    for (let x = -22; x <= 22; x += 5.5) {
      this._put(new THREE.PlaneGeometry(2.4, 0.15), dashMat, x, gY - 0.132, zDoor - 8.5, 0, -Math.PI / 2, g);
    }

    // Opposite sidewalk & curb
    this._put(new THREE.BoxGeometry(56, 0.14, 4.4), paveMat, 0, gY - 0.07, zDoor - 14.8, 0, 0, g);
    this._put(new THREE.BoxGeometry(56, 0.16, 0.18), curbMat, 0, gY - 0.06, zDoor - 12.6, 0, 0, g);

    // Opposite German apartment buildings across Lindenstraße
    const bColors = ['#d9c39b', '#c8b898', '#cbd5e1', '#d4a585'];
    const winDark = S({ color: '#1b2838', roughness: 0.18, metalness: 0.3 });
    const winLit = S({
      color: '#fef3c7',
      emissive: '#f59e0b',
      emissiveIntensity: isNight ? 0.9 : isSunset ? 0.55 : 0.1
    });
    const roofMat = S({ color: '#7c2d12', roughness: 0.85 });

    [-16, -5.2, 5.6, 16.4].forEach((bx, idx) => {
      const h = 10.5 + (idx % 2) * 1.8;
      this._put(new THREE.BoxGeometry(10.2, h, 5.4), S({ color: bColors[idx % bColors.length], roughness: 0.88 }), bx, gY + h / 2, zDoor - 19.6, 0, 0, g);
      this._put(new THREE.BoxGeometry(10.5, 0.55, 5.7), roofMat, bx, gY + h + 0.25, zDoor - 19.6, 0, 0, g);
      for (let r = 0; r < 3; r++) {
        for (let c = -1; c <= 1; c++) {
          this._put(
            new THREE.PlaneGeometry(1.15, 1.45),
            (idx + r + c) % 2 === 0 ? winLit : winDark,
            bx + c * 2.8,
            gY + 2.2 + r * 2.7,
            zDoor - 16.86,
            0, 0, g
          );
        }
      }
    });

    // Trees & streetlamps lining the street
    [-11, -2.2, 6.8, 15].forEach((tx) => {
      this._put(new THREE.CylinderGeometry(0.16, 0.22, 2.2, 8), trunkMat, tx, gY + 1.1, zDoor - 13.3, 0, 0, g);
      this._put(new THREE.SphereGeometry(1.35, 10, 8), leafMat, tx, gY + 2.8, zDoor - 13.3, 0, 0, g);

      this._put(new THREE.CylinderGeometry(0.06, 0.08, 4.6, 8), poleMat, tx - 3.0, gY + 2.3, zDoor - 4.2, 0, 0, g);
      this._put(new THREE.BoxGeometry(0.28, 0.1, 0.45), bulbMat, tx - 3.0, gY + 4.5, zDoor - 4.7, 0, 0, g);
    });

    // Live passing cars visible right through the glass Haustür!
    const carSpecs = [
      { x: -16, z: zDoor - 6.5, dir: 1, speed: 7.2, color: '#1e3a8a' },
      { x: 18, z: zDoor - 10.4, dir: -1, speed: 8.4, color: '#e2e8f0' }
    ];
    const headMat = S({ color: '#fffbeb', emissive: '#fef9c3', emissiveIntensity: 1.4 });
    const tailMat = S({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 1.0 });

    carSpecs.forEach((spec) => {
      const cg = new THREE.Group();
      const cMat = S({ color: spec.color, roughness: 0.35, metalness: 0.35 });
      this._put(new THREE.BoxGeometry(4.0, 0.68, 1.68), cMat, 0, 0.56, 0, 0, 0, cg);
      this._put(new THREE.BoxGeometry(2.0, 0.54, 1.48), cMat, -0.15 * spec.dir, 1.12, 0, 0, 0, cg);
      this._put(new THREE.BoxGeometry(0.08, 0.16, 1.2), headMat, 2.02 * spec.dir, 0.62, 0, 0, 0, cg);
      this._put(new THREE.BoxGeometry(0.08, 0.16, 1.2), tailMat, -2.02 * spec.dir, 0.64, 0, 0, 0, cg);
      cg.position.set(spec.x, gY - 0.14, spec.z);
      g.add(cg);
      this._outsideCars.push({ group: cg, ...spec });
    });
  }

  _buildDetails() {
    const M = this._m;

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

    this._put(new THREE.BoxGeometry(0.92, 0.02, 0.52), M.mat, 0, 0.012, 3.25);

    this._put(new THREE.CylinderGeometry(0.075, 0.075, 0.5, 16), M.red, 1.0, GROUND_Y + 0.75, -4.82);
    this._put(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 10), M.black, 1.0, GROUND_Y + 1.05, -4.82);
    this._put(new THREE.BoxGeometry(0.1, 0.05, 0.08), M.steel, 1.0, GROUND_Y + 0.95, -4.87);
  }

  _buildLamps() {
    const M = this._m;
    const spots = [
      { x: 0, y: CEIL_H, z: 2.95 },
      { x: 0, y: -FLIGHT_RISE + CEIL_H, z: (MID_Z0 + MID_Z1) / 2 },
      { x: 0, y: 0, z: -4.0 }
    ];

    spots.forEach((s) => {
      this._put(new THREE.CylinderGeometry(0.16, 0.18, 0.05, 20), M.trim, s.x, s.y - 0.03, s.z);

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

  _bindControls() {
    const joyZone = this.root.querySelector('#st-joy-zone');
    const joyKnob = this.root.querySelector('#st-joy-knob');
    const canvasWrap = this.root.querySelector('#st-canvas-wrap');

    const onJoyDown = (e) => {
      if (this._transitioning || this._dialogueOpen) return;
      e.stopPropagation();
      this._joyPointerId = e.pointerId;
      const r = joyZone.getBoundingClientRect();
      this._joyOrigin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      this._updateJoy(e.clientX, e.clientY, joyKnob);
    };

    const onPointerMove = (e) => {
      if (this._dialogueOpen) return;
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
      if (this._transitioning || this._dialogueOpen) return;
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
      if (this._dialogueOpen || isFullScreenUIOverlayOpen(this.root)) return;
      this._keys[e.code] = true;
      if (e.code === 'KeyE') {
        if (this._currentInteract) this._triggerInteract(this._currentInteract.id);
        else if (this._currentTalkTarget) this._openNpcDialogue(this._currentTalkTarget);
      }
    };
    const onKeyUp = (e) => {
      this._keys[e.code] = false;
    };
    const onBlur = () => {
      this._keys = {};
      this._joyVec = { x: 0, y: 0 };
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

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
    this.root.querySelector('#st-talk-btn')?.addEventListener('click', () => {
      if (this._currentTalkTarget) this._openNpcDialogue(this._currentTalkTarget);
    });

    this._unbind = () => {
      joyZone.removeEventListener('pointerdown', onJoyDown);
      canvasWrap.removeEventListener('pointerdown', onLookDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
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
    knob.style.transform = `translate(${dx}px,${dy}px)`;
  }

  _checkInteractables() {
    if (this._transitioning || this._dialogueOpen || isFullScreenUIOverlayOpen(this.root)) {
      this._currentInteract = null;
      this._currentTalkTarget = null;
      this.root?.querySelector('#st-interact-btn')?.classList.remove('visible');
      this.root?.querySelector('#st-talk-btn')?.classList.remove('visible');
      return;
    }

    const p = this._playerPos;
    let found = null;

    if (p.z > 2.85 && Math.abs(p.x) < 0.95) {
      found = {
        id: 'aptDoor',
        label: this._aptDoorOpen
          ? this._tr('🚪 إغلاق باب الشقة (رقم 14)', '🚪 Wohnungstür schließen', '🚪 Close Apartment Door')
          : this._tr('🚪 افتح باب شقتك (رقم 14)', '🚪 Wohnung Nr. 14 öffnen', '🚪 Open Apartment Door Nr. 14')
      };
    } else if (Math.hypot(p.x - (-0.87), p.z - (CORRIDOR_END_Z + 0.12)) < 1.25 && Math.abs(p.y - GROUND_Y) < 0.9 && p.x < -0.25) {
      const unread = mailboxSystem.getUnreadCount?.() || 0;
      const badge = unread > 0 ? ` (${unread})` : '';
      found = {
        id: 'mailbox',
        label: this._tr(`📬 صندوق البريد (Briefkasten)${badge}`, `📬 Briefkasten öffnen${badge}`, `📬 Open Mailbox${badge}`)
      };
    } else if (p.z < CORRIDOR_END_Z + 1.15 && Math.abs(p.x) < 0.95) {
      found = {
        id: 'streetDoor',
        label: this._streetDoorOpen
          ? this._tr('🚪 إغلاق باب العمارة', '🚪 Haustür schließen', '🚪 Close Building Door')
          : this._tr('🚪 افتح باب العمارة للشارع (EG)', '🚪 Haustür öffnen (EG)', '🚪 Open Building Door (EG)')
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

    let talkTarget = null;
    if (this._recurringNpc && Math.hypot(p.x - this._recurringNpc.x, p.z - this._recurringNpc.z) < 2.45) {
      talkTarget = this._recurringNpc;
    }
    this._currentTalkTarget = talkTarget;
    const talkBtn = this.root?.querySelector('#st-talk-btn');
    if (talkBtn) {
      if (talkTarget) {
        const lbl = this._tr(`💬 تحدّث مع ${talkTarget.name}`, `💬 Mit ${talkTarget.name} sprechen`, `💬 Talk to ${talkTarget.name}`);
        if (talkBtn.textContent !== lbl) talkBtn.textContent = lbl;
        talkBtn.classList.add('visible');
      } else {
        talkBtn.classList.remove('visible');
      }
    }
  }

  _openNpcDialogue(npc) {
    if (!npc || !npc.charId || this._dialogueOpen || this._transitioning || !this._dialogueUI) return;
    const clock = getScheduleClockSnapshot();
    const day = Math.max(1, Math.floor(Number(gameState.state?.time?.day) || 1));
    const memory = getEncounterRecord(npc.charId);
    const dialogue = buildCharacterDialogue(npc.charId, {
      sceneId: 'stairwell',
      dow: clock.dow,
      hour: clock.hour,
      rain: 0,
      day,
      lang: this._lang(),
      memory
    });
    if (!dialogue) return;

    this._dialogueOpen = true;
    this._recurringLocked = true;
    this._joyVec = { x: 0, y: 0 };
    this._currentInteract = null;
    this._currentTalkTarget = null;
    this.root?.querySelector('#st-interact-btn')?.classList.remove('visible');
    this.root?.querySelector('#st-talk-btn')?.classList.remove('visible');
    recordEncounterOpen(npc.charId, { day, openingId: dialogue.openingId });

    this._dialogueUI.open(dialogue, {
      onChoice: (ch) => {
        if (ch?.topicKey) recordEncounterTopic(npc.charId, ch.topicKey);
      },
      onClose: () => {
        this._dialogueOpen = false;
        this._recurringLocked = false;
        this._recurringLockTimer = Math.max(this._recurringLockTimer, 1.5);
      }
    });
  }

  _triggerInteract(id) {
    if (this._transitioning) return;

    if (id === 'aptDoor') {
      this._aptDoorOpen = !this._aptDoorOpen;
      this._aptDoorTarget = this._aptDoorOpen ? -1.38 : 0;
      this._sfx('door');
      this._toast(
        this._aptDoorOpen
          ? this._tr('🚪 الباب مفتوح — امشِ للدخول إلى شقتك', '🚪 Tür offen — geh in deine Wohnung', '🚪 Door open — walk inside your apartment')
          : this._tr('🚪 أغلقت باب الشقة', '🚪 Wohnungstür geschlossen', '🚪 Closed apartment door')
      );
    } else if (id === 'mailbox') {
      this._joyVec = { x: 0, y: 0 };
      mailboxSystem.openLetterViewerModal();
    } else if (id === 'streetDoor') {
      this._streetDoorOpen = !this._streetDoorOpen;
      this._streetDoorTarget = this._streetDoorOpen ? 1.32 : 0;
      this._sfx('door');
      this._toast(
        this._streetDoorOpen
          ? this._tr('🚪 الباب مفتوح — امشِ للخروج إلى الشارع', '🚪 Tür offen — geh raus auf die Straße', '🚪 Door open — walk out to the street')
          : this._tr('🚪 أغلقت باب العمارة', '🚪 Haustür geschlossen', '🚪 Closed building door')
      );
    }
  }

  _goBack() {
    if (!this._active) return;
    const cb = this.onBackToApartment;
    const ret = { yaw: this._yaw + Math.PI, pitch: this._pitch };
    this.destroy();
    cb(ret);
  }

  _goStreet() {
    if (!this._active) return;
    const cb = this.onReachStreet;
    const exitInfo = { yaw: this._yaw, pitch: this._pitch };
    this.destroy();
    cb(exitInfo);
  }

  _loop() {
    if (!this._active) return;
    this._rafId = requestAnimationFrame(() => this._loop());
    const now = performance.now();
    if (document.hidden || isFullScreenUIOverlayOpen(this.root)) {
      this._clock.getDelta();
      this._lastRenderTime = 0;
      return;
    }
    if (!shouldRenderFrame(this._lastRenderTime || 0, now)) return;
    this._lastRenderTime = now;

    const dt = Math.min(this._clock.getDelta(), 0.05);
    this._updateDoors(dt);
    this._updateOutsidePreview(dt);
    this._updateWalk(dt);
    this._updateLamps(dt);
    this._updateRecurringNeighbor(dt);
    this._updateHud();

    this._renderer.render(this._scene, this._camera);
  }

  _updateDoors(dt) {
    const k = Math.min(1, dt * 6.5);
    if (this._aptDoorPivot) {
      this._aptDoorAngle += (this._aptDoorTarget - this._aptDoorAngle) * k;
      this._aptDoorPivot.rotation.y = this._aptDoorAngle;
    }
    if (this._streetDoorPivot) {
      this._streetDoorAngle += (this._streetDoorTarget - this._streetDoorAngle) * k;
      this._streetDoorPivot.rotation.y = this._streetDoorAngle;
    }
    if (this._aptPreviewGroup) {
      this._aptPreviewGroup.visible = Math.abs(this._aptDoorAngle) > 0.015 || this._aptDoorOpen;
    }
  }

  _updateOutsidePreview(dt) {
    if (!this._streetPreviewGroup) return;
    // Zone culling: only render street outside once descending toward EG
    const showStreet = this._playerPos.z < 1.0 || this._streetDoorOpen || this._streetDoorAngle > 0.02;
    this._streetPreviewGroup.visible = showStreet;
    if (!showStreet) return;

    for (const c of this._outsideCars) {
      c.x += c.dir * c.speed * dt;
      if (c.dir > 0 && c.x > 26) c.x = -26;
      if (c.dir < 0 && c.x < -26) c.x = 26;
      c.group.position.x = c.x;
    }
  }

  _updateWalk(dt) {
    if (this._transitioning) {
      this._joyVec = { x: 0, y: 0 };
    }

    let moveZ = this._joyVec.y;
    let moveX = this._joyVec.x;
    if (!this._transitioning) {
      if (this._keys.KeyW || this._keys.ArrowUp) moveZ -= 1;
      if (this._keys.KeyS || this._keys.ArrowDown) moveZ += 1;
      if (this._keys.KeyA || this._keys.ArrowLeft) moveX -= 1;
      if (this._keys.KeyD || this._keys.ArrowRight) moveX += 1;
    }

    const len = Math.hypot(moveX, moveZ);
    if (len > 0.08 && !this._transitioning) {
      const nX = moveX / Math.max(1, len);
      const nZ = moveZ / Math.max(1, len);
      const speed = 3.85 * dt;

      const sin = Math.sin(this._yaw);
      const cos = Math.cos(this._yaw);
      const dx = (-sin * -nZ + cos * nX) * speed;
      const dz = (-cos * -nZ - sin * nX) * speed;

      let nextX = this._playerPos.x + dx;
      let nextZ = this._playerPos.z + dz;

      nextX = Math.max(-0.95, Math.min(0.95, nextX));

      const canPassApt = this._aptDoorOpen && this._aptDoorAngle < -0.55 && Math.abs(nextX) < 0.42;
      const canPassStreet = this._streetDoorOpen && this._streetDoorAngle > 0.55 && Math.abs(nextX) < 0.48;

      const maxZ = canPassApt ? TOP_WALL_Z + 0.55 : TOP_WALL_Z - 0.35;
      const minZ = canPassStreet ? CORRIDOR_END_Z - 0.55 : CORRIDOR_END_Z + 0.38;
      nextZ = Math.max(minZ, Math.min(maxZ, nextZ));

      this._playerPos.x = nextX;
      this._playerPos.z = nextZ;
      this._walkBob += dt * 8.5 * Math.min(1, len);

      const stepPhase = Math.floor(this._walkBob / Math.PI);
      if (stepPhase !== this._lastStepPhase) {
        this._lastStepPhase = stepPhase;
        this._sfx('step');
      }
    } else {
      this._walkBob = 0;
    }

    // Seamless walk-through triggers!
    if (!this._transitioning && this._aptDoorOpen && this._playerPos.z > TOP_WALL_Z + 0.16) {
      this._transitioning = true;
      this._joyVec = { x: 0, y: 0 };
      this._crossfadeSwap(() => this._goBack());
      return;
    }
    if (!this._transitioning && this._streetDoorOpen && this._playerPos.z < CORRIDOR_END_Z - 0.24) {
      this._transitioning = true;
      this._joyVec = { x: 0, y: 0 };
      this._crossfadeSwap(() => this._goStreet());
      return;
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

    this._hands?.update(dt, {
      moving: len > 0.08 && !this._transitioning,
      speed: len * 2.6,
      bobTime: this._walkBob
    });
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

  destroy() {
    this._active = false;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    clearTimeout(this._toastTimer);
    this._toastTimer = null;
    clearTimeout(this._swapTimer);
    this._swapTimer = null;
    this._swapVeil?.remove();
    this._swapVeil = null;
    this._dialogueUI?.destroy();
    this._dialogueUI = null;
    this._dialogueOpen = false;
    this._recurringLocked = false;
    this._currentTalkTarget = null;
    if (this._unbind) {
      this._unbind();
      this._unbind = null;
    }
    this._audioCtx = null;
    this._hands?.dispose();
    if (this._scene) {
      this._scene.traverse((obj) => {
        if (obj.geometry) safeDisposeGeo(obj.geometry);
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => safeDisposeMat(m, false));
          else safeDisposeMat(obj.material, false);
        }
      });
      this._scene = null;
    }
    this._textures.forEach((t) => safeDisposeTex(t));
    this._textures = [];
    this._outsideCars = [];
    this._recurringNpc = null;
    this._recurringLockTimer = 0;
    this._recurringScheduleAccum = 0;
    if (this._renderer) {
      disposeRendererPMREM(this._renderer);
      this._renderer.dispose();
      this._renderer.forceContextLoss();
      this._renderer = null;
    }
    this.root?.remove();
    document.getElementById('st-stair-styles')?.remove();
  }
}

/* ==================================================================== */
/*  Launcher                                                             */
/* ==================================================================== */

let activeStairwell = null;

export function destroyStairwell() {
  if (activeStairwell) {
    activeStairwell.destroy();
    activeStairwell = null;
  }
}

export function launchStairwell({
  startAt = 'top',
  initialYaw = null,
  initialPitch = null,
  onBackToApartment = () => {},
  onReachStreet = () => {}
} = {}) {
  destroyStairwell();
  activeStairwell = new StairwellScene({
    startAt,
    initialYaw,
    initialPitch,
    onBackToApartment: (ret) => {
      activeStairwell = null;
      onBackToApartment(ret);
    },
    onReachStreet: (exitInfo) => {
      activeStairwell = null;
      onReachStreet(exitInfo);
    }
  });
}
