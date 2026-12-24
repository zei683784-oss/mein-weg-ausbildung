import { i18n } from '../systems/I18nSystem.js';
import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { saveSystem } from '../systems/SaveSystem.js';
import { eventBus } from '../core/EventBus.js';
import { LaptopUI } from './LaptopUI.js';
import { seasonAndCalendarSystem } from '../systems/SeasonAndCalendarSystem.js';

export class HUD {
  constructor(container) {
    this.container = container;
    this._toastTimer = null;
    this._keys = { w: false, a: false, s: false, d: false };
    this._joyActive = false;
    this._joyPointerId = null;
    this._currentTarget = null;
    this._laptop = new LaptopUI();

    this._unsubTime = eventBus.on('time:tick', () => this._updateClock());
    this._unsubLang = eventBus.on('i18n:changed', () => this.render());
    this._unsubInteract = eventBus.on('interaction:available', (target) => {
      this._updateInteractButton(target);
    });
    this._unsubToast = eventBus.on('ui:toast', (msg) => this._showToast(msg));
    this._unsubLaptopOpen = eventBus.on('laptop:open', () => this._laptop.open());
    this._unsubRefresh = eventBus.on('hud:refresh', () => this.render());

    this._onKeyDown = (e) => this._handleKey(e, true);
    this._onKeyUp = (e) => this._handleKey(e, false);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
  }

  render() {
    const p = gameState.state.player;
    const needs = p.needs || {
      hunger: 80,
      energy: 90,
      hygiene: 85,
      stress: 15,
      focus: 75
    };

    const needKeys = ['hunger', 'energy', 'hygiene', 'stress', 'focus'];
    const needsHtml = needKeys
      .map((k) => {
        const val = Math.max(0, Math.min(100, Math.round(needs[k] ?? 50)));
        return `
          <div class="need-item">
            <span dir="rtl" style="unicode-bidi: plaintext;">${String(i18n.t(`hud.${k}`))}</span>
            <div class="need-bar">
              <div class="need-fill" data-need="${k}" style="width: ${val}%;"></div>
            </div>
          </div>
        `;
      })
      .join('');

    const playerName = String(p.name || 'Azubi');
    const roomLabel = String(i18n.t('hud.locationBedroom'));
    const formattedDate = String(timeSystem.getFormattedDate());
    const formattedTime = String(timeSystem.getFormattedTime());
    const weekdayInfo = timeSystem.getWeekdayInfo();
    const isDe = (i18n.currentLanguage || 'ar') === 'de';
    const weekdayLabel = isDe ? weekdayInfo.nameDeShort : weekdayInfo.nameAr;
    const seasonIcon = seasonAndCalendarSystem.getCalendarInfo().icon;

    this.container.innerHTML = `
      <div class="hud-top">
        <div class="hud-pill" dir="rtl" style="unicode-bidi: plaintext;">
          <div style="font-weight: 700; unicode-bidi: plaintext;">${playerName} • ${roomLabel}</div>
          <div style="font-size: 0.78rem; color: var(--text-muted);" id="hud-clock">
            <span style="color: #38bdf8; font-weight: 700;">${seasonIcon} ${weekdayLabel}</span>
            <span> • </span>
            <span dir="ltr" style="unicode-bidi: isolate;">${formattedDate}</span>
            <span> • </span>
            <span dir="ltr" style="unicode-bidi: isolate;">${formattedTime}</span>
          </div>
        </div>

        <div class="row" style="pointer-events: auto;">
          <div class="hud-pill" dir="ltr" style="font-weight: 700; color: var(--success); unicode-bidi: isolate;">
            ${String(i18n.t('hud.money', { amount: p.money ?? 0 }))}
          </div>
          <button class="btn btn-sm" id="hud-save" dir="rtl" style="unicode-bidi: plaintext;">${String(i18n.t('hud.save'))}</button>
          <button class="btn btn-sm" id="hud-menu" dir="rtl" style="unicode-bidi: plaintext;">${String(i18n.t('hud.menu'))}</button>
        </div>
      </div>

      <div id="fp-crosshair" style="
        position: fixed;
        top: 50%;
        left: 50%;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.75);
        box-shadow: 0 0 6px rgba(0, 0, 0, 0.6);
        transform: translate(-50%, -50%);
        pointer-events: none;
        z-index: 30;
        transition: transform 0.15s ease, background 0.15s ease;
      "></div>

      <div id="joy-base" style="
        position: fixed;
        bottom: 84px;
        left: 26px;
        width: 112px;
        height: 112px;
        border-radius: 50%;
        background: rgba(15, 23, 42, 0.35);
        border: 2px solid rgba(255, 255, 255, 0.25);
        backdrop-filter: blur(6px);
        -webkit-backdrop-filter: blur(6px);
        touch-action: none;
        pointer-events: auto;
        z-index: 40;
        display: flex;
        align-items: center;
        justify-content: center;
        user-select: none;
      ">
        <div id="joy-knob" style="
          width: 46px;
          height: 46px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.88);
          box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
          transform: translate3d(0px, 0px, 0px);
          transition: transform 0.08s ease-out;
          pointer-events: none;
        "></div>
      </div>

      <button id="hud-interact-btn" dir="rtl" style="
        position: fixed;
        bottom: 96px;
        right: 28px;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 13px 20px;
        border-radius: 999px;
        border: 1.5px solid rgba(56, 189, 248, 0.65);
        background: linear-gradient(135deg, rgba(15, 23, 42, 0.88), rgba(30, 41, 59, 0.92));
        color: #f8fafc;
        font-weight: 700;
        font-size: 0.95rem;
        letter-spacing: 0.2px;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45), 0 0 14px rgba(56, 189, 248, 0.25);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        pointer-events: none;
        opacity: 0;
        transform: translateY(14px) scale(0.92);
        transition: opacity 0.2s ease, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
        z-index: 45;
        cursor: pointer;
        unicode-bidi: plaintext;
      ">
        <span id="hud-interact-icon" style="font-size: 1.2rem; line-height: 1;">✨</span>
        <span id="hud-interact-label" style="unicode-bidi: plaintext;">${String(i18n.t('hud.interact'))}</span>
      </button>

      <div class="hud-bottom">
        <div class="needs-grid">${needsHtml}</div>
      </div>
    `;

    this.container.querySelector('#hud-save').addEventListener('click', async () => {
      const slot = gameState.state.meta?.saveSlot || 1;
      await saveSystem.save(slot);
      this._showToast(i18n.t('hud.saved'));
    });

    this.container.querySelector('#hud-menu').addEventListener('click', () => {
      eventBus.emit('input:move', { x: 0, y: 0 });
      eventBus.emit('ui:pause');
    });

    this.container.querySelector('#hud-interact-btn').addEventListener('click', () => {
      if (this._currentTarget) {
        eventBus.emit('interaction:trigger', this._currentTarget);
      }
    });

    this._initJoystick();
    this._updateInteractButton(this._currentTarget);
  }

  _updateInteractButton(target) {
    this._currentTarget = target || null;
    const btn = this.container.querySelector('#hud-interact-btn');
    const iconEl = this.container.querySelector('#hud-interact-icon');
    const labelEl = this.container.querySelector('#hud-interact-label');
    const dot = this.container.querySelector('#fp-crosshair');
    if (!btn) return;

    if (target) {
      iconEl.textContent = target.icon || '✨';
      labelEl.textContent = String(target.label || i18n.t('hud.interact'));
      btn.style.opacity = '1';
      btn.style.transform = 'translateY(0) scale(1)';
      btn.style.pointerEvents = 'auto';
      if (dot) {
        dot.style.transform = 'translate(-50%, -50%) scale(1.7)';
        dot.style.background = '#38bdf8';
      }
    } else {
      btn.style.opacity = '0';
      btn.style.transform = 'translateY(14px) scale(0.92)';
      btn.style.pointerEvents = 'none';
      if (dot) {
        dot.style.transform = 'translate(-50%, -50%) scale(1)';
        dot.style.background = 'rgba(255, 255, 255, 0.75)';
      }
    }
  }

  _initJoystick() {
    const base = this.container.querySelector('#joy-base');
    const knob = this.container.querySelector('#joy-knob');
    if (!base || !knob) return;

    const maxRadius = 36;
    const deadzone = 0.08;

    const updateStick = (clientX, clientY) => {
      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;

      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);

      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }

      knob.style.transition = 'none';
      knob.style.transform = `translate3d(${dx}px, ${dy}px, 0px)`;

      let nx = dx / maxRadius;
      let ny = dy / maxRadius;
      if (Math.hypot(nx, ny) < deadzone) {
        nx = 0;
        ny = 0;
      }

      eventBus.emit('input:move', { x: nx, y: ny });
    };

    const resetStick = () => {
      this._joyActive = false;
      this._joyPointerId = null;
      knob.style.transition = 'transform 0.14s ease-out';
      knob.style.transform = 'translate3d(0px, 0px, 0px)';
      eventBus.emit('input:move', { x: 0, y: 0 });
    };

    base.addEventListener('pointerdown', (e) => {
      if (this._joyActive) return;
      this._joyActive = true;
      this._joyPointerId = e.pointerId;
      base.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });

    base.addEventListener('pointermove', (e) => {
      if (!this._joyActive || e.pointerId !== this._joyPointerId) return;
      updateStick(e.clientX, e.clientY);
    });

    base.addEventListener('pointerup', (e) => {
      if (e.pointerId !== this._joyPointerId) return;
      resetStick();
    });

    base.addEventListener('pointercancel', (e) => {
      if (e.pointerId !== this._joyPointerId) return;
      resetStick();
    });
  }

  _handleKey(e, isDown) {
    if (document.getElementById('pause-overlay')) return;
    if (e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT')) return;
    const k = e.key.toLowerCase();
    if (k === 'e' && isDown && this._currentTarget) {
      eventBus.emit('interaction:trigger', this._currentTarget);
      return;
    }
    if (k === 'w' || k === 'arrowup') this._keys.w = isDown;
    else if (k === 's' || k === 'arrowdown') this._keys.s = isDown;
    else if (k === 'a' || k === 'arrowleft') this._keys.a = isDown;
    else if (k === 'd' || k === 'arrowright') this._keys.d = isDown;
    else return;

    if (this._joyActive) return;

    let x = (this._keys.d ? 1 : 0) - (this._keys.a ? 1 : 0);
    let y = (this._keys.s ? 1 : 0) - (this._keys.w ? 1 : 0);
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    eventBus.emit('input:move', { x, y });
  }

  _updateNeeds() {
    const needs = gameState.state.player.needs;
    if (!needs) return;
    this.container.querySelectorAll('.need-fill').forEach((el) => {
      const v = Math.max(0, Math.min(100, Math.round(needs[el.dataset.need] ?? 50)));
      el.style.width = v + '%';
    });
  }

  _updateClock() {
    this._updateNeeds();
    const el = this.container.querySelector('#hud-clock');
    if (el) {
      const formattedDate = String(timeSystem.getFormattedDate());
      const formattedTime = String(timeSystem.getFormattedTime());
      const weekdayInfo = timeSystem.getWeekdayInfo();
      const isDe = (i18n.currentLanguage || 'ar') === 'de';
      const weekdayLabel = isDe ? weekdayInfo.nameDeShort : weekdayInfo.nameAr;
      const seasonIcon = seasonAndCalendarSystem.getCalendarInfo().icon;
      el.innerHTML = `<span style="color: #38bdf8; font-weight: 700;">${seasonIcon} ${weekdayLabel}</span><span> • </span><span dir="ltr" style="unicode-bidi: isolate;">${formattedDate}</span><span> • </span><span dir="ltr" style="unicode-bidi: isolate;">${formattedTime}</span>`;
    }
  }

  _showToast(message) {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('dir', 'rtl');
    toast.style.unicodeBidi = 'plaintext';
    toast.textContent = String(message);
    document.body.appendChild(toast);

    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => toast.remove(), 2200);
  }

  destroy() {
    if (this._unsubTime) this._unsubTime();
    if (this._unsubLang) this._unsubLang();
    if (this._unsubInteract) this._unsubInteract();
    if (this._unsubToast) this._unsubToast();
    if (this._unsubLaptopOpen) this._unsubLaptopOpen();
    if (this._unsubRefresh) this._unsubRefresh();
    this._laptop.close();
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    eventBus.emit('input:move', { x: 0, y: 0 });
    clearTimeout(this._toastTimer);
    this.container.innerHTML = '';
  }
}
