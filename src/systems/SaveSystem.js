import { Preferences } from '@capacitor/preferences';
import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';

const SAVE_PREFIX = 'mein_weg_save_slot_';
const MAX_SLOTS = 3;

class SaveSystem {
  _getKey(slot) {
    return `${SAVE_PREFIX}${slot}`;
  }

  async save(slot = 1) {
    if (gameState.state.meta) {
      gameState.state.meta.saveSlot = slot;
    }
    const data = gameState.serialize();
    data.meta.saveSlot = slot;
    const raw = JSON.stringify(data);
    const key = this._getKey(slot);

    try {
      await Preferences.set({ key, value: raw });
    } catch {
      // Fallback for web browser
    }
    try {
      localStorage.setItem(key, raw);
    } catch {
      // Ignore storage quota errors
    }

    eventBus.emit('game:saved', { slot, updatedAt: data.meta.updatedAt });
    return true;
  }

  async load(slot = 1) {
    const raw = await this._readRaw(slot);
    if (!raw) return false;

    try {
      const parsed = JSON.parse(raw);
      gameState.loadFromObject(parsed);
      gameState.state.meta = gameState.state.meta || {};
      gameState.state.meta.saveSlot = slot;
      eventBus.emit('game:loaded', { slot });
      return true;
    } catch (err) {
      console.error(`[SaveSystem] Failed to parse save slot ${slot}:`, err);
      return false;
    }
  }

  async delete(slot) {
    const key = this._getKey(slot);
    try {
      await Preferences.remove({ key });
    } catch {
      // Fallback for web browser
    }
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore
    }
    eventBus.emit('game:deleted', { slot });
  }

  async listSlots() {
    const slots = [];
    for (let i = 1; i <= MAX_SLOTS; i++) {
      const raw = await this._readRaw(i);
      if (raw) {
        try {
          const data = JSON.parse(raw);
          slots.push({
            slot: i,
            empty: false,
            playerName: data.player?.name || 'Azubi',
            day: data.time?.day || 1,
            month: data.time?.month || 9,
            year: data.time?.year || 2026,
            money: data.player?.money ?? 0,
            updatedAt: data.meta?.updatedAt || null
          });
          continue;
        } catch {
          // Corrupted slot treated as empty
        }
      }
      slots.push({ slot: i, empty: true });
    }
    return slots;
  }

  async hasAnySave() {
    const slots = await this.listSlots();
    return slots.some((s) => !s.empty);
  }

  async getLatestSlot() {
    const slots = await this.listSlots();
    const filled = slots.filter((s) => !s.empty);
    if (filled.length === 0) return null;
    filled.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
    return filled[0].slot;
  }

  async _readRaw(slot) {
    const key = this._getKey(slot);
    try {
      const res = await Preferences.get({ key });
      if (res?.value) return res.value;
    } catch {
      // Fallback
    }
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
}

export const saveSystem = new SaveSystem();

