import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { tr } from '../systems/I18nSystem.js';

/**
 * Shared Euro formatting — consistent across Apartment, Street & HUD.
 * Always outputs LTR number before symbol, e.g. "964.25 €".
 */
export function formatEuro(amount) {
  const num = Number(amount);
  const safe = Number.isFinite(num) ? Math.round(num * 100) / 100 : 0;
  return `${safe.toFixed(2)} €`;
}

export function getTimeSpeed() {
  const s = Number(gameState.state?.meta?.timeSpeed) || 1;
  return s === 2 || s === 5 ? s : 1;
}

export function setTimeSpeed(nextSpeed) {
  const speed = nextSpeed === 2 || nextSpeed === 5 ? nextSpeed : 1;
  gameState.state.meta = gameState.state.meta || {};
  gameState.state.meta.timeSpeed = speed;
  eventBus.emit('ui:toast', tr(`⏱️ سرعة الوقت ${speed}x`, `⏱️ Zeitgeschwindigkeit ${speed}x`, `⏱️ Time speed ${speed}x`));
  eventBus.emit('time:speedChanged', { speed });
  return speed;
}

export function isFullscreenSupported() {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement;
  return Boolean(el && (el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen));
}

export function isFullscreenActive() {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.msFullscreenElement
  );
}

export async function toggleFullscreen() {
  if (!isFullscreenSupported()) {
    eventBus.emit('ui:toast', tr(
      '⚠️ هذا المتصفح لا يدعم ملء الشاشة تلقائياً',
      '⚠️ Dieser Browser unterstützt keinen Vollbildmodus',
      '⚠️ This browser does not support fullscreen'
    ));
    return false;
  }
  try {
    if (isFullscreenActive()) {
      const exitFn = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
      await exitFn?.call(document);
      return false;
    }
    const el = document.documentElement;
    const reqFn = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
    await reqFn?.call(el, { navigationUI: 'hide' });
    return true;
  } catch {
    eventBus.emit('ui:toast', tr(
      '⚠️ تعذّر تبديل وضع ملء الشاشة حالياً',
      '⚠️ Vollbildmodus konnte nicht umgeschaltet werden',
      '⚠️ Could not toggle fullscreen mode'
    ));
    return isFullscreenActive();
  }
}
