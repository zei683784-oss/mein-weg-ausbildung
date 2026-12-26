import ar from '../data/locales/ar.json';
import de from '../data/locales/de.json';
import en from '../data/locales/en.json';
import { eventBus } from '../core/EventBus.js';
import { gameState } from '../core/GameState.js';

const LOCALES = { ar, de, en };
const RTL_LANGS = new Set(['ar']);

class I18nSystem {
  constructor() {
    this._lang = 'de';
  }

  get lang() {
    return this._lang;
  }

  get isRTL() {
    return RTL_LANGS.has(this._lang);
  }

  setLanguage(lang) {
    if (!LOCALES[lang]) lang = 'de';
    this._lang = lang;

    const dir = this.isRTL ? 'rtl' : 'ltr';
    document.documentElement.setAttribute('lang', lang);
    document.documentElement.setAttribute('dir', dir);
    document.body.classList.toggle('rtl', this.isRTL);

    eventBus.emit('i18n:changed', { lang, dir, isRTL: this.isRTL });
  }

  t(key, params = {}) {
    const dict = LOCALES[this._lang] || LOCALES.de;
    let value = this._resolve(dict, key);

    if (value === undefined) {
      value = this._resolve(LOCALES.en, key);
    }
    if (value === undefined) {
      return key;
    }

    if (typeof value === 'string') {
      return value.replace(/\{\{(\w+)\}\}/g, (_, k) =>
        params[k] !== undefined ? String(params[k]) : `{{${k}}}`
      );
    }
    return value;
  }

  _resolve(obj, path) {
    return path.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), obj);
  }
}

export const i18n = new I18nSystem();

export function getUiLang(fallbackLang = null) {
  const sample = String(i18n.t('creation.title') || '');
  if (/[\u0600-\u06FF]/.test(sample)) return 'ar';
  const docLang = typeof document !== 'undefined' ? document.documentElement?.lang : '';
  const docDir = typeof document !== 'undefined' ? document.documentElement?.dir : '';
  const raw = String(
    i18n.lang ||
    i18n.currentLang ||
    docLang ||
    fallbackLang ||
    gameState.state?.settings?.language ||
    'ar'
  ).toLowerCase();
  if (raw.startsWith('ar') || docDir === 'rtl') return 'ar';
  if (raw.startsWith('de')) return 'de';
  return 'en';
}

export function tr(ar, de, en) {
  const l = getUiLang();
  return l === 'de' ? de : l === 'en' ? en : ar;
}
