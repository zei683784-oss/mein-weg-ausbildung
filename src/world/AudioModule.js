import { timeSystem } from '../systems/TimeSystem.js';
import { getSharedAudioContext, resumeSharedAudioContext } from '../systems/AudioAndPhone.js';
import { settingsSystem } from '../systems/SettingsSystem.js';

class AudioModule {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this._initialized = false;
    this._currentScene = null;
    this._currentIsNight = false;
    this._ambientNodes = [];
    this._ambientTimers = [];
    this._pollTimer = null;
  }

  _getEffectiveGain() {
    const s = settingsSystem?.settings || {};
    const master = Number.isFinite(Number(s.masterVolume)) ? Number(s.masterVolume) : 0.8;
    const sfx = Number.isFinite(Number(s.sfxVolume)) ? Number(s.sfxVolume) : 0.8;
    return Math.max(0, Math.min(1, master * sfx * 0.65));
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;
    this._pollTimer = setInterval(() => this._pollScene(), 800);
  }

  _ensureCtx() {
    if (this.ctx && this.ctx.state !== 'closed' && this.masterGain) {
      this.masterGain.gain.value = this._getEffectiveGain();
      return this.ctx;
    }
    try {
      const ctx = resumeSharedAudioContext?.() || getSharedAudioContext?.();
      if (!ctx) return null;
      this.ctx = ctx;
      if (!this.masterGain) {
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this._getEffectiveGain();
        this.masterGain.connect(this.ctx.destination);
      }
    } catch (e) {
      return null;
    }
    return this.ctx;
  }

  _resume() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      try {
        ctx.resume().catch(() => {});
      } catch (e) {}
    }
  }

  _isNight() {
    const h = timeSystem.getNormalizedDayTime() * 24;
    return h < 5.5 || h >= 21;
  }

  _pollScene() {
    if (!this._initialized) return;

    if (typeof document !== 'undefined' && document.hidden) {
      if (this._currentScene !== 'none') {
        this._stopAmbient();
        this._currentScene = 'none';
      }
      return;
    }

    let scene = 'none';
    if (document.querySelector('#pause-overlay, .ed-root, .wi-root')) {
      scene = 'none';
    } else if (document.querySelector('.gs-root')) {
      scene = 'street';
    } else if (document.querySelector('.st-root')) {
      scene = 'stairwell';
    } else if (document.querySelector('#hud-interact-btn')) {
      scene = 'apartment';
    }

    const nowNight = this._isNight();

    if (scene !== this._currentScene) {
      this._stopAmbient();
      this._currentScene = scene;
      this._currentIsNight = nowNight;
      if (scene !== 'none') {
        this._resume();
        this._startAmbient(scene);
      }
    } else if (scene === 'street' && nowNight !== this._currentIsNight) {
      this._stopAmbient();
      this._currentIsNight = nowNight;
      this._startAmbient(scene);
    }
  }

  _stopAmbient() {
    this._ambientTimers.forEach((t) => clearTimeout(t));
    this._ambientTimers = [];
    this._ambientNodes.forEach((n) => {
      try {
        if (n.src && n.src.stop) n.src.stop();
      } catch (e) {}
      try {
        if (n.src) n.src.disconnect();
        if (n.gain) n.gain.disconnect();
      } catch (e) {}
    });
    this._ambientNodes = [];
  }

  _schedule(cb, minMs, maxMs) {
    const run = () => {
      if (!this._initialized) return;
      cb();
      const nextDelay = minMs + Math.random() * (maxMs - minMs);
      const t = setTimeout(run, nextDelay);
      this._ambientTimers.push(t);
    };
    const firstDelay = minMs + Math.random() * (maxMs - minMs);
    const t = setTimeout(run, firstDelay);
    this._ambientTimers.push(t);
  }

  _startAmbient(scene) {
    const isNight = this._currentIsNight;

    if (scene === 'street') {
      this._startTrafficHum(isNight ? 0.035 : 0.05);
      if (!isNight) {
        this._schedule(() => this._playBirdChirp(), 4000, 11000);
      } else {
        this._schedule(() => this._playCricket(), 3500, 9000);
      }
      this._schedule(
        () => this._playCarPass(),
        isNight ? 22000 : 13000,
        isNight ? 42000 : 26000
      );
    } else if (scene === 'bus') {
      this._startBusEngine();
      this._schedule(() => this._playBusBell(), 9000, 20000);
    } else if (scene === 'apartment') {
      this._startFridgeHum();
      this._startTrafficHum(0.025);
      this._schedule(() => this._playMuffledNeighbor(), 25000, 55000);
    } else if (scene === 'stairwell') {
      this._startTrafficHum(0.015);
      this._schedule(() => this._playDistantFootsteps(), 15000, 35000);
    }
  }

  /* ============ Footsteps ============ */

  footstep(surface = 'wood') {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    this._resume();

    const now = ctx.currentTime;
    const duration =
      surface === 'asphalt' ? 0.13 : surface === 'wood' ? 0.11 : 0.09;

    const bufSize = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] =
        (Math.random() * 2 - 1) * Math.pow(1 - i / bufSize, 1.7);
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.92 + Math.random() * 0.16;

    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    let peak = 0.09;

    if (surface === 'wood') {
      filter.type = 'lowpass';
      filter.frequency.value = 650;
      filter.Q.value = 1.3;
      peak = 0.11;
    } else if (surface === 'tile') {
      filter.type = 'bandpass';
      filter.frequency.value = 2600;
      filter.Q.value = 1.1;
      peak = 0.085;
    } else if (surface === 'asphalt') {
      filter.type = 'lowpass';
      filter.frequency.value = 1000;
      filter.Q.value = 0.8;
      peak = 0.14;
    } else {
      filter.type = 'lowpass';
      filter.frequency.value = 1400;
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  /* ============ One-shot SFX ============ */

  sfx(type) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    this._resume();

    if (type === 'pickup') {
      this._tone(660, 0.06, 0.06, 'sine', 0);
      this._tone(880, 0.09, 0.06, 'sine', 0.05);
    } else if (type === 'drop') {
      this._tone(440, 0.09, 0.05, 'sine');
    } else if (type === 'bell') {
      this._tone(880, 0.5, 0.12, 'sine');
      this._tone(1320, 0.6, 0.1, 'sine', 0.1);
    } else if (type === 'alert') {
      this._tone(660, 0.12, 0.09, 'sine');
      this._tone(990, 0.12, 0.09, 'sine', 0.14);
    } else if (type === 'door') {
      this._playDoor();
    }
  }

  _tone(freq, dur, gainVal = 0.08, wave = 'sine', delay = 0) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now + delay);
    g.gain.setValueAtTime(0.0001, now + delay);
    g.gain.exponentialRampToValueAtTime(gainVal, now + delay + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now + delay);
    osc.stop(now + delay + dur + 0.02);
  }

  _playDoor() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    this._tone(90, 0.13, 0.16, 'sine');

    const bufSize = Math.floor(ctx.sampleRate * 0.35);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] =
        (Math.random() * 2 - 1) * Math.pow(1 - i / bufSize, 1.3);
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400;
    filter.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.07, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.38);
  }

  /* ============ Ambient generators ============ */

  _startTrafficHum(volume = 0.05) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const bufSize = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      data[i] *= 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();
    this._ambientNodes.push({ src, gain });
  }

  _startFridgeHum() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 50;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 140;
    const gain = ctx.createGain();
    gain.gain.value = 0.045;
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start();
    this._ambientNodes.push({ src: osc, gain });
  }

  _startBusEngine() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const bufSize = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      data[i] *= 3.5;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;
    const gain = ctx.createGain();
    gain.gain.value = 0.10;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();
    this._ambientNodes.push({ src, gain });
  }

  _playBirdChirp() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const chirps = 2 + Math.floor(Math.random() * 3);
    let delay = 0;
    for (let i = 0; i < chirps; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const baseFreq = 2000 + Math.random() * 1400;
      const dur = 0.035 + Math.random() * 0.04;
      const t0 = ctx.currentTime + delay;
      osc.frequency.setValueAtTime(baseFreq, t0);
      osc.frequency.exponentialRampToValueAtTime(
        baseFreq * 1.45,
        t0 + dur * 0.4
      );
      osc.frequency.exponentialRampToValueAtTime(
        baseFreq * 0.88,
        t0 + dur
      );
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.055, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
      delay += dur + 0.04 + Math.random() * 0.06;
    }
  }

  _playCricket() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = 3400;
    const t0 = ctx.currentTime;
    for (let i = 0; i < 8; i++) {
      const t = t0 + i * 0.04;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.03, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    }
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + 0.4);
  }

  _playCarPass() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const dur = 2.5;
    const bufSize = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      const env = Math.sin((Math.PI * i) / bufSize);
      data[i] *= 2.5 * env * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(350, t0);
    filter.frequency.linearRampToValueAtTime(700, t0 + dur * 0.5);
    filter.frequency.linearRampToValueAtTime(350, t0 + dur);
    const g = ctx.createGain();
    g.gain.value = 0.15;
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(t0);
    src.stop(t0 + dur);
  }

  _playBusBell() {
    this._tone(880, 0.18, 0.08, 'sine');
    this._tone(660, 0.3, 0.07, 'sine', 0.2);
  }

  _playMuffledNeighbor() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const dur = 0.6;
    const bufSize = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      const env = Math.pow(1 - i / bufSize, 1.8);
      data[i] = (Math.random() * 2 - 1) * env * 0.5;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 280;
    const g = ctx.createGain();
    g.gain.value = 0.06;
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(t0);
    src.stop(t0 + dur);
  }

  _playDistantFootsteps() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const count = 3 + Math.floor(Math.random() * 3);
    const stepGap = 0.55 + Math.random() * 0.15;
    for (let i = 0; i < count; i++) {
      const t0 = ctx.currentTime + i * stepGap;
      const bufSize = Math.floor(ctx.sampleRate * 0.09);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let j = 0; j < bufSize; j++) {
        data[j] =
          (Math.random() * 2 - 1) * Math.pow(1 - j / bufSize, 1.6);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 350;
      const g = ctx.createGain();
      g.gain.value = 0.04;
      src.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);
      src.start(t0);
      src.stop(t0 + 0.1);
    }
  }
}

export const audioModule = new AudioModule();
