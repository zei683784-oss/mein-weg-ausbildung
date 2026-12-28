import { gameState } from '../core/GameState.js';
import { settingsSystem } from './SettingsSystem.js';
import { getSharedAudioContext, resumeSharedAudioContext } from './AudioAndPhone.js';

/**
 * JuiceFeedbackSystem.js
 * Lightweight shared tactile "juice" module:
 *  - Reuses ONLY getSharedAudioContext() / resumeSharedAudioContext() from AudioAndPhone.js
 *  - Respects mute & SFX volume settings cleanly
 *  - Safe navigator.vibrate() wrapper
 *  - Short procedural WebAudio cues with automatic disconnect (zero lingering oscillators)
 *  - Zero backdrop-filter: blur, zero requestAnimationFrame loops
 *  - Capped CSS-animated floating feedback pops with safe auto-cleanup
 */

const MAX_ACTIVE_POPS = 5;
const STYLE_ID = 'azubi-juice-styles';
let _noiseBuf = null;
let _noiseBufRate = 0;
let _activePops = new Set();
let _popTimers = new Map();

function _normVol(v) {
  if (typeof v !== 'number' || Number.isNaN(v)) return undefined;
  return Math.max(0, Math.min(1, v > 1 ? v / 100 : v));
}

export function getJuiceSfxVolume() {
  try {
    const a = gameState?.state?.settings || {};
    const b = settingsSystem?.settings || {};
    const s = { ...a, ...b };
    if (s.muted) return 0;
    const master = _normVol(s.masterVolume ?? s.master ?? s.volumeMaster ?? s.volume) ?? 0.8;
    const sfx = _normVol(s.sfxVolume ?? s.sfx ?? s.volumeSfx) ?? 0.8;
    return Math.max(0, Math.min(1, master * sfx));
  } catch {
    return 0.64;
  }
}

export function isJuiceMuted() {
  return getJuiceSfxVolume() <= 0.001;
}

export function vibrate(pattern) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    /* ignore unsupported/blocked haptics */
  }
}

function _getReadyCtx() {
  if (isJuiceMuted()) return null;
  if (typeof document !== 'undefined' && document.hidden) return null;
  try {
    const ctx = resumeSharedAudioContext?.() || getSharedAudioContext?.();
    if (!ctx || ctx.state === 'closed') return null;
    return ctx;
  } catch {
    return null;
  }
}

function _getNoiseBuffer(ctx) {
  try {
    if (_noiseBuf && _noiseBufRate === ctx.sampleRate) return _noiseBuf;
    const len = Math.max(256, Math.floor(ctx.sampleRate * 0.45));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    _noiseBuf = buf;
    _noiseBufRate = ctx.sampleRate;
    return buf;
  } catch {
    return null;
  }
}

function _disconnectOnEnd(src, nodes = []) {
  const cleanup = () => {
    try { src.disconnect?.(); } catch { /* ignore */ }
    for (let i = 0; i < nodes.length; i++) {
      try { nodes[i]?.disconnect?.(); } catch { /* ignore */ }
    }
  };
  try {
    src.onended = cleanup;
  } catch {
    /* ignore */
  }
}

function _tone(ctx, { when = 0, dur = 0.09, freq = 640, freqEnd = null, type = 'triangle', gain = 0.14 }) {
  try {
    const now = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freq), now);
    if (freqEnd != null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + dur);
    }
    const volScale = getJuiceSfxVolume();
    if (volScale <= 0.001) return;
    const peak = Math.max(0.0002, gain * volScale);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + Math.min(0.012, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    _disconnectOnEnd(osc, [g]);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  } catch {
    /* ignore audio errors */
  }
}

function _noiseBurst(ctx, { when = 0, dur = 0.12, filterType = 'bandpass', freq = 1800, freqEnd = null, q = 1.2, gain = 0.12 }) {
  try {
    const volScale = getJuiceSfxVolume();
    if (volScale <= 0.001) return;
    const buf = _getNoiseBuffer(ctx);
    if (!buf) return;
    const now = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const flt = ctx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.setValueAtTime(Math.max(80, freq), now);
    if (freqEnd != null) {
      flt.frequency.exponentialRampToValueAtTime(Math.max(80, freqEnd), now + dur);
    }
    if (flt.Q) flt.Q.value = q;
    const g = ctx.createGain();
    const peak = Math.max(0.0002, gain * volScale);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + Math.min(0.015, dur * 0.22));
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(ctx.destination);
    _disconnectOnEnd(src, [flt, g]);
    const offset = Math.random() * 0.12;
    src.start(now, offset, Math.min(dur + 0.03, Math.max(0.05, buf.duration - offset)));
  } catch {
    /* ignore audio errors */
  }
}

/** Crisp tactile mechanical click/plug-in for cables, switches, PC parts, and latches */
export function playSnap() {
  vibrate([10]);
  const ctx = _getReadyCtx();
  if (!ctx) return;
  const v = getJuiceSfxVolume();
  _tone(ctx, { dur: 0.045, freq: 920, freqEnd: 240, type: 'square', gain: 0.09 * v });
  _tone(ctx, { when: 0.018, dur: 0.055, freq: 1450, freqEnd: 1850, type: 'triangle', gain: 0.06 * v });
  _noiseBurst(ctx, { dur: 0.035, filterType: 'highpass', freq: 2600, q: 1.1, gain: 0.09 * v });
}

/** Light filtered noise rustle for mailbox letters/envelopes */
export function playPaper() {
  vibrate([8]);
  const ctx = _getReadyCtx();
  if (!ctx) return;
  const v = getJuiceSfxVolume();
  _noiseBurst(ctx, { dur: 0.14, filterType: 'bandpass', freq: 2100, freqEnd: 3400, q: 1.4, gain: 0.14 * v });
  _noiseBurst(ctx, { when: 0.07, dur: 0.1, filterType: 'bandpass', freq: 1650, freqEnd: 2500, q: 1.0, gain: 0.09 * v });
}

/** Brief warm pan/cook hiss for kitchen cooking steps */
export function playSizzle() {
  vibrate([12]);
  const ctx = _getReadyCtx();
  if (!ctx) return;
  const v = getJuiceSfxVolume();
  _noiseBurst(ctx, { dur: 0.24, filterType: 'highpass', freq: 2900, freqEnd: 1900, q: 0.8, gain: 0.12 * v });
  _tone(ctx, { dur: 0.08, freq: 340, freqEnd: 180, type: 'triangle', gain: 0.04 * v });
}

/** Bright upward chime */
export function playSuccess() {
  vibrate([15, 25, 20]);
  const ctx = _getReadyCtx();
  if (!ctx) return;
  const v = getJuiceSfxVolume();
  _tone(ctx, { when: 0, dur: 0.1, freq: 523.25, freqEnd: 587.33, type: 'triangle', gain: 0.14 * v });
  _tone(ctx, { when: 0.07, dur: 0.11, freq: 659.25, freqEnd: 783.99, type: 'triangle', gain: 0.15 * v });
  _tone(ctx, { when: 0.14, dur: 0.2, freq: 1046.5, type: 'sine', gain: 0.13 * v });
}

/** Crisp Sparkasse / euro coin ping */
export function playCash() {
  vibrate([12, 20, 12]);
  const ctx = _getReadyCtx();
  if (!ctx) return;
  const v = getJuiceSfxVolume();
  _tone(ctx, { when: 0, dur: 0.09, freq: 987.77, type: 'triangle', gain: 0.15 * v });
  _tone(ctx, { when: 0.075, dur: 0.22, freq: 1318.51, freqEnd: 1396.91, type: 'sine', gain: 0.16 * v });
  _tone(ctx, { when: 0.085, dur: 0.16, freq: 2637.02, type: 'sine', gain: 0.05 * v });
}

/** Low double buzz for errors / mismatches */
export function playError() {
  vibrate([35, 25, 35]);
  const ctx = _getReadyCtx();
  if (!ctx) return;
  const v = getJuiceSfxVolume();
  _tone(ctx, { when: 0, dur: 0.11, freq: 195, freqEnd: 145, type: 'sawtooth', gain: 0.11 * v });
  _tone(ctx, { when: 0.125, dur: 0.15, freq: 165, freqEnd: 112, type: 'sawtooth', gain: 0.12 * v });
}

/** Subtle tense server beep */
export function playAlert() {
  vibrate([20, 20]);
  const ctx = _getReadyCtx();
  if (!ctx) return;
  const v = getJuiceSfxVolume();
  _tone(ctx, { when: 0, dur: 0.075, freq: 880, type: 'sine', gain: 0.09 * v });
  _tone(ctx, { when: 0.095, dur: 0.075, freq: 880, type: 'sine', gain: 0.07 * v });
}

/** Warm end-of-shift Feierabend relief chord */
export function playFeierabend() {
  vibrate([20, 30, 40]);
  const ctx = _getReadyCtx();
  if (!ctx) return;
  const v = getJuiceSfxVolume();
  // Warm Fmaj7 arpeggio
  _tone(ctx, { when: 0, dur: 0.36, freq: 349.23, type: 'triangle', gain: 0.1 * v });
  _tone(ctx, { when: 0.06, dur: 0.38, freq: 440.0, type: 'triangle', gain: 0.09 * v });
  _tone(ctx, { when: 0.12, dur: 0.42, freq: 523.25, type: 'sine', gain: 0.1 * v });
  _tone(ctx, { when: 0.19, dur: 0.48, freq: 659.25, type: 'sine', gain: 0.09 * v });
}

function _injectJuiceStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `
    .juice-pop {
      position: fixed;
      z-index: 10050;
      pointer-events: none;
      padding: 6px 13px;
      border-radius: 999px;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      font-size: 0.84rem;
      font-weight: 900;
      line-height: 1.1;
      white-space: nowrap;
      unicode-bidi: isolate;
      color: #f8fafc;
      background: rgba(15, 23, 42, 0.94);
      border: 1.5px solid rgba(56, 189, 248, 0.72);
      box-shadow: 0 8px 22px rgba(0, 0, 0, 0.45);
      transform: translate(-50%, 0) scale(0.92);
      opacity: 0;
      animation: juicePopFloat var(--juice-dur, 1150ms) cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .juice-pop.ok, .juice-pop.cash {
      border-color: rgba(74, 222, 128, 0.88);
      color: #dcfce7;
      background: rgba(6, 46, 28, 0.94);
    }
    .juice-pop.gold {
      border-color: rgba(251, 191, 36, 0.9);
      color: #fef3c7;
      background: rgba(69, 39, 8, 0.94);
    }
    .juice-pop.err {
      border-color: rgba(248, 113, 113, 0.9);
      color: #fee2e2;
      background: rgba(69, 10, 10, 0.94);
    }
    @keyframes juicePopFloat {
      0% { opacity: 0; transform: translate(-50%, 8px) scale(0.82); }
      16% { opacity: 1; transform: translate(-50%, -4px) scale(1.04); }
      72% { opacity: 1; transform: translate(-50%, -32px) scale(1); }
      100% { opacity: 0; transform: translate(-50%, -56px) scale(0.94); }
    }
  `;
  document.head.appendChild(st);
}

function _removePop(el) {
  if (!el) return;
  const tid = _popTimers.get(el);
  if (tid) {
    clearTimeout(tid);
    _popTimers.delete(el);
  }
  _activePops.delete(el);
  try { el.remove?.(); } catch { /* ignore */ }
}

export function cleanupFloatingPops() {
  const list = Array.from(_activePops);
  for (let i = 0; i < list.length; i++) _removePop(list[i]);
}

/**
 * Spawn a compact floating badge (e.g. "+45 €", "+15 XP", "⚡ بطل السيرفر!").
 * Safe in headless/Node environments (no-ops if DOM is unavailable).
 */
export function spawnFloatingPop(text, opts = {}) {
  try {
    if (!text) return null;
    if (typeof document === 'undefined' || !document.body) return null;
    _injectJuiceStyles();

    const safeOpts = opts && typeof opts === 'object' ? opts : {};
    while (_activePops.size >= MAX_ACTIVE_POPS) {
      const oldest = _activePops.values().next().value;
      if (!oldest) break;
      _removePop(oldest);
    }

    const el = document.createElement('div');
    const tone = safeOpts.tone || 'info'; // 'ok' | 'cash' | 'gold' | 'err' | 'info'
    el.className = `juice-pop ${tone}`;
    el.dir = safeOpts.dir || 'rtl';
    el.textContent = String(text);

    const dur = Math.max(550, Math.min(2400, Number(safeOpts.duration) || 1150));
    const idx = _activePops.size;
    const xPct = Number.isFinite(Number(safeOpts.x)) ? Number(safeOpts.x) : 50;
    const yPx = Number.isFinite(Number(safeOpts.y))
      ? Number(safeOpts.y)
      : Math.max(84, Math.min(220, 128 + (idx % 3) * 28));

    el.style.left = `${xPct}%`;
    el.style.top = `${yPx}px`;
    el.style.setProperty('--juice-dur', `${dur}ms`);
    if (safeOpts.color) el.style.color = safeOpts.color;

    const done = () => _removePop(el);
    el.addEventListener?.('animationend', done, { once: true });
    document.body.appendChild(el);
    _activePops.add(el);

    const tid = setTimeout(done, dur + 220);
    _popTimers.set(el, tid);
    return el;
  } catch {
    return null;
  }
}

export const juiceFeedback = {
  vibrate,
  isMuted: isJuiceMuted,
  getVolume: getJuiceSfxVolume,
  playSnap,
  playPaper,
  playSizzle,
  playSuccess,
  playCash,
  playError,
  playAlert,
  playFeierabend,
  spawnFloatingPop,
  cleanupFloatingPops
};
