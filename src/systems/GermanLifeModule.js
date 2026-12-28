import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { showSceneToast } from '../core/SceneRegistry.js';
import { germanEconomySystem, RUHEZEIT_START, RUHEZEIT_END } from './GermanEconomySystem.js';

const SHOP_CLOSE_HOUR = RUHEZEIT_START;
const SHOP_OPEN_HOUR = RUHEZEIT_END;
const RUHEZEIT_LABEL = `${String(RUHEZEIT_START).padStart(2, '0')}:00–${String(RUHEZEIT_END).padStart(2, '0')}:00`;

class GermanLifeModule {
  constructor() {
    this._initialized = false;
    this._noiseAccum = 0;
    this._lastPos = null;
    this._lastComplaintNight = null;
    this._captureHandler = null;
    this._unsubTick = null;
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;
    this._captureHandler = (e) => this._onCaptureClick(e);
    document.addEventListener('click', this._captureHandler, true);
    this._unsubTick = eventBus.on('time:tick', () => this._checkNoise());
    this._unsubReset = eventBus.on('state:reset', () => { this._lastComplaintNight = null; this._noiseAccum = 0; this._lastPos = null; });
    this._unsubLoaded = eventBus.on('state:loaded', () => { this._lastComplaintNight = null; this._noiseAccum = 0; this._lastPos = null; });
  }

  _isSunday() {
    return timeSystem.getDayOfWeek() === 0;
  }

  _isShopOpen() {
    if (this._isSunday()) return false;
    const h = timeSystem.getNormalizedDayTime() * 24;
    if (h < SHOP_OPEN_HOUR || h >= SHOP_CLOSE_HOUR) return false;
    return true;
  }

  _getNightDay() {
    const h = timeSystem.getNormalizedDayTime() * 24;
    const day = gameState.state.time?.day || 1;
    if (h >= RUHEZEIT_START) return day;
    if (h < RUHEZEIT_END) return day - 1;
    return null;
  }

  _onCaptureClick(e) {
    const target = e.target.closest && e.target.closest('#gs-interact-btn');
    if (!target || !target.classList.contains('visible')) return;

    const txt = target.textContent || '';
    // Never block DeliveryGigSystem drop-off/pick-up buttons (e.g. "تسليم الطلب عند ساحة EDEKA")
    if (/تسليم الطلب|استلام الطلب|Lieferung|Abholen|Deliver|Pick ?up/i.test(txt)) return;

    // Bakery hours (including Sunday 07:00–12:00) follow GermanEconomySystem.isBakeryOpen()
    const isBakery = /Bäckerei|Bakery|بريتزل|بريتسل|Brezel|Brot|Pretzel/i.test(txt);
    if (isBakery) {
      if (germanEconomySystem.isBakeryOpen()) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (this._isSunday()) {
        showSceneToast('🚫 مخبز Bäckerei مغلق الآن (يفتح الأحد صباحاً فقط 07:00–12:00)');
      } else {
        showSceneToast('🚫 مخبز Bäckerei مغلق الآن (يفتح أيام الأسبوع 06:30–18:30)');
      }
      return;
    }

    // Späti & Sparkasse 24h ATM remain open; route shop hours through GermanEconomySystem.isShopOpen()
    const shopChecks = [
      { id: 'doener', re: /دونر|Döner|Doner/i },
      { id: 'cafe', re: /قهوة|مقهى|Kaffee|Café|Cafe|Coffee/i },
      { id: 'apotheke', re: /صيدلية|Apotheke|Pharmacy/i },
      { id: 'edeka', re: /سوبرماركت|EDEKA|Groceries/i }
    ];
    const matched = shopChecks.find((s) => s.re.test(txt));
    if (!matched) return;

    const status = typeof germanEconomySystem.isShopOpen === 'function'
      ? germanEconomySystem.isShopOpen(matched.id)
      : this._isShopOpen();
    if (typeof status === 'boolean' ? status : status.open) return;

    e.stopImmediatePropagation();
    e.preventDefault();

    if (this._isSunday()) {
      showSceneToast('🚫 اليوم أحد (Sonntag)! المحلات الكبرى مغلقة — المتاح: Späti، الصراف الآلي، المخبز (07:00–12:00)، المقهى والدونر');
    } else {
      showSceneToast(`🚫 المحل مغلق الآن (${RUHEZEIT_LABEL}) — يمكنك الشراء من Späti أو الصراف الآلي`);
    }
  }

  _checkNoise() {
    if (!document.getElementById('hud-interact-btn') || document.querySelector('.gs-root, .st-root, .wi-root, .ed-root')) {
      this._noiseAccum = 0;
      this._lastPos = null;
      return;
    }

    const nightDay = this._getNightDay();
    if (nightDay === null) {
      this._noiseAccum = 0;
      this._lastPos = null;
      return;
    }

    const pos = gameState.state.player.pos;
    if (!pos) return;

    if (!this._lastPos) {
      this._lastPos = { x: pos.x, z: pos.z };
      return;
    }

    const dist = Math.hypot(pos.x - this._lastPos.x, pos.z - this._lastPos.z);
    this._lastPos.x = pos.x;
    this._lastPos.z = pos.z;

    if (dist > 0.15) {
      this._noiseAccum += dist;
    } else {
      this._noiseAccum = Math.max(0, this._noiseAccum - 0.05);
    }

    if (this._noiseAccum > 10 && this._lastComplaintNight !== nightDay) {
      this._lastComplaintNight = nightDay;
      this._noiseAccum = 0;
      germanEconomySystem.triggerRuhezeitNoise('apartment_movement');
    }
  }
}

export const germanLifeModule = new GermanLifeModule();
