import { Preferences } from '@capacitor/preferences';
import { eventBus } from '../core/EventBus.js';

const SETTINGS_KEY = 'mein_weg_settings_v1';

export const DEFAULT_SETTINGS = {
  language: 'de', // 'de' | 'ar' | 'en'
  graphicsQuality: 'medium', // 'low' | 'medium' | 'high'
  showFps: false,
  masterVolume: 0.8,
  musicVolume: 0.6,
  sfxVolume: 0.8,
  vibration: true
};

class SettingsSystem {
  constructor() {
    this._settings = { ...DEFAULT_SETTINGS };
  }

  get all() {
    return { ...this._settings };
  }

  get settings() {
    return this._settings;
  }

  get(key) {
    return this._settings[key];
  }

  async load() {
    try {
      let raw = null;
      try {
        const res = await Preferences.get({ key: SETTINGS_KEY });
        raw = res?.value || null;
      } catch {
        raw = localStorage.getItem(SETTINGS_KEY);
      }

      if (raw) {
        const parsed = JSON.parse(raw);
        this._settings = { ...DEFAULT_SETTINGS, ...parsed };
      }
    } catch (err) {
      console.warn('[SettingsSystem] Failed to load settings, using defaults:', err);
      this._settings = { ...DEFAULT_SETTINGS };
    }

    eventBus.emit('settings:changed', this.all);
    return this.all;
  }

  async set(key, value) {
    if (!(key in DEFAULT_SETTINGS)) return;
    this._settings[key] = value;
    await this.save();
    eventBus.emit('settings:changed', this.all);
  }

  async update(partial) {
    this._settings = { ...this._settings, ...partial };
    await this.save();
    eventBus.emit('settings:changed', this.all);
  }

  async save() {
    const raw = JSON.stringify(this._settings);
    try {
      await Preferences.set({ key: SETTINGS_KEY, value: raw });
    } catch {
      // Fallback for web browser
    }
    try {
      localStorage.setItem(SETTINGS_KEY, raw);
    } catch {
      // Ignore storage quota errors
    }
  }

  async reset() {
    this._settings = { ...DEFAULT_SETTINGS };
    await this.save();
    eventBus.emit('settings:changed', this.all);
  }
}

export const settingsSystem = new SettingsSystem();
