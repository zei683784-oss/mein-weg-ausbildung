import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { i18n } from '../systems/I18nSystem.js';
import { eventBus } from '../core/EventBus.js';
import { FPSHandsModule } from '../player/FPSHandsModule.js';
import { buildGermanStreetBuildingsV2 } from '../world/GermanBuildingsV2.js';
import { AtmosphereModule } from '../world/AtmosphereModule.js';
import {
  createAsphaltTexture,
  createSidewalkTexture,
  createBikeLaneTexture,
  createCurbTexture
} from '../world/GermanWorldTextures.js';

export class GermanStreetScene {
  constructor(options = {}) {
    this.mode = options.mode || 'morning';
    this.destination = options.destination || 'school';
    this.onArrive = options.onArrive || (() => {});
    this.onReturnHome = options.onReturnHome || (() => {});

    const nearHome = Boolean(options.spawnNearHome);
    this._spawnNearHome = nearHome;

    this.phase = 'street';
    this._active = true;
    this._textures = [];
    this._lampGlowMats = [];
    this._scrollGroup = null;
    this._bus = null;
    this._busDoors = [];
    this._busWheels = [];
    this._busState = 'hidden';
    this._busX = -46;

    // Ground materials for dynamic rain wetness
    this._asphaltMat = null;
    this._sidewalkMat = null;
    this._radMat = null;
    this._wetColorDry = new THREE.Color('#ffffff');
    this._wetColorRoad = new THREE.Color('#8a95a6');
    this._wetColorWalk = new THREE.Color('#aeb6c2');

    this._ampelGreen = true;
    this._ampelTimer = 0;
    this._jaywalkWarned = false;
    this._boughtCoffee = false;
    this._boughtDoener = false;
    this._boughtMed = false;
    this._checkedMail = false;

    this._rideElapsed = 0;
    this._rideDuration = 13;
    this._stopPressed = false;
    this._rideDone = false;

    this._playerPos =
      this.mode === 'return'
        ? (nearHome
            ? new THREE.Vector3(-12.6, 1.65, 4.1)
            : new THREE.Vector3(11.5, 1.65, 3.85))
        : new THREE.Vector3(-15.5, 1.65, 3.85);
    this._yaw = this.mode === 'return'
      ? (nearHome ? Math.PI * 0.64 : Math.PI * 0.5)
      : -Math.PI * 0.5;
    this._pitch = -0.04;
    this._walkBob = 0;

    this._homeDoorPivot = null;
    this._homeDoorAngle = 0;
    this._homeDoorTarget = 0;
    this._homeDoorOpening = false;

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
    this._unsubHud = null;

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

  _dayPhase() {
    if (this.mode === 'return') return 'sunset';
    const h = timeSystem.getNormalizedDayTime() * 24;
    if (h >= 6 && h < 10) return 'morning';
    if (h >= 10 && h < 17) return 'noon';
    if (h >= 17 && h < 20) return 'sunset';
    return 'night';
  }

  _sfx(type) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!this._audioCtx) this._audioCtx = new Ctx();
      if (this._audioCtx.state === 'suspended') this._audioCtx.resume();
      const ctx = this._audioCtx;
      const now = ctx.currentTime;

      const tone = (freq, dur, gainVal = 0.08, wave = 'sine', delay = 0) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + delay);
        g.gain.setValueAtTime(0.0001, now + delay);
        g.gain.exponentialRampToValueAtTime(gainVal, now + delay + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
        osc.connect(g).connect(ctx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + dur + 0.02);
      };

      if (type === 'scan') {
        tone(1046, 0.09, 0.11, 'sine', 0);
        tone(1568, 0.16, 0.11, 'sine', 0.09);
      } else if (type === 'stop') {
        tone(880, 0.14, 0.12, 'triangle', 0);
        tone(660, 0.24, 0.11, 'triangle', 0.14);
      } else if (type === 'buy') {
        tone(740, 0.08, 0.08, 'sine', 0);
        tone(988, 0.14, 0.09, 'sine', 0.08);
      } else if (type === 'warn') {
        tone(320, 0.16, 0.09, 'sawtooth', 0);
        tone(250, 0.2, 0.09, 'sawtooth', 0.15);
      } else if (type === 'door') {
        const len = Math.floor(ctx.sampleRate * 0.45);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filt = ctx.createBiquadFilter();
        filt.type = 'bandpass';
        filt.frequency.value = 1800;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.07, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        src.connect(filt).connect(g).connect(ctx.destination);
        src.start(now);
      }
    } catch {
      // Ignore audio errors
    }
  }

  _injectStyles() {
    document.getElementById('gs-commute-styles')?.remove();
    const s = document.createElement('style');
    s.id = 'gs-commute-styles';
    s.textContent = `
      .gs-root {
        position: fixed;
        inset: 0;
        z-index: 9500;
        background: #0b1220;
        overflow: hidden;
        pointer-events: auto !important;
        user-select: none;
        -webkit-user-select: none;
        touch-action: none;
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
        color: #f8fafc;
      }
      .gs-root * { box-sizing: border-box; }
      .gs-canvas-wrap { position: absolute; inset: 0; z-index: 1; }
      .gs-canvas-wrap canvas { width: 100% !important; height: 100% !important; display: block; }

      .gs-hud-top {
        position: absolute;
        top: calc(10px + env(safe-area-inset-top, 0px));
        left: 12px;
        right: 12px;
        z-index: 5;
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 10px;
        pointer-events: none;
      }
      .gs-chip {
        background: rgba(15, 23, 42, 0.8);
        border: 1px solid rgba(148, 163, 184, 0.28);
        backdrop-filter: blur(10px);
        padding: 7px 12px;
        border-radius: 12px;
        font-size: 0.78rem;
        font-weight: 700;
        display: flex;
        align-items: center;
        gap: 8px;
        pointer-events: auto;
      }
      .gs-objective {
        background: rgba(15, 23, 42, 0.84);
        border: 1px solid rgba(56, 189, 248, 0.4);
        backdrop-filter: blur(10px);
        padding: 7px 14px;
        border-radius: 999px;
        font-size: 0.8rem;
        font-weight: 700;
        color: #e0f2fe;
        text-align: center;
        max-width: 58%;
      }

      .gs-crosshair {
        position: absolute;
        top: 50%;
        left: 50%;
        width: 7px;
        height: 7px;
        margin: -3.5px 0 0 -3.5px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.8);
        box-shadow: 0 0 6px rgba(0, 0, 0, 0.6);
        z-index: 4;
        pointer-events: none;
      }

      .gs-toast {
        position: absolute;
        top: calc(58px + env(safe-area-inset-top, 0px));
        left: 50%;
        transform: translateX(-50%);
        z-index: 9;
        background: rgba(15, 23, 42, 0.92);
        border: 1px solid rgba(56, 189, 248, 0.5);
        color: #f8fafc;
        padding: 8px 16px;
        border-radius: 999px;
        font-size: 0.82rem;
        font-weight: 700;
        opacity: 0;
        transition: opacity 0.25s ease;
        pointer-events: none;
        white-space: nowrap;
      }
      .gs-toast.show { opacity: 1; }

      .gs-joy-zone {
        position: absolute;
        left: 18px;
        bottom: calc(18px + env(safe-area-inset-bottom, 0px));
        width: 118px;
        height: 118px;
        border-radius: 50%;
        background: rgba(15, 23, 42, 0.42);
        border: 2px solid rgba(255, 255, 255, 0.2);
        z-index: 6;
        display: flex;
        align-items: center;
        justify-content: center;
        pointer-events: auto !important;
        touch-action: none;
      }
      .gs-joy-knob {
        width: 48px;
        height: 48px;
        border-radius: 50%;
        background: radial-gradient(circle at 35% 35%, #7dd3fc, #0284c7);
        border: 2px solid rgba(255, 255, 255, 0.7);
        box-shadow: 0 4px 14px rgba(2, 132, 199, 0.45);
        pointer-events: none;
        transform: translate(0, 0);
      }

      .gs-action-wrap {
        position: absolute;
        right: 18px;
        bottom: calc(26px + env(safe-area-inset-bottom, 0px));
        z-index: 6;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 8px;
        pointer-events: none;
      }
      .gs-interact-btn {
        display: none;
        background: linear-gradient(135deg, #38bdf8, #0284c7);
        color: #020617;
        border: 2px solid rgba(255, 255, 255, 0.65);
        padding: 12px 18px;
        border-radius: 14px;
        font-size: 0.88rem;
        font-weight: 800;
        box-shadow: 0 8px 24px rgba(14, 165, 233, 0.45);
        cursor: pointer;
        pointer-events: auto !important;
        animation: gsPulse 1.4s infinite;
      }
      .gs-interact-btn.visible { display: inline-flex; align-items: center; gap: 7px; }
      @keyframes gsPulse {
        0%, 100% { transform: scale(1); }
        50% { transform: scale(1.04); }
      }

      .gs-modal {
        position: absolute;
        inset: 0;
        z-index: 12;
        background: rgba(2, 6, 23, 0.72);
        backdrop-filter: blur(8px);
        display: none;
        align-items: center;
        justify-content: center;
        padding: 16px;
        pointer-events: auto !important;
      }
      .gs-modal.open { display: flex; }
      .gs-ticket-card {
        width: min(390px, 94vw);
        background: linear-gradient(145deg, #0f172a, #1e293b);
        border: 1px solid rgba(56, 189, 248, 0.45);
        border-radius: 20px;
        padding: 18px;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.6);
        text-align: center;
      }
      .gs-dticket {
        background: linear-gradient(135deg, #111827 0%, #1e3a8a 60%, #dc2626 100%);
        border-radius: 14px;
        padding: 14px 16px;
        margin: 12px 0;
        border: 1px solid rgba(255, 255, 255, 0.22);
        text-align: start;
        position: relative;
        overflow: hidden;
      }
      .gs-dticket-top {
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: 0.72rem;
        font-weight: 800;
        letter-spacing: 0.05em;
        color: #fde047;
      }
      .gs-dticket-title {
        font-size: 1.05rem;
        font-weight: 900;
        margin: 6px 0 4px;
        color: #fff;
      }
      .gs-dticket-meta {
        display: flex;
        justify-content: space-between;
        font-size: 0.74rem;
        color: #e2e8f0;
        margin-top: 8px;
      }
      .gs-scan-btn {
        width: 100%;
        padding: 12px;
        border-radius: 12px;
        border: none;
        background: linear-gradient(135deg, #22c55e, #16a34a);
        color: #022c22;
        font-size: 0.92rem;
        font-weight: 900;
        cursor: pointer;
        box-shadow: 0 6px 20px rgba(34, 197, 94, 0.4);
      }
      .gs-scan-btn.scanned {
        background: #38bdf8;
        color: #020617;
      }

      .gs-bus-ui {
        position: absolute;
        inset: 0;
        z-index: 10;
        display: none;
        pointer-events: none;
      }
      .gs-bus-ui.active { display: block; }
      .gs-bus-banner {
        position: absolute;
        top: calc(14px + env(safe-area-inset-top, 0px));
        left: 50%;
        transform: translateX(-50%);
        background: rgba(2, 6, 23, 0.88);
        border: 2px solid #f59e0b;
        color: #fbbf24;
        padding: 8px 18px;
        border-radius: 10px;
        font-family: monospace;
        font-size: 0.88rem;
        font-weight: 800;
        letter-spacing: 0.03em;
        box-shadow: 0 0 18px rgba(245, 158, 11, 0.3);
        white-space: nowrap;
      }
      .gs-bus-bottom {
        position: absolute;
        bottom: calc(18px + env(safe-area-inset-bottom, 0px));
        left: 16px;
        right: 16px;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
      }
      .gs-stop-btn {
        background: linear-gradient(145deg, #ef4444, #b91c1c);
        color: #fff;
        border: 3px solid #fecaca;
        width: 82px;
        height: 82px;
        border-radius: 50%;
        font-size: 0.95rem;
        font-weight: 900;
        box-shadow: 0 0 24px rgba(239, 68, 68, 0.6);
        cursor: pointer;
        pointer-events: auto !important;
        transition: transform 0.14s ease;
      }
      .gs-stop-btn:active { transform: scale(0.92); }
      .gs-stop-btn.pressed {
        background: #22c55e;
        border-color: #bbf7d0;
        box-shadow: 0 0 24px rgba(34, 197, 94, 0.7);
      }
      .gs-skip-btn {
        background: rgba(15, 23, 42, 0.82);
        border: 1px solid rgba(148, 163, 184, 0.35);
        color: #e2e8f0;
        padding: 9px 15px;
        border-radius: 10px;
        font-size: 0.8rem;
        font-weight: 700;
        cursor: pointer;
        pointer-events: auto !important;
      }
    `;
    document.head.appendChild(s);
  }

  _mount() {
    this._injectStyles();
    const isRtl = this._lang() === 'ar';
    const destLabel =
      this.destination === 'work'
        ? this._tr('شركة IT (TechNova GmbH)', 'IT-Firma (TechNova GmbH)', 'IT Company (TechNova GmbH)')
        : this._tr('المدرسة المهنية (Berufsschule)', 'Berufsschule IT', 'Vocational School');

    const objText =
      this.mode === 'return'
        ? this._tr('🏠 ارجع لمدخل بنايتك (رقم 14)', '🏠 Geh zurück zu Haus Nr. 14', '🏠 Walk back to Building Nr. 14')
        : this._tr(`🚌 امشِ لموقف الباص (H) — وجهتك: ${destLabel}`, `🚌 Geh zur Haltestelle (H) — Ziel: ${destLabel}`, `🚌 Walk to Bus Stop (H) — ${destLabel}`);

    this.root = document.createElement('div');
    this.root.className = 'gs-root';
    this.root.innerHTML = `
      <div class="gs-canvas-wrap" id="gs-canvas-wrap"></div>
      <div class="gs-crosshair" id="gs-crosshair"></div>

      <div class="gs-hud-top" dir="${isRtl ? 'rtl' : 'ltr'}" id="gs-hud-top">
        <div class="gs-chip">
          <span id="gs-clock">🕒 ${timeSystem.getFormattedTime()}</span>
          <span>·</span>
          <span id="gs-money">💶 ${Number(gameState.state.player.money || 0).toFixed(2).replace('.00', '')} €</span>
        </div>
        <div class="gs-objective" id="gs-objective">${objText}</div>
      </div>

      <div class="gs-toast" id="gs-toast"></div>

      <div class="gs-joy-zone" id="gs-joy-zone">
        <div class="gs-joy-knob" id="gs-joy-knob"></div>
      </div>

      <div class="gs-action-wrap">
        <button type="button" class="gs-interact-btn" id="gs-interact-btn"></button>
      </div>

      <div class="gs-modal" id="gs-ticket-modal" dir="${isRtl ? 'rtl' : 'ltr'}">
        <div class="gs-ticket-card">
          <div style="font-size:0.82rem; color:#94a3b8; font-weight:700;">
            🚌 ${this._tr('الباص 42 — السائق: "Guten Morgen!"', 'Bus 42 — Fahrer: "Guten Morgen!"', 'Bus 42 — Driver: "Guten Morgen!"')}
          </div>
          <div class="gs-dticket">
            <div class="gs-dticket-top">
              <span>DEUTSCHLANDTICKET · AZUBI</span>
              <span>DB / VBB</span>
            </div>
            <div class="gs-dticket-title">${gameState.state.player.name || 'Azubi'}</div>
            <div style="font-size:0.72rem; color:#cbd5e1;">Fachinformatiker · ${this._tr('ساري المفعول', 'Gültig', 'Valid')}</div>
            <div class="gs-dticket-meta">
              <span>📱 NFC / QR READY</span>
              <span>2026 / 2027</span>
            </div>
          </div>
          <button type="button" class="gs-scan-btn" id="gs-scan-btn">
            📲 ${this._tr('مسح البطاقة والصعود للباص', 'Ticket scannen & Einsteigen', 'Scan Ticket & Board')}
          </button>
        </div>
      </div>

      <div class="gs-bus-ui" id="gs-bus-ui">
        <div class="gs-bus-banner" id="gs-bus-banner">
          LINIE 42 ▸ ${this.destination === 'work' ? 'TECHNOVA IT-PARK' : 'BERUFSSCHULE IT'}
        </div>
        <div class="gs-bus-bottom">
          <button type="button" class="gs-skip-btn" id="gs-skip-ride">
            ⏭ ${this._tr('تخطي الرحلة', 'Fahrt überspringen', 'Skip Ride')}
          </button>
          <button type="button" class="gs-stop-btn" id="gs-stop-btn">STOP</button>
        </div>
      </div>
    `;
    document.body.appendChild(this.root);

    this._init3D();
    this._bindControls();

    // Sync HUD money whenever Pfand or other systems update player state
    this._unsubHud = eventBus.on('hud:refresh', () => this._updateHudStats());

    if (this.mode === 'morning') {
      this._busState = 'approaching';
      this._busX = -46;
      this._bus.position.x = this._busX;
    } else {
      this._busState = 'departing';
      this._busX = 11;
      this._bus.position.x = this._busX;
    }

    this._clock.start();
    this._loop();
  }

  _toast(msg) {
    const el = this.root?.querySelector('#gs-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  _updateHudStats() {
    const c = this.root?.querySelector('#gs-clock');
    const m = this.root?.querySelector('#gs-money');
    if (c) c.textContent = `🕒 ${timeSystem.getFormattedTime()}`;
    if (m) {
      const val = Number(gameState.state.player.money || 0);
      m.textContent = `💶 ${val.toFixed(2).replace('.00', '')} €`;
    }
  }

  _addEmptyPfandBottle(qty = 1) {
    if (!gameState.state.player.inventory) gameState.state.player.inventory = [];
    const inv = gameState.state.player.inventory;
    const existing = inv.find((it) => it.id === 'bottle' || it.id === 'pfand_bottle');
    if (existing) {
      existing.qty += qty;
    } else {
      inv.push({ id: 'bottle', icon: '🍾', name: 'قنينة فارغة', nameDe: 'Leergut', qty });
    }
    eventBus.emit('hud:refresh');
  }

  _canvasTex(w, h, draw, repeatX = 1, repeatY = 1) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    if (repeatX > 1 || repeatY > 1) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeatX, repeatY);
    }
    this._textures.push(t);
    return t;
  }

  _init3D() {
    const wrap = this.root.querySelector('#gs-canvas-wrap');
    const w = Math.max(window.innerWidth, 320);
    const h = Math.max(window.innerHeight, 240);

    this._scene = new THREE.Scene();
    const dp = this._dayPhase();
    const skyColors = {
      morning: '#c7e2f7',
      noon: '#93c5fd',
      sunset: '#f5b07c',
      night: '#0b1124'
    };
    const skyCol = new THREE.Color(skyColors[dp]);
    this._scene.background = skyCol;
    this._scene.fog = new THREE.Fog(skyCol, 24, 72);

    this._camera = new THREE.PerspectiveCamera(62, w / h, 0.1, 100);
    this._camera.rotation.order = 'YXZ';
    // Add camera to scene so WeatherModule & PfandModule always locate it reliably
    this._scene.add(this._camera);

    this._renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this._renderer.setSize(w, h);
    this._renderer.outputColorSpace = THREE.SRGBColorSpace;
    this._renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this._renderer.toneMappingExposure = dp === 'night' ? 0.92 : 1.08;
    wrap.appendChild(this._renderer.domElement);

    this._hands = new FPSHandsModule(this._camera, this._scene);

    const isNight = dp === 'night';
    const isSunset = dp === 'sunset';
    const hemi = new THREE.HemisphereLight(
      isNight ? '#334155' : isSunset ? '#fed7aa' : '#e0f2fe',
      '#334155',
      isNight ? 0.55 : 0.95
    );
    this._scene.add(hemi);

    const sun = new THREE.DirectionalLight(
      isNight ? '#93c5fd' : isSunset ? '#fb923c' : '#fffbeb',
      isNight ? 0.45 : 1.35
    );
    sun.position.set(16, 22, 12);
    this._scene.add(sun);

    this._streetGroup = new THREE.Group();
    this._scene.add(this._streetGroup);

    this._buildRoadAndSidewalks();
    this._buildGermanBuildings(true); // Always build lit window material so AtmosphereModule drives day/night smoothly
    this._buildBriefkastenAndHomeDoor();
    this._buildBaeckerei();
    this._buildTrafficLight();
    this._buildBusStop();
    this._buildStreetFurniture(isNight || isSunset);
    this._build3DBus();
    this._buildBusCabinScene(isNight || isSunset);

    // Attach AtmosphereModule LAST so it collects all buildings, windows, lamps, clutter & weather in one pass
    AtmosphereModule.tryAttach(this._scene);
  }

  _buildRoadAndSidewalks() {
    const asphaltTex = createAsphaltTexture(18, 2);
    const paveTex = createSidewalkTexture(26, 2);
    const bikeTex = createBikeLaneTexture(1, 26);
    const curbTex = createCurbTexture(32, 1);
    this._textures.push(asphaltTex, paveTex, bikeTex, curbTex);

    this._asphaltMat = new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 0.9,
      metalness: 0.02
    });
    const road = new THREE.Mesh(new THREE.PlaneGeometry(96, 8.2), this._asphaltMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0, -2.1);
    this._streetGroup.add(road);

    // Dashed white road centerline along X
    const dashMat = new THREE.MeshStandardMaterial({ color: '#e5e7eb', roughness: 0.72 });
    const dashGeo = new THREE.PlaneGeometry(2.4, 0.14);
    const dashCount = 15;
    const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < dashCount; i++) {
      dummy.position.set(-42 + i * 6.0, 0.008, -2.1);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      dashes.setMatrixAt(i, dummy.matrix);
    }
    dashes.instanceMatrix.needsUpdate = true;
    this._streetGroup.add(dashes);

    // Sidewalks + Granite Curbs (Bordstein)
    this._sidewalkMat = new THREE.MeshStandardMaterial({
      map: paveTex,
      roughness: 0.86,
      metalness: 0.02
    });
    const curbMat = new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.8 });

    const nearWalk = new THREE.Mesh(new THREE.BoxGeometry(96, 0.14, 4.4), this._sidewalkMat);
    nearWalk.position.set(0, 0.07, 4.2);
    const nearCurb = new THREE.Mesh(new THREE.BoxGeometry(96, 0.16, 0.18), curbMat);
    nearCurb.position.set(0, 0.08, 2.02);

    const farWalk = new THREE.Mesh(new THREE.BoxGeometry(96, 0.14, 4.4), this._sidewalkMat);
    farWalk.position.set(0, 0.07, -8.4);
    const farCurb = new THREE.Mesh(new THREE.BoxGeometry(96, 0.16, 0.18), curbMat);
    farCurb.position.set(0, 0.08, -6.22);

    this._streetGroup.add(nearWalk, nearCurb, farWalk, farCurb);

    // Red German bike lane (Radweg) rotated so edge stripes run along X
    this._radMat = new THREE.MeshStandardMaterial({
      map: bikeTex,
      roughness: 0.84,
      metalness: 0.02
    });
    const radweg = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 96), this._radMat);
    radweg.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    radweg.position.set(0, 0.146, 2.58);
    this._streetGroup.add(radweg);

    // Zebrastreifen (crosswalk)
    const stripeMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.7 });
    for (let i = -3; i <= 3; i++) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.52), stripeMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(2.0, 0.015, -2.1 + i * 1.02);
      this._streetGroup.add(stripe);
    }
  }

  _buildGermanBuildings(litWindows) {
    // Use optimized V2 Altbau architecture with PBR textures & German storefronts
    buildGermanStreetBuildingsV2(this._streetGroup, litWindows, this._textures, {
      autoAttachAtmosphere: false
    });
  }

  _buildBriefkastenAndHomeDoor() {
    const g = new THREE.Group();
    g.position.set(-15.5, 0.14, 6.35);

    const doorFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 2.55, 0.22),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5 })
    );
    doorFrame.position.set(0, 1.275, 0);

    this._homeDoorPivot = new THREE.Group();
    this._homeDoorPivot.position.set(-0.575, 1.25, 0);
    const homeGlass = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 2.25, 0.12),
      new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.2, metalness: 0.3 })
    );
    homeGlass.position.set(0.575, 0, 0);
    const homeHandle = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.42, 0.06),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.85, roughness: 0.2 })
    );
    homeHandle.position.set(1.02, -0.05, -0.09);
    const homeBar = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.06, 0.08),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.7, roughness: 0.3 })
    );
    homeBar.position.set(0.575, -0.88, -0.06);
    this._homeDoorPivot.add(homeGlass, homeHandle, homeBar);

    const nrTex = this._canvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 64px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('14', w / 2, h / 2 + 4);
    });
    const nrPlate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.38, 0.38),
      new THREE.MeshBasicMaterial({ map: nrTex })
    );
    nrPlate.rotation.y = Math.PI;
    nrPlate.position.set(1.15, 2.2, -0.12);

    const mailBox = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 0.85, 0.18),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.65, roughness: 0.35 })
    );
    mailBox.position.set(-1.35, 1.35, -0.05);

    const mailTex = this._canvasTex(256, 192, (ctx, w, h) => {
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(0, 0, w, h);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 2; c++) {
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(10 + c * 120, 10 + r * 58, 112, 50);
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(20 + c * 120, 20 + r * 58, 92, 6);
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(24 + c * 120, 34 + r * 58, 60, 16);
        }
      }
    });
    const mailFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 0.8),
      new THREE.MeshBasicMaterial({ map: mailTex })
    );
    mailFace.rotation.y = Math.PI;
    mailFace.position.set(-1.35, 1.35, -0.15);

    g.add(doorFrame, this._homeDoorPivot, nrPlate, mailBox, mailFace);
    this._streetGroup.add(g);
  }

  _buildBaeckerei() {
    const g = new THREE.Group();
    g.position.set(-5.2, 0.14, 6.32);

    const shopWin = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 2.2, 0.16),
      new THREE.MeshStandardMaterial({
        color: '#fef3c7',
        emissive: '#f59e0b',
        emissiveIntensity: 0.45,
        roughness: 0.25
      })
    );
    shopWin.position.set(0, 1.25, 0);

    const awningTex = this._canvasTex(256, 64, (ctx, w, h) => {
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#b91c1c' : '#fef3c7';
        ctx.fillRect(i * 32, 0, 32, h);
      }
    });
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 0.14, 1.15),
      new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.85 })
    );
    awning.position.set(0, 2.55, -0.52);
    awning.rotation.x = 0.24;

    const signTex = this._canvasTex(512, 96, (ctx, w, h) => {
      ctx.fillStyle = '#451a03';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 6;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = '#fef3c7';
      ctx.font = 'bold 44px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🥨 BÄCKEREI MÜLLER', w / 2, h / 2 + 2);
    });
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 0.72),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    sign.rotation.y = Math.PI;
    sign.position.set(0, 3.1, -0.14);

    g.add(shopWin, awning, sign);
    this._streetGroup.add(g);
  }

  _buildTrafficLight() {
    const g = new THREE.Group();
    g.position.set(3.6, 0.14, 2.05);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.07, 3.3, 12),
      new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.4, roughness: 0.45 })
    );
    pole.position.y = 1.65;
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.68, 0.26),
      new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.5 })
    );
    box.position.y = 2.85;

    this._ampelRedMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ef4444',
      emissiveIntensity: 0.1
    });
    this._ampelGreenMat = new THREE.MeshStandardMaterial({
      color: '#22c55e',
      emissive: '#22c55e',
      emissiveIntensity: 1.5
    });

    const redLamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), this._ampelRedMat);
    redLamp.position.set(-0.14, 3.0, 0);
    const greenLamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), this._ampelGreenMat);
    greenLamp.position.set(-0.14, 2.7, 0);

    const pushBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.22, 0.12),
      new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.45 })
    );
    pushBox.position.set(0, 1.15, 0.08);

    g.add(pole, box, redLamp, greenLamp, pushBox);
    this._streetGroup.add(g);
  }

  _buildBusStop() {
    const g = new THREE.Group();
    g.position.set(11.2, 0.14, 4.95);

    const metal = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.35, roughness: 0.45 });
    const glass = new THREE.MeshStandardMaterial({ color: '#bae6fd', transparent: true, opacity: 0.28, roughness: 0.1 });

    [-1.7, 1.7].forEach((px) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.45, 0.1), metal);
      post.position.set(px, 1.225, 0.5);
      g.add(post);
    });
    const backGlass = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.1, 0.06), glass);
    backGlass.position.set(0, 1.25, 0.5);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.12, 1.65), metal);
    roof.position.set(0, 2.48, -0.1);
    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.08, 0.42),
      new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.75 })
    );
    bench.position.set(0, 0.52, 0.18);

    const hPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 12), metal);
    hPole.position.set(-2.3, 1.6, -1.6);

    const hTex = this._canvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(64, 64, 60, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.fillStyle = '#15803d';
      ctx.font = 'bold 74px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('H', 64, 68);
    });
    const hSign = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.06, 24),
      [
        metal,
        new THREE.MeshBasicMaterial({ map: hTex }),
        new THREE.MeshBasicMaterial({ map: hTex })
      ]
    );
    hSign.rotation.x = Math.PI / 2;
    hSign.position.set(-2.3, 3.05, -1.6);

    this._boardCanvas = document.createElement('canvas');
    this._boardCanvas.width = 512;
    this._boardCanvas.height = 128;
    this._boardCtx = this._boardCanvas.getContext('2d');
    this._boardTex = new THREE.CanvasTexture(this._boardCanvas);
    this._boardTex.colorSpace = THREE.SRGBColorSpace;
    this._textures.push(this._boardTex);
    this._drawDepartureBoard(1);

    const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.48, 0.12), metal);
    boardFrame.position.set(-2.3, 2.32, -1.6);
    const boardScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.64, 0.38),
      new THREE.MeshBasicMaterial({ map: this._boardTex })
    );
    boardScreen.rotation.y = Math.PI;
    boardScreen.position.set(-2.3, 2.32, -1.67);
    const boardScreenFront = new THREE.Mesh(
      new THREE.PlaneGeometry(1.64, 0.38),
      new THREE.MeshBasicMaterial({ map: this._boardTex })
    );
    boardScreenFront.position.set(-2.3, 2.32, -1.53);

    g.add(backGlass, roof, bench, hPole, hSign, boardFrame, boardScreen, boardScreenFront);
    this._streetGroup.add(g);
  }

  _drawDepartureBoard(mins) {
    const ctx = this._boardCtx;
    if (!ctx) return;
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 28px monospace';
    const dest = this.destination === 'work' ? 'TechNova IT-Park' : 'Berufsschule IT';
    ctx.fillText(`42  ${dest}`, 18, 48);
    ctx.fillStyle = mins <= 0 ? '#4ade80' : '#fbbf24';
    ctx.fillText(mins <= 0 ? 'SOFORT' : `${mins} Min`, 390, 48);
    ctx.fillStyle = '#fb923c';
    ctx.font = '22px monospace';
    ctx.fillText('18  Hauptbahnhof (+2)', 18, 96);
    ctx.fillText('7 Min', 415, 96);
    this._boardTex.needsUpdate = true;
  }

  _buildStreetFurniture(lampsOn) {
    const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.35, roughness: 0.45 });
    // Exact emissive '#fde047' so AtmosphereModule animates streetlamp bulbs automatically
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#fef9c3',
      emissive: '#fde047',
      emissiveIntensity: lampsOn ? 1.8 : 0.1
    });
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#2f6f3e', roughness: 0.85 });

    // Soft radial warm glow pool for streetlamps on wet/night asphalt
    const glowTex = this._canvasTex(128, 128, (ctx, w, h) => {
      const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      g.addColorStop(0, 'rgba(255, 224, 150, 0.85)');
      g.addColorStop(0.45, 'rgba(255, 200, 110, 0.32)');
      g.addColorStop(1, 'rgba(255, 190, 90, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });

    [-20, -9, 1, 14, 24].forEach((x) => {
      const lamp = new THREE.Group();
      lamp.position.set(x, 0.14, 2.15);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4.6, 10), poleMat);
      pole.position.y = 2.3;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.9), poleMat);
      arm.position.set(0, 4.55, -0.42);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.42), bulbMat);
      head.position.set(0, 4.48, -0.82);
      lamp.add(pole, arm, head);
      this._streetGroup.add(lamp);

      // Pavement light pool under each streetlamp
      const poolMat = new THREE.MeshBasicMaterial({
        map: glowTex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      this._lampGlowMats.push(poolMat);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.6), poolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(x, 0.018, 0.95);
      this._streetGroup.add(pool);

      // Placeholder tree group (auto-upgraded into proper Linden trees by StreetClutterModule)
      const tree = new THREE.Group();
      tree.position.set(x + 3.5, 0.14, -6.8);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 2.2, 10), trunkMat);
      trunk.position.y = 1.1;
      const crown = new THREE.Mesh(new THREE.SphereGeometry(1.35, 12, 10), leafMat);
      crown.position.y = 2.8;
      tree.add(trunk, crown);
      this._streetGroup.add(tree);
    });

    const car = new THREE.Group();
    car.position.set(-12, 0, -4.4);
    const carMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.35, roughness: 0.42 });
    const cBody = new THREE.Mesh(new RoundedBoxGeometry(3.8, 0.72, 1.65, 3, 0.12), carMat);
    cBody.position.y = 0.62;
    const cTop = new THREE.Mesh(new RoundedBoxGeometry(2.1, 0.58, 1.48, 3, 0.12), carMat);
    cTop.position.set(-0.15, 1.18, 0);
    const wMat = new THREE.MeshStandardMaterial({ color: '#09090b', roughness: 0.85 });
    [[-1.15, 0.82], [1.15, 0.82], [-1.15, -0.82], [1.15, -0.82]].forEach(([wx, wz]) => {
      const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 14), wMat);
      wh.rotation.x = Math.PI / 2;
      wh.position.set(wx, 0.32, wz);
      car.add(wh);
    });
    car.add(cBody, cTop);
    this._streetGroup.add(car);
  }

  _build3DBus() {
    const bus = new THREE.Group();
    bus.position.set(-46, 0, -0.35);

    const yellow = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.38, metalness: 0.15 });
    const dark = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.45 });
    const winMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.15, metalness: 0.4 });
    const headLight = new THREE.MeshStandardMaterial({ color: '#fffbeb', emissive: '#fef08a', emissiveIntensity: 1.8 });
    const tailLight = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 1.4 });

    const body = new THREE.Mesh(new RoundedBoxGeometry(9.6, 2.55, 2.35, 3, 0.16), yellow);
    body.position.y = 1.62;
    bus.add(body);

    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.05, 2.38), winMat);
    sideWin.position.set(-0.55, 2.02, 0);
    const windShield = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.35, 2.1), winMat);
    windShield.position.set(4.78, 1.95, 0);
    bus.add(sideWin, windShield);

    const ledTex = this._canvasTex(256, 48, (ctx, w, h) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 24px monospace';
      ctx.fillText(this.destination === 'work' ? '42 TECHNOVA IT' : '42 BERUFSSCHULE', 10, 32);
    });
    const led = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 0.34), new THREE.MeshBasicMaterial({ map: ledTex }));
    led.rotation.y = Math.PI / 2;
    led.position.set(4.82, 2.66, 0);
    bus.add(led);

    [-0.78, 0.78].forEach((lz) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.34), headLight);
      hl.position.set(4.8, 0.85, lz);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.28), tailLight);
      tl.position.set(-4.8, 1.0, lz);
      bus.add(hl, tl);
    });

    const doorL = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.95, 0.08), winMat);
    doorL.position.set(3.45, 1.45, 1.18);
    const doorR = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.95, 0.08), winMat);
    doorR.position.set(4.05, 1.45, 1.18);
    this._busDoors = [doorL, doorR];
    bus.add(doorL, doorR);

    [[-3.0, 1.12], [-3.0, -1.12], [2.8, 1.12], [2.8, -1.12]].forEach(([wx, wz]) => {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.28, 18), dark);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(wx, 0.46, wz);
      this._busWheels.push(wheel);
      bus.add(wheel);
    });

    this._bus = bus;
    this._streetGroup.add(bus);
  }

  _buildBusCabinScene(isDark) {
    this._cabinGroup = new THREE.Group();
    this._cabinGroup.visible = false;
    this._scene.add(this._cabinGroup);

    const floorMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.9 });
    const wallMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.65 });
    const poleMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.35, metalness: 0.3 });
    const seatMat = new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.85 });

    const floor = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.1, 7.5), floorMat);
    floor.position.set(0, 0, 0);
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.1, 7.5), wallMat);
    ceiling.position.set(0, 2.35, 0);
    const lowerR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, 7.5), wallMat);
    lowerR.position.set(1.22, 0.48, 0);
    const lowerL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, 7.5), wallMat);
    lowerL.position.set(-1.22, 0.48, 0);
    this._cabinGroup.add(floor, ceiling, lowerR, lowerL);

    [-2.4, -0.8, 0.8, 2.4].forEach((z) => {
      [-1.2, 1.2].forEach((x) => {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.4, 0.14), wallMat);
        pillar.position.set(x, 1.65, z);
        this._cabinGroup.add(pillar);
      });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 2.3, 10), poleMat);
      pole.position.set(-0.35, 1.15, z);
      this._cabinGroup.add(pole);
    });

    const stopBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.14, 0.07),
      new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#ef4444', emissiveIntensity: 0.6 })
    );
    stopBox.position.set(-0.35, 1.32, -0.8);
    this._cabinGroup.add(stopBox);

    [-1.4, -2.5].forEach((sz) => {
      const seat = new THREE.Mesh(new RoundedBoxGeometry(0.95, 0.72, 0.14, 2, 0.04), seatMat);
      seat.position.set(0.68, 0.88, sz);
      this._cabinGroup.add(seat);
    });

    const cabLight = new THREE.PointLight('#fff7ed', 1.2, 8);
    cabLight.position.set(0, 2.15, -0.6);
    this._cabinGroup.add(cabLight);

    this._scrollGroup = new THREE.Group();
    this._cabinGroup.add(this._scrollGroup);
    const cols = ['#e6ccb2', '#d6ccc2', '#cbd5e1', '#e9d8a6', '#d9c5b2'];
    for (let i = 0; i < 12; i++) {
      const b = new THREE.Mesh(
        new THREE.BoxGeometry(4.5, 9 + (i % 3) * 2, 6.2),
        new THREE.MeshStandardMaterial({ color: isDark ? '#1e293b' : cols[i % cols.length], roughness: 0.9 })
      );
      b.position.set(7.2, 3.8, -36 + i * 7.5);
      this._scrollGroup.add(b);

      const tree = new THREE.Mesh(
        new THREE.SphereGeometry(1.15, 10, 8),
        new THREE.MeshStandardMaterial({ color: isDark ? '#14532d' : '#3f7d3a', roughness: 0.9 })
      );
      tree.position.set(3.8, 2.1, -34 + i * 7.5);
      this._scrollGroup.add(tree);
    }
  }

  _bindControls() {
    const joyZone = this.root.querySelector('#gs-joy-zone');
    const joyKnob = this.root.querySelector('#gs-joy-knob');
    const canvasWrap = this.root.querySelector('#gs-canvas-wrap');

    const onJoyDown = (e) => {
      if (this.phase !== 'street' || this._homeDoorOpening) return;
      e.stopPropagation();
      this._joyPointerId = e.pointerId;
      const r = joyZone.getBoundingClientRect();
      this._joyOrigin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      this._updateJoy(e.clientX, e.clientY, joyKnob);
    };
    const onPointerMove = (e) => {
      if (this.phase !== 'street') return;
      if (e.pointerId === this._joyPointerId) {
        this._updateJoy(e.clientX, e.clientY, joyKnob);
      } else if (e.pointerId === this._lookPointerId) {
        const dx = e.clientX - this._lastLook.x;
        const dy = e.clientY - this._lastLook.y;
        this._lastLook = { x: e.clientX, y: e.clientY };
        this._yaw -= dx * 0.0045;
        this._pitch = Math.max(-0.55, Math.min(0.45, this._pitch - dy * 0.0038));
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
      if (this.phase !== 'street') return;
      if (e.target.closest('button') || e.target.closest('#gs-joy-zone')) return;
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
      if (e.code === 'KeyE' && this._currentInteract && this.phase === 'street') {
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
      this._camera.aspect = window.innerWidth / window.innerHeight;
      this._camera.updateProjectionMatrix();
      this._renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onResize);

    this.root.querySelector('#gs-interact-btn').addEventListener('click', () => {
      if (this._currentInteract) this._triggerInteract(this._currentInteract.id);
    });

    const scanBtn = this.root.querySelector('#gs-scan-btn');
    scanBtn.addEventListener('click', () => {
      if (scanBtn.classList.contains('scanned')) return;
      scanBtn.classList.add('scanned');
      this._sfx('scan');
      scanBtn.textContent = `✅ ${this._tr('تم المسح! رحلة موفقة', 'Gültig! Gute Fahrt!', 'Valid! Have a nice ride!')}`;
      setTimeout(() => {
        this._startBusRide();
      }, 650);
    });

    const stopBtn = this.root.querySelector('#gs-stop-btn');
    stopBtn.addEventListener('click', () => {
      if (this._stopPressed) return;
      this._stopPressed = true;
      stopBtn.classList.add('pressed');
      stopBtn.textContent = '✓ STOP';
      this._sfx('stop');
      this._toast(this._tr('🔔 تم طلب التوقف عند المحطة القادمة', '🔔 Wagen hält an der nächsten Haltestelle', '🔔 Stop requested!'));
      this._rideElapsed = Math.max(this._rideElapsed, this._rideDuration - 2.2);
    });

    this.root.querySelector('#gs-skip-ride').addEventListener('click', () => {
      this._finishBusRide();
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

  _checkInteractables() {
    if (this._homeDoorOpening) {
      this._currentInteract = null;
      this.root?.querySelector('#gs-interact-btn')?.classList.remove('visible');
      return;
    }

    const p = this._playerPos;
    const spots = [
      {
        id: 'homeDoor',
        x: -15.5,
        z: 5.5,
        r: 2.3,
        label: this._tr('🚪 افتح باب العمارة (رقم 14)', '🚪 Haustür Nr. 14 öffnen', '🚪 Open Building Door Nr. 14')
      },
      {
        id: 'mailbox',
        x: -16.8,
        z: 5.5,
        r: 1.9,
        label: this._tr('📬 تفقد صندوق البريد', '📬 Briefkasten prüfen', '📬 Check Mailbox')
      },
      {
        id: 'bakery',
        x: -5.2,
        z: 5.4,
        r: 2.6,
        label: this._tr('🥨 قهوة + بريتزل (-4 €)', '🥨 Kaffee + Brezel (-4 €)', '🥨 Coffee + Pretzel (-4 €)')
      },
      {
        id: 'spaeti',
        x: -25.5,
        z: 5.4,
        r: 2.6,
        label: this._tr('🥤 Späti: مشروب بارد (-2 € + قنينة Pfand)', '🥤 Späti: Getränk (-2 € + Pfandflasche)', '🥤 Späti: Cold Drink (-2 € + Pfand)')
      },
      {
        id: 'apotheke',
        x: 7.5,
        z: 5.4,
        r: 2.3,
        label: this._tr('💊 صيدلية Apotheke: فيتامينات (-5 €)', '💊 Apotheke: Vitamine (-5 €)', '💊 Pharmacy: Vitamins (-5 €)')
      },
      {
        id: 'doener',
        x: 19.2,
        z: 5.4,
        r: 2.6,
        label: this._tr('🥙 دونر كباب Döner (-6 €)', '🥙 Döner Kebab (-6 €)', '🥙 Döner Kebab (-6 €)')
      }
    ];

    if (this.mode === 'morning') {
      spots.push({
        id: 'bus',
        x: 11.2,
        z: 3.6,
        r: 3.4,
        label:
          this._busState === 'boarding'
            ? this._tr('🚌 الصعود للباص 42', '🚌 In Bus 42 einsteigen', '🚌 Board Bus 42')
            : this._tr('⏳ انتظار الباص 42...', '⏳ Auf Bus 42 warten...', '⏳ Waiting for Bus 42...')
      });
    }

    let found = null;
    for (const sp of spots) {
      if (Math.hypot(p.x - sp.x, p.z - sp.z) <= sp.r) {
        found = sp;
        break;
      }
    }

    this._currentInteract = found;
    const btn = this.root?.querySelector('#gs-interact-btn');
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
    if (this._homeDoorOpening) return;

    if (id === 'homeDoor') {
      this._homeDoorOpening = true;
      this._homeDoorTarget = 1.25;
      this._sfx('door');
      this._toast(this._tr('🚪 جاري فتح باب العمارة (Nr. 14)...', '🚪 Haustür Nr. 14 wird geöffnet...', '🚪 Opening Building Nr. 14 door...'));
      setTimeout(() => {
        if (!this._active) return;
        this.destroy();
        this.onReturnHome();
      }, 700);
      return;
    }

    const n = gameState.state.player.needs;

    if (id === 'mailbox') {
      if (this._checkedMail) {
        this._toast(this._tr('📬 صندوق البريد فارغ اليوم', '📬 Heute keine neue Post', '📬 No new mail today'));
      } else {
        this._checkedMail = true;
        this._sfx('buy');
        this._toast(this._tr('✉️ رسالة من الشركة: "لا تنسَ دفتر التقارير Berichtsheft!"', '✉️ Brief von der Firma: "Berichtsheft nicht vergessen!"', '✉️ Mail: "Don\'t forget your Berichtsheft!"'));
      }
    } else if (id === 'bakery') {
      if (this._boughtCoffee) {
        this._toast(this._tr('☕ اشتريت فطورك الصباحي بالفعل!', '☕ Du hast schon gefrühstückt!', '☕ Already grabbed breakfast!'));
        return;
      }
      if (gameState.state.player.money < 4) {
        this._sfx('warn');
        this._toast(this._tr('💸 رصيدك لا يكفي (تحتاج 4 €)', '💸 Nicht genug Geld (4 €)', '💸 Not enough money (4 €)'));
        return;
      }
      this._boughtCoffee = true;
      gameState.state.player.money -= 4;
      n.hunger = Math.min(100, (n.hunger || 50) + 22);
      n.energy = Math.min(100, (n.energy || 50) + 15);
      n.mood = Math.min(100, (n.mood || 60) + 10);
      this._sfx('buy');
      this._updateHudStats();
      this._toast(this._tr('🥨☕ صحة! (+طاقة +شبع · -4 €)', '🥨☕ Guten Appetit! (+Energie -4 €)', '🥨☕ Enjoy! (+Energy -4 €)'));
    } else if (id === 'spaeti') {
      if (gameState.state.player.money < 2) {
        this._sfx('warn');
        this._toast(this._tr('💸 رصيدك لا يكفي (تحتاج 2 €)', '💸 Nicht genug Geld (2 €)', '💸 Not enough money (2 €)'));
        return;
      }
      gameState.state.player.money -= 2;
      n.energy = Math.min(100, (n.energy || 50) + 12);
      n.mood = Math.min(100, (n.mood || 60) + 6);
      this._addEmptyPfandBottle(1);
      this._sfx('buy');
      this._updateHudStats();
      this._toast(this._tr('🥤 انتعاش! حصلت على قنينة فارغة للـ Pfand (+0,25€)', '🥤 Erfrischend! +1 Pfandflasche im Inventar', '🥤 Refreshing! +1 Pfand bottle added'));
    } else if (id === 'apotheke') {
      if (this._boughtMed) {
        this._toast(this._tr('💊 اشتريت فيتاميناتك اليوم بالفعل', '💊 Du hast heute schon Vitamine geholt', '💊 Already bought vitamins today'));
        return;
      }
      if (gameState.state.player.money < 5) {
        this._sfx('warn');
        this._toast(this._tr('💸 رصيدك لا يكفي (تحتاج 5 €)', '💸 Nicht genug Geld (5 €)', '💸 Not enough money (5 €)'));
        return;
      }
      this._boughtMed = true;
      gameState.state.player.money -= 5;
      n.stress = Math.max(0, (n.stress || 20) - 22);
      n.energy = Math.min(100, (n.energy || 50) + 18);
      n.focus = Math.min(100, (n.focus || 60) + 15);
      this._sfx('buy');
      this._updateHudStats();
      this._toast(this._tr('💊 صحة وعافية! (-توتر +تركيز · -5 €)', '💊 Gute Besserung! (-Stress +Fokus)', '💊 Feeling better! (-Stress +Focus)'));
    } else if (id === 'doener') {
      if (this._boughtDoener) {
        this._toast(this._tr('🥙 أكلت دونر اليوم — صحتين!', '🥙 Du hast heute schon Döner gegessen!', '🥙 Already had Döner today!'));
        return;
      }
      if (gameState.state.player.money < 6) {
        this._sfx('warn');
        this._toast(this._tr('💸 رصيدك لا يكفي (تحتاج 6 €)', '💸 Nicht genug Geld (6 €)', '💸 Not enough money (6 €)'));
        return;
      }
      this._boughtDoener = true;
      gameState.state.player.money -= 6;
      n.hunger = Math.min(100, (n.hunger || 40) + 38);
      n.mood = Math.min(100, (n.mood || 60) + 14);
      n.stress = Math.max(0, (n.stress || 20) - 8);
      this._sfx('buy');
      this._updateHudStats();
      this._toast(this._tr('🥙 أطيب دونر بألمانيا! (+شبع +مزاج · -6 €)', '🥙 Lecker Döner! (+Satt +Laune · -6 €)', '🥙 Best Döner in town! (+Hunger +Mood)'));
    } else if (id === 'bus') {
      if (this._busState !== 'boarding') {
        this._busX = Math.max(this._busX, 3);
        this._toast(this._tr('🚌 الباص 42 عم يقرب عالموقف!', '🚌 Bus 42 kommt gleich!', '🚌 Bus 42 is pulling in!'));
        return;
      }
      this.phase = 'ticket';
      this._joyVec = { x: 0, y: 0 };
      this.root.querySelector('#gs-ticket-modal')?.classList.add('open');
    }
  }

  _startBusRide() {
    this.phase = 'busRide';
    this._rideElapsed = 0;
    this._stopPressed = false;

    this.root.querySelector('#gs-ticket-modal')?.classList.remove('open');
    this.root.querySelector('#gs-joy-zone').style.display = 'none';
    this.root.querySelector('#gs-hud-top').style.display = 'none';
    this.root.querySelector('#gs-crosshair').style.display = 'none';
    this.root.querySelector('#gs-interact-btn').classList.remove('visible');
    this.root.querySelector('#gs-bus-ui')?.classList.add('active');

    this._sfx('door');
    this._streetGroup.visible = false;
    this._cabinGroup.visible = true;

    this._camera.position.set(0.62, 1.42, 0.35);
    this._camera.rotation.set(-0.04, -0.58, 0);
  }

  _finishBusRide() {
    if (this._rideDone) return;
    this._rideDone = true;
    this._sfx('door');
    timeSystem.advanceMinutes(22);
    const dest = this.destination;
    this.destroy();
    this.onArrive(dest);
  }

  _updateWetnessAndGlow() {
    const rain = this._scene?.userData?._weatherParams?.rain || 0;
    const hour = timeSystem.getNormalizedDayTime() * 24;
    const isNight = hour < 6.2 || hour > 18.8 ? 1 : 0;
    const duskFactor = hour >= 17.5 && hour <= 19.5 ? (hour - 17.5) / 2 : isNight;

    // Wet road & sidewalk sheen during rain
    if (this._asphaltMat) {
      this._asphaltMat.roughness = THREE.MathUtils.lerp(0.9, 0.22, rain);
      this._asphaltMat.metalness = THREE.MathUtils.lerp(0.02, 0.28, rain);
      this._asphaltMat.color.copy(this._wetColorDry).lerp(this._wetColorRoad, rain * 0.85);
    }
    if (this._sidewalkMat) {
      this._sidewalkMat.roughness = THREE.MathUtils.lerp(0.86, 0.36, rain);
      this._sidewalkMat.color.copy(this._wetColorDry).lerp(this._wetColorWalk, rain * 0.65);
    }
    if (this._radMat) {
      this._radMat.roughness = THREE.MathUtils.lerp(0.84, 0.32, rain);
    }

    // Streetlamp pavement glow intensifies at night + on wet asphalt
    const poolOpacity = duskFactor * (0.24 + rain * 0.22);
    for (const m of this._lampGlowMats) {
      m.opacity = poolOpacity;
    }
  }

  _loop() {
    if (!this._active) return;
    this._rafId = requestAnimationFrame(() => this._loop());
    const dt = Math.min(this._clock.getDelta(), 0.05);

    if (this.phase === 'street') {
      this._updateStreet(dt);
      this._updateWetnessAndGlow();
    } else if (this.phase === 'busRide') {
      this._updateBusRide(dt);
    }

    this._renderer.render(this._scene, this._camera);
  }

  _updateStreet(dt) {
    if (this._homeDoorPivot) {
      const k = Math.min(1, dt * 6.5);
      this._homeDoorAngle += (this._homeDoorTarget - this._homeDoorAngle) * k;
      this._homeDoorPivot.rotation.y = this._homeDoorAngle;
    }

    let moveZ = this._homeDoorOpening ? 0 : this._joyVec.y;
    let moveX = this._homeDoorOpening ? 0 : this._joyVec.x;
    if (!this._homeDoorOpening) {
      if (this._keys.KeyW || this._keys.ArrowUp) moveZ -= 1;
      if (this._keys.KeyS || this._keys.ArrowDown) moveZ += 1;
      if (this._keys.KeyA || this._keys.ArrowLeft) moveX -= 1;
      if (this._keys.KeyD || this._keys.ArrowRight) moveX += 1;
    }

    const len = Math.hypot(moveX, moveZ);
    if (len > 0.08 && !this._homeDoorOpening) {
      const normX = moveX / Math.max(1, len);
      const normZ = moveZ / Math.max(1, len);
      const speed = 4.4 * dt;

      const sin = Math.sin(this._yaw);
      const cos = Math.cos(this._yaw);
      const dx = (-sin * -normZ + cos * normX) * speed;
      const dz = (-cos * -normZ - sin * normX) * speed;

      // Extended walk bounds so player can reach Späti (-25.5) and Döner (19.2)
      const nextX = Math.max(-27.5, Math.min(21.5, this._playerPos.x + dx));
      const nextZ = Math.max(-5.8, Math.min(5.6, this._playerPos.z + dz));
      this._playerPos.x = nextX;
      this._playerPos.z = nextZ;

      this._walkBob += dt * 9.5;
    } else {
      this._walkBob = 0;
    }

    this._ampelTimer += dt;
    if (this._ampelTimer > 7) {
      this._ampelTimer = 0;
      this._ampelGreen = !this._ampelGreen;
      this._ampelRedMat.emissiveIntensity = this._ampelGreen ? 0.1 : 1.8;
      this._ampelGreenMat.emissiveIntensity = this._ampelGreen ? 1.8 : 0.1;
    }

    if (!this._ampelGreen && this._playerPos.z < 1.5 && !this._jaywalkWarned) {
      this._jaywalkWarned = true;
      this._sfx('warn');
      this._toast(this._tr('🚦 بألمانيا ما منقطع الإشارة عالأحمر! (Bei Rot stehen!)', '🚦 Bei Rot stehen, bei Grün gehen!', '🚦 Red light! Don\'t jaywalk in Germany!'));
      setTimeout(() => { this._jaywalkWarned = false; }, 5000);
    }

    if (this._busState === 'approaching') {
      const targetX = 11.2;
      const dist = targetX - this._busX;
      const speed = Math.max(1.8, Math.min(10.5, dist * 0.7));
      this._busX += speed * dt;
      this._bus.position.x = this._busX;
      this._busWheels.forEach((w) => { w.rotation.z -= speed * dt * 1.4; });

      if (this._busX >= targetX - 0.1) {
        this._busX = targetX;
        this._bus.position.x = targetX;
        this._busState = 'boarding';
        this._drawDepartureBoard(0);
        this._sfx('door');
        this._busDoors[0].position.x = 2.95;
        this._busDoors[1].position.x = 4.55;
        this._toast(this._tr('🚌 وصل الباص 42! اطلع امسح البطاقة', '🚌 Bus 42 ist da! Einsteigen!', '🚌 Bus 42 has arrived!'));
      }
    } else if (this._busState === 'departing') {
      this._busX += 7.5 * dt;
      this._bus.position.x = this._busX;
      this._busWheels.forEach((w) => { w.rotation.z -= 7.5 * dt * 1.4; });
      if (this._busX > 48) {
        this._busState = 'hidden';
        this._bus.visible = false;
      }
    }

    const bobY = len > 0.08 && !this._homeDoorOpening ? Math.sin(this._walkBob) * 0.045 : 0;
    this._camera.position.set(this._playerPos.x, this._playerPos.y + bobY, this._playerPos.z);
    this._camera.rotation.y = this._yaw;
    this._camera.rotation.x = this._pitch;

    this._checkInteractables();

    this._hands?.update(dt, {
      moving: len > 0.08 && !this._homeDoorOpening,
      speed: len * 4.4,
      bobTime: this._walkBob
    });
  }

  _updateBusRide(dt) {
    this._rideElapsed += dt;

    this._camera.position.y = 1.42 + Math.sin(this._rideElapsed * 14) * 0.008;
    this._camera.position.x = 0.62 + Math.sin(this._rideElapsed * 2.2) * 0.015;

    const speed = this._rideElapsed > this._rideDuration - 2.5 ? 6.5 : 18.0;
    this._scrollGroup.children.forEach((obj) => {
      obj.position.z += speed * dt;
      if (obj.position.z > 28) obj.position.z -= 90;
    });

    if (this._rideElapsed >= this._rideDuration - 3 && !this._stopPressed) {
      const banner = this.root?.querySelector('#gs-bus-banner');
      if (banner) {
        banner.textContent =
          this.destination === 'work'
            ? 'NÄCHSTE HALTESTELLE: TECHNOVA IT ▸ STOP!'
            : 'NÄCHSTE HALTESTELLE: BERUFSSCHULE ▸ STOP!';
      }
    }

    if (this._rideElapsed >= this._rideDuration) {
      this._finishBusRide();
    }
  }

  destroy() {
    this._active = false;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this._unsubHud) {
      this._unsubHud();
      this._unsubHud = null;
    }
    if (this._unbind) {
      this._unbind();
      this._unbind = null;
    }
    if (this._audioCtx) {
      this._audioCtx.close().catch(() => {});
      this._audioCtx = null;
    }
    // Cleanly dispose Atmosphere & Weather immediately before destroying scene
    if (this._scene?.userData?._weather) {
      try { this._scene.userData._weather.dispose(); } catch {}
    }
    if (this._scene?.userData?._atmosphere) {
      try { this._scene.userData._atmosphere.dispose(); } catch {}
    }
    this._hands?.dispose();
    if (this._scene) {
      this._scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (m.map) m.map.dispose();
            m.dispose();
          });
        }
      });
      this._scene = null;
    }
    this._textures.forEach((t) => t?.dispose());
    this._textures = [];
    this._lampGlowMats = [];
    if (this._renderer) {
      this._renderer.dispose();
      this._renderer.forceContextLoss();
      this._renderer = null;
    }
    this.root?.remove();
    document.getElementById('gs-commute-styles')?.remove();
  }
}
