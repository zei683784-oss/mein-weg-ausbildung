import { eventBus } from './EventBus.js';

function createDefaultState() {
  return {
    meta: {
      version: 1,
      saveSlot: 1,
      lastSaved: null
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
        focus: 75
      }
    }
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
    return JSON.parse(JSON.stringify(this.state));
  }

  deserialize(data) {
    if (!data || typeof data !== 'object') return;
    const base = createDefaultState();
    this.state = {
      meta: { ...base.meta, ...(data.meta || {}) },
      settings: { ...base.settings, ...(data.settings || {}) },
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
      }
    };
    eventBus.emit('state:loaded', this.state);
  }
}

export const gameState = new GameState();
