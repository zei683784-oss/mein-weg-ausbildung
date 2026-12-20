import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { i18n } from '../systems/I18nSystem.js';
import { eventBus } from '../core/EventBus.js';
import { FPSHandsModule } from '../player/FPSHandsModule.js';
import { buildGermanStreetBuildingsV2 } from '../world/GermanBuildingsV2.js';
import { AtmosphereModule } from '../world/AtmosphereModule.js';
import { StreetLivingTraffic, createUpgradedBus42 } from '../world/StreetLivingTraffic.js';
import { StreetPedestrians } from '../world/StreetPedestrians.js';
import {
  createAsphaltTexture,
  createSidewalkTexture,
  createBikeLaneTexture,
  createCurbTexture,
  createPutzTexture,
  createRoofTileTexture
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
    this._colliders = [];
    this._scrollGroup = null;
    this._busStraps = [];
    this._busRig = null;
    this._bus = null;
    this._busState = 'hidden';
    this._busX = -46;

    // Living street managers
    this._traffic = null;
    this._pedestrians = null;

    // Ground materials for dynamic rain wetness
    this._asphaltMat = null;
    this._sidewalkMat = null;
    this._radMat = null;
    this._wetColorDry = new THREE.Color('#ffffff');
    this._wetColorRoad = new THREE.Color('#9aa6b8');
    this._wetColorWalk = new THREE.Color('#b4bcc8');

    // Authentic German 4-phase Ampel (pedGreen -> redYellow -> carGreen -> carYellow)
    this._ampelPhase = 'pedGreen';
    this._ampelTimer = 0;
    this._ampelRequested = false;
    this._ampelGreen = true; // true = pedestrians GREEN
    this._jaywalkWarned = false;

    this._boughtCoffee = false;
    this._boughtDoener = false;
    this._boughtMed = false;
    this._boughtCafe = false;
    this._boughtEdeka = false;
    this._checkedBank = false;
    this._checkedMail = false;

    // Bus ride & Ticket Inspector (Fahrkartenkontrolle)
    this._rideElapsed = 0;
    this._rideDuration = 14;
    this._stopPressed = false;
    this._rideDone = false;
    this._inspectorTriggered = false;
    this._inspectorChecked = false;
    this._busYaw = -0.62;
    this._busPitch = -0.04;

    this._playerPos =
      this.mode === 'return'
        ? (nearHome
            ? new THREE.Vector3(-12.6, 1.79, 4.1)
            : new THREE.Vector3(11.5, 1.79, 3.85))
        : new THREE.Vector3(-15.5, 1.79, 3.85);
    this._groundY = 0.14;
    this._yaw = this.mode === 'return'
      ? (nearHome ? Math.PI * 0.64 : Math.PI * 0.5)
      : -Math.PI * 0.5;
    this._pitch = -0.04;
    this._walkBob = 0;

    this._hands = null;
    this._handsPivot = null;
    this._handsRoot = null;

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
      } else if (type === 'greet') {
        tone(587, 0.08, 0.07, 'sine', 0);
        tone(784, 0.12, 0.07, 'sine', 0.07);
      } else if (type === 'horn') {
        // Dual-tone German car horn (400Hz + 500Hz)
        tone(400, 0.34, 0.11, 'sawtooth', 0);
        tone(505, 0.34, 0.1, 'sawtooth', 0);
      } else if (type === 'bell') {
        // Classic metallic German bicycle bell (Kling-Kling!)
        tone(2280, 0.14, 0.09, 'sine', 0);
        tone(3420, 0.12, 0.05, 'sine', 0);
        tone(2280, 0.16, 0.09, 'sine', 0.13);
        tone(3420, 0.14, 0.05, 'sine', 0.13);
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
        z-index: 15;
        background: rgba(15, 23, 42, 0.94);
        border: 1px solid rgba(56, 189, 248, 0.55);
        color: #f8fafc;
        padding: 8px 16px;
        border-radius: 999px;
        font-size: 0.82rem;
        font-weight: 700;
        opacity: 0;
        transition: opacity 0.25s ease;
        pointer-events: none;
        white-space: nowrap;
        max-width: 92vw;
        overflow: hidden;
        text-overflow: ellipsis;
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

      .gs-atm-card {
        width: min(390px, 94vw);
        background: linear-gradient(155deg, #18080c, #0f172a);
        border: 1px solid rgba(239, 68, 68, 0.55);
        border-radius: 20px;
        padding: 18px;
        box-shadow: 0 22px 52px rgba(0, 0, 0, 0.7);
      }
      .gs-atm-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding-bottom: 10px;
        margin-bottom: 12px;
        border-bottom: 1px solid rgba(255,255,255,0.12);
      }
      .gs-atm-row {
        display: flex;
        justify-content: space-between;
        padding: 7px 10px;
        background: rgba(15, 23, 42, 0.7);
        border-radius: 10px;
        margin-bottom: 8px;
        font-size: 0.84rem;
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
      .gs-inspect-bar {
        position: absolute;
        top: calc(64px + env(safe-area-inset-top, 0px));
        left: 50%;
        transform: translateX(-50%);
        display: none;
        align-items: center;
        gap: 10px;
        background: rgba(15, 23, 42, 0.94);
        border: 2px solid #38bdf8;
        padding: 9px 14px;
        border-radius: 14px;
        box-shadow: 0 10px 30px rgba(0,0,0,0.55);
        pointer-events: auto !important;
        white-space: nowrap;
      }
      .gs-inspect-bar.show { display: flex; }
      .gs-inspect-btn {
        background: linear-gradient(135deg, #22c55e, #16a34a);
        color: #022c22;
        border: none;
        border-radius: 9px;
        padding: 7px 12px;
        font-size: 0.8rem;
        font-weight: 900;
        cursor: pointer;
        pointer-events: auto !important;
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

      <div class="gs-modal" id="gs-atm-modal" dir="${isRtl ? 'rtl' : 'ltr'}">
        <div class="gs-atm-card">
          <div class="gs-atm-head">
            <strong style="color:#f87171; font-size:1.05rem;">🏦 Sparkasse · Geldautomat</strong>
            <span style="font-size:0.72rem; color:#94a3b8;">24h Girokonto</span>
          </div>
          <div id="gs-atm-body"></div>
          <button type="button" class="gs-scan-btn" id="gs-atm-close" style="margin-top:8px; background:#dc2626; color:#fff; box-shadow:none;">
            ${this._tr('إخراج البطاقة وإغلاق', 'Karte entnehmen', 'Take Card & Close')}
          </button>
        </div>
      </div>

      <div class="gs-bus-ui" id="gs-bus-ui">
        <div class="gs-bus-banner" id="gs-bus-banner">
          LINIE 42 ▸ ${this.destination === 'work' ? 'TECHNOVA IT-PARK' : 'BERUFSSCHULE IT'}
        </div>
        <div class="gs-inspect-bar" id="gs-inspect-bar" dir="${isRtl ? 'rtl' : 'ltr'}">
          <span style="font-size:0.8rem; font-weight:700;">👮 ${this._tr('Fahrkartenkontrolle! أظهر التذكرة:', 'Fahrkartenkontrolle! Ticket bitte:', 'Ticket Inspection!')}</span>
          <button type="button" class="gs-inspect-btn" id="gs-inspect-btn">🎫 ${this._tr('عرض Deutschlandticket', 'Ticket zeigen', 'Show Ticket')}</button>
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
    this._toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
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

  _setHandsVisible(v) {
    if (this._handsPivot) this._handsPivot.visible = v;
    else if (this._handsRoot) this._handsRoot.visible = v;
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

  _addBoxCollider(minX, maxX, minZ, maxZ) {
    this._colliders.push({ type: 'box', minX, maxX, minZ, maxZ });
  }

  _addCircleCollider(x, z, r) {
    this._colliders.push({ type: 'circle', x, z, r });
  }

  _canMoveTo(x, z, r = 0.34) {
    if (x < -28.5 || x > 23.5 || z < -9.85 || z > 5.55) return false;

    for (const c of this._colliders) {
      if (c.type === 'box') {
        if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
          return false;
        }
      } else {
        if (Math.hypot(x - c.x, z - c.z) < c.r + r) return false;
      }
    }

    if (this._bus && this._bus.visible) {
      const bx = this._bus.position.x;
      const bz = this._bus.position.z;
      if (x + r > bx - 5.05 && x - r < bx + 5.05 && z + r > bz - 1.32 && z - r < bz + 1.32) {
        return false;
      }
    }

    if (this._traffic?.isBlocked(x, z, r)) return false;

    return true;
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

  _makeBakeryWindowTex() {
    return this._canvasTex(512, 256, (ctx, w, h) => {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#3a2210');
      bg.addColorStop(1, '#1d1007');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Warm bakery interior shelf display
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(16, 18, w * 0.65, h - 36);
      ctx.fillStyle = '#78350f';
      for (let r = 0; r < 3; r++) {
        const y = 70 + r * 54;
        ctx.fillRect(24, y, w * 0.62, 7);
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = i % 2 === 0 ? '#b45309' : '#d97706';
          ctx.beginPath();
          ctx.ellipse(54 + i * 48, y - 10, 17, 10, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#78350f';
      }

      // Entrance glass door on right side
      const dx = w * 0.72;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(dx, 14, w - dx - 16, h - 18);
      ctx.fillStyle = '#475569';
      ctx.fillRect(dx + 10, 26, w - dx - 36, h * 0.56);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(dx + 24, 58, 56, 20);
      ctx.fillStyle = '#052e16';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('OFFEN', dx + 52, 73);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(dx + 14, h * 0.54, 6, 36);

      // Diagonal glass reflection
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.moveTo(40, 0);
      ctx.lineTo(130, 0);
      ctx.lineTo(60, h);
      ctx.lineTo(-10, h);
      ctx.closePath();
      ctx.fill();
    });
  }

  _makeBusSeatTex() {
    return this._canvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#1e3a8a';
      ctx.fillRect(0, 0, w, h);
      const cols = ['#38bdf8', '#facc15', '#ef4444', '#60a5fa'];
      for (let i = 0; i < 48; i++) {
        ctx.fillStyle = cols[i % cols.length];
        ctx.globalAlpha = 0.55;
        const x = ((i * 29) % w);
        const y = ((i * 47) % h);
        ctx.fillRect(x, y, 9, 4);
        ctx.fillRect((x + 14) % w, (y + 8) % h, 4, 9);
      }
      ctx.globalAlpha = 1;
    }, 2, 2);
  }

  _makeBusFloorTex() {
    return this._canvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 240; i++) {
        ctx.fillStyle = i % 3 === 0 ? '#64748b' : '#1e293b';
        ctx.fillRect((i * 37) % w, (i * 53) % h, 3, 3);
      }
    }, 4, 12);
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
    this._scene.fog = new THREE.Fog(skyCol, 28, 86);

    this._camera = new THREE.PerspectiveCamera(62, w / h, 0.1, 115);
    this._camera.rotation.order = 'YXZ';
    this._scene.add(this._camera);

    this._renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this._renderer.setSize(w, h);
    this._renderer.outputColorSpace = THREE.SRGBColorSpace;
    this._renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this._renderer.toneMappingExposure = dp === 'night' ? 0.95 : 1.1;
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

    const isNight = dp === 'night';
    const isSunset = dp === 'sunset';
    const hemi = new THREE.HemisphereLight(
      isNight ? '#334155' : isSunset ? '#fed7aa' : '#e0f2fe',
      '#475569',
      isNight ? 0.6 : 1.0
    );
    this._scene.add(hemi);

    const sun = new THREE.DirectionalLight(
      isNight ? '#93c5fd' : isSunset ? '#fb923c' : '#fffbeb',
      isNight ? 0.48 : 1.35
    );
    sun.position.set(16, 22, 12);
    this._scene.add(sun);

    this._streetGroup = new THREE.Group();
    this._scene.add(this._streetGroup);

    this._buildRoadAndSidewalks();
    this._buildGermanBuildings(true);
    this._buildBriefkastenAndHomeDoor();
    this._buildBaeckerei();
    this._buildTrafficLight();
    this._buildBusStop();
    this._buildStreetFurniture(isNight || isSunset);
    this._build3DBus();
    this._buildBusCabinScene(isNight || isSunset);

    // Phase 2: Living German Traffic (Cars, DHL, Polizei, Cyclists) & Pedestrians (with Rain Umbrellas!)
    this._traffic = new StreetLivingTraffic(this._streetGroup, this._textures);
    this._pedestrians = new StreetPedestrians(this._streetGroup);

    // Static collider for Pfandautomat (x = -1, z = 5.5)
    this._addBoxCollider(-1.62, -0.38, 5.02, 6.0);

    AtmosphereModule.tryAttach(this._scene);
  }

  _buildRoadAndSidewalks() {
    const roadLen = 136;
    const asphaltTex = createAsphaltTexture(24, 2);
    const paveTex = createSidewalkTexture(34, 2);
    const bikeTex = createBikeLaneTexture(1, 34);
    const curbTex = createCurbTexture(42, 1);
    this._textures.push(asphaltTex, paveTex, bikeTex, curbTex);

    this._asphaltMat = new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 0.88,
      metalness: 0.03
    });
    const road = new THREE.Mesh(new THREE.PlaneGeometry(roadLen, 8.2), this._asphaltMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0, -2.1);
    this._streetGroup.add(road);

    const dashMat = new THREE.MeshStandardMaterial({ color: '#e5e7eb', roughness: 0.72 });
    const dashGeo = new THREE.PlaneGeometry(2.4, 0.14);
    const dashCount = 21;
    const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < dashCount; i++) {
      dummy.position.set(-60 + i * 6.0, 0.008, -2.1);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      dashes.setMatrixAt(i, dummy.matrix);
    }
    dashes.instanceMatrix.needsUpdate = true;
    this._streetGroup.add(dashes);

    // White German vehicle stop lines (Haltelinien) on both sides of crosswalk
    const stopEast = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 3.8), dashMat);
    stopEast.rotation.x = -Math.PI / 2;
    stopEast.position.set(-0.45, 0.014, -0.1);
    const stopWest = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 3.8), dashMat);
    stopWest.rotation.x = -Math.PI / 2;
    stopWest.position.set(4.45, 0.014, -4.1);
    this._streetGroup.add(stopEast, stopWest);

    this._sidewalkMat = new THREE.MeshStandardMaterial({
      map: paveTex,
      roughness: 0.86,
      metalness: 0.02
    });
    const curbMat = new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.8 });

    const nearWalk = new THREE.Mesh(new THREE.BoxGeometry(roadLen, 0.14, 4.4), this._sidewalkMat);
    nearWalk.position.set(0, 0.07, 4.2);
    const nearCurb = new THREE.Mesh(new THREE.BoxGeometry(roadLen, 0.16, 0.18), curbMat);
    nearCurb.position.set(0, 0.08, 2.02);

    const farWalk = new THREE.Mesh(new THREE.BoxGeometry(roadLen, 0.14, 4.4), this._sidewalkMat);
    farWalk.position.set(0, 0.07, -8.4);
    const farCurb = new THREE.Mesh(new THREE.BoxGeometry(roadLen, 0.16, 0.18), curbMat);
    farCurb.position.set(0, 0.08, -6.22);

    this._streetGroup.add(nearWalk, nearCurb, farWalk, farCurb);

    this._radMat = new THREE.MeshStandardMaterial({
      map: bikeTex,
      roughness: 0.84,
      metalness: 0.02
    });
    const radweg = new THREE.Mesh(new THREE.PlaneGeometry(0.95, roadLen), this._radMat);
    radweg.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    radweg.position.set(0, 0.146, 2.58);
    this._streetGroup.add(radweg);

    const stripeMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.7 });
    for (let i = -3; i <= 3; i++) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.52), stripeMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(2.0, 0.015, -2.1 + i * 1.02);
      this._streetGroup.add(stripe);
    }
  }

  _buildGermanBuildings(litWindows) {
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
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.4, roughness: 0.25 })
    );
    homeHandle.position.set(1.02, -0.05, -0.09);
    const homeBar = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.06, 0.08),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.35, roughness: 0.3 })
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
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.35, roughness: 0.4 })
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

    const surround = new THREE.Mesh(
      new THREE.BoxGeometry(4.5, 2.38, 0.24),
      new THREE.MeshStandardMaterial({ color: '#291709', roughness: 0.6 })
    );
    surround.position.set(0, 1.25, 0);

    const bakeryTex = this._makeBakeryWindowTex();
    const shopWin = new THREE.Mesh(
      new THREE.PlaneGeometry(4.24, 2.12),
      new THREE.MeshStandardMaterial({
        map: bakeryTex,
        emissive: '#ffedd5',
        emissiveMap: bakeryTex,
        emissiveIntensity: 0.35,
        roughness: 0.2
      })
    );
    shopWin.rotation.y = Math.PI;
    shopWin.position.set(0, 1.25, -0.13);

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

    g.add(surround, shopWin, awning, sign);
    this._streetGroup.add(g);
  }

  _makeAmpelmaennchenTex(color, walking) {
    return this._canvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#090d14';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = color;
      // Head + iconic German Ampelmännchen hat
      ctx.fillRect(46, 20, 36, 7);
      ctx.beginPath();
      ctx.arc(64, 35, 11, 0, Math.PI * 2);
      ctx.fill();
      // Torso
      ctx.fillRect(54, 48, 20, 32);
      ctx.lineWidth = 9;
      ctx.strokeStyle = color;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (walking) {
        // Walking stride
        ctx.moveTo(54, 54); ctx.lineTo(34, 68);
        ctx.moveTo(74, 54); ctx.lineTo(94, 66);
        ctx.moveTo(58, 78); ctx.lineTo(42, 108);
        ctx.moveTo(70, 78); ctx.lineTo(88, 108);
      } else {
        // Standing halt
        ctx.moveTo(54, 56); ctx.lineTo(30, 56);
        ctx.moveTo(74, 56); ctx.lineTo(98, 56);
        ctx.moveTo(58, 78); ctx.lineTo(54, 108);
        ctx.moveTo(70, 78); ctx.lineTo(74, 108);
      }
      ctx.stroke();
    });
  }

  _buildTrafficLight() {
    const g = new THREE.Group();
    g.position.set(3.6, 0.14, 2.05);
    this._addCircleCollider(3.6, 2.05, 0.24);

    const poleMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.4, roughness: 0.45 });
    const housingMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.5 });

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 3.65, 12), poleMat);
    pole.position.y = 1.825;

    // 1. Pedestrian Ampelmännchen housing (faces sidewalk +Z and road -Z)
    const pedBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.64, 0.24), housingMat);
    pedBox.position.set(0, 2.65, 0.12);

    const redManTex = this._makeAmpelmaennchenTex('#ef4444', false);
    const grnManTex = this._makeAmpelmaennchenTex('#22c55e', true);
    this._ampelRedMat = new THREE.MeshStandardMaterial({
      map: redManTex,
      emissive: '#ef4444',
      emissiveMap: redManTex,
      emissiveIntensity: 0.08
    });
    this._ampelGreenMat = new THREE.MeshStandardMaterial({
      map: grnManTex,
      emissive: '#22c55e',
      emissiveMap: grnManTex,
      emissiveIntensity: 1.8
    });

    const pedRedFace = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), this._ampelRedMat);
    pedRedFace.position.set(0, 2.8, 0.245);
    const pedGrnFace = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), this._ampelGreenMat);
    pedGrnFace.position.set(0, 2.5, 0.245);

    // 2. Vehicle 3-light signal (Rot / Gelb / Grün) facing approaching cars (-X)
    const carBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.92, 0.28), housingMat);
    carBox.position.set(-0.18, 3.25, -0.05);

    this._carRedMat = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 1.8 });
    this._carYelMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#fb923c', emissiveIntensity: 0.05 });
    this._carGrnMat = new THREE.MeshStandardMaterial({ color: '#22c55e', emissive: '#22c55e', emissiveIntensity: 0.05 });

    const carRed = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), this._carRedMat);
    carRed.position.set(-0.3, 3.52, -0.05);
    const carYel = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), this._carYelMat);
    carYel.position.set(-0.3, 3.25, -0.05);
    const carGrn = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), this._carGrnMat);
    carGrn.position.set(-0.3, 2.98, -0.05);

    // Interactive German Yellow Push-Button Box (Bitte warten!)
    const pushBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.24, 0.13),
      new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.42 })
    );
    pushBox.position.set(0, 1.15, 0.1);
    this._waitLightMat = new THREE.MeshStandardMaterial({
      color: '#fef08a',
      emissive: '#fb923c',
      emissiveIntensity: 0.05
    });
    const waitStrip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.02), this._waitLightMat);
    waitStrip.position.set(0, 1.2, 0.17);

    g.add(pole, pedBox, pedRedFace, pedGrnFace, carBox, carRed, carYel, carGrn, pushBox, waitStrip);
    this._streetGroup.add(g);
  }

  _updateAmpel(dt) {
    this._ampelTimer += dt;
    const durations = {
      pedGreen: 7.5,
      redYellow: 1.4,
      carGreen: this._ampelRequested ? 1.8 : 8.0,
      carYellow: 1.5
    };

    if (this._ampelTimer >= durations[this._ampelPhase]) {
      this._ampelTimer = 0;
      if (this._ampelPhase === 'pedGreen') {
        this._ampelPhase = 'redYellow';
      } else if (this._ampelPhase === 'redYellow') {
        this._ampelPhase = 'carGreen';
      } else if (this._ampelPhase === 'carGreen') {
        this._ampelPhase = 'carYellow';
      } else {
        this._ampelPhase = 'pedGreen';
        this._ampelRequested = false;
      }
    }

    const p = this._ampelPhase;
    this._ampelGreen = p === 'pedGreen';

    if (this._ampelRedMat && this._ampelGreenMat) {
      this._ampelRedMat.emissiveIntensity = this._ampelGreen ? 0.08 : 1.9;
      this._ampelGreenMat.emissiveIntensity = this._ampelGreen ? 1.9 : 0.08;
    }
    if (this._carRedMat && this._carYelMat && this._carGrnMat) {
      this._carRedMat.emissiveIntensity = (p === 'pedGreen' || p === 'redYellow') ? 1.9 : 0.05;
      this._carYelMat.emissiveIntensity = (p === 'redYellow' || p === 'carYellow') ? 1.9 : 0.05;
      this._carGrnMat.emissiveIntensity = p === 'carGreen' ? 1.9 : 0.05;
    }
    if (this._waitLightMat) {
      this._waitLightMat.emissiveIntensity = this._ampelRequested ? 2.2 : 0.05;
    }
  }

  _buildBusStop() {
    const g = new THREE.Group();
    g.position.set(11.2, 0.14, 4.95);
    this._addBoxCollider(9.45, 12.95, 5.15, 5.65);
    this._addCircleCollider(8.9, 3.35, 0.25);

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
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#fef9c3',
      emissive: '#fde047',
      emissiveIntensity: lampsOn ? 1.8 : 0.1
    });
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#2f6f3e', roughness: 0.85 });

    const glowTex = this._canvasTex(128, 128, (ctx, w, h) => {
      const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      g.addColorStop(0, 'rgba(255, 224, 150, 0.85)');
      g.addColorStop(0.45, 'rgba(255, 200, 110, 0.32)');
      g.addColorStop(1, 'rgba(255, 190, 90, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });

    [-32, -20, -9, 1, 14, 24, 36].forEach((x) => {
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
      this._addCircleCollider(x, 2.15, 0.22);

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

      // Far-side Linden tree placeholder (auto-upgraded by StreetClutterModule)
      const tree = new THREE.Group();
      tree.position.set(x + 3.5, 0.14, -6.8);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 2.2, 10), trunkMat);
      trunk.position.y = 1.1;
      const crown = new THREE.Mesh(new THREE.SphereGeometry(1.35, 12, 10), leafMat);
      crown.position.y = 2.8;
      tree.add(trunk, crown);
      this._streetGroup.add(tree);
      this._addCircleCollider(x + 3.5, -6.8, 0.38);
    });

    // Parked German hatchback tucked neatly against far curb (z = -5.25) so westbound traffic flows freely at z = -3.15
    const car = new THREE.Group();
    car.userData._newTree = true;
    car.position.set(-12, 0, -5.25);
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
    this._addBoxCollider(-14.0, -10.0, -6.12, -4.38);
  }

  _build3DBus() {
    this._busRig = createUpgradedBus42({
      destination: this.destination,
      texturesSink: this._textures
    });
    this._bus = this._busRig.group;
    this._bus.position.set(-46, 0, -0.35);
    this._streetGroup.add(this._bus);
  }

  _buildBusCabinScene(isDark) {
    this._cabinGroup = new THREE.Group();
    this._cabinGroup.visible = false;
    this._scene.add(this._cabinGroup);

    const floorTex = this._makeBusFloorTex();
    const seatTex = this._makeBusSeatTex();

    const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.85 });
    const wallMat = new THREE.MeshStandardMaterial({ color: '#dce2ea', roughness: 0.6 });
    const darkTrimMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5 });
    const poleMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.32, metalness: 0.25 });
    const seatMat = new THREE.MeshStandardMaterial({ map: seatTex, roughness: 0.82 });
    const windowGlassMat = new THREE.MeshStandardMaterial({
      color: '#cfe8ff',
      transparent: true,
      opacity: 0.14,
      roughness: 0.08,
      metalness: 0.25
    });
    const ledStripMat = new THREE.MeshStandardMaterial({
      color: '#fffbeb',
      emissive: '#fef3c7',
      emissiveIntensity: 1.4
    });

    const floor = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.1, 8.6), floorMat);
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.12, 8.6), wallMat);
    ceiling.position.set(0, 2.38, 0);
    const lowerR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.96, 8.6), wallMat);
    lowerR.position.set(1.22, 0.48, 0);
    const lowerL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.96, 8.6), wallMat);
    lowerL.position.set(-1.22, 0.48, 0);
    const winR = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 1.32), windowGlassMat);
    winR.rotation.y = -Math.PI / 2;
    winR.position.set(1.16, 1.62, 0);
    const sillR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 8.4), darkTrimMat);
    sillR.position.set(1.18, 0.97, 0);
    const frontWall = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.15, 0.14), darkTrimMat);
    frontWall.position.set(0, 0.58, -4.25);

    [-0.65, 0.65].forEach((lx) => {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 7.2), ledStripMat);
      strip.position.set(lx, 2.31, 0);
      this._cabinGroup.add(strip);
    });
    this._cabinGroup.add(floor, ceiling, lowerR, lowerL, winR, sillR, frontWall);

    [-0.45, 0.45].forEach((rx) => {
      const topRail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 7.6, 8), poleMat);
      topRail.rotation.x = Math.PI / 2;
      topRail.position.set(rx, 2.08, 0);
      this._cabinGroup.add(topRail);
    });
    [-2.0, -0.6, 0.8].forEach((sz) => {
      const strapPivot = new THREE.Group();
      strapPivot.position.set(-0.45, 2.08, sz);
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.24, 0.015), darkTrimMat);
      strap.position.y = -0.12;
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 8, 14), poleMat);
      handle.position.y = -0.27;
      strapPivot.add(strap, handle);
      this._busStraps.push(strapPivot);
      this._cabinGroup.add(strapPivot);
    });

    [-3.2, -1.6, 0.0, 1.6, 3.2].forEach((z) => {
      [-1.2, 1.2].forEach((x) => {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.4, 0.15), darkTrimMat);
        pillar.position.set(x, 1.65, z);
        this._cabinGroup.add(pillar);
      });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 2.32, 10), poleMat);
      pole.position.set(-0.28, 1.16, z);
      this._cabinGroup.add(pole);
    });

    const stopBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.15, 0.08),
      new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#ef4444', emissiveIntensity: 0.7 })
    );
    stopBox.position.set(-0.28, 1.32, -1.6);
    this._cabinGroup.add(stopBox);

    const dispTex = this._canvasTex(512, 96, (ctx, w, h) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, w - 6, h - 6);
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 28px monospace';
      ctx.fillText('NÄCHSTER HALT:', 22, 38);
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText(this.destination === 'work' ? 'TechNova IT-Park' : 'Berufsschule IT', 22, 78);
    });
    const dispBox = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.28, 0.1), darkTrimMat);
    dispBox.position.set(0, 2.1, -3.5);
    const dispFace = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.22), new THREE.MeshBasicMaterial({ map: dispTex }));
    dispFace.position.set(0, 2.1, -3.44);
    this._cabinGroup.add(dispBox, dispFace);

    const addSeatPair = (xPos, zPos) => {
      const sg = new THREE.Group();
      sg.position.set(xPos, 0, zPos);
      const back = new THREE.Mesh(new RoundedBoxGeometry(0.92, 0.68, 0.12, 2, 0.04), seatMat);
      back.position.set(0, 0.88, 0);
      const shell = new THREE.Mesh(new RoundedBoxGeometry(0.94, 0.7, 0.04, 2, 0.03), darkTrimMat);
      shell.position.set(0, 0.88, 0.06);
      const cushion = new THREE.Mesh(new RoundedBoxGeometry(0.92, 0.12, 0.44, 2, 0.03), seatMat);
      cushion.position.set(0, 0.5, -0.2);
      const topGrab = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.04, 0.04), poleMat);
      topGrab.position.set(0, 1.24, 0.02);
      sg.add(back, shell, cushion, topGrab);
      this._cabinGroup.add(sg);
    };
    [-1.2, -2.35, -3.45].forEach((sz) => {
      addSeatPair(0.68, sz);
      addSeatPair(-0.74, sz);
    });

    const cabLight = new THREE.PointLight('#fff7ed', 1.3, 9);
    cabLight.position.set(0, 2.12, -0.8);
    this._cabinGroup.add(cabLight);

    const outRoad = new THREE.Mesh(
      new THREE.PlaneGeometry(9.5, 96),
      new THREE.MeshStandardMaterial({ color: '#3f454f', roughness: 0.9 })
    );
    outRoad.rotation.x = -Math.PI / 2;
    outRoad.position.set(3.2, -0.35, 0);
    const outWalk = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.14, 96),
      new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.88 })
    );
    outWalk.position.set(6.5, -0.28, 0);
    this._cabinGroup.add(outRoad, outWalk);

    this._scrollGroup = new THREE.Group();
    this._cabinGroup.add(this._scrollGroup);

    const wallColors = ['#e0d3b8', '#d4c3a3', '#c8b898', '#cfd8dc', '#d4a585'];
    const putzMats = wallColors.map((hex) => {
      const t = createPutzTexture(hex, 2, 2);
      this._textures.push(t);
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 });
    });
    const roofTex = createRoofTileTexture(4, 2);
    this._textures.push(roofTex);
    const roofMat = new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.85 });
    const winDark = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.2 });
    const winLit = new THREE.MeshStandardMaterial({
      color: '#fef3c7',
      emissive: '#f59e0b',
      emissiveIntensity: isDark ? 0.9 : 0.1
    });
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3520', roughness: 0.92 });
    const foliageMat = new THREE.MeshStandardMaterial({ color: isDark ? '#1e4620' : '#3d7a37', roughness: 0.88 });
    const lampPoleMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5 });

    for (let i = 0; i < 10; i++) {
      const zPos = -40 + i * 9.0;
      const bH = 8.6 + (i % 3) * 1.6;
      const bGroup = new THREE.Group();
      bGroup.position.set(11.8, -0.3, zPos);

      const body = new THREE.Mesh(new THREE.BoxGeometry(6.0, bH, 8.2), putzMats[i % putzMats.length]);
      body.position.y = bH / 2;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(5.6, 2.4, 4), roofMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = bH + 1.15;
      bGroup.add(body, roof);

      for (let r = 0; r < 3; r++) {
        for (let c = -1; c <= 1; c++) {
          const wMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(1.15, 1.5),
            (i + r + c) % 2 === 0 ? winLit : winDark
          );
          wMesh.rotation.y = -Math.PI / 2;
          wMesh.position.set(-3.03, 2.2 + r * 2.45, c * 2.3);
          bGroup.add(wMesh);
        }
      }
      this._scrollGroup.add(bGroup);

      const tree = new THREE.Group();
      tree.userData._newTree = true;
      tree.position.set(6.1, -0.25, zPos + 2.2);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 2.4, 8), trunkMat);
      trunk.position.y = 1.2;
      const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 1), foliageMat);
      c1.position.set(0, 3.1, 0);
      const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85, 1), foliageMat);
      c2.position.set(0.5, 2.7, 0.4);
      tree.add(trunk, c1, c2);
      this._scrollGroup.add(tree);

      if (i % 2 === 0) {
        const lp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 4.6, 8), lampPoleMat);
        lp.position.set(4.85, 2.05, zPos - 2.0);
        this._scrollGroup.add(lp);
      }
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
      if (this.phase === 'street') {
        if (e.pointerId === this._joyPointerId) {
          this._updateJoy(e.clientX, e.clientY, joyKnob);
        } else if (e.pointerId === this._lookPointerId) {
          const dx = e.clientX - this._lastLook.x;
          const dy = e.clientY - this._lastLook.y;
          this._lastLook = { x: e.clientX, y: e.clientY };
          this._yaw -= dx * 0.0045;
          this._pitch = Math.max(-0.55, Math.min(0.45, this._pitch - dy * 0.0038));
        }
      } else if (this.phase === 'busRide' && e.pointerId === this._lookPointerId) {
        const dx = e.clientX - this._lastLook.x;
        const dy = e.clientY - this._lastLook.y;
        this._lastLook = { x: e.clientX, y: e.clientY };
        this._busYaw = THREE.MathUtils.clamp(this._busYaw - dx * 0.0038, -1.65, 0.65);
        this._busPitch = THREE.MathUtils.clamp(this._busPitch - dy * 0.0032, -0.35, 0.35);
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
      if (this.phase !== 'street' && this.phase !== 'busRide') return;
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

    this.root.querySelector('#gs-interact-btn').addEventListener('click', () => {
      if (this._currentInteract) this._triggerInteract(this._currentInteract);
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

    this.root.querySelector('#gs-atm-close').addEventListener('click', () => {
      this.root.querySelector('#gs-atm-modal')?.classList.remove('open');
      this.phase = 'street';
      this._setHandsVisible(true);
    });

    // Ticket inspector verification during bus ride
    this.root.querySelector('#gs-inspect-btn').addEventListener('click', () => {
      if (this._inspectorChecked) return;
      this._inspectorChecked = true;
      this._sfx('scan');
      this.root.querySelector('#gs-inspect-bar')?.classList.remove('show');
      const meta = (gameState.state.meta = gameState.state.meta || {});
      meta.ausbildungXp = (meta.ausbildungXp || 0) + 10;
      const n = gameState.state.player.needs;
      if (n) n.mood = Math.min(100, (n.mood || 70) + 6);
      this._toast(this._tr('✅ المفتّش: "Danke, alles in Ordnung!" (+10 XP)', '✅ Kontrolleur: "Danke, gute Weiterfahrt!" (+10 XP)', '✅ Inspector: "All good, thank you!" (+10 XP)'));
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

  _openSparkasseAtm() {
    this.phase = 'modal';
    this._joyVec = { x: 0, y: 0 };
    this._setHandsVisible(false);

    const p = gameState.state.player;
    const meta = gameState.state.meta || {};
    const money = Number(p.money || 0).toFixed(2).replace('.', ',');
    const xp = meta.ausbildungXp || 0;
    const bottles = (p.inventory || []).find((i) => i.id === 'bottle' || i.id === 'pfand_bottle')?.qty || 0;

    if (!this._checkedBank) {
      this._checkedBank = true;
      if (p.needs) p.needs.stress = Math.max(0, (p.needs.stress || 20) - 6);
    }
    this._sfx('scan');

    const body = this.root.querySelector('#gs-atm-body');
    if (body) {
      body.innerHTML = `
        <div class="gs-atm-row">
          <span>${this._tr('صاحب الحساب', 'Kontoinhaber', 'Account Holder')}</span>
          <strong>${p.name || 'Azubi'}</strong>
        </div>
        <div class="gs-atm-row">
          <span>${this._tr('الرصيد الحالي (Girokonto)', 'Aktueller Kontostand', 'Current Balance')}</span>
          <strong style="color:#4ade80;">${money} €</strong>
        </div>
        <div class="gs-atm-row">
          <span>${this._tr('تقدّم الأوسبيلدونغ (XP)', 'Ausbildung-Fortschritt', 'Ausbildung XP')}</span>
          <strong style="color:#38bdf8;">${xp} XP</strong>
        </div>
        <div class="gs-atm-row">
          <span>${this._tr('رصيد قناني Pfand', 'Leergut (Pfand)', 'Pfand Bottles')}</span>
          <strong>${bottles} × 0,25 €</strong>
        </div>
        <div style="font-size:0.74rem; color:#94a3b8; text-align:center; padding:4px 0;">
          ${this._tr('✅ كل فواتيرك مدفوعة — وضعك المالي مستقر', '✅ Keine offenen Gebühren — Konto im Plus', '✅ All bills paid — account in good standing')}
        </div>
      `;
    }
    this.root.querySelector('#gs-atm-modal')?.classList.add('open');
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
        x: -15.5, z: 5.4, r: 2.3,
        label: this._tr('🚪 افتح باب العمارة (رقم 14)', '🚪 Haustür Nr. 14 öffnen', '🚪 Open Building Door Nr. 14')
      },
      {
        id: 'mailbox',
        x: -16.8, z: 5.4, r: 1.9,
        label: this._tr('📬 تفقد صندوق البريد', '📬 Briefkasten prüfen', '📬 Check Mailbox')
      },
      {
        id: 'bakery',
        x: -5.2, z: 5.3, r: 2.6,
        label: this._tr('🥨 قهوة + بريتزل (-4 €)', '🥨 Kaffee + Brezel (-4 €)', '🥨 Coffee + Pretzel (-4 €)')
      },
      {
        id: 'spaeti',
        x: -25.5, z: 5.3, r: 2.6,
        label: this._tr('🥤 Späti: مشروب بارد (-2 € + قنينة Pfand)', '🥤 Späti: Getränk (-2 € + Pfandflasche)', '🥤 Späti: Cold Drink (-2 € + Pfand)')
      },
      {
        id: 'ampelBtn',
        x: 3.6, z: 2.35, r: 1.8,
        label: this._ampelGreen
          ? this._tr('🟢 الإشارة خضراء — يمكنك العبور', '🟢 Ampel ist Grün!', '🟢 Green Light — Walk!')
          : this._tr('🟡 اضغط زر عبور المشاة (Bitte warten)', '🟡 Ampel drücken (Bitte warten)', '🟡 Press Crosswalk Button')
      },
      {
        id: 'apotheke',
        x: 7.5, z: 5.3, r: 2.3,
        label: this._tr('💊 صيدلية Apotheke: فيتامينات (-5 €)', '💊 Apotheke: Vitamine (-5 €)', '💊 Pharmacy: Vitamins (-5 €)')
      },
      {
        id: 'doener',
        x: 19.2, z: 5.3, r: 2.6,
        label: this._tr('🥙 دونر كباب Döner (-6 €)', '🥙 Döner Kebab (-6 €)', '🥙 Döner Kebab (-6 €)')
      },
      {
        id: 'sparkasse',
        x: -19.8, z: -9.5, r: 2.8,
        label: this._tr('🏦 صراف Sparkasse (كشف حساب)', '🏦 Sparkasse Geldautomat', '🏦 Sparkasse ATM')
      },
      {
        id: 'cafe',
        x: 0.6, z: -9.5, r: 2.7,
        label: this._tr('☕ مقهى Café: إسبريسو وكيك (-4,50 €)', '☕ Café am Markt: Espresso & Kuchen (-4,50 €)', '☕ Café: Espresso & Cake (-4.50 €)')
      },
      {
        id: 'edeka',
        x: 10.8, z: -9.5, r: 2.9,
        label: this._tr('🛒 سوبرماركت EDEKA: وجبة وبقالة (-7 € + Pfand)', '🛒 EDEKA: Einkauf & Snack (-7 € + Pfand)', '🛒 EDEKA: Groceries (-7 € + Pfand)')
      }
    ];

    if (this.mode === 'morning') {
      spots.push({
        id: 'bus',
        x: 11.2, z: 3.6, r: 3.4,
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

    // If not next to a building/bus spot, check nearby German pedestrian for greeting
    if (!found && this._pedestrians) {
      const npc = this._pedestrians.getNearbyNpc(p, 2.35);
      if (npc) {
        found = {
          id: 'npcGreet',
          npc,
          label: this._tr(`👋 تحية ${npc.name} (Hallo!)`, `👋 ${npc.name} grüßen`, `👋 Greet ${npc.name}`)
        };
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

  _triggerInteract(target) {
    if (this._homeDoorOpening || !target) return;
    const id = target.id;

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

    if (id === 'ampelBtn') {
      if (this._ampelGreen) {
        this._toast(this._tr('🟢 الإشارة خضراء بالفعل — تفضل بالعبور!', '🟢 Es ist schon Grün!', '🟢 Already green!'));
      } else {
        this._ampelRequested = true;
        this._sfx('buy');
        this._toast(this._tr('🟡 Bitte warten — الإشارة رح تصير خضراء خلال لحظات', '🟡 Bitte warten — Signal kommt gleich!', '🟡 Signal requested — green coming up!'));
      }
      return;
    }

    if (id === 'npcGreet' && target.npc) {
      const hour = timeSystem.getNormalizedDayTime() * 24;
      const rain = this._scene?.userData?._weatherParams?.rain || 0;
      const line = this._pedestrians.getGreetingLine(target.npc, { hour, rain, lang: this._lang() });
      this._sfx('greet');
      if (!target.npc.greeted) {
        target.npc.greeted = true;
        if (n) n.mood = Math.min(100, (n.mood || 70) + 4);
      }
      this._toast(line);
      return;
    }

    if (id === 'sparkasse') {
      this._openSparkasseAtm();
      return;
    }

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
    } else if (id === 'cafe') {
      if (this._boughtCafe) {
        this._toast(this._tr('☕ شربت قهوتك بالمقهى اليوم بالفعل', '☕ Du warst heute schon im Café', '☕ Already visited the café today'));
        return;
      }
      if (gameState.state.player.money < 4.5) {
        this._sfx('warn');
        this._toast(this._tr('💸 رصيدك لا يكفي (تحتاج 4,50 €)', '💸 Nicht genug Geld (4,50 €)', '💸 Not enough money (4.50 €)'));
        return;
      }
      this._boughtCafe = true;
      gameState.state.player.money = Math.round((gameState.state.player.money - 4.5) * 100) / 100;
      n.energy = Math.min(100, (n.energy || 50) + 25);
      n.focus = Math.min(100, (n.focus || 60) + 18);
      n.mood = Math.min(100, (n.mood || 60) + 12);
      this._sfx('buy');
      this._updateHudStats();
      this._toast(this._tr('☕🍰 إسبريسو وكيك رائع! (+طاقة +تركيز · -4,50 €)', '☕🍰 Perfekter Espresso! (+Energie +Fokus)', '☕🍰 Great espresso & cake! (+Energy +Focus)'));
    } else if (id === 'edeka') {
      if (this._boughtEdeka) {
        this._toast(this._tr('🛒 تسوّقت من EDEKA اليوم بالفعل', '🛒 Du hast heute schon bei EDEKA eingekauft', '🛒 Already shopped at EDEKA today'));
        return;
      }
      if (gameState.state.player.money < 7) {
        this._sfx('warn');
        this._toast(this._tr('💸 رصيدك لا يكفي (تحتاج 7 €)', '💸 Nicht genug Geld (7 €)', '💸 Not enough money (7 €)'));
        return;
      }
      this._boughtEdeka = true;
      gameState.state.player.money -= 7;
      n.hunger = Math.min(100, (n.hunger || 40) + 42);
      n.energy = Math.min(100, (n.energy || 50) + 12);
      n.mood = Math.min(100, (n.mood || 60) + 8);
      this._addEmptyPfandBottle(1);
      this._sfx('buy');
      this._updateHudStats();
      this._toast(this._tr('🛒 مشتريات EDEKA! (+شبع +قنينة Pfand · -7 €)', '🛒 EDEKA Einkauf erledigt! (+Satt +1 Pfand)', '🛒 EDEKA groceries done! (+Hunger +1 Pfand)'));
    } else if (id === 'bus') {
      if (this._busState !== 'boarding') {
        this._busX = Math.max(this._busX, 3);
        this._toast(this._tr('🚌 الباص 42 عم يقرب عالموقف!', '🚌 Bus 42 kommt gleich!', '🚌 Bus 42 is pulling in!'));
        return;
      }
      this.phase = 'ticket';
      this._joyVec = { x: 0, y: 0 };
      this._setHandsVisible(false);
      this.root.querySelector('#gs-ticket-modal')?.classList.add('open');
    }
  }

  _startBusRide() {
    this.phase = 'busRide';
    this._rideElapsed = 0;
    this._stopPressed = false;
    this._inspectorTriggered = false;
    this._inspectorChecked = false;
    this._busYaw = -0.62;
    this._busPitch = -0.04;

    this.root.querySelector('#gs-ticket-modal')?.classList.remove('open');
    this.root.querySelector('#gs-joy-zone').style.display = 'none';
    this.root.querySelector('#gs-hud-top').style.display = 'none';
    this.root.querySelector('#gs-crosshair').style.display = 'none';
    this.root.querySelector('#gs-interact-btn').classList.remove('visible');
    this.root.querySelector('#gs-bus-ui')?.classList.add('active');

    this._sfx('door');
    this._setHandsVisible(false);
    this._scene.userData._insideBus = true;
    this._streetGroup.visible = false;
    this._cabinGroup.visible = true;

    this._camera.position.set(0.58, 1.44, -0.05);
    this._camera.rotation.set(this._busPitch, this._busYaw, 0);
  }

  _finishBusRide() {
    if (this._rideDone) return;
    this._rideDone = true;
    this._scene.userData._insideBus = false;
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

    if (this._asphaltMat) {
      this._asphaltMat.roughness = THREE.MathUtils.lerp(0.88, 0.24, rain);
      this._asphaltMat.metalness = THREE.MathUtils.lerp(0.03, 0.26, rain);
      this._asphaltMat.color.copy(this._wetColorDry).lerp(this._wetColorRoad, rain * 0.72);
    }
    if (this._sidewalkMat) {
      this._sidewalkMat.roughness = THREE.MathUtils.lerp(0.86, 0.36, rain);
      this._sidewalkMat.color.copy(this._wetColorDry).lerp(this._wetColorWalk, rain * 0.55);
    }
    if (this._radMat) {
      this._radMat.roughness = THREE.MathUtils.lerp(0.84, 0.32, rain);
    }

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

      const tryX = this._playerPos.x + dx;
      if (this._canMoveTo(tryX, this._playerPos.z)) {
        this._playerPos.x = tryX;
      }
      const tryZ = this._playerPos.z + dz;
      if (this._canMoveTo(this._playerPos.x, tryZ)) {
        this._playerPos.z = tryZ;
      }

      this._walkBob += dt * 9.5;
    } else {
      this._walkBob = 0;
    }

    // Smooth sidewalk curb height transition
    const onSidewalk = this._playerPos.z > 2.02 || this._playerPos.z < -6.22;
    const targetGround = onSidewalk ? 0.14 : 0.0;
    this._groundY += (targetGround - this._groundY) * Math.min(1, dt * 14);
    this._playerPos.y = 1.65 + this._groundY;

    // Update 4-phase German Ampel
    this._updateAmpel(dt);

    const atCrosswalk = Math.abs(this._playerPos.x - 2.0) < 4.5 && this._playerPos.z < 1.8 && this._playerPos.z > -6.0;
    if (!this._ampelGreen && atCrosswalk && !this._jaywalkWarned) {
      this._jaywalkWarned = true;
      this._sfx('warn');
      this._toast(this._tr('🚦 بألمانيا ما منقطع الإشارة عالأحمر! (Bei Rot stehen!)', '🚦 Bei Rot stehen, bei Grün gehen!', '🚦 Red light! Don\'t jaywalk in Germany!'));
      setTimeout(() => { this._jaywalkWarned = false; }, 5000);
    }

    // Update Upgraded Bus 42 arrival / boarding / departure
    const rain = this._scene?.userData?._weatherParams?.rain || 0;
    const hour = timeSystem.getNormalizedDayTime() * 24;
    const night = hour < 6.2 || hour > 19.0 ? 1 : hour > 17.5 ? (hour - 17.5) / 1.5 : 0;

    let busDeltaX = 0;
    if (this._busState === 'approaching') {
      const targetX = 11.2;
      const dist = targetX - this._busX;
      const speed = Math.max(1.8, Math.min(10.5, dist * 0.7));
      busDeltaX = speed * dt;
      this._busX += busDeltaX;
      this._bus.position.x = this._busX;

      if (this._busX >= targetX - 0.1) {
        this._busX = targetX;
        this._bus.position.x = targetX;
        this._busState = 'boarding';
        this._drawDepartureBoard(0);
        this._sfx('door');
        this._busRig?.setDoorsOpen(true);
        this._toast(this._tr('🚌 وصل الباص 42! اطلع امسح البطاقة', '🚌 Bus 42 ist da! Einsteigen!', '🚌 Bus 42 has arrived!'));
      }
    } else if (this._busState === 'departing') {
      busDeltaX = 7.5 * dt;
      this._busX += busDeltaX;
      this._bus.position.x = this._busX;
      if (this._busX > 48) {
        this._busState = 'hidden';
        this._bus.visible = false;
      }
    }

    this._busRig?.update(busDeltaX, dt, {
      braking: this._busState === 'boarding' || (this._busState === 'approaching' && this._busX > 2),
      hazards: this._busState === 'boarding' || (this._busState === 'approaching' && this._busX > 4),
      night
    });

    // Update Living Traffic & Cyclists
    const carLight =
      this._ampelPhase === 'pedGreen' ? 'red'
        : this._ampelPhase === 'redYellow' ? 'redYellow'
          : this._ampelPhase === 'carYellow' ? 'yellow'
            : 'green';

    this._traffic?.update(dt, {
      carLight,
      playerPos: this._playerPos,
      busX: this._busX,
      busVisible: Boolean(this._bus && this._bus.visible),
      rain,
      night,
      onHorn: () => {
        this._sfx('horn');
        this._toast(this._tr('🚗 بيب! انتبه عم تعبر قدّام السيارة!', '🚗 Hup! Vorsicht auf der Straße!', '🚗 Honk! Watch out for traffic!'));
      },
      onBell: () => {
        this._sfx('bell');
        this._toast(this._tr('🚲 ترن ترن! "Achtung, Radweg!" (هاد مسار بسكليت!)', '🚲 Klingeling! "Achtung, Radweg!"', '🚲 Ring-ring! "Watch out, bike lane!"'));
      }
    });

    // Update Pedestrians (sidewalk walkers, crosswalk waiters, bus commuters & rain umbrellas)
    this._pedestrians?.update(dt, {
      pedGreen: this._ampelGreen,
      rain,
      busState: this._busState,
      playerPos: this._playerPos
    });

    const bobY = len > 0.08 && !this._homeDoorOpening ? Math.sin(this._walkBob) * 0.042 : 0;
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

    this._camera.position.y = 1.44 + Math.sin(this._rideElapsed * 14) * 0.006;
    this._camera.position.x = 0.58 + Math.sin(this._rideElapsed * 2.1) * 0.012;
    this._camera.rotation.y = this._busYaw;
    this._camera.rotation.x = this._busPitch;

    const sway = Math.sin(this._rideElapsed * 3.2) * 0.14;
    this._busStraps.forEach((st, idx) => {
      st.rotation.z = sway * (idx % 2 === 0 ? 1 : 0.85);
      st.rotation.x = Math.cos(this._rideElapsed * 2.4 + idx) * 0.08;
    });

    const speed = this._rideElapsed > this._rideDuration - 2.5 ? 6.5 : 17.5;
    this._scrollGroup.children.forEach((obj) => {
      obj.position.z += speed * dt;
      if (obj.position.z > 42) obj.position.z -= 90;
    });

    // Authentic German Ticket Inspection (Fahrkartenkontrolle) mid-ride
    if (!this._inspectorTriggered && this._rideElapsed >= 4.2 && this._rideElapsed < 9.5) {
      this._inspectorTriggered = true;
      this._sfx('stop');
      this.root.querySelector('#gs-inspect-bar')?.classList.add('show');
    }

    if (this._rideElapsed >= this._rideDuration - 3 && !this._stopPressed) {
      this.root.querySelector('#gs-inspect-bar')?.classList.remove('show');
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
    this._traffic?.dispose();
    this._traffic = null;
    this._pedestrians?.dispose();
    this._pedestrians = null;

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
    this._busStraps = [];
    if (this._renderer) {
      this._renderer.dispose();
      this._renderer.forceContextLoss();
      this._renderer = null;
    }
    this.root?.remove();
    document.getElementById('gs-commute-styles')?.remove();
  }
}
