import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createPlasterTexture, createWoodTexture } from '../assets/ProceduralTextures.js';
import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { i18n } from '../systems/I18nSystem.js';
import { eventBus } from '../core/EventBus.js';
import { FPSHandsModule } from '../player/FPSHandsModule.js';

const EYE_H = 1.62;
const ROOM_HALF_W = 6.5;
const ROOM_MIN_Z = -7.5;
const ROOM_MAX_Z = 6.0;
const ROOM_H = 3.15;
const DOOR_Z = 5.95;

export class WorkdayInteriorScene {
  constructor(options = {}) {
    this.destination = options.destination || 'work'; // 'work' | 'school'
    this.tasks = Array.isArray(options.tasks) ? options.tasks : [];
    this.onComplete = options.onComplete || (() => {});

    this._active = true;
    this._modalOpen = false;
    this._finishing = false;
    this._textures = [];
    this._materials = new Set();
    this._colliders = [];
    this._npcs = [];
    this._rackLeds = [];
    this._stations = {};
    this._completedStations = new Set();
    this._bonusUsed = false;

    this._step = 0;
    this._score = 0;

    // Spawn just inside the automatic sliding glass entrance facing straight in (-Z)
    this._playerPos = new THREE.Vector3(0, 0, 4.92);
    this._yaw = 0;
    this._pitch = -0.04;
    this._walkBob = 0;
    this._lastStepPhase = 0;

    this._slideDoorL = null;
    this._slideDoorR = null;
    this._doorOpen = 0.85; // Starts opening smoothly as you walk in from street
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

  _skyHex() {
    const h = timeSystem.getNormalizedDayTime() * 24;
    if (h >= 6 && h < 10) return '#c7e2f7';
    if (h >= 10 && h < 17) return '#93c5fd';
    if (h >= 17 && h < 20.2) return '#f5b07c';
    return '#0f172a';
  }

  _assignTaskStations() {
    const pool = this.destination === 'work'
      ? ['weber', 'manager', 'server', 'azubi']
      : ['netLab', 'studentDesk', 'teacher'];
    const used = new Set();

    this._taskQueue = this.tasks.map((task, idx) => {
      let st = task.station && pool.includes(task.station) ? task.station : pool[idx % pool.length];
      if (used.has(st)) {
        st = pool.find((p) => !used.has(p)) || st;
      }
      used.add(st);
      return { task, stationId: st };
    });
  }

  _ensureAudio() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!this._audioCtx) this._audioCtx = new Ctx();
      if (this._audioCtx.state === 'suspended') this._audioCtx.resume();
      return this._audioCtx;
    } catch {
      return null;
    }
  }

  _sfx(type) {
    try {
      const ctx = this._ensureAudio();
      if (!ctx) return;
      const now = ctx.currentTime;
      const tone = (freq, dur, vol = 0.08, wave = 'sine', delay = 0) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + delay);
        g.gain.setValueAtTime(0.0001, now + delay);
        g.gain.exponentialRampToValueAtTime(vol, now + delay + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
        osc.connect(g).connect(ctx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + dur + 0.02);
      };

      if (type === 'step') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(115, now);
        osc.frequency.exponentialRampToValueAtTime(68, now + 0.06);
        g.gain.setValueAtTime(0.032, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
        osc.connect(g).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.09);
      } else if (type === 'ok') {
        tone(523.25, 0.12, 0.09, 'triangle', 0);
        tone(659.25, 0.12, 0.09, 'triangle', 0.09);
        tone(783.99, 0.22, 0.1, 'triangle', 0.18);
      } else if (type === 'wrong') {
        tone(220, 0.16, 0.09, 'sawtooth', 0);
        tone(175, 0.22, 0.08, 'sawtooth', 0.12);
      } else if (type === 'coffee') {
        tone(620, 0.08, 0.06, 'sine', 0);
        tone(840, 0.14, 0.07, 'sine', 0.09);
      } else if (type === 'done') {
        tone(523.25, 0.14, 0.1, 'triangle', 0);
        tone(659.25, 0.14, 0.1, 'triangle', 0.11);
        tone(783.99, 0.14, 0.1, 'triangle', 0.22);
        tone(1046.5, 0.3, 0.11, 'triangle', 0.33);
      } else if (type === 'door') {
        const len = Math.floor(ctx.sampleRate * 0.35);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filt = ctx.createBiquadFilter();
        filt.type = 'bandpass';
        filt.frequency.value = 1650;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.055, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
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

  _put(geo, mat, x, y, z, ry = 0, rx = 0, parent = this._world) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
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
        background: #0b1220; overflow: hidden;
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
        left: 12px; right: 12px; z-index: 5;
        display: flex; justify-content: space-between; align-items: flex-start; gap: 10px;
        pointer-events: none;
      }
      .wi-chip {
        background: rgba(15, 23, 42, 0.84);
        border: 1px solid rgba(148, 163, 184, 0.3);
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

      .wi-crosshair {
        position: absolute; top: 50%; left: 50%;
        width: 7px; height: 7px; margin: -3.5px 0 0 -3.5px;
        border-radius: 50%; background: rgba(255, 255, 255, 0.82);
        box-shadow: 0 0 6px rgba(0, 0, 0, 0.65);
        z-index: 4; pointer-events: none;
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
        position: absolute; left: 18px;
        bottom: calc(18px + env(safe-area-inset-bottom, 0px));
        width: 118px; height: 118px; border-radius: 50%;
        background: rgba(15, 23, 42, 0.42);
        border: 2px solid rgba(255, 255, 255, 0.22);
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
        position: absolute; right: 18px;
        bottom: calc(26px + env(safe-area-inset-bottom, 0px));
        z-index: 7; display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
        pointer-events: none;
      }
      .wi-interact-btn {
        display: none;
        background: linear-gradient(135deg, #38bdf8, #0284c7);
        color: #020617;
        border: 2px solid rgba(255, 255, 255, 0.7);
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
      @keyframes wiPulse {
        0%, 100% { transform: scale(1); }
        50% { transform: scale(1.04); }
      }

      .wi-modal {
        position: absolute; inset: 0; z-index: 15;
        background: rgba(2, 6, 23, 0.62);
        backdrop-filter: blur(8px);
        display: none; align-items: center; justify-content: center;
        padding: 16px; pointer-events: auto !important;
      }
      .wi-modal.open { display: flex; }
      .wi-card {
        width: min(500px, 95vw);
        background: linear-gradient(155deg, #0f172a 0%, #17253f 100%);
        border: 1px solid rgba(56, 189, 248, 0.42);
        border-radius: 20px; padding: 18px 20px;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.72);
      }
      .wi-card-head {
        display: flex; justify-content: space-between; align-items: center; gap: 8px;
        margin-bottom: 10px;
      }
      .wi-badge {
        font-size: 0.72rem; font-weight: 800; padding: 4px 10px; border-radius: 999px;
        background: rgba(56, 189, 248, 0.16); border: 1px solid rgba(56, 189, 248, 0.42);
        color: #7dd3fc; white-space: nowrap;
      }
      .wi-q-box {
        background: rgba(2, 6, 23, 0.56); border: 1px solid rgba(148, 163, 184, 0.22);
        border-radius: 14px; padding: 13px; margin-bottom: 12px;
      }
      .wi-q-sub { font-size: 0.75rem; font-weight: 700; color: #38bdf8; margin-bottom: 5px; }
      .wi-q-txt { font-size: 0.91rem; font-weight: 700; line-height: 1.45; color: #f8fafc; }
      .wi-opts { display: flex; flex-direction: column; gap: 8px; }
      .wi-opt {
        width: 100%; text-align: start; background: rgba(30, 41, 59, 0.85);
        border: 1px solid rgba(148, 163, 184, 0.28); color: #f8fafc;
        padding: 11px 14px; border-radius: 12px; font-size: 0.85rem; font-weight: 700;
        cursor: pointer; pointer-events: auto !important;
        transition: all 0.15s ease;
      }
      .wi-opt.correct { background: rgba(22, 163, 74, 0.35); border-color: #4ade80; color: #dcfce7; }
      .wi-opt.wrong { background: rgba(220, 38, 38, 0.35); border-color: #f87171; color: #fee2e2; }
    `;
    document.head.appendChild(s);
  }

  _mount() {
    this._injectStyles();
    const isRtl = this._lang() === 'ar';
    const roomChip = this.destination === 'work'
      ? '🏢 TechNova IT'
      : '🏫 R204 · IT';

    this.root = document.createElement('div');
    this.root.className = 'wi-root';
    this.root.innerHTML = `
      <div class="wi-canvas-wrap" id="wi-canvas-wrap"></div>
      <div class="wi-crosshair"></div>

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
        <button type="button" class="wi-interact-btn" id="wi-interact-btn"></button>
      </div>

      <div class="wi-modal" id="wi-modal" dir="${isRtl ? 'rtl' : 'ltr'}">
        <div class="wi-card" id="wi-card"></div>
      </div>
    `;
    document.body.appendChild(this.root);

    this._init3D();
    this._bindControls();
    this._updateObjectiveUI();

    setTimeout(() => {
      if (!this._active) return;
      if (this.destination === 'work') {
        this._toast(this._tr(
          '🏢 أهلاً بك في TechNova IT — اتبع الدائرة الزرقاء لتبدأ مهامك!',
          '🏢 Willkommen bei TechNova IT — folge der blauen Markierung!',
          '🏢 Welcome to TechNova IT — follow the glowing floor ring!'
        ));
      } else {
        this._toast(this._tr(
          '🏫 أهلاً بك في المدرسة المهنية — اتبع الدائرة الزرقاء لأول حصة!',
          '🏫 Willkommen in der Berufsschule — folge der blauen Markierung!',
          '🏫 Welcome to Berufsschule IT — follow the glowing floor ring!'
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
    this._scene.fog = new THREE.Fog(skyHex, 20, 44);

    this._camera = new THREE.PerspectiveCamera(64, w / h, 0.08, 52);
    this._camera.rotation.order = 'YXZ';
    this._scene.add(this._camera);

    this._renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this._renderer.setSize(w, h);
    this._renderer.outputColorSpace = THREE.SRGBColorSpace;
    this._renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this._renderer.toneMappingExposure = 1.08;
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

    const hemi = new THREE.HemisphereLight('#f0f9ff', '#475569', 0.95);
    const dir = new THREE.DirectionalLight('#fffbeb', 0.85);
    dir.position.set(4, 9, 5);
    this._scene.add(hemi, dir);

    this._world = new THREE.Group();
    this._scene.add(this._world);

    this._buildRoomShell();
    if (this.destination === 'work') {
      this._buildTechNovaOffice();
    } else {
      this._buildBerufsschule();
    }
    this._buildGuidanceBeacon();
  }

  _makeSignTex(title, sub, bg, fg, border = '#38bdf8', w = 512, h = 128) {
    return this._canvasTex(w, h, (g) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = border;
      g.lineWidth = 7;
      g.strokeRect(5, 5, w - 10, h - 10);
      g.fillStyle = fg;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `bold ${sub ? 40 : 48}px sans-serif`;
      g.fillText(title, w / 2, sub ? h * 0.42 : h * 0.52);
      if (sub) {
        g.fillStyle = '#cbd5e1';
        g.font = 'bold 24px sans-serif';
        g.fillText(sub, w / 2, h * 0.74);
      }
    });
  }

  _makeScreenTex(mode) {
    return this._canvasTex(256, 160, (g, w, h) => {
      if (mode === 'error') {
        g.fillStyle = '#1e1b2e';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#dc2626';
        g.fillRect(18, 22, w - 36, 36);
        g.fillStyle = '#fff';
        g.font = 'bold 16px sans-serif';
        g.textAlign = 'center';
        g.fillText('⚠ KEIN NETZWERK', w / 2, 46);
        g.fillStyle = '#f87171';
        g.font = '14px monospace';
        g.fillText('ERR_DNS_PROBE_FAIL', w / 2, 92);
        g.fillStyle = '#334155';
        g.fillRect(42, 114, w - 84, 24);
        g.fillStyle = '#e2e8f0';
        g.font = 'bold 12px sans-serif';
        g.fillText('Diagnose starten', w / 2, 130);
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
        g.fillText('$ ls -la /app', 12, 38);
        g.fillStyle = '#93c5fd';
        g.fillText('drwxr-xr-x src/', 12, 58);
        g.fillText('-rw-r--r-- server.js', 12, 76);
        g.fillStyle = '#fbbf24';
        g.fillText('$ git status', 12, 102);
        g.fillStyle = '#e2e8f0';
        g.fillText('branch: main (clean)', 12, 122);
        g.fillStyle = '#4ade80';
        g.fillText('✓ HTTPS OK :443', 12, 144);
      } else {
        const cols = ['#60a5fa', '#a78bfa', '#34d399', '#fbbf24', '#f472b6'];
        for (let i = 0; i < 9; i++) {
          g.fillStyle = cols[i % cols.length];
          g.fillRect(14 + (i % 3) * 14, 30 + i * 13, 60 + ((i * 29) % 110), 6);
        }
      }
    });
  }

  _makeRackFrontTex(accent = '#38bdf8') {
    return this._canvasTex(128, 384, (g, w, h) => {
      g.fillStyle = '#090d16';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#334155';
      g.lineWidth = 4;
      g.strokeRect(2, 2, w - 4, h - 4);
      for (let u = 0; u < 14; u++) {
        const y = 12 + u * 26;
        g.fillStyle = u % 3 === 0 ? '#1e293b' : '#111827';
        g.fillRect(8, y, w - 16, 20);
        // Vents
        g.fillStyle = '#020617';
        for (let vx = 16; vx < 82; vx += 8) g.fillRect(vx, y + 6, 4, 8);
        // Status LEDs
        g.fillStyle = u % 4 === 1 ? '#facc15' : '#22c55e';
        g.beginPath();
        g.arc(98, y + 10, 3.2, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = u % 2 === 0 ? accent : '#4ade80';
        g.beginPath();
        g.arc(110, y + 10, 3.2, 0, Math.PI * 2);
        g.fill();
      }
    });
  }

  _buildNPC({ name, x, z, ry = 0, shirtCol = '#1e3a8a', hairCol = '#3b2416', skinCol = '#ecc5a2', seated = false, glasses = false }) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;

    const skinMat = this._mat({ color: skinCol, roughness: 0.72 });
    const shirtMat = this._mat({ color: shirtCol, roughness: 0.78 });
    const pantsMat = this._mat({ color: '#1e293b', roughness: 0.85 });
    const hairMat = this._mat({ color: hairCol, roughness: 0.85 });
    const shoeMat = this._mat({ color: '#0f172a', roughness: 0.6 });

    const yOff = seated ? -0.34 : 0;

    // Legs
    if (seated) {
      [-0.1, 0.1].forEach((lx) => {
        this._put(new THREE.BoxGeometry(0.14, 0.14, 0.42), pantsMat, lx, 0.46, 0.14, 0, 0, g);
        this._put(new THREE.BoxGeometry(0.13, 0.38, 0.13), pantsMat, lx, 0.24, 0.3, 0, 0, g);
        this._put(new THREE.BoxGeometry(0.13, 0.08, 0.22), shoeMat, lx, 0.04, 0.34, 0, 0, g);
      });
    } else {
      [-0.1, 0.1].forEach((lx) => {
        this._put(new THREE.BoxGeometry(0.15, 0.78, 0.16), pantsMat, lx, 0.44, 0, 0, 0, g);
        this._put(new THREE.BoxGeometry(0.15, 0.08, 0.25), shoeMat, lx, 0.04, 0.04, 0, 0, g);
      });
    }

    // Torso
    const torso = this._put(new RoundedBoxGeometry(0.42, 0.58, 0.22, 2, 0.06), shirtMat, 0, 1.12 + yOff, 0, 0, 0, g);
    // Arms
    [-0.27, 0.27].forEach((ax) => {
      this._put(new THREE.BoxGeometry(0.12, 0.52, 0.13), shirtMat, ax, 1.09 + yOff, seated ? 0.12 : 0, 0, seated ? -0.55 : 0, g);
      this._put(new THREE.SphereGeometry(0.055, 8, 6), skinMat, ax, 0.8 + yOff + (seated ? 0.09 : 0), seated ? 0.25 : 0, 0, 0, g);
    });

    // Head group (gently tracks nearby player!)
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.54 + yOff, 0);
    this._put(new THREE.SphereGeometry(0.155, 14, 12), skinMat, 0, 0, 0, 0, 0, headPivot);
    this._put(new THREE.SphereGeometry(0.162, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat, 0, 0.025, -0.01, 0, 0, headPivot);
    if (glasses) {
      const gMat = this._mat({ color: '#111827', roughness: 0.3, metalness: 0.6 });
      this._put(new THREE.BoxGeometry(0.24, 0.045, 0.02), gMat, 0, 0.01, 0.145, 0, 0, headPivot);
    }
    const eyeMat = this._mat({ color: '#0f172a', roughness: 0.4 });
    [-0.055, 0.055].forEach((ex) => {
      this._put(new THREE.SphereGeometry(0.018, 6, 6), eyeMat, ex, 0.015, 0.142, 0, 0, headPivot);
    });
    g.add(headPivot);

    // Floating crisp name tag above NPC
    const tagTex = this._canvasTex(256, 64, (ctx, w, h) => {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.fillRect(4, 4, w - 8, h - 8);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(name, w / 2, h / 2 + 2);
    });
    const tagMat = new THREE.SpriteMaterial({ map: tagTex, transparent: true });
    this._materials.add(tagMat);
    const sprite = new THREE.Sprite(tagMat);
    sprite.scale.set(0.95, 0.24, 1);
    sprite.position.set(0, 1.9 + yOff, 0);
    g.add(sprite);

    this._world.add(g);
    this._npcs.push({ group: g, torso, headPivot, baseY: 1.12 + yOff, phase: Math.random() * 6.28 });
    return g;
  }

  _buildRoomShell() {
    const isWork = this.destination === 'work';
    const W = ROOM_HALF_W * 2;
    const D = ROOM_MAX_Z - ROOM_MIN_Z;
    const zC = (ROOM_MIN_Z + ROOM_MAX_Z) / 2;

    const wallTex = this._trackTex(createPlasterTexture(isWork ? '#e8edf2' : '#ece8dc', 4, 2));
    const floorTex = isWork
      ? this._trackTex(createWoodTexture('#b89974', '#947652', 6, 6))
      : this._canvasTex(256, 256, (g, w, h) => {
          g.fillStyle = '#cbd5e1';
          g.fillRect(0, 0, w, h);
          g.fillStyle = '#dde3ea';
          g.fillRect(2, 2, w - 4, h - 4);
          for (let i = 0; i < 450; i++) {
            g.fillStyle = i % 2 === 0 ? '#94a3b8' : '#f1f5f9';
            g.globalAlpha = 0.35;
            g.fillRect((i * 47) % w, (i * 83) % h, 2, 2);
          }
          g.globalAlpha = 1;
        }, 10, 10);

    const mWall = this._mat({ map: wallTex, roughness: 0.9 });
    const mFloor = this._mat({ map: floorTex, roughness: isWork ? 0.62 : 0.45 });
    const mCeil = this._mat({ color: '#f8fafc', roughness: 0.95 });
    const mTrim = this._mat({ color: isWork ? '#0f172a' : '#334155', roughness: 0.45, metalness: 0.35 });
    const mLed = this._mat({ color: '#ffffff', emissive: '#e0f2fe', emissiveIntensity: 1.15 });
    const mDoorGlass = this._mat({ color: '#bae6fd', transparent: true, opacity: 0.36, roughness: 0.08, metalness: 0.25 });

    // Floor & Ceiling
    this._put(new THREE.PlaneGeometry(W, D), mFloor, 0, 0, zC, 0, -Math.PI / 2);
    this._put(new THREE.PlaneGeometry(W, D), mCeil, 0, ROOM_H, zC, 0, Math.PI / 2);

    // Ceiling LED Panels
    [-3.6, 0, 3.6].forEach((lx) => {
      [-4.8, -1.0, 2.8].forEach((lz) => {
        this._put(new THREE.BoxGeometry(1.5, 0.05, 0.46), mTrim, lx, ROOM_H - 0.025, lz);
        this._put(new THREE.PlaneGeometry(1.42, 0.38), mLed, lx, ROOM_H - 0.052, lz, 0, Math.PI / 2);
      });
    });

    // Back (-Z), Right (+X), Left (-X) walls
    this._put(new THREE.BoxGeometry(W + 0.3, ROOM_H, 0.16), mWall, 0, ROOM_H / 2, ROOM_MIN_Z - 0.08);
    this._put(new THREE.BoxGeometry(0.16, ROOM_H, D + 0.3), mWall, ROOM_HALF_W + 0.08, ROOM_H / 2, zC);
    this._put(new THREE.BoxGeometry(0.16, ROOM_H, D + 0.3), mWall, -ROOM_HALF_W - 0.08, ROOM_H / 2, zC);

    // Baseboards
    this._put(new THREE.BoxGeometry(W, 0.1, 0.04), mTrim, 0, 0.05, ROOM_MIN_Z + 0.02);
    this._put(new THREE.BoxGeometry(0.04, 0.1, D), mTrim, ROOM_HALF_W - 0.02, 0.05, zC);
    this._put(new THREE.BoxGeometry(0.04, 0.1, D), mTrim, -ROOM_HALF_W + 0.02, 0.05, zC);

    // South (+Z) glass entrance facade matching street exterior!
    this._put(new THREE.BoxGeometry(4.9, ROOM_H, 0.16), mWall, -4.05, ROOM_H / 2, ROOM_MAX_Z);
    this._put(new THREE.BoxGeometry(4.9, ROOM_H, 0.16), mWall, 4.05, ROOM_H / 2, ROOM_MAX_Z);
    this._put(new THREE.BoxGeometry(3.2, 0.52, 0.16), mWall, 0, ROOM_H - 0.26, ROOM_MAX_Z);

    // Automatic Sliding Glass Exit Doors at (0, z = 5.95)
    this._put(new THREE.BoxGeometry(0.14, 2.66, 0.22), mTrim, -1.6, 1.33, DOOR_Z);
    this._put(new THREE.BoxGeometry(0.14, 2.66, 0.22), mTrim, 1.6, 1.33, DOOR_Z);
    this._slideDoorL = this._put(new THREE.BoxGeometry(1.52, 2.58, 0.05), mDoorGlass, -0.76, 1.29, DOOR_Z);
    this._slideDoorR = this._put(new THREE.BoxGeometry(1.52, 2.58, 0.05), mDoorGlass, 0.76, 1.29, DOOR_Z);

    // Exit sign above door
    const exitTex = this._makeSignTex('AUSGANG · EXIT', 'Bus 42 → Lindenstraße', '#15803d', '#ffffff', '#86efac', 512, 112);
    this._put(new THREE.PlaneGeometry(1.85, 0.4), new THREE.MeshBasicMaterial({ map: exitTex }), 0, 2.86, DOOR_Z - 0.09, Math.PI);

    // Exterior sidewalk strip seen behind the glass exit door
    const outWalk = this._mat({ color: '#94a3b8', roughness: 0.9 });
    this._put(new THREE.BoxGeometry(14, 0.1, 4.5), outWalk, 0, -0.05, DOOR_Z + 2.3);
    const outTreeLeaf = this._mat({ color: '#2f6f3e', roughness: 0.85 });
    const outTrunk = this._mat({ color: '#4a3520', roughness: 0.9 });
    [-3.2, 3.4].forEach((tx) => {
      this._put(new THREE.CylinderGeometry(0.16, 0.2, 2.2, 8), outTrunk, tx, 1.1, DOOR_Z + 4.0);
      this._put(new THREE.SphereGeometry(1.2, 10, 8), outTreeLeaf, tx, 2.7, DOOR_Z + 4.0);
    });

    // Side daylight windows on left wall (-X)
    const skyWinMat = this._mat({
      color: this._skyHex(),
      emissive: this._skyHex(),
      emissiveIntensity: 0.55,
      roughness: 0.2
    });
    [-1.4, 2.0].forEach((wz) => {
      this._put(new THREE.BoxGeometry(0.08, 1.7, 2.45), mTrim, -ROOM_HALF_W + 0.03, 1.65, wz);
      this._put(new THREE.PlaneGeometry(2.28, 1.54), skyWinMat, -ROOM_HALF_W + 0.08, 1.65, wz, Math.PI / 2);
    });

    // Potted lobby plant helper
    const potMat = this._mat({ color: '#c2410c', roughness: 0.8 });
    const leafMat = this._mat({ color: '#16a34a', roughness: 0.72 });
    [[-5.6, 5.1], [5.6, 5.1]].forEach(([px, pz]) => {
      this._put(new THREE.CylinderGeometry(0.24, 0.18, 0.42, 12), potMat, px, 0.21, pz);
      this._put(new THREE.SphereGeometry(0.36, 10, 8), leafMat, px, 0.68, pz);
      this._addBoxCollider(px - 0.35, px + 0.35, pz - 0.35, pz + 0.35);
    });
  }

  _buildDesk(cx, cz, ry, screenMode = 'code', mOak, mMetal, mBlack) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = ry;
    this._put(new RoundedBoxGeometry(2.05, 0.055, 0.86, 2, 0.015), mOak, 0, 0.74, 0, 0, 0, g);
    [[-0.94, -0.35], [0.94, -0.35], [-0.94, 0.35], [0.94, 0.35]].forEach(([lx, lz]) => {
      this._put(new THREE.BoxGeometry(0.06, 0.72, 0.06), mMetal, lx, 0.36, lz, 0, 0, g);
    });
    // Monitor
    const sTex = this._makeScreenTex(screenMode);
    this._put(new THREE.BoxGeometry(0.68, 0.4, 0.04), mBlack, 0, 1.06, -0.22, 0, 0, g);
    this._put(new THREE.BoxGeometry(0.06, 0.2, 0.04), mMetal, 0, 0.85, -0.24, 0, 0, g);
    this._put(new THREE.PlaneGeometry(0.62, 0.34), new THREE.MeshBasicMaterial({ map: sTex }), 0, 1.06, -0.196, 0, 0, g);
    // Keyboard
    this._put(new THREE.BoxGeometry(0.44, 0.02, 0.14), mBlack, 0, 0.775, 0.14, 0, 0, g);
    // Chair slightly tucked
    this._put(new RoundedBoxGeometry(0.5, 0.08, 0.48, 2, 0.03), mMetal, 0, 0.46, 0.62, 0, 0, g);
    this._put(new RoundedBoxGeometry(0.46, 0.5, 0.07, 2, 0.02), mMetal, 0, 0.78, 0.84, 0, 0, g);
    this._world.add(g);
    return g;
  }

  _buildTechNovaOffice() {
    const mOak = this._mat({ map: this._trackTex(createWoodTexture('#b08354', '#875f36', 2, 1)), roughness: 0.58 });
    const mDark = this._mat({ color: '#0f172a', roughness: 0.4, metalness: 0.45 });
    const mBlack = this._mat({ color: '#111827', roughness: 0.5 });
    const mGlassPart = this._mat({ color: '#bae6fd', transparent: true, opacity: 0.2, roughness: 0.08, metalness: 0.25 });
    const mSlateFloor = this._mat({ color: '#1e293b', roughness: 0.72 });
    const mCarpet = this._mat({ color: '#334155', roughness: 0.94 });

    // Center aisle runner carpet
    this._put(new THREE.PlaneGeometry(2.0, 10.6), mCarpet, 0, 0.008, 0.4, 0, -Math.PI / 2);

    // Company brand sign & Sprint Kanban Board on back wall
    const brandTex = this._makeSignTex('TECHNOVA IT GmbH', 'Fachinformatik • Systemintegration • Cloud', '#0f172a', '#38bdf8', '#22d3ee', 1024, 192);
    this._put(new THREE.PlaneGeometry(4.4, 0.84), new THREE.MeshBasicMaterial({ map: brandTex }), 0, 2.35, -7.39);

    const kanbanTex = this._canvasTex(512, 256, (g, w, h) => {
      g.fillStyle = '#f8fafc';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#334155';
      g.lineWidth = 6;
      g.strokeRect(3, 3, w - 6, h - 6);
      ['TO DO', 'IN PROGRESS', 'DONE'].forEach((lbl, i) => {
        const cx = 18 + i * 164;
        g.fillStyle = ['#cbd5e1', '#bae6fd', '#bbf7d0'][i];
        g.fillRect(cx, 16, 148, 30);
        g.fillStyle = '#0f172a';
        g.font = 'bold 16px sans-serif';
        g.textAlign = 'center';
        g.fillText(lbl, cx + 74, 36);
        for (let r = 0; r < 3; r++) {
          g.fillStyle = ['#fef08a', '#e0f2fe', '#dcfce7'][(i + r) % 3];
          g.fillRect(cx + 10, 62 + r * 58, 128, 44);
        }
      });
    });
    this._put(new THREE.PlaneGeometry(2.15, 1.08), new THREE.MeshBasicMaterial({ map: kanbanTex }), 0, 1.32, -7.39);

    // Reception desk near entrance (left side) + Receptionist Sabine
    this._put(new RoundedBoxGeometry(2.4, 1.02, 0.82, 2, 0.04), mDark, -2.8, 0.51, 3.3);
    const recSign = this._makeSignTex('EMPFANG', 'Willkommen', '#0284c7', '#ffffff', '#7dd3fc', 256, 80);
    this._put(new THREE.PlaneGeometry(1.3, 0.4), new THREE.MeshBasicMaterial({ map: recSign }), -2.8, 0.56, 3.72);
    this._addBoxCollider(-4.05, -1.55, 2.82, 3.78);
    this._buildNPC({ name: 'Sabine', x: -2.8, z: 2.55, ry: 0, shirtCol: '#0284c7', hairCol: '#78350f', glasses: true });

    // 1. AZUBI WORKSTATION (Your desk!)
    this._buildDesk(-3.8, -0.6, 0, 'code', mOak, mDark, mBlack);
    // Second monitor for dual-screen setup
    const termTex = this._makeScreenTex('terminal');
    this._put(new THREE.BoxGeometry(0.56, 0.34, 0.03), mBlack, -3.12, 1.05, -0.8, -0.25);
    this._put(new THREE.PlaneGeometry(0.52, 0.29), new THREE.MeshBasicMaterial({ map: termTex }), -3.12, 1.05, -0.782, -0.25);
    const azTag = this._makeSignTex('AZUBI PC', 'Dein Arbeitsplatz', '#1e3a8a', '#f8fafc', '#38bdf8', 256, 72);
    this._put(new THREE.PlaneGeometry(0.8, 0.22), new THREE.MeshBasicMaterial({ map: azTag }), -3.8, 0.52, -0.15);
    this._addBoxCollider(-4.88, -2.72, -1.08, -0.12);
    this._stations.azubi = {
      x: -3.8, z: 0.75, radius: 2.05,
      btnAr: '💻 فتح جهاز الأوسبيلدونغ (Azubi PC)',
      btnDe: '💻 Azubi-PC öffnen',
      btnEn: '💻 Open Azubi PC'
    };

    // 2. FRAU WEBER (Accounting / Support Desk)
    this._buildDesk(3.8, -0.4, 0, 'error', mOak, mDark, mBlack);
    this._addBoxCollider(2.72, 4.88, -0.92, 0.12);
    this._buildNPC({ name: 'Frau Weber', x: 3.8, z: -1.15, ry: 0, shirtCol: '#9d174d', hairCol: '#5c4033', glasses: true });
    this._stations.weber = {
      x: 3.8, z: 0.65, radius: 2.15,
      btnAr: '🧰 فحص جهاز Frau Weber (Ticket)',
      btnDe: '🧰 PC von Frau Weber prüfen',
      btnEn: '🧰 Inspect Frau Weber’s PC'
    };

    // 3. SERVER ROOM (Glass-walled, walkable doorway x in [-3.15, -1.37]!)
    this._put(new THREE.PlaneGeometry(5.15, 4.1), mSlateFloor, -3.9, 0.01, -5.45, 0, -Math.PI / 2);
    // Front glass wall + right glass wall
    this._put(new THREE.BoxGeometry(3.35, ROOM_H, 0.08), mGlassPart, -4.82, ROOM_H / 2, -3.4);
    this._put(new THREE.BoxGeometry(3.35, 0.1, 0.12), mDark, -4.82, 0.05, -3.4);
    this._put(new THREE.BoxGeometry(0.08, ROOM_H, 4.1), mGlassPart, -1.25, ROOM_H / 2, -5.45);
    this._put(new THREE.BoxGeometry(0.12, ROOM_H, 0.12), mDark, -3.15, ROOM_H / 2, -3.4);
    this._addBoxCollider(-6.5, -3.15, -3.54, -3.26);
    this._addBoxCollider(-1.38, -1.12, -7.5, -3.4);

    const srvSign = this._makeSignTex('SERVERRAUM', 'IT-Zugang · Nur Azubi/Admin', '#082f49', '#38bdf8', '#22d3ee', 512, 112);
    this._put(new THREE.PlaneGeometry(1.7, 0.38), new THREE.MeshBasicMaterial({ map: srvSign }), -2.25, 2.55, -3.32);

    // 3 Tall 19" Server Racks with pulsing LEDs
    const rackCols = ['#38bdf8', '#22d3ee', '#f59e0b'];
    [-5.3, -4.15, -3.0].forEach((rx, i) => {
      this._put(new THREE.BoxGeometry(0.82, 2.35, 0.92), mBlack, rx, 1.175, -6.72);
      const rTex = this._makeRackFrontTex(rackCols[i]);
      const faceMat = new THREE.MeshStandardMaterial({
        map: rTex,
        emissive: rackCols[i],
        emissiveMap: rTex,
        emissiveIntensity: 0.72
      });
      this._materials.add(faceMat);
      this._put(new THREE.PlaneGeometry(0.76, 2.24), faceMat, rx, 1.175, -6.25);
      this._rackLeds.push({ mat: faceMat, phase: i * 1.9 });
    });
    const srvLight = new THREE.PointLight('#38bdf8', 1.35, 7.5, 1.6);
    srvLight.position.set(-4.0, 2.5, -5.2);
    this._world.add(srvLight);
    this._addBoxCollider(-5.85, -2.55, -7.25, -6.18);

    this._stations.server = {
      x: -4.15, z: -5.25, radius: 2.25,
      btnAr: '🗄️ فحص راك السيرفرات (Logs / Rollback)',
      btnDe: '🗄️ Server-Rack prüfen',
      btnEn: '🗄️ Inspect Server Rack'
    };

    // 4. MANAGER OFFICE — Herr Schneider (walkable doorway x in [1.37, 3.2]!)
    this._put(new THREE.BoxGeometry(0.08, ROOM_H, 4.1), mGlassPart, 1.25, ROOM_H / 2, -5.45);
    this._put(new THREE.BoxGeometry(3.3, ROOM_H, 0.08), mGlassPart, 4.85, ROOM_H / 2, -3.4);
    this._put(new THREE.BoxGeometry(0.12, ROOM_H, 0.12), mDark, 3.2, ROOM_H / 2, -3.4);
    this._addBoxCollider(1.12, 1.38, -7.5, -3.4);
    this._addBoxCollider(3.2, 6.5, -3.54, -3.26);

    const mgrSign = this._makeSignTex('HERR SCHNEIDER', 'Ausbildungsleiter · IT', '#1e293b', '#f8fafc', '#fbbf24', 512, 112);
    this._put(new THREE.PlaneGeometry(1.7, 0.38), new THREE.MeshBasicMaterial({ map: mgrSign }), 2.25, 2.55, -3.32);

    this._buildDesk(4.25, -5.75, Math.PI, 'terminal', mOak, mDark, mBlack);
    this._addBoxCollider(3.18, 5.32, -6.22, -5.28);
    this._buildNPC({ name: 'Herr Schneider', x: 4.25, z: -6.58, ry: 0, shirtCol: '#1e293b', hairCol: '#475569', glasses: true });
    this._stations.manager = {
      x: 4.25, z: -4.4, radius: 2.15,
      btnAr: '👔 التحدث مع المدير Herr Schneider',
      btnDe: '👔 Mit Herr Schneider sprechen',
      btnEn: '👔 Talk to Herr Schneider'
    };

    // 5. BONUS COFFEE BAR (Kaffeeküche) — free energy boost once per shift!
    this._put(new RoundedBoxGeometry(1.65, 0.92, 0.72, 2, 0.03), mDark, 5.2, 0.46, 3.9);
    this._put(new RoundedBoxGeometry(0.46, 0.48, 0.38, 2, 0.03), mBlack, 5.05, 1.15, 3.9);
    const cofSign = this._makeSignTex('KAFFEEECKE', 'Gratis für Azubis', '#78350f', '#fef3c7', '#fbbf24', 256, 72);
    this._put(new THREE.PlaneGeometry(1.2, 0.34), new THREE.MeshBasicMaterial({ map: cofSign }), 5.2, 1.85, 4.25, Math.PI);
    this._addBoxCollider(4.3, 6.1, 3.45, 4.35);
    this._bonusSpot = {
      x: 4.95, z: 2.75, radius: 1.75,
      btnAr: '☕ قهوة مجانية (+طاقة +تركيز)',
      btnDe: '☕ Gratis Kaffee (+Energie)',
      btnEn: '☕ Free Office Espresso (+Energy)'
    };
  }

  _buildBerufsschule() {
    const mOak = this._mat({ map: this._trackTex(createWoodTexture('#c29c6e', '#9e7a4e', 2, 1)), roughness: 0.6 });
    const mMetal = this._mat({ color: '#334155', roughness: 0.45, metalness: 0.4 });
    const mBlack = this._mat({ color: '#0f172a', roughness: 0.5 });
    const mBlue = this._mat({ color: '#1d4ed8', roughness: 0.55 });

    // Front wall giant Smartboard showing IT curriculum
    const boardTex = this._canvasTex(1024, 384, (g, w, h) => {
      g.fillStyle = '#0f3c33';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#cbd5e1';
      g.lineWidth = 14;
      g.strokeRect(7, 7, w - 14, h - 14);
      g.fillStyle = '#fef9c3';
      g.font = 'bold 40px sans-serif';
      g.textAlign = 'center';
      g.fillText('BERUFSSCHULE IT — FACHINFORMATIK', w / 2, 74);
      g.fillStyle = '#e0f2fe';
      g.textAlign = 'left';
      g.font = 'bold 28px monospace';
      g.fillText('• DNS  →  Domain → IP-Adresse', 76, 152);
      g.fillText('• C++  →  int* p = new int; delete p;', 76, 208);
      g.fillText('• Git  →  add → commit → push', 76, 264);
      g.fillText('• Web  →  HTTP 404 | HTTPS (TLS)', 76, 320);
    });
    this._put(new THREE.PlaneGeometry(5.2, 1.95), new THREE.MeshBasicMaterial({ map: boardTex }), 0, 1.85, -7.39);

    const doorSign = this._makeSignTex('RAUM 204 · IT-LABOR', 'Fachinformatiker Ausbildung', '#1e3a8a', '#facc15', '#ffffff', 512, 112);
    this._put(new THREE.PlaneGeometry(2.2, 0.48), new THREE.MeshBasicMaterial({ map: doorSign }), 0, 2.86, -7.39);

    // 1. TEACHER PODIUM & Herr Prof. Becker
    this._buildDesk(0, -5.4, Math.PI, 'terminal', mOak, mMetal, mBlack);
    this._addBoxCollider(-1.08, 1.08, -5.88, -4.92);
    this._buildNPC({ name: 'Herr Becker', x: 1.15, z: -6.25, ry: -0.25, shirtCol: '#374151', hairCol: '#64748b', glasses: true });
    this._stations.teacher = {
      x: 0, z: -4.15, radius: 2.15,
      btnAr: '👨‍🏫 أجب عن سؤال الأستاذ (Smartboard)',
      btnDe: '👨‍🏫 Frage von Herr Becker',
      btnEn: '👨‍🏫 Answer Herr Becker'
    };

    // 2. THREE ROWS OF STUDENT COMPUTER DESKS (wide 3.0m central aisle!)
    const rowZs = [-2.6, -0.3, 2.0];
    rowZs.forEach((rz, ri) => {
      [-3.35, 3.35].forEach((rx, ci) => {
        const mode = (ri + ci) % 2 === 0 ? 'code' : 'terminal';
        this._buildDesk(rx, rz, 0, mode, mOak, mMetal, mBlack);
        this._addBoxCollider(rx - 1.06, rx + 1.06, rz - 0.46, rz + 0.46);
      });
    });

    // Seated Classmates so the classroom feels genuinely alive
    this._buildNPC({ name: 'Lukas', x: 3.35, z: -1.9, ry: Math.PI, shirtCol: '#0369a1', hairCol: '#78350f', seated: true });
    this._buildNPC({ name: 'Mia', x: -3.35, z: -1.9, ry: Math.PI, shirtCol: '#be185d', hairCol: '#92400e', seated: true, glasses: true });
    this._buildNPC({ name: 'Youssef', x: 3.35, z: 0.4, ry: Math.PI, shirtCol: '#15803d', hairCol: '#1f2937', seated: true });

    this._stations.studentDesk = {
      x: -3.35, z: 0.92, radius: 2.05,
      btnAr: '💻 حل تمرين البرمجة / الويب على جهازك',
      btnDe: '💻 Übung am Schüler-PC lösen',
      btnEn: '💻 Solve Lab Task at Student PC'
    };

    // 3. NETWORK LAB SWITCH RACK
    this._put(new THREE.BoxGeometry(0.92, 2.2, 1.0), mBlack, -5.7, 1.1, -5.2);
    const netTex = this._makeRackFrontTex('#22c55e');
    const netMat = new THREE.MeshStandardMaterial({
      map: netTex,
      emissive: '#22c55e',
      emissiveMap: netTex,
      emissiveIntensity: 0.72
    });
    this._materials.add(netMat);
    this._put(new THREE.PlaneGeometry(0.84, 2.05), netMat, -5.23, 1.1, -5.2, Math.PI / 2);
    this._rackLeds.push({ mat: netMat, phase: 0.8 });
    const netSign = this._makeSignTex('NETZWERK-LABOR', 'Router & Switches', '#064e3b', '#4ade80', '#86efac', 256, 72);
    this._put(new THREE.PlaneGeometry(1.5, 0.4), new THREE.MeshBasicMaterial({ map: netSign }), -6.38, 2.35, -5.2, Math.PI / 2);
    this._addBoxCollider(-6.25, -5.18, -5.78, -4.62);

    this._stations.netLab = {
      x: -4.35, z: -5.15, radius: 2.15,
      btnAr: '🌐 اختبار عملي في معمل الشبكات',
      btnDe: '🌐 Praxisaufgabe im Netzwerk-Labor',
      btnEn: '🌐 Network Lab Practical'
    };

    // Right wall German school lockers + timetable
    this._put(new THREE.BoxGeometry(0.54, 2.05, 2.8), mBlue, 6.08, 1.025, 3.25);
    this._addBoxCollider(5.72, 6.5, 1.82, 4.68);
    const schedTex = this._makeSignTex('STUNDENPLAN', 'Mo: Netz • Di: C++ • Mi: Linux', '#1e3a8a', '#ffffff', '#facc15', 512, 112);
    this._put(new THREE.PlaneGeometry(1.65, 0.36), new THREE.MeshBasicMaterial({ map: schedTex }), 6.38, 1.85, -1.2, -Math.PI / 2);

    // Bonus Water/Snack Dispenser
    this._put(new THREE.BoxGeometry(0.72, 1.38, 0.88), mMetal, -5.85, 0.69, 4.05);
    this._put(new THREE.CylinderGeometry(0.18, 0.18, 0.38, 12), this._mat({ color: '#bae6fd', transparent: true, opacity: 0.72 }), -5.85, 1.56, 4.05);
    this._addBoxCollider(-6.3, -5.4, 3.55, 4.58);
    this._bonusSpot = {
      x: -4.65, z: 3.9, radius: 1.75,
      btnAr: '💧 استراحة ماء بارد (+طاقة +تركيز)',
      btnDe: '💧 Trinkpause (+Energie +Fokus)',
      btnEn: '💧 Quick Water Break (+Energy)'
    };
  }

  _buildGuidanceBeacon() {
    this._beaconGroup = new THREE.Group();
    this._beaconRingMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this._beaconBeamMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this._materials.add(this._beaconRingMat, this._beaconBeamMat);

    const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 28), this._beaconRingMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.025;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 1.15, 20, 1, true), this._beaconBeamMat);
    beam.position.y = 0.6;
    this._beaconGroup.add(ring, beam);
    this._world.add(this._beaconGroup);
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
      if (this._beaconGroup) {
        this._beaconGroup.position.set(0, 0, 5.05);
        this._beaconRingMat.color.set('#22c55e');
        this._beaconBeamMat.color.set('#22c55e');
      }
      return;
    }

    objEl.classList.remove('done');
    const st = this._stations[entry.stationId];
    const title = this._tr(entry.task.titleAr, entry.task.titleDe, entry.task.titleEn);
    objEl.textContent = this._tr(
      `المهمة ${this._step + 1}/${this._taskQueue.length}: ${title}`,
      `Aufgabe ${this._step + 1}/${this._taskQueue.length}: ${title}`,
      `Task ${this._step + 1}/${this._taskQueue.length}: ${title}`
    );
    if (this._beaconGroup && st) {
      this._beaconGroup.position.set(st.x, 0, st.z);
      this._beaconRingMat.color.set('#38bdf8');
      this._beaconBeamMat.color.set('#38bdf8');
    }
  }

  _canMoveTo(x, z, r = 0.28) {
    if (x < -ROOM_HALF_W + 0.42 || x > ROOM_HALF_W - 0.42 || z < ROOM_MIN_Z + 0.45) return false;
    const inExitThreshold = Math.abs(x) < 1.32 && z >= ROOM_MAX_Z - 0.45 && z <= DOOR_Z + 0.65 && this._step >= this._taskQueue.length;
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
      this._keys[e.code] = true;
      if (e.code === 'KeyE' && this._currentInteract) {
        this._triggerInteract(this._currentInteract);
      }
    };
    const onKeyUp = (e) => {
      this._keys[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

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

  _checkInteractables() {
    if (this._modalOpen || this._finishing) {
      this._setInteractBtn(null);
      return;
    }

    const p = this._playerPos;
    const entry = this._getCurrentTaskEntry();

    // Active task station has top priority!
    if (entry) {
      const st = this._stations[entry.stationId];
      if (st && Math.hypot(p.x - st.x, p.z - st.z) <= st.radius) {
        this._setInteractBtn({
          id: 'task',
          entry,
          label: this._tr(st.btnAr, st.btnDe, st.btnEn)
        });
        return;
      }
    } else if (Math.hypot(p.x, p.z - 5.1) <= 2.4) {
      this._setInteractBtn({
        id: 'exit',
        style: 'success',
        label: this._tr('🚪 الخروج (Feierabend!)', '🚪 Gehen (Feierabend!)', '🚪 Exit (Feierabend!)')
      });
      return;
    }

    // Optional coffee/water boost once per shift
    if (!this._bonusUsed && this._bonusSpot && Math.hypot(p.x - this._bonusSpot.x, p.z - this._bonusSpot.z) <= this._bonusSpot.radius) {
      this._setInteractBtn({
        id: 'bonus',
        label: this._tr(this._bonusSpot.btnAr, this._bonusSpot.btnDe, this._bonusSpot.btnEn)
      });
      return;
    }

    this._setInteractBtn(null);
  }

  _openTaskModal(entry) {
    this._modalOpen = true;
    this._joyVec = { x: 0, y: 0 };
    this._setInteractBtn(null);
    this._setHandsVisible(false);

    const item = entry.task;
    const modal = this.root.querySelector('#wi-modal');
    const card = this.root.querySelector('#wi-card');
    if (!modal || !card) return;

    let locked = false;
    card.innerHTML = `
      <div class="wi-card-head">
        <strong style="font-size:1rem;">${this._tr(item.titleAr, item.titleDe, item.titleEn)}</strong>
        <span class="wi-badge">${this._step + 1} / ${this._taskQueue.length}</span>
      </div>
      <div class="wi-q-box">
        <div class="wi-q-sub">${this.destination === 'work' ? 'TechNova IT GmbH' : 'Berufsschule IT · R204'}</div>
        <div class="wi-q-txt">${this._tr(item.qAr, item.qDe, item.qEn)}</div>
      </div>
      <div class="wi-opts">
        ${item.options.map((o, idx) => `<button type="button" class="wi-opt" data-idx="${idx}">${o.txt}</button>`).join('')}
      </div>
    `;
    modal.classList.add('open');

    card.querySelectorAll('.wi-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (locked) return;
        locked = true;
        const idx = Number(btn.dataset.idx);
        const chosen = item.options[idx];
        if (chosen?.ok) {
          this._score++;
          btn.classList.add('correct');
          this._sfx('ok');
        } else {
          btn.classList.add('wrong');
          this._sfx('wrong');
          const rightIdx = item.options.findIndex((o) => o.ok);
          card.querySelector(`.wi-opt[data-idx="${rightIdx}"]`)?.classList.add('correct');
        }

        setTimeout(() => {
          if (!this._active) return;
          modal.classList.remove('open');
          this._modalOpen = false;
          this._setHandsVisible(true);
          this._completedStations.add(entry.stationId);
          this._step++;
          this._updateObjectiveUI();

          if (this._step >= this._taskQueue.length) {
            this._sfx('done');
            this._toast(this._tr(
              '🎉 أنجزت كل مهام اليوم! توجّه للباب الزجاجي للخروج',
              '🎉 Alle Aufgaben fertig! Geh zur Ausgangstür',
              '🎉 All tasks done! Head to the sliding glass exit door'
            ));
          } else {
            this._toast(chosen?.ok
              ? this._tr('✅ إجابة ممتازة! اتبع الدائرة للمحطة التالية', '✅ Super! Weiter zur nächsten Station', '✅ Great job! Follow the ring to the next station')
              : this._tr('📌 تم التعلّم! توجّه للمحطة التالية', '📌 Gemerkt! Weiter zur nächsten Station', '📌 Noted! Move to the next station'));
          }
        }, 820);
      });
    });
  }

  _triggerInteract(target) {
    if (this._modalOpen || this._finishing || !target) return;
    if (target.id === 'task') {
      this._openTaskModal(target.entry);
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
    this._sfx('door');
    const score = this._score;
    const cb = this.onComplete;

    const veil = document.createElement('div');
    veil.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#0b0e13;opacity:0;pointer-events:none;transition:opacity 0.16s ease;';
    document.body.appendChild(veil);
    requestAnimationFrame(() => { veil.style.opacity = '0.75'; });
    setTimeout(() => {
      this.destroy();
      cb({ score });
      veil.style.opacity = '0';
      setTimeout(() => veil.remove(), 220);
    }, 180);
  }

  _loop() {
    if (!this._active) return;
    this._rafId = requestAnimationFrame(() => this._loop());
    const dt = Math.min(this._clock.getDelta(), 0.05);
    const t = performance.now() * 0.001;

    this._updateWalk(dt);
    this._updateExitDoors(dt);
    this._updateNPCs(dt, t);
    this._updateBeaconAndLeds(t);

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

    // Auto-finish when player physically walks out the sliding glass exit door after tasks are done!
    if (!this._finishing && this._step >= this._taskQueue.length && this._playerPos.z > DOOR_Z - 0.12 && Math.abs(this._playerPos.x) < 1.35) {
      this._finishShift();
      return;
    }

    // Gentle reminder if pushing the exit doors before completing shift tasks
    if (this._exitWarnCooldown > 0) this._exitWarnCooldown -= dt;
    if (this._step < this._taskQueue.length && this._playerPos.z > ROOM_MAX_Z - 0.56 && Math.abs(this._playerPos.x) < 1.4 && this._exitWarnCooldown <= 0) {
      this._exitWarnCooldown = 4.0;
      const rem = this._taskQueue.length - this._step;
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
      // Gentle realistic breathing
      n.torso.position.y = n.baseY + Math.sin(t * 1.9 + n.phase) * 0.012;
      // Gently turn head toward player when close
      const dx = this._playerPos.x - n.group.position.x;
      const dz = this._playerPos.z - n.group.position.z;
      const dist = Math.hypot(dx, dz);
      let targetHeadY = 0;
      if (dist < 4.5) {
        const angToPlayer = Math.atan2(dx, dz) - n.group.rotation.y;
        targetHeadY = Math.max(-0.7, Math.min(0.7, Math.atan2(Math.sin(angToPlayer), Math.cos(angToPlayer))));
      }
      n.headPivot.rotation.y += (targetHeadY - n.headPivot.rotation.y) * Math.min(1, dt * 4);
    }
  }

  _updateBeaconAndLeds(t) {
    if (this._beaconGroup) {
      this._beaconGroup.rotation.y = t * 0.85;
      const s = 0.92 + Math.sin(t * 4.2) * 0.08;
      this._beaconGroup.scale.set(s, 1, s);
    }
    for (const r of this._rackLeds) {
      r.mat.emissiveIntensity = 0.58 + Math.sin(t * 5.2 + r.phase) * 0.22;
    }
  }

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
    this._hands?.dispose();
    if (this._scene) {
      this._scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (m.map && m.map.dispose) m.map.dispose();
            m.dispose();
          });
        }
      });
      this._scene = null;
    }
    this._materials.forEach((m) => m?.dispose?.());
    this._materials.clear();
    this._textures.forEach((t) => t?.dispose?.());
    this._textures = [];
    this._npcs = [];
    this._rackLeds = [];
    if (this._renderer) {
      this._renderer.dispose();
      this._renderer.forceContextLoss();
      this._renderer = null;
    }
    this.root?.remove();
    document.getElementById('wi-interior-styles')?.remove();
  }
}
