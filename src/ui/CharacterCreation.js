import { i18n } from '../systems/I18nSystem.js';
import { gameState } from '../core/GameState.js';
import { saveSystem } from '../systems/SaveSystem.js';
import { eventBus } from '../core/EventBus.js';

const SKIN_TONES = ['#f5d0b5', '#e5b899', '#d9a78b', '#b87d56', '#8d5524', '#5c3818'];
const HAIR_COLORS = ['#18181b', '#3f2a1d', '#78350f', '#ca8a04', '#991b1b', '#cbd5e1'];
const SHIRT_COLORS = ['#111827', '#1e3a5f', '#14532d', '#7f1d1d', '#4c1d95', '#f1f5f9'];
const PANTS_COLORS = ['#111827', '#1f2937', '#1e3a8a', '#3f3f46', '#78350f'];

export class CharacterCreation {
  constructor(container) {
    this.container = container;
    this.draft = {
      name: '',
      age: 19,
      gender: 'male',
      living: 'wg',
      appearance: {
        skinTone: SKIN_TONES[2],
        hairStyle: 'short',
        hairColor: HAIR_COLORS[0],
        shirtColor: SHIRT_COLORS[0],
        pantsColor: PANTS_COLORS[0]
      }
    };
    this._unsubLang = eventBus.on('i18n:changed', () => this.render());
  }

  getAppearance() {
    return { ...this.draft.appearance };
  }

  render() {
    const d = this.draft;
    const a = d.appearance;

    this.container.innerHTML = `
      <div class="screen creation-screen">
        <div class="card creation-card">
          <h2 class="title">${i18n.t('creation.title')}</h2>

          <div class="field">
            <label>${i18n.t('creation.name')}</label>
            <input class="input" id="cc-name" type="text" maxlength="20"
              placeholder="${i18n.t('creation.namePlaceholder')}" value="${d.name}" />
            <div id="cc-error" style="color: var(--danger); font-size: 0.8rem; margin-top: 4px; display: none;">
              ${i18n.t('creation.nameRequired')}
            </div>
          </div>

          <div class="row">
            <div class="field" style="flex: 1;">
              <label>${i18n.t('creation.age')}</label>
              <input class="input" id="cc-age" type="number" min="16" max="35" value="${d.age}" />
            </div>
            <div class="field" style="flex: 1.5;">
              <label>${i18n.t('creation.gender')}</label>
              <select class="select" id="cc-gender">
                <option value="male" ${d.gender === 'male' ? 'selected' : ''}>${i18n.t('creation.male')}</option>
                <option value="female" ${d.gender === 'female' ? 'selected' : ''}>${i18n.t('creation.female')}</option>
                <option value="diverse" ${d.gender === 'diverse' ? 'selected' : ''}>${i18n.t('creation.diverse')}</option>
              </select>
            </div>
          </div>

          <div class="field">
            <label>${i18n.t('creation.living')}</label>
            <select class="select" id="cc-living">
              <option value="wg" ${d.living === 'wg' ? 'selected' : ''}>${i18n.t('creation.livingWg')}</option>
              <option value="alone" ${d.living === 'alone' ? 'selected' : ''}>${i18n.t('creation.livingAlone')}</option>
              <option value="parents" ${d.living === 'parents' ? 'selected' : ''}>${i18n.t('creation.livingParents')}</option>
            </select>
          </div>

          <div class="field">
            <label>${i18n.t('creation.hairStyle')}</label>
            <select class="select" id="cc-hairstyle">
              <option value="short" ${a.hairStyle === 'short' ? 'selected' : ''}>${i18n.t('creation.hairShort')}</option>
              <option value="medium" ${a.hairStyle === 'medium' ? 'selected' : ''}>${i18n.t('creation.hairMedium')}</option>
              <option value="curly" ${a.hairStyle === 'curly' ? 'selected' : ''}>${i18n.t('creation.hairCurly')}</option>
              <option value="buzz" ${a.hairStyle === 'buzz' ? 'selected' : ''}>${i18n.t('creation.hairBuzz')}</option>
            </select>
          </div>

          ${this._renderSwatches('skinTone', i18n.t('creation.skinTone'), SKIN_TONES, a.skinTone)}
          ${this._renderSwatches('hairColor', i18n.t('creation.hairColor'), HAIR_COLORS, a.hairColor)}
          ${this._renderSwatches('shirtColor', i18n.t('creation.shirtColor'), SHIRT_COLORS, a.shirtColor)}
          ${this._renderSwatches('pantsColor', i18n.t('creation.pantsColor'), PANTS_COLORS, a.pantsColor)}

          <div class="row" style="margin-top: 16px;">
            <button class="btn" id="cc-back" style="flex: 1;">${i18n.t('menu.back')}</button>
            <button class="btn btn-primary" id="cc-start" style="flex: 2;">${i18n.t('creation.start')}</button>
          </div>
        </div>
      </div>
    `;

    this._bindEvents();
  }

  _renderSwatches(prop, label, colors, activeColor) {
    const items = colors
      .map(
        (c) => `
        <button type="button" class="swatch ${c === activeColor ? 'active' : ''}"
          data-prop="${prop}" data-color="${c}" style="background: ${c};"></button>
      `
      )
      .join('');

    return `
      <div class="field">
        <label>${label}</label>
        <div class="swatch-row">${items}</div>
      </div>
    `;
  }

  _bindEvents() {
    const nameEl = this.container.querySelector('#cc-name');
    const ageEl = this.container.querySelector('#cc-age');
    const genderEl = this.container.querySelector('#cc-gender');
    const livingEl = this.container.querySelector('#cc-living');
    const hairStyleEl = this.container.querySelector('#cc-hairstyle');
    const errorEl = this.container.querySelector('#cc-error');

    nameEl.addEventListener('input', () => {
      this.draft.name = nameEl.value;
      if (this.draft.name.trim()) errorEl.style.display = 'none';
    });

    ageEl.addEventListener('change', () => {
      this.draft.age = Math.max(16, Math.min(35, Number(ageEl.value) || 19));
    });

    genderEl.addEventListener('change', () => {
      this.draft.gender = genderEl.value;
    });

    livingEl.addEventListener('change', () => {
      this.draft.living = livingEl.value;
    });

    hairStyleEl.addEventListener('change', () => {
      this.draft.appearance.hairStyle = hairStyleEl.value;
      eventBus.emit('creation:appearanceChanged', this.getAppearance());
    });

    this.container.querySelectorAll('.swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prop = btn.getAttribute('data-prop');
        const color = btn.getAttribute('data-color');
        this.draft.appearance[prop] = color;

        btn.parentElement.querySelectorAll('.swatch').forEach((s) => s.classList.remove('active'));
        btn.classList.add('active');

        eventBus.emit('creation:appearanceChanged', this.getAppearance());
      });
    });

    this.container.querySelector('#cc-back').addEventListener('click', () => {
      eventBus.emit('ui:navigate', { screen: 'menu' });
    });

    this.container.querySelector('#cc-start').addEventListener('click', async () => {
      const trimmed = this.draft.name.trim();
      if (!trimmed) {
        errorEl.style.display = 'block';
        nameEl.focus();
        return;
      }

      gameState.reset();
      gameState.state.player.name = trimmed;
      gameState.state.player.age = this.draft.age;
      gameState.state.player.gender = this.draft.gender;
      gameState.state.player.livingSituation = this.draft.living;
      gameState.state.player.appearance = this.getAppearance();

      await saveSystem.save(1);
      eventBus.emit('ui:navigate', { screen: 'gameplay' });
    });
  }

  destroy() {
    if (this._unsubLang) this._unsubLang();
    this.container.innerHTML = '';
  }
}
