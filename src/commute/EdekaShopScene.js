import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { ausbildungSystem } from '../systems/AusbildungSystem.js';
import { getEffectiveSfxVolume } from '../systems/SettingsSystem.js';
import { HeldItemRig } from '../systems/HeldItemAndPropsModule.js';
import {
  addFridgeMeals,
  addPfandBottles,
  getFridgeMeals,
  getPfandCount
} from '../systems/LifeEconomyModule.js';
import { FPSHandsModule } from '../player/FPSHandsModule.js';
import { createContactShadowHelper } from '../systems/VisualUpgradePipeline.js';
import { pickCrosshairTarget, createCrosshairHUD } from '../systems/CrosshairAimSystem.js';
import {
  safeDisposeGeo,
  safeDisposeMat,
  safeDisposeTex,
  disposeRendererPMREM
} from '../core/GraphicsCache.js';
import {
  getRendererThermalConfig,
  isFullScreenUIOverlayOpen,
  shouldRenderFrame
} from '../systems/SmartThermalOptimizer.js';
import { getSharedAudioContext, resumeSharedAudioContext } from '../systems/AudioAndPhone.js';
import { getUiLang, tr } from '../systems/I18nSystem.js';
import {
  preloadModels,
  getCachedNormalizedClone,
  loadNormalizedClone
} from '../core/ModelAssetManager.js';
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

const EDEKA_BELT_GLBS = {
  week_basket: { file: 'food_bag.glb', targetHeight: 0.28 },
  mega_basket: { file: 'food_carton.glb', targetHeight: 0.26 },
  backshop: { file: 'food_bread.glb', targetLength: 0.34 },
  drinks_pack: { file: 'food_soda_bottle.glb', targetHeight: 0.26 },
  espresso_pack: { file: 'food_coffee_cup.glb', targetHeight: 0.16 }
};
const EDEKA_PRELOAD_LIST = [
  'food_bag.glb',
  'food_carton.glb',
  'food_bread.glb',
  'food_soda_bottle.glb',
  'food_coffee_cup.glb',
  'food_apple.glb'
];

const EYE_H = 1.62;
const ROOM_HALF_W = 6.2;
const ROOM_MIN_Z = -6.8;
const ROOM_MAX_Z = 5.8;
const ROOM_H = 3.35;
const DOOR_Z = 5.75;

const SHOP_STATIONS = {
  week_basket: {
    id: 'week_basket',
    icon: '🥘',
    nameAr: 'سلة الطبخ (4 وجبات + 2 Pfand)',
    shortAr: 'سلة الطبخ · 13 €',
    price: 13.0,
    meals: 4,
    pfand: 2,
    boxCol: '#22c55e',
    x: -2.2,
    y: 1.05,
    z: -1.1,
    maxDist: 3.25,
    hitRadius: 1.25,
    minDot: 0.83
  },
  mega_basket: {
    id: 'mega_basket',
    icon: '🥗',
    nameAr: 'سلة التوفير الكبيرة (7 وجبات + 3 Pfand)',
    shortAr: 'سلة التوفير · 19 €',
    price: 19.0,
    meals: 7,
    pfand: 3,
    boxCol: '#16a34a',
    x: -5.45,
    y: 1.25,
    z: -1.5,
    maxDist: 3.15,
    hitRadius: 1.3,
    minDot: 0.83
  },
  backshop: {
    id: 'backshop',
    icon: '🥪',
    nameAr: 'ساندويش Backshop طازج + عصير',
    shortAr: 'ساندويش Backshop · 4,50 €',
    price: 4.5,
    hunger: 30,
    energy: 12,
    mood: 6,
    pfand: 1,
    boxCol: '#f59e0b',
    x: 0.0,
    y: 1.2,
    z: -5.9,
    maxDist: 3.15,
    hitRadius: 1.45,
    minDot: 0.82
  },
  drinks_pack: {
    id: 'drinks_pack',
    icon: '🥤',
    nameAr: 'عبوة مشروبات 6er-Pack (+4 Pfand)',
    shortAr: 'مشروبات 6er · 6 €',
    price: 6.0,
    energy: 18,
    mood: 8,
    pfand: 4,
    boxCol: '#0284c7',
    x: 2.1,
    y: 1.2,
    z: -1.1,
    maxDist: 3.25,
    hitRadius: 1.25,
    minDot: 0.83
  },
  espresso_pack: {
    id: 'espresso_pack',
    icon: '☕',
    nameAr: 'قهوة إسبريسو وشوكولاتة ألمانية',
    shortAr: 'إسبريسو وشوكولاتة · 7 €',
    price: 7.0,
    energy: 28,
    focus: 18,
    mood: 10,
    boxCol: '#78350f',
    x: 5.55,
    y: 1.2,
    z: -2.4,
    maxDist: 3.1,
    hitRadius: 1.15,
    minDot: 0.84
  }
};

function roundEuro(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function fmtEuro(n) {
  return roundEuro(n).toFixed(2).replace('.', ',');
}

export class EdekaShopScene {
  constructor(options = {}) {
    this.onExit = options.onExit || (() => {});

    this._active = true;
    this._exiting = false;
    this._checkingOut = false;
    this._pfandBusy = false;
    this._dialogueOpen = false;
    this._tobiasLocked = false;
    this._tobiasTalkAvailable = false;
    this._dialogueUI = null;

    this._textures = [];
    this._materials = new Set();
    this._geometries = new Set();
    this._matCache = new Map();
    this._texCache = new Map();
    this._kasseCanvas = null;
    this._kasseCtx = null;
    this._kasseTex = null;
    this._lastKasseText = null;
    this._beltGeo = null;
    this._pendingTimers = [];
    this._toastTimer = null;
    this._colliders = [];
    this._beltItems = [];
    this._shadows = null;
    this._crosshairHud = null;

    this._cart = [];
    this._paidAnything = false;

    this._playerPos = new THREE.Vector3(0, 0, 4.55);
    this._yaw = 0;
    this._pitch = -0.04;
    this._walkBob = 0;
    this._lastStepPhase = 0;

    this._slideDoorL = null;
    this._slideDoorR = null;
    this._doorOpen = 0.85;
    this._cashierHead = null;
    this._cashierTorso = null;
    this._cashierBaseY = 1.07;
    this._cashierNpc = null;
    this._kasseScreenMat = null;
    this._kasseBeacon = null;
    this._pfandRingMat = null;
    this._heldItem = null;
    this._hands = null;
    this._handsPivot = null;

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
    this._exitWarnCooldown = 0;

    this._mount();
  }

  _lang() {
    return getUiLang();
  }

  _tr(ar, de, en) {
    return tr(ar, de, en);
  }

  /* ---------------- Audio ---------------- */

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
      const tone = (freq, dur, vol = 0.08, wave = 'sine', delay = 0, freqEnd = null) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + delay);
        if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, now + delay + dur);
        g.gain.setValueAtTime(0.0001, now + delay);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * volScale), now + delay + 0.01);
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
        tone(122, 0.055, 0.028, 'triangle', 0, 74);
      } else if (type === 'pickup') {
        tone(540, 0.07, 0.07, 'triangle', 0, 760);
      } else if (type === 'beep') {
        tone(1850, 0.075, 0.06, 'sine', 0);
      } else if (type === 'cash') {
        tone(784, 0.09, 0.09, 'triangle', 0);
        tone(1046.5, 0.12, 0.09, 'triangle', 0.09);
        tone(1318.5, 0.2, 0.1, 'triangle', 0.19);
      } else if (type === 'bottle') {
        tone(1520, 0.07, 0.08, 'triangle', 0, 1140);
        tone(140, 0.14, 0.04, 'triangle', 0.04, 110);
      } else if (type === 'warn') {
        tone(230, 0.15, 0.07, 'triangle', 0, 175);
      } else if (type === 'door') {
        tone(320, 0.18, 0.04, 'sine', 0, 480);
      }
    } catch {
      // Ignore Web Audio errors
    }
  }

  /* ---------------- 3D Helpers ---------------- */

  _later(fn, ms) {
    const id = setTimeout(() => {
      const idx = this._pendingTimers.indexOf(id);
      if (idx !== -1) this._pendingTimers.splice(idx, 1);
      if (this._active) fn();
    }, ms);
    this._pendingTimers.push(id);
    return id;
  }

  _trackTex(t) {
    if (t && !this._textures.includes(t)) this._textures.push(t);
    return t;
  }

  _geo(geo) {
    if (geo) this._geometries.add(geo);
    return geo;
  }

  _matKey(kind, opts) {
    const parts = [kind];
    const keys = Object.keys(opts).sort();
    for (const k of keys) {
      const v = opts[k];
      parts.push(`${k}:${v && v.isTexture ? v.uuid : v}`);
    }
    return parts.join('|');
  }

  _mat(opts, cache = true) {
    if (cache) {
      const key = this._matKey('std', opts);
      const hit = this._matCache.get(key);
      if (hit) return hit;
      const m = new THREE.MeshStandardMaterial(opts);
      this._materials.add(m);
      this._matCache.set(key, m);
      return m;
    }
    const m = new THREE.MeshStandardMaterial(opts);
    this._materials.add(m);
    return m;
  }

  _basicMat(opts, cache = true) {
    if (cache) {
      const key = this._matKey('bas', opts);
      const hit = this._matCache.get(key);
      if (hit) return hit;
      const m = new THREE.MeshBasicMaterial(opts);
      this._materials.add(m);
      this._matCache.set(key, m);
      return m;
    }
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

  _signTex(title, sub, bg, fg, border = '#facc15', w = 512, h = 128) {
    const key = `sign|${title}|${sub}|${bg}|${fg}|${border}|${w}|${h}`;
    const hit = this._texCache.get(key);
    if (hit) return hit;
    const t = this._canvasTex(w, h, (g) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = border;
      g.lineWidth = 7;
      g.strokeRect(4, 4, w - 8, h - 8);
      g.fillStyle = fg;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `bold ${sub ? 40 : 48}px sans-serif`;
      g.fillText(title, w / 2, sub ? h * 0.4 : h * 0.52);
      if (sub) {
        g.fillStyle = '#fef9c3';
        g.font = 'bold 23px sans-serif';
        g.fillText(sub, w / 2, h * 0.76);
      }
    });
    this._texCache.set(key, t);
    return t;
  }

  _instanced(geo, mat, items, parent = this._world) {
    if (!items.length) return null;
    const im = new THREE.InstancedMesh(this._geo(geo), mat, items.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let hasColor = false;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
      dummy.scale.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
      if (it.color) {
        col.set(it.color);
        im.setColorAt(i, col);
        hasColor = true;
      }
    }
    im.instanceMatrix.needsUpdate = true;
    if (hasColor && im.instanceColor) im.instanceColor.needsUpdate = true;
    parent.add(im);
    return im;
  }

  _put(geo, mat, x, y, z, ry = 0, rx = 0, parent = this._world, shadow = false) {
    const m = new THREE.Mesh(this._geo(geo), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    if (shadow) {
      m.castShadow = false;
      m.receiveShadow = false;
    }
    parent.add(m);
    return m;
  }

  _addCollider(minX, maxX, minZ, maxZ) {
    this._colliders.push({ minX, maxX, minZ, maxZ });
  }

  /* ---------------- HUD & Styles ---------------- */

  _injectStyles() {
    document.getElementById('edeka-shop-styles')?.remove();
    const s = document.createElement('style');
    s.id = 'edeka-shop-styles';
    s.textContent = `
      .ed-root {
        position: fixed; inset: 0; z-index: 9580;
        background: #0f172a; overflow: hidden;
        pointer-events: auto !important;
        user-select: none; -webkit-user-select: none;
        touch-action: none;
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
        color: #f8fafc;
      }
      .ed-root * { box-sizing: border-box; }
      .ed-canvas-wrap { position: absolute; inset: 0; z-index: 1; }
      .ed-canvas-wrap canvas { width: 100% !important; height: 100% !important; display: block; }

      .ed-hud-top {
        position: absolute;
        top: calc(10px + env(safe-area-inset-top, 0px));
        left: calc(12px + env(safe-area-inset-left, 0px));
        right: calc(12px + env(safe-area-inset-right, 0px));
        z-index: 5;
        display: flex; justify-content: space-between; align-items: flex-start; gap: 8px;
        pointer-events: none;
      }
      .ed-chip {
        background: rgba(15, 23, 42, 0.88);
        border: 1px solid rgba(250, 204, 21, 0.55);
        backdrop-filter: blur(10px);
        padding: 7px 12px; border-radius: 12px;
        font-size: 0.76rem; font-weight: 800;
        display: inline-flex; align-items: center; gap: 7px;
        pointer-events: auto;
      }
      .ed-cart-pill {
        background: rgba(15, 23, 42, 0.9);
        border: 1.5px solid rgba(56, 189, 248, 0.55);
        backdrop-filter: blur(10px);
        padding: 7px 12px; border-radius: 12px;
        font-size: 0.76rem; font-weight: 800;
        display: inline-flex; align-items: center; gap: 8px;
        pointer-events: auto;
      }
      .ed-clear-btn {
        background: rgba(239, 68, 68, 0.25); color: #fecaca;
        border: 1px solid rgba(239, 68, 68, 0.5);
        border-radius: 7px; padding: 2px 7px; font-size: 0.7rem;
        font-weight: 800; cursor: pointer;
      }

      .ed-toast {
        position: absolute; top: calc(58px + env(safe-area-inset-top, 0px));
        left: 50%; transform: translateX(-50%);
        z-index: 16;
        background: rgba(15, 23, 42, 0.94);
        border: 1px solid rgba(250, 204, 21, 0.65);
        color: #f8fafc; padding: 8px 16px; border-radius: 999px;
        font-size: 0.8rem; font-weight: 700;
        opacity: 0; transition: opacity 0.22s ease;
        pointer-events: none; white-space: nowrap;
        max-width: 92vw; overflow: hidden; text-overflow: ellipsis;
      }
      .ed-toast.show { opacity: 1; }

      .ed-joy-zone {
        position: absolute;
        left: calc(18px + env(safe-area-inset-left, 0px));
        bottom: calc(18px + env(safe-area-inset-bottom, 0px));
        width: 118px; height: 118px; border-radius: 50%;
        background: rgba(15, 23, 42, 0.45);
        border: 2px solid rgba(255, 255, 255, 0.26);
        z-index: 6; display: flex; align-items: center; justify-content: center;
        pointer-events: auto !important; touch-action: none;
      }
      .ed-joy-knob {
        width: 48px; height: 48px; border-radius: 50%;
        background: radial-gradient(circle at 35% 35%, #fde047, #eab308);
        border: 2px solid rgba(255, 255, 255, 0.78);
        box-shadow: 0 4px 14px rgba(234, 179, 8, 0.45);
        pointer-events: none;
      }

      .ed-action-wrap {
        position: absolute;
        right: calc(18px + env(safe-area-inset-right, 0px));
        bottom: calc(80px + env(safe-area-inset-bottom, 0px));
        z-index: 7; display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
        pointer-events: none;
      }
      .ed-interact-btn {
        display: none;
        background: linear-gradient(135deg, #facc15, #eab308);
        color: #1e293b;
        border: 2px solid rgba(255, 255, 255, 0.82);
        padding: 12px 17px; border-radius: 14px;
        font-size: 0.85rem; font-weight: 900;
        box-shadow: 0 8px 24px rgba(234, 179, 8, 0.45);
        cursor: pointer; pointer-events: auto !important;
        animation: edPulse 1.4s infinite;
      }
      .ed-interact-btn.visible { display: inline-flex; align-items: center; gap: 7px; }
      .ed-interact-btn.pay {
        background: linear-gradient(135deg, #4ade80, #16a34a);
        color: #022c22;
        box-shadow: 0 8px 24px rgba(34, 197, 94, 0.5);
      }
      .ed-interact-btn.pfand {
        background: linear-gradient(135deg, #38bdf8, #0284c7);
        color: #020617;
        box-shadow: 0 8px 24px rgba(56, 189, 248, 0.5);
      }
      @keyframes edPulse {
        0%, 100% { transform: scale(1); }
        50% { transform: scale(1.04); }
      }
      @media (max-height: 500px) {
        .ed-hud-top { top: calc(6px + env(safe-area-inset-top, 0px)); }
        .ed-chip, .ed-cart-pill { padding: 5px 9px; font-size: 0.69rem; }
        .ed-joy-zone {
          left: calc(12px + env(safe-area-inset-left, 0px));
          bottom: calc(10px + env(safe-area-inset-bottom, 0px));
          width: 96px; height: 96px;
        }
        .ed-joy-knob { width: 40px; height: 40px; }
        .ed-action-wrap {
          right: calc(12px + env(safe-area-inset-right, 0px));
          bottom: calc(14px + env(safe-area-inset-bottom, 0px));
        }
        .ed-interact-btn { padding: 9px 14px; font-size: 0.78rem; border-radius: 12px; }
      }
    `;
    document.head.appendChild(s);
  }

  _mount() {
    this._injectStyles();
    this.root = document.createElement('div');
    this.root.className = 'ed-root';
    this.root.innerHTML = `
      <div class="ed-canvas-wrap" id="ed-canvas-wrap"></div>

      <div class="ed-hud-top" dir="rtl">
        <div class="ed-chip" id="ed-wallet-chip">
          <span style="color:#facc15;">🛒 EDEKA</span>
          <span>·</span>
          <span id="ed-money" style="color:#4ade80;"></span>
          <span>·</span>
          <span id="ed-fridge" style="color:#38bdf8;"></span>
        </div>

        <div class="ed-cart-pill" id="ed-cart-pill">
          <span id="ed-cart-txt">🛍️ السلة: فارغة</span>
          <button type="button" class="ed-clear-btn" id="ed-clear-cart" style="display:none;">تفريغ</button>
        </div>
      </div>

      <div class="ed-toast" id="ed-toast"></div>

      <div class="ed-joy-zone" id="ed-joy-zone">
        <div class="ed-joy-knob" id="ed-joy-knob"></div>
      </div>

      <div class="ed-action-wrap">
        <button type="button" class="rc-talk-btn" id="ed-talk-btn"></button>
        <button type="button" class="ed-interact-btn" id="ed-interact-btn"></button>
      </div>
    `;
    document.body.appendChild(this.root);
    this._dialogueUI = new RecurringDialogueUI(this.root);

    this._crosshairHud = createCrosshairHUD({ parent: this.root, zIndex: 12 });

    this._init3D();
    this._bindControls();
    this._updateHud();

    setTimeout(() => {
      if (!this._active) return;
      this._toast('🛒 وجّه النقطة على أي رف أو ماكينة Pfand للتفاعل — وادفع عند Kasse 1');
    }, 300);

    this._clock.start();
    this._loop();
  }

  _toast(msg) {
    const el = this.root?.querySelector('#ed-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  _cartTotal() {
    return roundEuro(this._cart.reduce((sum, item) => sum + item.price, 0));
  }

  _updateHud() {
    const money = roundEuro(gameState.state.player?.money || 0);
    const meals = getFridgeMeals();
    const total = this._cartTotal();

    const mEl = this.root?.querySelector('#ed-money');
    const fEl = this.root?.querySelector('#ed-fridge');
    const cEl = this.root?.querySelector('#ed-cart-txt');
    const clrEl = this.root?.querySelector('#ed-clear-cart');

    if (mEl) mEl.textContent = `${fmtEuro(money)} €`;
    if (fEl) fEl.textContent = `🧊 ${meals}`;
    if (cEl) {
      cEl.textContent = this._cart.length
        ? `🛍️ السلة (${this._cart.length}): ${fmtEuro(total)} €`
        : '🛍️ السلة: فارغة';
    }
    if (clrEl) clrEl.style.display = this._cart.length && !this._checkingOut ? 'inline-block' : 'none';

    if (this._kasseBeacon) {
      this._kasseBeacon.visible = this._cart.length > 0 && !this._checkingOut;
    }
    this._refreshKasseScreen(this._cart.length ? `SUMME: ${fmtEuro(total)} €` : 'KASSE 1 · GEÖFFNET');
  }

  /* ---------------- 3D Supermarket Construction ---------------- */

  _init3D() {
    const wrap = this.root.querySelector('#ed-canvas-wrap');
    const w = Math.max(window.innerWidth, 320);
    const h = Math.max(window.innerHeight, 240);

    this._scene = new THREE.Scene();
    this._scene.background = new THREE.Color('#c7ddf5');
    this._scene.fog = new THREE.Fog('#d8dde6', 24, 52);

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
    this._renderer.toneMappingExposure = 1.05;
    this._renderer.shadowMap.enabled = false;
    wrap.appendChild(this._renderer.domElement);

    const camBefore = new Set(this._camera.children);
    this._hands = new FPSHandsModule(this._camera, this._scene);
    const handsRoot = this._camera.children.find((c) => !camBefore.has(c)) || null;
    if (handsRoot) {
      const pivot = new THREE.Group();
      pivot.position.set(0, -0.09, 0.08);
      this._camera.remove(handsRoot);
      pivot.add(handsRoot);
      this._camera.add(pivot);
      this._handsPivot = pivot;
    }
    this._heldItem = new HeldItemRig(this._camera);

    const amb = new THREE.AmbientLight('#ffffff', 0.48);
    const hemi = new THREE.HemisphereLight('#fff6e8', '#c8b8a4', 1.08);
    const keyLight = new THREE.DirectionalLight('#fffaf0', 1.02);
    keyLight.position.set(2.8, 6.8, 2.4);
    this._scene.add(amb, hemi, keyLight);

    this._world = new THREE.Group();
    this._scene.add(this._world);
    this._shadows = createContactShadowHelper(this._world);

    this._disposed = false;
    preloadModels(EDEKA_PRELOAD_LIST);

    this._buildShell();
    this._buildProduceAndMealIsland();
    this._buildDrinksAisle();
    this._buildChilledWall();
    this._buildBackshopCounter();
    this._buildInStorePfandautomat();
    this._buildKasseCheckout();
    this._buildEntranceDetails();
  }

  _buildShell() {
    const W = ROOM_HALF_W * 2;
    const D = ROOM_MAX_Z - ROOM_MIN_Z;
    const zC = (ROOM_MIN_Z + ROOM_MAX_Z) / 2;

    const tileFloorTex = this._canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#5f6875';
      g.fillRect(0, 0, w, h);
      const drawTile = (tx, ty, tw, th, base) => {
        g.fillStyle = base;
        g.fillRect(tx, ty, tw, th);
        g.fillStyle = 'rgba(255,255,255,0.06)';
        for (let i = 0; i < 45; i++) {
          g.fillRect(tx + ((i * 29) % tw), ty + ((i * 43) % th), 3, 2);
        }
        g.fillStyle = 'rgba(15,23,42,0.07)';
        for (let i = 0; i < 35; i++) {
          g.fillRect(tx + ((i * 37) % tw), ty + ((i * 19) % th), 2, 2);
        }
      };
      drawTile(3, 3, 122, 122, '#7d8794');
      drawTile(131, 131, 122, 122, '#7a8491');
      drawTile(131, 3, 122, 122, '#838d9a');
      drawTile(3, 131, 122, 122, '#76808d');
    }, 9, 9);

    const ceilTex = this._canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#dfe5ec';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#b4c0ce';
      g.lineWidth = 4;
      g.strokeRect(2, 2, w - 4, h - 4);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(w / 2, 0); g.lineTo(w / 2, h);
      g.moveTo(0, h / 2); g.lineTo(w, h / 2);
      g.stroke();
    }, 7, 7);

    const mFloor = this._mat({ map: tileFloorTex, roughness: 0.42, metalness: 0.06 });
    const mCeil = this._mat({ map: ceilTex, color: '#eef2f6', emissive: '#cbd5e1', emissiveIntensity: 0.14, roughness: 0.92 });
    const mWall = this._mat({ color: '#dddad2', roughness: 0.88 });
    const mKick = this._mat({ color: '#475569', roughness: 0.65 });
    const mEdekaBlue = this._mat({ color: '#1d4ed8', roughness: 0.52 });
    const mEdekaYel = this._mat({ color: '#eab308', roughness: 0.48 });
    const mAlu = this._mat({ color: '#94a3b8', roughness: 0.28, metalness: 0.72 });
    const mLed = this._mat({ color: '#ffffff', emissive: '#f8fafc', emissiveIntensity: 1.4 });
    const mGlass = this._mat({ color: '#93c5fd', transparent: true, opacity: 0.26, roughness: 0.08, metalness: 0.28 });

    this._put(new THREE.PlaneGeometry(W, D), mFloor, 0, 0, zC, 0, -Math.PI / 2);
    this._put(new THREE.PlaneGeometry(W, D), mCeil, 0, ROOM_H, zC, 0, Math.PI / 2);

    const railBoxGeo = new THREE.BoxGeometry(0.36, 0.06, D - 1.8);
    const ledPlaneGeo = new THREE.PlaneGeometry(0.24, D - 2.0);
    this._instanced(railBoxGeo, mKick, [-3.6, 0, 3.6].map((lx) => ({ x: lx, y: ROOM_H - 0.03, z: zC })));
    this._instanced(ledPlaneGeo, mLed, [-3.6, 0, 3.6].map((lx) => ({ x: lx, y: ROOM_H - 0.064, z: zC, rx: Math.PI / 2 })));

    this._put(new THREE.BoxGeometry(W + 0.3, ROOM_H, 0.16), mWall, 0, ROOM_H / 2, ROOM_MIN_Z - 0.08);
    const sideWallGeo = new THREE.BoxGeometry(0.16, ROOM_H, D + 0.3);
    this._put(sideWallGeo, mWall, ROOM_HALF_W + 0.08, ROOM_H / 2, zC);
    this._put(sideWallGeo, mWall, -ROOM_HALF_W - 0.08, ROOM_H / 2, zC);

    this._put(new THREE.BoxGeometry(W, 0.16, 0.04), mKick, 0, 0.08, ROOM_MIN_Z + 0.02);
    const sideKickGeo = new THREE.BoxGeometry(0.04, 0.16, D);
    this._put(sideKickGeo, mKick, -ROOM_HALF_W + 0.02, 0.08, zC);
    this._put(sideKickGeo, mKick, ROOM_HALF_W - 0.02, 0.08, zC);

    this._put(new THREE.BoxGeometry(W, 0.22, 0.04), mEdekaYel, 0, ROOM_H - 0.34, ROOM_MIN_Z + 0.02);
    this._put(new THREE.BoxGeometry(W, 0.12, 0.04), mEdekaBlue, 0, ROOM_H - 0.51, ROOM_MIN_Z + 0.02);
    const sideYelGeo = new THREE.BoxGeometry(0.04, 0.22, D);
    const sideBlueGeo = new THREE.BoxGeometry(0.04, 0.1, D);
    this._put(sideYelGeo, mEdekaYel, -ROOM_HALF_W + 0.02, ROOM_H - 0.34, zC);
    this._put(sideBlueGeo, mEdekaBlue, -ROOM_HALF_W + 0.02, ROOM_H - 0.5, zC);
    this._put(sideYelGeo, mEdekaYel, ROOM_HALF_W - 0.02, ROOM_H - 0.34, zC);
    this._put(sideBlueGeo, mEdekaBlue, ROOM_HALF_W - 0.02, ROOM_H - 0.5, zC);

    const frontWallGeo = new THREE.BoxGeometry(4.6, ROOM_H, 0.16);
    this._put(frontWallGeo, mWall, -3.9, ROOM_H / 2, ROOM_MAX_Z);
    this._put(frontWallGeo, mWall, 3.9, ROOM_H / 2, ROOM_MAX_Z);
    this._put(new THREE.BoxGeometry(3.2, 0.62, 0.16), mEdekaBlue, 0, ROOM_H - 0.31, ROOM_MAX_Z);

    const doorFrameGeo = new THREE.BoxGeometry(0.12, 2.74, 0.22);
    const doorGlassGeo = new THREE.BoxGeometry(1.52, 2.66, 0.05);
    this._put(doorFrameGeo, mAlu, -1.6, 1.37, DOOR_Z);
    this._put(doorFrameGeo, mAlu, 1.6, 1.37, DOOR_Z);
    this._slideDoorL = this._put(doorGlassGeo, mGlass, -0.76, 1.33, DOOR_Z);
    this._slideDoorR = this._put(doorGlassGeo, mGlass, 0.76, 1.33, DOOR_Z);

    this._put(new THREE.BoxGeometry(2.8, 0.015, 1.25), mKick, 0, 0.008, 4.9);

    const exitTex = this._signTex('AUSGANG · EXIT', 'Lindenstraße', '#15803d', '#ffffff', '#86efac');
    this._put(new THREE.PlaneGeometry(1.5, 0.34), this._basicMat({ map: exitTex }), 0, 2.98, DOOR_Z - 0.09, Math.PI);

    this._put(new THREE.BoxGeometry(12, 0.1, 4), this._mat({ color: '#64748b', roughness: 0.9 }), 0, -0.05, DOOR_Z + 2.1);

    const heroTex = this._signTex('EDEKA', 'Wir lieben Lebensmittel · Frische & Sparangebote', '#1d4ed8', '#facc15', '#facc15', 1024, 192);
    this._put(new THREE.PlaneGeometry(4.4, 0.8), this._basicMat({ map: heroTex }), 0, 2.72, ROOM_MIN_Z + 0.05);
  }

  _buildProduceAndMealIsland() {
    const woodTex = this._canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#9c6f44';
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 32) {
        g.fillStyle = y % 64 === 0 ? '#8c6139' : '#a97b4f';
        g.fillRect(0, y, w, 28);
        g.fillStyle = '#5c3c1e';
        g.fillRect(0, y + 28, w, 4);
      }
    }, 2, 1);

    const mWood = this._mat({ map: woodTex, roughness: 0.68 });
    const mDark = this._mat({ color: '#475569', roughness: 0.56 });
    const mProduce = this._mat({ color: '#ffffff', roughness: 0.44 });
    const mBox = this._mat({ color: '#ffffff', roughness: 0.5 });
    const mCable = this._mat({ color: '#475569', roughness: 0.35, metalness: 0.7 });

    const g = new THREE.Group();
    g.position.set(-2.2, 0, -1.1);

    this._put(new RoundedBoxGeometry(1.55, 0.86, 2.75, 2, 0.03), mWood, 0, 0.43, 0, 0, 0, g);
    this._put(new THREE.BoxGeometry(1.62, 0.07, 2.82), mDark, 0, 0.88, 0, 0, 0, g);

    const crates = [];
    const produce = [];
    const boxes = [];
    for (let rz = -0.95; rz <= 0.95; rz += 0.63) {
      crates.push({ x: -0.36, y: 0.96, z: rz }, { x: 0.36, y: 0.96, z: rz });
      for (let i = 0; i < 4; i++) {
        const ox = i % 2 ? 0.13 : -0.13;
        const oz = i < 2 ? -0.1 : 0.1;
        produce.push({ x: -0.36 + ox, y: 1.06, z: rz + oz, color: rz < 0 ? '#dc2626' : '#16a34a' });
        boxes.push({ x: 0.36 + ox, y: 1.09, z: rz + oz, color: rz < 0 ? '#eab308' : '#f97316' });
      }
    }
    this._instanced(new THREE.BoxGeometry(0.62, 0.14, 0.52), mDark, crates, g);
    this._instanced(new THREE.SphereGeometry(0.085, 8, 6), mProduce, produce, g);
    this._instanced(new RoundedBoxGeometry(0.18, 0.18, 0.13, 1, 0.015), mBox, boxes, g);

    this._instanced(
      new THREE.CylinderGeometry(0.01, 0.01, 1.0, 6),
      mCable,
      [{ x: -0.58, y: 2.84, z: 0 }, { x: 0.58, y: 2.84, z: 0 }],
      g
    );
    const pTex = this._signTex('WOCHENEINKAUF · 13 €', '4 وجبات ثلاجة + 2 Pfand', '#facc15', '#0f172a', '#1d4ed8');
    const signPlaneGeo = new THREE.PlaneGeometry(1.48, 0.38);
    const signMat = this._basicMat({ map: pTex });
    this._put(new THREE.BoxGeometry(1.52, 0.41, 0.03), mDark, 0, 2.15, 0, 0, 0, g);
    this._put(signPlaneGeo, signMat, 0, 2.15, 0.018, 0, 0, g);
    this._put(signPlaneGeo, signMat, 0, 2.15, -0.018, Math.PI, 0, g);

    this._world.add(g);
    this._shadows.add(-2.2, -1.1, 2.2, 3.35, 0.58);
    this._addCollider(-3.08, -1.32, -2.56, 0.36);

    // Lightweight hero GLB showcase on the produce island top lip (1 material each)
    loadNormalizedClone('food_apple.glb', { targetHeight: 0.13, maxEnvIntensity: 0.38 }).then((proto) => {
      if (!proto || this._disposed || !this._active) return;
      [[-0.36, -0.95], [-0.22, -0.95], [-0.36, 0.32], [-0.22, 0.32]].forEach(([ax, az]) => {
        const a = proto.clone(true);
        a.position.set(ax, 1.03, az);
        g.add(a);
      });
    });
    loadNormalizedClone('food_bag.glb', { targetHeight: 0.28, maxEnvIntensity: 0.32 }).then((proto) => {
      if (!proto || this._disposed || !this._active) return;
      [[0.36, -0.95, 0.18], [0.36, 0.95, -0.22]].forEach(([bx, bz, ry]) => {
        const b = proto.clone(true);
        b.position.set(bx, 1.02, bz);
        b.rotation.y = ry;
        g.add(b);
      });
    });
  }

  _buildDrinksAisle() {
    const mAnth = this._mat({ color: '#4b5563', roughness: 0.52, metalness: 0.16 });
    const mRail = this._mat({ color: '#eab308', roughness: 0.45 });
    const mBottle = this._mat({ color: '#ffffff', roughness: 0.24, metalness: 0.12 });
    const mCap = this._mat({ color: '#f8fafc', roughness: 0.4 });
    const mCable = this._mat({ color: '#475569', roughness: 0.35, metalness: 0.7 });

    const g = new THREE.Group();
    g.position.set(2.1, 0, -1.1);

    this._put(new THREE.BoxGeometry(0.16, 1.98, 2.86), mAnth, 0, 0.99, 0, 0, 0, g);
    this._put(new THREE.BoxGeometry(1.06, 0.26, 2.9), mAnth, 0, 0.13, 0, 0, 0, g);

    const shelves = [];
    const rails = [];
    const bottles = [];
    const caps = [];
    const bottleColors = ['#0284c7', '#16a34a', '#b91c1c', '#ea580c'];

    [0.36, 0.86, 1.36, 1.84].forEach((sy, si) => {
      shelves.push({ x: 0, y: sy, z: 0 });
      rails.push({ x: -0.545, y: sy, z: 0 }, { x: 0.545, y: sy, z: 0 });
      for (let rz = -1.2; rz <= 1.2; rz += 0.3) {
        const col = bottleColors[(si + Math.abs(Math.round(rz * 4))) % 4];
        [-0.32, 0.32].forEach((bx) => {
          bottles.push({ x: bx, y: sy + 0.145, z: rz, color: col });
          caps.push({ x: bx, y: sy + 0.285, z: rz });
        });
      }
    });

    this._instanced(new THREE.BoxGeometry(1.08, 0.045, 2.92), mAnth, shelves, g);
    this._instanced(new THREE.BoxGeometry(0.02, 0.032, 2.9), mRail, rails, g);
    this._instanced(new THREE.CylinderGeometry(0.058, 0.058, 0.24, 8), mBottle, bottles, g);
    this._instanced(new THREE.CylinderGeometry(0.024, 0.024, 0.045, 6), mCap, caps, g);

    this._instanced(
      new THREE.CylinderGeometry(0.01, 0.01, 0.8, 6),
      mCable,
      [{ x: -0.58, y: 2.96, z: 0 }, { x: 0.58, y: 2.96, z: 0 }],
      g
    );
    const pTex = this._signTex('GETRÄNKE 6er · 6 €', 'مشروبات + 4 قناني Pfand', '#1d4ed8', '#facc15', '#ffffff');
    const signPlaneGeo = new THREE.PlaneGeometry(1.48, 0.38);
    const signMat = this._basicMat({ map: pTex });
    this._put(new THREE.BoxGeometry(1.52, 0.41, 0.03), mAnth, 0, 2.38, 0, 0, 0, g);
    this._put(signPlaneGeo, signMat, 0, 2.38, 0.018, 0, 0, g);
    this._put(signPlaneGeo, signMat, 0, 2.38, -0.018, Math.PI, 0, g);

    this._world.add(g);
    this._shadows.add(2.1, -1.1, 1.75, 3.45, 0.56);
    this._addCollider(1.48, 2.72, -2.6, 0.4);

    // Lightweight hero GLB drinks showcase on top shelf (shared 1-material geometries)
    loadNormalizedClone('food_soda_bottle.glb', { targetHeight: 0.28, maxEnvIntensity: 0.42 }).then((proto) => {
      if (!proto || this._disposed || !this._active) return;
      [[-0.28, -1.05], [-0.28, -0.45], [0.28, -0.75], [0.28, 0.45]].forEach(([bx, bz]) => {
        const b = proto.clone(true);
        b.position.set(bx, 1.862, bz);
        g.add(b);
      });
    });
    loadNormalizedClone('food_carton.glb', { targetHeight: 0.25, maxEnvIntensity: 0.34 }).then((proto) => {
      if (!proto || this._disposed || !this._active) return;
      [[-0.28, 0.15, 0.12], [-0.28, 0.85, -0.08], [0.28, 0.05, 0.1]].forEach(([cx, cz, ry]) => {
        const c = proto.clone(true);
        c.position.set(cx, 1.862, cz);
        c.rotation.y = ry;
        g.add(c);
      });
    });

    const eg = new THREE.Group();
    eg.position.set(5.78, 0, -2.4);
    const mPack = this._mat({ color: '#ffffff', roughness: 0.48, metalness: 0.12 });

    this._put(new THREE.BoxGeometry(0.65, 2.08, 2.26), mAnth, 0, 1.04, 0, 0, 0, eg);
    const endShelves = [];
    const endRails = [];
    const endPacks = [];
    [0.48, 0.98, 1.48].forEach((sy, row) => {
      endShelves.push({ x: -0.04, y: sy, z: 0 });
      endRails.push({ x: -0.39, y: sy, z: 0 });
      const col = row === 2 ? '#d97706' : row === 1 ? '#6b2f10' : '#6d28d9';
      for (let rz = -0.84; rz <= 0.84; rz += 0.33) {
        endPacks.push({ x: -0.22, y: sy + 0.155, z: rz, color: col });
      }
    });
    this._instanced(new THREE.BoxGeometry(0.7, 0.04, 2.22), mAnth, endShelves, eg);
    this._instanced(new THREE.BoxGeometry(0.02, 0.03, 2.2), mRail, endRails, eg);
    this._instanced(new RoundedBoxGeometry(0.24, 0.27, 0.2, 1, 0.012), mPack, endPacks, eg);

    const kTex = this._signTex('KAFFEE & SCHOKO · 7 €', '+28 طاقة · +18 تركيز', '#78350f', '#fef3c7', '#facc15');
    this._put(new THREE.PlaneGeometry(1.58, 0.38), this._basicMat({ map: kTex }), -0.36, 2.34, 0, -Math.PI / 2, 0, eg);
    this._world.add(eg);
    this._shadows.add(5.65, -2.4, 1.15, 2.65, 0.52);
    this._addCollider(5.3, 6.2, -3.55, -1.25);
  }

  _buildChilledWall() {
    const mFrame = this._mat({ color: '#475569', roughness: 0.48, metalness: 0.16 });
    const mBack = this._mat({ color: '#dbeafe', emissive: '#93c5fd', emissiveIntensity: 0.28, roughness: 0.5 });
    const mShelf = this._mat({ color: '#cbd5e1', roughness: 0.35, metalness: 0.5 });
    const mGlass = this._mat({ color: '#bae6fd', transparent: true, opacity: 0.2, roughness: 0.06, metalness: 0.25 });
    const mPack = this._mat({ color: '#ffffff', roughness: 0.46 });

    const g = new THREE.Group();
    g.position.set(-5.78, 0, -1.5);

    this._put(new THREE.BoxGeometry(0.78, 2.2, 3.3), mFrame, 0, 1.1, 0, 0, 0, g);
    this._put(new THREE.PlaneGeometry(3.04, 1.62), mBack, 0.395, 1.24, 0, Math.PI / 2, 0, g);

    const shelves = [];
    const items = [];
    [0.62, 1.14, 1.64].forEach((sy, row) => {
      shelves.push({ x: 0.24, y: sy, z: 0 });
      for (let rz = -1.24; rz <= 1.24; rz += 0.41) {
        const col = row === 2 ? '#f8fafc' : row === 1 ? (rz > 0 ? '#16a34a' : '#dc2626') : '#eab308';
        items.push({ x: 0.28, y: sy + 0.135, z: rz, color: col });
      }
    });
    this._instanced(new THREE.BoxGeometry(0.32, 0.03, 3.04), mShelf, shelves, g);
    this._instanced(new RoundedBoxGeometry(0.22, 0.24, 0.28, 1, 0.014), mPack, items, g);

    this._instanced(
      new THREE.BoxGeometry(0.06, 1.72, 0.06),
      mFrame,
      [-1.52, -0.5, 0.5, 1.52].map((dz) => ({ x: 0.42, y: 1.24, z: dz })),
      g
    );
    this._put(new THREE.PlaneGeometry(3.04, 1.66), mGlass, 0.425, 1.24, 0, Math.PI / 2, 0, g);

    const sign = this._signTex('GROSSEINKAUF · 19 €', '7 وجبات ثلاجة + 3 Pfand', '#15803d', '#ffffff', '#facc15');
    this._put(new THREE.PlaneGeometry(1.85, 0.42), this._basicMat({ map: sign }), 0.41, 2.46, 0, Math.PI / 2, 0, g);
    this._world.add(g);
    this._shadows.add(-5.65, -1.5, 1.25, 3.65, 0.56);
    this._addCollider(-6.2, -5.25, -3.15, 0.15);
  }

  _buildBackshopCounter() {
    const mSlate = this._mat({ color: '#4b5563', roughness: 0.56 });
    const mWarm = this._mat({ color: '#9a5b2c', roughness: 0.65 });
    const mWood = this._mat({ color: '#c28546', roughness: 0.6 });
    const mGlass = this._mat({ color: '#fef9c3', transparent: true, opacity: 0.26, roughness: 0.08, metalness: 0.2 });
    const mBread = this._mat({ color: '#b46927', roughness: 0.82 });
    const mAlu = this._mat({ color: '#cbd5e1', roughness: 0.3, metalness: 0.7 });

    const g = new THREE.Group();
    g.position.set(0, 0, -6.1);

    this._put(new RoundedBoxGeometry(4.2, 0.96, 1.0, 2, 0.03), mWarm, 0, 0.48, 0, 0, 0, g);
    this._put(new THREE.BoxGeometry(4.24, 0.14, 1.02), mSlate, 0, 0.07, 0, 0, 0, g);
    this._put(new THREE.BoxGeometry(4.24, 0.06, 1.04), mSlate, 0, 0.98, 0, 0, 0, g);

    this._put(new THREE.BoxGeometry(4.1, 0.56, 0.88), mGlass, 0, 1.29, 0.04, 0, 0, g);
    this._instanced(
      new THREE.BoxGeometry(0.05, 0.58, 0.05),
      mAlu,
      [-2.04, 0, 2.04].map((fx) => ({ x: fx, y: 1.29, z: 0.48 })),
      g
    );
    this._put(new THREE.BoxGeometry(4.14, 0.045, 0.92), mAlu, 0, 1.58, 0.04, 0, 0, g);

    const trays = [];
    const loaves = [];
    for (let bx = -1.5; bx <= 1.5; bx += 0.6) {
      trays.push({ x: bx, y: 1.04, z: 0.04 });
      loaves.push({ x: bx - 0.09, y: 1.13, z: 0.06 }, { x: bx + 0.1, y: 1.13, z: 0.06 });
    }
    this._instanced(new THREE.BoxGeometry(0.44, 0.05, 0.56), mWood, trays, g);
    const breadFallbackCount = loaves.length;
    const prevChildren = g.children.length;
    this._instanced(new THREE.SphereGeometry(0.11, 8, 6), mBread, loaves, g);
    const loafMesh = g.children.length > prevChildren ? g.children[g.children.length - 1] : null;
    if (breadFallbackCount > 0) {
      loadNormalizedClone('food_bread.glb', { targetLength: 0.34, maxEnvIntensity: 0.28 }).then((proto) => {
        if (!proto || this._disposed || !this._active) return;
        if (loafMesh) loafMesh.visible = false;
        for (let i = 0; i < loaves.length; i++) {
          const l = proto.clone(true);
          l.position.set(loaves[i].x, 1.065, loaves[i].z);
          l.rotation.y = Math.PI / 2 + ((i % 2 === 0 ? 1 : -1) * 0.08);
          g.add(l);
        }
      });
    }

    const sign = this._signTex('BACKSHOP · 4,50 €', 'ساندويش طازج + عصير (أكل فوري)', '#78350f', '#fef3c7', '#facc15');
    this._put(new THREE.PlaneGeometry(2.15, 0.44), this._basicMat({ map: sign }), 0, 2.04, 0.48, 0, 0, g);
    this._world.add(g);
    this._shadows.add(0, -6.05, 4.7, 1.65, 0.56);
    this._addCollider(-2.2, 2.2, -6.7, -5.48);
  }

  _buildInStorePfandautomat() {
    const mGreen = this._mat({ color: '#15803d', roughness: 0.42 });
    const mDark = this._mat({ color: '#334155', roughness: 0.55 });
    const mSteel = this._mat({ color: '#94a3b8', roughness: 0.3, metalness: 0.72 });
    const mScreen = this._mat({ color: '#064e3b', emissive: '#10b981', emissiveIntensity: 0.55 });
    this._pfandRingMat = this._mat({ color: '#4ade80', emissive: '#22c55e', emissiveIntensity: 1.35 }, false);

    const g = new THREE.Group();
    g.position.set(-5.78, 0, 3.15);

    this._put(new RoundedBoxGeometry(0.76, 2.1, 1.28, 2, 0.04), mGreen, 0, 1.05, 0, 0, 0, g);
    this._put(new THREE.BoxGeometry(0.78, 0.14, 1.3), mDark, 0, 0.07, 0, 0, 0, g);
    this._put(new THREE.BoxGeometry(0.03, 0.92, 0.92), mSteel, 0.38, 1.22, 0, 0, 0, g);

    const tunnel = new THREE.Mesh(this._geo(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 18)), mDark);
    tunnel.position.set(0.37, 1.22, -0.14);
    tunnel.rotation.z = Math.PI / 2;
    g.add(tunnel);

    const darkHole = new THREE.Mesh(this._geo(new THREE.CircleGeometry(0.155, 18)), mDark);
    darkHole.position.set(0.412, 1.22, -0.14);
    darkHole.rotation.y = Math.PI / 2;
    g.add(darkHole);

    const ring = new THREE.Mesh(this._geo(new THREE.TorusGeometry(0.165, 0.022, 8, 20)), this._pfandRingMat);
    ring.position.set(0.414, 1.22, -0.14);
    ring.rotation.y = Math.PI / 2;
    g.add(ring);

    this._put(new THREE.PlaneGeometry(0.32, 0.24), mScreen, 0.402, 1.32, 0.25, Math.PI / 2, 0, g);
    this._put(new THREE.BoxGeometry(0.03, 0.06, 0.22), mDark, 0.402, 1.05, 0.25, 0, 0, g);

    const sign = this._signTex('PFANDAUTOMAT', '0,25 € / Flasche · إرجاع فوري', '#064e3b', '#4ade80', '#4ade80', 384, 112);
    this._put(new THREE.PlaneGeometry(1.14, 0.34), this._basicMat({ map: sign }), 0.402, 1.84, 0, Math.PI / 2, 0, g);

    this._world.add(g);
    this._shadows.add(-5.68, 3.15, 1.25, 1.75, 0.56);
    this._addCollider(-6.2, -5.25, 2.45, 3.85);
  }

  _refreshKasseScreen(text) {
    if (!this._kasseScreenMat || text === this._lastKasseText) return;
    this._lastKasseText = text;
    if (!this._kasseCanvas) {
      this._kasseCanvas = document.createElement('canvas');
      this._kasseCanvas.width = 256;
      this._kasseCanvas.height = 96;
      this._kasseCtx = this._kasseCanvas.getContext('2d');
      this._kasseTex = new THREE.CanvasTexture(this._kasseCanvas);
      this._kasseTex.colorSpace = THREE.SRGBColorSpace;
      this._trackTex(this._kasseTex);
      this._kasseScreenMat.map = this._kasseTex;
      this._kasseScreenMat.needsUpdate = true;
    }
    const g = this._kasseCtx;
    const w = this._kasseCanvas.width;
    const h = this._kasseCanvas.height;
    g.fillStyle = '#06281c';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#22c55e';
    g.lineWidth = 4;
    g.strokeRect(2, 2, w - 4, h - 4);
    g.fillStyle = '#4ade80';
    g.font = 'bold 21px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2);
    this._kasseTex.needsUpdate = true;
  }

  _buildKasseCheckout() {
    const mBlue = this._mat({ color: '#1e3a8a', roughness: 0.46 });
    const mDark = this._mat({ color: '#3f4752', roughness: 0.58, metalness: 0.08 });
    const mBelt = this._mat({ color: '#4b5563', roughness: 0.72, metalness: 0.05 });
    const mSteel = this._mat({ color: '#cbd5e1', roughness: 0.22, metalness: 0.78 });
    const mLaser = this._mat({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 1.6 });
    const mCable = this._mat({ color: '#475569', roughness: 0.35, metalness: 0.7 });

    const g = new THREE.Group();
    g.position.set(3.45, 0, 2.55);

    this._put(new RoundedBoxGeometry(1.15, 0.88, 2.75, 2, 0.03), mBlue, 0, 0.44, 0, 0, 0, g);
    this._put(new THREE.BoxGeometry(1.18, 0.12, 2.78), mDark, 0, 0.06, 0, 0, 0, g);
    this._put(new THREE.BoxGeometry(0.62, 0.04, 1.85), mBelt, -0.18, 0.9, -0.35, 0, 0, g);
    this._put(new THREE.BoxGeometry(0.32, 0.02, 0.26), mSteel, -0.18, 0.91, 0.72, 0, 0, g);
    this._put(new THREE.BoxGeometry(0.24, 0.015, 0.025), mLaser, -0.18, 0.925, 0.72, 0, 0, g);

    this._put(new THREE.CylinderGeometry(0.022, 0.026, 0.44, 10), mSteel, 0.22, 1.1, 0.72, 0, 0, g);
    this._put(new RoundedBoxGeometry(0.055, 0.25, 0.58, 2, 0.01), mDark, 0.22, 1.44, 0.72, 0, 0, g);
    this._kasseScreenMat = this._basicMat({ color: '#ffffff' }, false);
    this._put(new THREE.PlaneGeometry(0.53, 0.2), this._kasseScreenMat, 0.19, 1.44, 0.72, -Math.PI / 2, 0, g);
    this._refreshKasseScreen('KASSE 1 · GEÖFFNET');

    this._instanced(
      new THREE.CylinderGeometry(0.01, 0.01, 0.75, 6),
      mCable,
      [{ x: 0, y: 2.98, z: -0.45 }, { x: 0, y: 2.98, z: 0.45 }],
      g
    );
    const sign = this._signTex('KASSE 1', 'الدفع هنا · EC-Karte & Bar', '#1d4ed8', '#facc15', '#4ade80');
    this._put(new THREE.BoxGeometry(0.04, 0.39, 1.38), mDark, 0, 2.45, 0, 0, 0, g);
    this._put(new THREE.PlaneGeometry(1.35, 0.36), this._basicMat({ map: sign }), -0.024, 2.45, 0, -Math.PI / 2, 0, g);
    // High-contrast static overhead KASSE accent marker (visible from any aisle, zero lights/rAF)
    const mKasseCue = this._basicMat({ color: '#facc15', side: THREE.DoubleSide });
    const mKasseGo = this._basicMat({ color: '#22c55e', side: THREE.DoubleSide });
    this._put(new THREE.BoxGeometry(0.08, 0.08, 1.46), mKasseCue, 0, 2.71, 0, 0, 0, g);
    const diamond = this._put(new THREE.OctahedronGeometry(0.11, 0), mKasseGo, 0, 2.91, 0, 0, 0, g);
    diamond.scale.set(0.85, 1.15, 0.85);
    this._put(new THREE.BoxGeometry(0.04, 0.06, 2.76), mKasseGo, -0.59, 0.87, 0, 0, 0, g);

    const tobiasSlot = getRecurringCharacterSlot('tobias', 'edeka');
    if (tobiasSlot && !this._cashierNpc) {
      const def = RECURRING_CHARACTERS.tobias;
      const rig = buildStylizedNPC({
        ...def.appearance,
        includeShadow: true
      });
      rig.group.name = 'recurring-tobias';
      rig.group.position.set(tobiasSlot.x, tobiasSlot.y || 0, tobiasSlot.z);
      rig.group.rotation.y = tobiasSlot.yaw;
      g.add(rig.group);
      this._cashierNpc = rig;
      this._cashierHead = rig.headPivot || rig.head;
      this._cashierTorso = rig.torso;
      this._cashierBaseY = rig.baseY || 1.07;
    }

    this._world.add(g);
    this._shadows.add(3.55, 2.55, 2.1, 3.35, 0.6);
    this._addCollider(2.75, 4.45, 1.1, 4.0);

    const bg = new THREE.Group();
    bg.position.set(1.95, 0.025, 2.55);
    bg.visible = false;
    const ring = new THREE.Mesh(
      this._geo(new THREE.RingGeometry(0.42, 0.54, 24)),
      this._basicMat({ color: '#4ade80', transparent: true, opacity: 0.88, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    bg.add(ring);
    this._world.add(bg);
    this._kasseBeacon = bg;
  }

  _buildEntranceDetails() {
    const mYel = this._mat({ color: '#facc15', roughness: 0.48 });
    const mBlue = this._mat({ color: '#1d4ed8', roughness: 0.5 });
    const mSteel = this._mat({ color: '#cbd5e1', roughness: 0.25, metalness: 0.78 });

    this._instanced(
      new RoundedBoxGeometry(0.42, 0.18, 0.3, 1, 0.02),
      mYel,
      [0, 1, 2, 3].map((i) => ({ x: -2.55, y: 0.12 + i * 0.11, z: 5.15, ry: 0.06 * i }))
    );
    this._put(new THREE.BoxGeometry(0.44, 0.03, 0.04), mBlue, -2.55, 0.56, 5.15);
    this._shadows.add(-2.55, 5.15, 0.72, 0.62, 0.45);

    this._instanced(
      new THREE.CylinderGeometry(0.025, 0.025, 0.92, 8),
      mSteel,
      [{ x: -1.9, y: 0.46, z: 3.85 }, { x: -1.9, y: 0.46, z: 2.75 }]
    );
    const bar = new THREE.Mesh(this._geo(new THREE.CylinderGeometry(0.022, 0.022, 1.15, 8)), mSteel);
    bar.position.set(-1.9, 0.88, 3.3);
    bar.rotation.x = Math.PI / 2;
    this._world.add(bar);
  }

  /* ---------------- 3D Actions ---------------- */

  _addToCart(station) {
    if (this._checkingOut) return;
    if (this._cart.length >= 8) {
      this._sfx('warn');
      this._toast('🛍️ السلّة ممتلئة (الحد الأقصى 8 أغراض) — توجّه إلى Kasse 1 للدفع!');
      return;
    }
    this._cart.push(station);
    this._sfx('pickup');
    this._heldItem?.setItem('edeka_bag');
    this._heldItem?.playAction('raise', 0.45);
    this._updateHud();
    this._toast(`➕ أضفت ${station.icon} ${station.shortAr} — اذهب لـ Kasse 1`);
  }

  _run3DCheckout() {
    if (this._checkingOut || this._cart.length === 0) return;
    const rawTotal = this._cartTotal();
    const couponVal = Math.max(0, Number(gameState.state.meta?.edekaCouponValue) || 0);
    const appliedDiscount = Math.min(rawTotal, couponVal);
    const total = roundEuro(Math.max(0, rawTotal - appliedDiscount));
    const p = gameState.state.player;

    if ((p.money || 0) < total) {
      this._sfx('warn');
      this._toast(`💸 رصيدك لا يكفي (${fmtEuro(total)} €) — فرّغ جزء من السلة بالأعلى`);
      return;
    }

    this._checkingOut = true;
    this._joyVec = { x: 0, y: 0 };
    this._setInteractBtn(null);
    this._crosshairHud?.setTarget('');
    this._updateHud();

    const itemsToScan = [...this._cart];
    this._refreshKasseScreen('SCANNEN...');

    itemsToScan.forEach((it, idx) => {
      this._later(() => {
        if (this._disposed || !this._world) return;
        this._sfx('beep');
        const spec = EDEKA_BELT_GLBS[it.id];
        let beltObj = spec
          ? getCachedNormalizedClone(spec.file, {
              targetHeight: spec.targetHeight,
              targetLength: spec.targetLength,
              alignBottom: true,
              maxEnvIntensity: 0.38
            })
          : null;
        if (beltObj) {
          beltObj.position.set(3.27, 0.92, 1.45);
          if (it.id === 'backshop') beltObj.rotation.y = Math.PI / 2;
        } else {
          if (!this._beltGeo) {
            this._beltGeo = this._geo(new RoundedBoxGeometry(0.18, 0.14, 0.22, 1, 0.015));
          }
          beltObj = new THREE.Mesh(
            this._beltGeo,
            this._mat({ color: it.boxCol || '#facc15', roughness: 0.52 })
          );
          beltObj.position.set(3.27, 0.99, 1.45);
        }
        this._world.add(beltObj);
        this._beltItems.push({ mesh: beltObj, zEnd: 3.32 });
      }, idx * 240);
    });

    const waitMs = itemsToScan.length * 240 + 420;
    this._later(() => {
      if ((p.money || 0) < total) {
        this._checkingOut = false;
        this._sfx('warn');
        this._refreshKasseScreen('FEHLER');
        this._toast(`💸 تغيّر رصيدك وأصبح لا يكفي (${fmtEuro(total)} €)`);
        this._updateHud();
        return;
      }
      p.money = roundEuro((p.money || 0) - total);
      if (appliedDiscount > 0 && gameState.state.meta) {
        gameState.state.meta.edekaCouponValue = 0;
      }

      let totalMeals = 0;
      let totalPfand = 0;
      const needs = p.needs;

      for (const it of itemsToScan) {
        if (it.meals) totalMeals += it.meals;
        if (it.pfand) totalPfand += it.pfand;
        if (needs) {
          const clamp = (v, d) => Math.max(0, Math.min(100, (v ?? 70) + d));
          if (it.hunger) needs.hunger = clamp(needs.hunger, it.hunger);
          if (it.energy) needs.energy = clamp(needs.energy, it.energy);
          if (it.focus) needs.focus = clamp(needs.focus, it.focus);
          if (it.mood) needs.mood = clamp(needs.mood, it.mood);
        }
      }

      if (totalMeals > 0) addFridgeMeals(totalMeals);
      if (totalPfand > 0) addPfandBottles(totalPfand);

      ausbildungSystem.addTransaction(
        appliedDiscount > 0
          ? `🛒 EDEKA Kasse (${itemsToScan.length} أغراض · خصم قسيمة -${fmtEuro(appliedDiscount)} €)`
          : `🛒 EDEKA Kasse (${itemsToScan.length} أغراض)`,
        -total
      );
      eventBus.emit('hud:refresh');

      this._cart = [];
      this._paidAnything = true;
      this._checkingOut = false;
      this._sfx('cash');
      this._refreshKasseScreen('DANKE! ZAHLUNG OK');
      this._updateHud();

      const parts = [`-${fmtEuro(total)} €`];
      if (appliedDiscount > 0) parts.push(`🎟️ خصم قسيمة -${fmtEuro(appliedDiscount)} €`);
      if (totalMeals) parts.push(`+${totalMeals} وجبات للثلاجة`);
      if (totalPfand) parts.push(`+${totalPfand} Pfand`);
      this._toast(`🧾 تم الدفع بنجاح (${parts.join(' · ')}) — اخرج من الباب الزجاجي!`);
    }, waitMs);
  }

  _run3DPfandDeposit() {
    if (this._pfandBusy) return;
    const count = getPfandCount();
    if (count <= 0) {
      this._sfx('warn');
      this._toast('🍾 لا توجد قناني فارغة بحقيبتك — اشترِ مشروبات أو سلة طعام أولاً!');
      return;
    }

    this._pfandBusy = true;
    const prevHeld = this._heldItem?.getItem();
    this._heldItem?.setItem('pfand');

    const pulses = Math.min(count, 4);
    for (let i = 0; i < pulses; i++) {
      this._later(() => {
        this._heldItem?.playAction('deposit', 0.34);
        this._sfx('bottle');
      }, i * 300);
    }

    this._later(() => {
      const cash = roundEuro(count * 0.25);
      addPfandBottles(-count);
      const p = gameState.state.player;
      p.money = roundEuro((p.money || 0) + cash);
      ausbildungSystem.addTransaction(`♻️ EDEKA Pfandbon (${count}×0,25 €)`, cash);

      const c = ausbildungSystem.ensure();
      const xpGain = Math.min(10, count * 2);
      c.xp += xpGain;
      if (gameState.state.meta) gameState.state.meta.ausbildungXp = c.xp;
      if (p.needs) p.needs.mood = Math.min(100, (p.needs.mood ?? 75) + Math.min(8, count * 2));

      this._sfx('cash');
      if (prevHeld === 'edeka_bag') this._heldItem?.setItem('edeka_bag');
      else this._heldItem?.clear();
      this._pfandBusy = false;

      eventBus.emit('hud:refresh');
      this._updateHud();
      this._toast(`♻️ أرجعت ${count} قنينة واستلمت +${fmtEuro(cash)} € (+${xpGain} XP)!`);
    }, pulses * 300 + 180);
  }

  /* ---------------- Controls & 3D Crosshair Targeting ---------------- */

  _canMoveTo(x, z, r = 0.28) {
    if (x < -ROOM_HALF_W + 0.42 || x > ROOM_HALF_W - 0.42 || z < ROOM_MIN_Z + 0.45) return false;
    const inExitZone = Math.abs(x) < 1.32 && z >= ROOM_MAX_Z - 0.45 && z <= DOOR_Z + 0.6 && this._cart.length === 0;
    if (!inExitZone && z > ROOM_MAX_Z - 0.45) return false;
    for (const c of this._colliders) {
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return false;
    }
    return true;
  }

  _bindControls() {
    const joyZone = this.root.querySelector('#ed-joy-zone');
    const joyKnob = this.root.querySelector('#ed-joy-knob');
    const canvasWrap = this.root.querySelector('#ed-canvas-wrap');

    const onJoyDown = (e) => {
      if (this._exiting || this._checkingOut || this._dialogueOpen) return;
      e.stopPropagation();
      this._joyPointerId = e.pointerId;
      const r = joyZone.getBoundingClientRect();
      this._joyOrigin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      this._updateJoy(e.clientX, e.clientY, joyKnob);
    };
    const onMove = (e) => {
      if (this._exiting || this._dialogueOpen) return;
      if (e.pointerId === this._joyPointerId) {
        this._updateJoy(e.clientX, e.clientY, joyKnob);
      } else if (e.pointerId === this._lookPointerId) {
        const dx = e.clientX - this._lastLook.x;
        const dy = e.clientY - this._lastLook.y;
        this._lastLook = { x: e.clientX, y: e.clientY };
        this._yaw -= dx * 0.0046;
        this._pitch = Math.max(-0.6, Math.min(0.52, this._pitch - dy * 0.0038));
      }
    };
    const onUp = (e) => {
      if (e.pointerId === this._joyPointerId) {
        this._joyPointerId = null;
        this._joyVec = { x: 0, y: 0 };
        joyKnob.style.transform = 'translate(0px, 0px)';
      }
      if (e.pointerId === this._lookPointerId) this._lookPointerId = null;
    };
    const onLookDown = (e) => {
      if (this._exiting || this._dialogueOpen) return;
      if (e.target.closest('button') || e.target.closest('#ed-joy-zone')) return;
      this._lookPointerId = e.pointerId;
      this._lastLook = { x: e.clientX, y: e.clientY };
    };

    joyZone.addEventListener('pointerdown', onJoyDown);
    canvasWrap.addEventListener('pointerdown', onLookDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);

    const onKeyDown = (e) => {
      if (this._dialogueOpen || isFullScreenUIOverlayOpen(this.root)) return;
      this._keys[e.code] = true;
      if (e.code === 'KeyE') {
        if (this._currentInteract) this._triggerInteract(this._currentInteract);
        else if (this._tobiasTalkAvailable) this._openTobiasDialogue();
      }
    };
    const onKeyUp = (e) => { this._keys[e.code] = false; };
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

    this.root.querySelector('#ed-interact-btn').addEventListener('click', () => {
      if (this._currentInteract) this._triggerInteract(this._currentInteract);
    });
    this.root.querySelector('#ed-talk-btn')?.addEventListener('click', () => {
      if (this._tobiasTalkAvailable) this._openTobiasDialogue();
    });

    this.root.querySelector('#ed-clear-cart').addEventListener('click', () => {
      if (this._checkingOut || this._dialogueOpen) return;
      this._cart = [];
      if (!this._paidAnything) this._heldItem?.clear();
      this._sfx('pickup');
      this._updateHud();
      this._toast('🗑️ تم تفريغ السلة');
    });

    this._unbind = () => {
      joyZone.removeEventListener('pointerdown', onJoyDown);
      canvasWrap.removeEventListener('pointerdown', onLookDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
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
    const btn = this.root?.querySelector('#ed-interact-btn');
    if (!btn) return;
    btn.classList.remove('pay', 'pfand');
    if (found) {
      btn.textContent = found.label;
      if (found.cls) btn.classList.add(found.cls);
      btn.classList.add('visible');
    } else {
      btn.classList.remove('visible');
    }
  }

  _checkInteractables() {
    const talkBtn = this.root?.querySelector('#ed-talk-btn');
    if (this._exiting || this._checkingOut || this._pfandBusy || this._dialogueOpen) {
      this._tobiasTalkAvailable = false;
      this._setInteractBtn(null);
      talkBtn?.classList.remove('visible');
      this._crosshairHud?.setTarget('');
      return;
    }

    const candidates = [];

    // 1. Kasse 1 Checkout Counter (only when cart has items) or greet Tobias when cart is empty
    if (this._cart.length > 0) {
      candidates.push({
        id: 'checkout',
        cls: 'pay',
        x: 3.25,
        y: 1.15,
        z: 2.55,
        maxDist: 3.35,
        hitRadius: 1.25,
        minDot: 0.82,
        priority: 0.08,
        accent: '#4ade80',
        aimTag: `💳 Kasse 1 (${fmtEuro(this._cartTotal())} €)`,
        label: `💳 الدفع عند Kasse 1 (${fmtEuro(this._cartTotal())} €)`
      });
    } else if (this._cashierNpc) {
      candidates.push({
        id: 'greetTobias',
        x: 4.23,
        y: 1.45,
        z: 3.3,
        maxDist: 3.6,
        hitRadius: 1.0,
        minDot: 0.84,
        priority: 0.02,
        accent: '#38bdf8',
        aimTag: '💬 Tobias · EDEKA',
        label: this._tr('💬 تحدّث مع Tobias (Kasse 1)', '💬 Mit Tobias sprechen (Kasse 1)', '💬 Talk to Tobias (Checkout 1)')
      });
    }

    // 2. In-Store 3D Pfandautomat (aim directly at the green machine / intake slot!)
    const cnt = getPfandCount();
    candidates.push({
      id: 'pfand',
      cls: 'pfand',
      x: -5.4,
      y: 1.25,
      z: 3.15,
      maxDist: 3.1,
      hitRadius: 0.95,
      minDot: 0.85,
      priority: 0.05,
      accent: '#4ade80',
      aimTag: cnt > 0 ? `♻️ Pfandautomat (${cnt} 🍾 · +${fmtEuro(cnt * 0.25)} €)` : '♻️ Pfandautomat',
      label: cnt > 0
        ? `♻️ إدخال ${cnt} قنينة بالماكينة (+${fmtEuro(cnt * 0.25)} €)`
        : '♻️ ماكينة Pfand (لا توجد قناني بحقيبتك)'
    });

    // 3. Sliding Glass Exit Door (only when cart is empty)
    if (this._cart.length === 0) {
      candidates.push({
        id: 'exit',
        cls: 'pay',
        x: 0,
        y: 1.35,
        z: DOOR_Z,
        maxDist: 3.1,
        hitRadius: 1.3,
        minDot: 0.84,
        accent: '#4ade80',
        aimTag: '🚪 AUSGANG · Lindenstraße',
        label: '🚪 الخروج إلى الشارع (Lindenstraße)'
      });
    }

    // 4. All 5 Grocery Shelves & Counters
    for (const st of Object.values(SHOP_STATIONS)) {
      candidates.push({
        id: 'shelf',
        station: st,
        x: st.x,
        y: st.y,
        z: st.z,
        maxDist: st.maxDist,
        hitRadius: st.hitRadius,
        minDot: st.minDot,
        accent: '#facc15',
        aimTag: `${st.icon} ${st.shortAr}`,
        label: `➕ ${st.icon} ${st.nameAr} (${fmtEuro(st.price)} €)`
      });
    }

    const hit = pickCrosshairTarget(this._camera, candidates);
    this._setInteractBtn(hit);
    this._crosshairHud?.setTarget(hit ? hit.aimTag : '', hit?.accent || '#facc15');

    // Secondary talk button stays available near Kasse 1 even when cart has items (never blocks checkout)
    const distTobias = Math.hypot(this._playerPos.x - 4.23, this._playerPos.z - 3.3);
    const showSecondaryTalk = Boolean(this._cashierNpc && distTobias < 3.6 && hit?.id !== 'greetTobias');
    this._tobiasTalkAvailable = showSecondaryTalk;
    if (talkBtn) {
      if (showSecondaryTalk) {
        const lbl = this._tr('💬 تحدّث مع Tobias', '💬 Mit Tobias sprechen', '💬 Talk to Tobias');
        if (talkBtn.textContent !== lbl) talkBtn.textContent = lbl;
        talkBtn.classList.add('visible');
      } else {
        talkBtn.classList.remove('visible');
      }
    }
  }

  _openTobiasDialogue() {
    if (!this._cashierNpc || this._dialogueOpen || this._exiting || this._checkingOut || !this._dialogueUI) return;
    const clock = getScheduleClockSnapshot();
    const day = Math.max(1, Math.floor(Number(gameState.state?.time?.day) || 1));
    const memory = getEncounterRecord('tobias');
    const dialogue = buildCharacterDialogue('tobias', {
      sceneId: 'edeka',
      dow: clock.dow,
      hour: clock.hour,
      rain: 0,
      day,
      lang: this._lang(),
      memory
    });
    if (!dialogue) return;

    this._dialogueOpen = true;
    this._tobiasLocked = true;
    this._tobiasTalkAvailable = false;
    this._joyVec = { x: 0, y: 0 };
    this._setInteractBtn(null);
    this.root?.querySelector('#ed-talk-btn')?.classList.remove('visible');
    this._crosshairHud?.setTarget('');
    recordEncounterOpen('tobias', { day, openingId: dialogue.openingId });

    this._dialogueUI.open(dialogue, {
      onChoice: (ch) => {
        if (ch?.topicKey) recordEncounterTopic('tobias', ch.topicKey);
      },
      onClose: () => {
        this._dialogueOpen = false;
        this._tobiasLocked = false;
      }
    });
  }

  _triggerInteract(target) {
    if (!target || this._exiting || this._checkingOut || this._dialogueOpen) return;
    if (target.id === 'shelf' && target.station) this._addToCart(target.station);
    else if (target.id === 'checkout') this._run3DCheckout();
    else if (target.id === 'greetTobias') this._openTobiasDialogue();
    else if (target.id === 'pfand') this._run3DPfandDeposit();
    else if (target.id === 'exit') this._exitShop();
  }

  _exitShop() {
    if (this._exiting) return;
    this._exiting = true;
    this._joyVec = { x: 0, y: 0 };
    this._crosshairHud?.setTarget('');
    this._sfx('door');
    const paid = this._paidAnything;
    const cb = this.onExit;

    const veil = document.createElement('div');
    veil.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#0b0e13;opacity:0;pointer-events:none;transition:opacity 0.14s ease;';
    document.body.appendChild(veil);
    this._exitVeil = veil;
    requestAnimationFrame(() => { veil.style.opacity = '0.7'; });
    clearTimeout(this._exitTimer);
    this._exitTimer = setTimeout(() => {
      this._exitTimer = null;
      if (!this._active) {
        veil.remove();
        return;
      }
      this.destroy();
      cb({ bought: paid });
      veil.style.opacity = '0';
      setTimeout(() => veil.remove(), 180);
    }, 150);
  }

  /* ---------------- Main Loop ---------------- */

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
    this._updateWorldAnimations(dt, t);
    this._renderer.render(this._scene, this._camera);
  }

  _updateWalk(dt) {
    const blocked = this._exiting || this._checkingOut || this._dialogueOpen;
    let moveZ = blocked ? 0 : this._joyVec.y;
    let moveX = blocked ? 0 : this._joyVec.x;
    if (!blocked) {
      if (this._keys.KeyW || this._keys.ArrowUp) moveZ -= 1;
      if (this._keys.KeyS || this._keys.ArrowDown) moveZ += 1;
      if (this._keys.KeyA || this._keys.ArrowLeft) moveX -= 1;
      if (this._keys.KeyD || this._keys.ArrowRight) moveX += 1;
    }

    const len = Math.hypot(moveX, moveZ);
    const moving = len > 0.08 && !blocked;
    if (moving) {
      const nX = moveX / Math.max(1, len);
      const nZ = moveZ / Math.max(1, len);
      const speed = 3.15 * dt;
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

    if (!this._exiting && this._cart.length === 0 && this._playerPos.z > DOOR_Z - 0.14 && Math.abs(this._playerPos.x) < 1.32) {
      this._exitShop();
      return;
    }

    if (this._exitWarnCooldown > 0) this._exitWarnCooldown -= dt;
    if (this._cart.length > 0 && this._playerPos.z > ROOM_MAX_Z - 0.56 && Math.abs(this._playerPos.x) < 1.4 && this._exitWarnCooldown <= 0) {
      this._exitWarnCooldown = 3.5;
      this._sfx('warn');
      this._toast('💳 معك أغراض بالسلة! ادفع عند Kasse 1 أو فرّغ السلة قبل الخروج');
    }

    const bob = moving ? Math.sin(this._walkBob) * 0.034 : 0;
    this._camera.position.set(this._playerPos.x, EYE_H + bob, this._playerPos.z);
    this._camera.rotation.y = this._yaw;
    this._camera.rotation.x = this._pitch;
    this._camera.updateMatrixWorld();

    this._checkInteractables();

    this._hands?.update(dt, { moving, speed: len * 3.15, bobTime: this._walkBob });
    this._heldItem?.update(dt, { moving, bobTime: this._walkBob });
  }

  _updateWorldAnimations(dt, t) {
    if (this._slideDoorL && this._slideDoorR) {
      const near = Math.hypot(this._playerPos.x, this._playerPos.z - DOOR_Z) < 2.9;
      this._doorOpen += ((near ? 1 : 0) - this._doorOpen) * Math.min(1, dt * 6);
      this._slideDoorL.position.x = -0.76 - this._doorOpen * 1.15;
      this._slideDoorR.position.x = 0.76 + this._doorOpen * 1.15;
    }

    for (let i = this._beltItems.length - 1; i >= 0; i--) {
      const b = this._beltItems[i];
      b.mesh.position.z += dt * 1.35;
      if (b.mesh.position.z >= b.zEnd) {
        this._world.remove(b.mesh);
        this._beltItems.splice(i, 1);
      }
    }

    if (this._cashierTorso) {
      this._cashierTorso.position.y = this._cashierBaseY + Math.sin(t * 2.1) * 0.01;
    }
    if (this._cashierHead) {
      this._cashierHead.rotation.y = Math.sin(t * 0.9) * 0.18;
    }

    if (this._kasseBeacon?.visible) {
      const s = 0.92 + Math.sin(t * 4.5) * 0.08;
      this._kasseBeacon.scale.set(s, 1, s);
    }
    if (this._pfandRingMat) {
      this._pfandRingMat.emissiveIntensity = 1.0 + Math.sin(t * 4.0) * 0.4;
    }
  }

  destroy() {
    this._active = false;
    this._disposed = true;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    clearTimeout(this._toastTimer);
    this._toastTimer = null;
    this._dialogueUI?.destroy();
    this._dialogueUI = null;
    this._dialogueOpen = false;
    this._tobiasLocked = false;
    this._tobiasTalkAvailable = false;
    this._pendingTimers.forEach((id) => clearTimeout(id));
    this._pendingTimers = [];
    if (this._unbind) {
      this._unbind();
      this._unbind = null;
    }
    this._audioCtx = null;
    this._crosshairHud?.destroy();
    this._crosshairHud = null;
    clearTimeout(this._exitTimer);
    this._exitTimer = null;
    this._exitVeil?.remove();
    this._exitVeil = null;
    this._shadows?.dispose();
    this._heldItem?.dispose();
    this._hands?.dispose();

    const geos = new Set(this._geometries);
    const mats = new Set(this._materials);
    const texs = new Set(this._textures);
    if (this._scene) {
      this._scene.traverse((obj) => {
        if (obj.geometry) geos.add(obj.geometry);
        if (obj.material) {
          const list = Array.isArray(obj.material) ? obj.material : [obj.material];
          list.forEach((m) => {
            if (!m) return;
            mats.add(m);
            ['map', 'bumpMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap'].forEach((k) => {
              if (m[k]) texs.add(m[k]);
            });
          });
        }
      });
      this._scene = null;
    }
    geos.forEach((g) => safeDisposeGeo(g));
    mats.forEach((m) => safeDisposeMat(m, false));
    texs.forEach((t) => safeDisposeTex(t));

    this._geometries.clear();
    this._materials.clear();
    this._matCache.clear();
    this._texCache.clear();
    this._textures = [];
    this._beltItems = [];
    this._beltGeo = null;
    this._kasseCanvas = null;
    this._kasseCtx = null;
    this._kasseTex = null;
    this._kasseScreenMat = null;
    this._pfandRingMat = null;
    this._kasseBeacon = null;
    this._slideDoorL = null;
    this._slideDoorR = null;
    this._cashierHead = null;
    this._cashierTorso = null;
    this._cashierNpc = null;
    this._world = null;
    this._handsPivot = null;
    if (this._renderer) {
      disposeRendererPMREM(this._renderer);
      this._renderer.dispose();
      this._renderer.forceContextLoss();
      this._renderer = null;
    }
    this.root?.remove();
    document.getElementById('edeka-shop-styles')?.remove();
  }
}
