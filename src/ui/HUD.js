import { i18n } from '../systems/I18nSystem.js';
import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { saveSystem } from '../systems/SaveSystem.js';
import { eventBus } from '../core/EventBus.js';

export class HUD {
  constructor(container) {
    this.container = container;
    this._toastTimer = null;
    this._unsubTime = eventBus.on('time:tick', () => this._updateClock());
    this._unsubLang = eventBus.on('i18n:changed', () => this.render());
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
      eventBus.emit('ui:navigate', { screen: 'menu' });
    });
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
    clearTimeout(this._toastTimer);
    this.container.innerHTML = '';
  }
}
