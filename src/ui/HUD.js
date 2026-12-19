import { i18n } from '../systems/I18nSystem.js';
import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { saveSystem } from '../systems/SaveSystem.js';
import { eventBus } from '../core/EventBus.js';

export class HUD {
  constructor(container) {
    this.container = container;
    this._toastTimer = null;
    this._keys = { w: false, a: false, s: false, d: false };
    this._joyActive = false;
    this._joyPointerId = null;

    this._unsubTime = eventBus.on('time:tick', () => this._updateClock());
    this._unsubLang = eventBus.on('i18n:changed', () => this.render());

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
            <span>${i18n.t(`hud.${k}`)}</span>
            <div class="need-bar">
              <div class="need-fill" style="width: ${val}%;"></div>
            </div>
          </div>
        `;
      })
      .join('');

    this.container.innerHTML = `
      <div class="hud-top">
        <div class="hud-pill">
          <div style="font-weight: 700;">${p.name || 'Azubi'} • ${i18n.t('hud.locationBedroom')}</div>
          <div style="font-size: 0.78rem; color: var(--text-muted);" id="hud-clock">
            ${timeSystem.getFormattedDate()} • ${timeSystem.getFormattedTime()}
          </div>
        </div>

        <div class="row" style="pointer-events: auto;">
          <div class="hud-pill" style="font-weight: 700; color: var(--success);">
            ${i18n.t('hud.money', { amount: p.money ?? 0 })}
          </div>
          <button class="btn btn-sm" id="hud-save">${i18n.t('hud.save')}</button>
          <button class="btn btn-sm" id="hud-menu">${i18n.t('hud.menu')}</button>
        </div>
      </div>

      <!-- Virtual Joystick (Bottom-Left) -->
      <div id="joy-base" style="
        position: fixed;
        bottom: 96px;
        left: 24px;
        width: 116px;
        height: 116px;
        border-radius: 50%;
        background: rgba(15, 23, 42, 0.35);
        border: 2px solid rgba(255, 255, 255, 0.28);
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
          width: 48px;
          height: 48px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.85);
          box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
          transform: translate3d(0px, 0px, 0px);
          transition: transform 0.08s ease-out;
          pointer-events: none;
        "></div>
      </div>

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
      eventBus.emit('ui:navigate', { screen: 'menu' });
    });

    this._initJoystick();
  }

  _initJoystick() {
    const base = this.container.querySelector('#joy-base');
    const knob = this.container.querySelector('#joy-knob');
    if (!base || !knob) return;

    const maxRadius = 38;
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
    const k = e.key.toLowerCase();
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

  _updateClock() {
    const el = this.container.querySelector('#hud-clock');
    if (el) {
      el.textContent = `${timeSystem.getFormattedDate()} • ${timeSystem.getFormattedTime()}`;
    }
  }

  _showToast(message) {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    document.body.appendChild(toast);

    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => toast.remove(), 2000);
  }

  destroy() {
    if (this._unsubTime) this._unsubTime();
    if (this._unsubLang) this._unsubLang();
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    eventBus.emit('input:move', { x: 0, y: 0 });
    clearTimeout(this._toastTimer);
    this.container.innerHTML = '';
  }
}
