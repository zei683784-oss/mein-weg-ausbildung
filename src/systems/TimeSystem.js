import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';

class TimeSystem {
  constructor() {
    this._timer = null;
    this._tickMs = 1000;
  }

  start() {
    if (this._timer) return;
    this._timer = setInterval(() => {
      if (gameState.state.meta?.paused) return;
      this.advanceMinutes(1);
    }, this._tickMs);
  }

  stop() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  advanceMinutes(mins) {
    const t = gameState.state.time;
    if (!t) return;

    const add = Number.isFinite(mins) ? Math.floor(mins) : 0;
    const total = (Number(t.hour) || 0) * 60 + (Number(t.minute) || 0) + add;

    const dayRoll = Math.floor(total / 1440);
    const wrapped = ((total % 1440) + 1440) % 1440;

    t.day = (Number(t.day) || 1) + dayRoll;
    t.hour = Math.floor(wrapped / 60);
    t.minute = wrapped % 60;

    eventBus.emit('time:tick', { day: t.day, hour: t.hour, minute: t.minute });
  }

  getNormalizedDayTime() {
    const t = gameState.state.time || { hour: 7, minute: 48 };
    const h = Number(t.hour) || 0;
    const m = Number(t.minute) || 0;
    return (((h * 60 + m) % 1440) + 1440) % 1440 / 1440;
  }

  getFormattedTime() {
    const t = gameState.state.time || { hour: 7, minute: 48 };
    const hh = String(Math.max(0, Math.min(23, Math.floor(Number(t.hour) || 0)))).padStart(2, '0');
    const mm = String(Math.max(0, Math.min(59, Math.floor(Number(t.minute) || 0)))).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  getFormattedDate() {
    const t = gameState.state.time || { day: 1 };
    const baseDate = new Date(Date.UTC(2026, 8, 1));
    const offsetDays = Math.max(0, (Number(t.day) || 1) - 1);
    const current = new Date(baseDate.getTime() + offsetDays * 86400000);
    const dd = String(current.getUTCDate()).padStart(2, '0');
    const mo = String(current.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = current.getUTCFullYear();
    return `${dd}.${mo}.${yyyy}`;
  }
}

export const timeSystem = new TimeSystem();
