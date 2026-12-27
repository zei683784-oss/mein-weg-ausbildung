import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { isFullScreenUIOverlayOpen } from './SmartThermalOptimizer.js';

const BEAT_MS = 100;

class TimeSystem {
  constructor() {
    this._timer = null;
    this._tickMs = 1000;
    this._acc = 0;
    this._last = performance.now();
    this.start();
  }

  start() {
    if (this._timer) return;
    this._last = performance.now();
    this._timer = setInterval(() => this._beat(), BEAT_MS);
  }

  stop() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  // الوقت بيمشي أثناء أي مشهد لعب: الشقة، الدرج، الشارع، EDEKA، الباص، أو الشركة/المدرسة
  _gameplayActive() {
    return Boolean(
      document.getElementById('hud-interact-btn') ||
      document.querySelector('.gs-root') ||
      document.querySelector('.st-root') ||
      document.querySelector('.wi-root') ||
      document.querySelector('.ed-root')
    );
  }

  _beat() {
    const now = performance.now();
    const dt = Math.min((now - this._last) / 1000, 1);
    this._last = now;

    if (typeof document !== 'undefined' && document.hidden) return;
    if (!this._gameplayActive()) return;
    if (gameState.state.meta?.paused) return;
    if (isFullScreenUIOverlayOpen()) return;

    const speed = Number(gameState.state.meta?.timeSpeed) || 1;
    this._acc += dt * speed;
    const mins = Math.floor(this._acc);
    if (mins >= 1) {
      this._acc -= mins;
      this.advanceMinutes(mins);
    }
  }

  _normalize(t) {
    if (!t) return null;
    const hasHour = Number.isFinite(Number(t.hour)) && t.hour !== null && t.hour !== undefined;
    const hasMin = Number.isFinite(Number(t.minute)) && t.minute !== null && t.minute !== undefined;
    if (!hasHour || !hasMin) {
      const total = Number.isFinite(Number(t.minutes)) ? Number(t.minutes) : 480;
      const w = ((Math.floor(total) % 1440) + 1440) % 1440;
      t.hour = Math.floor(w / 60);
      t.minute = w % 60;
    }
    return t;
  }

  advanceMinutes(mins) {
    const t = this._normalize(gameState.state.time);
    if (!t) return;

    const add = Number.isFinite(mins) ? Math.floor(mins) : 0;
    const total = (Number(t.hour) || 0) * 60 + (Number(t.minute) || 0) + add;

    const prevDay = Number(t.day) || 1;
    const dayRoll = Math.floor(total / 1440);
    const wrapped = ((total % 1440) + 1440) % 1440;

    t.day = prevDay + dayRoll;
    t.hour = Math.floor(wrapped / 60);
    t.minute = wrapped % 60;
    t.minutes = wrapped;

    eventBus.emit('time:tick', { day: t.day, hour: t.hour, minute: t.minute });
    if (dayRoll > 0) {
      eventBus.emit('time:newDay', { prevDay, day: t.day, dayRoll });
    }
  }

  advanceHours(hours) {
    const h = Number(hours);
    if (!Number.isFinite(h) || h <= 0) return;
    this.advanceMinutes(Math.round(h * 60));
  }

  getNormalizedDayTime() {
    this.start();
    const t = this._normalize(gameState.state.time) || { hour: 8, minute: 0 };
    const h = Number(t.hour) || 0;
    const m = Number(t.minute) || 0;
    return ((((h * 60 + m) % 1440) + 1440) % 1440) / 1440;
  }

  getFormattedTime() {
    this.start();
    const t = this._normalize(gameState.state.time) || { hour: 8, minute: 0 };
    const hh = String(Math.max(0, Math.min(23, Math.floor(Number(t.hour) || 0)))).padStart(2, '0');
    const mm = String(Math.max(0, Math.min(59, Math.floor(Number(t.minute) || 0)))).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  _currentDate(dayOverride = null) {
    const t = gameState.state.time || {};
    const y = Number(t.year) || 2026;
    const mo = Number(t.month) || 9;
    const d = Number.isFinite(dayOverride) ? dayOverride : (Number(t.day) || 1);
    return new Date(Date.UTC(y, mo - 1, d));
  }

  getFormattedDate(dayOverride = null) {
    const cur = this._currentDate(dayOverride);
    const dd = String(cur.getUTCDate()).padStart(2, '0');
    const mo = String(cur.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = cur.getUTCFullYear();
    return `${dd}.${mo}.${yyyy}`;
  }

  // 0 = الأحد ... 6 = السبت
  getDayOfWeek(dayOverride = null) {
    return this._currentDate(dayOverride).getUTCDay();
  }

  getWeekdayInfo(dayOverride = null) {
    const dow = this.getDayOfWeek(dayOverride);
    const AR_NAMES = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    const DE_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
    const DE_FULL = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
    return {
      index: dow,
      nameAr: AR_NAMES[dow] || 'اليوم',
      nameDeShort: DE_SHORT[dow] || 'So',
      nameDeFull: DE_FULL[dow] || 'Sonntag',
      isSunday: dow === 0,
      isSaturday: dow === 6,
      isWeekend: dow === 0 || dow === 6
    };
  }
}

export const timeSystem = new TimeSystem();
