import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { settingsSystem } from './SettingsSystem.js';
import { getSharedAudioContext, resumeSharedAudioContext } from './AudioAndPhone.js';

/* ============================================================================
 * GermanSoundscapeSystem.js
 * Zero-MB procedural Web Audio ambient soundscapes tailored per 3D location:
 *  - 'shop' (EDEKA): Chiller aisle hum + distant scanner beeps + German PA chime
 *  - 'office' (TechNova / School): Server/HVAC drone + subtle colleague typing
 *  - 'interior' (Apartment): Soft warm lo-fi study chord pad + cozy room tone
 *  - 'street' (Lindenstraße): Airy city breeze + distant traffic + daytime birds
 * Shares the single lazily-created AudioContext singleton from AudioAndPhone.js.
 * ============================================================================ */

let _cachedPinkNoiseCtx = null;
let _cachedPinkNoiseBuf = null;

function getAmbienceGain() {
  const s = { ...(gameState.state?.settings || {}), ...(settingsSystem?.settings || {}) };
  if (s.muted) return 0;
  const norm = (v, def) => {
    if (typeof v !== 'number' || Number.isNaN(v)) return def;
    return Math.max(0, Math.min(1, v > 1 ? v / 100 : v));
  };
  const master = norm(s.masterVolume ?? s.master ?? s.volumeMaster ?? s.volume, 0.8);
  const music = norm(s.musicVolume ?? s.music ?? s.volumeMusic, 0.55);
  return master * music;
}

function getSharedPinkNoiseBuffer(ctx, seconds = 3) {
  if (_cachedPinkNoiseCtx === ctx && _cachedPinkNoiseBuf) return _cachedPinkNoiseBuf;
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.96900 * b2 + w * 0.1538520;
    b3 = 0.86650 * b3 + w * 0.3104856;
    b4 = 0.55000 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.0168980;
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.06;
    b6 = w * 0.115926;
  }
  _cachedPinkNoiseCtx = ctx;
  _cachedPinkNoiseBuf = buf;
  return buf;
}

export function attachGermanSoundscape(scene, renderer = null, { preset = 'interior' } = {}) {
  if (!scene) return { dispose() {} };

  let disposed = false;
  let started = false;
  let ctx = null;
  let masterGain = null;
  let noiseBuf = null;
  const activeNodes = [];
  const timers = [];

  const scheduleLoop = (minMs, maxMs, fn) => {
    const run = () => {
      if (disposed) return;
      const delay = minMs + Math.random() * (maxMs - minMs);
      const id = setTimeout(() => {
        if (disposed) return;
        if (!document.hidden && ctx && ctx.state === 'running' && getAmbienceGain() > 0.01) {
          try { fn(); } catch { /* ignore */ }
        }
        run();
      }, delay);
      timers.push(id);
    };
    run();
  };

  const syncVolume = () => {
    if (!ctx || !masterGain || disposed) return;
    const base =
      preset === 'shop' ? 0.22 :
      preset === 'office' ? 0.19 :
      preset === 'street' ? 0.20 :
      0.16;
    const target = Math.max(0.0001, getAmbienceGain() * base);
    masterGain.gain.setTargetAtTime(target, ctx.currentTime, 0.35);
  };

  const playTone = (freq, dur, vol, wave = 'sine', delay = 0, freqEnd = null) => {
    if (!ctx || !masterGain || document.hidden) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + Math.min(0.04, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(masterGain);
    osc.onended = () => {
      try { osc.disconnect(); } catch { /* ignore */ }
      try { g.disconnect(); } catch { /* ignore */ }
    };
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  };

  const playNoiseBurst = ({ dur = 0.06, freq = 1400, q = 1.2, vol = 0.12, delay = 0, type = 'bandpass', freqEnd = null }) => {
    if (!ctx || !masterGain || !noiseBuf || document.hidden) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t0);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, vol), t0 + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(masterGain);
    src.onended = () => {
      try { src.disconnect(); } catch { /* ignore */ }
      try { f.disconnect(); } catch { /* ignore */ }
      try { g.disconnect(); } catch { /* ignore */ }
    };
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + dur + 0.04);
  };

  const addContinuousBed = ({ noiseFreq = 420, noiseQ = 0.7, noiseGain = 0.22 }) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = noiseFreq;
    flt.Q.value = noiseQ;
    const g = ctx.createGain();
    g.gain.value = noiseGain;
    src.connect(flt).connect(g).connect(masterGain);
    src.start();
    activeNodes.push(src, flt, g);
  };

  const startSoundscape = () => {
    if (disposed) return;
    if (started) {
      if (ctx) resumeSharedAudioContext();
      return;
    }

    ctx = getSharedAudioContext();
    if (!ctx) return;
    started = true;
    resumeSharedAudioContext();

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;
    masterGain.connect(ctx.destination);
    noiseBuf = getSharedPinkNoiseBuffer(ctx, 3);

    const playDistantChurchBell = () => {
      if (disposed || !ctx || !masterGain || ctx.state !== 'running') return;
      // Soft distant Berlin church bell: two gentle tolls (fundamental + soft harmonic overtones)
      const baseHz = 392.0; // G4
      [0, 1.85].forEach((offset) => {
        const t0 = ctx.currentTime + offset;
        [
          { mult: 1.0, vol: 0.045, dur: 2.8 },
          { mult: 2.0, vol: 0.022, dur: 1.9 },
          { mult: 2.98, vol: 0.011, dur: 1.2 }
        ].forEach(({ mult, vol, dur }) => {
          try {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(baseHz * mult, t0);
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.linearRampToValueAtTime(vol, t0 + 0.035);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            osc.connect(g);
            g.connect(masterGain);
            osc.onended = () => {
              try { osc.disconnect?.(); } catch { /* ignore */ }
              try { g.disconnect?.(); } catch { /* ignore */ }
            };
            osc.start(t0);
            osc.stop(t0 + dur + 0.05);
          } catch { /* ignore */ }
        });
      });
    };

    if (preset === 'shop') {
      // EDEKA: Supermarket chiller hum + distant checkout beeps + 3-note German PA chime
      addContinuousBed({ noiseFreq: 380, noiseGain: 0.36, humFreq: 98, humGain: 0.05 });

      scheduleLoop(5500, 12000, () => {
        // Distant Kasse barcode scanner beep
        playTone(2240, 0.075, 0.07, 'sine', 0);
        if (Math.random() > 0.55) playTone(2240, 0.075, 0.06, 'sine', 0.22);
      });

      scheduleLoop(18000, 32000, () => {
        // Classic soft German supermarket intercom chime (G4 - B4 - D5)
        playTone(392.0, 0.35, 0.09, 'triangle', 0.0);
        playTone(493.88, 0.35, 0.09, 'triangle', 0.26);
        playTone(587.33, 0.55, 0.10, 'triangle', 0.52);
      });
    } else if (preset === 'office') {
      // TechNova IT / Berufsschule: Quiet HVAC + server hum + subtle keyboard typing bursts
      addContinuousBed({ noiseFreq: 460, noiseGain: 0.26, humFreq: 118, humGain: 0.045 });

      scheduleLoop(3500, 8500, () => {
        const keys = 4 + Math.floor(Math.random() * 6);
        for (let i = 0; i < keys; i++) {
          playNoiseBurst({
            dur: 0.025,
            freq: 2100 + Math.random() * 1100,
            q: 2.2,
            vol: 0.08 + Math.random() * 0.05,
            delay: i * (0.075 + Math.random() * 0.04)
          });
        }
      });
    } else if (preset === 'street') {
      // German Neighborhood Street: calmer bed on Sunday (Ruhetag) + distant morning church bell
      const isSundayNow = timeSystem.getDayOfWeek() === 0;
      addContinuousBed({
        noiseFreq: isSundayNow ? 430 : 620,
        noiseGain: isSundayNow ? 0.16 : 0.28
      });

      scheduleLoop(isSundayNow ? 18000 : 9000, isSundayNow ? 30000 : 17000, () => {
        // Distant passing car soft whoosh (quieter & rarer on Sunday Ruhetag)
        const sun = timeSystem.getDayOfWeek() === 0;
        playNoiseBurst({
          dur: 1.8,
          freq: sun ? 180 : 220,
          freqEnd: sun ? 360 : 520,
          q: 0.9,
          vol: sun ? 0.07 : 0.16,
          type: 'bandpass'
        });
      });

      scheduleLoop(6000, 13000, () => {
        const hour = timeSystem.getNormalizedDayTime() * 24;
        if (hour < 6 || hour > 19.5) return; // Birds sing during daytime only
        const f0 = 2600 + Math.random() * 900;
        playTone(f0, 0.09, 0.045, 'sine', 0, f0 * 1.24);
        playTone(f0 * 1.15, 0.11, 0.04, 'sine', 0.13, f0 * 0.92);
      });

      // Sunday morning distant church bell chime (07:00 - 12:30)
      if (isSundayNow) {
        const bellInitId = setTimeout(() => {
          const hour = timeSystem.getNormalizedDayTime() * 24;
          if (timeSystem.getDayOfWeek() === 0 && hour >= 7 && hour < 12.5) {
            playDistantChurchBell();
          }
        }, 1800);
        timers.push(bellInitId);
      }
      scheduleLoop(28000, 48000, () => {
        const hour = timeSystem.getNormalizedDayTime() * 24;
        if (timeSystem.getDayOfWeek() === 0 && hour >= 7 && hour < 12.5) {
          playDistantChurchBell();
        }
      });
    } else {
      // Apartment: Cozy room tone + ultra-soft warm lo-fi study chord progression
      addContinuousBed({ noiseFreq: 280, noiseGain: 0.14 });

      const chords = [
        [220.0, 261.63, 329.63, 392.0], // Am7
        [174.61, 220.0, 261.63, 329.63], // Fmaj7
        [261.63, 329.63, 392.0, 493.88], // Cmaj7
        [196.0, 246.94, 293.66, 392.0]   // G6
      ];
      let chordIdx = 0;

      const playWarmChord = () => {
        if (disposed || !ctx || ctx.state !== 'running') return;
        const notes = chords[chordIdx % chords.length];
        chordIdx++;
        notes.forEach((hz, i) => {
          playTone(hz, 5.8, 0.042, 'sine', i * 0.14);
        });
      };

      const firstId = setTimeout(playWarmChord, 1200);
      timers.push(firstId);
      scheduleLoop(6800, 7600, playWarmChord);
    }

    syncVolume();
  };

  const onGesture = () => startSoundscape();
  window.addEventListener('pointerdown', onGesture, { passive: true });
  window.addEventListener('keydown', onGesture, { passive: true });

  const unsubSettings = eventBus.on('settings:changed', syncVolume);

  // Attempt immediate start if audio context is already unlocked by prior interaction
  startSoundscape();

  return {
    syncVolume,
    triggerSundayBell() {
      startSoundscape();
      const hour = timeSystem.getNormalizedDayTime() * 24;
      if (timeSystem.getDayOfWeek() === 0 && hour >= 7 && hour < 12.5) {
        if (ctx && masterGain && ctx.state === 'running') {
          const baseHz = 392.0;
          const t0 = ctx.currentTime;
          try {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(baseHz, t0);
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.linearRampToValueAtTime(0.04, t0 + 0.03);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.2);
            osc.connect(g);
            g.connect(masterGain);
            osc.onended = () => {
              try { osc.disconnect?.(); } catch { /* ignore */ }
              try { g.disconnect?.(); } catch { /* ignore */ }
            };
            osc.start(t0);
            osc.stop(t0 + 2.25);
            return true;
          } catch {
            return false;
          }
        }
      }
      return false;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
      unsubSettings?.();
      timers.forEach((id) => clearTimeout(id));
      timers.length = 0;

      activeNodes.forEach((n) => {
        try { n.stop?.(); } catch { /* ignore */ }
        try { n.disconnect?.(); } catch { /* ignore */ }
      });
      activeNodes.length = 0;

      if (ctx) {
        const cRef = ctx;
        const gRef = masterGain;
        ctx = null;
        masterGain = null;
        if (gRef) {
          try {
            gRef.gain.setTargetAtTime(0.0001, cRef.currentTime, 0.05);
          } catch { /* ignore */ }
          setTimeout(() => {
            try { gRef.disconnect?.(); } catch { /* ignore */ }
          }, 120);
        }
      }
    }
  };
}
