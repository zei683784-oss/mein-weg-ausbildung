import { eventBus } from '../core/EventBus.js';
import { gameState } from '../core/GameState.js';

const BINS = {
  restmuell:  { id: 'restmuell',  nameDe: 'Restmüll',    nameAr: 'بقايا',      color: '#1f2937', icon: '⚫' },
  gelbersack: { id: 'gelbersack', nameDe: 'Gelber Sack', nameAr: 'أكياس صفراء', color: '#eab308', icon: '🟡' },
  papier:     { id: 'papier',     nameDe: 'Altpapier',   nameAr: 'ورق',        color: '#1e40af', icon: '🔵' },
  biomuell:   { id: 'biomuell',   nameDe: 'Biomüll',     nameAr: 'عضوي',       color: '#16a34a', icon: '🟢' }
};

const ITEMS = [
  { id: 'zeitung',    emoji: '📰', nameDe: 'Zeitung',        nameAr: 'جريدة',        bin: 'papier' },
  { id: 'banane',     emoji: '🍌', nameDe: 'Bananenschale',  nameAr: 'قشر موز',      bin: 'biomuell' },
  { id: 'joghurt',    emoji: '🥛', nameDe: 'Joghurtbecher',  nameAr: 'كوب لبن',      bin: 'gelbersack' },
  { id: 'taschentuch',emoji: '🤧', nameDe: 'Taschentuch',    nameAr: 'منديل',        bin: 'restmuell' },
  { id: 'karton',     emoji: '📦', nameDe: 'Karton',         nameAr: 'كرتون',        bin: 'papier' },
  { id: 'dose',       emoji: '🥫', nameDe: 'Konservendose',  nameAr: 'علبة معدن',    bin: 'gelbersack' },
  { id: 'apfel',      emoji: '🍎', nameDe: 'Apfelkern',      nameAr: 'قشر تفاح',     bin: 'biomuell' },
  { id: 'zigarette',  emoji: '🚬', nameDe: 'Zigarettenkippe',nameAr: 'عقب سيجارة',   bin: 'restmuell' },
  { id: 'flasche',    emoji: '🍾', nameDe: 'Plastikflasche', nameAr: 'قنينة بلاستيك',bin: 'gelbersack' },
  { id: 'brief',      emoji: '✉️', nameDe: 'Briefumschlag',  nameAr: 'ظرف',          bin: 'papier' },
  { id: 'teebeutel',  emoji: '🍵', nameDe: 'Teebeutel',      nameAr: 'كيس شاي',      bin: 'biomuell' },
  { id: 'alufolie',   emoji: '🥡', nameDe: 'Alufolie',       nameAr: 'رقائق ألمنيوم',bin: 'gelbersack' },
  { id: 'milchtuete', emoji: '🥛', nameDe: 'Milchtüte',      nameAr: 'علبة حليب',    bin: 'gelbersack' },
  { id: 'pizza',      emoji: '🍕', nameDe: 'Pizzakarton',    nameAr: 'علبة بيتزا',   bin: 'papier' },
  { id: 'windel',     emoji: '🧷', nameDe: 'Windel',         nameAr: 'حفاضة',        bin: 'restmuell' },
  { id: 'kern',       emoji: '🍑', nameDe: 'Pfirsichkern',   nameAr: 'نواة دراق',    bin: 'biomuell' }
];

class MuellTrennungModule {
  constructor() {
    this._initialized = false;
    this._boundTrigger = null;
    this._isOpen = false;
    this._overlayEl = null;
    this._items = [];
    this._selectedIdx = null;
    this._sortedCount = 0;
    this._wrongCount = 0;
    this._pendingXp = 0;
    this._feedbackTimer = null;
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;

    this._boundTrigger = eventBus.on('interaction:trigger', (target) => {
      if (!target || target.id !== 'trash') return;
      setTimeout(() => this.open(), 80);
    });

    eventBus.on('ui:navigate', () => this.close());
  }

  _isDoneToday() {
    const day = gameState.state.time?.day || 1;
    const meta = gameState.state.meta || {};
    return meta.muellTrennungDay === day;
  }

  _markDoneToday() {
    const day = gameState.state.time?.day || 1;
    gameState.state.meta = gameState.state.meta || {};
    gameState.state.meta.muellTrennungDay = day;
  }

  _addXp(amount) {
    gameState.state.meta = gameState.state.meta || {};
    gameState.state.meta.ausbildungXp = (gameState.state.meta.ausbildungXp || 0) + amount;
    if (gameState.state.career) {
      gameState.state.career.xp = (gameState.state.career.xp || 0) + amount;
    }
  }

  _pickRandomItems(count) {
    const shuffled = [...ITEMS].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, count);
  }

  open() {
    if (this._isOpen) return;
    if (this._isDoneToday()) {
      eventBus.emit('ui:toast', '🗑️ فرزت النفايات اليوم بالفعل (Mülltrennung ✓)');
      return;
    }

    this._isOpen = true;
    this._items = this._pickRandomItems(5);
    this._selectedIdx = null;
    this._sortedCount = 0;
    this._wrongCount = 0;
    this._pendingXp = 0;

    eventBus.emit('input:move', { x: 0, y: 0 });

    this._injectStyles();
    this._renderOverlay();
  }

  close() {
    clearTimeout(this._autoCloseTimer);
    this._autoCloseTimer = null;
    if (!this._isOpen) return;
    this._isOpen = false;
    this._overlayEl?.remove();
    this._overlayEl = null;
    this._items = [];
    this._selectedIdx = null;
    this._pendingXp = 0;
    this._sortedCount = 0;
    this._wrongCount = 0;
    eventBus.emit('hud:refresh');
  }

  _injectStyles() {
    if (document.getElementById('mt-styles')) return;
    const s = document.createElement('style');
    s.id = 'mt-styles';
    s.textContent = `
      .mt-overlay {
        position: fixed; inset: 0; z-index: 9800;
        background: radial-gradient(circle at 50% 30%, rgba(15, 23, 42, 0.94), rgba(2, 6, 23, 0.98));
        backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
        display: flex; align-items: center; justify-content: center;
        padding: 14px; pointer-events: auto !important;
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
        color: #f8fafc; user-select: none; -webkit-user-select: none;
      }
      .mt-overlay * { box-sizing: border-box; }
      .mt-card {
        width: min(520px, 96vw); max-height: 92vh; overflow-y: auto;
        background: linear-gradient(160deg, #0f172a, #1e293b);
        border: 1px solid rgba(56, 189, 248, 0.4);
        border-radius: 20px; padding: 16px 16px 18px;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7);
        direction: rtl;
      }
      .mt-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
      .mt-title { margin: 0; font-size: 1.1rem; font-weight: 800; color: #f8fafc; }
      .mt-counter {
        font-size: 0.72rem; font-weight: 800; padding: 3px 9px; border-radius: 999px;
        background: rgba(56, 189, 248, 0.16); border: 1px solid rgba(56, 189, 248, 0.4);
        color: #7dd3fc; white-space: nowrap;
      }
      .mt-close {
        background: none; border: 1px solid rgba(148, 163, 184, 0.4);
        color: #cbd5e1; width: 28px; height: 28px; border-radius: 8px;
        font-size: 0.9rem; cursor: pointer; padding: 0;
        display: flex; align-items: center; justify-content: center;
        pointer-events: auto !important;
      }
      .mt-close:hover { background: rgba(148, 163, 184, 0.2); }
      .mt-subtitle { font-size: 0.74rem; color: #94a3b8; margin-bottom: 12px; line-height: 1.4; }
      .mt-items {
        display: flex; flex-wrap: wrap; gap: 6px; justify-content: center;
        margin-bottom: 14px; padding: 10px 8px;
        background: rgba(2, 6, 23, 0.4); border-radius: 12px;
        border: 1px solid rgba(148, 163, 184, 0.15); min-height: 74px;
      }
      .mt-item {
        display: flex; flex-direction: column; align-items: center; gap: 3px;
        padding: 7px 8px; min-width: 66px;
        background: rgba(30, 41, 59, 0.85);
        border: 1.5px solid rgba(148, 163, 184, 0.3);
        border-radius: 10px; color: #f8fafc; cursor: pointer;
        font-family: inherit;
        transition: transform 0.14s ease, border-color 0.14s ease, background 0.14s ease;
        pointer-events: auto !important;
      }
      .mt-item:hover:not(:disabled) { border-color: #38bdf8; transform: translateY(-1px); }
      .mt-item.selected {
        background: rgba(56, 189, 248, 0.25); border-color: #38bdf8;
        box-shadow: 0 0 12px rgba(56, 189, 248, 0.55);
        transform: translateY(-1px);
      }
      .mt-item.sorted {
        opacity: 0.25; cursor: default; pointer-events: none !important;
        border-color: rgba(34, 197, 94, 0.3);
      }
      .mt-emoji { font-size: 1.5rem; line-height: 1; }
      .mt-name { font-size: 0.64rem; font-weight: 700; color: #cbd5e1; white-space: nowrap; }
      .mt-bins { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-bottom: 12px; }
      .mt-bin {
        display: flex; flex-direction: column; align-items: center; gap: 3px;
        padding: 9px 3px; background: rgba(30, 41, 59, 0.72);
        border: 2px solid var(--bin-color); border-radius: 10px;
        color: #f8fafc; cursor: pointer; font-family: inherit;
        transition: transform 0.14s ease, background 0.14s ease;
        pointer-events: auto !important;
      }
      .mt-bin:hover { background: rgba(56, 189, 248, 0.14); transform: translateY(-2px); }
      .mt-bin:active { transform: translateY(0) scale(0.95); }
      .mt-bin-icon { font-size: 1.15rem; line-height: 1; }
      .mt-bin-name {
        font-size: 0.6rem; font-weight: 800; color: #cbd5e1;
        text-align: center; line-height: 1.15;
      }
      .mt-feedback {
        text-align: center; font-size: 0.82rem; font-weight: 800;
        padding: 8px 12px; border-radius: 10px; opacity: 0;
        transition: opacity 0.2s ease; min-height: 36px;
        display: flex; align-items: center; justify-content: center;
      }
      .mt-feedback.show { opacity: 1; }
      .mt-feedback-ok   { background: rgba(22,163,74,0.25); color:#4ade80; border:1px solid rgba(34,197,94,0.5); }
      .mt-feedback-bad  { background: rgba(220,38,38,0.25); color:#fca5a5; border:1px solid rgba(239,68,68,0.5); }
      .mt-feedback-warn { background: rgba(234,179,8,0.25); color:#fde047; border:1px solid rgba(250,204,21,0.5); }
      .mt-feedback-done { background: rgba(56,189,248,0.28); color:#7dd3fc; border:1px solid rgba(56,189,248,0.6); }
    `;
    document.head.appendChild(s);
  }

  _renderOverlay() {
    const overlay = document.createElement('div');
    overlay.className = 'mt-overlay';
    overlay.innerHTML = `
      <div class="mt-card">
        <div class="mt-header">
          <h3 class="mt-title">🗑️ Mülltrennung</h3>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="mt-counter" id="mt-counter">0 / ${this._items.length}</span>
            <button class="mt-close" id="mt-close" type="button">✕</button>
          </div>
        </div>
        <div class="mt-subtitle">اختر شيئاً ثم اضغط على الحاوية الصحيحة (Ordne den Müll richtig zu)</div>

        <div class="mt-items" id="mt-items">
          ${this._items.map((it, idx) => `
            <button class="mt-item" data-idx="${idx}" type="button">
              <span class="mt-emoji">${it.emoji}</span>
              <span class="mt-name">${it.nameAr}</span>
            </button>
          `).join('')}
        </div>

        <div class="mt-bins" id="mt-bins">
          ${Object.values(BINS).map((bin) => `
            <button class="mt-bin" data-bin="${bin.id}" type="button" style="--bin-color:${bin.color};">
              <div class="mt-bin-icon">${bin.icon}</div>
              <div class="mt-bin-name">${bin.nameDe}</div>
            </button>
          `).join('')}
        </div>

        <div class="mt-feedback" id="mt-feedback"></div>
      </div>
    `;

    overlay.addEventListener('pointerdown', (e) => e.stopPropagation());

    document.body.appendChild(overlay);
    this._overlayEl = overlay;

    overlay.querySelector('#mt-close').addEventListener('click', (e) => {
      e.stopPropagation();
      this.close();
    });

    overlay.querySelectorAll('.mt-item').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this._selectItem(parseInt(btn.dataset.idx, 10));
      });
    });

    overlay.querySelectorAll('.mt-bin').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this._handleBinClick(btn.dataset.bin);
      });
    });
  }

  _selectItem(idx) {
    if (idx < 0 || idx >= this._items.length) return;
    if (!this._items[idx]) return;
    this._selectedIdx = idx;

    this._overlayEl.querySelectorAll('.mt-item').forEach((el, i) => {
      el.classList.toggle('selected', i === idx);
    });
  }

  _handleBinClick(binId) {
    if (this._selectedIdx === null) {
      this._showFeedback('اختر عنصراً أولاً!', 'warn');
      return;
    }

    const idx = this._selectedIdx;
    const item = this._items[idx];
    if (!item) return;

    const bin = BINS[binId];
    const correct = item.bin === binId;

    if (correct) {
      this._sortedCount++;
      this._pendingXp += 5;
      this._showFeedback(`✓ Richtig! ${item.nameAr} → ${bin.nameDe}`, 'ok');

      const itemEl = this._overlayEl.querySelector(`.mt-item[data-idx="${idx}"]`);
      if (itemEl) {
        itemEl.classList.add('sorted');
        itemEl.classList.remove('selected');
        itemEl.disabled = true;
      }
      this._items[idx] = null;
      this._selectedIdx = null;
      this._updateCounter();

      if (this._sortedCount >= this._items.length) {
        setTimeout(() => this._finishGame(), 400);
      }
    } else {
      this._wrongCount++;
      const needs = gameState.state.player?.needs;
      if (needs) needs.stress = Math.min(100, (needs.stress ?? 15) + 3);

      const correctBin = BINS[item.bin];
      this._showFeedback(`✗ Falsch! ${item.nameAr} gehört in: ${correctBin.nameDe}`, 'bad');
    }
  }

  _showFeedback(msg, type) {
    const el = this._overlayEl?.querySelector('#mt-feedback');
    if (!el) return;
    el.textContent = msg;
    el.className = `mt-feedback mt-feedback-${type} show`;
    clearTimeout(this._feedbackTimer);
    this._feedbackTimer = setTimeout(() => {
      el.classList.remove('show');
    }, 2200);
  }

  _updateCounter() {
    const el = this._overlayEl?.querySelector('#mt-counter');
    if (el) el.textContent = `${this._sortedCount} / ${this._items.length}`;
  }

  _finishGame() {
    if (!this._overlayEl) return;

    const bonusXp = 15;
    const totalXp = this._pendingXp + bonusXp;
    this._addXp(totalXp);

    const needs = gameState.state.player?.needs;
    if (needs) {
      needs.mood = Math.min(100, (needs.mood ?? 80) + 15);
      needs.hygiene = Math.min(100, (needs.hygiene ?? 85) + 10);
    }

    this._markDoneToday();
    eventBus.emit('world:trashSorted');

    const perfect = this._wrongCount === 0;
    const perfectTxt = perfect ? 'Perfekt! 🌟' : `${this._wrongCount} Fehler`;
    this._showFeedback(`🎉 Fertig! +${totalXp} XP · ${perfectTxt}`, 'done');

    clearTimeout(this._autoCloseTimer);
    this._autoCloseTimer = setTimeout(() => {
      this._autoCloseTimer = null;
      this.close();
    }, 2400);
  }
}

export const muellTrennung = new MuellTrennungModule();
