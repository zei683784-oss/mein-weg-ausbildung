import { settingsSystem, FPS_OPTIONS, normalizeFpsLimit } from '../systems/SettingsSystem.js';
import { i18n } from '../systems/I18nSystem.js';
import { eventBus } from '../core/EventBus.js';

export class SettingsScreen {
  constructor(container, returnTo = 'menu', options = {}) {
    this.container = container;
    this.returnTo = returnTo;
    this._onClose = typeof options.onClose === 'function' ? options.onClose : null;
    this._unsubLang = eventBus.on('i18n:changed', () => this.render());
    this.render();
  }

  render() {
    const s = settingsSystem.settings || settingsSystem.all || {
      language: 'ar',
      graphicsQuality: 'medium',
      fpsLimit: 60,
      showFps: false,
      masterVolume: 0.8,
      musicVolume: 0.6,
      sfxVolume: 0.8,
      vibration: true
    };
    const activeFps = normalizeFpsLimit(s.fpsLimit);
    const fpsButtonsHtml = FPS_OPTIONS.map(
      (v) => `<button type="button" class="fps-opt ${activeFps === v ? 'active' : ''}" data-fps="${v}">${v}</button>`
    ).join('');

    this.container.innerHTML = `
      <div class="screen overlay-bg">
        <div class="card">
          <h2 class="title">${i18n.t('settings.title')}</h2>

          <div class="field">
            <label>${i18n.t('settings.language')}</label>
            <select class="select" id="set-lang">
              <option value="ar" ${s.language === 'ar' ? 'selected' : ''}>العربية</option>
              <option value="de" ${s.language === 'de' ? 'selected' : ''}>Deutsch</option>
              <option value="en" ${s.language === 'en' ? 'selected' : ''}>English</option>
            </select>
          </div>

          <div class="field">
            <label>${i18n.t('settings.graphics')}</label>
            <select class="select" id="set-graphics">
              <option value="low" ${s.graphicsQuality === 'low' ? 'selected' : ''}>${i18n.t('settings.graphicsLow')}</option>
              <option value="medium" ${s.graphicsQuality === 'medium' ? 'selected' : ''}>${i18n.t('settings.graphicsMedium')}</option>
              <option value="high" ${s.graphicsQuality === 'high' ? 'selected' : ''}>${i18n.t('settings.graphicsHigh')}</option>
            </select>
          </div>

          <div class="field">
            <label>${i18n.t('settings.fpsLimit')}</label>
            <div class="fps-selector" id="set-fps-limit">${fpsButtonsHtml}</div>
          </div>

          <div class="field">
            <label>${i18n.t('settings.masterVolume')}: <span id="val-master" dir="ltr" style="unicode-bidi:isolate;">${Math.round((s.masterVolume ?? 0.8) * 100)}%</span></label>
            <input type="range" min="0" max="100" value="${Math.round((s.masterVolume ?? 0.8) * 100)}" id="set-master" style="width:100%;" />
          </div>

          <div class="field">
            <label>${i18n.t('settings.musicVolume')}: <span id="val-music" dir="ltr" style="unicode-bidi:isolate;">${Math.round((s.musicVolume ?? 0.6) * 100)}%</span></label>
            <input type="range" min="0" max="100" value="${Math.round((s.musicVolume ?? 0.6) * 100)}" id="set-music" style="width:100%;" />
          </div>

          <div class="field">
            <label>${i18n.t('settings.sfxVolume')}: <span id="val-sfx" dir="ltr" style="unicode-bidi:isolate;">${Math.round((s.sfxVolume ?? 0.8) * 100)}%</span></label>
            <input type="range" min="0" max="100" value="${Math.round((s.sfxVolume ?? 0.8) * 100)}" id="set-sfx" style="width:100%;" />
          </div>

          <div class="field row">
            <label style="margin:0;">${i18n.t('settings.showFps')}</label>
            <input type="checkbox" id="set-fps" ${s.showFps ? 'checked' : ''} />
          </div>

          <div class="field row">
            <label style="margin:0;">${i18n.t('settings.vibration')}</label>
            <input type="checkbox" id="set-vib" ${s.vibration !== false ? 'checked' : ''} />
          </div>

          <div class="btn-stack" style="margin-top: 18px;">
            <button class="btn btn-primary" id="btn-save">${i18n.t('settings.save')}</button>
            <button class="btn btn-danger" id="btn-reset">${i18n.t('settings.reset')}</button>
          </div>
        </div>
      </div>
    `;

    this._bindEvents();
  }

  _bindEvents() {
    const langEl = this.container.querySelector('#set-lang');
    const gfxEl = this.container.querySelector('#set-graphics');
    const masterEl = this.container.querySelector('#set-master');
    const musicEl = this.container.querySelector('#set-music');
    const sfxEl = this.container.querySelector('#set-sfx');
    const fpsEl = this.container.querySelector('#set-fps');
    const vibEl = this.container.querySelector('#set-vib');

    langEl.addEventListener('change', async () => {
      const lang = langEl.value;
      await settingsSystem.update({ language: lang });
      i18n.setLanguage(lang);
    });

    gfxEl.addEventListener('change', async () => {
      await settingsSystem.update({ graphicsQuality: gfxEl.value });
    });

    this.container.querySelectorAll('#set-fps-limit [data-fps]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const fps = Number(btn.getAttribute('data-fps'));
        this.container.querySelectorAll('#set-fps-limit [data-fps]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        await settingsSystem.update({ fpsLimit: fps });
      });
    });

    masterEl.addEventListener('input', () => {
      this.container.querySelector('#val-master').textContent = `${masterEl.value}%`;
    });
    masterEl.addEventListener('change', async () => {
      await settingsSystem.update({ masterVolume: Number(masterEl.value) / 100 });
    });

    musicEl.addEventListener('input', () => {
      this.container.querySelector('#val-music').textContent = `${musicEl.value}%`;
    });
    musicEl.addEventListener('change', async () => {
      await settingsSystem.update({ musicVolume: Number(musicEl.value) / 100 });
    });

    sfxEl.addEventListener('input', () => {
      this.container.querySelector('#val-sfx').textContent = `${sfxEl.value}%`;
    });
    sfxEl.addEventListener('change', async () => {
      await settingsSystem.update({ sfxVolume: Number(sfxEl.value) / 100 });
    });

    fpsEl.addEventListener('change', async () => {
      await settingsSystem.update({ showFps: fpsEl.checked });
    });

    vibEl.addEventListener('change', async () => {
      await settingsSystem.update({ vibration: vibEl.checked });
    });

    this.container.querySelector('#btn-reset').addEventListener('click', async () => {
      const prevLang = i18n.language || 'ar';
      await settingsSystem.reset();
      const nextLang = (settingsSystem.settings || settingsSystem.all).language;
      if (nextLang !== prevLang) {
        i18n.setLanguage(nextLang);
      } else {
        this.render();
      }
    });

    this.container.querySelector('#btn-save').addEventListener('click', () => {
      if (this._onClose) {
        this._onClose();
        return;
      }
      eventBus.emit('ui:navigate', { screen: this.returnTo });
    });
  }

  destroy() {
    if (this._unsubLang) this._unsubLang();
    this.container.innerHTML = '';
  }
}
