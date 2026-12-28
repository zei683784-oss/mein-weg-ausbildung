import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createPlasterTexture, createWoodTexture } from '../assets/ProceduralTextures.js';
import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { getEffectiveSfxVolume } from '../systems/SettingsSystem.js';
import { getUiLang, tr } from '../systems/I18nSystem.js';
import { eventBus } from '../core/EventBus.js';
import { FPSHandsModule } from '../player/FPSHandsModule.js';
import { openWorkdayMiniGame, getStationTaskMeta, cleanupActiveMiniGame } from './WorkdayMiniGames.js';
import { createContactShadowHelper } from '../systems/VisualUpgradePipeline.js';
import { pickCrosshairTarget, createCrosshairHUD } from '../systems/CrosshairAimSystem.js';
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
import {
  safeDisposeGeo,
  safeDisposeMat,
  safeDisposeTex,
  disposeRendererPMREM
} from '../core/GraphicsCache.js';
import { PhysicalITWorkSystem } from '../systems/PhysicalITWorkSystem.js';
import {
  getRendererThermalConfig,
  isFullScreenUIOverlayOpen,
  shouldRenderFrame
} from '../systems/SmartThermalOptimizer.js';
import { getSharedAudioContext, resumeSharedAudioContext } from '../systems/AudioAndPhone.js';

const EYE_H = 1.62;
const ROOM_HALF_W = 6.5;
const ROOM_MIN_Z = -7.5;
const ROOM_MAX_Z = 6.0;
const ROOM_H = 3.25;
const DOOR_Z = 5.95;

export class WorkdayInteriorScene {
  constructor(options = {}) {
    this.destination = options.destination || 'work'; // 'work' | 'school'
    this.tasks = Array.isArray(options.tasks) ? options.tasks : [];
    this.onComplete = options.onComplete || (() => {});

    this._active = true;
    this._modalOpen = false;
    this._dialogueOpen = false;
    this._dialogueUI = null;
    this._activeDialogueCharId = null;
    this._currentTalkNpc = null;
    this._finishing = false;
    this._textures = [];
    this._materials = new Set();
    this._colliders = [];
    this._npcs = [];
    this._rackLeds = [];
    this._stations = {};
    this._bonusUsed = false;
    this._shadows = null;
    this._crosshairHud = null;

    // Live 3D station visual hooks (updated by mini-games)
    this._weberScreenMesh = null;
    this._weberFixedMat = null;
    this._serverAlarmLight = null;
    this._serverAlarmMat = null;
    this._serverHasError = false;

    this._step = 0;
    this._score = 0;

    this._playerPos = new THREE.Vector3(0, 0, 4.92);
    this._yaw = 0;
    this._pitch = -0.04;
    this._walkBob = 0;
    this._lastStepPhase = 0;

    this._slideDoorL = null;
    this._slideDoorR = null;
    this._doorOpen = 0.85;
    this._beaconGroup = null;
    this._beaconRingMat = null;
    this._beaconBeamMat = null;

    this._hands = null;
    this._handsPivot = null;
    this._handsRoot = null;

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
    this._lastClockText = '';
    this._exitWarnCooldown = 0;

    this._assignTaskStations();
    this._mount();
  }

  _lang() {
    return getUiLang();
  }

  _tr(ar, de, en) {
    return tr(ar, de, en);
  }

  _skyHex() {
    const h = timeSystem.getNormalizedDayTime() * 24;
    if (h >= 6 && h < 10) return '#bddaf5';
    if (h >= 10 && h < 17) return '#9cc9f5';
    if (h >= 17 && h < 20.2) return '#eab080';
    return '#131d36';
  }

  _assignTaskStations() {
    const pool = this.destination === 'work'
      ? ['weber', 'server', 'azubi', 'manager']
      : ['netLab', 'studentDesk', 'teacher'];
    const used = new Set();
    const count = Math.max(3, this.tasks.length || 3);

    this._taskQueue = [];
    for (let idx = 0; idx < count; idx++) {
      const task = this.tasks[idx] || {};
      let st = task.station && pool.includes(task.station) ? task.station : pool[idx % pool.length];
      if (used.has(st)) {
        st = pool.find((p) => !used.has(p)) || st;
      }
      used.add(st);
      this._taskQueue.push({ task, stationId: st });
    }

    this._serverHasError =
      this.destination === 'work' &&
      this._taskQueue.some((t) => t.stationId === 'server');
  }

  _ensureAudio() {
    try {
      const ctx = resumeSharedAudioContext?.() || getSharedAudioContext?.();
      if (!ctx) return null;
      this._audioCtx = ctx;
      return ctx;
    } catch {
      return null;
    }
  }

  _sfx(type) {
    try {
      const volScale = getEffectiveSfxVolume();
      if (volScale <= 0.001) return;
      const ctx = this._ensureAudio();
      if (!ctx) return;
      const now = ctx.currentTime;
      const tone = (freq, dur, vol = 0.08, wave = 'sine', delay = 0) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + delay);
        g.gain.setValueAtTime(0.0001, now + delay);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * volScale), now + delay + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
        osc.connect(g).connect(ctx.destination);
        osc.onended = () => {
          try { osc.disconnect(); } catch { /* ignore */ }
          try { g.disconnect(); } catch { /* ignore */ }
        };
        osc.start(now + delay);
        osc.stop(now + delay + dur + 0.02);
      };

      if (type === 'step') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(118, now);
        osc.frequency.exponentialRampToValueAtTime(70, now + 0.06);
        g.gain.setValueAtTime(Math.max(0.0002, 0.03 * volScale), now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
        osc.connect(g).connect(ctx.destination);
        osc.onended = () => {
          try { osc.disconnect(); } catch { /* ignore */ }
          try { g.disconnect(); } catch { /* ignore */ }
        };
        osc.start(now);
        osc.stop(now + 0.09);
      } else if (type === 'ok') {
        tone(523.25, 0.11, 0.09, 'triangle', 0);
        tone(659.25, 0.11, 0.09, 'triangle', 0.08);
        tone(783.99, 0.2, 0.1, 'triangle', 0.16);
      } else if (type === 'wrong') {
        tone(220, 0.14, 0.08, 'triangle', 0);
        tone(175, 0.2, 0.07, 'triangle', 0.11);
      } else if (type === 'coffee') {
        tone(620, 0.08, 0.06, 'sine', 0);
        tone(840, 0.14, 0.07, 'sine', 0.09);
      } else if (type === 'done') {
        tone(523.25, 0.13, 0.1, 'triangle', 0);
        tone(659.25, 0.13, 0.1, 'triangle', 0.1);
        tone(783.99, 0.13, 0.1, 'triangle', 0.2);
        tone(1046.5, 0.28, 0.11, 'triangle', 0.3);
      } else if (type === 'door') {
        const len = Math.floor(ctx.sampleRate * 0.32);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filt = ctx.createBiquadFilter();
        filt.type = 'bandpass';
        filt.frequency.value = 1700;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.05, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
        src.connect(filt).connect(g).connect(ctx.destination);
        src.start(now);
      }
    } catch {
      // Ignore audio errors
    }
  }

  _trackTex(t) {
    if (t) this._textures.push(t);
    return t;
  }

  _mat(opts) {
    const m = new THREE.MeshStandardMaterial(opts);
    this._materials.add(m);
    return m;
  }

  _basicMat(opts) {
    const m = new THREE.MeshBasicMaterial(opts);
    this._materials.add(m);
    return m;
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

  _addBoxCollider(minX, maxX, minZ, maxZ) {
    this._colliders.push({ minX, maxX, minZ, maxZ });
  }

  _put(geo, mat, x, y, z, ry = 0, rx = 0, parent = this._world, shadow = false) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    if (shadow) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
    parent.add(m);
    return m;
  }

  _injectStyles() {
    document.getElementById('wi-interior-styles')?.remove();
    const s = document.createElement('style');
    s.id = 'wi-interior-styles';
    s.textContent = `
      .wi-root {
        position: fixed; inset: 0; z-index: 9550;
        background: #0f172a; overflow: hidden;
        pointer-events: auto !important;
        user-select: none; -webkit-user-select: none;
        touch-action: none;
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
        color: #f8fafc;
      }
      .wi-root * { box-sizing: border-box; }
      .wi-canvas-wrap { position: absolute; inset: 0; z-index: 1; }
      .wi-canvas-wrap canvas { width: 100% !important; height: 100% !important; display: block; }

      .wi-hud-top {
        position: absolute;
        top: calc(10px + env(safe-area-inset-top, 0px));
        left: calc(12px + env(safe-area-inset-left, 0px));
        right: calc(12px + env(safe-area-inset-right, 0px));
        z-index: 5;
        display: flex; justify-content: space-between; align-items: flex-start; gap: 10px;
        pointer-events: none;
      }
      .wi-chip {
        background: rgba(15, 23, 42, 0.86);
        border: 1px solid rgba(148, 163, 184, 0.34);
        backdrop-filter: blur(10px);
        padding: 7px 12px; border-radius: 12px;
        font-size: 0.77rem; font-weight: 700;
        display: flex; align-items: center; gap: 7px;
        pointer-events: auto;
      }
      .wi-objective {
        background: rgba(15, 23, 42, 0.88);
        border: 1px solid rgba(56, 189, 248, 0.45);
        backdrop-filter: blur(10px);
        padding: 7px 14px; border-radius: 999px;
        font-size: 0.79rem; font-weight: 700; color: #e0f2fe;
        text-align: center; max-width: 58%;
      }
      .wi-objective.done {
        border-color: rgba(74, 222, 128, 0.65);
        color: #dcfce7;
      }

      .wi-toast {
        position: absolute; top: calc(58px + env(safe-area-inset-top, 0px));
        left: 50%; transform: translateX(-50%);
        z-index: 16;
        background: rgba(15, 23, 42, 0.94);
        border: 1px solid rgba(56, 189, 248, 0.55);
        color: #f8fafc; padding: 8px 16px; border-radius: 999px;
        font-size: 0.81rem; font-weight: 700;
        opacity: 0; transition: opacity 0.24s ease;
        pointer-events: none; white-space: nowrap;
        max-width: 92vw; overflow: hidden; text-overflow: ellipsis;
      }
      .wi-toast.show { opacity: 1; }

      .wi-joy-zone {
        position: absolute;
        left: calc(18px + env(safe-area-inset-left, 0px));
        bottom: calc(18px + env(safe-area-inset-bottom, 0px));
        width: 118px; height: 118px; border-radius: 50%;
        background: rgba(15, 23, 42, 0.45);
        border: 2px solid rgba(255, 255, 255, 0.26);
        z-index: 6; display: flex; align-items: center; justify-content: center;
        pointer-events: auto !important; touch-action: none;
      }
      .wi-joy-knob {
        width: 48px; height: 48px; border-radius: 50%;
        background: radial-gradient(circle at 35% 35%, #7dd3fc, #0284c7);
        border: 2px solid rgba(255, 255, 255, 0.72);
        box-shadow: 0 4px 14px rgba(2, 132, 199, 0.45);
        pointer-events: none; transform: translate(0, 0);
      }

      .wi-action-wrap {
        position: absolute;
        right: calc(18px + env(safe-area-inset-right, 0px));
        bottom: calc(80px + env(safe-area-inset-bottom, 0px));
        z-index: 7; display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
        pointer-events: none;
      }
      .wi-interact-btn {
        display: none;
        background: linear-gradient(135deg, #38bdf8, #0284c7);
        color: #020617;
        border: 2px solid rgba(255, 255, 255, 0.75);
        padding: 12px 18px; border-radius: 14px;
        font-size: 0.87rem; font-weight: 800;
        box-shadow: 0 8px 24px rgba(14, 165, 233, 0.45);
        cursor: pointer; pointer-events: auto !important;
        animation: wiPulse 1.4s infinite;
      }
      .wi-interact-btn.visible { display: inline-flex; align-items: center; gap: 7px; }
      .wi-interact-btn.success {
        background: linear-gradient(135deg, #22c55e, #15803d);
        color: #022c22;
        box-shadow: 0 8px 24px rgba(34, 197, 94, 0.5);
      }
      .wi-interact-btn.danger {
        background: linear-gradient(135deg, #f87171, #dc2626);
        color: #fef2f2;
        border-color: rgba(254, 202, 202, 0.8);
        box-shadow: 0 8px 24px rgba(220, 38, 38, 0.45);
      }
      @keyframes wiPulse {
        0%, 100% { transform: scale(1); }
        50% { transform: scale(1.04); }
      }
      @media (max-height: 500px) {
        .wi-hud-top { top: calc(6px + env(safe-area-inset-top, 0px)); }
        .wi-chip { padding: 5px 9px; font-size: 0.69rem; }
        .wi-objective { padding: 5px 10px; font-size: 0.7rem; }
        .wi-joy-zone {
          left: calc(12px + env(safe-area-inset-left, 0px));
          bottom: calc(10px + env(safe-area-inset-bottom, 0px));
          width: 96px; height: 96px;
        }
        .wi-joy-knob { width: 40px; height: 40px; }
        .wi-action-wrap {
          right: calc(12px + env(safe-area-inset-right, 0px));
          bottom: calc(14px + env(safe-area-inset-bottom, 0px));
        }
        .wi-interact-btn { padding: 9px 14px; font-size: 0.78rem; border-radius: 12px; }
      }

      .wi-modal {
        position: absolute; inset: 0; z-index: 15;
        background: rgba(2, 6, 23, 0.68);
        backdrop-filter: blur(8px);
        display: none; align-items: center; justify-content: center;
        padding: 14px; pointer-events: auto !important;
      }
      .wi-modal.open { display: flex; }
      .wi-card {
        width: min(520px, 96vw);
        max-height: 90dvh; overflow-y: auto;
        background: linear-gradient(155deg, #0f172a 0%, #17253f 100%);
        border: 1px solid rgba(56, 189, 248, 0.45);
        border-radius: 20px; padding: 16px 18px;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.75);
      }
    `;
    document.head.appendChild(s);
  }

  _mount() {
    this._injectStyles();
    const isRtl = this._lang() === 'ar';
    const roomChip = this.destination === 'work' ? '🏢 TechNova IT' : '🏫 R204 · IT';

    this.root = document.createElement('div');
    this.root.className = 'wi-root';
    this.root.innerHTML = `
      <div class="wi-canvas-wrap" id="wi-canvas-wrap"></div>

      <div class="wi-hud-top" dir="${isRtl ? 'rtl' : 'ltr'}">
        <div class="wi-chip">
          <span>${roomChip}</span>
          <span>·</span>
          <span id="wi-dots">○○○</span>
          <span>·</span>
          <span id="wi-clock">🕒 ${timeSystem.getFormattedTime()}</span>
        </div>
        <div class="wi-objective" id="wi-objective"></div>
      </div>

      <div class="wi-toast" id="wi-toast"></div>

      <div class="wi-joy-zone" id="wi-joy-zone">
        <div class="wi-joy-knob" id="wi-joy-knob"></div>
      </div>

      <div class="wi-action-wrap">
        <button type="button" class="rc-talk-btn" id="wi-talk-btn"></button>
        <button type="button" class="wi-interact-btn" id="wi-interact-btn"></button>
      </div>

      <div class="wi-modal" id="wi-modal" dir="${isRtl ? 'rtl' : 'ltr'}">
        <div class="wi-card" id="wi-card"></div>
      </div>
    `;
    document.body.appendChild(this.root);
    this._dialogueUI = new RecurringDialogueUI(this.root);

    this._crosshairHud = createCrosshairHUD({
      parent: this.root,
      zIndex: 8
    });

    this._init3D();
    this._bindControls();
    this._updateObjectiveUI();

    setTimeout(() => {
      if (!this._active) return;
      if (this.destination === 'work') {
        this._toast(this._tr(
          '🏢 أهلاً بك في TechNova IT — وجّه النقطة نحو المحطة المضيئة لبدء أول مهمة!',
          '🏢 Willkommen bei TechNova IT — richte den Punkt auf die markierte Station!',
          '🏢 Welcome to TechNova IT — aim your crosshair at the glowing station!'
        ));
      } else {
        this._toast(this._tr(
          '🏫 أهلاً بك في المدرسة المهنية — وجّه النقطة نحو المحطة المضيئة لبدء الحصة!',
          '🏫 Willkommen in der Berufsschule — richte den Punkt auf die Station!',
          '🏫 Welcome to Berufsschule IT — aim your crosshair at the glowing station!'
        ));
      }
    }, 350);

    this._clock.start();
    this._loop();
  }

  _toast(msg) {
    const el = this.root?.querySelector('#wi-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  _setHandsVisible(v) {
    if (this._handsPivot) this._handsPivot.visible = v;
    else if (this._handsRoot) this._handsRoot.visible = v;
  }

  _init3D() {
    const wrap = this.root.querySelector('#wi-canvas-wrap');
    const w = Math.max(window.innerWidth, 320);
    const h = Math.max(window.innerHeight, 240);

    const skyHex = this._skyHex();
    this._scene = new THREE.Scene();
    this._scene.background = new THREE.Color(skyHex);
    this._scene.fog = new THREE.Fog('#d5dde8', 24, 52);

    this._camera = new THREE.PerspectiveCamera(64, w / h, 0.08, 55);
    this._camera.rotation.order = 'YXZ';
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
    this._renderer.shadowMap.enabled = thermalCfg.shadowsEnabled;
    this._renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    wrap.appendChild(this._renderer.domElement);

    const camBefore = new Set(this._camera.children);
    const sceneBefore = new Set(this._scene.children);
    this._hands = new FPSHandsModule(this._camera, this._scene);
    this._handsRoot =
      this._camera.children.find((c) => !camBefore.has(c)) ||
      this._scene.children.find((c) => !sceneBefore.has(c)) ||
      null;
    if (this._handsRoot && this._handsRoot.parent === this._camera) {
      const pivot = new THREE.Group();
      pivot.position.set(0, -0.09, 0.08);
      this._camera.remove(this._handsRoot);
      pivot.add(this._handsRoot);
      this._camera.add(pivot);
      this._handsPivot = pivot;
    }

    // Crisp 2-light architectural setup: cool fluorescent R204 classroom vs warm-balanced IT office
    const isSchool = this.destination === 'school';
    const hemi = new THREE.HemisphereLight(
      isSchool ? '#eef5ff' : '#fff6e8',
      isSchool ? '#c2c8d1' : '#c8b8a4',
      isSchool ? 1.05 : 1.02
    );
    const amb = new THREE.AmbientLight('#ffffff', 0.4);
    const sun = new THREE.DirectionalLight(isSchool ? '#f3f8ff' : '#fff5e2', isSchool ? 1.0 : 1.05);
    sun.position.set(-5.2, 6.8, 2.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 20;
    sun.shadow.camera.left = -8.5;
    sun.shadow.camera.right = 8.5;
    sun.shadow.camera.top = 8.5;
    sun.shadow.camera.bottom = -8.5;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.02;
    this._scene.add(hemi, amb, sun);

    this._world = new THREE.Group();
    this._scene.add(this._world);
    this._shadows = createContactShadowHelper(this._world);

    this._buildRoomShell();
    if (this.destination === 'work') {
      this._buildTechNovaOffice();
    } else {
      this._buildBerufsschule();
    }
    this._buildGuidanceBeacon();
  }

  /* ---------------- Architectural Textures ---------------- */

  _makeCeilingTileTex() {
    return this._canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#dde4ec';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#aeb9c7';
      g.lineWidth = 4;
      g.strokeRect(2, 2, w - 4, h - 4);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(w / 2, 0); g.lineTo(w / 2, h);
      g.moveTo(0, h / 2); g.lineTo(w, h / 2);
      g.stroke();
      g.fillStyle = 'rgba(100, 116, 139, 0.14)';
      for (let i = 0; i < 140; i++) {
        g.fillRect((i * 37) % w, (i * 71) % h, 2, 2);
      }
    }, 6, 6);
  }

  _makeWindowViewTex() {
    return this._canvasTex(384, 256, (g, w, h) => {
      const sky = g.createLinearGradient(0, 0, 0, h * 0.7);
      sky.addColorStop(0, '#60a5fa');
      sky.addColorStop(1, '#dbeafe');
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);

      g.fillStyle = 'rgba(255,255,255,0.72)';
      g.beginPath();
      g.ellipse(85, 58, 48, 18, 0, 0, Math.PI * 2);
      g.ellipse(275, 44, 62, 20, 0, 0, Math.PI * 2);
      g.fill();

      const bCols = ['#cbbba4', '#bcc8d4', '#d8be9a', '#adb9c6'];
      for (let i = 0; i < 4; i++) {
        const bx = i * 96 + 4;
        const bh = 95 + (i % 2) * 28;
        g.fillStyle = bCols[i];
        g.fillRect(bx, h - bh, 88, bh);
        g.fillStyle = '#9a3412';
        g.fillRect(bx - 2, h - bh - 12, 92, 14);
        g.fillStyle = '#334155';
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 3; c++) {
            g.fillRect(bx + 12 + c * 25, h - bh + 18 + r * 30, 14, 18);
          }
        }
      }

      g.fillStyle = '#2b6639';
      for (let tx = 20; tx < w; tx += 74) {
        g.beginPath();
        g.arc(tx, h - 14, 34, 0, Math.PI * 2);
        g.fill();
      }

      g.fillStyle = 'rgba(226, 232, 240, 0.9)';
      for (let sy = 4; sy < 46; sy += 8) {
        g.fillRect(0, sy, w, 5);
      }
    });
  }

  _makeSignTex(title, sub, bg, fg, border = '#38bdf8', w = 512, h = 128) {
    return this._canvasTex(w, h, (g) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = border;
      g.lineWidth = 6;
      g.strokeRect(4, 4, w - 8, h - 8);
      g.fillStyle = fg;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `bold ${sub ? 38 : 46}px sans-serif`;
      g.fillText(title, w / 2, sub ? h * 0.4 : h * 0.52);
      if (sub) {
        g.fillStyle = '#cbd5e1';
        g.font = 'bold 22px sans-serif';
        g.fillText(sub, w / 2, h * 0.74);
      }
    });
  }

  _makeScreenTex(mode) {
    return this._canvasTex(256, 160, (g, w, h) => {
      if (mode === 'error') {
        g.fillStyle = '#181426';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#dc2626';
        g.fillRect(16, 18, w - 32, 36);
        g.fillStyle = '#ffffff';
        g.font = 'bold 16px sans-serif';
        g.textAlign = 'center';
        g.fillText('⚠ KEIN NETZWERK', w / 2, 42);
        g.fillStyle = '#fca5a5';
        g.font = '13px monospace';
        g.fillText('ERR_DNS_PROBE_FAILED', w / 2, 86);
        g.fillStyle = '#334155';
        g.fillRect(38, 110, w - 76, 26);
        g.fillStyle = '#e2e8f0';
        g.font = 'bold 12px sans-serif';
        g.fillText('IT-Support gerufen...', w / 2, 127);
        return;
      }
      if (mode === 'fixed') {
        g.fillStyle = '#06281c';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#16a34a';
        g.fillRect(16, 18, w - 32, 36);
        g.fillStyle = '#ffffff';
        g.font = 'bold 15px sans-serif';
        g.textAlign = 'center';
        g.fillText('✓ NETZWERK VERBUNDEN', w / 2, 41);
        g.fillStyle = '#86efac';
        g.font = 'bold 13px monospace';
        g.fillText('LAN 1 Gbps · DNS 1.1.1.1', w / 2, 86);
        g.fillStyle = '#4ade80';
        g.font = '12px monospace';
        g.fillText('Ping: 11 ms — OK', w / 2, 118);
        return;
      }
      g.fillStyle = '#0b1220';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#172554';
      g.fillRect(0, 0, w, 16);
      ['#ef4444', '#facc15', '#22c55e'].forEach((c, i) => {
        g.fillStyle = c;
        g.beginPath();
        g.arc(10 + i * 11, 8, 3.2, 0, Math.PI * 2);
        g.fill();
      });
      if (mode === 'terminal') {
        g.fillStyle = '#4ade80';
        g.font = 'bold 12px monospace';
        g.fillText('$ systemctl status api', 12, 38);
        g.fillStyle = '#93c5fd';
        g.fillText('● active (running)', 12, 58);
        g.fillText('branch: v2.4.0-stable', 12, 78);
        g.fillStyle = '#fbbf24';
        g.fillText('$ git status', 12, 104);
        g.fillStyle = '#e2e8f0';
        g.fillText('working tree clean', 12, 124);
        g.fillStyle = '#4ade80';
        g.fillText('✓ HTTPS TLS 1.3 :443', 12, 145);
      } else {
        const cols = ['#60a5fa', '#a78bfa', '#34d399', '#fbbf24', '#f472b6'];
        for (let i = 0; i < 9; i++) {
          g.fillStyle = cols[i % cols.length];
          g.fillRect(14 + (i % 3) * 14, 30 + i * 13, 60 + ((i * 29) % 110), 6);
        }
      }
    });
  }

  _makeRackFrontTex(accent = '#38bdf8', alertRed = false) {
    return this._canvasTex(128, 384, (g, w, h) => {
      g.fillStyle = '#0b101b';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#475569';
      g.lineWidth = 4;
      g.strokeRect(2, 2, w - 4, h - 4);
      for (let u = 0; u < 14; u++) {
        const y = 12 + u * 26;
        g.fillStyle = u % 3 === 0 ? '#1e293b' : '#111827';
        g.fillRect(8, y, w - 16, 20);
        g.fillStyle = '#020617';
        for (let vx = 16; vx < 82; vx += 8) g.fillRect(vx, y + 6, 4, 8);
        g.fillStyle = alertRed && u < 5 ? '#ef4444' : u % 4 === 1 ? '#facc15' : '#22c55e';
        g.beginPath();
        g.arc(98, y + 10, 3.2, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = alertRed && u < 5 ? '#f87171' : u % 2 === 0 ? accent : '#4ade80';
        g.beginPath();
        g.arc(110, y + 10, 3.2, 0, Math.PI * 2);
        g.fill();
      }
    });
  }

  /* ---------------- Refined Realistic NPCs ---------------- */

  _buildNPC({
    name,
    charId = null,
    x,
    z,
    ry = 0,
    shirtCol = '#1e3a8a',
    hairCol = '#3b2416',
    skinCol = '#ebc3a1',
    seated = false,
    glasses = false
  }) {
    const lower = String(name || '').toLowerCase();
    const hairStyle =
      lower.includes('mia') ? 2 :
      lower.includes('weber') ? 2 :
      lower.includes('bergmann') || lower.includes('becker') || lower.includes('schneider') ? 1 :
      lower.includes('youssef') ? 3 :
      0;
    const hashIdx = lower.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

    const npc = buildStylizedNPC({
      idx: hashIdx,
      shirtCol,
      hairCol,
      skinCol,
      seated,
      glasses,
      hairStyle,
      hasLaptopBag: !seated && (lower.includes('bergmann') || lower.includes('becker') || lower.includes('schneider')),
      includeShadow: true
    });

    const g = npc.group;
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    const yOff = seated ? -0.34 : 0;

    const tagTex = this._canvasTex(256, 64, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
      ctx.beginPath();
      ctx.roundRect(12, 10, w - 24, h - 20, 22);
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(name, w / 2, h / 2 + 1);
    });
    const tagMat = new THREE.SpriteMaterial({ map: tagTex, transparent: true });
    this._materials.add(tagMat);
    const sprite = new THREE.Sprite(tagMat);
    sprite.scale.set(0.68, 0.17, 1);
    sprite.position.set(0, 1.84 + yOff, 0);
    g.add(sprite);

    this._world.add(g);
    this._npcs.push({
      charId,
      name,
      x,
      z,
      group: g,
      torso: npc.torso,
      headPivot: npc.headPivot,
      baseY: npc.baseY,
      phase: (hashIdx % 13) * 0.48
    });
    return g;
  }

  /* ---------------- Rich-Contrast Architectural Shell ---------------- */

  _buildRoomShell() {
    const isWork = this.destination === 'work';
    const W = ROOM_HALF_W * 2;
    const D = ROOM_MAX_Z - ROOM_MIN_Z;
    const zC = (ROOM_MIN_Z + ROOM_MAX_Z) / 2;

    const wallTex = this._trackTex(createPlasterTexture(isWork ? '#d5dde6' : '#ddd7ca', 4, 2));
    const ceilTex = this._makeCeilingTileTex();
    const floorTex = isWork
      ? this._trackTex(createWoodTexture('#b0895c', '#88633c', 6, 6))
      : this._canvasTex(256, 256, (g, w, h) => {
          g.fillStyle = '#626c7a';
          g.fillRect(0, 0, w, h);
          const drawTile = (tx, ty, tw, th, base) => {
            g.fillStyle = base;
            g.fillRect(tx, ty, tw, th);
            for (let i = 0; i < 80; i++) {
              g.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)';
              g.fillRect(tx + ((i * 41) % tw), ty + ((i * 67) % th), 2, 2);
            }
          };
          drawTile(3, 3, 122, 122, '#828c99');
          drawTile(131, 131, 122, 122, '#7d8794');
          drawTile(131, 3, 122, 122, '#87919e');
          drawTile(3, 131, 122, 122, '#798390');
        }, 10, 10);

    const mWall = this._mat({ map: wallTex, roughness: 0.88 });
    const mAccentWall = this._mat({ color: isWork ? '#bccadd' : '#cac2b2', roughness: 0.9 });
    const mFloor = this._mat({ map: floorTex, roughness: isWork ? 0.56 : 0.44 });
    const mCeil = this._mat({
      map: ceilTex,
      color: '#edf2f7',
      emissive: '#cbd5e1',
      emissiveIntensity: 0.14,
      roughness: 0.92
    });
    const mAlu = this._mat({ color: '#8a98a8', roughness: 0.3, metalness: 0.68 });
    const mDark = this._mat({ color: '#273240', roughness: 0.46, metalness: 0.35 });
    const mLed = this._mat({ color: '#ffffff', emissive: '#f8fafc', emissiveIntensity: 1.38 });
    const mDoorGlass = this._mat({ color: '#93c5fd', transparent: true, opacity: 0.28, roughness: 0.08, metalness: 0.25 });

    const floorMesh = this._put(new THREE.PlaneGeometry(W, D), mFloor, 0, 0, zC, 0, -Math.PI / 2);
    floorMesh.receiveShadow = true;
    this._put(new THREE.PlaneGeometry(W, D), mCeil, 0, ROOM_H, zC, 0, Math.PI / 2);

    [-3.6, 0, 3.6].forEach((lx) => {
      [-4.8, -1.0, 2.8].forEach((lz) => {
        this._put(new THREE.BoxGeometry(1.58, 0.045, 0.5), mDark, lx, ROOM_H - 0.02, lz);
        this._put(new THREE.PlaneGeometry(1.46, 0.38), mLed, lx, ROOM_H - 0.045, lz, 0, Math.PI / 2);
      });
    });

    const backW = this._put(new THREE.BoxGeometry(W + 0.3, ROOM_H, 0.16), mAccentWall, 0, ROOM_H / 2, ROOM_MIN_Z - 0.08);
    const rightW = this._put(new THREE.BoxGeometry(0.16, ROOM_H, D + 0.3), mWall, ROOM_HALF_W + 0.08, ROOM_H / 2, zC);
    const leftW = this._put(new THREE.BoxGeometry(0.16, ROOM_H, D + 0.3), mWall, -ROOM_HALF_W - 0.08, ROOM_H / 2, zC);
    backW.receiveShadow = rightW.receiveShadow = leftW.receiveShadow = true;

    this._put(new THREE.BoxGeometry(W, 0.12, 0.04), mDark, 0, 0.06, ROOM_MIN_Z + 0.02);
    this._put(new THREE.BoxGeometry(0.04, 0.12, D), mDark, ROOM_HALF_W - 0.02, 0.06, zC);
    this._put(new THREE.BoxGeometry(0.04, 0.12, D), mDark, -ROOM_HALF_W + 0.02, 0.06, zC);

    this._put(new THREE.BoxGeometry(4.9, ROOM_H, 0.16), mWall, -4.05, ROOM_H / 2, ROOM_MAX_Z);
    this._put(new THREE.BoxGeometry(4.9, ROOM_H, 0.16), mWall, 4.05, ROOM_H / 2, ROOM_MAX_Z);
    this._put(new THREE.BoxGeometry(3.2, 0.58, 0.16), mWall, 0, ROOM_H - 0.29, ROOM_MAX_Z);

    this._put(new THREE.BoxGeometry(0.12, 2.7, 0.22), mAlu, -1.6, 1.35, DOOR_Z);
    this._put(new THREE.BoxGeometry(0.12, 2.7, 0.22), mAlu, 1.6, 1.35, DOOR_Z);
    this._put(new THREE.BoxGeometry(3.32, 0.1, 0.22), mAlu, 0, 2.72, DOOR_Z);
    this._slideDoorL = this._put(new THREE.BoxGeometry(1.52, 2.6, 0.05), mDoorGlass, -0.76, 1.3, DOOR_Z);
    this._slideDoorR = this._put(new THREE.BoxGeometry(1.52, 2.6, 0.05), mDoorGlass, 0.76, 1.3, DOOR_Z);

    this._put(new THREE.BoxGeometry(2.8, 0.015, 1.15), mDark, 0, 0.008, 5.18);
    this._exitMatHighlightMat = null;
    this._exitMatHighlight = null;

    // Grounded German illuminated overhead AUSGANG exit sign box above the glass door
    const exitTex = this._canvasTex(512, 160, (g, w, h) => {
      g.fillStyle = '#0f5132';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#ffffff';
      g.lineWidth = 8;
      g.strokeRect(8, 8, w - 16, h - 16);
      // Left ISO doorway + arrow motif
      g.fillStyle = '#f8fafc';
      g.fillRect(36, 30, 56, 100);
      g.fillStyle = '#15803d';
      g.beginPath();
      g.arc(68, 54, 10, 0, Math.PI * 2);
      g.fill();
      g.fillRect(60, 68, 16, 30);
      g.beginPath();
      g.moveTo(46, 114); g.lineTo(62, 92); g.lineTo(74, 92); g.lineTo(84, 114);
      g.lineTo(76, 114); g.lineTo(68, 99); g.lineTo(54, 114); g.closePath();
      g.fill();
      // Right direction arrow
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(426, 80); g.lineTo(458, 48); g.lineTo(458, 66); g.lineTo(482, 66);
      g.lineTo(482, 94); g.lineTo(458, 94); g.lineTo(458, 112); g.closePath();
      g.fill();
      // Crisp German label
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'bold 54px sans-serif';
      g.fillText('AUSGANG', 256, 70);
      g.fillStyle = '#bbf7d0';
      g.font = 'bold 21px sans-serif';
      g.fillText('Bus 42 · Ausgang', 256, 118);
    });
    const exitHousingMat = this._mat({ color: '#cbd5e1', roughness: 0.34, metalness: 0.62 });
    this._exitSignMat = this._mat({
      map: exitTex,
      color: '#d1fae5',
      emissive: '#16a34a',
      emissiveMap: exitTex,
      emissiveIntensity: 0.52,
      roughness: 0.25
    });
    const exitSignGroup = new THREE.Group();
    exitSignGroup.position.set(0, 2.93, DOOR_Z - 0.16);
    this._put(new THREE.BoxGeometry(1.18, 0.34, 0.11), exitHousingMat, 0, 0, 0, 0, 0, exitSignGroup);
    this._put(new THREE.BoxGeometry(0.05, 0.2, 0.05), exitHousingMat, -0.44, 0.26, 0, 0, 0, exitSignGroup);
    this._put(new THREE.BoxGeometry(0.05, 0.2, 0.05), exitHousingMat, 0.44, 0.26, 0, 0, 0, exitSignGroup);
    this._put(new THREE.PlaneGeometry(1.12, 0.29), this._exitSignMat, 0, 0, -0.058, Math.PI, 0, exitSignGroup);
    this._world.add(exitSignGroup);
    this._feierabendActive = false;

    const outWalk = this._mat({ color: '#64748b', roughness: 0.9 });
    this._put(new THREE.BoxGeometry(14, 0.1, 4.5), outWalk, 0, -0.05, DOOR_Z + 2.3);
    const outLeaf = this._mat({ color: '#2b6639', roughness: 0.84 });
    const outTrunk = this._mat({ color: '#5c4033', roughness: 0.9 });
    [-3.1, 3.2].forEach((tx) => {
      this._put(new THREE.CylinderGeometry(0.15, 0.19, 2.2, 8), outTrunk, tx, 1.1, DOOR_Z + 3.9);
      this._put(new THREE.SphereGeometry(1.15, 10, 8), outLeaf, tx, 2.7, DOOR_Z + 3.9);
    });

    const winViewTex = this._makeWindowViewTex();
    const winViewMat = this._basicMat({ map: winViewTex });
    const sillMat = this._mat({ color: '#e2e8f0', roughness: 0.48 });
    const sunPoolMat = new THREE.MeshBasicMaterial({
      color: '#fff7d6',
      transparent: true,
      opacity: 0.08,
      depthWrite: false
    });
    this._materials.add(sunPoolMat);

    [-1.4, 2.0].forEach((wz) => {
      const wx = -ROOM_HALF_W + 0.04;
      this._put(new THREE.BoxGeometry(0.1, 0.08, 2.52), mDark, wx, 2.52, wz);
      this._put(new THREE.BoxGeometry(0.16, 0.07, 2.6), sillMat, wx + 0.04, 0.82, wz);
      this._put(new THREE.BoxGeometry(0.1, 1.72, 0.08), mDark, wx, 1.67, wz - 1.24);
      this._put(new THREE.BoxGeometry(0.1, 1.72, 0.08), mDark, wx, 1.67, wz + 1.24);
      this._put(new THREE.BoxGeometry(0.06, 1.66, 0.055), mAlu, wx + 0.03, 1.67, wz);
      this._put(new THREE.BoxGeometry(0.05, 0.045, 2.42), mAlu, wx + 0.03, 2.15, wz);
      this._put(new THREE.PlaneGeometry(2.4, 1.64), winViewMat, wx + 0.015, 1.67, wz, Math.PI / 2);
      this._put(new RoundedBoxGeometry(0.12, 0.56, 1.45, 2, 0.02), sillMat, wx + 0.08, 0.44, wz, 0, 0, this._world, true);
      this._put(new THREE.PlaneGeometry(2.4, 2.1), sunPoolMat, -ROOM_HALF_W + 1.7, 0.008, wz, 0, -Math.PI / 2);
    });

    const potMat = this._mat({ color: '#334155', roughness: 0.52 });
    const soilMat = this._mat({ color: '#452c1e', roughness: 0.95 });
    const leafA = this._mat({ color: '#16a34a', roughness: 0.68 });
    const leafB = this._mat({ color: '#15803d', roughness: 0.72 });
    [[-5.65, 5.1], [5.65, 5.1]].forEach(([px, pz]) => {
      this._put(new RoundedBoxGeometry(0.56, 0.52, 0.56, 2, 0.04), potMat, px, 0.26, pz, 0, 0, this._world, true);
      this._put(new THREE.BoxGeometry(0.46, 0.04, 0.46), soilMat, px, 0.51, pz);
      this._put(new THREE.CylinderGeometry(0.03, 0.04, 0.58, 8), soilMat, px, 0.78, pz);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6;
        const leaf = this._put(
          new THREE.SphereGeometry(0.16, 8, 6),
          i % 2 ? leafA : leafB,
          px + Math.cos(a) * 0.2,
          0.95 + (i % 3) * 0.14,
          pz + Math.sin(a) * 0.2,
          0, 0, this._world, true
        );
        leaf.scale.set(1.5, 0.35, 1.0);
      }
      this._shadows.add(px, pz, 0.92, 0.92, 0.48);
      this._addBoxCollider(px - 0.36, px + 0.36, pz - 0.36, pz + 0.36);
    });
  }

  /* ---------------- Detailed Office / Student Workstation ---------------- */

  _buildDesk(cx, cz, ry, screenMode, mOak, mAlu, mDark, opts = {}) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = ry;

    const mPad = this._mat({ color: '#111827', roughness: 0.85 });
    const mCup = this._mat({ color: '#f8fafc', roughness: 0.25 });
    const mPaper = this._mat({ color: '#f8fafc', roughness: 0.9 });
    const mFolder = this._mat({ color: opts.folderCol || '#2563eb', roughness: 0.68 });
    const mChairFab = this._mat({ color: '#1e293b', roughness: 0.85 });

    this._put(new RoundedBoxGeometry(2.05, 0.05, 0.88, 2, 0.015), mOak, 0, 0.74, 0, 0, 0, g, true);
    [-0.92, 0.92].forEach((lx) => {
      this._put(new THREE.BoxGeometry(0.055, 0.72, 0.055), mAlu, lx, 0.36, 0, 0, 0, g, true);
      this._put(new THREE.BoxGeometry(0.07, 0.04, 0.68), mAlu, lx, 0.02, 0, 0, 0, g);
    });
    this._put(new THREE.BoxGeometry(1.8, 0.32, 0.025), mAlu, 0, 0.56, -0.36, 0, 0, g, true);

    const sTex = this._makeScreenTex(screenMode);
    this._put(new THREE.BoxGeometry(0.7, 0.42, 0.032), mDark, 0, 1.06, -0.22, 0, 0, g, true);
    this._put(new THREE.BoxGeometry(0.055, 0.22, 0.035), mAlu, 0, 0.85, -0.24, 0, 0, g);
    this._put(new THREE.BoxGeometry(0.24, 0.015, 0.16), mAlu, 0, 0.77, -0.22, 0, 0, g);
    const screenMesh = this._put(
      new THREE.PlaneGeometry(0.65, 0.37),
      this._basicMat({ map: sTex }),
      0, 1.06, -0.202, 0, 0, g
    );

    this._put(new THREE.BoxGeometry(0.78, 0.006, 0.32), mPad, 0.05, 0.768, 0.14, 0, 0, g);
    this._put(new RoundedBoxGeometry(0.42, 0.018, 0.13, 2, 0.005), mDark, -0.05, 0.78, 0.14, 0, 0, g);
    this._put(new RoundedBoxGeometry(0.065, 0.024, 0.1, 2, 0.012), mDark, 0.31, 0.782, 0.14, 0, 0, g);
    this._put(new THREE.CylinderGeometry(0.04, 0.036, 0.095, 12), mCup, -0.74, 0.81, 0.12, 0, 0, g);
    this._put(new THREE.BoxGeometry(0.22, 0.018, 0.28), mPaper, 0.72, 0.775, 0.1, 0.14, 0, g);
    this._put(new THREE.BoxGeometry(0.24, 0.045, 0.3), mFolder, 0.72, 0.79, -0.2, -0.1, 0, g);

    const ch = new THREE.Group();
    ch.position.set(0, 0, 0.68);
    this._put(new THREE.CylinderGeometry(0.028, 0.028, 0.34, 10), mAlu, 0, 0.24, 0, 0, 0, ch);
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      this._put(new THREE.BoxGeometry(0.032, 0.024, 0.24), mAlu, Math.sin(a) * 0.12, 0.075, Math.cos(a) * 0.12, a, 0, ch);
    }
    this._put(new RoundedBoxGeometry(0.48, 0.075, 0.46, 2, 0.03), mChairFab, 0, 0.45, 0, 0, 0, ch, true);
    this._put(new RoundedBoxGeometry(0.44, 0.52, 0.065, 2, 0.03), mChairFab, 0, 0.78, 0.21, 0, 0, ch, true);
    g.add(ch);

    this._world.add(g);
    this._shadows.add(cx, cz, 2.45, 1.5, 0.5);
    return { group: g, screenMesh };
  }

  _buildBookshelf(x, z, ry) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;

    const mFrame = this._mat({ color: '#334155', roughness: 0.52 });
    const mBack = this._mat({ color: '#cbd5e1', roughness: 0.75 });
    const binderCols = ['#1d4ed8', '#dc2626', '#15803d', '#0f172a', '#d97706', '#0284c7'];
    const binderMats = binderCols.map((c) => this._mat({ color: c, roughness: 0.65 }));

    this._put(new THREE.BoxGeometry(1.5, 1.82, 0.38), mBack, 0, 0.91, -0.02, 0, 0, g, true);
    [-0.73, 0.73].forEach((sx) => this._put(new THREE.BoxGeometry(0.04, 1.82, 0.4), mFrame, sx, 0.91, 0, 0, 0, g, true));
    [0.05, 0.48, 0.92, 1.36, 1.8].forEach((sy) => {
      this._put(new THREE.BoxGeometry(1.5, 0.035, 0.4), mFrame, 0, sy, 0, 0, 0, g);
    });

    [0.5, 0.94, 1.38].forEach((sy, row) => {
      for (let i = 0; i < 11; i++) {
        if ((i + row) % 5 === 0) continue;
        this._put(
          new THREE.BoxGeometry(0.082, 0.31, 0.28),
          binderMats[(i + row * 2) % binderMats.length],
          -0.58 + i * 0.115,
          sy + 0.17,
          0.02,
          0, 0, g
        );
      }
    });

    this._world.add(g);
    this._shadows.add(x, z, 0.9, 1.9, 0.52);
  }

  _buildGlassPartition(x, z, len, vertical, mGlass, mAlu) {
    const frameH = ROOM_H;
    if (vertical) {
      this._put(new THREE.BoxGeometry(0.045, frameH - 0.16, len), mGlass, x, frameH / 2, z);
      this._put(new THREE.BoxGeometry(0.08, 0.08, len + 0.04), mAlu, x, 0.04, z);
      this._put(new THREE.BoxGeometry(0.08, 0.08, len + 0.04), mAlu, x, frameH - 0.04, z);
      this._put(new THREE.BoxGeometry(0.08, frameH, 0.07), mAlu, x, frameH / 2, z - len / 2);
      this._put(new THREE.BoxGeometry(0.08, frameH, 0.07), mAlu, x, frameH / 2, z + len / 2);
      this._put(new THREE.BoxGeometry(0.07, frameH, 0.05), mAlu, x, frameH / 2, z);
    } else {
      this._put(new THREE.BoxGeometry(len, frameH - 0.16, 0.045), mGlass, x, frameH / 2, z);
      this._put(new THREE.BoxGeometry(len + 0.04, 0.08, 0.08), mAlu, x, 0.04, z);
      this._put(new THREE.BoxGeometry(len + 0.04, 0.08, 0.08), mAlu, x, frameH - 0.04, z);
      this._put(new THREE.BoxGeometry(0.07, frameH, 0.08), mAlu, x - len / 2, frameH / 2, z);
      this._put(new THREE.BoxGeometry(0.07, frameH, 0.08), mAlu, x + len / 2, frameH / 2, z);
      this._put(new THREE.BoxGeometry(0.05, frameH, 0.07), mAlu, x, frameH / 2, z);
    }
  }

  /* ---------------- 1. TechNova IT GmbH Office ---------------- */

  _buildTechNovaOffice() {
    const mOak = this._mat({ map: this._trackTex(createWoodTexture('#b88958', '#8d6238', 2, 1)), roughness: 0.54 });
    const mAlu = this._mat({ color: '#64748b', roughness: 0.3, metalness: 0.65 });
    const mDark = this._mat({ color: '#1e293b', roughness: 0.44, metalness: 0.35 });
    const mCab = this._mat({ color: '#e2e8f0', roughness: 0.48 });
    const mGlassPart = this._mat({ color: '#93c5fd', transparent: true, opacity: 0.18, roughness: 0.06, metalness: 0.28 });
    const mSlateFloor = this._mat({ color: '#273549', roughness: 0.65 });
    const mCarpet = this._mat({ color: '#334155', roughness: 0.92 });

    const carpetMesh = this._put(new THREE.PlaneGeometry(1.9, 10.6), mCarpet, 0, 0.008, 0.35, 0, -Math.PI / 2);
    carpetMesh.receiveShadow = true;

    const brandTex = this._makeSignTex('TECHNOVA IT GmbH', 'Software • Cloud • IT-Ausbildung', '#0f172a', '#38bdf8', '#0284c7', 1024, 192);
    this._put(new THREE.PlaneGeometry(3.4, 0.66), this._basicMat({ map: brandTex }), 0, 2.48, -7.39);

    const kanbanTex = this._canvasTex(512, 256, (g, w, h) => {
      g.fillStyle = '#f8fafc';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#475569';
      g.lineWidth = 6;
      g.strokeRect(3, 3, w - 6, h - 6);
      ['TO DO', 'IN PROGRESS', 'DONE'].forEach((lbl, i) => {
        const cx = 18 + i * 164;
        g.fillStyle = ['#cbd5e1', '#7dd3fc', '#86efac'][i];
        g.fillRect(cx, 16, 148, 30);
        g.fillStyle = '#0f172a';
        g.font = 'bold 16px sans-serif';
        g.textAlign = 'center';
        g.fillText(lbl, cx + 74, 36);
        for (let r = 0; r < 3; r++) {
          g.fillStyle = ['#fde047', '#bae6fd', '#bbf7d0'][(i + r) % 3];
          g.fillRect(cx + 10, 62 + r * 58, 128, 44);
        }
      });
    });
    this._put(new THREE.PlaneGeometry(2.0, 1.0), this._basicMat({ map: kanbanTex }), 0, 1.38, -7.39);

    // Reception Counter + Sabine
    this._put(new RoundedBoxGeometry(2.3, 1.04, 0.78, 2, 0.04), mCab, -2.85, 0.52, 3.35, 0, 0, this._world, true);
    this._put(new RoundedBoxGeometry(2.36, 0.06, 0.84, 2, 0.02), mOak, -2.85, 1.06, 3.35, 0, 0, this._world, true);
    const recSign = this._makeSignTex('EMPFANG', 'Willkommen bei TechNova', '#0f172a', '#38bdf8', '#38bdf8', 256, 80);
    this._put(new THREE.PlaneGeometry(1.15, 0.36), this._basicMat({ map: recSign }), -2.85, 0.62, 3.76);
    this._shadows.add(-2.85, 3.35, 2.75, 1.35, 0.55);
    this._addBoxCollider(-4.08, -1.62, 2.88, 3.82);
    this._buildNPC({ name: 'Sabine', x: -2.85, z: 2.58, ry: 0, shirtCol: '#0284c7', hairCol: '#78350f', glasses: true });

    this._buildBookshelf(6.18, -2.15, -Math.PI / 2);
    this._addBoxCollider(5.75, 6.5, -2.95, -1.35);
    this._put(new RoundedBoxGeometry(0.65, 0.78, 0.62, 2, 0.03), mCab, 6.02, 0.39, 0.78, 0, 0, this._world, true);
    this._put(new RoundedBoxGeometry(0.54, 0.38, 0.5, 2, 0.03), mDark, 6.02, 0.96, 0.78, 0, 0, this._world, true);
    this._shadows.add(6.02, 0.78, 1.05, 1.05, 0.5);
    this._addBoxCollider(5.58, 6.5, 0.38, 1.18);

    // 1. AZUBI WORKSTATION
    this._buildDesk(-4.05, -0.6, 0, 'code', mOak, mAlu, mDark, { folderCol: '#0284c7' });
    const termTex = this._makeScreenTex('terminal');
    this._put(new THREE.BoxGeometry(0.58, 0.36, 0.03), mDark, -3.35, 1.05, -0.82, -0.26, 0, this._world, true);
    this._put(new THREE.PlaneGeometry(0.54, 0.31), this._basicMat({ map: termTex }), -3.35, 1.05, -0.802, -0.26);
    const azTag = this._makeSignTex('AZUBI PC', 'Dein Arbeitsplatz', '#0f172a', '#38bdf8', '#38bdf8', 256, 72);
    this._put(new THREE.PlaneGeometry(0.72, 0.2), this._basicMat({ map: azTag }), -4.05, 0.56, -0.14);
    this._addBoxCollider(-5.14, -2.96, -1.1, -0.1);
    this._stations.azubi = {
      x: -4.05, z: 0.75,
      aimX: -3.9, aimY: 1.05, aimZ: -0.75,
      maxDist: 3.4, hitRadius: 1.15,
      btnAr: '💻 فتح جهاز الأوسبيلدونغ (Azubi PC)',
      btnDe: '💻 Azubi-PC öffnen',
      btnEn: '💻 Open Azubi PC'
    };

    // 2. FRAU WEBER
    const weberPending = this._taskQueue.some((t) => t.stationId === 'weber');
    const weberDesk = this._buildDesk(3.95, -0.45, 0, weberPending ? 'error' : 'fixed', mOak, mAlu, mDark, { folderCol: '#dc2626' });
    this._weberScreenMesh = weberDesk.screenMesh;
    this._weberFixedMat = this._basicMat({ map: this._makeScreenTex('fixed') });
    this._addBoxCollider(2.86, 5.04, -0.95, 0.08);
    this._buildNPC({ name: 'Frau Weber', x: 3.95, z: -1.18, ry: 0, shirtCol: '#9d174d', hairCol: '#5c4033', glasses: true });
    this._stations.weber = {
      x: 3.95, z: 0.72,
      aimX: 3.95, aimY: 1.18, aimZ: -0.75,
      maxDist: 3.5, hitRadius: 1.2,
      btnAr: '🔌 فحص وإصلاح شبكة Frau Weber',
      btnDe: '🔌 Netzwerk von Frau Weber prüfen',
      btnEn: '🔌 Fix Frau Weber’s Network'
    };

    // 3. SERVER ROOM
    const srvFloor = this._put(new THREE.PlaneGeometry(5.18, 4.1), mSlateFloor, -3.9, 0.01, -5.45, 0, -Math.PI / 2);
    srvFloor.receiveShadow = true;
    this._buildGlassPartition(-4.82, -3.4, 3.34, false, mGlassPart, mAlu);
    this._buildGlassPartition(-1.25, -5.45, 4.1, true, mGlassPart, mAlu);
    this._put(new THREE.BoxGeometry(1.9, 0.09, 0.1), mAlu, -2.2, ROOM_H - 0.05, -3.4);
    this._addBoxCollider(-6.5, -3.14, -3.54, -3.26);
    this._addBoxCollider(-1.38, -1.12, -7.5, -3.4);

    const srvSign = this._makeSignTex('SERVERRAUM', 'IT-Zugang · Nur Admin', '#082f49', '#38bdf8', '#22d3ee', 512, 112);
    this._put(new THREE.PlaneGeometry(1.38, 0.3), this._basicMat({ map: srvSign }), -2.2, 2.75, -3.33);
    this._put(new THREE.BoxGeometry(3.2, 0.05, 0.28), mAlu, -4.15, 2.65, -6.72);

    const rackCols = ['#38bdf8', '#22d3ee', '#38bdf8'];
    [-5.3, -4.15, -3.0].forEach((rx, i) => {
      this._put(new THREE.BoxGeometry(0.84, 2.38, 0.92), mDark, rx, 1.19, -6.72, 0, 0, this._world, true);
      const isErrRack = this._serverHasError && i === 1;
      const rTex = this._makeRackFrontTex(rackCols[i], isErrRack);
      const faceMat = this._mat({
        map: rTex,
        emissive: isErrRack ? '#ef4444' : rackCols[i],
        emissiveMap: rTex,
        emissiveIntensity: 0.78
      });
      this._put(new THREE.PlaneGeometry(0.76, 2.24), faceMat, rx, 1.19, -6.25);
      this._rackLeds.push({ mat: faceMat, phase: i * 1.9, isErrRack });
    });

    this._serverAlarmMat = this._mat({
      color: this._serverHasError ? '#ef4444' : '#22c55e',
      emissive: this._serverHasError ? '#ef4444' : '#22c55e',
      emissiveIntensity: 1.5
    });
    this._put(new THREE.SphereGeometry(0.09, 12, 10), this._serverAlarmMat, -4.15, 2.48, -6.45);
    this._serverAlarmLight = new THREE.PointLight(this._serverHasError ? '#ef4444' : '#38bdf8', 1.2, 7.5, 1.5);
    this._serverAlarmLight.position.set(-4.15, 2.38, -5.5);
    this._world.add(this._serverAlarmLight);
    this._shadows.add(-4.15, -6.68, 3.6, 1.45, 0.65);
    this._addBoxCollider(-5.85, -2.55, -7.26, -6.18);

    this._stations.server = {
      x: -4.15, z: -5.2,
      aimX: -4.15, aimY: 1.35, aimZ: -6.25,
      maxDist: 3.6, hitRadius: 1.45,
      btnAr: '🗄️ فتح Terminal غرفة السيرفرات',
      btnDe: '🗄️ Server-Terminal öffnen',
      btnEn: '🗄️ Open Server Terminal'
    };

    // 4. MANAGER OFFICE — Herr Schneider
    this._buildGlassPartition(1.25, -5.45, 4.1, true, mGlassPart, mAlu);
    this._buildGlassPartition(4.82, -3.4, 3.34, false, mGlassPart, mAlu);
    this._put(new THREE.BoxGeometry(1.9, 0.09, 0.1), mAlu, 2.2, ROOM_H - 0.05, -3.4);
    this._addBoxCollider(1.12, 1.38, -7.5, -3.4);
    this._addBoxCollider(3.14, 6.5, -3.54, -3.26);

    const mgrSign = this._makeSignTex('HERR SCHNEIDER', 'Ausbildungsleiter · IT', '#1e293b', '#f8fafc', '#fbbf24', 512, 112);
    this._put(new THREE.PlaneGeometry(1.38, 0.3), this._basicMat({ map: mgrSign }), 2.2, 2.75, -3.33);

    this._buildDesk(4.25, -5.75, Math.PI, 'terminal', mOak, mAlu, mDark, { folderCol: '#15803d' });
    this._addBoxCollider(3.18, 5.32, -6.26, -5.24);
    this._buildNPC({ name: 'Herr Schneider', x: 4.25, z: -6.58, ry: 0, shirtCol: '#1e293b', hairCol: '#64748b', glasses: true });
    this._stations.manager = {
      x: 4.25, z: -4.35,
      aimX: 4.25, aimY: 1.35, aimZ: -6.15,
      maxDist: 3.8, hitRadius: 1.25,
      btnAr: '👔 التحدث مع Herr Schneider',
      btnDe: '👔 Mit Herr Schneider sprechen',
      btnEn: '👔 Talk to Herr Schneider'
    };

    // 5. KAFFEEECKE
    const cof = new THREE.Group();
    cof.position.set(5.92, 0, 2.75);
    cof.rotation.y = -Math.PI / 2;
    this._put(new RoundedBoxGeometry(1.85, 0.9, 0.72, 2, 0.03), mCab, 0, 0.45, 0, 0, 0, cof, true);
    this._put(new RoundedBoxGeometry(1.9, 0.055, 0.78, 2, 0.02), mOak, 0, 0.925, 0, 0, 0, cof, true);
    this._put(new RoundedBoxGeometry(0.42, 0.46, 0.34, 2, 0.03), mAlu, -0.35, 1.18, -0.05, 0, 0, cof, true);
    this._put(new THREE.BoxGeometry(0.32, 0.14, 0.04), mDark, -0.35, 1.28, 0.13, 0, 0, cof);
    const cupMat = this._mat({ color: '#ffffff', roughness: 0.25 });
    [0.25, 0.42, 0.59].forEach((cx) => {
      this._put(new THREE.CylinderGeometry(0.042, 0.036, 0.095, 10), cupMat, cx, 1.0, 0.05, 0, 0, cof);
    });
    const cofSign = this._makeSignTex('KAFFEEECKE', 'Gratis für Azubis', '#78350f', '#fef3c7', '#fbbf24', 256, 72);
    this._put(new THREE.PlaneGeometry(1.05, 0.3), this._basicMat({ map: cofSign }), 0, 1.88, -0.34, 0, 0, cof);
    this._world.add(cof);
    this._shadows.add(5.92, 2.75, 1.15, 2.25, 0.55);
    this._addBoxCollider(5.42, 6.5, 1.75, 3.75);

    this._bonusSpot = {
      x: 4.7, z: 2.75,
      aimX: 5.88, aimY: 1.18, aimZ: 2.75,
      maxDist: 3.1, hitRadius: 1.05,
      btnAr: '☕ قهوة مجانية (+طاقة +تركيز)',
      btnDe: '☕ Gratis Kaffee (+Energie)',
      btnEn: '☕ Free Office Espresso (+Energy)'
    };

    const lukasWorkSlot = getRecurringCharacterSlot('lukas', 'work');
    if (lukasWorkSlot) {
      const lukasDef = RECURRING_CHARACTERS.lukas;
      this._buildNPC({
        name: lukasDef.name,
        charId: lukasDef.id,
        x: lukasWorkSlot.x,
        z: lukasWorkSlot.z,
        ry: lukasWorkSlot.yaw,
        shirtCol: lukasDef.appearance.shirtCol,
        hairCol: lukasDef.appearance.hairCol,
        skinCol: lukasDef.appearance.skinCol,
        glasses: lukasDef.appearance.glasses
      });
    }

    // Physical in-world 3D IT tasks (replaces blocking 2D ticket modals!)
    this._physicalIT = new PhysicalITWorkSystem({
      world: this._world,
      camera: this._camera,
      rootEl: this.root,
      tr: (ar, de, en) => this._tr(ar, de, en),
      toast: (msg) => this._toast(msg),
      weberScreenMesh: this._weberScreenMesh,
      serverAlarmMat: this._serverAlarmMat,
      serverAlarmLight: this._serverAlarmLight,
      onServerFixed: () => {
        this._serverHasError = false;
      },
      onPanelToggle: (isOpen) => {
        this._modalOpen = Boolean(isOpen);
        if (!isOpen) {
          this._crosshairHud?.setVisible(true);
          this._setHandsVisible(true);
        }
      },
      onAllDone: () => {
        this._step = this._taskQueue.length;
        this._score = this._physicalIT.getDoneCount();
        this._updateObjectiveUI();
        this._sfx('done');
        this._toast(this._tr(
          '🎉 أنجزت كل أعطال IT اليوم! توجّه للباب الزجاجي للخروج',
          '🎉 Alle IT-Störungen behoben! Geh zur Ausgangstür',
          '🎉 All IT faults fixed! Head to the sliding glass exit door'
        ));
      }
    });
    if (this._beaconGroup) this._beaconGroup.visible = false;
  }

  /* ---------------- 2. Berufsschule IT Classroom ---------------- */

  _buildBerufsschule() {
    const mBirch = this._mat({ map: this._trackTex(createWoodTexture('#c29869', '#997046', 2, 1)), roughness: 0.56 });
    const mAlu = this._mat({ color: '#64748b', roughness: 0.34, metalness: 0.6 });
    const mDark = this._mat({ color: '#1e293b', roughness: 0.48 });
    const mBlue = this._mat({ color: '#1e3a8a', roughness: 0.52 });

    const boardTex = this._canvasTex(1024, 384, (g, w, h) => {
      g.fillStyle = '#0f3f36';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#94a3b8';
      g.lineWidth = 14;
      g.strokeRect(7, 7, w - 14, h - 14);
      g.fillStyle = '#fef9c3';
      g.font = 'bold 38px sans-serif';
      g.textAlign = 'center';
      g.fillText('BERUFSSCHULE IT — FACHINFORMATIK', w / 2, 72);
      g.fillStyle = '#e0f2fe';
      g.textAlign = 'left';
      g.font = 'bold 27px monospace';
      g.fillText('• DNS (53) · HTTPS (443) · SSH (22)', 72, 150);
      g.fillText('• C++  →  int* p = new int; delete p;', 72, 206);
      g.fillText('• Git  →  add → commit → push', 72, 262);
      g.fillText('• Linux → tail -n 20 · systemctl restart', 72, 318);
    });
    this._put(new THREE.PlaneGeometry(5.1, 1.92), this._basicMat({ map: boardTex }), 0, 1.84, -7.39);
    this._put(new THREE.BoxGeometry(5.1, 0.06, 0.12), mAlu, 0, 0.86, -7.34);

    const doorSign = this._makeSignTex('RAUM 204 · IT-LABOR', 'Fachinformatiker Ausbildung', '#1e3a8a', '#facc15', '#ffffff', 512, 112);
    this._put(new THREE.PlaneGeometry(1.85, 0.4), this._basicMat({ map: doorSign }), 0, 2.94, -7.39);

    // 1. TEACHER PODIUM & Herr Bergmann
    this._buildDesk(0, -5.45, Math.PI, 'terminal', mBirch, mAlu, mDark, { folderCol: '#15803d' });
    this._addBoxCollider(-1.1, 1.1, -5.94, -4.94);
    this._buildNPC({ name: 'Herr Bergmann', x: 1.18, z: -6.25, ry: -0.25, shirtCol: '#374151', hairCol: '#64748b', glasses: true });
    this._stations.teacher = {
      x: 0, z: -4.15,
      aimX: 0.4, aimY: 1.35, aimZ: -5.85,
      maxDist: 3.9, hitRadius: 1.45,
      btnAr: '👨‍🏫 تمرين السبورة مع الأستاذ',
      btnDe: '👨‍🏫 Aufgabe bei Herr Bergmann',
      btnEn: '👨‍🏫 Smartboard Task with Herr Bergmann'
    };

    // 2. THREE ROWS OF STUDENT COMPUTER DESKS
    const rowZs = [-2.55, -0.25, 2.05];
    rowZs.forEach((rz, ri) => {
      [-3.45, 3.45].forEach((rx, ci) => {
        const mode = (ri + ci) % 2 === 0 ? 'code' : 'terminal';
        this._buildDesk(rx, rz, 0, mode, mBirch, mAlu, mDark, { folderCol: '#0284c7' });
        this._addBoxCollider(rx - 1.08, rx + 1.08, rz - 0.48, rz + 0.48);
      });
    });

    const lukasSchoolSlot = getRecurringCharacterSlot('lukas', 'school');
    if (lukasSchoolSlot) {
      const lukasDef = RECURRING_CHARACTERS.lukas;
      this._buildNPC({
        name: lukasDef.name,
        charId: lukasDef.id,
        x: lukasSchoolSlot.x,
        z: lukasSchoolSlot.z,
        ry: lukasSchoolSlot.yaw,
        shirtCol: lukasDef.appearance.shirtCol,
        hairCol: lukasDef.appearance.hairCol,
        skinCol: lukasDef.appearance.skinCol,
        seated: true
      });
    }
    this._buildNPC({ name: 'Mia', x: -3.45, z: -1.86, ry: Math.PI, shirtCol: '#be185d', hairCol: '#92400e', seated: true, glasses: true });
    this._buildNPC({ name: 'Youssef', x: 3.45, z: 0.44, ry: Math.PI, shirtCol: '#15803d', hairCol: '#1f2937', seated: true });

    this._stations.studentDesk = {
      x: -3.45, z: 0.95,
      aimX: -3.45, aimY: 1.06, aimZ: -0.42,
      maxDist: 3.4, hitRadius: 1.15,
      btnAr: '💻 فتح تمرين الكود على جهازك',
      btnDe: '💻 Übung am Schüler-PC lösen',
      btnEn: '💻 Solve Lab Task at Student PC'
    };

    // 3. NETWORK LAB SWITCH RACK
    this._put(new THREE.BoxGeometry(0.92, 2.22, 1.0), mDark, -5.75, 1.11, -5.1, 0, 0, this._world, true);
    const netTex = this._makeRackFrontTex('#22c55e', false);
    const netMat = this._mat({
      map: netTex,
      emissive: '#22c55e',
      emissiveMap: netTex,
      emissiveIntensity: 0.72
    });
    this._put(new THREE.PlaneGeometry(0.84, 2.06), netMat, -5.28, 1.11, -5.1, Math.PI / 2);
    this._rackLeds.push({ mat: netMat, phase: 0.8, isErrRack: false });
    const netSign = this._makeSignTex('NETZWERK-LABOR', 'Router & Switches', '#064e3b', '#4ade80', '#86efac', 256, 72);
    this._put(new THREE.PlaneGeometry(1.35, 0.36), this._basicMat({ map: netSign }), -6.38, 2.4, -5.1, Math.PI / 2);
    this._shadows.add(-5.75, -5.1, 1.4, 1.45, 0.58);
    this._addBoxCollider(-6.28, -5.18, -5.72, -4.48);

    this._stations.netLab = {
      x: -4.35, z: -5.1,
      aimX: -5.35, aimY: 1.25, aimZ: -5.1,
      maxDist: 3.5, hitRadius: 1.25,
      btnAr: '🌐 فتح لوحة معمل الشبكات',
      btnDe: '🌐 Netzwerk-Labor starten',
      btnEn: '🌐 Start Network Lab'
    };

    this._put(new RoundedBoxGeometry(0.54, 2.04, 2.6, 2, 0.03), mBlue, 6.08, 1.02, 3.15, 0, 0, this._world, true);
    this._shadows.add(6.0, 3.15, 0.95, 2.95, 0.55);
    this._addBoxCollider(5.72, 6.5, 1.8, 4.5);
    this._buildBookshelf(6.18, -3.9, -Math.PI / 2);
    this._addBoxCollider(5.75, 6.5, -4.7, -3.1);
    const schedTex = this._makeSignTex('STUNDENPLAN', 'Mo: Netz • Di: C++ • Mi: Linux', '#1e3a8a', '#ffffff', '#facc15', 512, 112);
    this._put(new THREE.PlaneGeometry(1.55, 0.34), this._basicMat({ map: schedTex }), 6.38, 1.9, -1.1, -Math.PI / 2);

    const mCoolCab = this._mat({ color: '#cbd5e1', roughness: 0.45 });
    this._put(new RoundedBoxGeometry(0.68, 1.32, 0.78, 2, 0.03), mCoolCab, -5.85, 0.66, 3.95, 0, 0, this._world, true);
    this._put(new THREE.CylinderGeometry(0.18, 0.18, 0.42, 12), this._mat({ color: '#7dd3fc', transparent: true, opacity: 0.72 }), -5.85, 1.54, 3.95);
    this._shadows.add(-5.85, 3.95, 1.05, 1.15, 0.5);
    this._addBoxCollider(-6.3, -5.4, 3.45, 4.45);
    this._bonusSpot = {
      x: -4.65, z: 3.9,
      aimX: -5.85, aimY: 1.25, aimZ: 3.95,
      maxDist: 3.1, hitRadius: 0.95,
      btnAr: '💧 استراحة ماء بارد (+طاقة +تركيز)',
      btnDe: '💧 Trinkpause (+Energie +Fokus)',
      btnEn: '💧 Quick Water Break (+Energy)'
    };
  }

  _buildGuidanceBeacon() {
    // Arcade floor ring and glowing blue cylinder intentionally removed for realistic R204/office look
    this._beaconGroup = null;
    this._beaconRingMat = null;
    this._beaconBeamMat = null;
  }

  _handleStationVisualUpdate(stationId, state) {
    if (stationId === 'weber' && state === 'fixed' && this._weberScreenMesh && this._weberFixedMat) {
      this._weberScreenMesh.material = this._weberFixedMat;
    }
    if (stationId === 'server' && state === 'fixed') {
      this._serverHasError = false;
      if (this._serverAlarmMat) {
        this._serverAlarmMat.color.set('#22c55e');
        this._serverAlarmMat.emissive.set('#22c55e');
        this._serverAlarmMat.emissiveIntensity = 1.1;
      }
      if (this._serverAlarmLight) {
        this._serverAlarmLight.color.set('#38bdf8');
        this._serverAlarmLight.intensity = 1.1;
      }
      const healthyTex = this._makeRackFrontTex('#22c55e', false);
      for (const r of this._rackLeds) {
        if (r.isErrRack) {
          r.isErrRack = false;
          r.mat.map = healthyTex;
          r.mat.emissiveMap = healthyTex;
          r.mat.emissive.set('#22c55e');
          r.mat.needsUpdate = true;
        }
      }
    }
  }

  _getCurrentTaskEntry() {
    if (this._step >= this._taskQueue.length) return null;
    return this._taskQueue[this._step];
  }

  _updateObjectiveUI() {
    const dotsEl = this.root?.querySelector('#wi-dots');
    const objEl = this.root?.querySelector('#wi-objective');
    if (dotsEl) {
      dotsEl.textContent = this._taskQueue.map((_, i) => (i < this._step ? '●' : '○')).join('');
    }
    if (!objEl) return;

    const entry = this._getCurrentTaskEntry();
    if (!entry) {
      objEl.classList.add('done');
      objEl.textContent = this._tr(
        '🎉 انتهى الدوام (Feierabend)! اخرج من الباب الزجاجي للباص 42',
        '🎉 Feierabend! Geh durch die Glastür zum Bus 42',
        '🎉 Shift complete! Walk out the glass door to Bus 42'
      );
      this._feierabendActive = true;
      if (this._beaconGroup) {
        this._beaconGroup.visible = false;
      }
      if (this._exitMatHighlight) {
        this._exitMatHighlight.visible = true;
      }
      return;
    }

    this._feierabendActive = false;
    if (this._exitMatHighlight) {
      this._exitMatHighlight.visible = false;
    }
    if (this._exitSignMat) {
      this._exitSignMat.emissiveIntensity = 0.45;
    }

    objEl.classList.remove('done');
    const day = Number(gameState.state.time?.day) || 1;
    const meta = getStationTaskMeta(this.destination, entry.stationId, day);
    const st = this._stations[entry.stationId];
    const title = this._lang() === 'de' ? meta.titleDe : meta.titleAr;
    objEl.textContent = this._tr(
      `المهمة ${this._step + 1}/${this._taskQueue.length}: ${title}`,
      `Aufgabe ${this._step + 1}/${this._taskQueue.length}: ${title}`,
      `Task ${this._step + 1}/${this._taskQueue.length}: ${title}`
    );
    if (this._beaconGroup && st) {
      this._beaconGroup.visible = true;
      this._beaconGroup.position.set(st.x, 0, st.z);
      this._beaconRingMat.color.set('#38bdf8');
      this._beaconBeamMat.color.set('#38bdf8');
    }
  }

  _canMoveTo(x, z, r = 0.28) {
    if (x < -ROOM_HALF_W + 0.42 || x > ROOM_HALF_W - 0.42 || z < ROOM_MIN_Z + 0.45) return false;
    const inExitThreshold =
      Math.abs(x) < 1.32 &&
      z >= ROOM_MAX_Z - 0.45 &&
      z <= DOOR_Z + 0.65 &&
      this._step >= this._taskQueue.length;
    if (!inExitThreshold && z > ROOM_MAX_Z - 0.45) return false;

    for (const c of this._colliders) {
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        return false;
      }
    }
    return true;
  }

  _bindControls() {
    const joyZone = this.root.querySelector('#wi-joy-zone');
    const joyKnob = this.root.querySelector('#wi-joy-knob');
    const canvasWrap = this.root.querySelector('#wi-canvas-wrap');

    const onJoyDown = (e) => {
      if (this._modalOpen || this._finishing) return;
      e.stopPropagation();
      this._joyPointerId = e.pointerId;
      const r = joyZone.getBoundingClientRect();
      this._joyOrigin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      this._updateJoy(e.clientX, e.clientY, joyKnob);
    };
    const onPointerMove = (e) => {
      if (this._modalOpen || this._finishing) return;
      if (e.pointerId === this._joyPointerId) {
        this._updateJoy(e.clientX, e.clientY, joyKnob);
      } else if (e.pointerId === this._lookPointerId) {
        const dx = e.clientX - this._lastLook.x;
        const dy = e.clientY - this._lastLook.y;
        this._lastLook = { x: e.clientX, y: e.clientY };
        this._yaw -= dx * 0.0046;
        this._pitch = Math.max(-0.62, Math.min(0.55, this._pitch - dy * 0.0038));
      }
    };
    const onPointerUp = (e) => {
      if (e.pointerId === this._joyPointerId) {
        this._joyPointerId = null;
        this._joyVec = { x: 0, y: 0 };
        joyKnob.style.transform = 'translate(0px, 0px)';
      }
      if (e.pointerId === this._lookPointerId) this._lookPointerId = null;
    };
    const onLookDown = (e) => {
      if (this._modalOpen || this._finishing) return;
      if (e.target.closest('button') || e.target.closest('#wi-joy-zone')) return;
      this._lookPointerId = e.pointerId;
      this._lastLook = { x: e.clientX, y: e.clientY };
    };

    joyZone.addEventListener('pointerdown', onJoyDown);
    canvasWrap.addEventListener('pointerdown', onLookDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    const onKeyDown = (e) => {
      if (this._modalOpen || this._finishing || isFullScreenUIOverlayOpen(this.root)) return;
      this._keys[e.code] = true;
      if (e.code === 'KeyE') {
        if (this._currentInteract) this._triggerInteract(this._currentInteract);
        else if (this._currentTalkNpc) this._openNpcDialogue(this._currentTalkNpc);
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
      this._camera.aspect = window.innerWidth / window.innerHeight;
      this._camera.updateProjectionMatrix();
      this._renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onResize);

    this.root.querySelector('#wi-interact-btn').addEventListener('click', () => {
      if (this._currentInteract) this._triggerInteract(this._currentInteract);
    });
    this.root.querySelector('#wi-talk-btn')?.addEventListener('click', () => {
      if (this._currentTalkNpc) this._openNpcDialogue(this._currentTalkNpc);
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
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  _setInteractBtn(found) {
    this._currentInteract = found;
    const btn = this.root?.querySelector('#wi-interact-btn');
    if (!btn) return;
    btn.classList.remove('success');
    if (found) {
      btn.textContent = found.label;
      if (found.style === 'success') btn.classList.add('success');
      btn.classList.add('visible');
    } else {
      btn.classList.remove('visible');
    }
  }

  _updateRecurringTalkButton() {
    const talkBtn = this.root?.querySelector('#wi-talk-btn');
    if (this._modalOpen || this._finishing || this._dialogueOpen) {
      this._currentTalkNpc = null;
      talkBtn?.classList.remove('visible');
      return;
    }
    let found = null;
    let bestD = 2.65;
    for (let i = 0; i < this._npcs.length; i++) {
      const npc = this._npcs[i];
      if (!npc.charId) continue;
      const d = Math.hypot(this._playerPos.x - npc.x, this._playerPos.z - npc.z);
      if (d < bestD) {
        bestD = d;
        found = npc;
      }
    }
    this._currentTalkNpc = found;
    if (talkBtn) {
      if (found) {
        const lbl = this._tr(`💬 تحدّث مع ${found.name}`, `💬 Mit ${found.name} sprechen`, `💬 Talk to ${found.name}`);
        if (talkBtn.textContent !== lbl) talkBtn.textContent = lbl;
        talkBtn.classList.add('visible');
      } else {
        talkBtn.classList.remove('visible');
      }
    }
  }

  _openNpcDialogue(npc) {
    if (!npc || !npc.charId || this._dialogueOpen || this._modalOpen || this._finishing || !this._dialogueUI) return;
    const clock = getScheduleClockSnapshot();
    const day = Math.max(1, Math.floor(Number(gameState.state?.time?.day) || 1));
    const memory = getEncounterRecord(npc.charId);
    const dialogue = buildCharacterDialogue(npc.charId, {
      sceneId: this.destination === 'school' ? 'school' : 'work',
      dow: clock.dow,
      hour: clock.hour,
      rain: 0,
      day,
      lang: this._lang(),
      memory
    });
    if (!dialogue) return;

    this._dialogueOpen = true;
    this._activeDialogueCharId = npc.charId;
    this._modalOpen = true;
    this._joyVec = { x: 0, y: 0 };
    this._currentTalkNpc = null;
    this._setInteractBtn(null);
    this.root?.querySelector('#wi-talk-btn')?.classList.remove('visible');
    this._crosshairHud?.setTarget('');
    recordEncounterOpen(npc.charId, { day, openingId: dialogue.openingId });

    this._dialogueUI.open(dialogue, {
      onChoice: (ch) => {
        if (ch?.topicKey) recordEncounterTopic(npc.charId, ch.topicKey);
      },
      onClose: () => {
        this._dialogueOpen = false;
        this._activeDialogueCharId = null;
        this._modalOpen = false;
      }
    });
  }

  _checkInteractables() {
    if (this._modalOpen || this._finishing) {
      this._currentTalkNpc = null;
      this.root?.querySelector('#wi-talk-btn')?.classList.remove('visible');
      this._setInteractBtn(null);
      this._crosshairHud?.setTarget('');
      return;
    }

    this._updateRecurringTalkButton();

    if (this._physicalIT) {
      const itHit = this._physicalIT.getInteractCandidate(this._playerPos);
      if (itHit) {
        this._setInteractBtn(itHit);
        this._crosshairHud?.setTarget(itHit.label, '#38bdf8');
        return;
      }

      // Non-blocking quick greeting for Herr Schneider (zero quiz popup!) — prevent talking through glass wall
      if (this._playerPos.z < -3.4 && Math.hypot(this._playerPos.x - 4.25, this._playerPos.z + 4.35) < 2.3) {
        this._setInteractBtn({
          id: 'greet_schneider',
          label: this._tr('👔 تحية Herr Schneider', '👔 Herr Schneider grüßen', '👔 Greet Herr Schneider')
        });
        this._crosshairHud?.setTarget('Herr Schneider', '#fbbf24');
        return;
      }

      // Exit sliding glass door (available anytime; leaving with unfinished faults triggers Probezeit warning)
      if (Math.hypot(this._playerPos.x, this._playerPos.z - DOOR_Z) < 3.0) {
        const allDone = this._physicalIT.isAllDone();
        this._setInteractBtn({
          id: 'exit',
          style: allDone ? 'success' : 'danger',
          label: allDone
            ? this._tr('🚪 الخروج (Feierabend!)', '🚪 Gehen (Feierabend!)', '🚪 Exit (Feierabend!)')
            : this._tr('⚠️ خروج مبكر (تحذير Abmahnung!)', '⚠️ Früh gehen (Abmahnung!)', '⚠️ Leave Early (Warning!)')
        });
        this._crosshairHud?.setTarget('🚪 AUSGANG', allDone ? '#4ade80' : '#f87171');
        return;
      }

      // Office coffee corner bonus
      if (!this._bonusUsed && this._bonusSpot && Math.hypot(this._playerPos.x - this._bonusSpot.x, this._playerPos.z - this._bonusSpot.z) < 2.4) {
        this._setInteractBtn({
          id: 'bonus',
          label: this._tr(this._bonusSpot.btnAr, this._bonusSpot.btnDe, this._bonusSpot.btnEn)
        });
        this._crosshairHud?.setTarget('☕ Kaffee', '#fbbf24');
        return;
      }

      this._setInteractBtn(null);
      this._crosshairHud?.setTarget('');
      return;
    }

    const candidates = [];
    const entry = this._getCurrentTaskEntry();
    const day = Number(gameState.state.time?.day) || 1;

    if (entry) {
      const st = this._stations[entry.stationId];
      if (st) {
        const meta = getStationTaskMeta(this.destination, entry.stationId, day);
        candidates.push({
          id: 'task',
          entry,
          x: st.aimX ?? st.x,
          y: st.aimY ?? 1.2,
          z: st.aimZ ?? st.z,
          maxDist: st.maxDist ?? 3.5,
          hitRadius: st.hitRadius ?? 1.2,
          minDot: 0.84,
          priority: 0.15,
          label: this._tr(meta.btnAr, st.btnDe, st.btnEn),
          aimTitle: this._tr(meta.titleAr, meta.titleDe, meta.titleDe),
          accent: '#38bdf8'
        });
      }
    } else {
      candidates.push({
        id: 'exit',
        style: 'success',
        x: 0,
        y: 1.35,
        z: DOOR_Z,
        maxDist: 3.6,
        hitRadius: 1.45,
        minDot: 0.8,
        label: this._tr('🚪 الخروج (Feierabend!)', '🚪 Gehen (Feierabend!)', '🚪 Exit (Feierabend!)'),
        aimTitle: '🚪 AUSGANG · EXIT',
        accent: '#4ade80'
      });
    }

    if (!this._bonusUsed && this._bonusSpot) {
      candidates.push({
        id: 'bonus',
        x: this._bonusSpot.aimX ?? this._bonusSpot.x,
        y: this._bonusSpot.aimY ?? 1.18,
        z: this._bonusSpot.aimZ ?? this._bonusSpot.z,
        maxDist: this._bonusSpot.maxDist ?? 3.1,
        hitRadius: this._bonusSpot.hitRadius ?? 1.0,
        minDot: 0.86,
        label: this._tr(this._bonusSpot.btnAr, this._bonusSpot.btnDe, this._bonusSpot.btnEn),
        aimTitle: this.destination === 'work' ? '☕ Kaffee' : '💧 Wasserspender',
        accent: '#fbbf24'
      });
    }

    const hit = pickCrosshairTarget(this._camera, candidates);
    this._setInteractBtn(hit);
    this._crosshairHud?.setTarget(hit ? hit.aimTitle : '', hit?.accent || '#38bdf8');
  }

  _openTaskMiniGame(entry) {
    this._modalOpen = true;
    this._joyVec = { x: 0, y: 0 };
    this._setInteractBtn(null);
    this._crosshairHud?.setTarget('');
    this._crosshairHud?.setVisible(false);
    this._setHandsVisible(false);

    const modal = this.root.querySelector('#wi-modal');
    const card = this.root.querySelector('#wi-card');
    if (!modal || !card) return;

    modal.classList.add('open');
    const day = Number(gameState.state.time?.day) || 1;

    openWorkdayMiniGame({
      cardEl: card,
      destination: this.destination,
      stationId: entry.stationId,
      day,
      stepIndex: this._step,
      totalSteps: this._taskQueue.length,
      sfx: (t) => this._sfx(t),
      onStationVisualUpdate: (stId, state) => this._handleStationVisualUpdate(stId, state),
      onFinish: ({ ok = true } = {}) => {
        if (!this._active) return;
        if (ok) this._score++;
        modal.classList.remove('open');
        this._modalOpen = false;
        this._crosshairHud?.setVisible(true);
        this._setHandsVisible(true);
        this._step++;
        this._updateObjectiveUI();

        if (this._step >= this._taskQueue.length) {
          this._sfx('done');
          this._toast(this._tr(
            '🎉 أنجزت كل المهام العملية! توجّه للباب الزجاجي للخروج',
            '🎉 Alle Aufgaben fertig! Geh zur Ausgangstür',
            '🎉 All tasks done! Head to the sliding glass exit door'
          ));
        } else {
          this._toast(ok
            ? this._tr('✅ شغل احترافي! اتبع الإشارة للمحطة التالية', '✅ Super gemacht! Weiter zur nächsten Station', '✅ Great work! Head to the next station')
            : this._tr('📌 تم الإنجاز مع بعض الملاحظات — توجّه للمحطة التالية', '📌 Erledigt — weiter zur nächsten Station', '📌 Done — head to the next station'));
        }
      }
    });
  }

  _triggerInteract(target) {
    if (this._modalOpen || this._finishing || !target) return;
    if (target.id?.startsWith('it_') && this._physicalIT) {
      this._physicalIT.handleInteract(target.id);
      if (this._physicalIT.isPanelOpen?.()) {
        this._modalOpen = true;
        this._joyVec = { x: 0, y: 0 };
        this._setInteractBtn(null);
        this._crosshairHud?.setTarget('');
        this._crosshairHud?.setVisible(false);
        this._setHandsVisible(false);
      }
      return;
    }
    if (target.id === 'greet_schneider') {
      const done = this._physicalIT?.getDoneCount() || 0;
      const total = this._physicalIT?.getTotalCount() || 3;
      this._toast(done >= total
        ? this._tr('👔 Herr Schneider: "ممتاز يا بطل! اليوم شغلك احترافي جداً."', '👔 Herr Schneider: "Sehr gut gemacht heute!"', '👔 Herr Schneider: "Great job today!"')
        : this._tr(`👔 Herr Schneider: "بالتوفيق! باقي ${total - done} أعطال IT اليوم."`, `👔 Herr Schneider: "Noch ${total - done} Störungen offen!"`, `👔 Herr Schneider: "${total - done} IT faults left today!"`)
      );
      return;
    }
    if (target.id === 'task') {
      this._openTaskMiniGame(target.entry);
    } else if (target.id === 'bonus' && !this._bonusUsed) {
      this._bonusUsed = true;
      const needs = gameState.state.player?.needs;
      if (needs) {
        needs.energy = Math.min(100, (needs.energy ?? 70) + 12);
        needs.focus = Math.min(100, (needs.focus ?? 65) + 8);
        needs.mood = Math.min(100, (needs.mood ?? 70) + 5);
      }
      eventBus.emit('hud:refresh');
      this._sfx('coffee');
      this._toast(this._tr('✨ انتعاش سريع! (+طاقة +تركيز)', '✨ Kurze Pause! (+Energie +Fokus)', '✨ Refreshed! (+Energy +Focus)'));
    } else if (target.id === 'exit') {
      this._finishShift();
    }
  }

  _finishShift() {
    if (this._finishing) return;
    this._finishing = true;
    this._joyVec = { x: 0, y: 0 };
    this._crosshairHud?.setVisible(false);
    this._sfx('door');
    let score = this._score;
    let earlyExit = false;
    if (this._physicalIT) {
      score = this._physicalIT.getDoneCount();
      const outcome = this._physicalIT.applyShiftOutcome();
      earlyExit = score < 3;
      eventBus.emit('ui:toast', outcome.msg);
    }
    const cb = this.onComplete;

    const veil = document.createElement('div');
    veil.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#0b0e13;opacity:0;pointer-events:none;transition:opacity 0.3s ease;';
    document.body.appendChild(veil);
    this._finishVeil = veil;
    requestAnimationFrame(() => { veil.style.opacity = '1'; });
    clearTimeout(this._finishTimer);
    this._finishTimer = setTimeout(() => {
      this._finishTimer = null;
      if (!this._active) {
        veil.remove();
        return;
      }
      try {
        this.destroy();
        cb({ score, earlyExit });
      } finally {
        veil.style.opacity = '0';
        setTimeout(() => veil.remove(), 320);
      }
    }, 300);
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
    const t = now * 0.001;

    this._updateWalk(dt);
    this._updateExitDoors(dt);
    this._updateNPCs(dt, t);
    this._updateBeaconAndLeds(t);
    this._physicalIT?.update(dt, t);

    const clockStr = timeSystem.getFormattedTime();
    if (clockStr !== this._lastClockText) {
      this._lastClockText = clockStr;
      const el = this.root?.querySelector('#wi-clock');
      if (el) el.textContent = `🕒 ${clockStr}`;
    }

    this._renderer.render(this._scene, this._camera);
  }

  _updateWalk(dt) {
    let moveZ = (this._modalOpen || this._finishing) ? 0 : this._joyVec.y;
    let moveX = (this._modalOpen || this._finishing) ? 0 : this._joyVec.x;
    if (!this._modalOpen && !this._finishing) {
      if (this._keys.KeyW || this._keys.ArrowUp) moveZ -= 1;
      if (this._keys.KeyS || this._keys.ArrowDown) moveZ += 1;
      if (this._keys.KeyA || this._keys.ArrowLeft) moveX -= 1;
      if (this._keys.KeyD || this._keys.ArrowRight) moveX += 1;
    }

    const len = Math.hypot(moveX, moveZ);
    if (len > 0.08 && !this._modalOpen && !this._finishing) {
      const nX = moveX / Math.max(1, len);
      const nZ = moveZ / Math.max(1, len);
      const speed = 3.2 * dt;
      const sin = Math.sin(this._yaw);
      const cos = Math.cos(this._yaw);
      const dx = (-sin * -nZ + cos * nX) * speed;
      const dz = (-cos * -nZ - sin * nX) * speed;

      const tryX = this._playerPos.x + dx;
      if (this._canMoveTo(tryX, this._playerPos.z)) this._playerPos.x = tryX;
      const tryZ = this._playerPos.z + dz;
      if (this._canMoveTo(this._playerPos.x, tryZ)) this._playerPos.z = tryZ;

      this._walkBob += dt * 9.0 * Math.min(1, len);
      const phase = Math.floor(this._walkBob / Math.PI);
      if (phase !== this._lastStepPhase) {
        this._lastStepPhase = phase;
        this._sfx('step');
      }
    } else {
      this._walkBob = 0;
    }

    if (
      !this._finishing &&
      this._step >= this._taskQueue.length &&
      this._playerPos.z > DOOR_Z - 0.12 &&
      Math.abs(this._playerPos.x) < 1.35
    ) {
      this._finishShift();
      return;
    }

    if (this._exitWarnCooldown > 0) this._exitWarnCooldown -= dt;
    const rem = this._physicalIT
      ? Math.max(0, (this._physicalIT.getTotalCount?.() || 0) - (this._physicalIT.getDoneCount?.() || 0))
      : Math.max(0, this._taskQueue.length - this._step);
    if (
      rem > 0 &&
      this._playerPos.z > ROOM_MAX_Z - 0.56 &&
      Math.abs(this._playerPos.x) < 1.4 &&
      this._exitWarnCooldown <= 0
    ) {
      this._exitWarnCooldown = 4.0;
      this._toast(this._tr(`📋 لسا عليك ${rem} مهام قبل نهاية الدوام`, `📋 Noch ${rem} Aufgabe(n) bis Feierabend`, `📋 ${rem} task(s) left before shift ends`));
    }

    const bob = len > 0.08 && !this._modalOpen && !this._finishing ? Math.sin(this._walkBob) * 0.036 : 0;
    this._camera.position.set(this._playerPos.x, EYE_H + bob, this._playerPos.z);
    this._camera.rotation.y = this._yaw;
    this._camera.rotation.x = this._pitch;

    this._checkInteractables();

    this._hands?.update(dt, {
      moving: len > 0.08 && !this._modalOpen && !this._finishing,
      speed: len * 3.2,
      bobTime: this._walkBob
    });
  }

  _updateExitDoors(dt) {
    if (!this._slideDoorL || !this._slideDoorR) return;
    const nearDoor = Math.hypot(this._playerPos.x, this._playerPos.z - DOOR_Z) < 3.0;
    const target = nearDoor ? 1 : 0;
    const prev = this._doorOpen;
    this._doorOpen += (target - this._doorOpen) * Math.min(1, dt * 6);
    if (prev < 0.08 && this._doorOpen >= 0.08) this._sfx('door');
    this._slideDoorL.position.x = -0.76 - this._doorOpen * 1.15;
    this._slideDoorR.position.x = 0.76 + this._doorOpen * 1.15;
  }

  _updateNPCs(dt, t) {
    for (const n of this._npcs) {
      n.torso.position.y = n.baseY + Math.sin(t * 1.9 + n.phase) * 0.011;
      const dx = this._playerPos.x - n.group.position.x;
      const dz = this._playerPos.z - n.group.position.z;
      const dist = Math.hypot(dx, dz);
      let targetHeadY = 0;
      if (dist < 4.5 || (this._activeDialogueCharId && n.charId === this._activeDialogueCharId)) {
        const angToPlayer = Math.atan2(dx, dz) - n.group.rotation.y;
        targetHeadY = Math.max(-0.75, Math.min(0.75, Math.atan2(Math.sin(angToPlayer), Math.cos(angToPlayer))));
      }
      n.headPivot.rotation.y += (targetHeadY - n.headPivot.rotation.y) * Math.min(1, dt * 4);
    }
  }

  _updateBeaconAndLeds(t) {
    if (this._beaconGroup && this._beaconGroup.visible) {
      this._beaconGroup.rotation.y = t * 0.85;
      const s = 0.92 + Math.sin(t * 4.2) * 0.08;
      this._beaconGroup.scale.set(s, 1, s);
    }
    if (this._feierabendActive) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 3.4);
      if (this._exitSignMat) {
        this._exitSignMat.emissiveIntensity = 0.85 + pulse * 0.55;
      }
      if (this._exitMatHighlightMat) {
        this._exitMatHighlightMat.opacity = 0.22 + pulse * 0.26;
      }
    }
    if (this._serverHasError && this._serverAlarmMat && this._serverAlarmLight) {
      const pulse = 0.55 + Math.abs(Math.sin(t * 4.8)) * 1.35;
      this._serverAlarmMat.emissiveIntensity = pulse;
      this._serverAlarmLight.intensity = 0.7 + Math.abs(Math.sin(t * 4.8)) * 1.15;
    }
    for (const r of this._rackLeds) {
      r.mat.emissiveIntensity = (r.isErrRack ? 0.85 : 0.62) + Math.sin(t * 5.2 + r.phase) * 0.22;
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
    clearTimeout(this._finishTimer);
    this._finishTimer = null;
    this._finishVeil?.remove();
    this._finishVeil = null;
    cleanupActiveMiniGame();
    this._dialogueUI?.destroy();
    this._dialogueUI = null;
    this._dialogueOpen = false;
    this._activeDialogueCharId = null;
    this._currentTalkNpc = null;
    if (this._unbind) {
      this._unbind();
      this._unbind = null;
    }
    this._audioCtx = null;
    this._physicalIT?.dispose();
    this._physicalIT = null;
    this._crosshairHud?.destroy();
    this._crosshairHud = null;
    this._shadows?.dispose();
    this._hands?.dispose();
    if (this._scene) {
      this._scene.traverse((obj) => {
        if (obj.geometry) safeDisposeGeo(obj.geometry);
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => safeDisposeMat(m, true));
        }
      });
      this._scene = null;
    }
    this._materials.forEach((m) => safeDisposeMat(m, false));
    this._materials.clear();
    this._textures.forEach((t) => safeDisposeTex(t));
    this._textures = [];
    this._npcs = [];
    this._rackLeds = [];
    this._exitSignMat = null;
    this._exitMatHighlight = null;
    this._exitMatHighlightMat = null;
    if (this._renderer) {
      disposeRendererPMREM(this._renderer);
      this._renderer.dispose();
      this._renderer.forceContextLoss();
      this._renderer = null;
    }
    this.root?.remove();
    document.getElementById('wi-interior-styles')?.remove();
  }
}
