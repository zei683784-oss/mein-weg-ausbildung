import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';

const BEAT_MS = 100;

class TimeSystem {
  constructor() {
    this._timer = null;
    this._tickMs = 1000; // للتوافق مع الكود القديم، السرعة الفعلية من meta.timeSpeed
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

  // الوقت بيمشي أثناء أي "مشهد لعب": الشقة، الدرج، الشارع، الباص
  _gameplayActive() {
    return Boolean(
      document.getElementById('hud-interact-btn') || // الشقة
      document.querySelector('.gs-root') ||            // الشارع / الباص
      document.querySelector('.st-root')               // الدرج
    );
  }

  _beat() {
    const now = performance.now();
    const dt = Math.min((now - this._last) / 1000, 1);
    this._last = now;

    if (!this._gameplayActive()) return;
    if (gameState.state.meta?.paused) return;

    const speed = Number(gameState.state.meta?.timeSpeed) || 1;
    this._acc += dt * speed; // 1x = دقيقة لعبة كل ثانية حقيقية
    const mins = Math.floor(this._acc);
    if (mins >= 1) {
      this._acc -= mins;
      this.advanceMinutes(mins);
    }
  }

  // بيحوّل minutes (من GameState) إلى hour/minute إذا ناقصين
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

    const dayRoll = Math.floor(total / 1440);
    const wrapped = ((total % 1440) + 1440) % 1440;

    t.day = (Number(t.day) || 1) + dayRoll;
    t.hour = Math.floor(wrapped / 60);
    t.minute = wrapped % 60;
    t.minutes = wrapped;

    eventBus.emit('time:tick', { day: t.day, hour: t.hour, minute: t.minute });
  }

  // النوم بيستعملها لتخطي ساعات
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

  _currentDate() {
    const t = gameState.state.time || {};
    const y = Number(t.year) || 2026;
    const mo = Number(t.month) || 9;
    const d = Number(t.day) || 1;
    // Date.UTC بيتعامل مع تجاوز أيام الشهر تلقائياً
    return new Date(Date.UTC(y, mo - 1, d));
  }

  getFormattedDate() {
    const cur = this._currentDate();
    const dd = String(cur.getUTCDate()).padStart(2, '0');
    const mo = String(cur.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = cur.getUTCFullYear();
    return `${dd}.${mo}.${yyyy}`;
  }

  // 0 = الأحد ... 6 = السبت (للجدول الأسبوعي لاحقاً)
  getDayOfWeek() {
    return this._currentDate().getUTCDay();
  }
}

export const timeSystem = new TimeSystem();
