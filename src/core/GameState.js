import { eventBus } from './EventBus.js';

function createDefaultCareerState() {
  return {
    monthCount: 1,
    trust: 65,
    warnings: 0,
    xp: 0,
    totalShifts: 0,
    overdueBills: 0,
    berichtsheftWeek: 0,
    lastFreelanceDay: 0,
    upgrades: [],
    transactions: [
      { day: 1, title: 'رصيد البداية (Startkapital)', amount: 850 }
    ],
    messages: []
  };
}

function createDefaultState() {
  return {
    meta: {
      version: 2,
      saveSlot: 1,
      lastSaved: null,
      updatedAt: null
    },
    settings: {
      language: 'de',
      graphics: 'medium',
      shadows: true,
      showFps: false,
      musicVolume: 0.5,
      sfxVolume: 0.7,
      sensitivity: 1.0
    },
    time: {
      day: 1,
      month: 9,
      year: 2026,
      minutes: 8 * 60 // 08:00
    },
    player: {
      name: 'Azubi',
      age: 19,
      gender: 'male',
      livingSituation: 'wg',
      money: 850,
      appearance: {
        skinTone: '#d9a78b',
        hairStyle: 'short',
        hairColor: '#18181b',
        shirtColor: '#111827',
        pantsColor: '#111827'
      },
      needs: {
        hunger: 80,
        energy: 90,
        hygiene: 85,
        stress: 15,
        focus: 75,
        mood: 80,
        bladder: 85
      }
    },
    career: createDefaultCareerState()
  };
}

class GameState {
  constructor() {
    this.state = createDefaultState();
  }

  reset() {
    const savedSettings = { ...this.state.settings };
    this.state = createDefaultState();
    this.state.settings = savedSettings;
    eventBus.emit('state:reset', this.state);
  }

  serialize() {
    const data = JSON.parse(JSON.stringify(this.state));
    data.meta = data.meta || {};
    const now = new Date().toISOString();
    data.meta.lastSaved = now;
    data.meta.updatedAt = now;
    return data;
  }

  deserialize(data) {
    if (!data || typeof data !== 'object') return false;
    const base = createDefaultState();
    const currentSettings = this.state?.settings || base.settings;
    const rawCareer = data.career && typeof data.career === 'object' ? data.career : {};

    this.state = {
      meta: { ...base.meta, ...(data.meta || {}) },
      settings: { ...base.settings, ...currentSettings },
      time: { ...base.time, ...(data.time || {}) },
      player: {
        ...base.player,
        ...(data.player || {}),
        appearance: {
          ...base.player.appearance,
          ...(data.player?.appearance || {})
        },
        needs: {
          ...base.player.needs,
          ...(data.player?.needs || {})
        }
      },
      career: {
        ...base.career,
        ...rawCareer,
        upgrades: Array.isArray(rawCareer.upgrades) ? rawCareer.upgrades : [],
        transactions: Array.isArray(rawCareer.transactions) ? rawCareer.transactions : base.career.transactions,
        messages: Array.isArray(rawCareer.messages) ? rawCareer.messages : []
      }
    };
    eventBus.emit('state:loaded', this.state);
    return true;
  }

  loadFromObject(data) {
    return this.deserialize(data);
  }
}

export const gameState = new GameState();
