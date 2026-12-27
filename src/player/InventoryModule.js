import { eventBus } from '../core/EventBus.js';
import { gameState } from '../core/GameState.js';
import { TUNING } from '../Tuning.js';

export const INVENTORY_ITEMS = {
  phone:   { id: 'phone',   name: 'هاتف',              nameDe: 'Handy',             icon: '📱' },
  wallet:  { id: 'wallet',  name: 'محفظة',             nameDe: 'Geldbörse',         icon: '👛' },
  keys:    { id: 'keys',    name: 'مفاتيح',             nameDe: 'Schlüssel',         icon: '🔑' },
  ticket:  { id: 'ticket',  name: 'تذكرة Deutschland', nameDe: 'Deutschlandticket', icon: '🎫' },
  bericht: { id: 'bericht', name: 'دفتر Berichtsheft', nameDe: 'Berichtsheft',      icon: '📓' },
  cup:     { id: 'cup',     name: 'كاسة قهوة',         nameDe: 'Kaffeebecher',      icon: '☕' },
  bottle:  { id: 'bottle',  name: 'قنينة ماء',         nameDe: 'Wasserflasche',     icon: '💧' },
  bag:     { id: 'bag',     name: 'كيس تسوق',          nameDe: 'Einkaufstüte',      icon: '🛍️' },
};

class InventoryModule {
  constructor() {
    this._mounted = false;
    this._panelOpen = false;
  }

  _getList() {
    if (!gameState.state.player.inventory) {
      gameState.state.player.inventory = [];
    }
    return gameState.state.player.inventory;
  }

  add(id, qty = 1) {
    const meta = INVENTORY_ITEMS[id] || { id, name: id, nameDe: id, icon: '📦' };
    const list = this._getList();
    const existing = list.find((it) => it.id === id);
    if (existing) existing.qty += qty;
    else list.push({ ...meta, qty });
    this._refreshUI();
    return true;
  }

  remove(id, qty = 1) {
    const list = this._getList();
    const idx = list.findIndex((it) => it.id === id);
    if (idx === -1) return false;
    list[idx].qty -= qty;
    if (list[idx].qty <= 0) list.splice(idx, 1);
    this._refreshUI();
    return true;
  }

  has(id) { return this._getList().some((it) => it.id === id); }
  get(id) { return this._getList().find((it) => it.id === id) || null; }
  list()  { return [...this._getList()]; }

  clear() {
    gameState.state.player.inventory = [];
    this._refreshUI();
  }

  ensureMounted() {
    if (this._mounted) return;
    this._mounted = true;
    this._injectStyles();
    this._createDOM();

    // Seed starting items if inventory is empty
    if (this._getList().length === 0) {
      (TUNING.inventory.startingItems || []).forEach((id) => this.add(id));
    }
    this._refreshUI();
  }

  _injectStyles() {
    if (document.getElementById('fps-inventory-styles')) return;
    const s = document.createElement('style');
    s.id = 'fps-inventory-styles';
    s.textContent = `
      #fps-inv-btn {
        position: fixed;
        bottom: calc(20px + env(safe-area-inset-bottom, 0px));
        right: calc(16px + env(safe-area-inset-right, 0px));
        width: 46px; height: 46px;
        border-radius: 50%;
        background: rgba(15, 23, 42, 0.88);
        border: 1.5px solid rgba(148, 163, 184, 0.45);
        color: #f8fafc;
        font-size: 1.2rem;
        display: flex; align-items: center; justify-content: center;
        cursor: pointer;
        z-index: 9590;
        pointer-events: auto;
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
        transition: transform 0.15s ease;
        user-select: none;
        font-family: system-ui, sans-serif;
      }
      #fps-inv-btn:active { transform: scale(0.92); }
      #fps-inv-btn .count {
        position: absolute; top: -4px; right: -4px;
        min-width: 18px; height: 18px;
        padding: 0 4px;
        border-radius: 999px;
        background: #38bdf8; color: #020617;
        font-size: 0.68rem; font-weight: 900;
        display: flex; align-items: center; justify-content: center;
        border: 1.5px solid #0f172a;
      }
      #fps-inv-panel {
        position: fixed;
        bottom: calc(76px + env(safe-area-inset-bottom, 0px));
        right: calc(16px + env(safe-area-inset-right, 0px));
        width: ${TUNING.inventory.panelWidth || '270px'};
        max-height: 55vh; overflow-y: auto;
        background: linear-gradient(155deg, rgba(15, 23, 42, 0.96), rgba(2, 6, 23, 0.96));
        border: 1px solid rgba(56, 189, 248, 0.35);
        border-radius: 16px;
        padding: 12px;
        color: #f8fafc;
        z-index: 9595;
        box-shadow: 0 18px 40px rgba(0, 0, 0, 0.65);
        display: none;
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
        direction: rtl;
      }
      #fps-inv-panel.open { display: block; }
      #fps-inv-panel .inv-title {
        font-size: 0.84rem; font-weight: 800;
        margin-bottom: 10px; color: #7dd3fc;
        display: flex; align-items: center; justify-content: space-between;
      }
      #fps-inv-panel .inv-close {
        background: none; border: none; color: #94a3b8;
        font-size: 1rem; cursor: pointer; padding: 0 4px;
      }
      #fps-inv-panel .inv-grid {
        display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px;
      }
      #fps-inv-panel .inv-item {
        background: rgba(30, 41, 59, 0.7);
        border: 1px solid rgba(148, 163, 184, 0.24);
        border-radius: 10px;
        padding: 8px 10px;
        display: flex; align-items: center; gap: 8px;
        font-size: 0.8rem; cursor: pointer;
        transition: background 0.15s ease;
      }
      #fps-inv-panel .inv-item:hover {
        background: rgba(56, 189, 248, 0.18);
        border-color: rgba(56, 189, 248, 0.45);
      }
      #fps-inv-panel .inv-item.selected {
        background: rgba(56, 189, 248, 0.28);
        border-color: #38bdf8;
      }
      #fps-inv-panel .inv-item .icon { font-size: 1.15rem; }
      #fps-inv-panel .inv-item .lbl { flex: 1; font-weight: 700; }
      #fps-inv-panel .inv-item .qty { color: #7dd3fc; font-weight: 800; font-size: 0.72rem; }
      #fps-inv-panel .inv-empty {
        font-size: 0.78rem; color: #94a3b8; text-align: center; padding: 10px 0;
      }
    `;
    document.head.appendChild(s);
  }

  _createDOM() {
    if (document.getElementById('fps-inv-btn')) return;

    const btn = document.createElement('button');
    btn.id = 'fps-inv-btn';
    btn.type = 'button';
    btn.title = 'الحقيبة';
    btn.innerHTML = `<span>🎒</span><span class="count" id="fps-inv-count">0</span>`;
    document.body.appendChild(btn);

    const panel = document.createElement('div');
    panel.id = 'fps-inv-panel';
    panel.innerHTML = `
      <div class="inv-title">
        <span>🎒 الحقيبة</span>
        <button class="inv-close" id="fps-inv-close">✕</button>
      </div>
      <div class="inv-grid" id="fps-inv-grid"></div>
    `;
    document.body.appendChild(panel);

    btn.addEventListener('click', () => {
      this._panelOpen = !this._panelOpen;
      panel.classList.toggle('open', this._panelOpen);
      if (this._panelOpen) this._refreshUI();
    });
    panel.querySelector('#fps-inv-close').addEventListener('click', () => {
      this._panelOpen = false;
      panel.classList.remove('open');
    });
  }

  _refreshUI() {
    const btnCount = document.getElementById('fps-inv-count');
    const grid = document.getElementById('fps-inv-grid');
    const list = this._getList();
    const total = list.reduce((s, it) => s + (it.qty || 0), 0);

    if (btnCount) {
      btnCount.textContent = String(total);
      btnCount.style.display = total > 0 ? 'flex' : 'none';
    }
    if (!grid) return;
    if (list.length === 0) {
      grid.innerHTML = `<div class="inv-empty">الحقيبة فارغة</div>`;
      return;
    }
    grid.innerHTML = list.map((it) => `
      <div class="inv-item" data-id="${it.id}">
        <span class="icon">${it.icon || '📦'}</span>
        <span class="lbl">${it.name || it.id}</span>
        <span class="qty">×${it.qty}</span>
      </div>
    `).join('');

    grid.querySelectorAll('.inv-item').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.dataset.id;
        const wasSelected = el.classList.contains('selected');
        grid.querySelectorAll('.inv-item').forEach((e) => e.classList.remove('selected'));
        if (!wasSelected) el.classList.add('selected');
        eventBus.emit('inventory:itemClicked', { id });
      });
    });
  }
}

export const inventory = new InventoryModule();
