import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

class TimeSystem {
  constructor() {
    this._paused = false;
    this._speed = 1; // 1 = 1 game minute per real second
    this._accumulator = 0;
  }

  get paused() {
    return this._paused;
  }

  get speed() {
    return this._speed;
  }

  _ensureTime() {
    if (!gameState.state.time) {
      gameState.state.time = { day: 1, month: 9, year: 2026, hour: 7, minute: 0 };
    }
    const t = gameState.state.time;
    if (typeof t.hour !== 'number' || Number.isNaN(t.hour)) {
      t.hour = typeof t.hours === 'number' ? t.hours : 7;
    }
    if (typeof t.minute !== 'number' || Number.isNaN(t.minute)) {
      t.minute = typeof t.minutes === 'number' ? t.minutes : 0;
    }
    if (typeof t.day !== 'number' || Number.isNaN(t.day)) t.day = 1;
    if (typeof t.month !== 'number' || Number.isNaN(t.month)) t.month = 9;
    if (typeof t.year !== 'number' || Number.isNaN(t.year)) t.year = 2026;
    return t;
  }

  pause() {
    this._paused = true;
    eventBus.emit('time:paused', true);
  }

  resume() {
    this._paused = false;
    eventBus.emit('time:paused', false);
  }

  setSpeed(multiplier) {
    this._speed = Math.max(0, Math.min(multiplier, 10));
    eventBus.emit('time:speed', this._speed);
  }

  getNormalizedDayTime() {
    const { hour, minute } = this._ensureTime();
    return (hour + minute / 60) / 24;
  }

  getFormattedTime() {
    const { hour, minute } = this._ensureTime();
    const hh = String(hour).padStart(2, '0');
    const mm = String(minute).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  getFormattedDate() {
    const { day, month, year } = this._ensureTime();
    const dd = String(day).padStart(2, '0');
    const mm = String(month).padStart(2, '0');
    return `${dd}.${mm}.${year}`;
  }

  update(dt) {
    if (this._paused || this._speed === 0) return;

    this._accumulator += dt * this._speed;
    if (this._accumulator < 1) return;

    const minutesToAdd = Math.floor(this._accumulator);
    this._accumulator -= minutesToAdd;
    this.advanceMinutes(minutesToAdd);
  }

  advanceMinutes(minutes) {
    const t = this._ensureTime();
    const prevDay = t.day;

    t.minute += minutes;
    while (t.minute >= 60) {
      t.minute -= 60;
      t.hour += 1;
      if (t.hour >= 24) {
        t.hour = 0;
        t.day += 1;
        const maxDays = this._getDaysInMonth(t.month, t.year);
        if (t.day > maxDays) {
          t.day = 1;
          t.month += 1;
          if (t.month > 12) {
            t.month = 1;
            t.year += 1;
          }
        }
      }
    }

    eventBus.emit('time:tick', { ...t, normalized: this.getNormalizedDayTime() });

    if (t.day !== prevDay) {
      eventBus.emit('time:newDay', { ...t });
    }
  }

  _getDaysInMonth(month, year) {
    if (month === 2 && ((year % 4 === 0 && year % 100 !== 0) || year % 400 === 0)) {
      return 29;
    }
    return DAYS_IN_MONTH[month - 1] || 30;
  }
}

export const timeSystem = new TimeSystem();
