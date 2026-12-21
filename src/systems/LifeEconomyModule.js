import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { ausbildungSystem } from './AusbildungSystem.js';
import { isAimedAtPoint, createCrosshairHUD } from './CrosshairAimSystem.js';

let activeModalEl = null;
let sharedAudioCtx = null;

/* ============================================================================
 * Audio Feedback (Supermarket Scanner, Bottle Clink, Receipt Printer, Sizzle)
 * ============================================================================ */

function getAudioCtx() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!sharedAudioCtx) sharedAudioCtx = new Ctx();
    if (sharedAudioCtx.state === 'suspended') sharedAudioCtx.resume();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function playEcoSfx(type) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  const tone = (freq, dur, vol = 0.08, wave = 'sine', delay = 0, freqEnd = null) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now + delay);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, now + delay + dur);
    g.gain.setValueAtTime(0.0001, now + delay);
    g.gain.exponentialRampToValueAtTime(vol, now + delay + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(now + delay);
    osc.stop(now + delay + dur + 0.02);
  };

  try {
    if (type === 'bottle') {
      tone(1480, 0.07, 0.08, 'triangle', 0, 1120);
      tone(1980, 0.05, 0.05, 'sine', 0.04, 1650);
      tone(135, 0.16, 0.045, 'sawtooth', 0.05, 110);
    } else if (type === 'receipt') {
      tone(880, 0.09, 0.09, 'triangle', 0);
      tone(1174, 0.11, 0.09, 'triangle', 0.08);
      tone(1568, 0.18, 0.1, 'triangle', 0.17);
    } else if (type === 'beep') {
      tone(2150, 0.09, 0.09, 'square', 0);
    } else if (type === 'cook') {
      tone(523, 0.09, 0.08, 'sine', 0);
      tone(659, 0.1, 0.08, 'sine', 0.08);
      tone(784, 0.16, 0.09, 'sine', 0.16);
    } else if (type === 'coffee') {
      tone(440, 0.14, 0.06, 'triangle', 0, 620);
      tone(784, 0.16, 0.08, 'sine', 0.12);
    } else if (type === 'warn') {
      tone(240, 0.14, 0.09, 'sawtooth', 0, 180);
    }
  } catch {
    // Ignore Web Audio errors
  }
}

/* ============================================================================
 * Inventory & Formatting Helpers
 * ============================================================================ */

function roundEuro(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function fmtEuro(n) {
  return roundEuro(n).toFixed(2).replace('.', ',');
}

export function getPfandCount() {
  const inv = gameState.state.player?.inventory;
  if (!Array.isArray(inv)) return 0;
  return inv.reduce((sum, it) => {
    if (it && (it.id === 'bottle' || it.id === 'pfand_bottle')) {
      return sum + (Number(it.qty) || 0);
    }
    return sum;
  }, 0);
}

export function addPfandBottles(delta) {
  const p = gameState.state.player;
  if (!p || !delta) return getPfandCount();
  if (!Array.isArray(p.inventory)) p.inventory = [];

  let entry = p.inventory.find((it) => it && (it.id === 'bottle' || it.id === 'pfand_bottle'));
  if (!entry && delta > 0) {
    entry = { id: 'bottle', icon: '🍾', name: 'قنينة فارغة', nameDe: 'Leergut', qty: 0 };
    p.inventory.push(entry);
  }
  if (entry) {
    entry.qty = Math.max(0, (Number(entry.qty) || 0) + delta);
    if (entry.qty === 0) {
      p.inventory = p.inventory.filter((it) => it !== entry);
    }
  }
  eventBus.emit('hud:refresh');
  return getPfandCount();
}

export function getFridgeMeals() {
  ausbildungSystem.ensure();
  return Math.max(0, Math.floor(Number(gameState.state.player?.fridgeMeals) || 0));
}

export function addFridgeMeals(delta) {
  ausbildungSystem.ensure();
  const p = gameState.state.player;
  p.fridgeMeals = Math.max(0, Math.floor((Number(p.fridgeMeals) || 0) + delta));
  eventBus.emit('hud:refresh');
  return p.fridgeMeals;
}

/* ============================================================================
 * Shared Compact Styles & Modal Host (Apartment Fridge stays compact & clear)
 * ============================================================================ */

function injectEcoStyles() {
  if (document.getElementById('azubi-life-eco-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-life-eco-styles';
  s.textContent = `
    .le-backdrop {
      position: fixed; inset: 0; z-index: 9700;
      background: rgba(2, 6, 23, 0.52);
      backdrop-filter: blur(4px);
      display: flex; align-items: flex-end; justify-content: center;
      padding: 14px;
      pointer-events: auto !important;
      user-select: none; -webkit-user-select: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .le-backdrop * { box-sizing: border-box; }
    .le-card {
      width: min(460px, 95vw);
      max-height: 78dvh; overflow-y: auto;
      background: linear-gradient(160deg, rgba(15, 23, 42, 0.96) 0%, rgba(22, 34, 58, 0.96) 100%);
      border: 1px solid rgba(56, 189, 248, 0.42);
      border-radius: 20px; padding: 14px 16px;
      box-shadow: 0 22px 55px rgba(0, 0, 0, 0.72);
    }
    .le-head {
      display: flex; justify-content: space-between; align-items: center; gap: 10px;
      margin-bottom: 10px; padding-bottom: 8px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.2);
    }
    .le-title { margin: 0; font-size: 0.98rem; font-weight: 800; }
    .le-close {
      background: rgba(239, 68, 68, 0.22); color: #fecaca;
      border: 1px solid rgba(239, 68, 68, 0.45);
      border-radius: 9px; padding: 4px 10px;
      font-weight: 800; font-size: 0.82rem;
      cursor: pointer; touch-action: manipulation;
    }
    .le-stats {
      display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px;
      margin-bottom: 10px;
    }
    .le-stat {
      background: rgba(2, 6, 23, 0.56);
      border: 1px solid rgba(148, 163, 184, 0.22);
      border-radius: 10px; padding: 7px 6px; text-align: center;
    }
    .le-stat-v { font-size: 0.9rem; font-weight: 900; color: #38bdf8; }
    .le-stat-l { font-size: 0.66rem; color: #94a3b8; margin-top: 2px; }
    .le-list { display: flex; flex-direction: column; gap: 7px; }
    .le-item {
      background: rgba(15, 23, 42, 0.86);
      border: 1px solid rgba(148, 163, 184, 0.26);
      border-radius: 12px; padding: 9px 11px;
      display: flex; justify-content: space-between; align-items: center; gap: 9px;
    }
    .le-item.highlight {
      border-color: rgba(74, 222, 128, 0.55);
      background: rgba(20, 83, 45, 0.22);
    }
    .le-item-t { font-weight: 800; font-size: 0.83rem; color: #f8fafc; }
    .le-item-d { font-size: 0.72rem; color: #94a3b8; margin-top: 2px; line-height: 1.35; }
    .le-btn {
      border: none; border-radius: 10px; padding: 8px 12px;
      font-weight: 800; font-size: 0.78rem;
      cursor: pointer; white-space: nowrap;
      touch-action: manipulation; pointer-events: auto !important;
    }
    .le-btn:disabled { opacity: 0.48; cursor: default; }
    .le-btn-grn { background: linear-gradient(135deg, #4ade80, #16a34a); color: #022c22; }
    .le-btn-yel { background: linear-gradient(135deg, #facc15, #eab308); color: #1e293b; }
    .le-btn-sec {
      background: rgba(30, 41, 59, 0.9);
      border: 1px solid rgba(148, 163, 184, 0.35);
      color: #e2e8f0;
    }
    .le-note {
      margin-top: 8px; font-size: 0.75rem; text-align: center;
      color: #7dd3fc; min-height: 16px; font-weight: 700;
    }
  `;
  document.head.appendChild(s);
}

export function closeLifeEconomyModals() {
  if (activeModalEl) {
    activeModalEl.remove();
    activeModalEl = null;
  }
}

function createModalHost(onBackdropClose) {
  closeLifeEconomyModals();
  injectEcoStyles();

  const backdrop = document.createElement('div');
  backdrop.className = 'le-backdrop';
  backdrop.addEventListener('pointerdown', (e) => e.stopPropagation());
  backdrop.addEventListener('pointermove', (e) => e.stopPropagation());
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop && typeof onBackdropClose === 'function') {
      onBackdropClose();
    }
  });

  const card = document.createElement('div');
  card.className = 'le-card';
  card.dir = 'rtl';
  backdrop.appendChild(card);
  document.body.appendChild(backdrop);
  activeModalEl = backdrop;
  return { backdrop, card };
}

/* ============================================================================
 * Apartment Fridge Bottom-Sheet
 * ============================================================================ */

export function openFridgeModal({
  onMealEaten = () => {},
  onEspressoBrewed = () => {},
  onClose = () => {}
} = {}) {
  ausbildungSystem.ensure();

  const finish = () => {
    closeLifeEconomyModals();
    onClose();
  };

  const { card } = createModalHost(finish);

  const render = (note = '') => {
    const p = gameState.state.player;
    const needs = p.needs || {};
    const money = roundEuro(p.money || 0);
    const meals = getFridgeMeals();
    const hasEspresso = ausbildungSystem.hasUpgrade('espresso');
    const today = Number(gameState.state.time?.day) || 1;
    const brewedToday = (gameState.state.meta?.lastEspressoDay || 0) === today;
    const isFull = (needs.hunger ?? 80) > 88;

    card.innerHTML = `
      <div class="le-head">
        <h3 class="le-title">🧊 ثلاجة ومطبخ الشقة</h3>
        <button type="button" class="le-close" id="le-close">✕</button>
      </div>

      <div class="le-stats">
        <div class="le-stat">
          <div class="le-stat-v" style="color:${meals > 0 ? '#4ade80' : '#f87171'};">${meals} 🥘</div>
          <div class="le-stat-l">وجبات بالثلاجة</div>
        </div>
        <div class="le-stat">
          <div class="le-stat-v" style="color:#fbbf24;">${Math.round(needs.hunger ?? 80)}%</div>
          <div class="le-stat-l">الشبع</div>
        </div>
        <div class="le-stat">
          <div class="le-stat-v" style="color:#38bdf8;">${Math.round(needs.energy ?? 85)}%</div>
          <div class="le-stat-l">الطاقة</div>
        </div>
      </div>

      <div class="le-list">
        <div class="le-item ${meals > 0 ? 'highlight' : ''}">
          <div>
            <div class="le-item-t">🍳 طبخ وجبة بيتية من الثلاجة</div>
            <div class="le-item-d">
              ${
                meals > 0
                  ? 'مجاناً (تستهلك وجبة واحدة) · +38 شبع · +14 طاقة · +8 مزاج'
                  : 'الثلاجة فاضية! انزل للشارع وادخل سوبرماركت EDEKA لتعبّيها.'
              }
            </div>
          </div>
          <button type="button" class="le-btn le-btn-grn" id="le-cook-home" ${meals <= 0 || isFull ? 'disabled' : ''}>
            ${meals <= 0 ? 'فارغة' : isFull ? 'شبعان' : 'طبخ (0 €)'}
          </button>
        </div>

        <div class="le-item">
          <div>
            <div class="le-item-t">☕ تحضير إسبريسو (ماكينتك الخاصة)</div>
            <div class="le-item-d">
              ${
                hasEspresso
                  ? brewedToday
                    ? 'شربت فنجانك اليومي — متاح مجدداً غداً!'
                    : 'مجاناً يومياً · +24 طاقة · +15 تركيز (أو وجّه النقطة عالماكينة 3D!)'
                  : '🔒 اشترِ ماكينة الإسبريسو من الهاتف (140 €) لتظهر 3D بمطبخك!'
              }
            </div>
          </div>
          <button type="button" class="le-btn le-btn-yel" id="le-espresso" ${!hasEspresso || brewedToday ? 'disabled' : ''}>
            ${!hasEspresso ? '🔒 مقفل' : brewedToday ? '✓ تم' : 'تحضير'}
          </button>
        </div>

        <div class="le-item">
          <div>
            <div class="le-item-t">🛵 طلب طعام سريع (Lieferando)</div>
            <div class="le-item-d">طوارئ إذا الثلاجة فاضية · +42 شبع · +1 قنينة Pfand</div>
          </div>
          <button type="button" class="le-btn le-btn-sec" id="le-delivery" ${money < 12 || isFull ? 'disabled' : ''}>
            ${isFull ? 'شبعان' : '12,00 €'}
          </button>
        </div>
      </div>

      <div class="le-note">${note}</div>
    `;

    card.querySelector('#le-close')?.addEventListener('click', finish);

    card.querySelector('#le-cook-home')?.addEventListener('click', () => {
      if (getFridgeMeals() <= 0 || (needs.hunger ?? 80) > 88) return;
      addFridgeMeals(-1);
      needs.hunger = Math.min(100, (needs.hunger ?? 70) + 38);
      needs.energy = Math.min(100, (needs.energy ?? 80) + 14);
      needs.mood = Math.min(100, (needs.mood ?? 75) + 8);
      needs.stress = Math.max(0, (needs.stress ?? 15) - 5);
      timeSystem.advanceMinutes(20);

      playEcoSfx('cook');
      onMealEaten();
      eventBus.emit('hud:refresh');
      const msg = `🍳 طبخت وجبة بيتية مجانية! (المتبقي بالثلاجة: ${getFridgeMeals()} وجبات)`;
      eventBus.emit('ui:toast', msg);
      render(msg);
    });

    card.querySelector('#le-espresso')?.addEventListener('click', () => {
      if (!hasEspresso || brewedToday) return;
      gameState.state.meta = gameState.state.meta || {};
      gameState.state.meta.lastEspressoDay = today;
      needs.energy = Math.min(100, (needs.energy ?? 75) + 24);
      needs.focus = Math.min(100, (needs.focus ?? 70) + 15);
      needs.mood = Math.min(100, (needs.mood ?? 75) + 6);

      playEcoSfx('coffee');
      onEspressoBrewed();
      eventBus.emit('hud:refresh');
      const msg = '☕ إسبريسو طازج! (+24 طاقة · +15 تركيز)';
      eventBus.emit('ui:toast', msg);
      render(msg);
    });

    card.querySelector('#le-delivery')?.addEventListener('click', () => {
      if ((p.money || 0) < 12) {
        playEcoSfx('warn');
        render('💸 لا يوجد رصيد كافٍ للطلب (12 €)');
        return;
      }
      p.money = roundEuro((p.money || 0) - 12);
      ausbildungSystem.addTransaction('🛵 طلب طعام Lieferando', -12);
      addPfandBottles(1);
      needs.hunger = Math.min(100, (needs.hunger ?? 70) + 42);
      needs.energy = Math.min(100, (needs.energy ?? 80) + 12);
      needs.mood = Math.min(100, (needs.mood ?? 75) + 10);

      playEcoSfx('cook');
      onMealEaten();
      eventBus.emit('hud:refresh');
      const msg = '🛵 وصل طلب Lieferando (-12 € · +1 قنينة Pfand)';
      eventBus.emit('ui:toast', msg);
      render(msg);
    });
  };

  render();
}

/* ============================================================================
 * 3D Street Immersion Enhancer (With Crosshair Gaze Targeting!)
 * ============================================================================ */

const SHOP_TX_LABELS = {
  bakery: '🥨 Bäckerei Müller (فطور)',
  spaeti: '🥤 Späti (مشروب + Pfand)',
  apotheke: '💊 Apotheke (فيتامينات)',
  doener: '🥙 Döner Kebab',
  cafe: '☕ Café am Markt'
};

export function enhanceStreetScene(street, deps = {}) {
  if (!street || street._ecoEnhanced) return street;
  street._ecoEnhanced = true;

  const { EdekaShopScene = null, HeldItemRig = null, applyVisualUpgrade = null } = deps;

  let activeShop = null;
  let activeShopVisual = null;
  let pfandBusy = false;
  let heldClearTimer = null;

  // 1. Apply PBR Environment Map reflections & micro-bump to the street
  const streetVisual =
    applyVisualUpgrade && street._scene
      ? applyVisualUpgrade(street._scene, street._renderer || null, { preset: 'street' })
      : null;

  // 2. Attach reactive Crosshair HUD to street root
  const streetDot = street.root?.querySelector('.gs-crosshair') || null;
  const crosshairHud = createCrosshairHUD({
    parent: street.root || document.body,
    existingDot: streetDot,
    zIndex: 48
  });

  // 3. Attach 3D Held Item Rig directly to the street camera
  const heldRig = HeldItemRig && street._camera ? new HeldItemRig(street._camera) : null;
  let rigRaf = null;
  let rigLast = performance.now();
  let rigBob = 0;

  if (heldRig) {
    const tickRig = (now) => {
      if (!street._active) return;
      rigRaf = requestAnimationFrame(tickRig);
      const dt = Math.min((now - rigLast) / 1000, 0.05);
      rigLast = now;
      const j = street._joyVec || { x: 0, y: 0 };
      const moving = street.phase === 'street' && Math.hypot(j.x, j.y) > 0.12;
      if (moving) rigBob += dt * 9.0;
      else rigBob = 0;
      heldRig.update(dt, { moving, bobTime: rigBob });
    };
    rigRaf = requestAnimationFrame(tickRig);
  }

  const holdTemporaryItem = (type, action = 'drink', clearAfterMs = 6500) => {
    if (!heldRig) return;
    clearTimeout(heldClearTimer);
    heldRig.setItem(type);
    if (action) heldRig.playAction(action, 0.72);
    if (clearAfterMs > 0) {
      heldClearTimer = setTimeout(() => {
        if (heldRig.getItem() === type) heldRig.clear();
      }, clearAfterMs);
    }
  };

  const runStreet3DPfand = () => {
    if (pfandBusy) return;
    const count = getPfandCount();
    if (count <= 0) {
      playEcoSfx('warn');
      street._toast?.('🍾 لا توجد قناني فارغة — اشترِ مشروباً من Späti أو EDEKA أولاً!');
      return;
    }

    pfandBusy = true;
    clearTimeout(heldClearTimer);
    const prevHeld = heldRig?.getItem();
    heldRig?.setItem('pfand');

    const pulses = Math.min(count, 4);
    for (let i = 0; i < pulses; i++) {
      setTimeout(() => {
        if (!street._active) return;
        heldRig?.playAction('deposit', 0.34);
        playEcoSfx('bottle');
      }, i * 290);
    }

    setTimeout(() => {
      if (!street._active) return;
      const cash = roundEuro(count * 0.25);
      addPfandBottles(-count);
      const p = gameState.state.player;
      p.money = roundEuro((p.money || 0) + cash);
      ausbildungSystem.addTransaction(`♻️ Pfandbon الشارع (${count}×0,25 €)`, cash);

      const c = ausbildungSystem.ensure();
      const xpGain = Math.min(10, count * 2);
      c.xp += xpGain;
      if (gameState.state.meta) gameState.state.meta.ausbildungXp = c.xp;
      if (p.needs) p.needs.mood = Math.min(100, (p.needs.mood ?? 75) + Math.min(8, count * 2));

      playEcoSfx('receipt');
      if (prevHeld === 'edeka_bag') heldRig?.setItem('edeka_bag');
      else heldRig?.clear();
      pfandBusy = false;

      street._updateHudStats?.();
      eventBus.emit('hud:refresh');
      street._toast?.(`♻️ أرجعت ${count} قناني واستلمت +${fmtEuro(cash)} € (+${xpGain} XP)!`);
    }, pulses * 290 + 180);
  };

  const origCheck = street._checkInteractables.bind(street);
  const origTrigger = street._triggerInteract.bind(street);
  const origDestroy = street.destroy.bind(street);

  street._checkInteractables = function () {
    origCheck();

    const inActiveStreet =
      this.phase === 'street' &&
      !pfandBusy &&
      !this._homeDoorEntering &&
      !this._enteringDest &&
      this._busState !== 'arrivedDest' &&
      !this._busRig?.isPointInsideBus(this._playerPos.x, this._playerPos.z);

    if (!inActiveStreet) {
      crosshairHud.setTarget('');
      return;
    }

    // 1. TRUE 3D CROSSHAIR AIM check for the street Pfandautomat at (-1.0, 1.15, 5.5)!
    const aimedAtPfand =
      this._camera &&
      isAimedAtPoint(this._camera, {
        x: -1.0,
        y: 1.15,
        z: 5.5,
        maxDist: 3.2,
        hitRadius: 0.92,
        minDot: 0.89
      });

    if (aimedAtPfand) {
      const cnt = getPfandCount();
      const label = cnt > 0
        ? this._tr(
            `♻️ إدخال ${cnt} قنينة بالماكينة (+${fmtEuro(cnt * 0.25)} €)`,
            `♻️ ${cnt} Flaschen einwerfen (+${fmtEuro(cnt * 0.25)} €)`,
            `♻️ Deposit ${cnt} Bottles (+${fmtEuro(cnt * 0.25)} €)`
          )
        : this._tr('♻️ ماكينة Pfand (لا توجد قناني)', '♻️ Pfandautomat (Kein Leergut)', '♻️ Pfand Machine (No Bottles)');

      this._setInteractButton({
        id: 'pfandautomat',
        style: cnt > 0 ? 'success' : undefined,
        label
      });
      crosshairHud.setTarget(cnt > 0 ? `♻️ Pfandautomat (+${fmtEuro(cnt * 0.25)} €)` : '♻️ Pfandautomat', '#4ade80');
      return;
    }

    // 2. If street interactable carries coordinates, require looking toward it!
    const cur = this._currentInteract;
    if (cur && this._camera && Number.isFinite(Number(cur.x)) && Number.isFinite(Number(cur.z))) {
      const aimed = isAimedAtPoint(this._camera, {
        x: Number(cur.x),
        y: Number.isFinite(Number(cur.y)) ? Number(cur.y) : 1.35,
        z: Number(cur.z),
        maxDist: 5.5,
        hitRadius: 1.35,
        minDot: 0.78
      });
      if (!aimed) {
        this._setInteractButton(null);
        crosshairHud.setTarget('');
        return;
      }
    }

    // 3. Upgrade EDEKA prompt to Walk-in 3D Supermarket
    if (this._currentInteract?.id === 'edeka') {
      const lbl = this._tr(
        `🚪 دخول سوبرماركت EDEKA (الثلاجة: ${getFridgeMeals()} وجبات)`,
        `🚪 EDEKA betreten (Kühlschrank: ${getFridgeMeals()})`,
        `🚪 Enter 3D EDEKA Supermarket (Fridge: ${getFridgeMeals()})`
      );
      this._setInteractButton({ ...this._currentInteract, style: 'success', label: lbl });
      crosshairHud.setTarget('🛒 EDEKA Supermarkt', '#facc15');
      return;
    }

    // 4. Reflect any other active street target on the reactive crosshair
    if (this._currentInteract?.label) {
      crosshairHud.setTarget(this._currentInteract.label, '#38bdf8');
    } else {
      crosshairHud.setTarget('');
    }
  };

  street._triggerInteract = function (target) {
    if (!target || pfandBusy || this._homeDoorEntering || this._enteringDest) return;

    if (target.id === 'pfandautomat') {
      runStreet3DPfand();
      return;
    }

    if (target.id === 'edeka' && EdekaShopScene) {
      this.phase = 'modal';
      this._joyVec = { x: 0, y: 0 };
      this._setHandsVisible?.(false);
      this._setInteractButton(null);
      crosshairHud.setTarget('');
      crosshairHud.setVisible(false);

      activeShop = new EdekaShopScene({
        onExit: ({ bought = false } = {}) => {
          activeShopVisual?.dispose?.();
          activeShopVisual = null;
          activeShop = null;
          if (!this._active) return;
          this.phase = 'street';
          crosshairHud.setVisible(true);
          this._setHandsVisible?.(true);
          this._updateHudStats?.();
          if (bought) {
            holdTemporaryItem('edeka_bag', 'raise', 0);
            this._toast?.('🛍️ معك كيس EDEKA — ارجع لشقتك لتطبخ من الثلاجة!');
          }
        }
      });

      if (applyVisualUpgrade && activeShop._scene) {
        activeShopVisual = applyVisualUpgrade(activeShop._scene, activeShop._renderer || null, { preset: 'shop' });
      }
      return;
    }

    const beforeMoney = roundEuro(gameState.state.player?.money || 0);
    origTrigger(target);
    const afterMoney = roundEuro(gameState.state.player?.money || 0);
    const diff = roundEuro(afterMoney - beforeMoney);

    if (diff !== 0 && SHOP_TX_LABELS[target.id]) {
      ausbildungSystem.addTransaction(SHOP_TX_LABELS[target.id], diff);
      eventBus.emit('hud:refresh');

      if (target.id === 'bakery' || target.id === 'cafe') {
        holdTemporaryItem('coffee', 'drink', 7000);
      } else if (target.id === 'doener') {
        holdTemporaryItem('doener', 'drink', 7000);
      } else if (target.id === 'spaeti') {
        holdTemporaryItem('pfand', 'drink', 5500);
      }
    }
  };

  street.destroy = function () {
    clearTimeout(heldClearTimer);
    if (rigRaf) {
      cancelAnimationFrame(rigRaf);
      rigRaf = null;
    }
    if (activeShopVisual) {
      activeShopVisual.dispose();
      activeShopVisual = null;
    }
    if (activeShop) {
      activeShop.destroy();
      activeShop = null;
    }
    crosshairHud.destroy();
    heldRig?.dispose();
    streetVisual?.dispose();
    closeLifeEconomyModals();
    origDestroy();
  };

  return street;
}
