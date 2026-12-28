import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { getEffectiveSfxVolume } from '../systems/SettingsSystem.js';
import { getUiLang, tr } from '../systems/I18nSystem.js';
import { eventBus } from '../core/EventBus.js';
import { saveSystem } from '../systems/SaveSystem.js';
import {
  formatEuro,
  getTimeSpeed,
  setTimeSpeed,
  isFullscreenActive,
  toggleFullscreen
} from '../ui/HudUtils.js';
import { FPSHandsModule } from '../player/FPSHandsModule.js';
import { buildGermanStreetBuildingsV2, buildGermanBoulevardBuildingsV2 } from '../world/GermanBuildingsV2.js';
import { AtmosphereModule } from '../world/AtmosphereModule.js';
import { StreetLivingTraffic, createEuropeanCarRig, EUROPEAN_PAINT_PALETTE } from '../world/StreetLivingTraffic.js';
import { StreetPedestrians } from '../world/StreetPedestrians.js';
import { WalkableGermanBus } from './WalkableGermanBus.js';
import {
  getRendererThermalConfig,
  isFullScreenUIOverlayOpen,
  shouldRenderFrame
} from '../systems/SmartThermalOptimizer.js';
import {
  safeDisposeGeo,
  safeDisposeMat,
  safeDisposeTex,
  getSharedPMREMEnv,
  disposeRendererPMREM
} from '../core/GraphicsCache.js';
import {
  createAsphaltTexture,
  createSidewalkTexture,
  createBikeLaneTexture,
  createCurbTexture,
  createPutzTexture,
  createShopSignTexture
} from '../world/GermanWorldTextures.js';
import { applyPBRToMaterial } from '../core/PBRTextureLoader.js';
import { germanEconomySystem } from '../systems/GermanEconomySystem.js';
import { mailboxSystem } from '../systems/MailboxSystem.js';
import { audioAndPhone, getSharedAudioContext, resumeSharedAudioContext } from '../systems/AudioAndPhone.js';
import { getFridgeMeals, addFridgeMeals } from '../systems/LifeEconomyModule.js';
import { ScooterRideSystem } from '../systems/ScooterRideSystem.js';
import { DeliveryGigSystem } from '../systems/DeliveryGigSystem.js';
import { npcLifeLoopSystem } from '../systems/NPCLifeLoopSystem.js';
import { innerLifeSystem } from '../systems/InnerLifeSystem.js';
import { seasonAndCalendarSystem } from '../systems/SeasonAndCalendarSystem.js';
import { worldMemorySystem } from '../systems/WorldMemorySystem.js';
import { opportunityWindowSystem } from '../systems/OpportunityWindowSystem.js';
import { isFeatureEnabled } from '../core/FeatureFlags.js';
import { computeDailyObjectiveState, DAY1_HINT_STORAGE_KEY } from '../ui/HUD.js';
import {
  getScheduleClockSnapshot,
  getEncounterRecord,
  recordEncounterOpen,
  recordEncounterTopic
} from '../world/RecurringCharacters.js';
import { buildCharacterDialogue } from '../world/RecurringDialogues.js';
import { RecurringDialogueUI } from '../world/RecurringDialogueUI.js';

function _getDefaultAtmosphereProfile(hour) {
  const h = Number.isFinite(hour) ? hour : 10;
  if (h >= 6 && h < 10) {
    return {
      season: 'spring', phase: 'morning', sky: '#b9d6f2', fogDensity: 0.0085,
      hemiSky: '#f4f8ff', hemiGround: '#b8c0c8', hemiIntensity: 0.98,
      ambientIntensity: 0.36, sunColor: '#fff4df', sunIntensity: 1.0, exposure: 1.06
    };
  }
  if (h >= 10 && h < 17) {
    return {
      season: 'spring', phase: 'day', sky: '#9fc8f2', fogDensity: 0.008,
      hemiSky: '#ffffff', hemiGround: '#b6bfc8', hemiIntensity: 1.05,
      ambientIntensity: 0.38, sunColor: '#fffaf0', sunIntensity: 1.12, exposure: 1.08
    };
  }
  if (h >= 17 && h < 20.5) {
    return {
      season: 'spring', phase: 'sunset', sky: '#e0a97f', fogDensity: 0.01,
      hemiSky: '#ffe7cc', hemiGround: '#8f7f73', hemiIntensity: 0.85,
      ambientIntensity: 0.32, sunColor: '#ffbe82', sunIntensity: 0.88, exposure: 1.02
    };
  }
  return {
    season: 'spring', phase: 'night', sky: '#111a2e', fogDensity: 0.012,
    hemiSky: '#3b5278', hemiGround: '#1b2230', hemiIntensity: 0.65,
    ambientIntensity: 0.28, sunColor: '#8baad9', sunIntensity: 0.35, exposure: 0.96
  };
}

const HOME_BUS_STOP_X = 10.6;
const DEST_BUS_STOP_X = 152.0;
const BUS_LANE_Z = 0.62;
const DEST_DOOR_X = 160.0;
const DEST_DOOR_Z = 6.32;

export class GermanStreetScene {
  constructor(options = {}) {
    this.mode = options.mode || 'morning';
    this.destination = options.destination || 'work';
    this.onArrive = options.onArrive || (() => {});
    this.onReturnHome = options.onReturnHome || (() => {});

    const nearHome = Boolean(options.spawnNearHome);

    this.phase = 'street';
    this._active = true;
    this._textures = [];
    this._lampGlowMats = [];
    this._colliders = [];

    this._busRig = null;
    this._bus = null;
    this._busState = 'hidden';
    this._busX = -46;
    this._busSpeed = 0;
    this._ticketScanned = false;
    this._seatedSeat = null;
    this._stopRequested = false;
    this._inspectorStarted = false;
    this._inspectorCleared = false;
    this._passedHbf = false;
    this._stopHintShown = false;
    this._busYaw = -0.58;
    this._busPitch = -0.04;

    this._destDoorL = null;
    this._destDoorR = null;
    this._destDoorOpen = 0;
    this._enteringDest = false;
    this._transitCars = [];

    this._traffic = null;
    this._pedestrians = null;

    this._asphaltMat = null;
    this._sidewalkMat = null;
    this._radMat = null;
    this._wetColorDry = new THREE.Color('#ffffff');
    this._wetColorRoad = new THREE.Color('#9aa6b8');
    this._wetColorWalk = new THREE.Color('#b4bcc8');

    this._ampelPhase = 'pedGreen';
    this._ampelTimer = 0;
    this._ampelRequested = false;
    this._ampelGreen = true;
    this._jaywalkWarned = false;

    const _today = Math.max(1, Math.floor(Number(gameState.state.time?.day) || 1));
    const _meta = (gameState.state.meta = gameState.state.meta || {});
    if (!_meta.streetDailyPurchases || _meta.streetDailyPurchases.day !== _today) {
      _meta.streetDailyPurchases = {
        day: _today,
        coffee: false,
        doener: false,
        med: false,
        cafe: false,
        edeka: false
      };
    }
    const _daily = _meta.streetDailyPurchases;
    this._boughtCoffee = Boolean(_daily.coffee);
    this._boughtDoener = Boolean(_daily.doener);
    this._boughtMed = Boolean(_daily.med);
    this._boughtCafe = Boolean(_daily.cafe);
    this._boughtEdeka = Boolean(_daily.edeka);
    this._checkedBank = false;
    this._checkedMail = false;

    if (this.mode === 'return' && !nearHome) {
      this._playerPos = new THREE.Vector3(HOME_BUS_STOP_X + 1.2, 1.99, BUS_LANE_Z);
      this._groundY = 0.34;
      this._yaw = Math.PI;
      this._pitch = -0.05;
    } else {
      this._playerPos = new THREE.Vector3(-15.5, 1.79, 4.15);
      this._groundY = 0.14;
      this._yaw = -Math.PI * 0.5;
      this._pitch = -0.04;
    }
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
    this._currentTalkNpc = null;
    this._activeDialogueCharId = null;
    this._dialogueOpen = false;
    this._dialogueUI = null;
    this._lastHintSpotId = null;
    this._shownOppHints = new Set();

    this._audioCtx = null;
    this._engineOsc = null;
    this._engineGain = null;
    this._clock = new THREE.Clock();
    this._rafId = null;
    this._unsubHud = null;

    this._mount();
  }

  _lang() {
    return getUiLang();
  }

  _tr(ar, de, en) {
    return tr(ar, de, en);
  }

  _dayPhase() {
    if (this.mode === 'return') return 'sunset';
    const h = timeSystem.getNormalizedDayTime() * 24;
    if (h >= 6 && h < 10) return 'morning';
    if (h >= 10 && h < 17) return 'noon';
    if (h >= 17 && h < 20) return 'sunset';
    return 'night';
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

  _setEngineSound(active, speed = 0) {
    if (!active) {
      if (this._engineGain && this._audioCtx) {
        this._engineGain.gain.setTargetAtTime(0.0001, this._audioCtx.currentTime, 0.2);
      }
      return;
    }
    const ctx = this._ensureAudio();
    if (!ctx) return;
    if (!this._engineOsc) {
      try {
        const osc = ctx.createOscillator();
        const filt = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.value = 46;
        filt.type = 'lowpass';
        filt.frequency.value = 145;
        gain.gain.value = 0.0001;
        osc.connect(filt).connect(gain).connect(ctx.destination);
        osc.start();
        this._engineOsc = osc;
        this._engineFilt = filt;
        this._engineGain = gain;
      } catch {
        return;
      }
    }
    const now = ctx.currentTime;
    const targetFreq = 44 + Math.min(16, speed) * 2.4;
    const targetGain = (0.022 + Math.min(1, speed / 12) * 0.025) * getEffectiveSfxVolume();
    this._engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.15);
    this._engineGain.gain.setTargetAtTime(targetGain, now, 0.18);
  }

  _sfx(type) {
    try {
      const volScale = getEffectiveSfxVolume();
      if (volScale <= 0.001) return;
      const ctx = this._ensureAudio();
      if (!ctx) return;
      const now = ctx.currentTime;

      const tone = (freq, dur, gainVal = 0.08, wave = 'sine', delay = 0) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + delay);
        g.gain.setValueAtTime(0.0001, now + delay);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainVal * volScale), now + delay + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
        osc.connect(g).connect(ctx.destination);
        osc.onended = () => {
          try { osc.disconnect(); } catch { /* ignore */ }
          try { g.disconnect(); } catch { /* ignore */ }
        };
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
        tone(400, 0.3, 0.09, 'triangle', 0);
        tone(505, 0.3, 0.08, 'triangle', 0);
      } else if (type === 'bell') {
        tone(2280, 0.14, 0.09, 'sine', 0);
        tone(3420, 0.12, 0.05, 'sine', 0);
        tone(2280, 0.16, 0.09, 'sine', 0.13);
        tone(3420, 0.14, 0.05, 'sine', 0.13);
      } else if (type === 'warn') {
        tone(320, 0.16, 0.08, 'triangle', 0);
        tone(250, 0.2, 0.08, 'triangle', 0.15);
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

      .gs-top-stack {
        position: absolute;
        top: calc(10px + env(safe-area-inset-top, 0px));
        left: 12px;
        right: 12px;
        z-index: 10;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        pointer-events: none;
      }
      .gs-hud-top {
        position: relative;
        width: 100%;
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
        max-width: 60%;
      }
      @media (max-height: 520px) {
        .gs-top-stack {
          top: calc(6px + env(safe-area-inset-top, 0px));
          left: calc(10px + env(safe-area-inset-left, 0px));
          right: calc(10px + env(safe-area-inset-right, 0px));
          gap: 3px;
        }
        .gs-chip {
          padding: 4px 9px;
          font-size: 0.7rem;
          border-radius: 10px;
        }
        .gs-objective {
          position: fixed;
          top: calc(40px + env(safe-area-inset-top, 0px));
          left: 50%;
          transform: translateX(-50%);
          max-width: min(56vw, 420px);
          padding: 3px 10px;
          font-size: 0.65rem;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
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
        left: calc(20px + env(safe-area-inset-left, 0px));
        bottom: calc(22px + env(safe-area-inset-bottom, 0px));
        width: 112px;
        height: 112px;
        border-radius: 50%;
        background: rgba(15, 23, 42, 0.36);
        border: 2px solid rgba(255, 255, 255, 0.28);
        z-index: 6;
        display: flex;
        align-items: center;
        justify-content: center;
        pointer-events: auto !important;
        touch-action: none;
      }
      .gs-joy-knob {
        width: 46px;
        height: 46px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.88);
        border: 1.5px solid rgba(255, 255, 255, 0.95);
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.38);
        pointer-events: none;
        transform: translate(0, 0);
      }
      @media (max-height: 500px) {
        .gs-joy-zone {
          width: 96px;
          height: 96px;
          bottom: calc(14px + env(safe-area-inset-bottom, 0px));
          left: calc(16px + env(safe-area-inset-left, 0px));
        }
        .gs-joy-knob {
          width: 40px;
          height: 40px;
        }
      }

      .gs-action-wrap {
        position: absolute;
        right: calc(18px + env(safe-area-inset-right, 0px));
        bottom: calc(76px + env(safe-area-inset-bottom, 0px));
        z-index: 8;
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
      .gs-interact-btn.danger {
        background: linear-gradient(135deg, #ef4444, #b91c1c);
        color: #ffffff;
        box-shadow: 0 8px 24px rgba(239, 68, 68, 0.55);
      }
      .gs-interact-btn.success {
        background: linear-gradient(135deg, #22c55e, #15803d);
        color: #022c22;
        box-shadow: 0 8px 24px rgba(34, 197, 94, 0.5);
      }
      @keyframes gsPulse {
        0%, 100% { transform: scale(1); }
        50% { transform: scale(1.04); }
      }

      .gs-skip-mini {
        display: none;
        position: absolute;
        left: 16px;
        bottom: calc(22px + env(safe-area-inset-bottom, 0px));
        z-index: 8;
        background: rgba(15, 23, 42, 0.78);
        border: 1px solid rgba(148, 163, 184, 0.35);
        color: #cbd5e1;
        padding: 8px 13px;
        border-radius: 10px;
        font-size: 0.76rem;
        font-weight: 700;
        cursor: pointer;
        pointer-events: auto !important;
      }
      .gs-skip-mini.show { display: inline-flex; align-items: center; gap: 5px; }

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
      .gs-scan-btn {
        width: 100%;
        padding: 12px;
        border-radius: 12px;
        border: none;
        background: #dc2626;
        color: #fff;
        font-size: 0.9rem;
        font-weight: 800;
        cursor: pointer;
      }
    `;
    document.head.appendChild(s);
  }

  _setObjective(txt) {
    const el = this.root?.querySelector('#gs-objective');
    if (el && el.textContent !== txt) el.textContent = txt;
    const objTxt = this.root?.querySelector('#gs-obj-text');
    if (objTxt && objTxt.textContent !== txt) objTxt.textContent = txt;
  }

  _updateStreetObjectiveBar() {
    const bar = this.root?.querySelector('#gs-obj-bar');
    if (!bar) return;
    const day = Math.max(1, Math.floor(Number(gameState.state.time?.day) || 1));
    const hour = timeSystem.getNormalizedDayTime() * 24;
    const workedToday = Number(gameState.state.meta?.workedDay) === day || this.mode === 'return';
    const dow = timeSystem.getDayOfWeek?.(day);
    const isWeekend = dow === 0 || dow === 6;
    const st = computeDailyObjectiveState({
      sceneType: 'street',
      day,
      hour,
      energy: Number(gameState.state.player?.needs?.energy ?? 90),
      workedToday,
      isWeekend,
      mode: this.mode,
      lang: this._lang(),
      playerPos: { x: this._playerPos.x, z: this._playerPos.z, yaw: this._yaw }
    });
    bar.className = `hud-obj-bar ${st.tone}`;
    const txtEl = bar.querySelector('#gs-obj-text');
    const distEl = bar.querySelector('#gs-obj-dist');
    const hintEl = bar.querySelector('#gs-day1-hint');
    const hintTxt = bar.querySelector('#gs-day1-text');
    if (txtEl && txtEl.textContent !== st.text) txtEl.textContent = st.text;
    const cueStr = `${st.arrow} ${st.dist}m`;
    if (distEl && distEl.textContent !== cueStr) distEl.textContent = cueStr;
    if (hintEl) {
      hintEl.style.display = st.showDay1Hint ? 'flex' : 'none';
      if (hintTxt && st.showDay1Hint && hintTxt.textContent !== `💡 ${st.hintText}`) {
        hintTxt.textContent = `💡 ${st.hintText}`;
      }
    }
  }

  _mount() {
    this._injectStyles();
    const isRtl = this._lang() === 'ar';
    const destLabel =
      this.destination === 'work'
        ? this._tr('شركة \u2066TechNova IT\u2069', 'TechNova IT-Park', 'TechNova IT')
        : this._tr('المدرسة المهنية (\u2066Berufsschule\u2069)', 'Berufsschule IT', 'Vocational School');

    const objText =
      this.mode === 'return'
        ? this._tr('🚌 انزل من الباص 42 وارجع لبنايتك (رقم 14)', '🚌 Steig aus Bus 42 aus & geh nach Hause (Nr. 14)', '🚌 Step off Bus 42 & walk home (Nr. 14)')
        : this.mode === 'freewalk'
          ? this._tr('🚶 جولة حرة بالشارع — أنهيت دوامك اليوم!', '🚶 Freier Spaziergang — Schicht erledigt!', '🚶 Free Street Walk — Shift done!')
          : this._tr(`🚌 امشِ لموقف الباص 42 واصعد إليه — ${destLabel}`, `🚌 Geh zu Bus 42 & steig ein (${destLabel})`, `🚌 Walk to Bus 42 & board (${destLabel})`);

    this.root = document.createElement('div');
    this.root.className = 'gs-root';
    this.root.innerHTML = `
      <div class="gs-canvas-wrap" id="gs-canvas-wrap"></div>
      <div class="gs-crosshair" id="gs-crosshair"></div>

      <div class="gs-top-stack" id="gs-top-stack">
        <div class="gs-hud-top" dir="${isRtl ? 'rtl' : 'ltr'}" id="gs-hud-top">
          <div class="gs-chip">
            <span id="gs-clock">🕒 ${timeSystem.getWeekdayInfo().nameAr} ${timeSystem.getFormattedTime()}</span>
            <span>·</span>
            <span id="gs-money" dir="ltr" style="unicode-bidi:isolate;">${formatEuro(gameState.state.player.money)}</span>
          </div>
          <div class="gs-objective" id="gs-objective" dir="${isRtl ? 'rtl' : 'ltr'}" style="display:none; unicode-bidi:plaintext;">${objText}</div>
          <div style="display:flex; align-items:center; gap:5px; pointer-events:auto; flex-wrap:wrap; justify-content:flex-end;">
            <div class="hud-speed-group" id="gs-speed-group">
              ${[1, 2, 5].map((s) => `<button type="button" class="hud-speed-btn ${getTimeSpeed() === s ? 'active' : ''}" data-gs-speed="${s}">${s}x</button>`).join('')}
            </div>
            <button type="button" class="hud-mini-btn ${isFullscreenActive() ? 'active' : ''}" id="gs-fullscreen" title="ملء الشاشة" aria-label="ملء الشاشة">⛶</button>
            <button type="button" class="hud-mini-btn" id="gs-save">${this._tr('حفظ', 'Speichern', 'Save')}</button>
            <button type="button" class="hud-mini-btn" id="gs-menu">${this._tr('القائمة', 'Menü', 'Menu')}</button>
          </div>
        </div>
        <div id="gs-obj-bar" class="hud-obj-bar work" dir="${isRtl ? 'rtl' : 'ltr'}">
          <div class="hud-obj-row">
            <span id="gs-obj-text" dir="${isRtl ? 'rtl' : 'ltr'}" style="unicode-bidi:isolate;">${objText}</span>
            <span id="gs-obj-dist" class="hud-obj-dist">↑ --m</span>
          </div>
          <div id="gs-day1-hint" class="hud-day1-hint" style="display:none;">
            <span id="gs-day1-text"></span>
            <button type="button" id="gs-day1-skip" class="hud-day1-skip" aria-label="Skip hint">✕</button>
          </div>
        </div>
      </div>

      <div class="gs-toast" id="gs-toast"></div>

      <div class="gs-joy-zone" id="gs-joy-zone">
        <div class="gs-joy-knob" id="gs-joy-knob"></div>
      </div>

      <button type="button" class="gs-skip-mini" id="gs-skip-ride">
        ⏭ ${this._tr('تخطي الطريق', 'Überspringen', 'Skip')}
      </button>

      <div class="gs-action-wrap">
        <button type="button" class="rc-talk-btn" id="gs-talk-btn"></button>
        <button type="button" class="gs-interact-btn" id="gs-interact-btn"></button>
      </div>

      <div class="gs-modal" id="gs-atm-modal" dir="${isRtl ? 'rtl' : 'ltr'}">
        <div class="gs-atm-card">
          <div class="gs-atm-head">
            <strong style="color:#f87171; font-size:1.05rem;">🏦 Sparkasse · Geldautomat</strong>
            <span style="font-size:0.72rem; color:#94a3b8;">24h Girokonto</span>
          </div>
          <div id="gs-atm-body"></div>
          <button type="button" class="gs-scan-btn" id="gs-atm-close" style="margin-top:8px;">
            ${this._tr('إخراج البطاقة وإغلاق', 'Karte entnehmen', 'Take Card & Close')}
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(this.root);
    this._dialogueUI = new RecurringDialogueUI(this.root);

    this._init3D();
    this._bindControls();

    const syncGsSpeed = () => {
      const cur = getTimeSpeed();
      this.root?.querySelectorAll('[data-gs-speed]').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.gsSpeed) === cur);
      });
    };
    this.root.querySelectorAll('[data-gs-speed]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        setTimeSpeed(Number(btn.dataset.gsSpeed));
        syncGsSpeed();
      });
    });
    this._unsubSpeed = eventBus.on('time:speedChanged', syncGsSpeed);

    const fsBtn = this.root.querySelector('#gs-fullscreen');
    this._onGsFsChange = () => {
      if (fsBtn) fsBtn.classList.toggle('active', isFullscreenActive());
    };
    fsBtn?.addEventListener('pointerdown', (e) => e.stopPropagation());
    fsBtn?.addEventListener('click', async (e) => {
      e.stopPropagation();
      const active = await toggleFullscreen();
      if (fsBtn) fsBtn.classList.toggle('active', active);
    });
    document.addEventListener('fullscreenchange', this._onGsFsChange);
    document.addEventListener('webkitfullscreenchange', this._onGsFsChange);

    this.root.querySelector('#gs-save')?.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.querySelector('#gs-save')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      const slot = gameState.state.meta?.saveSlot || 1;
      await saveSystem.save(slot);
      this._toast(this._tr('تم الحفظ!', 'Gespeichert!', 'Saved!'));
    });

    this.root.querySelector('#gs-menu')?.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.querySelector('#gs-menu')?.addEventListener('click', (e) => {
      e.stopPropagation();
      eventBus.emit('ui:pause');
    });

    this.root.querySelector('#gs-day1-skip')?.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.querySelector('#gs-day1-skip')?.addEventListener('click', (e) => {
      e.stopPropagation();
      try {
        localStorage.setItem(DAY1_HINT_STORAGE_KEY, '1');
      } catch { /* ignore storage errors */ }
      const hEl = this.root?.querySelector('#gs-day1-hint');
      if (hEl) hEl.style.display = 'none';
    });
    this._updateStreetObjectiveBar();
    this._unsubHud = eventBus.on('hud:refresh', () => this._updateHudStats());

    if (this.mode === 'morning') {
      this._busState = 'approaching';
      this._busX = -46;
      this._bus.position.set(this._busX, 0, BUS_LANE_Z);
    } else if (this.mode === 'return') {
      this._busState = 'returnUnload';
      this._busX = HOME_BUS_STOP_X;
      this._bus.position.set(this._busX, 0, BUS_LANE_Z);
      this._busRig.setDoors(true, true);
      this._busRig.updateRouteDisplay('Lindenstraße (Ausstieg)', 'Feierabend', 1, false);
      this._drawDepartureBoard(0);
      setTimeout(() => {
        if (this._active) {
          this._toast(this._tr('🚌 وصلت محطة Lindenstraße — امشِ وانزل من باب الباص!', '🚌 Haltestelle Lindenstraße — bitte aussteigen!', '🚌 Arrived at Lindenstraße — walk off the bus!'));
        }
      }, 450);
    } else {
      this._busState = 'departing';
      this._busX = HOME_BUS_STOP_X;
      this._bus.position.set(this._busX, 0, BUS_LANE_Z);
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
    this._toastTimer = setTimeout(() => el.classList.remove('show'), 2900);
  }

  _updateHudStats() {
    const c = this.root?.querySelector('#gs-clock');
    const m = this.root?.querySelector('#gs-money');
    if (c) {
      const wInfo = timeSystem.getWeekdayInfo();
      const wLabel = this._lang() === 'de' ? wInfo.nameDeShort : wInfo.nameAr;
      c.textContent = `🕒 ${wLabel} ${timeSystem.getFormattedTime()}`;
    }
    if (m) {
      m.textContent = formatEuro(gameState.state.player.money);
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

  _canMoveTo(x, z, r = 0.28) {
    if (this._bus && this._bus.visible) {
      if (!this._busRig.canMoveAt(x, z, 0.2)) return false;
      if (this._busRig.isPointInsideBus(x, z)) return true;
    }

    if (this._busState === 'arrivedDest') {
      const inPlazaX = x >= 138 && x <= 176;
      const inPlazaZ = z >= 1.6 && z <= 5.85;
      const inDoorVestibule = Math.abs(x - DEST_DOOR_X) < 1.35 && z >= 5.5 && z <= 8.2 && this._destDoorOpen > 0.4;
      if (!((inPlazaX && inPlazaZ) || inDoorVestibule)) return false;
      for (const c of this._colliders) {
        if (c.type === 'box') {
          if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return false;
        } else if (Math.hypot(x - c.x, z - c.z) < c.r + r) {
          return false;
        }
      }
      return true;
    }

    if (x < -28.5 || x > 24.5 || z < -9.85 || z > 5.55) return false;

    for (const c of this._colliders) {
      if (c.type === 'box') {
        if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return false;
      } else if (Math.hypot(x - c.x, z - c.z) < c.r + r) {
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

  _init3D() {
    const wrap = this.root.querySelector('#gs-canvas-wrap');
    const w = Math.max(window.innerWidth, 320);
    const h = Math.max(window.innerHeight, 240);

    this._scene = new THREE.Scene();
    const startHour = timeSystem.getNormalizedDayTime() * 24;
    const seasonProfile = isFeatureEnabled('seasonAndCalendarSystem')
      ? seasonAndCalendarSystem.getSeasonVisualProfile(startHour)
      : _getDefaultAtmosphereProfile(startHour);
    const dp = seasonProfile.phase || this._dayPhase();
    const skyCol = new THREE.Color(seasonProfile.sky);
    this._scene.background = skyCol;
    this._scene.fog = new THREE.FogExp2(skyCol, seasonProfile.fogDensity ?? 0.009);
    this._seasonLightKey = `${seasonProfile.season}_${dp}`;

    this._camera = new THREE.PerspectiveCamera(62, w / h, 0.08, 120);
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
    this._renderer.toneMappingExposure = seasonProfile.exposure ?? (dp === 'night' ? 0.96 : 1.00);
    wrap.appendChild(this._renderer.domElement);

    const streetEnv = getSharedPMREMEnv(this._renderer, 'street');
    if (streetEnv && streetEnv.texture) {
      this._scene.environment = streetEnv.texture;
    }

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
      seasonProfile.hemiSky,
      seasonProfile.hemiGround,
      seasonProfile.hemiIntensity
    );
    const streetAmb = new THREE.AmbientLight('#ffffff', seasonProfile.ambientIntensity);
    this._scene.add(hemi, streetAmb);

    const sun = new THREE.DirectionalLight(
      seasonProfile.sunColor,
      seasonProfile.sunIntensity
    );
    sun.position.set(16, 22, 12);
    this._scene.add(sun);

    this._hemiLight = hemi;
    this._ambLight = streetAmb;
    this._sunLight = sun;
    this._seasonTime = 0;
    this._initSeasonParticles(seasonProfile);

    this._streetGroup = new THREE.Group();
    this._scene.add(this._streetGroup);

    this._buildRoadAndSidewalks();
    this._buildGermanBuildings(true);
    this._buildBriefkastenAndHomeDoor();
    this._buildBaeckerei();
    this._buildTrafficLight();
    this._buildBusStop();
    this._buildStreetFurniture(isNight || isSunset);
    this._buildWalkableBus();
    this._buildTransitBoulevardAndDestination(isNight || isSunset);

    this._traffic = new StreetLivingTraffic(this._streetGroup, this._textures);
    this._pedestrians = new StreetPedestrians(this._streetGroup);

    this._scooter = new ScooterRideSystem({
      scene: this._scene,
      streetGroup: this._streetGroup,
      camera: this._camera,
      rootEl: this.root,
      tr: (ar, de, en) => this._tr(ar, de, en),
      toast: (msg) => this._toast(msg),
      onHudRefresh: () => this._updateHudStats(),
      setHandsVisible: (v) => this._setHandsVisible(v),
      canMoveTo: (x, z, r) => this._canMoveTo(x, z, r),
      getTraffic: () => this._traffic,
      getPedestrians: () => this._pedestrians,
      onSfx: (t) => this._sfx(t)
    });

    this._delivery = new DeliveryGigSystem({
      streetGroup: this._streetGroup,
      camera: this._camera,
      rootEl: this.root,
      tr: (ar, de, en) => this._tr(ar, de, en),
      toast: (msg) => this._toast(msg),
      onHudRefresh: () => this._updateHudStats(),
      onSfx: (t) => this._sfx(t),
      onBagChange: (v) => this._scooter?.setThermalBagVisible(v),
      isScooterRiding: () => Boolean(this._scooter?.isRiding())
    });

    this._addBoxCollider(-1.62, -0.38, 5.02, 6.0);

    AtmosphereModule.tryAttach(this._scene);
  }

  _buildRoadAndSidewalks() {
    const roadLen = 280;
    const roadCenterX = 75;

    const bikeTex = createBikeLaneTexture(1, 70);
    const curbTex = createCurbTexture(84, 1);
    this._textures.push(bikeTex, curbTex);

    this._asphaltMat = applyPBRToMaterial(
      new THREE.MeshStandardMaterial({
        color: '#b8bec7',
        roughness: 0.9,
        metalness: 0.03
      }),
      'road_asphalt',
      { repeatX: 70, repeatY: 2, normalScale: 0.72, roughness: 0.92 }
    );
    const road = new THREE.Mesh(new THREE.PlaneGeometry(roadLen, 8.2), this._asphaltMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(roadCenterX, 0, -2.1);
    this._streetGroup.add(road);

    const dashMat = new THREE.MeshStandardMaterial({ color: '#e5e7eb', roughness: 0.72 });
    const dashGeo = new THREE.PlaneGeometry(2.4, 0.14);
    const dashCount = 44;
    const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < dashCount; i++) {
      dummy.position.set(-58 + i * 6.0, 0.008, -2.1);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      dashes.setMatrixAt(i, dummy.matrix);
    }
    dashes.instanceMatrix.needsUpdate = true;
    this._streetGroup.add(dashes);

    const stopEast = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 3.8), dashMat);
    stopEast.rotation.x = -Math.PI / 2;
    stopEast.position.set(-0.45, 0.014, -0.1);
    const stopWest = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 3.8), dashMat);
    stopWest.rotation.x = -Math.PI / 2;
    stopWest.position.set(4.45, 0.014, -4.1);
    this._streetGroup.add(stopEast, stopWest);

    this._sidewalkMat = applyPBRToMaterial(
      new THREE.MeshStandardMaterial({
        color: '#d8d5ce',
        roughness: 0.9,
        metalness: 0.02
      }),
      'sidewalk_paver',
      { repeatX: 90, repeatY: 1.5, normalScale: 0.7, roughness: 0.9 }
    );
    const curbMat = new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.8 });

    const nearWalk = new THREE.Mesh(new THREE.BoxGeometry(roadLen, 0.14, 4.4), this._sidewalkMat);
    nearWalk.position.set(roadCenterX, 0.07, 4.2);
    const nearCurb = new THREE.Mesh(new THREE.BoxGeometry(roadLen, 0.16, 0.18), curbMat);
    nearCurb.position.set(roadCenterX, 0.08, 2.02);

    const farWalk = new THREE.Mesh(new THREE.BoxGeometry(roadLen, 0.14, 4.4), this._sidewalkMat);
    farWalk.position.set(roadCenterX, 0.07, -8.4);
    const farCurb = new THREE.Mesh(new THREE.BoxGeometry(roadLen, 0.16, 0.18), curbMat);
    farCurb.position.set(roadCenterX, 0.08, -6.22);

    this._streetGroup.add(nearWalk, nearCurb, farWalk, farCurb);

    this._radMat = new THREE.MeshStandardMaterial({
      map: bikeTex,
      roughness: 0.84,
      metalness: 0.02
    });
    const radweg = new THREE.Mesh(new THREE.PlaneGeometry(0.95, roadLen), this._radMat);
    radweg.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    radweg.position.set(roadCenterX, 0.146, 2.58);
    this._streetGroup.add(radweg);

    const stripeMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.7 });
    [2.0, 143.0].forEach((cx) => {
      for (let i = -3; i <= 3; i++) {
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.52), stripeMat);
        stripe.rotation.x = -Math.PI / 2;
        stripe.position.set(cx, 0.015, -2.1 + i * 1.02);
        this._streetGroup.add(stripe);
      }
    });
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
      new THREE.BoxGeometry(1.52, 2.58, 0.22),
      new THREE.MeshStandardMaterial({ color: '#4a3425', roughness: 0.68, metalness: 0.04 })
    );
    doorFrame.position.set(0, 1.29, 0);

    this._homeDoorPivot = new THREE.Group();
    this._homeDoorPivot.position.set(-0.575, 1.25, 0);
    const homeWoodMat = new THREE.MeshStandardMaterial({ color: '#6f4b32', roughness: 0.56, metalness: 0.04 });
    const homeGlass = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 2.25, 0.12),
      homeWoodMat
    );
    homeGlass.position.set(0.575, 0, 0);
    const panelInset = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.86, 0.04),
      new THREE.MeshStandardMaterial({ color: '#583b26', roughness: 0.62, metalness: 0.04 })
    );
    panelInset.position.set(0.575, -0.45, -0.055);
    const doorLite = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.72, 0.035),
      new THREE.MeshStandardMaterial({ color: '#dce8f0', roughness: 0.22, metalness: 0.15, transparent: true, opacity: 0.72 })
    );
    doorLite.position.set(0.575, 0.56, -0.058);
    const homeHandle = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.44, 0.06),
      new THREE.MeshStandardMaterial({ color: '#d4b464', metalness: 0.62, roughness: 0.26 })
    );
    homeHandle.position.set(1.02, -0.05, -0.09);
    const homeBar = new THREE.Mesh(
      new THREE.BoxGeometry(1.02, 0.07, 0.08),
      new THREE.MeshStandardMaterial({ color: '#c4a456', metalness: 0.52, roughness: 0.30 })
    );
    homeBar.position.set(0.575, -0.92, -0.06);
    this._homeDoorPivot.add(homeGlass, panelInset, doorLite, homeHandle, homeBar);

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
      new THREE.MeshStandardMaterial({ color: '#3a281c', roughness: 0.62 })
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
    awning.rotation.x = -0.24;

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
      ctx.fillRect(46, 20, 36, 7);
      ctx.beginPath();
      ctx.arc(64, 35, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(54, 48, 20, 32);
      ctx.lineWidth = 9;
      ctx.strokeStyle = color;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (walking) {
        ctx.moveTo(54, 54); ctx.lineTo(34, 68);
        ctx.moveTo(74, 54); ctx.lineTo(94, 66);
        ctx.moveTo(58, 78); ctx.lineTo(42, 108);
        ctx.moveTo(70, 78); ctx.lineTo(88, 108);
      } else {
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
      if (this._ampelPhase === 'pedGreen') this._ampelPhase = 'redYellow';
      else if (this._ampelPhase === 'redYellow') this._ampelPhase = 'carGreen';
      else if (this._ampelPhase === 'carGreen') this._ampelPhase = 'carYellow';
      else {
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
      [metal, new THREE.MeshBasicMaterial({ map: hTex }), new THREE.MeshBasicMaterial({ map: hTex })]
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

    [-32, -20, -9, 1, 17, 27, 38].forEach((x) => {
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

    const parkedRig = createEuropeanCarRig('sedan', EUROPEAN_PAINT_PALETTE.steel, {
      dynamicLights: false,
      includeBeam: false
    });
    parkedRig.group.position.set(-12, 0, -5.12);
    parkedRig.group.rotation.y = Math.PI;
    this._streetGroup.add(parkedRig.group);
    this._addBoxCollider(-14.28, -9.72, -6.12, -4.12);
  }

  _buildWalkableBus() {
    this._busRig = new WalkableGermanBus({
      destination: this.destination,
      texturesSink: this._textures
    });
    this._bus = this._busRig.group;
    this._bus.position.set(-46, 0, BUS_LANE_Z);
    this._streetGroup.add(this._bus);
  }

  _buildTransitBoulevardAndDestination(isDark) {
    const g = new THREE.Group();
    g.name = 'transit-and-destination';
    g.userData._newTree = true;
    this._streetGroup.add(g);

    const wallColors = ['#d9c39b', '#c8b898', '#cbd5e1', '#d4a585', '#b8c4cf'];
    const putzMats = wallColors.map((hex) => {
      const t = createPutzTexture(hex, 2, 2);
      this._textures.push(t);
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.88 });
    });
    const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.35 });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#fef9c3',
      emissive: '#fde047',
      emissiveIntensity: isDark ? 1.8 : 0.15
    });
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3520', roughness: 0.92 });
    const leafMat = new THREE.MeshStandardMaterial({ color: isDark ? '#1e4620' : '#3a7535', roughness: 0.86 });

    // Batched authentic German Altbau/Fachwerk boulevard rows along the bus route (cuts ~128 flat-box draw calls!)
    buildGermanBoulevardBuildingsV2(g, true);

    for (let i = 0; i < 8; i++) {
      const bx = 60 + i * 10.6;
      const lp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4.6, 8), poleMat);
      lp.position.set(bx, 2.44, 2.15);
      const lhead = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.5), bulbMat);
      lhead.position.set(bx, 4.68, 1.75);
      g.add(lp, lhead);

      const tr = new THREE.Group();
      tr.userData._newTree = true;
      tr.position.set(bx + 4.0, 0.14, -6.8);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.21, 2.3, 8), trunkMat);
      trunk.position.y = 1.15;
      const foliage = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 1), leafMat);
      foliage.position.y = 3.1;
      tr.add(trunk, foliage);
      g.add(tr);
    }

    const hbfPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 8), poleMat);
    hbfPole.position.set(84, 1.74, 3.2);
    const hbfTex = createShopSignTexture('H HAUPTBAHNHOF', 'Linie 42 • 18', '#facc15', '#0f172a', '#15803d');
    this._textures.push(hbfTex);
    const hbfBoard = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.46), new THREE.MeshBasicMaterial({ map: hbfTex, side: THREE.DoubleSide }));
    hbfBoard.position.set(84, 2.95, 3.2);
    g.add(hbfPole, hbfBoard);

    const isWork = this.destination === 'work';
    const concreteMat = new THREE.MeshStandardMaterial({ color: isWork ? '#cbd5e1' : '#e2e8f0', roughness: 0.72 });
    const accentSteel = new THREE.MeshStandardMaterial({ color: isWork ? '#0f172a' : '#1e3a8a', roughness: 0.4, metalness: 0.45 });
    const facadeGlass = new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.12, metalness: 0.55 });
    const lobbyWall = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.7 });
    const lobbyFloor = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.45 });
    const doorGlassMat = new THREE.MeshStandardMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.42,
      roughness: 0.08,
      metalness: 0.35
    });

    const hqW = 24;
    const hqH = 14.5;
    const hqD = 10;
    const hqLeft = new THREE.Mesh(new THREE.BoxGeometry(10.2, hqH, hqD), concreteMat);
    hqLeft.position.set(DEST_DOOR_X - 6.9, hqH / 2, 11.4);
    const hqRight = new THREE.Mesh(new THREE.BoxGeometry(10.2, hqH, hqD), concreteMat);
    hqRight.position.set(DEST_DOOR_X + 6.9, hqH / 2, 11.4);
    const hqUpper = new THREE.Mesh(new THREE.BoxGeometry(3.8, hqH - 3.0, hqD), concreteMat);
    hqUpper.position.set(DEST_DOOR_X, 3.0 + (hqH - 3.0) / 2, 11.4);
    g.add(hqLeft, hqRight, hqUpper);

    for (let fl = 1; fl <= 3; fl++) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(hqW - 1.2, 2.0, 0.14), facadeGlass);
      band.position.set(DEST_DOOR_X, 1.6 + fl * 3.2, 6.38);
      g.add(band);
    }

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.18, 2.4), accentSteel);
    canopy.position.set(DEST_DOOR_X, 3.15, 5.4);
    const signTex = createShopSignTexture(
      isWork ? 'TECHNOVA IT GmbH' : 'BERUFSSCHULE IT',
      isWork ? 'Software • Cloud • Ausbildung' : 'Fachinformatik & Technik',
      isWork ? '#0f172a' : '#1e3a8a',
      isWork ? '#38bdf8' : '#ffffff',
      isWork ? '#22d3ee' : '#facc15'
    );
    this._textures.push(signTex);
    const signBoard = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.35), new THREE.MeshBasicMaterial({ map: signTex }));
    signBoard.rotation.y = Math.PI;
    signBoard.position.set(DEST_DOOR_X, 4.1, 6.3);
    g.add(canopy, signBoard);

    const lobbyBack = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.2, 0.14), lobbyWall);
    lobbyBack.position.set(DEST_DOOR_X, 1.7, 9.6);
    const lobbyDeck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.14, 3.6), lobbyFloor);
    lobbyDeck.position.set(DEST_DOOR_X, 0.08, 7.9);
    const receptionDesk = new THREE.Mesh(new RoundedBoxGeometry(2.1, 1.0, 0.65, 2, 0.04), accentSteel);
    receptionDesk.position.set(DEST_DOOR_X, 0.65, 8.75);
    const lobbyLight = new THREE.PointLight('#e0f2fe', 1.4, 9);
    lobbyLight.position.set(DEST_DOOR_X, 2.7, 7.8);
    g.add(lobbyBack, lobbyDeck, receptionDesk, lobbyLight);

    const dFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.0, 0.2), accentSteel);
    dFrameL.position.set(DEST_DOOR_X - 1.55, 1.64, DEST_DOOR_Z);
    const dFrameR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.0, 0.2), accentSteel);
    dFrameR.position.set(DEST_DOOR_X + 1.55, 1.64, DEST_DOOR_Z);
    this._destDoorL = new THREE.Mesh(new THREE.BoxGeometry(1.42, 2.75, 0.06), doorGlassMat);
    this._destDoorL.position.set(DEST_DOOR_X - 0.72, 1.52, DEST_DOOR_Z);
    this._destDoorR = new THREE.Mesh(new THREE.BoxGeometry(1.42, 2.75, 0.06), doorGlassMat);
    this._destDoorR.position.set(DEST_DOOR_X + 0.72, 1.52, DEST_DOOR_Z);
    g.add(dFrameL, dFrameR, this._destDoorL, this._destDoorR);

    const dstPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 8), accentSteel);
    dstPole.position.set(DEST_BUS_STOP_X - 3.0, 1.74, 3.2);
    const dstSignTex = createShopSignTexture(
      isWork ? 'H TECHNOVA IT-PARK' : 'H BERUFSSCHULE IT',
      'Linie 42 · Endhaltestelle',
      '#facc15', '#0f172a', '#15803d'
    );
    this._textures.push(dstSignTex);
    const dstSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.85, 0.48),
      new THREE.MeshBasicMaterial({ map: dstSignTex, side: THREE.DoubleSide })
    );
    dstSign.position.set(DEST_BUS_STOP_X - 3.0, 2.95, 3.2);
    g.add(dstPole, dstSign);
    this._addCircleCollider(DEST_BUS_STOP_X - 3.0, 3.2, 0.25);

    [146, 174, 188].forEach((ox, idx) => {
      const fBody = new THREE.Mesh(new THREE.BoxGeometry(11.5, 11.5 + idx, 6.5), putzMats[(idx + 2) % putzMats.length]);
      fBody.position.set(ox, (11.5 + idx) / 2, -13.8);
      g.add(fBody);
    });
    const sideOffice = new THREE.Mesh(new THREE.BoxGeometry(14, 12.5, 8), concreteMat);
    sideOffice.position.set(182, 6.25, 10.6);
    g.add(sideOffice);

    const transitSpecs = [
      { type: 'sedan', color: EUROPEAN_PAINT_PALETTE.navy },
      { type: 'hatchback', color: EUROPEAN_PAINT_PALETTE.silver },
      { type: 'hatchback', color: EUROPEAN_PAINT_PALETTE.burgundy },
      { type: 'sedan', color: EUROPEAN_PAINT_PALETTE.anthracite }
    ];
    transitSpecs.forEach((sp, i) => {
      const rig = createEuropeanCarRig(sp.type, sp.color, {
        dynamicLights: false,
        includeBeam: false
      });
      const startX = 55 + i * 38;
      rig.group.position.set(startX, 0, -3.15);
      rig.group.rotation.y = Math.PI;
      g.add(rig.group);
      this._transitCars.push({ group: rig.group, rig, wheels: rig.wheels, x: startX, speed: 9.5 + (i % 2) * 2.2 });
    });
  }

  _bindControls() {
    const joyZone = this.root.querySelector('#gs-joy-zone');
    const joyKnob = this.root.querySelector('#gs-joy-knob');
    const canvasWrap = this.root.querySelector('#gs-canvas-wrap');

    const onJoyDown = (e) => {
      if (this.phase !== 'street' || this._homeDoorOpening || this._enteringDest) return;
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
        this._busYaw -= dx * 0.0042;
        this._busPitch = THREE.MathUtils.clamp(this._busPitch - dy * 0.0035, -0.45, 0.45);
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
      if (
        this._dialogueOpen ||
        this.phase === 'modal' ||
        document.querySelector('.ed-root') ||
        isFullScreenUIOverlayOpen(this.root)
      ) return;
      this._keys[e.code] = true;
      if (e.code === 'KeyE') {
        if (this._currentInteract) this._triggerInteract(this._currentInteract);
        else if (this._currentTalkNpc) this._openRecurringDialogue(this._currentTalkNpc);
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

    this.root.querySelector('#gs-interact-btn').addEventListener('click', () => {
      if (this._currentInteract) this._triggerInteract(this._currentInteract);
    });
    this.root.querySelector('#gs-talk-btn')?.addEventListener('click', () => {
      if (this._currentTalkNpc) this._openRecurringDialogue(this._currentTalkNpc);
    });

    this.root.querySelector('#gs-atm-close').addEventListener('click', () => {
      this.root.querySelector('#gs-atm-modal')?.classList.remove('open');
      this.phase = 'street';
      this._setHandsVisible(true);
    });

    this.root.querySelector('#gs-skip-ride').addEventListener('click', () => {
      if (this.phase !== 'busRide') return;
      this._busX = DEST_BUS_STOP_X - 4;
      this._bus.position.x = this._busX;
      this._stopRequested = true;
      const destName = this.destination === 'work' ? 'TechNova IT-Park' : 'Berufsschule IT';
      this._busRig.updateRouteDisplay('Ankunft', destName, 0.96, true);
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
          <strong>${String(p.name || 'Azubi').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')}</strong>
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
      `;
    }
    this.root.querySelector('#gs-atm-modal')?.classList.add('open');
  }

  _setInteractButton(found) {
    this._currentInteract = found;
    const btn = this.root?.querySelector('#gs-interact-btn');
    if (!btn) return;
    btn.classList.remove('danger', 'success');
    if (found) {
      btn.textContent = found.label;
      if (found.style === 'danger') btn.classList.add('danger');
      if (found.style === 'success') btn.classList.add('success');
      btn.classList.add('visible');
    } else {
      btn.classList.remove('visible');
    }
  }

  _checkInteractables() {
    if (this._homeDoorOpening || this._enteringDest || this._dialogueOpen) {
      this._scooter?.setBuyPromptVisible(false);
      this._delivery?.setStartPromptForShop(null);
      this._currentTalkNpc = null;
      this.root?.querySelector('#gs-talk-btn')?.classList.remove('visible');
      this._setInteractButton(null);
      return;
    }

    const p = this._playerPos;

    if (this.phase === 'busRide') {
      this._scooter?.setBuyPromptVisible(false);
      this._delivery?.setStartPromptForShop(null);
      this._currentTalkNpc = null;
      this.root?.querySelector('#gs-talk-btn')?.classList.remove('visible');
      if (this._busState === 'arrivedDest') {
        this._setInteractButton({
          id: 'standUpBus',
          style: 'success',
          label: this._tr('🚶 قم من المقعد وانزل من الباص', '🚶 Aufstehen & Aussteigen', '🚶 Stand Up & Exit Bus')
        });
        return;
      }
      if (this._busRig?.getInspectorState() === 'waiting' && !this._inspectorCleared) {
        this._setInteractButton({
          id: 'showInspectorTicket',
          style: 'success',
          label: this._tr('🎫 عرض Deutschlandticket للمفتّش', '🎫 Ticket dem Kontrolleur zeigen', '🎫 Show Ticket to Inspector')
        });
        return;
      }
      if (!this._stopRequested && this._busX >= 92) {
        this._setInteractButton({
          id: 'pressBusStop',
          style: 'danger',
          label: this._tr('🔴 اضغط زر STOP (Wagen hält)', '🔴 STOP drücken (Wagen hält)', '🔴 Press STOP Button')
        });
        return;
      }
      this._setInteractButton(null);
      return;
    }

    if (this._busRig && this._busRig.isPointInsideBus(p.x, p.z) && this._busState === 'boarding') {
      const scanWorldX = this._busX + 3.2;
      const scanWorldZ = BUS_LANE_Z + 0.48;
      if (!this._ticketScanned && Math.hypot(p.x - scanWorldX, p.z - scanWorldZ) < 1.85) {
        this._setInteractButton({
          id: 'busScan3D',
          style: 'success',
          label: this._tr('📲 مسح بطاقة Deutschlandticket', '📲 Deutschlandticket scannen', '📲 Scan Deutschlandticket')
        });
        return;
      }

      let nearSeat = null;
      let bestDist = 1.45;
      for (const s of this._busRig.getAvailableSeats()) {
        const sx = this._busX + s.lx;
        const sz = BUS_LANE_Z + s.lz;
        const d = Math.hypot(p.x - sx, p.z - sz);
        if (d < bestDist) {
          bestDist = d;
          nearSeat = s;
        }
      }
      if (nearSeat) {
        this._setInteractButton({
          id: 'sitBusSeat',
          seat: nearSeat,
          label: this._ticketScanned
            ? this._tr('💺 الجلوس على هذا المقعد', '💺 Auf diesem Platz sitzen', '💺 Sit in this Seat')
            : this._tr('📲 امسح البطاقة عند السائق أولاً', '📲 Erst Ticket vorne scannen', '📲 Scan Ticket at Front First')
        });
        return;
      }
      this._setInteractButton(null);
      return;
    }

    if (this._busState === 'arrivedDest') {
      const distDoor = Math.hypot(p.x - DEST_DOOR_X, p.z - DEST_DOOR_Z);
      if (distDoor < 3.2) {
        const lbl = this.destination === 'work'
          ? this._tr('🏢 دخول شركة TechNova IT', '🏢 TechNova IT betreten', '🏢 Enter TechNova IT')
          : this._tr('🏫 دخول المدرسة المهنية', '🏫 Berufsschule betreten', '🏫 Enter Berufsschule');
        this._setInteractButton({ id: 'enterDestination', style: 'success', label: lbl });
        return;
      }
      this._setInteractButton(null);
      return;
    }

    const isSunday = germanEconomySystem.isSunday();
    const unreadMailCount = mailboxSystem.getUnreadCount();

    const mailboxLabel = unreadMailCount > 0
      ? this._tr(
          `📬 تفقد صندوق البريد (${unreadMailCount} رسائل جديدة ✨)`,
          `📬 Briefkasten prüfen (${unreadMailCount} neue Briefe ✨)`,
          `📬 Check Mailbox (${unreadMailCount} new letters ✨)`
        )
      : this._tr('📬 تفقد صندوق البريد', '📬 Briefkasten prüfen', '📬 Check Mailbox');

    const edekaLabel = isSunday
      ? this._tr(
          '🚫 EDEKA مغلق (قانون Sonntagsruhe — الأحد عطلة)',
          '🚫 EDEKA geschlossen (Sonntagsruhe)',
          '🚫 EDEKA Closed (Sunday Law)'
        )
      : this._tr(
          '🛒 سوبرماركت EDEKA: وجبة وبقالة (-7 € + Pfand)',
          '🛒 EDEKA: Einkauf & Snack (-7 € + Pfand)',
          '🛒 EDEKA: Groceries (-7 € + Pfand)'
        );

    const spaetiLabel = isSunday
      ? this._tr(
          '🥤 Späti الأحد: مشروب وسناك (-2,40 € + Pfand)',
          '🥤 Späti: Sonntagspreis (-2,40 € + Pfand)',
          '🥤 Späti: Sunday snack (-2.40 € + Pfand)'
        )
      : this._tr(
          '🥤 Späti: مشروب بارد (-2 € + قنينة Pfand)',
          '🥤 Späti: Getränk (-2 € + Pfandflasche)',
          '🥤 Späti: Cold Drink (-2 € + Pfand)'
        );

    const isBakeryOpenSun = germanEconomySystem.isBakeryOpen();
    const nbRep = this._getNeighborhoodRep();
    const bakeryPreviewCost = this._getStreetSpotPrice('bakery', 4);
    const bakeryPriceStr = Number(bakeryPreviewCost || 0).toFixed(2).replace('.00', '');
    const bakeryTag = isFeatureEnabled('npcLifeLoopSystem') && npcLifeLoopSystem.hasPerk('bakeryStammgast')
      ? ' · Stammgast'
      : nbRep >= 65
        ? ' · جار عزيز'
        : nbRep < 35
          ? ' · معاملة فاترة'
          : '';
    const bakeryLabel = isSunday
      ? isBakeryOpenSun
        ? this._tr(`🥨 Bäckerei: فطور وبريتزل الأحد (-${bakeryPriceStr} €${bakeryTag})`, `🥨 Bäckerei: Sonntagsfrühstück (-${bakeryPriceStr} €)`, `🥨 Bakery: Sunday Morning Pretzel (-${bakeryPriceStr} €)`)
        : this._tr('🚫 Bäckerei مغلق (يفتح الأحد صباحاً فقط 07:00–12:00)', '🚫 Bäckerei geschlossen (Sonntags 07:00–12:00)', '🚫 Bakery closed (Sunday 07:00-12:00 only)')
      : this._tr(`🥨 قهوة + بريتزل (-${bakeryPriceStr} €${bakeryTag})`, `🥨 Kaffee + Brezel (-${bakeryPriceStr} €)`, `🥨 Coffee + Pretzel (-${bakeryPriceStr} €)`);

    const doenerPreviewCost = this._getStreetSpotPrice('doener', isSunday ? 7 : 6);
    const doenerPriceStr = Number(doenerPreviewCost || 0).toFixed(2).replace('.00', '');
    const doenerTag = isFeatureEnabled('npcLifeLoopSystem') && npcLifeLoopSystem.hasPerk('doenerVip')
      ? ' · VIP'
      : nbRep >= 65
        ? ' · جار عزيز'
        : nbRep < 35
          ? ' · بارد'
          : '';

    const sparkasseLabel = this._tr(
      '🏦 صراف Sparkasse (SEPA للفواتير وكشف SCHUFA)',
      '🏦 Sparkasse Geldautomat (SEPA & SCHUFA)',
      '🏦 Sparkasse ATM (SEPA & SCHUFA)'
    );

    const spots = [
      {
        id: 'homeDoor',
        x: -15.5, z: 5.4, r: 2.3,
        label: this._tr('🚪 افتح باب العمارة (رقم 14)', '🚪 Haustür Nr. 14 öffnen', '🚪 Open Building Door Nr. 14')
      },
      {
        id: 'mailbox',
        x: -16.8, z: 5.4, r: 1.9,
        label: mailboxLabel,
        style: unreadMailCount > 0 ? 'success' : undefined
      },
      {
        id: 'bakery',
        x: -5.2, z: 5.3, r: 2.6,
        label: bakeryLabel
      },
      {
        id: 'spaeti',
        x: -25.5, z: 5.3, r: 2.6,
        label: spaetiLabel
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
        label: this._tr(`🥙 دونر كباب Döner (-${doenerPriceStr} €${doenerTag})`, `🥙 Döner Kebab (-${doenerPriceStr} €)`, `🥙 Döner Kebab (-${doenerPriceStr} €)`)
      },
      {
        id: 'sparkasse',
        x: -19.8, z: -9.5, r: 2.8,
        label: sparkasseLabel,
        style: 'success'
      },
      {
        id: 'cafe',
        x: 0.6, z: -9.5, r: 2.7,
        label: this._tr('☕ مقهى Café: إسبريسو وكيك (-4,50 €)', '☕ Café am Markt: Espresso & Kuchen (-4,50 €)', '☕ Café: Espresso & Cake (-4.50 €)')
      },
      {
        id: 'edeka',
        x: 10.8, z: -9.5, r: 2.9,
        label: edekaLabel,
        style: isSunday ? undefined : 'success'
      }
    ];

    let found = this._delivery?.getActiveInteractSpot(p) || null;
    if (!found) {
      found = this._scooter?.getNearbyScooterSpot(p) || null;
    }
    this._scooter?.setBuyPromptVisible(Boolean(found && found.id === 'mountScooter'));

    if (!found) {
      for (const sp of spots) {
        if (Math.hypot(p.x - sp.x, p.z - sp.z) <= sp.r) {
          found = sp;
          break;
        }
      }
    }

    const nearDeliveryShopId = (found && (found.id === 'doener' || found.id === 'bakery' || found.id === 'cafe'))
      ? found.id
      : null;
    this._delivery?.setStartPromptForShop(nearDeliveryShopId);

    if (!found && this._busState === 'approaching' && Math.hypot(p.x - 11.2, p.z - 3.6) < 3.0) {
      found = {
        id: 'waitBusHint',
        label: this._tr('⏳ الباص 42 عم يقرب عالموقف...', '⏳ Bus 42 kommt gleich...', '⏳ Bus 42 is pulling in...')
      };
    }

    if (!found && !this._scooter?.isRiding() && this._pedestrians) {
      const npc = this._pedestrians.getNearbyNpc(p, 2.35);
      if (npc && !npc.isRecurring) {
        found = {
          id: 'npcGreet',
          npc,
          label: this._tr(`👋 تحية ${npc.name} (Hallo!)`, `👋 ${npc.name} grüßen`, `👋 Greet ${npc.name}`)
        };
      }
    }

    const talkBtn = this.root?.querySelector('#gs-talk-btn');
    let talkNpc = null;
    if (!this._scooter?.isRiding() && this._pedestrians && this.phase === 'street') {
      talkNpc = this._pedestrians.getNearbyRecurringNpc(p, 2.65);
    }
    this._currentTalkNpc = talkNpc;
    if (talkBtn) {
      if (talkNpc) {
        const lbl = this._tr(`💬 تحدّث مع ${talkNpc.name}`, `💬 Mit ${talkNpc.name} sprechen`, `💬 Talk to ${talkNpc.name}`);
        if (talkBtn.textContent !== lbl) talkBtn.textContent = lbl;
        talkBtn.classList.add('visible');
      } else {
        talkBtn.classList.remove('visible');
      }
    }

    const nextSpotId = found?.id || null;
    if (nextSpotId !== this._lastHintSpotId) {
      this._lastHintSpotId = nextSpotId;
      if (nextSpotId) {
        this._maybeShowOpportunityHintForSpot(nextSpotId, false);
      }
    }

    this._setInteractButton(found);
  }

  _beginSeated3DBusRide(seat) {
    this._seatedSeat = seat;
    this.phase = 'busRide';
    this._busState = 'driving';
    this._joyVec = { x: 0, y: 0 };
    this._busYaw = -Math.PI * 0.5 + (seat.lz > 0 ? 0.35 : -0.35);
    this._busPitch = -0.04;

    this.root.querySelector('#gs-joy-zone').style.display = 'none';
    this.root.querySelector('#gs-skip-ride')?.classList.add('show');
    this._setHandsVisible(false);

    this._busRig.setDoors(false, false);
    this._sfx('door');
    this._setEngineSound(true, 1);

    const destName = this.destination === 'work' ? 'TechNova IT-Park' : 'Berufsschule IT';
    this._busRig.updateRouteDisplay('Lindenstraße', 'Hauptbahnhof', 0.12, false);
    this._setObjective(this._tr(`🚌 على متن الباص 42 — متجه إلى ${destName}`, `🚌 Im Bus 42 — Richtung ${destName}`, `🚌 On Bus 42 — Heading to ${destName}`));
    this._toast(this._tr('🚌 السائق: "Bitte festhalten, es geht los!"', '🚌 Fahrer: "Bitte festhalten, es geht los!"', '🚌 Driver: "Hold on, departing!"'));
  }

  _standUpFromBus() {
    if (!this._seatedSeat) return;
    const seat = this._seatedSeat;
    this._seatedSeat = null;
    this.phase = 'street';

    this._playerPos.set(this._busX + seat.lx, 1.65 + 0.34, BUS_LANE_Z);
    this._groundY = 0.34;
    this._yaw = Math.PI;
    this._pitch = -0.05;

    this.root.querySelector('#gs-joy-zone').style.display = 'flex';
    this.root.querySelector('#gs-skip-ride')?.classList.remove('show');
    this._setHandsVisible(true);
    this._setEngineSound(false, 0);

    const destLabel = this.destination === 'work'
      ? this._tr('شركة \u2066TechNova IT\u2069', 'TechNova IT', 'TechNova IT')
      : this._tr('المدرسة المهنية', 'Berufsschule IT', 'Vocational School');
    this._setObjective(this._tr(`🚶 انزل من الباص وامشِ لمدخل ${destLabel}`, `🚶 Aussteigen & zu ${destLabel} gehen`, `🚶 Exit bus & walk to ${destLabel}`));
  }

  _fadeSwap(fn, durationMs = 300) {
    if (typeof document === 'undefined' || !document.body) {
      fn?.();
      return;
    }
    const veil = document.createElement('div');
    veil.style.cssText = `
      position: fixed; inset: 0; z-index: 9999;
      background: #0b0e13; opacity: 0; pointer-events: none;
      transition: opacity ${durationMs}ms ease;
    `;
    document.body.appendChild(veil);
    requestAnimationFrame(() => { veil.style.opacity = '1'; });
    setTimeout(() => {
      try { fn?.(); } finally {
        veil.style.opacity = '0';
        setTimeout(() => veil.remove(), durationMs + 40);
      }
    }, durationMs);
  }

  _enterDestinationBuilding() {
    if (this._enteringDest) return;
    this._enteringDest = true;
    this._joyVec = { x: 0, y: 0 };
    this._scooter?.dismount({ playerPos: this._playerPos, yaw: this._yaw, silent: true });
    this._delivery?.stopShift();
    this._sfx('door');
    timeSystem.advanceMinutes(22);

    const destName = this.destination === 'work' ? 'TechNova IT GmbH' : 'Berufsschule IT';
    this._toast(this._tr(`🚪 جاري الدخول إلى ${destName}...`, `🚪 Betrete ${destName}...`, `🚪 Entering ${destName}...`));

    this._fadeSwap(() => {
      if (!this._active) return;
      const dest = this.destination;
      this.destroy();
      this.onArrive(dest);
    }, 300);
  }

  _getNeighborhoodRep() {
    if (!isFeatureEnabled('worldMemorySystem')) return 56;
    try {
      return Number(worldMemorySystem.getCircleScore?.('neighborhood') ?? 56);
    } catch {
      return 56;
    }
  }

  _getStreetSpotPrice(spotId, basePrice) {
    const base = Number(basePrice) || 0;
    if (!isFeatureEnabled('worldMemorySystem') && !isFeatureEnabled('npcLifeLoopSystem')) return base;
    const nbRep = this._getNeighborhoodRep();
    if (spotId === 'bakery') {
      if (isFeatureEnabled('npcLifeLoopSystem') && npcLifeLoopSystem.hasPerk?.('bakeryStammgast')) {
        return Math.round(npcLifeLoopSystem.getBakeryPrice(base) * 100) / 100;
      }
      if (nbRep >= 65) return Math.max(2, Math.round((base - 0.5) * 100) / 100);
      if (nbRep < 35) return Math.round((base + 0.5) * 100) / 100;
      return base;
    }
    if (spotId === 'doener') {
      if (isFeatureEnabled('npcLifeLoopSystem') && npcLifeLoopSystem.hasPerk?.('doenerVip')) {
        return Math.round(npcLifeLoopSystem.getDoenerPrice(base) * 100) / 100;
      }
      if (nbRep >= 65) return Math.max(4, Math.round((base - 0.5) * 100) / 100);
      if (nbRep < 35) return Math.round((base + 0.5) * 100) / 100;
      return base;
    }
    return base;
  }

  _maybeShowOpportunityHintForSpot(spotId, force = false) {
    if (!spotId || !isFeatureEnabled('opportunityWindowSystem')) return null;
    try {
      const curDay = Math.max(1, Number(gameState.state.time?.day) || 1);
      const list = opportunityWindowSystem.getActiveOpportunities?.() || [];
      if (!list.length) return null;

      for (let i = 0; i < list.length; i++) {
        const opp = list[i];
        if (!opp) continue;
        const expiresDay = Number(opp.expiresDay) || curDay;
        if (expiresDay > curDay) continue; // Only same-day expiring opportunities

        let matches = false;
        const arch = opp.archetype;
        if (arch === 'social_invite' && spotId === 'cafe') matches = true;
        else if (arch === 'azubi_meetup' && (spotId === 'cafe' || spotId === 'waitBusHint')) matches = true;
        else if (arch === 'flohmarkt_bargain' && (spotId === 'edeka' || spotId === 'spaeti')) matches = true;
        else if (arch === 'it_rescue' && (spotId === 'sparkasse' || spotId === 'waitBusHint' || spotId === 'homeDoor')) matches = true;
        else if (arch === 'vitamin_b_favor') {
          if (opp.actorId === 'frau_mueller' && spotId === 'bakery') matches = true;
          else if (opp.actorId === 'usta_mehmet' && spotId === 'doener') matches = true;
          else if (opp.actorId === 'herr_becker' && (spotId === 'homeDoor' || spotId === 'mailbox')) matches = true;
        } else if (arch === 'seasonal_special' && (spotId === 'bakery' || spotId === 'doener' || spotId === 'cafe')) {
          matches = true;
        }

        if (!matches) continue;
        const key = `${opp.id}_${spotId}`;
        if (!force && this._shownOppHints?.has(key)) return opp;
        this._shownOppHints?.add(key);
        this._toast(this._tr(
          `⏳ فرصة تنتهي اليوم مرتبطة بهذا المكان: ${opp.icon || '✨'} ${opp.titleAr} (من الهاتف ← البوصلة)`,
          `⏳ Heute endet hier eine Chance: ${opp.icon || '✨'} ${opp.titleDe || opp.titleAr}`,
          `⏳ Opportunity expiring today near here: ${opp.icon || '✨'} ${opp.titleDe || opp.titleAr}`
        ));
        return opp;
      }
    } catch {
      return null;
    }
    return null;
  }

  _updateOpportunityMarker() {
    if (!this._streetGroup) return;
    if (!isFeatureEnabled('opportunityWindowSystem')) {
      if (this._oppMarker) this._oppMarker.visible = false;
      return;
    }
    let targetPos = null;
    try {
      const list = opportunityWindowSystem.getActiveOpportunities?.() || [];
      const VENUE_COORDS = {
        homeDoor: [-15.5, 3.55, 5.4],
        mailbox: [-16.8, 3.25, 5.4],
        bakery: [-5.2, 3.65, 5.3],
        spaeti: [-25.5, 3.65, 5.3],
        doener: [19.2, 3.65, 5.3],
        sparkasse: [-19.8, 3.65, -9.5],
        cafe: [0.6, 3.65, -9.5],
        edeka: [10.8, 3.65, -9.5]
      };
      for (let i = 0; i < list.length; i++) {
        const opp = list[i];
        if (!opp) continue;
        const arch = opp.archetype;
        let spotId = null;
        if (arch === 'social_invite' || arch === 'azubi_meetup') spotId = 'cafe';
        else if (arch === 'flohmarkt_bargain') spotId = 'edeka';
        else if (arch === 'it_rescue') spotId = 'sparkasse';
        else if (arch === 'vitamin_b_favor') {
          if (opp.actorId === 'frau_mueller') spotId = 'bakery';
          else if (opp.actorId === 'usta_mehmet') spotId = 'doener';
          else if (opp.actorId === 'herr_becker') spotId = 'homeDoor';
        } else if (arch === 'seasonal_special') spotId = 'bakery';
        if (spotId && VENUE_COORDS[spotId]) {
          targetPos = VENUE_COORDS[spotId];
          break;
        }
      }
    } catch {
      targetPos = null;
    }

    if (!targetPos) {
      if (this._oppMarker) this._oppMarker.visible = false;
      return;
    }

    if (!this._oppMarker) {
      const grp = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: '#facc15', side: THREE.DoubleSide });
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), mat);
      gem.scale.set(0.85, 1.25, 0.85);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.08), mat);
      bar.position.y = -0.5;
      grp.add(gem, bar);
      grp.frustumCulled = true;
      this._oppMarker = grp;
      this._streetGroup.add(grp);
    }

    this._oppMarker.position.set(targetPos[0], targetPos[1], targetPos[2]);
    this._oppMarker.visible = true;
  }

  _openRecurringDialogue(npc) {
    if (!npc || !npc.isRecurring || !npc.charId || this._dialogueOpen || !this._dialogueUI) return;
    if (this._homeDoorOpening || this._enteringDest || this.phase !== 'street') return;
    const clock = getScheduleClockSnapshot();
    const rain = this._scene?.userData?._weatherParams?.rain || 0;
    const day = Math.max(1, Math.floor(Number(gameState.state?.time?.day) || 1));
    const memory = getEncounterRecord(npc.charId);
    const dialogue = buildCharacterDialogue(npc.charId, {
      sceneId: 'street',
      slotKey: npc.slotKey,
      dow: clock.dow,
      hour: clock.hour,
      rain,
      day,
      lang: this._lang(),
      memory
    });
    if (!dialogue) return;

    this._dialogueOpen = true;
    this._activeDialogueCharId = npc.charId;
    this.phase = 'dialogue';
    this._joyVec = { x: 0, y: 0 };
    this._currentTalkNpc = null;
    this._setInteractButton(null);
    this.root?.querySelector('#gs-talk-btn')?.classList.remove('visible');
    this._pedestrians?.lockNpc?.(npc.charId);
    this._sfx('greet');
    recordEncounterOpen(npc.charId, { day, openingId: dialogue.openingId });

    this._dialogueUI.open(dialogue, {
      onChoice: (ch) => {
        if (ch?.topicKey) recordEncounterTopic(npc.charId, ch.topicKey);
      },
      onClose: () => {
        const prevId = this._activeDialogueCharId;
        this._dialogueOpen = false;
        this._activeDialogueCharId = null;
        if (this.phase === 'dialogue') this.phase = 'street';
        if (prevId) this._pedestrians?.releaseInteraction?.(prevId);
      }
    });
  }

  _triggerInteract(target) {
    if (this._homeDoorOpening || this._enteringDest || this._dialogueOpen || !target) return;
    const id = target.id;
    const n = gameState.state.player.needs;

    if (id === 'mountScooter') {
      this._scooter?.mount(target.scooterIndex, this._playerPos);
      return;
    }

    if (id === 'deliveryPickup') {
      this._delivery?.handlePickup();
      return;
    }

    if (id === 'deliveryDropoff') {
      this._delivery?.handleDropoff();
      return;
    }

    if (id === 'busScan3D') {
      this._scooter?.dismount({ playerPos: this._playerPos, yaw: this._yaw, silent: true });
      this._ticketScanned = true;
      this._busRig.setTicketScanned(true);
      this._sfx('scan');
      this._setObjective(this._tr('💺 امشِ بالممر واختر مقعداً فارغاً للجلوس', '💺 Such dir einen freien Sitzplatz', '💺 Walk down the aisle & pick an empty seat'));
      this._toast(this._tr('✅ السائق: "Guten Morgen! التذكرة صالحة، تفضل اجلس"', '✅ Fahrer: "Guten Morgen! Gültig, bitte Platz nehmen!"', '✅ Driver: "Valid ticket! Have a seat!"'));
      return;
    }

    if (id === 'sitBusSeat') {
      if (!this._ticketScanned) {
        this._sfx('warn');
        this._toast(this._tr('📲 امسح بطاقة Deutschlandticket على الجهاز بجانب السائق أولاً!', '📲 Bitte erst vorne das Ticket scannen!', '📲 Please scan your ticket at the front scanner first!'));
        return;
      }
      this._beginSeated3DBusRide(target.seat);
      return;
    }

    if (id === 'showInspectorTicket') {
      this._inspectorCleared = true;
      this._sfx('scan');
      this._busRig.finishInspectorWalk();
      const meta = (gameState.state.meta = gameState.state.meta || {});
      const career = (gameState.state.career = gameState.state.career || {});
      career.xp = Math.max(Number(career.xp) || 0, Number(meta.ausbildungXp) || 0) + 10;
      meta.ausbildungXp = career.xp;
      if (n) n.mood = Math.min(100, (n.mood || 70) + 6);
      this._toast(this._tr('✅ المفتّش: "Danke! Alles in Ordnung!" (+10 XP)', '✅ Kontrolleur: "Danke, gute Weiterfahrt!" (+10 XP)', '✅ Inspector: "All good, thanks!" (+10 XP)'));
      return;
    }

    if (id === 'pressBusStop') {
      this._stopRequested = true;
      this._sfx('stop');
      const destName = this.destination === 'work' ? 'TechNova IT-Park' : 'Berufsschule IT';
      this._busRig.updateRouteDisplay('Nächster Halt', destName, 0.85, true);
      this._toast(this._tr('🔔 WAGEN HÄLT — الباص رح يوقف بالمحطة القادمة!', '🔔 WAGEN HÄLT — Bus hält an der nächsten Haltestelle!', '🔔 STOP requested — Bus stopping ahead!'));
      return;
    }

    if (id === 'standUpBus') {
      this._standUpFromBus();
      return;
    }

    if (id === 'enterDestination') {
      this._enterDestinationBuilding();
      return;
    }

    if (id === 'waitBusHint') {
      this._busX = Math.max(this._busX, 2);
      this._toast(this._tr('🚌 الباص 42 عم يقرب! اول ما ينفتح الباب اطلع لجوا', '🚌 Bus 42 kommt! Steig einfach ein!', '🚌 Bus 42 is pulling in — walk right in!'));
      return;
    }

    if (id === 'homeDoor') {
      this._scooter?.dismount({ playerPos: this._playerPos, yaw: this._yaw, silent: true });
      this._delivery?.stopShift();
      this._homeDoorOpening = true;
      this._homeDoorTarget = 1.25;
      this._sfx('door');
      const nbRepHome = this._getNeighborhoodRep();
      const hasBeckerAlly = isFeatureEnabled('npcLifeLoopSystem') && npcLifeLoopSystem.hasPerk?.('beckerAlly');
      if (hasBeckerAlly || nbRepHome >= 65) {
        this._toast(this._tr('🚪 أهلاً بعودتك! Herr Becker يحيّيك بابتسامة دافئة عند مدخل Nr. 14', '🚪 Willkommen zurück! Herr Becker grüßt freundlich an Nr. 14', '🚪 Welcome back! Herr Becker greets you warmly at Nr. 14'));
      } else if (nbRepHome < 35) {
        this._toast(this._tr('🚪 تدخل Nr. 14 بصمت… نظرات الجيران لا تزال باردة نحوك', '🚪 Stille im Hausflur Nr. 14 — spürbar kühle Stimmung', '🚪 Entering Nr. 14 quietly — neighbors seem distant'));
      } else {
        this._toast(this._tr('🚪 جاري فتح باب العمارة (Nr. 14)...', '🚪 Haustür Nr. 14 wird geöffnet...', '🚪 Opening Building Nr. 14 door...'));
      }
      this._fadeSwap(() => {
        if (!this._active) return;
        this.destroy();
        this.onReturnHome();
      }, 300);
      return;
    }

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
      if (target.npc.isRecurring) {
        this._openRecurringDialogue(target.npc);
        return;
      }
      this._pedestrians.markInteracting?.(target.npc, 4.5);
      const hour = timeSystem.getNormalizedDayTime() * 24;
      const rain = this._scene?.userData?._weatherParams?.rain || 0;
      const baseLine = this._pedestrians.getGreetingLine(target.npc, { hour, rain, lang: this._lang() });
      let line = baseLine;
      const topRumor = isFeatureEnabled('worldMemorySystem') ? worldMemorySystem.getTopRumorForContext?.('neighborhood') : null;
      if (topRumor?.summaryAr && !this._shownOppHints?.has(`rumor_${topRumor.id}`)) {
        this._shownOppHints?.add(`rumor_${topRumor.id}`);
        line = this._tr(
          `${baseLine} — بالمناسبة: ${topRumor.summaryAr}`,
          topRumor.summaryDe ? `${baseLine} — ${topRumor.summaryDe}` : baseLine,
          baseLine
        );
      }
      this._sfx('greet');
      if (!target.npc.greeted) {
        target.npc.greeted = true;
        if (n) n.mood = Math.min(100, (n.mood || 70) + 4);
      }
      this._toast(line);
      return;
    }

    if (id === 'sparkasse') {
      audioAndPhone.openSparkasseApp();
      return;
    }

    if (id === 'mailbox') {
      mailboxSystem.openLetterViewerModal();
      return;
    } else if (id === 'bakery') {
      this._maybeShowOpportunityHintForSpot('bakery', false);
      if (isFeatureEnabled('npcLifeLoopSystem') && npcLifeLoopSystem.isBakeryEarlyClosed()) {
        this._sfx('warn');
        this._toast(this._tr('🚪 Bäckerei مغلق باكراً اليوم — لافتة على الباب: "Ofen defekt". تفقد رسائل Frau Müller.', '🚪 Bäckerei heute früher zu — Ofen defekt.', '🚪 Bakery closed early today — oven issue.'));
        npcLifeLoopSystem.maybeShowStreetClue();
        return;
      }
      if (germanEconomySystem.isSunday() && !germanEconomySystem.isBakeryOpen()) {
        this._sfx('warn');
        this._toast(this._tr('🚫 مخبز Bäckerei مغلق الآن (يفتح الأحد صباحاً فقط 07:00–12:00)', '🚫 Bäckerei sonntags nur 07:00–12:00 geöffnet', '🚫 Bakery is closed (Sunday morning 07:00–12:00 only)'));
        return;
      }
      if (this._boughtCoffee) {
        this._toast(this._tr('☕ اشتريت فطورك الصباحي بالفعل!', '☕ Du hast schon gefrühstückt!', '☕ Already grabbed breakfast!'));
        return;
      }
      const nbRepBak = this._getNeighborhoodRep();
      const isStammgast = isFeatureEnabled('npcLifeLoopSystem') && npcLifeLoopSystem.hasPerk?.('bakeryStammgast');
      const bakeryCost = this._getStreetSpotPrice('bakery', 4);
      const bakeryCostStr = Number(bakeryCost || 0).toFixed(2).replace('.00', '');
      if (Number(gameState.state.player?.money || 0) < bakeryCost) {
        this._sfx('warn');
        this._toast(this._tr(`💸 رصيدك لا يكفي (تحتاج ${bakeryCostStr} €)`, `💸 Nicht genug Geld (${bakeryCostStr} €)`, `💸 Not enough money (${bakeryCostStr} €)`));
        return;
      }
      this._boughtCoffee = true;
      if (gameState.state.meta?.streetDailyPurchases) gameState.state.meta.streetDailyPurchases.coffee = true;
      gameState.state.player.money = Math.round((Number(gameState.state.player.money || 0) - bakeryCost) * 100) / 100;
      if (n) {
        n.hunger = Math.min(100, (n.hunger || 50) + (isStammgast || nbRepBak >= 65 ? 25 : 22));
        n.energy = Math.min(100, (n.energy || 50) + 15);
        n.mood = Math.min(100, (n.mood || 60) + (isStammgast || nbRepBak >= 65 ? 14 : nbRepBak < 35 ? 6 : 10));
      }
      if ((isStammgast || nbRepBak >= 65) && isFeatureEnabled('innerLifeSystem')) {
        innerLifeSystem.relieveCognitiveDebt(3, 'bakery_warmth');
      }
      this._sfx('buy');
      eventBus.emit('world:bakeryBought');
      this._updateHudStats();
      if (isStammgast) {
        this._toast(this._tr(`🥨 أهلاً يا Stammgast! Frau Müller تبتسم لك وتقدّم خصمك الدائم (-${bakeryCostStr} € · راحة ذهنية)`, `🥨 Stammgast-Rabatt bei Frau Müller! (-${bakeryCostStr} €)`, `🥨 Warm Stammgast welcome from Frau Müller! (-${bakeryCostStr} €)`));
      } else if (nbRepBak >= 65) {
        this._toast(this._tr(`🥨 صباح الخير يا جار! Frau Müller تخصم لك بودّ (-${bakeryCostStr} € · +راحة)`, `🥨 Nachbarschafts-Rabatt bei Frau Müller! (-${bakeryCostStr} €)`, `🥨 Friendly neighbor discount! (-${bakeryCostStr} €)`));
      } else if (nbRepBak < 35) {
        this._toast(this._tr(`🥨 Frau Müller تسلّمك الطلب ببرود وبلا ابتسامة… (-${bakeryCostStr} €)`, `🥨 Kühle Stimmung bei der Bäckerei… (-${bakeryCostStr} €)`, `🥨 Chilly service at the bakery… (-${bakeryCostStr} €)`));
      } else {
        this._toast(this._tr(`🥨☕ صحة! (+طاقة +شبع · -${bakeryCostStr} €)`, `🥨☕ Guten Appetit! (+Energie -${bakeryCostStr} €)`, `🥨☕ Enjoy! (+Energy -${bakeryCostStr} €)`));
      }
    } else if (id === 'spaeti') {
      const isSun = germanEconomySystem.isSunday();
      const price = isSun ? 2.4 : 2.0;
      if (gameState.state.player.money < price) {
        this._sfx('warn');
        this._toast(this._tr(`💸 رصيدك لا يكفي (تحتاج ${price.toFixed(2)} €)`, `💸 Nicht genug Geld (${price.toFixed(2)} €)`, `💸 Not enough money (${price.toFixed(2)} €)`));
        return;
      }
      gameState.state.player.money = Math.round((gameState.state.player.money - price) * 100) / 100;
      if (n) {
        n.energy = Math.min(100, (n.energy || 50) + 14);
        n.hunger = Math.min(100, (n.hunger || 50) + 20);
        n.mood = Math.min(100, (n.mood || 60) + 8);
      }
      this._addEmptyPfandBottle(1);
      if (isSun && getFridgeMeals() === 0) {
        addFridgeMeals(1);
      }
      this._sfx('buy');
      this._updateHudStats();
      const sunNote = isSun ? ' (بديل الأحد: +1 وجبة خفيفة للثلاجة)' : '';
      this._toast(this._tr(`🥤 انتعاش من Späti! (-${price.toFixed(2)} € + Pfand)${sunNote}`, `🥤 Späti-Snack! (-${price.toFixed(2)} € + Pfand)`, `🥤 Späti Snack! (-${price.toFixed(2)} € + Pfand)`));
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
      if (gameState.state.meta?.streetDailyPurchases) gameState.state.meta.streetDailyPurchases.med = true;
      gameState.state.player.money -= 5;
      if (n) {
        n.stress = Math.max(0, (n.stress || 20) - 22);
        n.energy = Math.min(100, (n.energy || 50) + 18);
        n.focus = Math.min(100, (n.focus || 60) + 15);
      }
      this._sfx('buy');
      this._updateHudStats();
      this._toast(this._tr('💊 صحة وعافية! (-توتر +تركيز · -5 €)', '💊 Gute Besserung! (-Stress +Fokus)', '💊 Feeling better! (-Stress +Focus)'));
    } else if (id === 'doener') {
      const isSun = germanEconomySystem.isSunday();
      const nbRepDon = this._getNeighborhoodRep();
      const isVip = isFeatureEnabled('npcLifeLoopSystem') && npcLifeLoopSystem.hasPerk?.('doenerVip');
      const doenerPrice = this._getStreetSpotPrice('doener', isSun ? 7 : 6);
      const doenerPriceStr = Number(doenerPrice || 0).toFixed(2).replace('.00', '');
      if (this._boughtDoener) {
        this._toast(this._tr('🥙 أكلت دونر اليوم — صحتين!', '🥙 Du hast heute schon Döner gegessen!', '🥙 Already had Döner today!'));
        return;
      }
      if (Number(gameState.state.player?.money || 0) < doenerPrice) {
        this._sfx('warn');
        this._toast(this._tr(`💸 رصيدك لا يكفي (تحتاج ${doenerPriceStr} €)`, `💸 Nicht genug Geld (${doenerPriceStr} €)`, `💸 Not enough money (${doenerPriceStr} €)`));
        return;
      }
      this._boughtDoener = true;
      if (gameState.state.meta?.streetDailyPurchases) gameState.state.meta.streetDailyPurchases.doener = true;
      gameState.state.player.money = Math.round((Number(gameState.state.player.money || 0) - doenerPrice) * 100) / 100;
      if (n) {
        n.hunger = Math.min(100, (n.hunger || 40) + (isVip || nbRepDon >= 65 ? 44 : 40));
        n.mood = Math.min(100, (n.mood || 60) + (isVip || nbRepDon >= 65 ? 18 : nbRepDon < 35 ? 9 : 14));
        n.stress = Math.max(0, (n.stress || 20) - (isVip || nbRepDon >= 65 ? 12 : 8));
      }
      if ((isVip || nbRepDon >= 65) && isFeatureEnabled('innerLifeSystem')) {
        innerLifeSystem.relieveCognitiveDebt(3, 'doener_warmth');
      }
      this._sfx('buy');
      eventBus.emit('world:doenerBought');
      this._updateHudStats();
      if (isVip) {
        this._toast(this._tr(`🥙 "أهلاً يا وحش الـ IT!" Usta Mehmet يضاعف الصوص مع خصمك الدائم VIP (-${doenerPriceStr} €)`, `🥙 VIP-Döner bei Usta Mehmet! (-${doenerPriceStr} €)`, `🥙 VIP welcome from Usta Mehmet! (-${doenerPriceStr} €)`));
      } else if (nbRepDon >= 65) {
        this._toast(this._tr(`🥙 "أهلاً يا جارنا الغالي!" خصم محبة من Usta Mehmet (-${doenerPriceStr} € · +راحة)`, `🥙 Nachbarschafts-Preis bei Usta Mehmet! (-${doenerPriceStr} €)`, `🥙 Warm neighbor discount at Döner! (-${doenerPriceStr} €)`));
      } else if (nbRepDon < 35) {
        this._toast(this._tr(`🥙 Usta Mehmet يناولك الطلب باقتضاب وبرود… (-${doenerPriceStr} €)`, `🥙 Kühle Bedienung bei Usta Mehmet… (-${doenerPriceStr} €)`, `🥙 Cold tone at the Döner counter… (-${doenerPriceStr} €)`));
      } else {
        this._toast(this._tr(`🥙 أطيب دونر بألمانيا! (+شبع +مزاج · -${doenerPriceStr} €)`, `🥙 Lecker Döner! (+Satt +Laune · -${doenerPriceStr} €)`, `🥙 Best Döner in town! (+Hunger +Mood)`));
      }
      if (isFeatureEnabled('npcLifeLoopSystem')) npcLifeLoopSystem.maybeShowStreetClue();
    } else if (id === 'cafe') {
      this._maybeShowOpportunityHintForSpot('cafe', false);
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
      if (gameState.state.meta?.streetDailyPurchases) gameState.state.meta.streetDailyPurchases.cafe = true;
      gameState.state.player.money = Math.round((gameState.state.player.money - 4.5) * 100) / 100;
      if (n) {
        n.energy = Math.min(100, (n.energy || 50) + 25);
        n.focus = Math.min(100, (n.focus || 60) + 18);
        n.mood = Math.min(100, (n.mood || 60) + 12);
      }
      eventBus.emit('innerLife:calmBreak', { relief: 14, reason: 'cafe_pause' });
      this._sfx('buy');
      this._updateHudStats();
      this._toast(this._tr('☕🍰 إسبريسو وكيك رائع! (+طاقة +صفاء ذهني · -4,50 €)', '☕🍰 Perfekter Espresso! (+Energie +Fokus)', '☕🍰 Great espresso & cake! (+Energy +Focus)'));
    } else if (id === 'edeka') {
      if (germanEconomySystem.isSunday()) {
        this._sfx('warn');
        this._toast(this._tr(
          '🚫 Sonntagsruhe — EDEKA مغلق يوم الأحد. يمكنك الشراء من Späti أو Döner',
          '🚫 Sonntagsruhe — EDEKA ist sonntags geschlossen. Späti oder Döner nutzen',
          '🚫 Sonntagsruhe — EDEKA is closed on Sundays. Try Späti or Döner'
        ));
        return;
      }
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
      if (gameState.state.meta?.streetDailyPurchases) gameState.state.meta.streetDailyPurchases.edeka = true;
      gameState.state.player.money -= 7;
      if (n) {
        n.hunger = Math.min(100, (n.hunger || 40) + 42);
        n.energy = Math.min(100, (n.energy || 50) + 12);
        n.mood = Math.min(100, (n.mood || 60) + 8);
      }
      this._addEmptyPfandBottle(1);
      this._sfx('buy');
      this._updateHudStats();
      this._toast(this._tr('🛒 مشتريات EDEKA! (+شبع +قنينة Pfand · -7 €)', '🛒 EDEKA Einkauf erledigt! (+Satt +1 Pfand)', '🛒 EDEKA groceries done! (+Hunger +1 Pfand)'));
    }
  }

  _initSeasonParticles(profile) {
    const MAX_COUNT = 140;
    const pos = new Float32Array(MAX_COUNT * 3);
    const meta = new Float32Array(MAX_COUNT * 2); // speedMul, phase
    for (let i = 0; i < MAX_COUNT; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 44;
      pos[i * 3 + 1] = 1 + Math.random() * 14;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 28;
      meta[i * 2] = 0.75 + Math.random() * 0.65;
      meta[i * 2 + 1] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: profile?.particles?.color || '#ffffff',
      size: profile?.particles?.size || 0.22,
      transparent: true,
      opacity: profile?.particles?.opacity ?? 0.8,
      depthWrite: false,
      sizeAttenuation: true
    });

    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 2;

    this._seasonParticles = pts;
    this._seasonParticleGeo = geo;
    this._seasonParticleMat = mat;
    this._seasonParticlePos = pos;
    this._seasonParticleMeta = meta;
    this._seasonParticleCfg = profile?.particles || { mode: 'none', count: 0, fallSpeed: 0, driftAmp: 0 };
    this._configureSeasonParticles(this._seasonParticleCfg);
    this._scene.add(pts);
  }

  _configureSeasonParticles(cfg) {
    if (!this._seasonParticles || !this._seasonParticleGeo || !this._seasonParticleMat) return;
    this._seasonParticleCfg = cfg || { mode: 'none', count: 0, fallSpeed: 0, driftAmp: 0 };
    const count = Math.max(0, Math.min(140, cfg?.count || 0));
    if (cfg?.mode === 'none' || count === 0) {
      this._seasonParticles.visible = false;
      this._seasonParticleGeo.setDrawRange(0, 0);
      return;
    }
    this._seasonParticleMat.color.set(cfg.color || '#ffffff');
    this._seasonParticleMat.size = cfg.size || 0.22;
    this._seasonParticleMat.opacity = cfg.opacity ?? 0.8;
    this._seasonParticleGeo.setDrawRange(0, count);
    this._seasonParticles.visible = true;
  }

  _updateSeasonParticles(dt) {
    const pts = this._seasonParticles;
    const cfg = this._seasonParticleCfg;
    if (!pts || !pts.visible || !cfg || cfg.mode === 'none') return;

    const count = Math.max(0, Math.min(140, cfg.count || 0));
    if (count === 0) return;

    const pos = this._seasonParticlePos;
    const meta = this._seasonParticleMeta;
    const fall = (cfg.fallSpeed || 0.8) * dt;
    const drift = cfg.driftAmp || 0.6;
    const t = (this._seasonTime = (this._seasonTime || 0) + dt);
    const camX = this._camera ? this._camera.position.x : 0;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const spd = meta[i * 2];
      const ph = meta[i * 2 + 1];

      let x = pos[i3] + Math.sin(t * 0.9 + ph) * drift * dt;
      let y = pos[i3 + 1] - fall * spd;
      let z = pos[i3 + 2] + Math.cos(t * 0.7 + ph) * drift * 0.55 * dt;

      if (y < 0.15) {
        y = 14.2;
        x = camX + ((i * 7.31) % 44) - 22;
      } else if (x < camX - 24) {
        x += 48;
      } else if (x > camX + 24) {
        x -= 48;
      }

      if (z < -15) z += 30;
      else if (z > 15) z -= 30;

      pos[i3] = x;
      pos[i3 + 1] = y;
      pos[i3 + 2] = z;
    }

    this._seasonParticleGeo.attributes.position.needsUpdate = true;
  }

  _applySeasonAtmosphere(hour) {
    const profile = isFeatureEnabled('seasonAndCalendarSystem')
      ? seasonAndCalendarSystem.getSeasonVisualProfile(hour)
      : _getDefaultAtmosphereProfile(hour);
    const key = `${profile.season}_${profile.phase}`;
    if (this._seasonLightKey === key) return;
    this._seasonLightKey = key;

    if (this._scene?.background?.set) {
      this._scene.background.set(profile.sky);
    }
    if (this._scene?.fog) {
      this._scene.fog.color?.set?.(profile.sky);
      this._scene.fog.density = profile.fogDensity ?? 0.009;
    }
    if (this._hemiLight) {
      this._hemiLight.color.set(profile.hemiSky);
      this._hemiLight.groundColor.set(profile.hemiGround);
      this._hemiLight.intensity = profile.hemiIntensity;
    }
    if (this._ambLight) {
      this._ambLight.intensity = profile.ambientIntensity;
    }
    if (this._sunLight) {
      this._sunLight.color.set(profile.sunColor);
      this._sunLight.intensity = profile.sunIntensity;
    }
    if (this._renderer) {
      this._renderer.toneMappingExposure = profile.exposure ?? 1.0;
    }
    this._configureSeasonParticles(profile.particles);
  }

  _updateWetnessAndSkyFollow() {
    const rain = this._scene?.userData?._weatherParams?.rain || 0;
    const hour = timeSystem.getNormalizedDayTime() * 24;
    this._applySeasonAtmosphere(hour);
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

    const atm = this._scene?.userData?._atmosphere;
    if (atm) {
      const cx = this._camera.position.x;
      if (atm._skyMesh) atm._skyMesh.position.x = cx;
      if (atm._stars) atm._stars.position.x = cx;
      if (atm._skyline) atm._skyline.position.x = cx;
    }

    if (this._busRig && this._bus?.visible) {
      const wb = this._busRig.getWorldBox();
      this._scene.userData._busBounds = {
        minX: wb.minX,
        maxX: wb.maxX,
        minZ: wb.minZ,
        maxZ: wb.maxZ,
        maxY: 3.15,
        riding: this._busState === 'driving',
        speedX: this._busSpeed
      };
    }
  }

  _updateTransitCars(dt) {
    for (let i = 0; i < this._transitCars.length; i++) {
      const tc = this._transitCars[i];
      const dx = tc.speed * dt;
      tc.x -= dx;
      if (tc.x < 38) tc.x = 204;
      tc.group.position.x = tc.x;
      const rig = tc.rig || tc;
      if (rig.wheels) {
        const rot = dx / 0.315;
        if (rig.wheelAxis === 'x') {
          for (let w = 0; w < rig.wheels.length; w++) rig.wheels[w].rotation.x += rot;
        } else {
          for (let w = 0; w < rig.wheels.length; w++) rig.wheels[w].rotation.z -= rot;
        }
      }
    }
  }

  _updateDestinationDoors(dt) {
    if (!this._destDoorL || !this._destDoorR) return;
    const dist = Math.hypot(this._playerPos.x - DEST_DOOR_X, this._playerPos.z - DEST_DOOR_Z);
    const targetOpen = dist < 3.6 ? 1 : 0;
    const prevOpen = this._destDoorOpen;
    this._destDoorOpen += (targetOpen - this._destDoorOpen) * Math.min(1, dt * 6);
    if (prevOpen < 0.08 && this._destDoorOpen >= 0.08) this._sfx('door');

    this._destDoorL.position.x = DEST_DOOR_X - 0.72 - this._destDoorOpen * 1.05;
    this._destDoorR.position.x = DEST_DOOR_X + 0.72 + this._destDoorOpen * 1.05;

    if (this._busState === 'arrivedDest' && !this._enteringDest && Math.abs(this._playerPos.x - DEST_DOOR_X) < 1.3 && this._playerPos.z > 6.75) {
      this._enterDestinationBuilding();
    }
  }

  _loop() {
    if (!this._active) return;
    this._rafId = requestAnimationFrame(() => this._loop());
    const now = performance.now();

    if (document.hidden || isFullScreenUIOverlayOpen(this.root) || document.querySelector('.ed-root')) {
      this._clock.getDelta();
      this._lastRenderTime = 0;
      return;
    }
    if (!shouldRenderFrame(this._lastRenderTime || 0, now)) return;
    this._lastRenderTime = now;
    const dt = Math.min(this._clock.getDelta(), 0.05);

    this._updateTransitCars(dt);

    if (this.phase === 'street') {
      this._updateStreet(dt);
    } else if (this.phase === 'dialogue') {
      const rain = this._scene?.userData?._weatherParams?.rain || 0;
      this._pedestrians?.update(dt, {
        pedGreen: this._ampelGreen,
        rain,
        busState: this._busState,
        playerPos: this._playerPos,
        playerYaw: this._yaw
      });
    } else if (this.phase === 'busRide') {
      this._updateSeatedBusRide(dt);
    }

    this._updateDestinationDoors(dt);
    this._updateWetnessAndSkyFollow();
    this._renderer.render(this._scene, this._camera);
  }

  _updateStreet(dt) {
    if (this._homeDoorPivot) {
      const k = Math.min(1, dt * 6.5);
      this._homeDoorAngle += (this._homeDoorTarget - this._homeDoorAngle) * k;
      this._homeDoorPivot.rotation.y = this._homeDoorAngle;
    }

    let moveZ = (this._homeDoorOpening || this._enteringDest) ? 0 : this._joyVec.y;
    let moveX = (this._homeDoorOpening || this._enteringDest) ? 0 : this._joyVec.x;
    if (!this._homeDoorOpening && !this._enteringDest) {
      if (this._keys.KeyW || this._keys.ArrowUp) moveZ -= 1;
      if (this._keys.KeyS || this._keys.ArrowDown) moveZ += 1;
      if (this._keys.KeyA || this._keys.ArrowLeft) moveX -= 1;
      if (this._keys.KeyD || this._keys.ArrowRight) moveX += 1;
    }

    const len = Math.hypot(moveX, moveZ);
    const ridingScooter = Boolean(this._scooter?.isRiding());
    let scState = null;

    if (ridingScooter && !this._homeDoorOpening && !this._enteringDest) {
      scState = this._scooter.update(dt, {
        moveZ,
        moveX,
        yaw: this._yaw,
        playerPos: this._playerPos
      });
      this._yaw = scState.yaw;
      this._walkBob = 0;
    } else {
      this._scooter?.update(dt, { moveZ: 0, moveX: 0, yaw: this._yaw, playerPos: this._playerPos });
      if (len > 0.08 && !this._homeDoorOpening && !this._enteringDest) {
        const normX = moveX / Math.max(1, len);
        const normZ = moveZ / Math.max(1, len);
        const insideBus = this._busRig?.isPointInsideBus(this._playerPos.x, this._playerPos.z);
        const speed = (insideBus ? 2.5 : 4.3) * dt;

        const sin = Math.sin(this._yaw);
        const cos = Math.cos(this._yaw);
        const dx = (-sin * -normZ + cos * normX) * speed;
        const dz = (-cos * -normZ - sin * normX) * speed;

        const tryX = this._playerPos.x + dx;
        if (this._canMoveTo(tryX, this._playerPos.z)) this._playerPos.x = tryX;
        const tryZ = this._playerPos.z + dz;
        if (this._canMoveTo(this._playerPos.x, tryZ)) this._playerPos.z = tryZ;

        this._walkBob += dt * (insideBus ? 7.5 : 9.5);
      } else {
        this._walkBob = 0;
      }
    }

    const inBus = this._busRig?.isPointInsideBus(this._playerPos.x, this._playerPos.z);
    const onSidewalk = this._playerPos.z > 2.02 || this._playerPos.z < -6.22;
    const targetGround = inBus ? 0.34 : onSidewalk ? 0.14 : 0.0;
    this._groundY += (targetGround - this._groundY) * Math.min(1, dt * 14);
    const eyeHeight = ridingScooter ? 1.74 : 1.65;
    this._playerPos.y = eyeHeight + this._groundY;

    if (this._busState === 'boarding') {
      if (inBus) {
        if (!this._ticketScanned) {
          this._setObjective(this._tr('📲 امسح بطاقة Deutschlandticket على الجهاز بجانب السائق', '📲 Scanne dein Ticket am Gerät vorne', '📲 Scan your ticket at the validator'));
        } else {
          this._setObjective(this._tr('💺 امشِ بالممر واختر مقعداً فارغاً للجلوس', '💺 Such dir einen freien Sitzplatz', '💺 Walk down the aisle & pick an empty seat'));
        }
      } else {
        const destLabel =
          this.destination === 'work'
            ? this._tr('شركة TechNova IT', 'TechNova IT-Park', 'TechNova IT')
            : this._tr('المدرسة المهنية (Berufsschule)', 'Berufsschule IT', 'Vocational School');
        this._setObjective(this._tr(`🚌 امشِ لموقف الباص 42 واصعد إليه (${destLabel})`, `🚌 Geh zu Bus 42 & steig ein (${destLabel})`, `🚌 Walk to Bus 42 & board (${destLabel})`));
      }
    } else if (this._busState === 'returnUnload' && !inBus && (this._playerPos.z > 2.25 || this._playerPos.z < -0.75 || Math.abs(this._playerPos.x - this._busX) > 6.0)) {
      this._busState = 'departing';
      this._busRig.setDoors(false, false);
      this._sfx('door');
      this._setObjective(this._tr('🏠 ارجع لمدخل بنايتك (رقم 14)', '🏠 Geh nach Hause (Haus Nr. 14)', '🏠 Walk home to Building Nr. 14'));
    } else if (!inBus && (this._busState === 'departing' || this._busState === 'hidden')) {
      if (this.mode === 'freewalk') {
        this._setObjective(this._tr('🚶 جولة حرة بالشارع — أنهيت دوامك اليوم!', '🚶 Freier Spaziergang — Schicht erledigt!', '🚶 Free Street Walk — Shift done!'));
      } else if (this.mode === 'return') {
        this._setObjective(this._tr('🏠 ارجع لمدخل بنايتك (رقم 14)', '🏠 Geh nach Hause (Haus Nr. 14)', '🏠 Walk home to Building Nr. 14'));
      }
    } else if (this._busState === 'arrivedDest' && !inBus) {
      const destLabel = this.destination === 'work'
        ? this._tr('شركة TechNova IT', 'TechNova IT', 'TechNova IT')
        : this._tr('المدرسة المهنية', 'Berufsschule IT', 'Vocational School');
      this._setObjective(this._tr(`🚶 امشِ لمدخل ${destLabel}`, `🚶 Geh zum Eingang von ${destLabel}`, `🚶 Walk to ${destLabel} entrance`));
    }

    this._updateAmpel(dt);

    const atCrosswalk = Math.abs(this._playerPos.x - 2.0) < 4.5 && this._playerPos.z < 1.8 && this._playerPos.z > -6.0;
    if (!this._ampelGreen && atCrosswalk && !this._jaywalkWarned) {
      this._jaywalkWarned = true;
      this._sfx('warn');
      this._toast(this._tr('🚦 بألمانيا ما منقطع الإشارة عالأحمر! (Bei Rot stehen!)', '🚦 Bei Rot stehen, bei Grün gehen!', '🚦 Red light! Don\'t jaywalk in Germany!'));
      setTimeout(() => { this._jaywalkWarned = false; }, 5000);
    }

    const rain = this._scene?.userData?._weatherParams?.rain || 0;
    const hour = timeSystem.getNormalizedDayTime() * 24;
    const night = hour < 6.2 || hour > 19.0 ? 1 : hour > 17.5 ? (hour - 17.5) / 1.5 : 0;

    let busDeltaX = 0;
    if (this._busState === 'approaching') {
      const dist = HOME_BUS_STOP_X - this._busX;
      const spd = Math.max(1.8, Math.min(10.5, dist * 0.7));
      this._busSpeed = spd;
      busDeltaX = spd * dt;
      this._busX += busDeltaX;
      this._bus.position.x = this._busX;

      if (this._busX >= HOME_BUS_STOP_X - 0.1) {
        this._busX = HOME_BUS_STOP_X;
        this._bus.position.x = HOME_BUS_STOP_X;
        this._busSpeed = 0;
        this._busState = 'boarding';
        this._drawDepartureBoard(0);
        this._sfx('door');
        this._busRig.setDoors(true, false);
        this._toast(this._tr('🚌 وصل الباص 42! ادخل من الباب الأمامي وامسح بطاقتك', '🚌 Bus 42 ist da! Vorne einsteigen & Ticket scannen!', '🚌 Bus 42 arrived! Walk in through the front door!'));
      }
    } else if (this._busState === 'departing') {
      this._busSpeed = 7.5;
      busDeltaX = this._busSpeed * dt;
      this._busX += busDeltaX;
      this._bus.position.x = this._busX;
      if (this._busX > 48) {
        this._busState = 'hidden';
        this._busSpeed = 0;
        this._bus.visible = false;
      }
    } else {
      this._busSpeed = 0;
    }

    this._busRig.update(busDeltaX, dt, {
      braking: this._busState === 'boarding' || this._busState === 'returnUnload' || this._busState === 'arrivedDest' || (this._busState === 'approaching' && this._busX > 2),
      hazards: this._busState === 'boarding' || this._busState === 'returnUnload' || this._busState === 'arrivedDest' || (this._busState === 'approaching' && this._busX > 4),
      night,
      speed: this._busSpeed
    });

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

    this._pedestrians?.update(dt, {
      pedGreen: this._ampelGreen,
      rain,
      busState: this._busState,
      playerPos: this._playerPos,
      playerYaw: this._yaw
    });

    this._updateSeasonParticles(dt);

    const bobY = ridingScooter
      ? (scState?.vibY || 0)
      : (len > 0.08 && !this._homeDoorOpening && !this._enteringDest ? Math.sin(this._walkBob) * 0.038 : 0);
    this._camera.position.set(this._playerPos.x, this._playerPos.y + bobY, this._playerPos.z);
    this._camera.rotation.y = this._yaw;
    this._camera.rotation.x = this._pitch;
    this._camera.rotation.z = ridingScooter ? (scState?.roll || 0) : 0;

    this._delivery?.update(dt, { playerPos: this._playerPos, yaw: this._yaw });
    this._objBarAccum = (this._objBarAccum || 0) + dt;
    if (this._objBarAccum >= 0.2) {
      this._objBarAccum = 0;
      if (this._busState !== 'riding' && this._busState !== 'boarded') {
        this._updateStreetObjectiveBar();
      }
    }

    this._checkInteractables();

    if (!ridingScooter) {
      this._hands?.update(dt, {
        moving: len > 0.08 && !this._homeDoorOpening && !this._enteringDest,
        speed: len * 4.2,
        bobTime: this._walkBob
      });
    }
  }

  _updateSeatedBusRide(dt) {
    const destName = this.destination === 'work' ? 'TechNova IT-Park' : 'Berufsschule IT';
    const hour = timeSystem.getNormalizedDayTime() * 24;
    const night = hour < 6.2 || hour > 19.0 ? 1 : hour > 17.5 ? (hour - 17.5) / 1.5 : 0;

    let busDeltaX = 0;
    let braking = false;

    if (this._busState === 'driving') {
      const distLeft = DEST_BUS_STOP_X - this._busX;

      if (distLeft <= 0.12) {
        this._busX = DEST_BUS_STOP_X;
        this._bus.position.x = DEST_BUS_STOP_X;
        this._busSpeed = 0;
        this._busState = 'arrivedDest';
        this._busRig.setDoors(true, true);
        this._busRig.updateRouteDisplay('Endhaltestelle', destName, 1, false);
        this._setEngineSound(false, 0);
        this._sfx('door');
        this.root.querySelector('#gs-skip-ride')?.classList.remove('show');
        this._setObjective(this._tr(`📍 وصلت ${destName}! قم من مقعدك وانزل من الباص`, `📍 ${destName} erreicht! Bitte aussteigen`, `📍 Arrived at ${destName}! Stand up & exit`));
        this._toast(this._tr(`🚌 السائق: "Endhaltestelle ${destName} — schönen Tag!"`, `🚌 Fahrer: "Endhaltestelle ${destName}!"`, `🚌 Driver: "Final stop ${destName}!"`));
      } else {
        const targetSpeed = distLeft < 24 ? Math.max(1.6, distLeft * 0.56) : 13.5;
        braking = targetSpeed < this._busSpeed - 0.25;
        const accel = braking ? 4.5 : 2.6;
        this._busSpeed += (targetSpeed - this._busSpeed) * Math.min(1, dt * accel);
        busDeltaX = this._busSpeed * dt;
        this._busX += busDeltaX;
        this._bus.position.x = this._busX;
        this._setEngineSound(true, this._busSpeed);

        const progress = Math.min(1, Math.max(0, (this._busX - HOME_BUS_STOP_X) / (DEST_BUS_STOP_X - HOME_BUS_STOP_X)));

        if (!this._passedHbf && this._busX >= 72) {
          this._passedHbf = true;
          this._busRig.updateRouteDisplay('Hauptbahnhof', destName, progress, this._stopRequested);
        }

        if (!this._inspectorStarted && this._busX >= 48 && this._seatedSeat) {
          this._inspectorStarted = true;
          this._busRig.startInspectorWalk(this._seatedSeat.lx);
          this._toast(this._tr('👮 مفتّش التذاكر قادم بالممر: "Fahrkartenkontrolle, bitte!"', '👮 Kontrolleur kommt: "Die Fahrscheine, bitte!"', '👮 Inspector approaching: "Tickets please!"'));
        }

        if (!this._stopHintShown && this._busX >= 100) {
          this._stopHintShown = true;
          this._busRig.updateRouteDisplay('Nächster Halt', destName, progress, this._stopRequested);
          this._toast(this._tr(`🔔 المحطة القادمة: ${destName} — اضغط زر STOP!`, `🔔 Nächster Halt: ${destName} — STOP drücken!`, `🔔 Next stop: ${destName} — press STOP!`));
        }

        if (!this._stopRequested && this._busX >= 134) {
          this._stopRequested = true;
          this._busRig.updateRouteDisplay('Nächster Halt', destName, progress, true);
        }
      }
    }

    this._busRig.update(busDeltaX, dt, {
      braking: braking || this._busState === 'arrivedDest',
      hazards: this._busState === 'arrivedDest' || (DEST_BUS_STOP_X - this._busX < 18),
      night,
      speed: this._busSpeed,
      playerSeatLz: this._seatedSeat ? this._seatedSeat.lz : 0
    });

    if (this._seatedSeat) {
      const t = performance.now() * 0.001;
      const vib = this._busSpeed > 0.5 ? Math.sin(t * 16) * 0.005 : 0;
      const sx = this._busX + this._seatedSeat.lx + 0.08;
      const sz = BUS_LANE_Z + this._seatedSeat.lz;
      this._playerPos.set(sx, 0.34 + 1.24 + vib, sz);
      this._camera.position.copy(this._playerPos);
      this._camera.rotation.y = this._busYaw;
      this._camera.rotation.x = this._busPitch;
    }

    this._checkInteractables();
  }

  destroy() {
    this._active = false;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    clearTimeout(this._toastTimer);
    this._toastTimer = null;
    this._dialogueUI?.destroy();
    this._dialogueUI = null;
    this._dialogueOpen = false;
    this._activeDialogueCharId = null;
    this._currentTalkNpc = null;
    this._pedestrians?.releaseInteraction?.(null);
    if (this._unsubHud) {
      this._unsubHud();
      this._unsubHud = null;
    }
    if (this._unbind) {
      this._unbind();
      this._unbind = null;
    }
    if (this._engineOsc) {
      try { this._engineOsc.stop(); } catch {}
      try { this._engineOsc.disconnect(); } catch {}
      this._engineOsc = null;
    }
    if (this._engineFilt) {
      try { this._engineFilt.disconnect(); } catch {}
      this._engineFilt = null;
    }
    if (this._engineGain) {
      try { this._engineGain.disconnect(); } catch {}
      this._engineGain = null;
    }
    this._audioCtx = null;
    this._scooter?.dispose();
    this._scooter = null;
    this._delivery?.dispose();
    this._delivery = null;
    this._busRig?.dispose();
    this._busRig = null;
    this._traffic?.dispose();
    this._traffic = null;
    this._pedestrians?.dispose();
    this._pedestrians = null;

    if (this._seasonParticles) {
      this._scene?.remove?.(this._seasonParticles);
      this._seasonParticles = null;
    }
    if (this._seasonParticleGeo) {
      try { safeDisposeGeo(this._seasonParticleGeo); } catch {}
      this._seasonParticleGeo = null;
    }
    if (this._seasonParticleMat) {
      try { safeDisposeMat(this._seasonParticleMat); } catch {}
      this._seasonParticleMat = null;
    }
    this._seasonParticlePos = null;
    this._seasonParticleMeta = null;

    if (this._scene?.userData?._weather) {
      try { this._scene.userData._weather.dispose(); } catch {}
    }
    if (this._scene?.userData?._atmosphere) {
      try { this._scene.userData._atmosphere.dispose(); } catch {}
    }
    this._oppMarker = null;
    this._hands?.dispose();
    if (this._scene) {
      this._scene.traverse((obj) => {
        if (obj.userData) obj.userData._disposed = true;
        safeDisposeGeo(obj.geometry);
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => safeDisposeMat(m, true));
        }
      });
      this._scene = null;
    }
    this._textures.forEach((t) => safeDisposeTex(t));
    this._textures = [];
    this._lampGlowMats = [];
    this._transitCars = [];
    this._shownOppHints?.clear?.();
    this._lastHintSpotId = null;
    if (this._renderer) {
      disposeRendererPMREM(this._renderer);
      this._renderer.dispose();
      try {
        this._renderer.forceContextLoss?.();
      } catch {
        // Ignore if WebGL context is already lost on Android WebView
      }
      this._renderer = null;
    }
    this._unsubSpeed?.();
    this._unsubSpeed = null;
    if (this._onGsFsChange) {
      document.removeEventListener('fullscreenchange', this._onGsFsChange);
      document.removeEventListener('webkitfullscreenchange', this._onGsFsChange);
      this._onGsFsChange = null;
    }
    this.root?.remove();
    document.getElementById('gs-commute-styles')?.remove();
  }
}
