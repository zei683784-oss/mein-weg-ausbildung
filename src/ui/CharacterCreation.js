import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { i18n } from '../systems/I18nSystem.js';
import { gameState } from '../core/GameState.js';
import { saveSystem } from '../systems/SaveSystem.js';
import { eventBus } from '../core/EventBus.js';

const SKIN_TONES = ['#f5d0b5', '#e5b899', '#d9a78b', '#b87d56', '#8d5524', '#5c3818'];
const HAIR_COLORS = ['#18181b', '#3f2a1d', '#78350f', '#ca8a04', '#991b1b', '#cbd5e1'];
const SHIRT_COLORS = ['#111827', '#1e3a5f', '#14532d', '#7f1d1d', '#4c1d95', '#f1f5f9'];
const PANTS_COLORS = ['#111827', '#1f2937', '#1e3a8a', '#3f3f46', '#78350f'];

const OUTFIT_PRESETS = [
  { id: 'allblack', ar: 'أسود كامل', de: 'All-Black', en: 'All-Black', shirt: '#111827', pants: '#111827' },
  { id: 'campus', ar: 'كاجوال كحلي', de: 'Campus', en: 'Campus', shirt: '#1e3a5f', pants: '#1f2937' },
  { id: 'clean', ar: 'أبيض ورمادي', de: 'Clean', en: 'Clean', shirt: '#f1f5f9', pants: '#3f3f46' },
  { id: 'street', ar: 'زيتي وجينز', de: 'Street', en: 'Street', shirt: '#14532d', pants: '#1e3a8a' }
];

export class CharacterCreation {
  constructor(container) {
    this.container = container;
    this._activeTab = 'identity';
    this._zoomFace = false;
    this._hasDragged = false;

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

    // 3D Studio refs
    this._renderer = null;
    this._scene = null;
    this._camera = null;
    this._rafId = null;
    this._resizeObserver = null;
    this._charRoot = null;
    this._upperBody = null;
    this._headGroup = null;
    this._hairGroup = null;
    this._eyesGroup = null;
    this._leftArm = null;
    this._rightArm = null;
    this._pedestalRing = null;
    this._mats = {};
    this._textures = [];

    // Smooth camera & spin physics
    this._targetRotY = 0.25;
    this._currentRotY = 0.25;
    this._rotVelocity = 0;
    this._isDragging = false;
    this._lastDragX = 0;
    this._camPos = new THREE.Vector3(0, 1.06, 3.0);
    this._camLook = new THREE.Vector3(0, 0.92, 0);
    this._clock = new THREE.Clock();
    this._blinkTimer = 2.6;
    this._blinkProgress = 0;

    this._unsubLang = eventBus.on('i18n:changed', () => {
      if (this._rootEl) this._updateStaticTexts();
    });
  }

  getAppearance() {
    return { ...this.draft.appearance };
  }

  _lang() {
    const l = gameState.state.settings?.language || 'ar';
    return l.startsWith('de') ? 'de' : l.startsWith('en') ? 'en' : 'ar';
  }

  _tr(ar, de, en) {
    const l = this._lang();
    return l === 'de' ? de : l === 'en' ? en : ar;
  }

  _injectStyles() {
    if (document.getElementById('cc-pro-styles')) return;
    const style = document.createElement('style');
    style.id = 'cc-pro-styles';
    style.textContent = `
      .cc-studio-root {
        position: fixed;
        inset: 0;
        z-index: 45;
        display: flex;
        flex-direction: row;
        background: radial-gradient(circle at 26% 48%, #1e293b 0%, #0b1222 58%, #040711 100%);
        color: #f8fafc;
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
        overflow: hidden;
        user-select: none;
        -webkit-user-select: none;
      }

      /* Left: 3D Stage */
      .cc-stage {
        position: relative;
        flex: 0 0 46%;
        height: 100%;
        overflow: hidden;
        touch-action: none;
        cursor: grab;
      }
      .cc-stage:active { cursor: grabbing; }
      .cc-stage canvas {
        width: 100% !important;
        height: 100% !important;
        display: block;
      }

      .cc-stage-badge {
        position: absolute;
        top: calc(12px + env(safe-area-inset-top, 0px));
        left: 14px;
        background: rgba(15, 23, 42, 0.72);
        border: 1px solid rgba(56, 189, 248, 0.35);
        backdrop-filter: blur(10px);
        padding: 6px 12px;
        border-radius: 999px;
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 0.78rem;
        pointer-events: none;
      }
      .cc-stage-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #38bdf8;
        box-shadow: 0 0 10px #38bdf8;
      }
      .cc-stage-name {
        font-weight: 700;
        color: #f8fafc;
        max-width: 140px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .cc-stage-sub {
        color: #94a3b8;
        font-size: 0.72rem;
      }

      .cc-stage-controls {
        position: absolute;
        bottom: calc(12px + env(safe-area-inset-bottom, 0px));
        left: 50%;
        transform: translateX(-50%);
        display: flex;
        align-items: center;
        gap: 8px;
        z-index: 4;
      }
      .cc-pill-btn {
        background: rgba(15, 23, 42, 0.78);
        border: 1px solid rgba(148, 163, 184, 0.3);
        color: #e2e8f0;
        backdrop-filter: blur(10px);
        padding: 7px 12px;
        border-radius: 999px;
        font-size: 0.74rem;
        font-weight: 600;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        transition: all 0.18s ease;
        white-space: nowrap;
      }
      .cc-pill-btn:hover, .cc-pill-btn.active {
        border-color: #38bdf8;
        background: rgba(14, 165, 233, 0.22);
        color: #fff;
      }
      .cc-drag-hint {
        position: absolute;
        bottom: calc(52px + env(safe-area-inset-bottom, 0px));
        left: 50%;
        transform: translateX(-50%);
        font-size: 0.7rem;
        color: rgba(148, 163, 184, 0.85);
        background: rgba(2, 6, 23, 0.5);
        padding: 3px 10px;
        border-radius: 999px;
        pointer-events: none;
        transition: opacity 0.4s ease;
        white-space: nowrap;
      }

      /* Right: Pro Glass Panel */
      .cc-panel {
        flex: 1;
        height: 100%;
        display: flex;
        flex-direction: column;
        background: linear-gradient(160deg, rgba(15, 23, 42, 0.88), rgba(9, 14, 28, 0.95));
        border-left: 1px solid rgba(148, 163, 184, 0.16);
        backdrop-filter: blur(18px);
        padding: calc(12px + env(safe-area-inset-top, 0px)) 16px calc(12px + env(safe-area-inset-bottom, 0px)) 16px;
        box-sizing: border-box;
        min-width: 0;
      }

      .cc-panel-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 10px;
        flex-shrink: 0;
      }
      .cc-panel-title {
        margin: 0;
        font-size: 1.02rem;
        font-weight: 800;
        letter-spacing: -0.01em;
        background: linear-gradient(90deg, #f8fafc, #7dd3fc);
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
      }
      .cc-step-tag {
        font-size: 0.68rem;
        font-weight: 700;
        color: #38bdf8;
        background: rgba(56, 189, 248, 0.12);
        border: 1px solid rgba(56, 189, 248, 0.28);
        padding: 3px 8px;
        border-radius: 999px;
      }

      /* Segmented Tabs */
      .cc-tabs {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 6px;
        background: rgba(2, 6, 23, 0.55);
        padding: 4px;
        border-radius: 12px;
        border: 1px solid rgba(148, 163, 184, 0.14);
        margin-bottom: 12px;
        flex-shrink: 0;
      }
      .cc-tab {
        border: none;
        background: transparent;
        color: #94a3b8;
        font-size: 0.78rem;
        font-weight: 700;
        padding: 7px 6px;
        border-radius: 9px;
        cursor: pointer;
        transition: all 0.2s ease;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
      }
      .cc-tab.active {
        background: linear-gradient(135deg, #0284c7, #2563eb);
        color: #ffffff;
        box-shadow: 0 4px 14px rgba(2, 132, 199, 0.35);
      }

      /* Tab Body */
      .cc-tab-body {
        flex: 1;
        overflow-y: auto;
        padding-inline-end: 2px;
        display: flex;
        flex-direction: column;
        gap: 11px;
        scrollbar-width: thin;
        scrollbar-color: rgba(148, 163, 184, 0.25) transparent;
      }
      .cc-field {
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      .cc-label {
        font-size: 0.74rem;
        font-weight: 600;
        color: #94a3b8;
        display: flex;
        justify-content: space-between;
        align-items: center;
      }
      .cc-row {
        display: flex;
        gap: 10px;
      }
      .cc-input {
        width: 100%;
        box-sizing: border-box;
        background: rgba(15, 23, 42, 0.9);
        border: 1px solid rgba(148, 163, 184, 0.24);
        border-radius: 10px;
        padding: 9px 12px;
        color: #f8fafc;
        font-size: 0.86rem;
        font-weight: 600;
        outline: none;
        transition: border-color 0.2s, box-shadow 0.2s;
      }
      .cc-input:focus {
        border-color: #38bdf8;
        box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.18);
      }
      .cc-input.error {
        border-color: #ef4444;
        box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.2);
      }
      .cc-err-msg {
        color: #f87171;
        font-size: 0.72rem;
        font-weight: 600;
        display: none;
      }

      /* Choice Pills (Gender, Living, Hair) */
      .cc-chip-grid {
        display: grid;
        gap: 7px;
      }
      .cc-chip-grid.cols-3 { grid-template-columns: repeat(3, 1fr); }
      .cc-chip-grid.cols-2 { grid-template-columns: repeat(2, 1fr); }
      .cc-chip-grid.cols-4 { grid-template-columns: repeat(4, 1fr); }

      .cc-chip {
        background: rgba(30, 41, 59, 0.65);
        border: 1px solid rgba(148, 163, 184, 0.2);
        border-radius: 10px;
        padding: 8px 6px;
        color: #cbd5e1;
        font-size: 0.76rem;
        font-weight: 700;
        cursor: pointer;
        text-align: center;
        transition: all 0.18s ease;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
      }
      .cc-chip.active {
        background: rgba(14, 165, 233, 0.18);
        border-color: #38bdf8;
        color: #ffffff;
        box-shadow: 0 0 14px rgba(56, 189, 248, 0.2);
      }
      .cc-chip-sub {
        font-size: 0.64rem;
        font-weight: 500;
        color: #94a3b8;
      }
      .cc-chip.active .cc-chip-sub { color: #bae6fd; }

      /* Swatches */
      .cc-swatches {
        display: flex;
        flex-wrap: wrap;
        gap: 9px;
        align-items: center;
      }
      .cc-swatch {
        width: 30px;
        height: 30px;
        border-radius: 50%;
        border: 2px solid rgba(255, 255, 255, 0.18);
        cursor: pointer;
        position: relative;
        transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
        padding: 0;
      }
      .cc-swatch:hover { transform: scale(1.08); }
      .cc-swatch.active {
        transform: scale(1.14);
        border-color: #ffffff;
        box-shadow: 0 0 0 3px #38bdf8, 0 4px 12px rgba(56, 189, 248, 0.45);
      }

      /* Footer */
      .cc-footer {
        display: flex;
        gap: 10px;
        padding-top: 10px;
        margin-top: 8px;
        border-top: 1px solid rgba(148, 163, 184, 0.14);
        flex-shrink: 0;
      }
      .cc-btn {
        border: none;
        border-radius: 11px;
        padding: 10px 14px;
        font-size: 0.85rem;
        font-weight: 800;
        cursor: pointer;
        transition: transform 0.14s ease, filter 0.14s ease, box-shadow 0.2s ease;
      }
      .cc-btn:active { transform: scale(0.97); }
      .cc-btn-back {
        flex: 1;
        background: rgba(30, 41, 59, 0.85);
        border: 1px solid rgba(148, 163, 184, 0.25);
        color: #e2e8f0;
      }
      .cc-btn-start {
        flex: 2.2;
        background: linear-gradient(135deg, #38bdf8 0%, #0284c7 60%, #2563eb 100%);
        color: #020617;
        box-shadow: 0 6px 20px rgba(56, 189, 248, 0.35);
      }
      .cc-btn-start:hover { filter: brightness(1.08); }

      /* Portrait fallback */
      @media (orientation: portrait) and (max-width: 720px) {
        .cc-studio-root { flex-direction: column; }
        .cc-stage { flex: 0 0 42%; width: 100%; }
        .cc-panel {
          border-left: none;
          border-top: 1px solid rgba(148, 163, 184, 0.18);
          border-radius: 20px 20px 0 0;
        }
      }
    `;
    document.head.appendChild(style);
  }

  render() {
    this._cleanup3D();
    this._injectStyles();

    const isRtl = this._lang() === 'ar';

    this.container.innerHTML = `
      <div class="cc-studio-root" id="cc-studio-root">
        <div class="cc-stage" id="cc-stage">
          <div class="cc-stage-badge">
            <span class="cc-stage-dot"></span>
            <span class="cc-stage-name" id="cc-badge-name">${this._escape(this.draft.name) || 'Azubi'}</span>
            <span class="cc-stage-sub" id="cc-badge-sub">${this.draft.age} · ${this.draft.living.toUpperCase()}</span>
          </div>
          <div class="cc-drag-hint" id="cc-drag-hint">↔ ${this._tr('اسحب لتدوير الشخصية', 'Ziehen zum Drehen', 'Drag to rotate')}</div>
          <div class="cc-stage-controls">
            <button type="button" class="cc-pill-btn" id="cc-zoom-btn">
              🔍 <span id="cc-zoom-lbl">${this._tr('الوجه', 'Gesicht', 'Face')}</span>
            </button>
            <button type="button" class="cc-pill-btn" id="cc-rand-btn">
              🎲 <span>${this._tr('عشوائي', 'Zufällig', 'Random')}</span>
            </button>
          </div>
        </div>

        <div class="cc-panel" dir="${isRtl ? 'rtl' : 'ltr'}">
          <div class="cc-panel-header">
            <h2 class="cc-panel-title" id="cc-title">${i18n.t('creation.title')}</h2>
            <span class="cc-step-tag">AZUBI IT</span>
          </div>

          <div class="cc-tabs" id="cc-tabs">
            <button type="button" class="cc-tab active" data-tab="identity">🪪 ${this._tr('الهوية', 'Profil', 'Identity')}</button>
            <button type="button" class="cc-tab" data-tab="look">✂️ ${this._tr('المظهر', 'Aussehen', 'Look')}</button>
            <button type="button" class="cc-tab" data-tab="outfit">👕 ${this._tr('الملابس', 'Outfit', 'Outfit')}</button>
          </div>

          <div class="cc-tab-body" id="cc-tab-body"></div>

          <div class="cc-footer">
            <button type="button" class="cc-btn cc-btn-back" id="cc-back">${i18n.t('menu.back')}</button>
            <button type="button" class="cc-btn cc-btn-start" id="cc-start">${i18n.t('creation.start')} 🚀</button>
          </div>
        </div>
      </div>
    `;

    this._rootEl = this.container.querySelector('#cc-studio-root');
    this._stageEl = this.container.querySelector('#cc-stage');
    this._tabBodyEl = this.container.querySelector('#cc-tab-body');

    this._init3DStudio();
    this._bindGlobalControls();
    this._renderTabBody();
  }

  _escape(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  _updateStaticTexts() {
    if (!this._rootEl) return;
    const panel = this._rootEl.querySelector('.cc-panel');
    if (panel) panel.dir = this._lang() === 'ar' ? 'rtl' : 'ltr';
    const title = this._rootEl.querySelector('#cc-title');
    if (title) title.textContent = i18n.t('creation.title');
    const back = this._rootEl.querySelector('#cc-back');
    if (back) back.textContent = i18n.t('menu.back');
    const start = this._rootEl.querySelector('#cc-start');
    if (start) start.textContent = `${i18n.t('creation.start')} 🚀`;
    this._renderTabBody();
  }

  _updateStageBadge() {
    const n = this.container.querySelector('#cc-badge-name');
    const s = this.container.querySelector('#cc-badge-sub');
    if (n) n.textContent = this.draft.name.trim() || 'Azubi';
    if (s) s.textContent = `${this.draft.age} · ${this.draft.living.toUpperCase()}`;
  }

  _renderTabBody() {
    if (!this._tabBodyEl) return;
    const d = this.draft;
    const a = d.appearance;

    this.container.querySelectorAll('.cc-tab').forEach((t) => {
      t.classList.toggle('active', t.dataset.tab === this._activeTab);
    });

    if (this._activeTab === 'identity') {
      this._tabBodyEl.innerHTML = `
        <div class="cc-field">
          <label class="cc-label">${i18n.t('creation.name')}</label>
          <input class="cc-input" id="cc-name" type="text" maxlength="20"
            placeholder="${i18n.t('creation.namePlaceholder')}" value="${this._escape(d.name)}" />
          <div id="cc-error" class="cc-err-msg">${i18n.t('creation.nameRequired')}</div>
        </div>

        <div class="cc-row">
          <div class="cc-field" style="flex: 0 0 92px;">
            <label class="cc-label">${i18n.t('creation.age')}</label>
            <input class="cc-input" id="cc-age" type="number" min="16" max="35" value="${d.age}" />
          </div>
          <div class="cc-field" style="flex: 1;">
            <label class="cc-label">${i18n.t('creation.gender')}</label>
            <div class="cc-chip-grid cols-3">
              ${[
                ['male', i18n.t('creation.male')],
                ['female', i18n.t('creation.female')],
                ['diverse', i18n.t('creation.diverse')]
              ]
                .map(
                  ([val, lbl]) => `
                <button type="button" class="cc-chip ${d.gender === val ? 'active' : ''}" data-gender="${val}">
                  <span>${lbl}</span>
                </button>`
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="cc-field">
          <label class="cc-label">${i18n.t('creation.living')}</label>
          <div class="cc-chip-grid cols-3">
            ${[
              ['wg', i18n.t('creation.livingWg'), '420 €/M'],
              ['alone', i18n.t('creation.livingAlone'), '580 €/M'],
              ['parents', i18n.t('creation.livingParents'), '0 €/M']
            ]
              .map(
                ([val, lbl, sub]) => `
              <button type="button" class="cc-chip ${d.living === val ? 'active' : ''}" data-living="${val}">
                <span>${lbl}</span>
                <span class="cc-chip-sub">${sub}</span>
              </button>`
              )
              .join('')}
          </div>
        </div>
      `;

      const nameEl = this._tabBodyEl.querySelector('#cc-name');
      const ageEl = this._tabBodyEl.querySelector('#cc-age');
      const errEl = this._tabBodyEl.querySelector('#cc-error');

      nameEl.addEventListener('input', () => {
        this.draft.name = nameEl.value;
        if (this.draft.name.trim()) {
          errEl.style.display = 'none';
          nameEl.classList.remove('error');
        }
        this._updateStageBadge();
      });

      ageEl.addEventListener('change', () => {
        this.draft.age = Math.max(16, Math.min(35, Number(ageEl.value) || 19));
        ageEl.value = this.draft.age;
        this._updateStageBadge();
      });

      this._tabBodyEl.querySelectorAll('[data-gender]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.draft.gender = btn.dataset.gender;
          this._tabBodyEl.querySelectorAll('[data-gender]').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this._rebuildCharacter();
        });
      });

      this._tabBodyEl.querySelectorAll('[data-living]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.draft.living = btn.dataset.living;
          this._tabBodyEl.querySelectorAll('[data-living]').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this._updateStageBadge();
        });
      });
    } else if (this._activeTab === 'look') {
      this._tabBodyEl.innerHTML = `
        <div class="cc-field">
          <label class="cc-label">${i18n.t('creation.hairStyle')}</label>
          <div class="cc-chip-grid cols-4">
            ${[
              ['short', i18n.t('creation.hairShort')],
              ['medium', i18n.t('creation.hairMedium')],
              ['curly', i18n.t('creation.hairCurly')],
              ['buzz', i18n.t('creation.hairBuzz')]
            ]
              .map(
                ([val, lbl]) => `
              <button type="button" class="cc-chip ${a.hairStyle === val ? 'active' : ''}" data-hair="${val}">
                <span>${lbl}</span>
              </button>`
              )
              .join('')}
          </div>
        </div>

        ${this._renderSwatches('skinTone', i18n.t('creation.skinTone'), SKIN_TONES, a.skinTone)}
        ${this._renderSwatches('hairColor', i18n.t('creation.hairColor'), HAIR_COLORS, a.hairColor)}
      `;

      this._tabBodyEl.querySelectorAll('[data-hair]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.draft.appearance.hairStyle = btn.dataset.hair;
          this._tabBodyEl.querySelectorAll('[data-hair]').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this._buildHair(this.draft.appearance.hairStyle);
          this._emitAppearance();
        });
      });

      this._bindSwatches();
    } else if (this._activeTab === 'outfit') {
      this._tabBodyEl.innerHTML = `
        <div class="cc-field">
          <label class="cc-label">${this._tr('ستايلات سريعة', 'Schnell-Outfits', 'Quick Styles')}</label>
          <div class="cc-chip-grid cols-4">
            ${OUTFIT_PRESETS.map((p) => {
              const isAct = a.shirtColor === p.shirt && a.pantsColor === p.pants;
              return `
                <button type="button" class="cc-chip ${isAct ? 'active' : ''}" data-preset="${p.id}">
                  <span>${this._tr(p.ar, p.de, p.en)}</span>
                </button>`;
            }).join('')}
          </div>
        </div>

        ${this._renderSwatches('shirtColor', i18n.t('creation.shirtColor'), SHIRT_COLORS, a.shirtColor)}
        ${this._renderSwatches('pantsColor', i18n.t('creation.pantsColor'), PANTS_COLORS, a.pantsColor)}
      `;

      this._tabBodyEl.querySelectorAll('[data-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const preset = OUTFIT_PRESETS.find((p) => p.id === btn.dataset.preset);
          if (!preset) return;
          this.draft.appearance.shirtColor = preset.shirt;
          this.draft.appearance.pantsColor = preset.pants;
          this._applyColors();
          this._emitAppearance();
          this._renderTabBody();
        });
      });

      this._bindSwatches();
    }
  }

  _renderSwatches(prop, label, colors, activeColor) {
    return `
      <div class="cc-field">
        <label class="cc-label">${label}</label>
        <div class="cc-swatches">
          ${colors
            .map(
              (c) => `
            <button type="button" class="cc-swatch ${c === activeColor ? 'active' : ''}"
              data-prop="${prop}" data-color="${c}" style="background:${c};"></button>`
            )
            .join('')}
        </div>
      </div>
    `;
  }

  _bindSwatches() {
    this._tabBodyEl.querySelectorAll('.cc-swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prop = btn.dataset.prop;
        const color = btn.dataset.color;
        this.draft.appearance[prop] = color;

        btn.parentElement.querySelectorAll('.cc-swatch').forEach((s) => s.classList.remove('active'));
        btn.classList.add('active');

        this._applyColors();
        this._emitAppearance();
      });
    });
  }

  _emitAppearance() {
    eventBus.emit('creation:appearanceChanged', this.getAppearance());
  }

  _bindGlobalControls() {
    // Tabs
    this.container.querySelectorAll('.cc-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._activeTab = btn.dataset.tab;
        // Auto-frame face when editing hair/skin, full body otherwise
        this._setZoom(this._activeTab === 'look');
        this._renderTabBody();
      });
    });

    // Zoom button
    const zoomBtn = this.container.querySelector('#cc-zoom-btn');
    zoomBtn.addEventListener('click', () => {
      this._setZoom(!this._zoomFace);
    });

    // Randomize button
    const randBtn = this.container.querySelector('#cc-rand-btn');
    randBtn.addEventListener('click', () => {
      const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
      this.draft.appearance.skinTone = pick(SKIN_TONES);
      this.draft.appearance.hairColor = pick(HAIR_COLORS);
      this.draft.appearance.shirtColor = pick(SHIRT_COLORS);
      this.draft.appearance.pantsColor = pick(PANTS_COLORS);
      this.draft.appearance.hairStyle = pick(['short', 'medium', 'curly', 'buzz']);
      this._buildHair(this.draft.appearance.hairStyle);
      this._applyColors();
      this._targetRotY += Math.PI * 0.45;
      this._emitAppearance();
      this._renderTabBody();
    });

    // Back button
    this.container.querySelector('#cc-back').addEventListener('click', () => {
      eventBus.emit('ui:navigate', { screen: 'menu' });
    });

    // Start button
    this.container.querySelector('#cc-start').addEventListener('click', async () => {
      const trimmed = this.draft.name.trim();
      if (!trimmed) {
        if (this._activeTab !== 'identity') {
          this._activeTab = 'identity';
          this._setZoom(false);
          this._renderTabBody();
        }
        const nameEl = this._tabBodyEl.querySelector('#cc-name');
        const errEl = this._tabBodyEl.querySelector('#cc-error');
        if (errEl) errEl.style.display = 'block';
        if (nameEl) {
          nameEl.classList.add('error');
          nameEl.focus();
        }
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

    // 360° Drag rotation on 3D stage
    const stage = this._stageEl;
    const onDown = (e) => {
      if (e.target.closest('button')) return;
      this._isDragging = true;
      this._lastDragX = e.clientX;
      this._rotVelocity = 0;
      if (!this._hasDragged) {
        this._hasDragged = true;
        const hint = this.container.querySelector('#cc-drag-hint');
        if (hint) hint.style.opacity = '0';
      }
    };
    const onMove = (e) => {
      if (!this._isDragging) return;
      const dx = e.clientX - this._lastDragX;
      this._lastDragX = e.clientX;
      this._targetRotY += dx * 0.011;
      this._rotVelocity = dx * 0.004;
    };
    const onUp = () => {
      this._isDragging = false;
    };

    stage.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    this._unbindDrag = () => {
      stage.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }

  _setZoom(faceMode) {
    this._zoomFace = faceMode;
    const btn = this.container.querySelector('#cc-zoom-btn');
    const lbl = this.container.querySelector('#cc-zoom-lbl');
    if (btn) btn.classList.toggle('active', faceMode);
    if (lbl) {
      lbl.textContent = faceMode
        ? this._tr('جسم كامل', 'Ganzkörper', 'Full Body')
        : this._tr('الوجه', 'Gesicht', 'Face');
    }
  }

  /* ------------------------------------------------------------------ */
  /*  3D Studio & Stylized Character                                     */
  /* ------------------------------------------------------------------ */

  _init3DStudio() {
    const stage = this._stageEl;
    if (!stage) return;

    const w = Math.max(stage.clientWidth, 240);
    const h = Math.max(stage.clientHeight, 240);

    this._scene = new THREE.Scene();

    this._camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 30);
    this._camera.position.copy(this._camPos);
    this._camera.lookAt(this._camLook);

    this._renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this._renderer.setSize(w, h);
    this._renderer.outputColorSpace = THREE.SRGBColorSpace;
    this._renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this._renderer.toneMappingExposure = 1.12;
    stage.insertBefore(this._renderer.domElement, stage.firstChild);

    // 3-Point Studio Lighting
    const hemi = new THREE.HemisphereLight('#e0f2fe', '#0f172a', 0.85);
    this._scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff7ed', 1.65);
    keyLight.position.set(2.4, 3.6, 3.2);
    this._scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#bae6fd', 0.75);
    fillLight.position.set(-2.6, 2.0, 2.0);
    this._scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#38bdf8', 1.55);
    rimLight.position.set(-1.6, 2.5, -2.8);
    this._scene.add(rimLight);

    const backWarm = new THREE.PointLight('#6366f1', 0.8, 6);
    backWarm.position.set(1.8, 1.4, -2.0);
    this._scene.add(backWarm);

    this._buildPedestal();
    this._buildMaterials();
    this._rebuildCharacter();

    // Responsive resize
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => this._onResize());
      this._resizeObserver.observe(stage);
    }
    this._onWinResize = () => this._onResize();
    window.addEventListener('resize', this._onWinResize);

    this._clock.start();
    const tick = () => {
      this._rafId = requestAnimationFrame(tick);
      this._animate();
      this._renderer.render(this._scene, this._camera);
    };
    tick();
  }

  _onResize() {
    if (!this._stageEl || !this._renderer || !this._camera) return;
    const w = Math.max(this._stageEl.clientWidth, 120);
    const h = Math.max(this._stageEl.clientHeight, 120);
    this._camera.aspect = w / h;
    this._camera.updateProjectionMatrix();
    this._renderer.setSize(w, h);
  }

  _buildPedestal() {
    const ped = new THREE.Group();
    ped.position.y = -0.06;

    const baseMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.35,
      metalness: 0.7
    });
    const topMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.45,
      metalness: 0.45
    });
    const ringMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0ea5e9',
      emissiveIntensity: 1.5,
      roughness: 0.2
    });

    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.74, 0.08, 40), baseMat);
    lower.position.y = -0.02;
    ped.add(lower);

    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.62, 0.05, 40), topMat);
    plate.position.y = 0.035;
    ped.add(plate);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.61, 0.012, 10, 48), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.058;
    this._pedestalRing = ring;
    ped.add(ring);

    // Soft contact shadow disc
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    g.addColorStop(0, 'rgba(2, 6, 23, 0.65)');
    g.addColorStop(0.55, 'rgba(2, 6, 23, 0.25)');
    g.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const shadowTex = new THREE.CanvasTexture(c);
    this._textures.push(shadowTex);
    const shadowDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.95),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.062;
    ped.add(shadowDisc);

    this._scene.add(ped);
  }

  _buildMaterials() {
    const a = this.draft.appearance;
    this._mats = {
      skin: new THREE.MeshStandardMaterial({ color: a.skinTone, roughness: 0.62, metalness: 0.02 }),
      lip: new THREE.MeshStandardMaterial({ color: '#b57b6c', roughness: 0.7 }),
      hair: new THREE.MeshStandardMaterial({ color: a.hairColor, roughness: 0.72, metalness: 0.06 }),
      shirt: new THREE.MeshStandardMaterial({ color: a.shirtColor, roughness: 0.82, metalness: 0.04 }),
      shirtAccent: new THREE.MeshStandardMaterial({ color: a.shirtColor, roughness: 0.9 }),
      pants: new THREE.MeshStandardMaterial({ color: a.pantsColor, roughness: 0.85, metalness: 0.03 }),
      belt: new THREE.MeshStandardMaterial({ color: '#09090b', roughness: 0.45, metalness: 0.3 }),
      buckle: new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.25, metalness: 0.85 }),
      sole: new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.55 }),
      shoeUpper: new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5 }),
      eyeWhite: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.15 }),
      eyeIris: new THREE.MeshStandardMaterial({ color: '#3b2416', roughness: 0.2 }),
      eyePupil: new THREE.MeshStandardMaterial({ color: '#09090b', roughness: 0.1 }),
      cord: new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.8 })
    };
    this._syncAccentShades();
  }

  _syncAccentShades() {
    if (!this._mats.shirtAccent || !this._mats.lip) return;
    const shirtCol = new THREE.Color(this.draft.appearance.shirtColor);
    const hsl = {};
    shirtCol.getHSL(hsl);
    this._mats.shirtAccent.color.setHSL(hsl.h, hsl.s, Math.max(0.04, hsl.l * 0.78));

    const skinCol = new THREE.Color(this.draft.appearance.skinTone);
    const shsl = {};
    skinCol.getHSL(shsl);
    this._mats.lip.color.setHSL(shsl.h, Math.min(1, shsl.s * 1.15), Math.max(0.18, shsl.l * 0.74));
  }

  _applyColors() {
    const a = this.draft.appearance;
    if (!this._mats.skin) return;
    this._mats.skin.color.set(a.skinTone);
    this._mats.hair.color.set(a.hairColor);
    this._mats.shirt.color.set(a.shirtColor);
    this._mats.pants.color.set(a.pantsColor);
    this._syncAccentShades();
  }

  _rebuildCharacter() {
    if (this._charRoot) {
      this._charRoot.traverse((o) => {
        if (o.isMesh && o.geometry) o.geometry.dispose();
      });
      this._scene.remove(this._charRoot);
    }

    const M = this._mats;
    const isFemale = this.draft.gender === 'female';
    const torsoW = isFemale ? 0.34 : 0.40;

    this._charRoot = new THREE.Group();
    this._scene.add(this._charRoot);

    // Shoes (two-tone modern sneakers)
    [-0.105, 0.105].forEach((x) => {
      const shoe = new THREE.Group();
      shoe.position.set(x, 0, 0);
      const sole = new THREE.Mesh(new RoundedBoxGeometry(0.115, 0.034, 0.235, 2, 0.012), M.sole);
      sole.position.set(0, 0.017, 0.032);
      const upper = new THREE.Mesh(new RoundedBoxGeometry(0.104, 0.072, 0.19, 3, 0.026), M.shoeUpper);
      upper.position.set(0, 0.06, 0.014);
      const toeCap = new THREE.Mesh(new RoundedBoxGeometry(0.098, 0.038, 0.075, 2, 0.016), M.sole);
      toeCap.position.set(0, 0.042, 0.098);
      const laces = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.012, 0.065, 2, 0.005), M.cord);
      laces.position.set(0, 0.092, 0.045);
      laces.rotation.x = 0.25;
      shoe.add(sole, upper, toeCap, laces);
      this._charRoot.add(shoe);
    });

    // Relaxed / tapered trousers
    [-0.105, 0.105].forEach((x) => {
      const leg = new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.72, 0.165, 3, 0.048), M.pants);
      leg.position.set(x, 0.45, 0);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.068, 0.035, 16), M.pants);
      cuff.position.set(x, 0.105, 0);
      this._charRoot.add(leg, cuff);
    });

    const hips = new THREE.Mesh(new RoundedBoxGeometry(isFemale ? 0.37 : 0.36, 0.18, 0.215, 3, 0.055), M.pants);
    hips.position.set(0, 0.82, 0);
    const belt = new THREE.Mesh(new RoundedBoxGeometry(isFemale ? 0.375 : 0.368, 0.036, 0.222, 2, 0.01), M.belt);
    belt.position.set(0, 0.895, 0);
    const buckle = new THREE.Mesh(new RoundedBoxGeometry(0.052, 0.042, 0.016, 2, 0.005), M.buckle);
    buckle.position.set(0, 0.895, 0.114);
    this._charRoot.add(hips, belt, buckle);

    // Upper body (animated breathing)
    this._upperBody = new THREE.Group();
    this._upperBody.position.set(0, 0.9, 0);
    this._charRoot.add(this._upperBody);

    const torso = new THREE.Mesh(new RoundedBoxGeometry(torsoW, 0.48, 0.23, 4, 0.068), M.shirt);
    torso.position.set(0, 0.24, 0);
    this._upperBody.add(torso);

    // Ribbed hem + kangaroo pocket + folded hood + drawstrings
    const hem = new THREE.Mesh(new RoundedBoxGeometry(torsoW - 0.01, 0.048, 0.228, 2, 0.018), M.shirtAccent);
    hem.position.set(0, 0.025, 0);
    const pocket = new THREE.Mesh(new RoundedBoxGeometry(0.21, 0.125, 0.032, 3, 0.014), M.shirtAccent);
    pocket.position.set(0, 0.135, 0.108);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.102, 0.035, 10, 22), M.shirtAccent);
    collar.rotation.x = Math.PI / 2 + 0.22;
    collar.position.set(0, 0.468, -0.018);
    const hoodBack = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.11, 0.09, 3, 0.04), M.shirt);
    hoodBack.position.set(0, 0.44, -0.11);
    hoodBack.rotation.x = -0.35;
    this._upperBody.add(hem, pocket, collar, hoodBack);

    [-0.042, 0.042].forEach((cx) => {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.13, 8), M.cord);
      cord.position.set(cx, 0.365, 0.118);
      this._upperBody.add(cord);
    });

    // Arms
    const buildArm = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * (torsoW / 2 + 0.056), 0.425, 0);
      pivot.rotation.z = side * 0.095;

      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 12), M.shirt);
      const sleeve = new THREE.Mesh(new RoundedBoxGeometry(0.112, 0.40, 0.114, 3, 0.042), M.shirt);
      sleeve.position.set(0, -0.20, 0);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.042, 0.036, 14), M.shirtAccent);
      cuff.position.set(0, -0.405, 0);
      const hand = new THREE.Mesh(new RoundedBoxGeometry(0.064, 0.088, 0.072, 3, 0.025), M.skin);
      hand.position.set(0, -0.455, 0.008);

      pivot.add(shoulder, sleeve, cuff, hand);
      return pivot;
    };
    this._leftArm = buildArm(-1);
    this._rightArm = buildArm(1);
    this._upperBody.add(this._leftArm, this._rightArm);

    // Head & Expressive Face
    this._headGroup = new THREE.Group();
    this._headGroup.position.set(0, 0.49, 0);
    this._upperBody.add(this._headGroup);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.066, 0.115, 16), M.skin);
    neck.position.set(0, 0.045, 0);
    this._headGroup.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 26, 22), M.skin);
    head.scale.set(0.93, 1.07, 0.97);
    head.position.set(0, 0.195, 0);
    this._headGroup.add(head);

    // Ears
    [-0.132, 0.132].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), M.skin);
      ear.scale.set(0.55, 1.05, 0.8);
      ear.position.set(ex, 0.185, -0.005);
      this._headGroup.add(ear);
    });

    // Nose & subtle friendly mouth
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.017, 12, 10), M.skin);
    nose.scale.set(0.85, 1.15, 1.1);
    nose.position.set(0, 0.178, 0.138);
    const mouth = new THREE.Mesh(new RoundedBoxGeometry(0.046, 0.011, 0.012, 2, 0.005), M.lip);
    mouth.position.set(0, 0.126, 0.126);
    this._headGroup.add(nose, mouth);

    // Eyes (grouped for natural blinking)
    this._eyesGroup = new THREE.Group();
    this._eyesGroup.position.set(0, 0.205, 0);
    this._headGroup.add(this._eyesGroup);

    [-0.05, 0.05].forEach((ex) => {
      const eye = new THREE.Group();
      eye.position.set(ex, 0, 0.122);

      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 12), M.eyeWhite);
      sclera.scale.set(1.08, 1.0, 0.52);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.014, 14, 12), M.eyeIris);
      iris.scale.set(1.0, 1.0, 0.55);
      iris.position.set(0, 0, 0.008);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 12, 10), M.eyePupil);
      pupil.scale.set(1.0, 1.0, 0.55);
      pupil.position.set(0, 0, 0.012);
      const gleam = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 8, 8), M.eyeWhite);
      gleam.position.set(0.0055, 0.0055, 0.0155);

      eye.add(sclera, iris, pupil, gleam);
      this._eyesGroup.add(eye);

      // Eyebrow
      const brow = new THREE.Mesh(new RoundedBoxGeometry(0.046, 0.011, 0.014, 2, 0.004), M.hair);
      brow.position.set(ex, 0.24, 0.126);
      brow.rotation.z = ex < 0 ? 0.08 : -0.08;
      this._headGroup.add(brow);
    });

    this._hairGroup = new THREE.Group();
    this._hairGroup.position.set(0, 0.195, 0);
    this._headGroup.add(this._hairGroup);
    this._buildHair(this.draft.appearance.hairStyle);
  }

  _buildHair(style) {
    if (!this._hairGroup) return;
    while (this._hairGroup.children.length) {
      const child = this._hairGroup.children.pop();
      if (child.geometry) child.geometry.dispose();
    }

    const mat = this._mats.hair;

    // Base crown skullcap
    const addCap = (r, phiLen, sx = 0.98, sy = 1.08, sz = 1.01, y = 0.01, z = -0.008) => {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(r, 22, 16, 0, Math.PI * 2, 0, phiLen),
        mat
      );
      mesh.scale.set(sx, sy, sz);
      mesh.position.set(0, y, z);
      this._hairGroup.add(mesh);
      return mesh;
    };

    if (style === 'buzz') {
      addCap(0.148, Math.PI * 0.58, 0.96, 1.08, 0.99, 0.005, -0.006);
      const back = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.11, 0.1, 3, 0.04), mat);
      back.position.set(0, -0.02, -0.105);
      this._hairGroup.add(back);
    } else if (style === 'short') {
      addCap(0.15, Math.PI * 0.6, 0.98, 1.09, 1.02, 0.008, -0.01);
      // Textured modern quiff / sweep
      const topMain = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.085, 0.24, 4, 0.038), mat);
      topMain.position.set(0.01, 0.135, 0.02);
      topMain.rotation.set(-0.14, 0.08, -0.06);
      const frontWave = new THREE.Mesh(new RoundedBoxGeometry(0.19, 0.06, 0.11, 3, 0.028), mat);
      frontWave.position.set(0.02, 0.115, 0.105);
      frontWave.rotation.set(0.25, 0.12, -0.1);
      const backFade = new THREE.Mesh(new RoundedBoxGeometry(0.23, 0.13, 0.1, 3, 0.042), mat);
      backFade.position.set(0, -0.01, -0.108);
      this._hairGroup.add(topMain, frontWave, backFade);
    } else if (style === 'medium') {
      addCap(0.156, Math.PI * 0.66, 1.03, 1.12, 1.06, 0.012, -0.012);
      // Side locks & bangs
      [-0.125, 0.125].forEach((sx) => {
        const side = new THREE.Mesh(new RoundedBoxGeometry(0.075, 0.21, 0.16, 3, 0.032), mat);
        side.position.set(sx, 0.005, -0.02);
        side.rotation.z = sx < 0 ? 0.1 : -0.1;
        this._hairGroup.add(side);
      });
      const bangL = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.065, 0.09, 3, 0.026), mat);
      bangL.position.set(-0.045, 0.11, 0.105);
      bangL.rotation.set(0.3, -0.18, 0.18);
      const bangR = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.06, 0.085, 3, 0.025), mat);
      bangR.position.set(0.06, 0.11, 0.102);
      bangR.rotation.set(0.28, 0.22, -0.2);
      const backHair = new THREE.Mesh(new RoundedBoxGeometry(0.27, 0.22, 0.13, 4, 0.05), mat);
      backHair.position.set(0, -0.03, -0.11);
      this._hairGroup.add(bangL, bangR, backHair);
    } else if (style === 'curly') {
      addCap(0.15, Math.PI * 0.58, 0.99, 1.09, 1.02, 0.008, -0.01);
      const curls = [
        [0, 0.165, 0.03, 0.054], [-0.075, 0.155, 0.04, 0.048], [0.075, 0.155, 0.04, 0.048],
        [-0.045, 0.14, 0.11, 0.044], [0.045, 0.14, 0.11, 0.044], [0, 0.125, 0.132, 0.04],
        [-0.115, 0.115, 0.07, 0.042], [0.115, 0.115, 0.07, 0.042],
        [-0.125, 0.095, -0.01, 0.045], [0.125, 0.095, -0.01, 0.045],
        [-0.06, 0.16, -0.055, 0.05], [0.06, 0.16, -0.055, 0.05],
        [0, 0.135, -0.115, 0.048], [-0.09, 0.105, -0.105, 0.045], [0.09, 0.105, -0.105, 0.045],
        [-0.05, 0.045, -0.135, 0.044], [0.05, 0.045, -0.135, 0.044],
        [-0.11, 0.04, -0.09, 0.04], [0.11, 0.04, -0.09, 0.04]
      ];
      curls.forEach(([x, y, z, r]) => {
        const c = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat);
        c.position.set(x, y, z);
        this._hairGroup.add(c);
      });
    }
  }

  _animate() {
    const dt = Math.min(this._clock.getDelta(), 0.05);
    const t = this._clock.elapsedTime;

    // Inertial rotation
    if (!this._isDragging) {
      this._targetRotY += this._rotVelocity;
      this._rotVelocity *= Math.pow(0.08, dt);
    }
    this._currentRotY += (this._targetRotY - this._currentRotY) * Math.min(1, dt * 10);
    if (this._charRoot) {
      this._charRoot.rotation.y = this._currentRotY;
    }

    // Subtle breathing & idle motion
    if (this._upperBody) {
      this._upperBody.position.y = 0.9 + Math.sin(t * 2.1) * 0.008;
    }
    if (this._headGroup) {
      this._headGroup.rotation.y = Math.sin(t * 0.8) * 0.045;
      this._headGroup.rotation.x = Math.sin(t * 1.15) * 0.02;
    }
    if (this._leftArm && this._rightArm) {
      const sway = Math.sin(t * 2.1) * 0.015;
      this._leftArm.rotation.z = -0.095 - sway;
      this._rightArm.rotation.z = 0.095 + sway;
    }

    // Natural blinking
    if (this._eyesGroup) {
      this._blinkTimer -= dt;
      if (this._blinkTimer <= 0) {
        this._blinkProgress += dt * 11;
        const scaleY = Math.max(0.08, Math.abs(Math.cos(this._blinkProgress)));
        this._eyesGroup.scale.y = scaleY;
        if (this._blinkProgress >= Math.PI) {
          this._eyesGroup.scale.y = 1;
          this._blinkProgress = 0;
          this._blinkTimer = 2.4 + Math.random() * 2.6;
        }
      }
    }

    // Smooth camera lerp (Full Body <-> Face Close-up)
    const goalPos = this._zoomFace ? new THREE.Vector3(0, 1.56, 1.08) : new THREE.Vector3(0, 1.06, 3.0);
    const goalLook = this._zoomFace ? new THREE.Vector3(0, 1.54, 0) : new THREE.Vector3(0, 0.92, 0);
    const alpha = Math.min(1, dt * 6.5);
    this._camPos.lerp(goalPos, alpha);
    this._camLook.lerp(goalLook, alpha);
    this._camera.position.copy(this._camPos);
    this._camera.lookAt(this._camLook);

    // Subtle pedestal glow pulse
    if (this._pedestalRing?.material) {
      this._pedestalRing.material.emissiveIntensity = 1.25 + Math.sin(t * 2.4) * 0.3;
    }
  }

  _cleanup3D() {
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this._unbindDrag) {
      this._unbindDrag();
      this._unbindDrag = null;
    }
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    if (this._onWinResize) {
      window.removeEventListener('resize', this._onWinResize);
      this._onWinResize = null;
    }
    if (this._scene) {
      this._scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      this._scene = null;
    }
    this._textures.forEach((tex) => tex?.dispose());
    this._textures = [];
    if (this._renderer) {
      this._renderer.dispose();
      this._renderer.forceContextLoss();
      this._renderer = null;
    }
    this._charRoot = null;
  }

  destroy() {
    if (this._unsubLang) this._unsubLang();
    this._cleanup3D();
    document.getElementById('cc-pro-styles')?.remove();
    this.container.innerHTML = '';
    this._rootEl = null;
  }
}
