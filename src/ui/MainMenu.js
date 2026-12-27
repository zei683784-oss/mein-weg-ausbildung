import { i18n, tr } from '../systems/I18nSystem.js';
import { saveSystem } from '../systems/SaveSystem.js';
import { eventBus } from '../core/EventBus.js';
import { formatEuro } from './HudUtils.js';

function _escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class MainMenu {
  constructor(container) {
    this.container = container;
    this._mode = 'main'; // 'main' | 'load'
    this._destroyed = false;
    this._renderToken = 0;
    this._unsubLang = eventBus.on('i18n:changed', () => this.render());
  }

  async render() {
    if (this._destroyed) return;
    const token = ++this._renderToken;
    if (this._mode === 'load') {
      await this._renderLoadMenu(token);
      return;
    }

    const hasSave = await saveSystem.hasAnySave();
    if (this._destroyed || token !== this._renderToken) return;
    const latestSlot = hasSave ? await saveSystem.getLatestSlot() : null;
    if (this._destroyed || token !== this._renderToken) return;

    this.container.innerHTML = `
      <div class="screen overlay-bg">
        <div class="card">
          <h1 class="title">${i18n.t('app.title')}</h1>
          <p class="subtitle">${i18n.t('app.subtitle')}</p>
          <div class="btn-stack">
            ${
              hasSave
                ? `<button class="btn btn-primary" id="btn-continue">${i18n.t('menu.continue')}</button>`
                : ''
            }
            <button class="btn ${hasSave ? '' : 'btn-primary'}" id="btn-new">${i18n.t('menu.newGame')}</button>
            <button class="btn" id="btn-load">${i18n.t('menu.loadGame')}</button>
            <button class="btn" id="btn-settings">${i18n.t('menu.settings')}</button>
          </div>
          <div id="menu-error" style="display:none; margin-top:12px; padding:10px; border-radius:10px; background:rgba(127,29,29,0.85); color:#fecaca; font-size:0.78rem; word-break:break-word;"></div>
        </div>
      </div>
    `;

    const continueBtn = this.container.querySelector('#btn-continue');
    if (continueBtn) {
      continueBtn.addEventListener('click', async () => {
        let slotNum =
          typeof latestSlot === 'object' && latestSlot !== null
            ? latestSlot.slot
            : latestSlot;

        if (slotNum === null || slotNum === undefined) {
          const slots = await saveSystem.listSlots();
          const firstValid = slots.find((s) => !s.empty);
          slotNum = firstValid ? firstValid.slot : 1;
        }

        await this._loadAndStart(slotNum);
      });
    }

    this.container.querySelector('#btn-new').addEventListener('click', () => {
      eventBus.emit('ui:navigate', { screen: 'creation' });
    });

    this.container.querySelector('#btn-load').addEventListener('click', () => {
      this._mode = 'load';
      this.render();
    });

    this.container.querySelector('#btn-settings').addEventListener('click', () => {
      eventBus.emit('ui:navigate', { screen: 'settings', returnTo: 'menu' });
    });
  }

  _showError(message) {
    const el = this.container.querySelector('#menu-error');
    if (!el) return;
    el.style.display = 'block';
    el.textContent = String(message);
  }

  async _loadAndStart(slot) {
    try {
      const ok = await saveSystem.load(slot);
      if (ok === false) {
        this._showError(tr(
          `فشل تحميل الحفظ (خانة ${slot}). الملف فارغ أو غير متوافق.`,
          `Laden fehlgeschlagen (Slot ${slot}). Spielstand leer oder inkompatibel.`,
          `Load failed (slot ${slot}). Save is empty or incompatible.`
        ));
        return;
      }
      eventBus.emit('ui:navigate', { screen: 'gameplay' });
    } catch (err) {
      console.error('[MainMenu] load/navigate error:', err);
      this._showError(tr(
        `خطأ: ${err && err.message ? err.message : err}`,
        `Fehler: ${err && err.message ? err.message : err}`,
        `Error: ${err && err.message ? err.message : err}`
      ));
    }
  }

  async _renderLoadMenu(token = this._renderToken) {
    const slots = await saveSystem.listSlots();
    if (this._destroyed || token !== this._renderToken) return;

    const slotsHtml = slots
      .map((s) => {
        if (s.empty) {
          return `
            <div class="row" style="padding: 10px 0; border-bottom: 1px solid var(--panel-border);">
              <div>
                <strong>${i18n.t('menu.slot', { slot: s.slot })}</strong>
                <div style="font-size: 0.82rem; color: var(--text-muted);">${i18n.t('menu.emptySlot')}</div>
              </div>
            </div>
          `;
        }
        return `
          <div class="row" style="padding: 10px 0; border-bottom: 1px solid var(--panel-border);">
            <div>
              <strong><bdi>${_escapeHtml(s.playerName)}</bdi></strong>
              <div style="font-size: 0.8rem; color: var(--text-muted);">
                ${i18n.t('menu.day', { day: s.day })} • <span dir="ltr" style="unicode-bidi:isolate;">${formatEuro(s.money)}</span>
              </div>
            </div>
            <div class="row">
              <button class="btn btn-primary btn-sm" data-load="${s.slot}">${i18n.t('menu.continue')}</button>
              <button class="btn btn-danger btn-sm" data-del="${s.slot}">${i18n.t('menu.delete')}</button>
            </div>
          </div>
        `;
      })
      .join('');

    this.container.innerHTML = `
      <div class="screen overlay-bg">
        <div class="card">
          <h2 class="title">${i18n.t('menu.loadGame')}</h2>
          <div style="margin: 14px 0 18px;">${slotsHtml}</div>
          <button class="btn" id="btn-back">${i18n.t('menu.back')}</button>
          <div id="menu-error" style="display:none; margin-top:12px; padding:10px; border-radius:10px; background:rgba(127,29,29,0.85); color:#fecaca; font-size:0.78rem; word-break:break-word;"></div>
        </div>
      </div>
    `;

    this.container.querySelectorAll('[data-load]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const slot = Number(btn.getAttribute('data-load'));
        await this._loadAndStart(slot);
      });
    });

    this.container.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = Number(btn.getAttribute('data-del'));
        this._confirmDeleteSlot(slot);
      });
    });

    this.container.querySelector('#btn-back').addEventListener('click', () => {
      this._mode = 'main';
      this.render();
    });
  }

  _confirmDeleteSlot(slot) {
    const existing = this.container.querySelector('#delete-confirm-modal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'delete-confirm-modal';
    modal.className = 'screen overlay-bg';
    modal.style.cssText = 'z-index: 60;';
    modal.innerHTML = `
      <div class="card" style="max-width: 340px; text-align: center;">
        <h3 class="title" style="font-size: 1.05rem;">${i18n.t('menu.delete')} — ${i18n.t('menu.slot', { slot })}</h3>
        <p class="subtitle" style="margin: 10px 0 16px;">
          ${tr(
            'متأكد بدك تحذف هاد الحفظ نهائياً؟ ما في تراجع.',
            'Diesen Spielstand wirklich endgültig löschen?',
            'Permanently delete this save slot? This cannot be undone.'
          )}
        </p>
        <div class="row" style="gap: 10px; justify-content: center;">
          <button type="button" class="btn btn-danger" id="btn-confirm-del">${i18n.t('menu.delete')}</button>
          <button type="button" class="btn" id="btn-cancel-del">${i18n.t('menu.back')}</button>
        </div>
      </div>
    `;
    this.container.appendChild(modal);

    modal.querySelector('#btn-cancel-del').addEventListener('click', () => {
      modal.remove();
    });

    modal.querySelector('#btn-confirm-del').addEventListener('click', async () => {
      modal.remove();
      await saveSystem.delete(slot);
      this.render();
    });
  }

  destroy() {
    this._destroyed = true;
    this._renderToken++;
    if (this._unsubLang) this._unsubLang();
    this.container.innerHTML = '';
  }
}
