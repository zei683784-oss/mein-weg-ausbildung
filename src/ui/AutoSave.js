import { gameState } from '../core/GameState.js';
import { saveSystem } from '../systems/SaveSystem.js';
import { eventBus } from '../core/EventBus.js';

const INTERVAL_MS = 120000; // دقيقتين

class AutoSave {
  constructor() {
    this._started = false;
    this._timer = null;
    this._iconTimer = null;
    this._busy = false;
  }

  start() {
    if (this._started) return;
    this._started = true;
    this._injectStyle();

    // حفظ دوري
    this._timer = setInterval(() => this.save(), INTERVAL_MS);

    // حفظ بعد النوم عبر حدث صريح (sleep:completed) بدل البحث عن نص عربي
    eventBus.on('sleep:completed', () => {
      if (gameState.state?.meta?.paused) return;
      this.save(false, true);
    });

    // حفظ لما تطلع من التطبيق أو تقفل الشاشة
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.save(true, true);
    });
  }

  _inGameplay() {
    return Boolean(document.getElementById('hud-interact-btn'));
  }

  async save(silent = false, force = false) {
    if (this._busy || !this._inGameplay()) return;
    if (!force && gameState.state?.meta?.paused) return;
    this._busy = true;
    try {
      const slot = gameState.state?.meta?.saveSlot || 1;
      await saveSystem.save(slot);
      if (!silent) this._showIcon();
    } catch (err) {
      console.error('[AutoSave] failed:', err);
    } finally {
      this._busy = false;
    }
  }

  _injectStyle() {
    if (document.getElementById('autosave-style')) return;
    const st = document.createElement('style');
    st.id = 'autosave-style';
    st.textContent = `
      @keyframes as-fade {
        0% { opacity: 0; transform: translate(-50%, -6px); }
        15% { opacity: 1; transform: translate(-50%, 0); }
        80% { opacity: 1; transform: translate(-50%, 0); }
        100% { opacity: 0; transform: translate(-50%, 0); }
      }
      .as-icon {
        position: fixed;
        top: calc(14px + env(safe-area-inset-top, 0px));
        left: 50%;
        transform: translateX(-50%);
        padding: 4px 10px; border-radius: 999px;
        font-size: 0.78rem; font-weight: 700;
        color: #bae6fd;
        background: rgba(15, 23, 42, 0.85);
        border: 1px solid rgba(56, 189, 248, 0.4);
        z-index: 9855; pointer-events: none;
        animation: as-fade 1.6s ease-out forwards;
      }
    `;
    document.head.appendChild(st);
  }

  _showIcon() {
    document.querySelectorAll('.as-icon').forEach((n) => n.remove());
    clearTimeout(this._iconTimer);
    const el = document.createElement('div');
    el.className = 'as-icon';
    el.textContent = '💾';
    document.body.appendChild(el);
    this._iconTimer = setTimeout(() => el.remove(), 1700);
  }
}

export const autoSave = new AutoSave();
