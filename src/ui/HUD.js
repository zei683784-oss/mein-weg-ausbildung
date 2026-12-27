import { i18n, getUiLang, tr } from '../systems/I18nSystem.js';
import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { saveSystem } from '../systems/SaveSystem.js';
import { eventBus } from '../core/EventBus.js';
import { openLaptopHubModal, closeLaptopHubModal } from '../systems/LaptopHubModule.js';
import { seasonAndCalendarSystem } from '../systems/SeasonAndCalendarSystem.js';
import { isFeatureEnabled } from '../core/FeatureFlags.js';
import { formatEuro, isFullscreenActive, toggleFullscreen } from './HudUtils.js';
import { isFullScreenUIOverlayOpen } from '../systems/SmartThermalOptimizer.js';

export const DAY1_HINT_STORAGE_KEY = 'mwa_day1_hint_dismissed_v1';

const DIR_ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];

function _computeBearingCue(px, pz, yaw, tx, tz) {
  const dx = tx - px;
  const dz = tz - pz;
  const dist = Math.max(0, Math.round(Math.hypot(dx, dz)));
  const sinY = Math.sin(yaw || 0);
  const cosY = Math.cos(yaw || 0);
  const fwdDot = dx * -sinY + dz * -cosY;
  const rightDot = dx * cosY + dz * -sinY;
  const angle = Math.atan2(rightDot, fwdDot); // 0 = ahead, +PI/2 = right
  const idx = ((Math.round((angle / (Math.PI * 2)) * 8) % 8) + 8) % 8;
  return { arrow: DIR_ARROWS[idx], dist };
}

function _getMoodMeta(val) {
  if (val >= 70) return { icon: '😊', color: '#34d399' };
  if (val >= 40) return { icon: '😐', color: '#fbbf24' };
  return { icon: '😟', color: '#f87171' };
}

function _isDay1HintDismissed() {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(DAY1_HINT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Shared pure objective resolver used by both HUD.js (apartment) and
 * GermanStreetScene.js (street #gs-top-stack). Zero allocations beyond return value.
 */
export function computeDailyObjectiveState({
  sceneType = 'apartment',
  day = 1,
  hour = 8,
  energy = 90,
  workedToday = false,
  isWeekend = false,
  mode = 'morning',
  lang = 'ar',
  playerPos = { x: 0, z: 1.15, yaw: 0 }
} = {}) {
  const tr = (ar, de, en) => (lang === 'de' ? de : lang === 'en' ? en : ar);
  const px = Number(playerPos?.x) || 0;
  const pz = Number(playerPos?.z) || 0;
  const yaw = Number(playerPos?.yaw) || 0;

  let tone = 'work';
  let text = '';
  let target = null;

  const shouldReturnHome = mode === 'return' || (workedToday && (hour >= 19.5 || energy < 30));

  if (sceneType === 'apartment') {
    if (shouldReturnHome || (workedToday && !isWeekend)) {
      tone = 'home';
      text = tr('🛏️ ارجع للسرير لإنهاء اليوم وملخص اليورو (€)', '🛏️ Schlaf dich aus für den Tagesbericht (€)', '🛏️ Rest in bed to end the day (€ summary)');
      target = { x: -1.85, z: -2.0 };
    } else if (isWeekend) {
      tone = 'optional';
      text = tr('🌿 اختياري: انزل للشارع لـ \u2066EDEKA\u2069 أو توصيل طلبات', '🌿 Optional: EDEKA oder Lieferung starten', '🌿 Optional: Grab supplies at EDEKA or run a delivery');
      target = { x: -0.1, z: 3.65 };
    } else {
      tone = 'work';
      text = tr('🚪 انطلق إلى مقر عمل \u2066Ausbildung\u2069 (\u2066TechNova IT\u2069 / المعهد)', '🚪 Geh zum Ausbildung-Arbeitsplatz', '🚪 Go to Ausbildung workplace');
      target = { x: -0.1, z: 3.65 };
    }
  } else {
    // GermanStreetScene coordinates
    if (shouldReturnHome) {
      tone = 'home';
      text = tr('🏠 ارجع إلى العمارة رقم 14 لإنهاء اليوم', '🏠 Zurück zu Haus Nr. 14 zum Tagesende', '🏠 Return to Building 14 to end the day');
      target = { x: -15.5, z: 5.4 };
    } else if (!workedToday && !isWeekend) {
      tone = 'work';
      text = px > 95
        ? tr('🏢 ادخل مبنى العمل / المعهد لإكمال مهامك', '🏢 Betritt den Ausbildungsbetrieb', '🏢 Enter your Ausbildung workplace')
        : tr('🚌 توجّه لموقف الباص 42 للذهاب إلى العمل', '🚌 Geh zu Bus 42 Richtung Arbeit', '🚌 Go to Bus 42 to reach your workplace');
      target = px > 95 ? { x: 152.0, z: 4.0 } : { x: 10.6, z: 0.62 };
    } else {
      tone = 'optional';
      text = tr('🛒 اختياري: تسلّم أغراض من \u2066EDEKA\u2069 أو ابدأ توصيل طلبات', '🛒 Optional: EDEKA oder Liefer-Schicht', '🛒 Optional: Grab supplies at EDEKA or run a delivery');
      target = { x: 10.8, z: -9.5 };
    }
  }

  const cue = target ? _computeBearingCue(px, pz, yaw, target.x, target.z) : { arrow: '•', dist: 0 };
  const showDay1Hint = Math.floor(Number(day) || 1) === 1 && !_isDay1HintDismissed();
  const hintText = showDay1Hint
    ? tr(
        'تلميح اليوم 1: القهوة اختيارية (\u200E+12%\u200E سرعة) — يمكنك الخروج فوراً!',
        'Tag-1-Tipp: Kaffee ist optional (+12% Tempo) — einfach loslegen!',
        'Day-1 tip: Coffee is optional (+12% speed) — head out anytime!'
      )
    : '';

  return { tone, text, arrow: cue.arrow, dist: cue.dist, showDay1Hint, hintText };
}

export class HUD {
  constructor(container) {
    this.container = container;
    this._toastTimer = null;
    this._keys = { w: false, a: false, s: false, d: false };
    this._joyActive = false;
    this._joyPointerId = null;
    this._currentTarget = null;
    this._lastPose = { x: 0, z: 1.15, yaw: -0.25 };

    this._unsubTime = eventBus.on('time:tick', () => this._updateClock());
    this._unsubLang = eventBus.on('i18n:changed', () => this.render());
    this._unsubInteract = eventBus.on('interaction:available', (target) => {
      this._updateInteractButton(target);
    });
    this._unsubToast = eventBus.on('ui:toast', (msg) => this._showToast(msg));
    this._unsubLaptopOpen = eventBus.on('laptop:open', () => {
      openLaptopHubModal({
        onClose: () => {
          eventBus.emit('laptop:close');
          eventBus.emit('hud:refresh');
        }
      });
    });
    this._unsubRefresh = eventBus.on('hud:refresh', () => this._updateHudInPlace());
    this._unsubPose = eventBus.on('hud:objectivePose', (pose) => {
      if (pose && pose.scene === 'apartment') {
        this._lastPose.x = pose.x;
        this._lastPose.z = pose.z;
        this._lastPose.yaw = pose.yaw;
        this._updateObjectiveBar();
      }
    });

    this._onKeyDown = (e) => this._handleKey(e, true);
    this._onKeyUp = (e) => this._handleKey(e, false);
    this._onBlur = () => {
      this._keys = { w: false, a: false, s: false, d: false };
      this._resetJoystick();
    };
    this._onFsChange = () => {
      const fsBtn = this.container.querySelector('#hud-fullscreen');
      if (fsBtn) fsBtn.classList.toggle('active', isFullscreenActive());
    };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('fullscreenchange', this._onFsChange);
    document.addEventListener('webkitfullscreenchange', this._onFsChange);
  }

  _escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  _resetJoystick() {
    if (!this._joyActive && this._joyPointerId === null) return;
    this._joyActive = false;
    this._joyPointerId = null;
    eventBus.emit('input:move', { x: 0, y: 0 });
  }

  _getObjState() {
    const p = gameState.state.player || {};
    const day = Math.max(1, Math.floor(Number(gameState.state.time?.day) || 1));
    const hour = timeSystem.getNormalizedDayTime() * 24;
    const workedToday = Number(gameState.state.meta?.workedDay) === day;
    const dow = timeSystem.getDayOfWeek?.(day);
    const isWeekend = dow === 0 || dow === 6;
    return computeDailyObjectiveState({
      sceneType: 'apartment',
      day,
      hour,
      energy: Number(p.needs?.energy ?? 90),
      workedToday,
      isWeekend,
      lang: getUiLang(),
      playerPos: this._lastPose
    });
  }

  _updateObjectiveBar() {
    const bar = this.container.querySelector('#hud-objective-bar');
    if (!bar) return;
    const st = this._getObjState();
    bar.className = `hud-obj-bar ${st.tone}`;
    bar.dir = getUiLang() === 'ar' ? 'rtl' : 'ltr';
    const txtEl = bar.querySelector('#hud-obj-text');
    const distEl = bar.querySelector('#hud-obj-dist');
    const hintEl = bar.querySelector('#hud-day1-hint');
    if (txtEl && txtEl.textContent !== st.text) txtEl.textContent = st.text;
    const cueStr = `${st.arrow} ${st.dist}m`;
    if (distEl && distEl.textContent !== cueStr) distEl.textContent = cueStr;
    if (hintEl) hintEl.style.display = st.showDay1Hint ? 'flex' : 'none';
  }

  render() {
    // Detaching #joy-base during innerHTML replacement would otherwise drop pointerup/cancel
    // and leave _joyActive stuck true, locking touch + WASD movement.
    this._resetJoystick();
    const p = gameState.state.player;
    const needs = p.needs || {
      hunger: 80,
      energy: 90,
      hygiene: 85,
      stress: 15,
      focus: 75,
      mood: 80
    };

    const uiLang = getUiLang();
    const isRtl = uiLang === 'ar';
    const textDir = isRtl ? 'rtl' : 'ltr';
    const EN_WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    const needKeys = ['hunger', 'energy', 'hygiene', 'stress', 'focus'];
    const moodVal = Math.max(0, Math.min(100, Math.round(needs.mood ?? 80)));
    const moodMeta = _getMoodMeta(moodVal);
    const moodLabel = tr('المزاج', 'Laune', 'Mood');
    const needsHtml = needKeys
      .map((k) => {
        const val = Math.max(0, Math.min(100, Math.round(needs[k] ?? 50)));
        return `
          <div class="need-item">
            <span dir="${textDir}" style="unicode-bidi: plaintext;">${String(i18n.t(`hud.${k}`))}</span>
            <div class="need-bar">
              <div class="need-fill" data-need="${k}" style="width: ${val}%;"></div>
            </div>
          </div>
        `;
      })
      .join('') + `
          <div class="need-item need-item-mood" title="${moodLabel}: ${moodVal}%" aria-label="${moodLabel}: ${moodVal}%">
            <span class="need-label-row" dir="${textDir}" style="unicode-bidi: plaintext;">
              <span data-mood-icon>${moodMeta.icon}</span>
              <span>${moodLabel}</span>
            </span>
            <div class="need-bar">
              <div class="need-fill" data-need="mood" style="width: ${moodVal}%; background: ${moodMeta.color};"></div>
            </div>
          </div>
        `;

    const playerName = this._escapeHtml(p.name || 'Azubi');
    const roomLabel = String(i18n.t('hud.locationBedroom'));
    const formattedDate = String(timeSystem.getFormattedDate());
    const formattedTime = String(timeSystem.getFormattedTime());
    const weekdayInfo = timeSystem.getWeekdayInfo();
    const weekdayLabel = uiLang === 'ar'
      ? weekdayInfo.nameAr
      : uiLang === 'en'
        ? (EN_WEEKDAYS_SHORT[weekdayInfo.index] || weekdayInfo.nameDeShort)
        : weekdayInfo.nameDeShort;
    const seasonIcon = isFeatureEnabled('seasonAndCalendarSystem')
      ? seasonAndCalendarSystem.getCalendarInfo().icon
      : '📅';
    const fsLabel = tr('ملء الشاشة', 'Vollbild', 'Fullscreen');
    const skipHintLabel = tr('تخطي التلميح', 'Hinweis überspringen', 'Skip hint');
    const obj = this._getObjState();

    this.container.innerHTML = `
      <div id="hud-top-stack">
        <div class="hud-top">
          <div class="hud-pill" dir="${textDir}" style="unicode-bidi: isolate;">
            <div style="font-weight: 700;"><bdi>${playerName}</bdi> • <bdi>${roomLabel}</bdi></div>
            <div style="font-size: 0.78rem; color: var(--text-muted);" id="hud-clock">
              <span style="color: #38bdf8; font-weight: 700;">${seasonIcon} ${weekdayLabel}</span>
              <span> • </span>
              <span dir="ltr" style="unicode-bidi: isolate;">${formattedDate}</span>
              <span> • </span>
              <span dir="ltr" style="unicode-bidi: isolate;">${formattedTime}</span>
            </div>
          </div>

          <div class="row" style="pointer-events: auto; gap: 6px; align-items: center;">
            <div id="hud-money" class="hud-pill" dir="ltr" style="font-weight: 700; color: var(--success); unicode-bidi: isolate;">
              ${formatEuro(p.money)}
            </div>
            <button type="button" class="hud-mini-btn ${isFullscreenActive() ? 'active' : ''}" id="hud-fullscreen" title="${fsLabel}" aria-label="${fsLabel}">⛶</button>
            <button type="button" class="hud-mini-btn" id="hud-save" dir="${textDir}" style="unicode-bidi: plaintext;">${String(i18n.t('hud.save'))}</button>
            <button type="button" class="hud-mini-btn" id="hud-menu" dir="${textDir}" style="unicode-bidi: plaintext;">${String(i18n.t('hud.menu'))}</button>
          </div>
        </div>

        <div id="hud-objective-bar" class="hud-obj-bar ${obj.tone}" dir="${textDir}">
          <div class="hud-obj-row">
            <span id="hud-obj-text">${obj.text}</span>
            <span id="hud-obj-dist" class="hud-obj-dist">${obj.arrow} ${obj.dist}m</span>
          </div>
          <div id="hud-day1-hint" class="hud-day1-hint" style="display: ${obj.showDay1Hint ? 'flex' : 'none'};">
            <span>💡 ${obj.hintText}</span>
            <button type="button" id="hud-day1-skip" class="hud-day1-skip" aria-label="${skipHintLabel}">✕</button>
          </div>
        </div>
      </div>

      <div id="fp-crosshair" style="
        display: ${document.querySelector('.aim-reticle') ? 'none' : 'block'};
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

      <div id="joy-base" class="hud-joy-base">
        <div id="joy-knob" class="hud-joy-knob"></div>
      </div>

      <button id="hud-interact-btn" dir="${textDir}" style="
        position: fixed;
        bottom: calc(82px + env(safe-area-inset-bottom, 0px));
        right: calc(18px + env(safe-area-inset-right, 0px));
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

    this.container.querySelector('#hud-fullscreen')?.addEventListener('click', async () => {
      const active = await toggleFullscreen();
      const fsBtn = this.container.querySelector('#hud-fullscreen');
      if (fsBtn) fsBtn.classList.toggle('active', active);
    });

    this.container.querySelector('#hud-save').addEventListener('click', async () => {
      const slot = gameState.state.meta?.saveSlot || 1;
      await saveSystem.save(slot);
      this._showToast(i18n.t('hud.saved'));
    });

    this.container.querySelector('#hud-menu').addEventListener('click', () => {
      eventBus.emit('input:move', { x: 0, y: 0 });
      eventBus.emit('ui:pause');
    });

    this.container.querySelector('#hud-day1-skip')?.addEventListener('click', () => {
      try {
        localStorage.setItem(DAY1_HINT_STORAGE_KEY, '1');
      } catch { /* ignore storage errors */ }
      const hintEl = this.container.querySelector('#hud-day1-hint');
      if (hintEl) hintEl.style.display = 'none';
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
    if (document.getElementById('pause-overlay') || isFullScreenUIOverlayOpen()) {
      if (isDown) return;
    }
    if (e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    const k = e.key.toLowerCase();
    if (k === 'e' && isDown && this._currentTarget) {
      if (isFullScreenUIOverlayOpen()) return;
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
      const k = el.dataset.need;
      const v = Math.max(0, Math.min(100, Math.round(needs[k] ?? (k === 'mood' ? 80 : 50))));
      el.style.width = v + '%';
      if (k === 'mood') {
        const moodMeta = _getMoodMeta(v);
        el.style.background = moodMeta.color;
        const moodIcon = this.container.querySelector('[data-mood-icon]');
        if (moodIcon && moodIcon.textContent !== moodMeta.icon) moodIcon.textContent = moodMeta.icon;
        const moodItem = el.closest('.need-item-mood');
        if (moodItem) {
          const title = `${tr('المزاج', 'Laune', 'Mood')}: ${v}%`;
          if (moodItem.title !== title) {
            moodItem.title = title;
            moodItem.setAttribute('aria-label', title);
          }
        }
      }
    });
  }

  _updateClock() {
    this._updateNeeds();
    this._updateObjectiveBar();
    const el = this.container.querySelector('#hud-clock');
    if (el) {
      const formattedDate = String(timeSystem.getFormattedDate());
      const formattedTime = String(timeSystem.getFormattedTime());
      const weekdayInfo = timeSystem.getWeekdayInfo();
      const uiLang = getUiLang();
      const enShort = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][weekdayInfo.index] || weekdayInfo.nameDeShort;
      const weekdayLabel = tr(weekdayInfo.nameAr, weekdayInfo.nameDeShort, enShort);
      const seasonIcon = isFeatureEnabled('seasonAndCalendarSystem')
        ? seasonAndCalendarSystem.getCalendarInfo().icon
        : '📅';
      el.innerHTML = `<span style="color: #38bdf8; font-weight: 700;">${seasonIcon} ${weekdayLabel}</span><span> • </span><span dir="ltr" style="unicode-bidi: isolate;">${formattedDate}</span><span> • </span><span dir="ltr" style="unicode-bidi: isolate;">${formattedTime}</span>`;
      const hudPill = el.closest('.hud-pill');
      if (hudPill) hudPill.dir = uiLang === 'ar' ? 'rtl' : 'ltr';
    }
  }

  _updateHudInPlace() {
    if (!this.container.querySelector('#hud-top-stack')) {
      this.render();
      return;
    }
    const moneyEl = this.container.querySelector('#hud-money');
    if (moneyEl) {
      const nextMoney = formatEuro(gameState.state.player?.money);
      if (moneyEl.textContent !== nextMoney) moneyEl.textContent = nextMoney;
    }
    this._updateClock();
  }

  _showToast(message) {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('dir', getUiLang() === 'ar' ? 'rtl' : 'ltr');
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
    if (this._unsubPose) this._unsubPose();
    closeLaptopHubModal();
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    document.removeEventListener('fullscreenchange', this._onFsChange);
    document.removeEventListener('webkitfullscreenchange', this._onFsChange);
    eventBus.emit('input:move', { x: 0, y: 0 });
    clearTimeout(this._toastTimer);
    this.container.innerHTML = '';
  }
}
