import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { ausbildungSystem } from './AusbildungSystem.js';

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
      // Hollow PET/glass clink + short conveyor hum
      tone(1480, 0.07, 0.08, 'triangle', 0, 1120);
      tone(1980, 0.05, 0.05, 'sine', 0.04, 1650);
      tone(135, 0.16, 0.045, 'sawtooth', 0.05, 110);
    } else if (type === 'receipt') {
      // Cash chime + thermal paper print burst
      tone(880, 0.09, 0.09, 'triangle', 0);
      tone(1174, 0.11, 0.09, 'triangle', 0.08);
      tone(1568, 0.18, 0.1, 'triangle', 0.17);
    } else if (type === 'beep') {
      // Authentic German supermarket barcode scanner beep
      tone(2150, 0.09, 0.09, 'square', 0);
    } else if (type === 'cook') {
      // Warm kitchen chime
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
 * Shared Styles & Modal Host
 * ============================================================================ */

function injectEcoStyles() {
  if (document.getElementById('azubi-life-eco-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-life-eco-styles';
  s.textContent = `
    .le-backdrop {
      position: fixed; inset: 0; z-index: 9700;
      background: rgba(2, 6, 23, 0.78);
      backdrop-filter: blur(10px);
      display: flex; align-items: center; justify-content: center;
      padding: 14px;
      pointer-events: auto !important;
      user-select: none; -webkit-user-select: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .le-backdrop * { box-sizing: border-box; }
    .le-card {
      width: min(500px, 95vw);
      max-height: 90dvh; overflow-y: auto;
      background: linear-gradient(160deg, #0f172a 0%, #16223a 100%);
      border: 1px solid rgba(56, 189, 248, 0.4);
      border-radius: 20px; padding: 16px 18px;
      box-shadow: 0 26px 65px rgba(0, 0, 0, 0.72);
    }
    .le-head {
      display: flex; justify-content: space-between; align-items: center; gap: 10px;
      margin-bottom: 12px; padding-bottom: 10px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.2);
    }
    .le-title { margin: 0; font-size: 1.02rem; font-weight: 800; }
    .le-close {
      background: rgba(239, 68, 68, 0.22); color: #fecaca;
      border: 1px solid rgba(239, 68, 68, 0.45);
      border-radius: 9px; padding: 5px 11px;
      font-weight: 800; font-size: 0.84rem;
      cursor: pointer; touch-action: manipulation;
    }
    .le-stats {
      display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px;
      margin-bottom: 12px;
    }
    .le-stat {
      background: rgba(2, 6, 23, 0.56);
      border: 1px solid rgba(148, 163, 184, 0.22);
      border-radius: 11px; padding: 8px 6px; text-align: center;
    }
    .le-stat-v { font-size: 0.94rem; font-weight: 900; color: #38bdf8; }
    .le-stat-l { font-size: 0.68rem; color: #94a3b8; margin-top: 2px; }

    /* Pfandautomat Screen & Intake */
    .le-pfand-screen {
      background: #06281c;
      border: 2px solid #22c55e;
      border-radius: 14px; padding: 12px;
      margin-bottom: 12px;
      box-shadow: inset 0 0 22px rgba(34, 197, 94, 0.22);
    }
    .le-pfand-slot {
      width: 82px; height: 82px; margin: 4px auto 10px;
      border-radius: 50%;
      background: radial-gradient(circle at 50% 50%, #020617 52%, #064e3b 78%, #22c55e 100%);
      border: 3px solid #4ade80;
      display: flex; align-items: center; justify-content: center;
      font-size: 1.9rem;
      box-shadow: 0 0 20px rgba(34, 197, 94, 0.4);
      transition: transform 0.16s ease, box-shadow 0.16s ease;
    }
    .le-pfand-slot.feed {
      transform: scale(0.92);
      box-shadow: 0 0 32px rgba(74, 222, 128, 0.85);
    }
    .le-receipt {
      background: #f8fafc; color: #0f172a;
      border-radius: 10px; padding: 12px;
      margin-bottom: 12px; text-align: center;
      font-family: ui-monospace, Consolas, monospace;
      border: 2px dashed #94a3b8;
    }
    .le-barcode {
      height: 26px; margin: 8px auto 4px; width: 78%;
      background: repeating-linear-gradient(
        90deg,
        #0f172a 0px, #0f172a 2px,
        transparent 2px, transparent 5px,
        #0f172a 5px, #0f172a 8px,
        transparent 8px, transparent 10px
      );
    }

    /* Item Cards & Action Buttons */
    .le-list { display: flex; flex-direction: column; gap: 8px; }
    .le-item {
      background: rgba(15, 23, 42, 0.84);
      border: 1px solid rgba(148, 163, 184, 0.26);
      border-radius: 13px; padding: 10px 12px;
      display: flex; justify-content: space-between; align-items: center; gap: 10px;
    }
    .le-item.highlight {
      border-color: rgba(74, 222, 128, 0.55);
      background: rgba(20, 83, 45, 0.2);
    }
    .le-item-t { font-weight: 800; font-size: 0.86rem; color: #f8fafc; }
    .le-item-d { font-size: 0.74rem; color: #94a3b8; margin-top: 3px; line-height: 1.38; }

    .le-btn {
      border: none; border-radius: 10px; padding: 9px 13px;
      font-weight: 800; font-size: 0.8rem;
      cursor: pointer; white-space: nowrap;
      touch-action: manipulation; pointer-events: auto !important;
      transition: transform 0.1s ease, opacity 0.15s ease;
    }
    .le-btn:active { transform: scale(0.97); }
    .le-btn:disabled { opacity: 0.48; cursor: default; }
    .le-btn-pri { background: linear-gradient(135deg, #38bdf8, #0284c7); color: #020617; }
    .le-btn-grn { background: linear-gradient(135deg, #4ade80, #16a34a); color: #022c22; }
    .le-btn-yel { background: linear-gradient(135deg, #facc15, #eab308); color: #1e293b; }
    .le-btn-sec {
      background: rgba(30, 41, 59, 0.9);
      border: 1px solid rgba(148, 163, 184, 0.35);
      color: #e2e8f0;
    }
    .le-row-btns { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px; }
    .le-note {
      margin-top: 10px; font-size: 0.77rem; text-align: center;
      color: #7dd3fc; min-height: 18px; font-weight: 700;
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
 * 1. Interactive German PFANDAUTOMAT (Leergutrückgabe)
 * ============================================================================ */

export function openPfandModal({ onClose = () => {}, onToast = (m) => eventBus.emit('ui:toast', m) } = {}) {
  ausbildungSystem.ensure();

  let insertedCount = 0;
  let printedBon = null;
  let busy = false;

  const finalizeAndClose = () => {
    // Safety: never lose inserted bottles if player closes without printing
    if (insertedCount > 0 && !printedBon) {
      const cash = roundEuro(insertedCount * 0.25);
      const p = gameState.state.player;
      p.money = roundEuro((p.money || 0) + cash);
      ausbildungSystem.addTransaction(`♻️ قسيمة Pfand (${insertedCount}×0,25€)`, cash);
      eventBus.emit('hud:refresh');
      onToast(`♻️ تم تحويل رصيد ${insertedCount} قناني (+${fmtEuro(cash)} €)`);
    }
    closeLifeEconomyModals();
    onClose();
  };

  const { card } = createModalHost(finalizeAndClose);

  const render = (note = '') => {
    const bagCount = getPfandCount();
    const insertedVal = roundEuro(insertedCount * 0.25);
    const balance = roundEuro(gameState.state.player?.money || 0);

    card.innerHTML = `
      <div class="le-head">
        <h3 class="le-title" style="color:#4ade80;">♻️ Pfandautomat · ماكينة إرجاع القناني</h3>
        <button type="button" class="le-close" id="le-close">✕</button>
      </div>

      <div class="le-stats">
        <div class="le-stat">
          <div class="le-stat-v" style="color:#fbbf24;">${bagCount} 🍾</div>
          <div class="le-stat-l">في حقيبتك</div>
        </div>
        <div class="le-stat">
          <div class="le-stat-v" style="color:#4ade80;">${insertedCount}</div>
          <div class="le-stat-l">تم إدخالها</div>
        </div>
        <div class="le-stat">
          <div class="le-stat-v" style="color:#38bdf8;">${fmtEuro(balance)} €</div>
          <div class="le-stat-l">رصيدك</div>
        </div>
      </div>

      ${
        printedBon
          ? `
            <div class="le-receipt">
              <div style="font-weight:900; font-size:0.95rem;">*** PFANDBON · EDEKA ***</div>
              <div style="font-size:0.74rem; color:#475569; margin:3px 0 8px;">${timeSystem.getFormattedDate()} · ${timeSystem.getFormattedTime()}</div>
              <div style="display:flex; justify-content:space-between; font-size:0.82rem; padding:4px 0; border-top:1px solid #cbd5e1; border-bottom:1px solid #cbd5e1;">
                <span>EINWEG DPG (${printedBon.count} × 0,25 €)</span>
                <strong>+${fmtEuro(printedBon.cash)} €</strong>
              </div>
              <div class="le-barcode"></div>
              <div style="font-size:0.7rem; color:#475569;">تمت إضافة المبلغ لحسابك البنكي فوراً</div>
            </div>
            <button type="button" class="le-btn le-btn-pri" style="width:100%;" id="le-done">✅ إغلاق والعودة للشارع</button>
          `
          : `
            <div class="le-pfand-screen">
              <div style="display:flex; justify-content:space-between; font-size:0.74rem; color:#86efac; margin-bottom:6px;">
                <span>DPG EINWEG · 0,25 € / Flasche</span>
                <span>● BEREIT</span>
              </div>
              <div class="le-pfand-slot" id="le-slot">🍾</div>
              <div style="text-align:center;">
                <div style="font-size:1.35rem; font-weight:900; color:#4ade80; direction:ltr;">+${fmtEuro(insertedVal)} €</div>
                <div style="font-size:0.74rem; color:#bbf7d0; margin-top:2px;">
                  ${bagCount > 0 ? 'أدخل القناني الفارغة بالفتحة ثم اطبع قسيمة Pfandbon' : insertedCount > 0 ? 'اضغط طباعة القسيمة لاستلام المبلغ' : 'اشترِ مشروبات من Späti أو EDEKA لتجميع قناني Pfand!'}
                </div>
              </div>
            </div>

            <div class="le-row-btns">
              <button type="button" class="le-btn le-btn-pri" id="le-feed-one" ${bagCount <= 0 || busy ? 'disabled' : ''}>
                🍾 إدخال قنينة (+0,25 €)
              </button>
              <button type="button" class="le-btn le-btn-sec" id="le-feed-all" ${bagCount <= 0 || busy ? 'disabled' : ''}>
                ⚡ إدخال الكل (${bagCount})
              </button>
            </div>

            <button type="button" class="le-btn le-btn-grn" style="width:100%;" id="le-print" ${insertedCount <= 0 || busy ? 'disabled' : ''}>
              🖨️ طباعة Pfandbon واستلام (+${fmtEuro(insertedVal)} €)
            </button>
          `
      }

      <div class="le-note">${note}</div>
    `;

    card.querySelector('#le-close')?.addEventListener('click', finalizeAndClose);
    card.querySelector('#le-done')?.addEventListener('click', finalizeAndClose);

    card.querySelector('#le-feed-one')?.addEventListener('click', () => {
      if (busy || getPfandCount() <= 0) return;
      addPfandBottles(-1);
      insertedCount++;
      playEcoSfx('bottle');
      const slot = card.querySelector('#le-slot');
      if (slot) slot.classList.add('feed');
      setTimeout(() => render('✅ تم قبول القنينة (+0,25 €)!'), 130);
    });

    card.querySelector('#le-feed-all')?.addEventListener('click', () => {
      const rem = getPfandCount();
      if (busy || rem <= 0) return;
      busy = true;
      let left = rem;
      const stepFeed = () => {
        if (!activeModalEl) return;
        if (left <= 0) {
          busy = false;
          render(`✅ تم إدخال ${insertedCount} قنينة بنجاح — اطبع القسيمة!`);
          return;
        }
        addPfandBottles(-1);
        insertedCount++;
        left--;
        playEcoSfx('bottle');
        render(`⏳ جاري الفحص والمسح الضوئي... (${insertedCount})`);
        setTimeout(stepFeed, 140);
      };
      stepFeed();
    });

    card.querySelector('#le-print')?.addEventListener('click', () => {
      if (busy || insertedCount <= 0) return;
      const count = insertedCount;
      const cash = roundEuro(count * 0.25);
      const p = gameState.state.player;
      p.money = roundEuro((p.money || 0) + cash);
      ausbildungSystem.addTransaction(`♻️ Pfandbon (${count}×0,25 €)`, cash);

      // Small eco reward for authentic German recycling habit
      const c = ausbildungSystem.ensure();
      const xpGain = Math.min(10, count * 2);
      c.xp += xpGain;
      if (gameState.state.meta) gameState.state.meta.ausbildungXp = c.xp;
      if (p.needs) p.needs.mood = Math.min(100, (p.needs.mood ?? 75) + Math.min(8, count * 2));

      printedBon = { count, cash };
      insertedCount = 0;
      playEcoSfx('receipt');
      eventBus.emit('hud:refresh');
      onToast(`♻️ استلمت +${fmtEuro(cash)} € من الـ Pfand (+${xpGain} XP)`);
      render('🎉 شكراً لحفاظك على البيئة!');
    });
  };

  render();
}

/* ============================================================================
 * 2. Interactive German EDEKA Supermarket (Fills Apartment Fridge + Pfand!)
 * ============================================================================ */

const EDEKA_ITEMS = [
  {
    id: 'week_basket',
    icon: '🥘',
    title: 'سلة الطبخ الاقتصادية (Wocheneinkauf)',
    desc: '+4 وجبات بالثلاجة (تطبخها مجاناً بالبيت) + 2 قنينة Pfand · الأوفر: 3,25 €/وجبة',
    price: 13,
    meals: 4,
    pfand: 2,
    highlight: true
  },
  {
    id: 'mega_basket',
    icon: '🥗',
    title: 'سلة التوفير الأسبوعية الكبيرة (Großeinkauf)',
    desc: '+7 وجبات بالثلاجة + 3 قناني Pfand · أوفر خيار للأوسبيلدونغ (2,71 €/وجبة)',
    price: 19,
    meals: 7,
    pfand: 3,
    highlight: true
  },
  {
    id: 'quick_snack',
    icon: '🥪',
    title: 'ساندويش طازج + عصير (Mittagssnack)',
    desc: 'أكل فوري: +28 شبع · +10 طاقة · +1 قنينة Pfand',
    price: 4.5,
    hunger: 28,
    energy: 10,
    mood: 5,
    pfand: 1
  },
  {
    id: 'drinks_pack',
    icon: '🥤',
    title: 'عبوة مشروبات ومياه (6er-Pack Getränke)',
    desc: '+18 طاقة · +8 مزاج · +4 قناني Pfand (ترجع منها 1,00 € من ماكينة الـ Pfand!)',
    price: 6,
    energy: 18,
    mood: 8,
    pfand: 4
  },
  {
    id: 'espresso_beans',
    icon: '☕',
    title: 'عبوة إسبريسو وشوكولاتة ألمانية',
    desc: '+28 طاقة · +18 تركيز · +10 مزاج (ممتازة لأيام الدراسة والضغط)',
    price: 7,
    energy: 28,
    focus: 18,
    mood: 10
  }
];

export function openEdekaModal({ onClose = () => {}, onToast = (m) => eventBus.emit('ui:toast', m) } = {}) {
  ausbildungSystem.ensure();

  const finish = () => {
    closeLifeEconomyModals();
    onClose();
  };

  const { card } = createModalHost(finish);

  const render = (note = '') => {
    const money = roundEuro(gameState.state.player?.money || 0);
    const meals = getFridgeMeals();
    const pfand = getPfandCount();

    const itemsHtml = EDEKA_ITEMS.map((item) => {
      const canBuy = money >= item.price;
      return `
        <div class="le-item ${item.highlight ? 'highlight' : ''}">
          <div>
            <div class="le-item-t">${item.icon} ${item.title}</div>
            <div class="le-item-d">${item.desc}</div>
          </div>
          <button type="button" class="le-btn ${item.highlight ? 'le-btn-yel' : 'le-btn-pri'}" data-edeka="${item.id}" ${!canBuy ? 'disabled' : ''}>
            ${fmtEuro(item.price)} €
          </button>
        </div>
      `;
    }).join('');

    card.innerHTML = `
      <div class="le-head" style="border-bottom-color: rgba(250, 204, 21, 0.35);">
        <h3 class="le-title" style="color:#facc15;">🛒 EDEKA · Wir lieben Lebensmittel</h3>
        <button type="button" class="le-close" id="le-close">✕</button>
      </div>

      <div class="le-stats">
        <div class="le-stat">
          <div class="le-stat-v" style="color:#4ade80;">${fmtEuro(money)} €</div>
          <div class="le-stat-l">رصيدك</div>
        </div>
        <div class="le-stat">
          <div class="le-stat-v" style="color:#38bdf8;">${meals} 🥘</div>
          <div class="le-stat-l">وجبات الثلاجة</div>
        </div>
        <div class="le-stat">
          <div class="le-stat-v" style="color:#fbbf24;">${pfand} 🍾</div>
          <div class="le-stat-l">قناني Pfand</div>
        </div>
      </div>

      <div class="le-list">${itemsHtml}</div>
      <div class="le-note">${note}</div>
    `;

    card.querySelector('#le-close')?.addEventListener('click', finish);

    card.querySelectorAll('[data-edeka]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = EDEKA_ITEMS.find((x) => x.id === btn.dataset.edeka);
        if (!item) return;
        const p = gameState.state.player;
        if ((p.money || 0) < item.price) {
          playEcoSfx('warn');
          render(`💸 رصيدك لا يكفي (تحتاج ${fmtEuro(item.price)} €)`);
          return;
        }

        p.money = roundEuro((p.money || 0) - item.price);
        ausbildungSystem.addTransaction(`🛒 EDEKA: ${item.title.split('(')[0].trim()}`, -item.price);

        if (item.meals) addFridgeMeals(item.meals);
        if (item.pfand) addPfandBottles(item.pfand);

        if (p.needs) {
          const clamp = (v, d) => Math.max(0, Math.min(100, (v ?? 70) + d));
          if (item.hunger) p.needs.hunger = clamp(p.needs.hunger, item.hunger);
          if (item.energy) p.needs.energy = clamp(p.needs.energy, item.energy);
          if (item.focus) p.needs.focus = clamp(p.needs.focus, item.focus);
          if (item.mood) p.needs.mood = clamp(p.needs.mood, item.mood);
        }

        playEcoSfx('beep');
        eventBus.emit('hud:refresh');

        const msg = item.meals
          ? `🛒 تم الشراء! ثلاجتك فيها الآن ${getFridgeMeals()} وجبات (+${item.pfand || 0} Pfand)`
          : `🛒 تم الشراء بنجاح (-${fmtEuro(item.price)} €)`;
        onToast(msg);
        render(msg);
      });
    });
  };

  render('💡 التسوّق من EDEKA والطبخ بالبيت يوفّر عليك أكثر من 70% من مصروف الأكل!');
}

/* ============================================================================
 * 3. Interactive Apartment Fridge & Kitchen UI (Connected to EDEKA & Espresso)
 * ============================================================================ */

export function openFridgeModal({ onMealEaten = () => {}, onClose = () => {} } = {}) {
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
                  ? 'مجاناً (تستهلك وجبة واحدة) · +38 شبع · +14 طاقة · +8 مزاج · 20 د'
                  : 'الثلاجة فاضية! انزل للشارع وتسوّق من EDEKA لتعبّيها بسعر اقتصادي.'
              }
            </div>
          </div>
          <button type="button" class="le-btn le-btn-grn" id="le-cook-home" ${meals <= 0 || isFull ? 'disabled' : ''}>
            ${meals <= 0 ? 'فارغة' : isFull ? 'شبعان' : 'طبخ (0 €)'}
          </button>
        </div>

        <div class="le-item">
          <div>
            <div class="le-item-t">☕ تحضير إسبريسو صباحي (ماكينتك الخاصة)</div>
            <div class="le-item-d">
              ${
                hasEspresso
                  ? brewedToday
                    ? 'شربت فنجانك اليومي من الماكينة — متاح مجدداً غداً!'
                    : 'مجاناً يومياً · +24 طاقة · +15 تركيز · +6 مزاج'
                  : '🔒 تُفتح فور شراء ماكينة الإسبريسو من تبويب التطويرات بالهاتف (140 €).'
              }
            </div>
          </div>
          <button type="button" class="le-btn le-btn-yel" id="le-espresso" ${!hasEspresso || brewedToday ? 'disabled' : ''}>
            ${!hasEspresso ? '🔒 مقفل' : brewedToday ? '✓ تم اليوم' : 'تحضير (0 €)'}
          </button>
        </div>

        <div class="le-item">
          <div>
            <div class="le-item-t">🛵 طلب طعام سريع (Lieferando)</div>
            <div class="le-item-d">حل طوارئ إذا الثلاجة فاضية · +42 شبع · +12 طاقة · +1 قنينة Pfand</div>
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
      if (getFridgeMeals() <= 0) return;
      if ((needs.hunger ?? 80) > 88) {
        render('😌 لست جائعاً الآن');
        return;
      }
      addFridgeMeals(-1);
      needs.hunger = Math.min(100, (needs.hunger ?? 70) + 38);
      needs.energy = Math.min(100, (needs.energy ?? 80) + 14);
      needs.mood = Math.min(100, (needs.mood ?? 75) + 8);
      needs.stress = Math.max(0, (needs.stress ?? 15) - 5);
      timeSystem.advanceMinutes(20);

      playEcoSfx('cook');
      onMealEaten();
      eventBus.emit('hud:refresh');
      const rem = getFridgeMeals();
      const msg = `🍳 طبخت وجبة بيتية مجانية! (المتبقي بالثلاجة: ${rem} وجبات)`;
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
      eventBus.emit('hud:refresh');
      const msg = '☕ إسبريسو طازج من ماكينتك! (+24 طاقة · +15 تركيز)';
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
      const msg = '🛵 وصل طلب Lieferando (-12 € · +1 قنينة Pfand) — EDEKA أوفر المرة الجاية!';
      eventBus.emit('ui:toast', msg);
      render(msg);
    });
  };

  render();
}

/* ============================================================================
 * 4. Non-Destructive Street Economy Enhancer (Hooks GermanStreetScene cleanly!)
 * ============================================================================ */

const SHOP_TX_LABELS = {
  bakery: '🥨 Bäckerei Müller (فطور)',
  spaeti: '🥤 Späti (مشروب + Pfand)',
  apotheke: '💊 Apotheke (فيتامينات)',
  doener: '🥙 Döner Kebab',
  cafe: '☕ Café am Markt'
};

export function enhanceStreetScene(street) {
  if (!street || street._ecoEnhanced) return street;
  street._ecoEnhanced = true;

  const origCheck = street._checkInteractables.bind(street);
  const origTrigger = street._triggerInteract.bind(street);
  const origDestroy = street.destroy.bind(street);

  street._checkInteractables = function () {
    origCheck();

    if (
      this.phase !== 'street' ||
      this._homeDoorEntering ||
      this._enteringDest ||
      this._busState === 'arrivedDest' ||
      this._busRig?.isPointInsideBus(this._playerPos.x, this._playerPos.z)
    ) {
      return;
    }

    const p = this._playerPos;

    // 1. Live Pfandautomat hotspot right in front of the 3D machine at (-1.0, 5.5)
    const distPfand = Math.hypot(p.x - (-1.0), p.z - 4.85);
    if (distPfand <= 2.15 && (!this._currentInteract || this._currentInteract.id === 'npcGreet')) {
      const cnt = getPfandCount();
      this._setInteractButton({
        id: 'pfandautomat',
        style: cnt > 0 ? 'success' : undefined,
        label: cnt > 0
          ? this._tr(
              `♻️ ماكينة Pfand (إرجاع ${cnt} قنينة · +${fmtEuro(cnt * 0.25)} €)`,
              `♻️ Pfandautomat (${cnt} Flaschen · +${fmtEuro(cnt * 0.25)} €)`,
              `♻️ Pfand Machine (Return ${cnt} · +${fmtEuro(cnt * 0.25)} €)`
            )
          : this._tr('♻️ ماكينة Pfand (فحص القناني الفارغة)', '♻️ Pfandautomat (Leergut prüfen)', '♻️ Pfand Machine (Check Bottles)')
      });
      return;
    }

    // 2. Upgrade EDEKA prompt to interactive supermarket
    if (this._currentInteract?.id === 'edeka') {
      this._setInteractButton({
        ...this._currentInteract,
        style: 'success',
        label: this._tr(
          `🛒 دخول سوبرماركت EDEKA (الثلاجة: ${getFridgeMeals()} وجبات)`,
          `🛒 EDEKA Supermarkt (Kühlschrank: ${getFridgeMeals()})`,
          `🛒 Enter EDEKA Supermarket (Fridge: ${getFridgeMeals()})`
        )
      });
    }
  };

  street._triggerInteract = function (target) {
    if (!target || this._homeDoorEntering || this._enteringDest) return;

    if (target.id === 'pfandautomat') {
      this.phase = 'modal';
      this._joyVec = { x: 0, y: 0 };
      this._setHandsVisible(false);
      this._setInteractButton(null);
      openPfandModal({
        onToast: (m) => this._toast(m),
        onClose: () => {
          if (!this._active) return;
          this.phase = 'street';
          this._setHandsVisible(true);
          this._updateHudStats();
        }
      });
      return;
    }

    if (target.id === 'edeka') {
      this.phase = 'modal';
      this._joyVec = { x: 0, y: 0 };
      this._setHandsVisible(false);
      this._setInteractButton(null);
      openEdekaModal({
        onToast: (m) => this._toast(m),
        onClose: () => {
          if (!this._active) return;
          this.phase = 'street';
          this._setHandsVisible(true);
          this._updateHudStats();
        }
      });
      return;
    }

    // Automatically record all street shop expenses in the unified smartphone bank statement
    const beforeMoney = roundEuro(gameState.state.player?.money || 0);
    origTrigger(target);
    const afterMoney = roundEuro(gameState.state.player?.money || 0);
    const diff = roundEuro(afterMoney - beforeMoney);

    if (diff !== 0 && SHOP_TX_LABELS[target.id]) {
      ausbildungSystem.addTransaction(SHOP_TX_LABELS[target.id], diff);
      eventBus.emit('hud:refresh');
    }
  };

  street.destroy = function () {
    closeLifeEconomyModals();
    origDestroy();
  };

  return street;
}
