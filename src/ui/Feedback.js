import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { settingsSystem } from '../systems/SettingsSystem.js';

const NEEDS = ['hunger', 'energy', 'hygiene', 'stress', 'focus'];

class Feedback {
  constructor() {
    this._started = false;
    this._lastMoney = null;
    this._critical = {};
    this._popupTimer = null;
  }

  start() {
    if (this._started) return;
    this._started = true;
    this._injectStyle();

    eventBus.on('interaction:trigger', () => this._vibrate(18));
    eventBus.on('time:tick', () => this._check());
    eventBus.on('hud:refresh', () => queueMicrotask(() => this._check()));
    // عند تغيير الشاشة (حفظ جديد/متابعة) منصفّر المراقبة حتى ما يطلع نص غلط
    eventBus.on('ui:navigate', () => {
      this._lastMoney = null;
      this._critical = {};
    });
  }

  _vibrate(pattern) {
    try {
      if (settingsSystem.get('vibration') === false) return;
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch {
      // بعض الأجهزة ما بتدعم الاهتزاز
    }
  }

  _injectStyle() {
    if (document.getElementById('feedback-style')) return;
    const st = document.createElement('style');
    st.id = 'feedback-style';
    st.textContent = `
      @keyframes fb-pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.45; } }
      @keyframes fb-float {
        0% { opacity: 0; transform: translate(-50%, 8px) scale(0.9); }
        15% { opacity: 1; transform: translate(-50%, 0) scale(1); }
        80% { opacity: 1; transform: translate(-50%, -14px) scale(1); }
        100% { opacity: 0; transform: translate(-50%, -26px) scale(1); }
      }
      .fb-money {
        position: fixed;
        top: calc(84px + env(safe-area-inset-top, 0px));
        left: 50%;
        padding: 6px 14px; border-radius: 999px;
        font-weight: 800; font-size: 1rem;
        background: rgba(15, 23, 42, 0.9);
        border: 1px solid rgba(148, 163, 184, 0.35);
        z-index: 9860; pointer-events: none;
        animation: fb-float 1.5s ease-out forwards;
      }
      .fb-money.plus { color: #4ade80; }
      .fb-money.minus { color: #f87171; }
    `;
    document.head.appendChild(st);
  }

  _check() {
    const p = gameState.state?.player;
    if (!p) return;

    // 1) تغيّر النقود
    if (typeof p.money === 'number') {
      if (this._lastMoney !== null && p.money !== this._lastMoney) {
        this._showMoney(p.money - this._lastMoney);
      }
      this._lastMoney = p.money;
    }

    // 2) ألوان أشرطة الاحتياجات
    const needs = p.needs;
    if (!needs) return;
    NEEDS.forEach((k) => {
      const el = document.querySelector(`.need-fill[data-need="${k}"]`);
      if (!el) return;
      const v = Number(needs[k] ?? 50);
      const danger = k === 'stress' ? v > 75 : v < 25;
      const warn = k === 'stress' ? v > 50 : v < 50;

      if (danger) {
        el.style.background = '#ef4444';
        el.style.animation = 'fb-pulse 1s ease-in-out infinite';
        if (!this._critical[k]) {
          this._critical[k] = true;
          this._vibrate([60, 40, 60]);
        }
      } else {
        el.style.animation = '';
        el.style.background = warn ? '#f59e0b' : '';
        this._critical[k] = false;
      }
    });
  }

  _showMoney(diff) {
    const amount = Math.round(diff * 100) / 100;
    if (!amount) return;
    document.querySelectorAll('.fb-money').forEach((n) => n.remove());
    clearTimeout(this._popupTimer);

    const el = document.createElement('div');
    el.className = `fb-money ${amount > 0 ? 'plus' : 'minus'}`;
    el.setAttribute('dir', 'ltr');
    el.textContent = `${amount > 0 ? '+' : '-'}${Math.abs(amount).toFixed(2)} €`;
    document.body.appendChild(el);
    this._popupTimer = setTimeout(() => el.remove(), 1600);
  }
}

export const feedback = new Feedback();
