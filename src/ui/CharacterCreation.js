import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { i18n, getUiLang, tr } from '../systems/I18nSystem.js';
import { gameState } from '../core/GameState.js';
import { saveSystem } from '../systems/SaveSystem.js';
import { eventBus } from '../core/EventBus.js';
import { getRendererThermalConfig } from '../systems/SmartThermalOptimizer.js';

const SKIN_TONES = ['#f5d0b5', '#e5b899', '#d9a78b', '#b87d56', '#8d5524', '#5c3818'];
const HAIR_COLORS = ['#18181b', '#3f2a1d', '#78350f', '#ca8a04', '#991b1b', '#cbd5e1'];
const SHIRT_COLORS = ['#111827', '#1e3a5f', '#14532d', '#7f1d1d', '#4c1d95', '#f1f5f9'];
const PANTS_COLORS = ['#111827', '#1f2937', '#1e3a8a', '#3f3f46', '#78350f'];

const OUTFIT_PRESETS = [
  { id: 'allblack', ar: 'أسود كامل', de: 'All-Black', en: 'All-Black', shirt: '#111827', pants: '#111827' },
  { id: 'campus', ar: 'كحلي كاجوال', de: 'Campus', en: 'Campus', shirt: '#1e3a5f', pants: '#1f2937' },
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
    this._targetRotY = 0.22;
    this._currentRotY = 0.22;
    this._rotVelocity = 0;
    this._isDragging = false;
    this._lastDragX = 0;
    this._camPos = new THREE.Vector3(0, 1.02, 3.15);
    this._camLook = new THREE.Vector3(0, 0.86, 0);
    this._clock = new THREE.Clock();
    this._blinkTimer = 2.4;
    this._blinkProgress = 0;

    this._unsubLang = eventBus.on('i18n:changed', () => {
      if (this._rootEl) this._updateStaticTexts();
    });
  }

  getAppearance() {
    return { ...this.draft.appearance };
  }

  _lang() {
    return getUiLang();
  }

  _tr(ar, de, en) {
    return tr(ar, de, en);
  }

  _injectStyles() {
    document.getElementById('cc-pro-styles')?.remove();
    const style = document.createElement('style');
    style.id = 'cc-pro-styles';
    style.textContent = `
      .cc-studio-root {
        position: fixed;
        inset: 0;
        z-index: 9999;
        pointer-events: auto !important;
        display: flex;
        flex-direction: row;
        background: radial-gradient(circle at 72% 45%, #1e293b 0%, #0d162a 55%, #050914 100%);
        color: #f8fafc;
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
        overflow: hidden;
        user-select: none;
        -webkit-user-select: none;
      }

      .cc-studio-root * {
        box-sizing: border-box;
      }

      /* 3D Stage */
      .cc-stage {
        position: relative;
        flex: 0 0 46%;
        height: 100%;
        overflow: hidden;
        touch-action: none;
        cursor: grab;
        pointer-events: auto !important;
      }
      .cc-stage:active { cursor: grabbing; }
      .cc-stage canvas {
        width: 100% !important;
        height: 100% !important;
        display: block;
        pointer-events: none;
      }

      .cc-stage-badge {
        position: absolute;
        top: calc(12px + env(safe-area-inset-top, 0px));
        left: calc(12px + env(safe-area-inset-left, 0px));
        max-width: calc(52% - 14px);
        background: rgba(15, 23, 42, 0.78);
        border: 1px solid rgba(56, 189, 248, 0.35);
        backdrop-filter: blur(10px);
        padding: 5px 10px;
        border-radius: 999px;
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 0.74rem;
        pointer-events: none;
        z-index: 4;
      }
      .cc-stage-dot {
        flex: 0 0 auto;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #38bdf8;
        box-shadow: 0 0 10px #38bdf8;
      }
      .cc-stage-name {
        font-weight: 700;
        color: #f8fafc;
        max-width: 110px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .cc-stage-sub {
        color: #94a3b8;
        font-size: 0.68rem;
        white-space: nowrap;
      }

      .cc-stage-controls {
        position: absolute;
        top: calc(12px + env(safe-area-inset-top, 0px));
        right: calc(10px + env(safe-area-inset-right, 0px));
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        justify-content: flex-end;
        max-width: calc(48% - 10px);
        gap: 5px;
        z-index: 5;
        pointer-events: auto !important;
      }
      .cc-pill-btn {
        background: rgba(15, 23, 42, 0.84);
        border: 1px solid rgba(148, 163, 184, 0.34);
        color: #e2e8f0;
        backdrop-filter: blur(10px);
        padding: 5px 9px;
        border-radius: 999px;
        font-size: 0.7rem;
        font-weight: 700;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        transition: all 0.16s ease;
        white-space: nowrap;
        pointer-events: auto !important;
      }
      .cc-pill-btn:active { transform: scale(0.95); }
      .cc-pill-btn.active {
        border-color: #38bdf8;
        background: rgba(14, 165, 233, 0.28);
        color: #fff;
      }

      .cc-drag-hint {
        position: absolute;
        bottom: calc(10px + env(safe-area-inset-bottom, 0px));
        left: 50%;
        transform: translateX(-50%);
        font-size: 0.7rem;
        color: rgba(203, 213, 225, 0.85);
        background: rgba(2, 6, 23, 0.58);
        border: 1px solid rgba(148, 163, 184, 0.2);
        padding: 3px 11px;
        border-radius: 999px;
        pointer-events: none;
        transition: opacity 0.4s ease;
        white-space: nowrap;
      }

      /* Panel */
      .cc-panel {
        flex: 1;
        height: 100%;
        display: flex;
        flex-direction: column;
        background: linear-gradient(160deg, rgba(15, 23, 42, 0.92), rgba(8, 13, 26, 0.97));
        border-inline-start: 1px solid rgba(148, 163, 184, 0.18);
        backdrop-filter: blur(18px);
        padding: calc(12px + env(safe-area-inset-top, 0px)) calc(14px + env(safe-area-inset-right, 0px)) calc(12px + env(safe-area-inset-bottom, 0px)) calc(14px + env(safe-area-inset-left, 0px));
        min-width: 0;
        pointer-events: auto !important;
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
        font-size: 1.05rem;
        font-weight: 800;
        background: linear-gradient(90deg, #f8fafc, #7dd3fc);
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
      }
      .cc-step-tag {
        font-size: 0.68rem;
        font-weight: 700;
        color: #38bdf8;
        background: rgba(56, 189, 248, 0.12);
        border: 1px solid rgba(56, 189, 248, 0.3);
        padding: 3px 9px;
        border-radius: 999px;
      }

      /* Tabs */
      .cc-tabs {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 6px;
        background: rgba(2, 6, 23, 0.6);
        padding: 4px;
        border-radius: 12px;
        border: 1px solid rgba(148, 163, 184, 0.16);
        margin-bottom: 11px;
        flex-shrink: 0;
      }
      .cc-tab {
        border: none;
        background: transparent;
        color: #94a3b8;
        font-size: 0.8rem;
        font-weight: 700;
        padding: 8px 6px;
        border-radius: 9px;
        cursor: pointer;
        transition: all 0.18s ease;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        pointer-events: auto !important;
      }
      .cc-tab.active {
        background: linear-gradient(135deg, #0284c7, #2563eb);
        color: #ffffff;
        box-shadow: 0 4px 14px rgba(2, 132, 199, 0.38);
      }

      /* Body */
      .cc-tab-body {
        flex: 1;
        overflow-y: auto;
        padding-inline-end: 2px;
        display: flex;
        flex-direction: column;
        gap: 11px;
        -webkit-overflow-scrolling: touch;
      }
      .cc-field {
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      .cc-label {
        font-size: 0.75rem;
        font-weight: 600;
        color: #94a3b8;
      }
      .cc-row {
        display: flex;
        gap: 10px;
      }
      .cc-input {
        width: 100%;
        background: rgba(15, 23, 42, 0.94);
        border: 1px solid rgba(148, 163, 184, 0.28);
        border-radius: 10px;
        padding: 9px 12px;
        color: #f8fafc;
        font-size: 0.88rem;
        font-weight: 600;
        outline: none;
        user-select: text !important;
        -webkit-user-select: text !important;
        pointer-events: auto !important;
      }
      .cc-input:focus {
        border-color: #38bdf8;
        box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.2);
      }
      .cc-input.error {
        border-color: #ef4444;
        box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.22);
      }
      .cc-err-msg {
        color: #f87171;
        font-size: 0.72rem;
        font-weight: 600;
        display: none;
      }

      .cc-chip-grid {
        display: grid;
        gap: 7px;
      }
      .cc-chip-grid.cols-3 { grid-template-columns: repeat(3, 1fr); }
      .cc-chip-grid.cols-4 { grid-template-columns: repeat(4, 1fr); }

      .cc-chip {
        background: rgba(30, 41, 59, 0.72);
        border: 1px solid rgba(148, 163, 184, 0.22);
        border-radius: 10px;
        padding: 8px 6px;
        color: #cbd5e1;
        font-size: 0.77rem;
        font-weight: 700;
        cursor: pointer;
        text-align: center;
        transition: all 0.16s ease;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        pointer-events: auto !important;
      }
      .cc-chip.active {
        background: rgba(14, 165, 233, 0.22);
        border-color: #38bdf8;
        color: #ffffff;
        box-shadow: 0 0 14px rgba(56, 189, 248, 0.22);
      }
      .cc-chip-sub {
        font-size: 0.65rem;
        font-weight: 500;
        color: #94a3b8;
      }
      .cc-chip.active .cc-chip-sub { color: #bae6fd; }

      .cc-swatches {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
        align-items: center;
      }
      .cc-swatch {
        width: 31px;
        height: 31px;
        border-radius: 50%;
        border: 2px solid rgba(255, 255, 255, 0.22);
        cursor: pointer;
        transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease;
        padding: 0;
        pointer-events: auto !important;
      }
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
        border-top: 1px solid rgba(148, 163, 184, 0.16);
        flex-shrink: 0;
      }
      .cc-btn {
        border: none;
        border-radius: 11px;
        padding: 10px 14px;
        font-size: 0.86rem;
        font-weight: 800;
        cursor: pointer;
        transition: transform 0.14s ease, filter 0.14s ease;
        pointer-events: auto !important;
      }
      .cc-btn:active { transform: scale(0.97); }
      .cc-btn-back {
        flex: 1;
        background: rgba(30, 41, 59, 0.9);
        border: 1px solid rgba(148, 163, 184, 0.28);
        color: #e2e8f0;
      }
      .cc-btn-start {
        flex: 2.2;
        background: linear-gradient(135deg, #38bdf8 0%, #0284c7 60%, #2563eb 100%);
        color: #020617;
        box-shadow: 0 6px 20px rgba(56, 189, 248, 0.35);
      }

      @media (orientation: portrait) and (max-width: 720px) {
        .cc-studio-root { flex-direction: column; }
        .cc-stage { flex: 0 0 44%; width: 100%; }
        .cc-panel {
          border-inline-start: none;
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
      <div class="cc-studio-root" id="cc-studio-root" dir="${isRtl ? 'rtl' : 'ltr'}">
        <div class="cc-stage" id="cc-stage">
          <div class="cc-stage-badge">
            <span class="cc-stage-dot"></span>
            <span class="cc-stage-name" id="cc-badge-name">${this._escape(this.draft.name) || 'Azubi'}</span>
            <span class="cc-stage-sub" id="cc-badge-sub">${this.draft.age} · ${this.draft.living.toUpperCase()}</span>
          </div>
          <div class="cc-stage-controls">
            <button type="button" class="cc-pill-btn" id="cc-zoom-btn">
              🔍 <span id="cc-zoom-lbl">${this._tr('الوجه', 'Gesicht', 'Face')}</span>
            </button>
            <button type="button" class="cc-pill-btn" id="cc-rand-btn">
              🎲 <span id="cc-rand-lbl">${this._tr('عشوائي', 'Zufällig', 'Random')}</span>
            </button>
          </div>
          <div class="cc-drag-hint" id="cc-drag-hint">↔ ${this._tr('اسحب لتدوير الشخصية', 'Ziehen zum Drehen', 'Drag to rotate')}</div>
        </div>

        <div class="cc-panel" dir="${isRtl ? 'rtl' : 'ltr'}">
          <div class="cc-panel-header">
            <h2 class="cc-panel-title" id="cc-title">${i18n.t('creation.title')}</h2>
            <span class="cc-step-tag">AZUBI IT</span>
          </div>

          <div class="cc-tabs" id="cc-tabs">
            <button type="button" class="cc-tab active" data-tab="identity">🪪 <span id="cc-tab-id">${this._tr('الهوية', 'Profil', 'Identity')}</span></button>
            <button type="button" class="cc-tab" data-tab="look">✂️ <span id="cc-tab-look">${this._tr('المظهر', 'Aussehen', 'Look')}</span></button>
            <button type="button" class="cc-tab" data-tab="outfit">👕 <span id="cc-tab-out">${this._tr('الملابس', 'Outfit', 'Outfit')}</span></button>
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
    const isRtl = this._lang() === 'ar';
    this._rootEl.dir = isRtl ? 'rtl' : 'ltr';
    const panel = this._rootEl.querySelector('.cc-panel');
    if (panel) panel.dir = isRtl ? 'rtl' : 'ltr';
    const set = (sel, txt) => {
      const el = this._rootEl.querySelector(sel);
      if (el) el.textContent = txt;
    };
    set('#cc-title', i18n.t('creation.title'));
    set('#cc-back', i18n.t('menu.back'));
    set('#cc-start', `${i18n.t('creation.start')} 🚀`);
    set('#cc-tab-id', this._tr('الهوية', 'Profil', 'Identity'));
    set('#cc-tab-look', this._tr('المظهر', 'Aussehen', 'Look'));
    set('#cc-tab-out', this._tr('الملابس', 'Outfit', 'Outfit'));
    set('#cc-rand-lbl', this._tr('عشوائي', 'Zufällig', 'Random'));
    set('#cc-drag-hint', `↔ ${this._tr('اسحب لتدوير الشخصية', 'Ziehen zum Drehen', 'Drag to rotate')}`);
    this._setZoom(this._zoomFace);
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
                <span class="cc-chip-sub" dir="ltr" style="unicode-bidi:isolate;">${sub}</span>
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
    this.container.querySelectorAll('.cc-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._activeTab = btn.dataset.tab;
        this._setZoom(this._activeTab === 'look');
        this._renderTabBody();
      });
    });

    this.container.querySelector('#cc-zoom-btn').addEventListener('click', () => {
      this._setZoom(!this._zoomFace);
    });

    this.container.querySelector('#cc-rand-btn').addEventListener('click', () => {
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

    this.container.querySelector('#cc-back').addEventListener('click', () => {
      eventBus.emit('ui:navigate', { screen: 'menu' });
    });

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

    // 360° Drag rotation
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
  /*  3D Studio & Clean Stylized Character                               */
  /* ------------------------------------------------------------------ */

  _makeFabricBumpTex() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#808080';
    g.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 2) {
      for (let x = 0; x < 64; x += 2) {
        const v = (x + y) % 4 === 0 ? 142 : 114;
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(x, y, 2, 2);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 6);
    this._textures.push(tex);
    return tex;
  }

  _init3DStudio() {
    const stage = this._stageEl;
    if (!stage) return;

    const w = Math.max(stage.clientWidth, 240);
    const h = Math.max(stage.clientHeight, 240);

    this._scene = new THREE.Scene();

    this._camera = new THREE.PerspectiveCamera(35, w / h, 0.1, 30);
    this._camera.position.copy(this._camPos);
    this._camera.lookAt(this._camLook);

    const thermalCfg = getRendererThermalConfig();
    this._renderer = new THREE.WebGLRenderer({
      antialias: thermalCfg.antialias,
      alpha: true,
      powerPreference: thermalCfg.powerPreference
    });
    this._renderer.setPixelRatio(thermalCfg.pixelRatio);
    this._renderer.setSize(w, h);
    this._renderer.outputColorSpace = THREE.SRGBColorSpace;
    this._renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this._renderer.toneMappingExposure = 1.2;
    stage.insertBefore(this._renderer.domElement, stage.firstChild);

    // Studio Lighting (bright & clean so dark outfits show crisp folds & edges)
    const hemi = new THREE.HemisphereLight('#f0f9ff', '#1e293b', 1.05);
    this._scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fffaf0', 1.75);
    keyLight.position.set(2.2, 3.4, 3.5);
    this._scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#cbd5e1', 0.95);
    fillLight.position.set(-2.8, 1.9, 2.4);
    this._scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#38bdf8', 1.85);
    rimLight.position.set(-1.5, 2.6, -2.8);
    this._scene.add(rimLight);

    const warmRim = new THREE.DirectionalLight('#e2e8f0', 0.95);
    warmRim.position.set(2.0, 2.0, -2.5);
    this._scene.add(warmRim);

    this._buildPedestal();
    this._buildMaterials();
    this._rebuildCharacter();

    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => this._onResize());
      this._resizeObserver.observe(stage);
    }
    this._onWinResize = () => this._onResize();
    window.addEventListener('resize', this._onWinResize);

    this._clock.start();
    const tick = () => {
      this._rafId = requestAnimationFrame(tick);
      if (document.hidden) {
        this._clock.getDelta();
        return;
      }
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
    ped.position.y = -0.05;

    const baseMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.35, metalness: 0.72 });
    const topMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.42, metalness: 0.45 });
    const ringMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0ea5e9',
      emissiveIntensity: 1.5,
      roughness: 0.2
    });

    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.07, 44), baseMat);
    lower.position.y = -0.02;
    ped.add(lower);

    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.59, 0.045, 44), topMat);
    plate.position.y = 0.03;
    ped.add(plate);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.575, 0.011, 10, 48), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.052;
    this._pedestalRing = ring;
    ped.add(ring);

    // Soft contact shadow
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    g.addColorStop(0, 'rgba(2, 6, 23, 0.65)');
    g.addColorStop(0.55, 'rgba(2, 6, 23, 0.24)');
    g.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const shadowTex = new THREE.CanvasTexture(c);
    this._textures.push(shadowTex);
    const shadowDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(0.88, 0.88),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.054;
    ped.add(shadowDisc);

    // Subtle studio halo behind character so dark clothes pop
    const bc = document.createElement('canvas');
    bc.width = 256;
    bc.height = 256;
    const bg = bc.getContext('2d');
    const rg = bg.createRadialGradient(128, 128, 10, 128, 128, 122);
    rg.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
    rg.addColorStop(0.5, 'rgba(30, 58, 138, 0.12)');
    rg.addColorStop(1, 'rgba(15, 23, 42, 0)');
    bg.fillStyle = rg;
    bg.fillRect(0, 0, 256, 256);
    const haloTex = new THREE.CanvasTexture(bc);
    this._textures.push(haloTex);
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 2.8),
      new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false })
    );
    halo.position.set(0, 1.05, -1.1);
    this._scene.add(halo);

    this._scene.add(ped);
  }

  _buildMaterials() {
    const a = this.draft.appearance;
    const fabricBump = this._makeFabricBumpTex();
    this._mats = {
      skin: new THREE.MeshStandardMaterial({ color: a.skinTone, roughness: 0.56, metalness: 0.02 }),
      skinShade: new THREE.MeshStandardMaterial({ color: a.skinTone, roughness: 0.65 }),
      lip: new THREE.MeshStandardMaterial({ color: '#b07264', roughness: 0.6 }),
      hair: new THREE.MeshStandardMaterial({ color: a.hairColor, roughness: 0.62, metalness: 0.08 }),
      shirt: new THREE.MeshStandardMaterial({
        color: a.shirtColor,
        roughness: 0.78,
        metalness: 0.06,
        bumpMap: fabricBump,
        bumpScale: 0.004
      }),
      shirtRib: new THREE.MeshStandardMaterial({ color: a.shirtColor, roughness: 0.85, metalness: 0.05 }),
      innerTee: new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.82 }),
      pants: new THREE.MeshStandardMaterial({
        color: a.pantsColor,
        roughness: 0.8,
        metalness: 0.05,
        bumpMap: fabricBump,
        bumpScale: 0.005
      }),
      sole: new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 }),
      shoeUpper: new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.08 }),
      shoeAccent: new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.4 }),
      eyeWhite: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.12 }),
      eyeIris: new THREE.MeshStandardMaterial({ color: '#3b2416', roughness: 0.18 }),
      eyePupil: new THREE.MeshStandardMaterial({ color: '#09090b', roughness: 0.08 }),
      lash: new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.6 })
    };
    this._syncAccentShades();
  }

  _syncAccentShades() {
    if (!this._mats.shirtRib || !this._mats.lip) return;
    // Slight contrast on ribbed cuffs/hood so even black hoodie has visible depth
    const shirtCol = new THREE.Color(this.draft.appearance.shirtColor);
    const hsl = {};
    shirtCol.getHSL(hsl);
    const ribL = hsl.l < 0.16 ? hsl.l + 0.065 : Math.max(0.05, hsl.l * 0.82);
    this._mats.shirtRib.color.setHSL(hsl.h, hsl.s, ribL);

    const skinCol = new THREE.Color(this.draft.appearance.skinTone);
    const shsl = {};
    skinCol.getHSL(shsl);
    this._mats.skinShade.color.setHSL(shsl.h, Math.min(1, shsl.s * 1.05), Math.max(0.16, shsl.l * 0.88));
    this._mats.lip.color.setHSL(shsl.h, Math.min(1, shsl.s * 1.15), Math.max(0.18, shsl.l * 0.72));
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
    const shoulderHalf = isFemale ? 0.165 : 0.195;

    this._charRoot = new THREE.Group();
    this._scene.add(this._charRoot);

    /* ---- 1. Sneakers (sleek low-top streetwear sneakers) ---- */
    [-0.105, 0.105].forEach((x) => {
      const side = x < 0 ? -1 : 1;
      const shoe = new THREE.Group();
      shoe.position.set(x, 0, 0);
      shoe.rotation.y = side * -0.1; // natural slight outward stance

      const sole = new THREE.Mesh(new RoundedBoxGeometry(0.108, 0.032, 0.235, 3, 0.012), M.sole);
      sole.position.set(0, 0.016, 0.032);
      const upper = new THREE.Mesh(new RoundedBoxGeometry(0.096, 0.062, 0.185, 4, 0.025), M.shoeUpper);
      upper.position.set(0, 0.056, 0.012);
      const toeBox = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 10), M.sole);
      toeBox.scale.set(0.95, 0.62, 1.35);
      toeBox.position.set(0, 0.042, 0.092);
      const tongue = new THREE.Mesh(new RoundedBoxGeometry(0.058, 0.055, 0.022, 2, 0.008), M.shoeAccent);
      tongue.position.set(0, 0.088, 0.042);
      tongue.rotation.x = -0.35;
      const stripe = new THREE.Mesh(new RoundedBoxGeometry(0.102, 0.016, 0.09, 2, 0.005), M.sole);
      stripe.position.set(0, 0.052, 0.015);
      stripe.rotation.x = -0.15;

      shoe.add(sole, upper, toeBox, tongue, stripe);
      this._charRoot.add(shoe);
    });

    /* ---- 2. Relaxed / Baggy Straight Trousers ---- */
    [-0.105, 0.105].forEach((x) => {
      const side = x < 0 ? -1 : 1;
      const legGroup = new THREE.Group();
      legGroup.position.set(x, 0, 0);
      legGroup.rotation.z = side * 0.018;

      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.078, 0.42, 18), M.pants);
      thigh.position.set(0, 0.62, 0);
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.072, 0.36, 18), M.pants);
      shin.position.set(0, 0.25, 0.005);
      const ankle = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.044, 0.08, 14), M.sole);
      ankle.position.set(0, 0.085, 0); // white socks peeking subtly
      legGroup.add(thigh, shin, ankle);
      this._charRoot.add(legGroup);
    });

    const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.14, 10, 18), M.pants);
    pelvis.rotation.z = Math.PI / 2;
    pelvis.scale.set(1.0, 1.0, 0.92);
    pelvis.position.set(0, 0.815, 0);
    this._charRoot.add(pelvis);

    /* ---- 3. Upper Body (Sculpted Layered Hoodie + White Inner Tee) ---- */
    this._upperBody = new THREE.Group();
    this._upperBody.position.set(0, 0.86, 0);
    this._charRoot.add(this._upperBody);

    // Crisp white tee peeking at bottom hem (breaks up all-black cleanly)
    const teeHem = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.175, 0.045, 22), M.innerTee);
    teeHem.scale.set(isFemale ? 0.92 : 1.04, 1, 0.66);
    teeHem.position.set(0, 0.005, 0);
    this._upperBody.add(teeHem);

    // Sculpted athletic/casual torso using LatheGeometry
    const torsoPts = [
      new THREE.Vector2(0.0, 0.02),
      new THREE.Vector2(0.168, 0.02),
      new THREE.Vector2(0.176, 0.07),
      new THREE.Vector2(isFemale ? 0.155 : 0.172, 0.20),
      new THREE.Vector2(isFemale ? 0.178 : 0.198, 0.38),
      new THREE.Vector2(isFemale ? 0.165 : 0.185, 0.45),
      new THREE.Vector2(0.085, 0.49),
      new THREE.Vector2(0.0, 0.49)
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoPts, 28);
    const torso = new THREE.Mesh(torsoGeo, M.shirt);
    torso.scale.set(1.04, 1.0, 0.64);
    this._upperBody.add(torso);

    // Ribbed bottom band
    const ribBand = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.171, 0.042, 24), M.shirtRib);
    ribBand.scale.set(1.04, 1.0, 0.65);
    ribBand.position.set(0, 0.04, 0);
    this._upperBody.add(ribBand);

    // Subtle folded collar & relaxed hood resting on shoulders
    const whiteNeck = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.015, 10, 22), M.innerTee);
    whiteNeck.rotation.x = Math.PI / 2 + 0.18;
    whiteNeck.position.set(0, 0.478, 0.005);

    const hoodCollar = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.032, 12, 24), M.shirtRib);
    hoodCollar.rotation.x = Math.PI / 2 + 0.24;
    hoodCollar.position.set(0, 0.465, -0.012);

    const hoodBack = new THREE.Mesh(new THREE.SphereGeometry(0.115, 18, 14), M.shirtRib);
    hoodBack.scale.set(1.15, 0.62, 0.72);
    hoodBack.position.set(0, 0.43, -0.10);
    this._upperBody.add(whiteNeck, hoodCollar, hoodBack);

    /* ---- 4. Organic Relaxed Arms (CapsuleGeometry + Natural Elbow Bend) ---- */
    const buildArm = (side) => {
      const shoulderPivot = new THREE.Group();
      shoulderPivot.position.set(side * shoulderHalf, 0.425, 0);
      shoulderPivot.rotation.z = side * 0.13;
      shoulderPivot.rotation.x = 0.04;

      const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.066, 16, 14), M.shirt);
      const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.16, 8, 16), M.shirt);
      upperArm.position.set(0, -0.11, 0);

      // Forearm bends slightly inward & forward for natural human posture
      const elbow = new THREE.Group();
      elbow.position.set(0, -0.22, 0);
      elbow.rotation.x = -0.16;
      elbow.rotation.z = -side * 0.06;

      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.049, 0.15, 8, 16), M.shirt);
      forearm.position.set(0, -0.095, 0);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.039, 0.036, 16), M.shirtRib);
      cuff.position.set(0, -0.195, 0);

      const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.031, 0.04, 8, 12), M.skin);
      palm.scale.set(0.85, 1.0, 1.1);
      palm.position.set(0, -0.242, 0.008);

      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.022, 6, 8), M.skin);
      thumb.position.set(-side * 0.022, -0.23, 0.026);
      thumb.rotation.set(0.4, 0, side * 0.35);

      elbow.add(forearm, cuff, palm, thumb);
      shoulderPivot.add(shoulderCap, upperArm, elbow);
      return shoulderPivot;
    };

    this._leftArm = buildArm(-1);
    this._rightArm = buildArm(1);
    this._upperBody.add(this._leftArm, this._rightArm);

    /* ---- 5. Sculpted Head & Friendly Clean Face ---- */
    this._headGroup = new THREE.Group();
    this._headGroup.position.set(0, 0.495, 0);
    this._upperBody.add(this._headGroup);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.115, 18), M.skin);
    neck.position.set(0, 0.045, 0);
    this._headGroup.add(neck);

    // Sculpted head with tapered chin/jaw (center at y = 0.21)
    const headCenter = new THREE.Group();
    headCenter.position.set(0, 0.21, 0.005);
    this._headGroup.add(headCenter);

    const headPts = [
      new THREE.Vector2(0.0, -0.132),
      new THREE.Vector2(0.045, -0.125),
      new THREE.Vector2(0.088, -0.095),
      new THREE.Vector2(0.118, -0.045),
      new THREE.Vector2(0.129, 0.015),
      new THREE.Vector2(0.131, 0.068),
      new THREE.Vector2(0.114, 0.116),
      new THREE.Vector2(0.072, 0.144),
      new THREE.Vector2(0.0, 0.152)
    ];
    const headMesh = new THREE.Mesh(new THREE.LatheGeometry(headPts, 28), M.skin);
    headMesh.scale.set(0.96, 1.0, 1.02);
    headCenter.add(headMesh);

    // Ears
    [-0.122, 0.122].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 10), M.skin);
      ear.scale.set(0.48, 1.08, 0.78);
      ear.position.set(ex, -0.006, -0.006);
      headCenter.add(ear);
    });

    // Nose (subtle sculpted bridge)
    const nose = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.018, 6, 10), M.skinShade);
    nose.position.set(0, -0.022, 0.128);
    nose.rotation.x = -0.22;
    headCenter.add(nose);

    // Subtle warm smile arc
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0045, 8, 16, Math.PI * 0.62), M.lip);
    mouth.position.set(0, -0.044, 0.116);
    mouth.rotation.z = Math.PI + Math.PI * 0.19;
    headCenter.add(mouth);

    // Eyes (bright, expressive, cleanly positioned on the front surface)
    this._eyesGroup = new THREE.Group();
    this._eyesGroup.position.set(0, 0.006, 0);
    headCenter.add(this._eyesGroup);

    [-0.044, 0.044].forEach((ex) => {
      const eye = new THREE.Group();
      eye.position.set(ex, 0, 0.116);
      eye.rotation.y = ex < 0 ? -0.18 : 0.18;

      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.019, 14, 12), M.eyeWhite);
      sclera.scale.set(1.12, 0.92, 0.45);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 14, 12), M.eyeIris);
      iris.scale.set(1.0, 1.0, 0.48);
      iris.position.set(0, 0, 0.006);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0072, 12, 10), M.eyePupil);
      pupil.scale.set(1.0, 1.0, 0.48);
      pupil.position.set(0, 0, 0.0095);
      const gleam = new THREE.Mesh(new THREE.SphereGeometry(0.0036, 8, 8), M.eyeWhite);
      gleam.position.set(0.0045, 0.0045, 0.0125);

      // Crisp upper eyelid arc
      const lid = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0028, 6, 14, Math.PI * 0.78), M.lash);
      lid.position.set(0, 0.003, 0.005);
      lid.rotation.z = Math.PI * 0.11;

      eye.add(sclera, iris, pupil, gleam, lid);
      this._eyesGroup.add(eye);

      // Eyebrow cleanly above the eye
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.0052, 0.032, 6, 10), M.hair);
      brow.rotation.z = Math.PI / 2 + (ex < 0 ? 0.08 : -0.08);
      brow.position.set(ex, 0.038, 0.12);
      headCenter.add(brow);
    });

    // Hair anchor (never overlaps face!)
    this._hairGroup = new THREE.Group();
    headCenter.add(this._hairGroup);
    this._buildHair(this.draft.appearance.hairStyle);
  }

  _buildHair(style) {
    if (!this._hairGroup) return;
    while (this._hairGroup.children.length) {
      const child = this._hairGroup.children.pop();
      if (child.geometry) child.geometry.dispose();
    }

    const mat = this._mats.hair;

    // Back-tilted crown dome: sits strictly ABOVE forehead hairline (y >= 0.072 in front)
    // and hugs the back of the head cleanly down to the nape
    const addCrown = (radius = 0.136, tilt = -0.44, y = 0.012, z = -0.012) => {
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.54),
        mat
      );
      cap.scale.set(0.98, 1.08, 1.04);
      cap.position.set(0, y, z);
      cap.rotation.x = tilt;
      this._hairGroup.add(cap);
    };

    // Clean back nape & sideburns (stays behind ears)
    const addNapeAndSides = (thick = 1.0) => {
      const back = new THREE.Mesh(new THREE.SphereGeometry(0.112 * thick, 18, 14), mat);
      back.scale.set(1.06, 0.92, 0.7);
      back.position.set(0, -0.005, -0.068);
      this._hairGroup.add(back);

      [-0.114, 0.114].forEach((sx) => {
        const temple = new THREE.Mesh(new THREE.CapsuleGeometry(0.022 * thick, 0.068, 6, 10), mat);
        temple.position.set(sx, 0.045, -0.015);
        temple.rotation.x = -0.25;
        this._hairGroup.add(temple);
      });
    };

    if (style === 'buzz') {
      addCrown(0.135, -0.46, 0.012, -0.01);
      addNapeAndSides(0.95);
    } else if (style === 'short') {
      // Modern clean fade + swept textured top
      addCrown(0.138, -0.45, 0.015, -0.012);
      addNapeAndSides(0.98);

      const strands = [
        [0.0, 0.148, 0.022, 0.048, 0.11, -0.18, 0.0, 1.45],
        [-0.05, 0.138, 0.032, 0.038, 0.095, -0.1, 0.18, 1.38],
        [0.055, 0.138, 0.026, 0.04, 0.095, -0.15, -0.15, 1.4],
        [0.015, 0.125, 0.088, 0.032, 0.085, 0.25, -0.22, 1.55],
        [-0.042, 0.116, 0.085, 0.028, 0.07, 0.22, 0.2, 1.42]
      ];
      strands.forEach(([x, y, z, r, len, rx, ry, rz]) => {
        const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 8, 12), mat);
        m.position.set(x, y, z);
        m.rotation.set(rx, ry, rz);
        this._hairGroup.add(m);
      });
    } else if (style === 'medium') {
      // Flowing medium style with side locks & parted curtain fringe (above eyes!)
      addCrown(0.144, -0.42, 0.018, -0.014);
      addNapeAndSides(1.12);

      // Longer back flow
      const backFlow = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.11, 10, 16), mat);
      backFlow.scale.set(1.25, 1.0, 0.72);
      backFlow.position.set(0, -0.035, -0.088);
      this._hairGroup.add(backFlow);

      // Curtain bangs parted gently above eyebrows
      [-1, 1].forEach((side) => {
        const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.088, 8, 12), mat);
        lock.position.set(side * 0.055, 0.105, 0.088);
        lock.rotation.set(0.32, side * 0.25, side * -0.95);
        this._hairGroup.add(lock);

        const sideLock = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.14, 8, 12), mat);
        sideLock.position.set(side * 0.12, -0.015, -0.025);
        sideLock.rotation.z = side * 0.1;
        this._hairGroup.add(sideLock);
      });
    } else if (style === 'curly') {
      // Volumetric modern curly top + clean tapered sides
      addCrown(0.138, -0.46, 0.014, -0.012);
      addNapeAndSides(1.0);

      const curls = [
        [0.0, 0.165, 0.025, 0.044], [-0.062, 0.156, 0.035, 0.04], [0.062, 0.156, 0.035, 0.04],
        [-0.035, 0.132, 0.095, 0.035], [0.035, 0.132, 0.095, 0.035], [0.0, 0.118, 0.112, 0.032],
        [-0.095, 0.12, 0.055, 0.035], [0.095, 0.12, 0.055, 0.035],
        [-0.108, 0.095, -0.01, 0.038], [0.108, 0.095, -0.01, 0.038],
        [-0.055, 0.158, -0.05, 0.042], [0.055, 0.158, -0.05, 0.042],
        [0.0, 0.132, -0.102, 0.042], [-0.082, 0.095, -0.095, 0.038], [0.082, 0.095, -0.095, 0.038],
        [-0.042, 0.042, -0.122, 0.036], [0.042, 0.042, -0.122, 0.036]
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

    if (!this._isDragging) {
      this._targetRotY += this._rotVelocity;
      this._rotVelocity *= Math.pow(0.08, dt);
    }
    this._currentRotY += (this._targetRotY - this._currentRotY) * Math.min(1, dt * 10);
    if (this._charRoot) {
      this._charRoot.rotation.y = this._currentRotY;
    }

    // Subtle breathing & natural idle pose
    if (this._upperBody) {
      this._upperBody.position.y = 0.86 + Math.sin(t * 2.0) * 0.006;
    }
    if (this._headGroup) {
      this._headGroup.rotation.y = Math.sin(t * 0.75) * 0.045;
      this._headGroup.rotation.x = Math.sin(t * 1.1) * 0.018;
    }
    if (this._leftArm && this._rightArm) {
      const sway = Math.sin(t * 2.0) * 0.014;
      this._leftArm.rotation.z = -0.13 - sway;
      this._rightArm.rotation.z = 0.13 + sway;
    }

    // Natural blinking
    if (this._eyesGroup) {
      this._blinkTimer -= dt;
      if (this._blinkTimer <= 0) {
        this._blinkProgress += dt * 12;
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
    const goalPos = this._zoomFace ? new THREE.Vector3(0, 1.56, 1.02) : new THREE.Vector3(0, 1.02, 3.15);
    const goalLook = this._zoomFace ? new THREE.Vector3(0, 1.54, 0) : new THREE.Vector3(0, 0.86, 0);
    const alpha = Math.min(1, dt * 6.5);
    this._camPos.lerp(goalPos, alpha);
    this._camLook.lerp(goalLook, alpha);
    this._camera.position.copy(this._camPos);
    this._camera.lookAt(this._camLook);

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
      this._renderer.domElement?.remove?.();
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
