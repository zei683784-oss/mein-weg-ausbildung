import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { showSceneToast } from '../core/SceneRegistry.js';

const SHOP_CLOSE_HOUR = 22;
const SHOP_OPEN_HOUR = 6;
const RUHZEIT_START = 22;
const RUHZEIT_END = 6;

class GermanLifeModule {
  constructor() {
    this._initialized = false;
    this._lastNoiseCheck = 0;
    this._noiseAccum = 0;
    this._lastPos = null;
    this._lastComplaintNight = null;
    this._captureHandler = null;
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;
    this._captureHandler = (e) => this._onCaptureClick(e);
    document.addEventListener('click', this._captureHandler, true);
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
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
    if (h >= RUHZEIT_START) return day;
    if (h < RUHZEIT_END) return day - 1;
    return null;
  }

  _onCaptureClick(e) {
    const target = e.target.closest && e.target.closest('#gs-interact-btn');
    if (!target || !target.classList.contains('visible')) return;

    const txt = target.textContent || '';
    // Späti & Sparkasse 24h ATM remain open; regular shops close on Sunday & after 22:00
    const isRegularShop = /قهوة|بريتزل|بريتسل|صيدلية|دونر|مقهى|سوبرماركت|Kaffee|Brezel|Brot|Apotheke|Döner|Café|EDEKA|Coffee|Pretzel|Pharmacy|Doner|Groceries/i.test(txt);
    if (!isRegularShop) return;

    if (this._isShopOpen()) return;

    e.stopImmediatePropagation();
    e.preventDefault();

    if (this._isSunday()) {
      showSceneToast('🚫 اليوم أحد (Sonntag)! المحلات مغلقة — فقط Späti و Sparkasse ATM مفتوحان');
    } else {
      showSceneToast('🚫 المحلات أغلقت (22:00–06:00) — يمكنك الشراء من Späti أو الصراف الآلي');
    }
  }

  _loop() {
    if (!this._initialized) return;
    requestAnimationFrame(this._loop);
    const now = performance.now();
    if (now - this._lastNoiseCheck < 600) return;
    this._lastNoiseCheck = now;
    this._checkNoise();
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
      showSceneToast('🔊 الجار يطرق الباب: "Es ist Ruhezeit (22:00–06:00)! هدوء من فضلك!"');
      const needs = gameState.state.player.needs;
      if (needs) {
        needs.stress = Math.min(100, (needs.stress ?? 15) + 12);
        needs.mood = Math.max(0, (needs.mood ?? 80) - 8);
      }
      eventBus.emit('hud:refresh');
    }
  }
}

export const germanLifeModule = new GermanLifeModule();
