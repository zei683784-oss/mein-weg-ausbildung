import { Preferences } from '@capacitor/preferences';
import { eventBus } from '../core/EventBus.js';

const SETTINGS_KEY = 'mein_weg_settings_v1';

export const FPS_OPTIONS = [30, 60];

export function normalizeFpsLimit(val) {
  const n = Number(val);
  return FPS_OPTIONS.includes(n) ? n : 60;
}

export const DEFAULT_SETTINGS = {
  language: 'ar', // 'ar' | 'de' | 'en'
  graphicsQuality: 'medium', // 'low' | 'medium' | 'high'
  fpsLimit: 60, // 30 | 60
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
        this._settings.fpsLimit = normalizeFpsLimit(this._settings.fpsLimit);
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
    this._settings[key] = key === 'fpsLimit' ? normalizeFpsLimit(value) : value;
    await this.save();
    eventBus.emit('settings:changed', this.all);
  }

  async update(partial) {
    const next = { ...this._settings, ...partial };
    next.fpsLimit = normalizeFpsLimit(next.fpsLimit);
    this._settings = next;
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

export function getEffectiveSfxVolume() {
  const s = settingsSystem?.settings || DEFAULT_SETTINGS;
  if (s.muted) return 0;
  const master = Number.isFinite(Number(s.masterVolume)) ? Number(s.masterVolume) : 0.8;
  const sfx = Number.isFinite(Number(s.sfxVolume)) ? Number(s.sfxVolume) : 0.8;
  return Math.max(0, Math.min(1, master * sfx));
}

export function getEffectiveAmbienceVolume() {
  const s = settingsSystem?.settings || DEFAULT_SETTINGS;
  if (s.muted) return 0;
  const master = Number.isFinite(Number(s.masterVolume)) ? Number(s.masterVolume) : 0.8;
  const music = Number.isFinite(Number(s.musicVolume)) ? Number(s.musicVolume) : 0.6;
  return Math.max(0, Math.min(1, master * music));
}
