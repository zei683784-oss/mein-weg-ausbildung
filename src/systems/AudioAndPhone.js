import { gameState, ALL_PHONE_TABS, computeUnlockedPhoneTabsForDay } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { settingsSystem } from './SettingsSystem.js';
import { timeSystem } from './TimeSystem.js';
import { ausbildungSystem, UPGRADES_CATALOG } from './AusbildungSystem.js';
import { getFridgeMeals, getPfandCount, addPfandBottles } from './LifeEconomyModule.js';
import {
  IHK_REQ_MONTH,
  IHK_REQ_XP,
  isOfficialIHKUnlocked,
  openIHKExamModal,
  openCrisisRescueModal,
  openIHKCertificateModal,
  closeIHKModals
} from './IHKExamModule.js';
import { germanEconomySystem } from './GermanEconomySystem.js';
import { mailboxSystem } from './MailboxSystem.js';
import { ownsPersonalScooter, buyPersonalScooter, SCOOTER_BUY_PRICE } from './ScooterRideSystem.js';
import { getDeliveryStats } from './DeliveryGigSystem.js';
import { worldMemorySystem, CIRCLE_IDS } from './WorldMemorySystem.js';
import { socialGraphSystem } from './SocialGraphSystem.js';
import { lifeCompassSystem, MAX_ACTIVE_ASPIRATIONS } from './LifeCompassSystem.js';
import { npcLifeLoopSystem } from './NPCLifeLoopSystem.js';
import { innerLifeSystem } from './InnerLifeSystem.js';
import { seasonAndCalendarSystem } from './SeasonAndCalendarSystem.js';
import { opportunityWindowSystem } from './OpportunityWindowSystem.js';
import { dynamicEconomyPulseSystem } from './DynamicEconomyPulseSystem.js';
import { careerPathSystem } from './CareerPathSystem.js';
import { isFeatureEnabled } from '../core/FeatureFlags.js';
import { playCash, spawnFloatingPop } from './JuiceFeedbackSystem.js';

export function getUnlockedPhoneTabs(dayOverride = null) {
  const day = Number.isFinite(Number(dayOverride))
    ? Math.max(1, Math.floor(Number(dayOverride)))
    : Math.max(1, Math.floor(Number(gameState.state?.time?.day) || 1));
  const minForDay = computeUnlockedPhoneTabsForDay(day);
  const stored = Array.isArray(gameState.state?.meta?.unlockedPhoneTabs)
    ? gameState.state.meta.unlockedPhoneTabs.filter((t) => ALL_PHONE_TABS.includes(t))
    : [];
  return Array.from(new Set([...minForDay, ...stored]));
}

export function isPhoneTabUnlocked(tabId, dayOverride = null) {
  return getUnlockedPhoneTabs(dayOverride).includes(tabId);
}

const TAB_UNLOCK_HINTS = {
  budget: '🔒 يُفتح تطبيق Sparkasse في اليوم 2.',
  career: '🔒 يُفتح المسار المهني في اليوم 3.',
  compass: '🔒 تُفتح بوصلة الحياة في اليوم 3.'
};

function injectGtaPhoneStyles() {
  document.getElementById('azubi-gtaphone-styles')?.remove();
  const s = document.createElement('style');
  s.id = 'azubi-gtaphone-styles';
  s.textContent = `
    .gtap-shell {
      position: fixed;
      right: calc(12px + env(safe-area-inset-right, 0px));
      bottom: calc(12px + env(safe-area-inset-bottom, 0px));
      z-index: 9595;
      width: min(340px, calc(100vw - 24px));
      height: min(500px, calc(100dvh - 104px));
      display: flex;
      flex-direction: column;
      background: linear-gradient(175deg, rgba(11, 18, 32, 0.96) 0%, rgba(17, 28, 51, 0.96) 100%);
      border: 2.5px solid #334155;
      border-radius: 26px;
      box-shadow: 0 18px 46px rgba(0, 0, 0, 0.68), 0 0 0 1px rgba(56, 189, 248, 0.35);
      overflow: hidden;
      color: #f8fafc;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      pointer-events: auto !important;
      transform: translateY(20px) scale(0.96);
      opacity: 0;
      transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.18s ease;
    }
    .gtap-shell.open {
      transform: translateY(0) scale(1);
      opacity: 1;
    }
    .gtap-shell * { box-sizing: border-box; }
    #azubi-phone-btn {
      position: fixed;
      top: calc(74px + env(safe-area-inset-top, 0px));
      right: calc(14px + env(safe-area-inset-right, 0px));
      z-index: 9590;
      padding: 7px 12px;
      border-radius: 999px;
      border: 1px solid rgba(56, 189, 248, 0.58);
      background: rgba(15, 23, 42, 0.88);
      color: #f8fafc;
      font-weight: 700;
      font-size: 0.78rem;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      pointer-events: auto;
      touch-action: manipulation;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.38);
    }
    body.azubi-menu-open #azubi-phone-btn,
    body.azubi-menu-open #azubi-gta-phone {
      display: none !important;
    }
    .gtap-status {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 6px 12px 4px;
      background: #060b16;
      font-size: 0.66rem;
      font-weight: 800;
      color: #cbd5e1;
      direction: ltr;
    }
    .gtap-notch {
      width: 48px;
      height: 9px;
      border-radius: 999px;
      background: #020617;
      border: 1px solid #1e293b;
    }
    .gtap-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;
      padding: 6px 10px;
      background: rgba(15, 23, 42, 0.92);
      border-bottom: 1px solid rgba(148, 163, 184, 0.18);
    }
    .gtap-body {
      flex: 1;
      overflow-y: auto;
      padding: 8px 9px 5px;
    }
    .gtap-dock {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: 1fr;
      gap: 2px;
      padding: 5px 5px 6px;
      background: #060b16;
      border-top: 1px solid rgba(148, 163, 184, 0.18);
    }
    .gtap-tab {
      position: relative;
      border: none;
      border-radius: 9px;
      padding: 5px 1px;
      font-size: 0.64rem;
      font-weight: 800;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 1px;
      background: transparent;
      color: #94a3b8;
      touch-action: manipulation;
      white-space: nowrap;
    }
    .gtap-tab.active {
      background: rgba(2, 132, 199, 0.28);
      color: #38bdf8;
    }
    .gtap-homebar {
      width: 82px;
      height: 3px;
      border-radius: 999px;
      background: rgba(148, 163, 184, 0.42);
      margin: 0 auto 5px;
    }

    /* Compact mobile landscape mode: dock cleanly on right side without covering left joystick or top HUD */
    @media (max-height: 520px) {
      #azubi-phone-btn {
        top: calc(46px + env(safe-area-inset-top, 0px));
        right: calc(10px + env(safe-area-inset-right, 0px));
        padding: 4px 9px;
        font-size: 0.68rem;
      }
      .gtap-shell {
        left: auto;
        right: calc(10px + env(safe-area-inset-right, 0px));
        bottom: calc(8px + env(safe-area-inset-bottom, 0px));
        width: min(280px, 38vw);
        height: calc(100dvh - 82px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
        border-radius: 18px;
      }
      .gtap-status { padding: 3px 10px 2px; font-size: 0.6rem; }
      .gtap-head { padding: 4px 8px; }
      .gtap-body { padding: 6px 8px 4px; }
      .gtap-dock { padding: 3px 4px 4px; }
      .gtap-tab { padding: 2px 1px; font-size: 0.6rem; }
      .gtap-homebar { margin: 0 auto 2px; }
    }
  `;
  document.head.appendChild(s);
}

/* ---------------- shared AudioContext singleton ---------------- */

let _sharedAudioCtx = null;
let _sharedVisBound = false;
let _sharedWasRunningBeforeHide = false;

function bindSharedAudioVisibility() {
  if (_sharedVisBound || typeof document === 'undefined' || typeof document.addEventListener !== 'function') {
    return;
  }
  _sharedVisBound = true;
  document.addEventListener('visibilitychange', () => {
    if (!_sharedAudioCtx || _sharedAudioCtx.state === 'closed') return;
    if (document.hidden) {
      _sharedWasRunningBeforeHide = _sharedAudioCtx.state === 'running';
      if (_sharedAudioCtx.state === 'running' && typeof _sharedAudioCtx.suspend === 'function') {
        try {
          const p = _sharedAudioCtx.suspend();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch { /* ignore */ }
      }
    } else if (_sharedWasRunningBeforeHide && _sharedAudioCtx.state === 'suspended') {
      _sharedWasRunningBeforeHide = false;
      if (typeof _sharedAudioCtx.resume === 'function') {
        try {
          const p = _sharedAudioCtx.resume();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch { /* ignore */ }
      }
    }
  });
}

export function getSharedAudioContext() {
  if (_sharedAudioCtx && _sharedAudioCtx.state !== 'closed') {
    return _sharedAudioCtx;
  }
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;

  try {
    _sharedAudioCtx = new AudioCtx();
    bindSharedAudioVisibility();
    return _sharedAudioCtx;
  } catch {
    return null;
  }
}

export function resumeSharedAudioContext() {
  const ctx = getSharedAudioContext();
  if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
    if (typeof document !== 'undefined' && document.hidden) return ctx;
    try {
      const p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* ignore */ }
  }
  return ctx;
}

class AudioAndPhoneSystem {
  constructor() {
    this._ctx = null;
    this._sfxBus = null;
    this._ambientGain = null;
    this._noiseBuffer = null;
    this._initialized = false;
    this._unsubs = [];
    this._unlockHandler = null;
    this._phoneBtn = null;
    this._badgeEl = null;
    this._phoneShell = null;
    this._activeTab = 'messages';
  }

  /* ---------------- volumes ---------------- */

  _norm(v) {
    if (typeof v !== 'number' || Number.isNaN(v)) return undefined;
    return Math.max(0, Math.min(1, v > 1 ? v / 100 : v));
  }

  _getVolumes() {
    const a = gameState.state?.settings || {};
    const b = settingsSystem?.settings || {};
    const s = { ...a, ...b };

    const master = this._norm(s.masterVolume ?? s.master ?? s.volumeMaster ?? s.volume) ?? 0.8;
    const sfx = this._norm(s.sfxVolume ?? s.sfx ?? s.volumeSfx) ?? 0.8;
    const music = this._norm(s.musicVolume ?? s.music ?? s.volumeMusic) ?? 0.5;
    const muted = Boolean(s.muted);

    return {
      sfx: muted ? 0 : master * sfx,
      music: muted ? 0 : master * music
    };
  }

  /* ---------------- audio context ---------------- */

  _ensureContext() {
    if (this._initialized && this._ctx && this._ctx.state !== 'closed') return this._ctx;
    const ctx = getSharedAudioContext();
    if (!ctx) return null;
    this._ctx = ctx;

    this._sfxBus = ctx.createGain();
    this._sfxBus.gain.value = 1;
    this._sfxBus.connect(ctx.destination);

    this._ambientGain = ctx.createGain();
    this._ambientGain.gain.value = 0;
    this._ambientGain.connect(ctx.destination);

    const len = Math.floor(ctx.sampleRate * 2);
    this._noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this._noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    this._initialized = true;
    this._startAmbient();
    return ctx;
  }

  _resume() {
    const ctx = this._ensureContext();
    if (ctx) resumeSharedAudioContext();
    return ctx;
  }

  _startAmbient() {
    const ctx = this._ctx;
    if (!ctx) return;

    // Subtle filtered ambient room tone (no harsh sawtooth buzz/drone)
    const street = ctx.createBufferSource();
    street.buffer = this._noiseBuffer;
    street.loop = true;
    const streetFilter = ctx.createBiquadFilter();
    streetFilter.type = 'lowpass';
    streetFilter.frequency.value = 340;
    const streetGain = ctx.createGain();
    streetGain.gain.value = 0.28;
    street.connect(streetFilter);
    streetFilter.connect(streetGain);
    streetGain.connect(this._ambientGain);
    street.start();

    this.syncVolumes();
  }

  syncVolumes() {
    if (!this._ctx || !this._ambientGain) return;
    const { music } = this._getVolumes();
    this._ambientGain.gain.setTargetAtTime(music * 0.08, this._ctx.currentTime, 0.15);
  }

  /* ---------------- sound helpers ---------------- */

  _noise(ctx, { when = 0, dur = 0.1, type = 'bandpass', freq = 800, q = 1, gain = 0.3, attack = 0.005, freqEnd = null }) {
    const t0 = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    if (freqEnd) filter.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this._sfxBus);
    src.onended = () => {
      try { src.disconnect(); } catch { /* ignore */ }
      try { filter.disconnect(); } catch { /* ignore */ }
      try { g.disconnect(); } catch { /* ignore */ }
    };
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + dur + 0.05);
  }

  _tone(ctx, { when = 0, dur = 0.1, freq = 880, freqEnd = null, type = 'sine', gain = 0.2 }) {
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, gain), t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this._sfxBus);
    osc.onended = () => {
      try { osc.disconnect(); } catch { /* ignore */ }
      try { g.disconnect(); } catch { /* ignore */ }
    };
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  playTone(type = 'click') {
    const { sfx } = this._getVolumes();
    if (sfx <= 0) return;
    const ctx = this._resume();
    if (!ctx || !this._noiseBuffer) return;

    const v = Math.min(1, sfx);

    switch (type) {
      case 'step':
        this._noise(ctx, { dur: 0.09, freq: 320 + Math.random() * 120, q: 0.9, gain: 0.55 * v, attack: 0.004 });
        this._noise(ctx, { dur: 0.05, freq: 1400, q: 1.2, gain: 0.12 * v, attack: 0.002 });
        break;
      case 'typing':
        for (let i = 0; i < 14; i++) {
          this._noise(ctx, {
            when: i * 0.07 + Math.random() * 0.04,
            dur: 0.03,
            freq: 2200 + Math.random() * 900,
            q: 2,
            gain: 0.22 * v,
            attack: 0.002
          });
        }
        break;
      case 'shower':
        this._noise(ctx, { dur: 1.4, type: 'bandpass', freq: 2200, q: 0.5, gain: 0.35 * v, attack: 0.15 });
        break;
      case 'flush':
        this._noise(ctx, { dur: 1.8, type: 'lowpass', freq: 1800, freqEnd: 300, q: 0.7, gain: 0.5 * v, attack: 0.2 });
        break;
      case 'fridge':
        this._noise(ctx, { dur: 0.12, type: 'lowpass', freq: 500, q: 0.8, gain: 0.6 * v, attack: 0.003 });
        this._noise(ctx, { when: 0.1, dur: 0.05, type: 'highpass', freq: 3000, q: 1, gain: 0.15 * v, attack: 0.002 });
        break;
      case 'fridgeOpen':
        // Soft rubber gasket suction release + gentle air sigh
        this._noise(ctx, { dur: 0.11, type: 'bandpass', freq: 620, freqEnd: 1180, q: 1.4, gain: 0.34 * v, attack: 0.008 });
        this._tone(ctx, { when: 0.015, dur: 0.09, freq: 165, freqEnd: 240, type: 'sine', gain: 0.09 * v });
        break;
      case 'fridgeClose':
        // Soft muffled pneumatic thud as the rubber seal compresses
        this._tone(ctx, { when: 0, dur: 0.14, freq: 135, freqEnd: 52, type: 'sine', gain: 0.24 * v });
        this._noise(ctx, { dur: 0.09, type: 'lowpass', freq: 420, q: 0.9, gain: 0.42 * v, attack: 0.004 });
        break;
      case 'door':
        this._noise(ctx, { dur: 0.18, type: 'lowpass', freq: 700, q: 0.8, gain: 0.7 * v, attack: 0.004 });
        this._tone(ctx, { when: 0.02, dur: 0.12, freq: 180, freqEnd: 120, type: 'triangle', gain: 0.18 * v });
        break;
      case 'cash':
        this._tone(ctx, { when: 0, dur: 0.09, freq: 784, type: 'triangle', gain: 0.22 * v });
        this._tone(ctx, { when: 0.08, dur: 0.14, freq: 1046, type: 'triangle', gain: 0.22 * v });
        break;
      default:
        this._tone(ctx, { dur: 0.09, freq: 880, freqEnd: 760, type: 'sine', gain: 0.22 * v });
        break;
    }
  }

  /* ---------------- mount / unmount ---------------- */

  mount() {
    this.unmount();
    ausbildungSystem.ensure();
    this._mountButton();

    this._unlockHandler = () => this._resume();
    ['pointerup', 'touchend', 'click', 'keydown'].forEach((ev) =>
      window.addEventListener(ev, this._unlockHandler, { passive: true })
    );

    this._unsubs.push(
      eventBus.on('laptop:open', () => this.playTone('typing')),
      eventBus.on('interaction:trigger', (t) => {
        if (!t) return;
        if (t.id === 'laptop' || t.id === 'fridge') return;
        const map = { shower: 'shower', sink: 'shower', toilet: 'flush', door: 'door' };
        this.playTone(map[t.id] || 'click');
      }),
      eventBus.on('settings:changed', () => this.syncVolumes()),
      eventBus.on('phone:badge', () => this._updateBadge()),
      eventBus.on('phone:tabUnlocked', () => {
        this._updateBadge();
        if (this._phoneShell) this._renderPhone();
      }),
      eventBus.on('hud:refresh', () => {
        this._updateBadge();
        if (this._phoneShell && this._phoneShell.classList.contains('open') && !this._phoneShell.matches(':active')) {
          this._renderPhone();
        }
      })
    );

    this._updateBadge();
    this._resume();
  }

  _mountButton() {
    injectGtaPhoneStyles();
    const btn = document.createElement('button');
    btn.id = 'azubi-phone-btn';
    btn.type = 'button';
    btn.dir = 'rtl';
    btn.innerHTML = `
      <span>📱 الهاتف</span>
      <span id="azubi-phone-badge" style="
        display: none; min-width: 18px; height: 18px; padding: 0 5px;
        border-radius: 999px; background: #ef4444; color: #fff;
        font-size: 0.68rem; font-weight: 800; align-items: center; justify-content: center;
      ">0</span>
    `;
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.playTone('click');
      if (this._phoneShell) this.closeModal();
      else this.openModal();
    });
    document.body.appendChild(btn);
    this._phoneBtn = btn;
    this._badgeEl = btn.querySelector('#azubi-phone-badge');
  }

  _updateBadge() {
    if (!this._badgeEl) return;
    const career = ausbildungSystem.ensure();
    const crisisUrgent = (career.warnings || 0) >= 3 ? 1 : 0;
    const ihkReady = isOfficialIHKUnlocked() ? 1 : 0;
    const useSocial = isFeatureEnabled('socialGraphSystem');
    const socialUnread = useSocial ? socialGraphSystem.getUnreadCount() : 0;
    const suretyState = useSocial ? socialGraphSystem.getSuretyState?.() : null;
    const suretyUrgent = suretyState?.active && (suretyState.active.status === 'offered' || suretyState.active.status === 'active') ? 1 : 0;
    const count = ausbildungSystem.getUnreadCount() + socialUnread + crisisUrgent + ihkReady + suretyUrgent;
    if (count > 0) {
      this._badgeEl.textContent = crisisUrgent ? '!' : String(count);
      this._badgeEl.style.display = 'inline-flex';
    } else {
      this._badgeEl.style.display = 'none';
    }
  }

  /* ---------------- GTA V Corner Floating Smartphone ---------------- */

  openModal(tab = null) {
    if (tab) {
      if (isPhoneTabUnlocked(tab)) {
        this._activeTab = tab;
      } else {
        eventBus.emit('ui:toast', TAB_UNLOCK_HINTS[tab] || '🔒 هذا التبويب يُفتح مع تقدّم الأيام.');
        this._activeTab = 'messages';
      }
    }
    if (!isPhoneTabUnlocked(this._activeTab)) {
      this._activeTab = 'messages';
    }
    clearTimeout(this._closeTimer);
    this._closeTimer = null;
    if (this._phoneShell) {
      this._phoneShell.classList.add('open');
      this._renderPhone();
      return;
    }
    document.getElementById('azubi-gta-phone')?.remove();

    injectGtaPhoneStyles();
    const shell = document.createElement('div');
    shell.className = 'gtap-shell';
    shell.id = 'azubi-gta-phone';
    shell.dir = 'rtl';
    shell.addEventListener('pointerdown', (e) => e.stopPropagation());
    shell.addEventListener('pointermove', (e) => e.stopPropagation());

    document.body.appendChild(shell);
    this._phoneShell = shell;
    this._renderPhone();
    requestAnimationFrame(() => {
      if (this._phoneShell === shell) shell.classList.add('open');
    });
  }

  _renderPhone() {
    if (!this._phoneShell) return;

    const career = ausbildungSystem.ensure();
    const sched = ausbildungSystem.getTodaySchedule();
    const rank = ausbildungSystem.getRankInfo();
    const bills = ausbildungSystem.getMonthlyBillSummary();
    const money = Number(gameState.state.player?.money ?? 850);
    const moneyStr = money.toFixed(2).replace('.00', '');
    const unreadMsgs = career.messages.filter((m) => !m.answered).length;
    const reportDone = ausbildungSystem.isBerichtsheftDoneThisWeek();
    const inCrisis = (career.warnings || 0) >= 3;
    const ihkUnlocked = isOfficialIHKUnlocked();

    const overdueBillsList = germanEconomySystem.getOverdueBills();
    const activeBillsList = germanEconomySystem.getActiveBills();
    const curSchufa = germanEconomySystem.getSchufa();
    const schufaInfo = germanEconomySystem.getSchufaRating(curSchufa);
    const neighborRep = germanEconomySystem.getNeighborReputation();
    const neighborInfo = germanEconomySystem.getNeighborRating(neighborRep);

    const useSocial = isFeatureEnabled('socialGraphSystem');
    const useSeason = isFeatureEnabled('seasonAndCalendarSystem');
    const useEconomyPulse = isFeatureEnabled('dynamicEconomyPulseSystem');
    const useCareerPath = isFeatureEnabled('careerPathSystem');
    const useCompass = isFeatureEnabled('lifeCompassSystem');
    const useMemory = isFeatureEnabled('worldMemorySystem');
    const useInnerLife = isFeatureEnabled('innerLifeSystem');
    const useNpcLife = isFeatureEnabled('npcLifeLoopSystem');
    const useOpp = isFeatureEnabled('opportunityWindowSystem');

    const socialUnread = useSocial ? socialGraphSystem.getUnreadCount() : 0;
    const totalUnreadMsgs = unreadMsgs + socialUnread;
    const suretySnap = useSocial
      ? (socialGraphSystem.getSuretyState?.() || { active: null, history: [] })
      : { active: null, history: [] };
    const hasSuretyAlert = Boolean(suretySnap.active && (suretySnap.active.status === 'offered' || suretySnap.active.status === 'active'));

    if (!useSocial) {
      this._messagesMode = 'alerts';
      this._activeChatActorId = null;
    }

    const unlockedSet = new Set(getUnlockedPhoneTabs(sched.day));
    if (!unlockedSet.has(this._activeTab) || (!useCompass && this._activeTab === 'compass')) {
      this._activeTab = 'messages';
    }
    const isSundayFallback = Boolean(sched.isWeekend && sched.weekday === 0);
    const rhythm = useSeason
      ? (seasonAndCalendarSystem.getWeeklyRhythmInfo?.(sched.day) || { isSunday: false, isFriday: false, badgeAr: '', hintAr: '' })
      : {
          isSunday: isSundayFallback,
          isFriday: sched.isFriday,
          badgeAr: isSundayFallback ? '☀️ عطلة الأحد (Sonntagsruhe)' : '',
          hintAr: isSundayFallback ? 'المحلات الكبرى مغلقة — وقت مناسب للراحة والشاي' : ''
        };
    const day1Obj = ausbildungSystem.getDay1Objective?.() || null;

    const tabs = [
      { id: 'career', icon: '🎓', label: 'المسار', dot: unlockedSet.has('career') && (!reportDone || inCrisis || ihkUnlocked), locked: !unlockedSet.has('career') },
      { id: 'budget', icon: '🏦', label: 'Sparkasse', dot: unlockedSet.has('budget') && (overdueBillsList.length > 0 || hasSuretyAlert || (activeBillsList.length > 0 && bills.daysUntilPayday <= 2)), locked: !unlockedSet.has('budget') },
      { id: 'shop', icon: '🛒', label: 'المتجر', dot: false, locked: !unlockedSet.has('shop') },
      ...(useCompass ? [{ id: 'compass', icon: '🧭', label: 'بوصلة', dot: false, locked: !unlockedSet.has('compass') }] : []),
      { id: 'messages', icon: '💬', label: totalUnreadMsgs ? `رسائل ${totalUnreadMsgs}` : 'الرسائل', dot: totalUnreadMsgs > 0, locked: false }
    ];

    let bodyHtml = '';

    if (this._activeTab === 'career') {
      const trustColor = rank.trust >= 65 ? '#4ade80' : rank.trust >= 40 ? '#fbbf24' : '#f87171';
      const weekNum = ausbildungSystem.getCurrentWeek();
      const canFreelanceNow = ausbildungSystem.hasUpgrade('thinkpad') || sched.isWeekend;
      const doneFreelanceToday = career.lastFreelanceDay === sched.day;

      const crisisHtml = inCrisis
        ? `
          <div style="background:rgba(127,29,29,0.5); border:1.5px solid #ef4444; border-radius:10px; padding:8px; margin-bottom:7px;">
            <div style="font-weight:900; color:#fecaca; font-size:0.76rem; margin-bottom:4px;">🚨 Abmahnung 3/3 — عقدك بخطر!</div>
            <button data-act="crisisRescue" style="width:100%; padding:7px; border-radius:8px; border:none; cursor:pointer; background:#dc2626; color:#fff; font-weight:800; font-size:0.74rem;">
              ⚡ دخول جلسة الإنقاذ الآن
            </button>
          </div>
        `
        : '';

      let ihkHtml = '';
      if (career.ihkPassed) {
        ihkHtml = `
          <div style="background:rgba(20,83,45,0.3); border:1px solid rgba(250,204,21,0.55); border-radius:10px; padding:7px; margin-bottom:7px; display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <div style="font-size:0.71rem;">
              <strong style="color:#fde68a;">🏆 خريج IHK (${career.ihkGrade || '1,7'})</strong><br>
              <span style="color:#bbf7d0;">راتب: ${rank.monthlySalary} €/شهر</span>
            </div>
            <button data-act="viewCert" style="padding:5px 8px; border-radius:7px; border:none; cursor:pointer; background:#eab308; color:#1e293b; font-weight:800; font-size:0.7rem;">📜 الشهادة</button>
          </div>
        `;
      } else if (ihkUnlocked) {
        ihkHtml = `
          <button data-act="ihkOfficial" style="width:100%; margin-bottom:7px; padding:8px; border-radius:9px; border:none; cursor:pointer; background:linear-gradient(135deg,#facc15,#eab308); color:#1e293b; font-weight:900; font-size:0.75rem;">
            🏆 بدء امتحان IHK الرسمي (2400 €/شهر)
          </button>
        `;
      } else {
        const mPct = Math.min(100, Math.round((rank.monthCount / IHK_REQ_MONTH) * 100));
        const xPct = Math.min(100, Math.round((rank.xp / IHK_REQ_XP) * 100));
        ihkHtml = `
          <div style="background:#162032; border:1px solid #334155; border-radius:9px; padding:7px; margin-bottom:7px;">
            <div style="display:flex; justify-content:space-between; font-size:0.69rem; margin-bottom:4px;">
              <strong style="color:#fde68a;">🎓 هدف IHK</strong>
              <span style="color:#94a3b8;">شهر ${rank.monthCount}/${IHK_REQ_MONTH} · ${rank.xp}/${IHK_REQ_XP} XP</span>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:5px; margin-bottom:6px;">
              <div style="height:5px; background:#0f172a; border-radius:999px; overflow:hidden;"><div style="width:${mPct}%; height:100%; background:#38bdf8;"></div></div>
              <div style="height:5px; background:#0f172a; border-radius:999px; overflow:hidden;"><div style="width:${xPct}%; height:100%; background:#4ade80;"></div></div>
            </div>
            <button data-act="ihkPractice" style="width:100%; padding:6px; border-radius:7px; border:1px solid rgba(250,204,21,0.4); background:rgba(250,204,21,0.12); color:#fde68a; font-weight:800; font-size:0.7rem; cursor:pointer;">
              🧪 امتحان IHK التجريبي (+20 XP)
            </button>
          </div>
        `;
      }

      const ecoHead = useEconomyPulse
        ? dynamicEconomyPulseSystem.getEconomyHeadline()
        : { bg: 'rgba(15,23,42,0.55)', border: 'rgba(148,163,184,0.2)', color: '#cbd5e1', pillText: 'مستقر', freelanceMultiplier: 1.0, freelanceDeltaPct: 0, utilitiesDeltaPct: 0 };
      const activePathMeta = useCareerPath
        ? careerPathSystem.getActivePathMeta()
        : {
            id: 'ausbildung',
            titleAr: 'Ausbildung',
            icon: '🎓',
            badgeAr: 'مسار التدريب',
            color: '#38bdf8',
            bg: 'rgba(56,189,248,0.16)',
            border: 'rgba(56,189,248,0.38)'
          };
      const foundationStage = useCareerPath
        ? careerPathSystem.getFoundationStage()
        : { labelAr: 'الأساس', progressPct: 0 };
      const pathActions = useCareerPath ? careerPathSystem.getAvailableActions() : [];
      const branchStatuses = useCareerPath ? careerPathSystem.getBranchStatuses() : [];
      const marketFeel = useCareerPath
        ? (careerPathSystem.getMarketFeelSnapshot?.() || { isFreelance: false, isUniversity: false, multiplierLabel: '×1.00', multiplier: 1.0 })
        : { isFreelance: false, isUniversity: false, multiplierLabel: '×1.00', multiplier: 1.0 };
      const isStudio = useCareerPath && activePathMeta.id === 'studio';
      const studioSnap = isStudio ? careerPathSystem.getStudioFinanceSnapshot() : null;
      const sideFreelancePay = Math.round((ausbildungSystem.hasUpgrade('thinkpad') ? 54 : 38) * Math.min(1.25, ecoHead.freelanceMultiplier || 1));

      const pulsePillHtml = useEconomyPulse ? `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; background:${ecoHead.bg}; border:1px solid ${ecoHead.border}; border-radius:9px; padding:5px 8px; margin-bottom:7px;">
          <div style="font-size:0.65rem; font-weight:800; color:${ecoHead.color};">نبض السوق والحي: ${ecoHead.pillText}</div>
          <div style="font-size:0.59rem; color:#e2e8f0; white-space:nowrap; direction:ltr;">${marketFeel.isFreelance ? `Gig/IT ${marketFeel.multiplierLabel}` : ecoHead.freelanceDeltaPct > 0 ? `+${ecoHead.freelanceDeltaPct}%` : ecoHead.freelanceDeltaPct < 0 ? `${ecoHead.freelanceDeltaPct}%` : ecoHead.utilitiesDeltaPct > 0 ? `+${ecoHead.utilitiesDeltaPct}% مصاريف` : 'متوازن'}</div>
        </div>
        ${marketFeel.isUniversity ? `<div style="background:rgba(59,130,246,0.14); border:1px solid rgba(96,165,250,0.4); border-radius:8px; padding:4px 8px; margin-bottom:7px; font-size:0.6rem; color:#bfdbfe; font-weight:700;">🏛️ مسار الجامعة يسرّع فك رموز الرسائل الألمانية الرسمية يومياً!</div>` : ''}
      ` : '';

      const studioSnapHtml = studioSnap
        ? `
          <div style="background:rgba(192,132,252,0.12); border:1px solid rgba(192,132,252,0.4); border-radius:9px; padding:6px 8px; margin-bottom:7px; display:flex; justify-content:space-between; align-items:center; font-size:0.66rem;">
            <span style="color:#e9d5ff; font-weight:800;">🏢 عملاء دائمون: ${studioSnap.retainers}</span>
            <span style="color:${studioSnap.net >= 0 ? '#4ade80' : '#f87171'}; font-weight:800; direction:ltr;">${studioSnap.net >= 0 ? '+' : ''}${studioSnap.net} €/دورة</span>
          </div>
        `
        : '';

      const actionsHtml = pathActions.map((act) => {
        const payLabel = act.computedPay > 0
          ? `+${act.computedPay} €`
          : act.computedPay < 0
            ? `${act.computedPay} €`
            : `+${act.xp} XP`;
        const canPress = !act.doneToday;
        return `
          <button data-path-act="${act.id}" ${canPress ? '' : 'disabled'} style="width:100%; text-align:right; padding:6px 8px; border-radius:8px; border:1px solid ${canPress ? 'rgba(56,189,248,0.3)' : '#334155'}; background:${canPress ? '#0f172a' : '#1e293b'}; color:${canPress ? '#f8fafc' : '#64748b'}; cursor:${canPress ? 'pointer' : 'default'}; display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <div style="min-width:0;">
              <div style="font-size:0.69rem; font-weight:800;">${act.icon} ${act.titleAr}${act.tightNote ? `<span style="color:#fbbf24; font-size:0.57rem;">${act.tightNote}</span>` : ''}</div>
              <div style="font-size:0.58rem; color:#94a3b8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${act.descAr}</div>
            </div>
            <span style="font-size:0.64rem; font-weight:900; color:${act.doneToday ? '#64748b' : act.computedPay < 0 ? '#fca5a5' : '#4ade80'}; white-space:nowrap; direction:ltr;">
              ${act.doneToday ? '✓ تم' : payLabel}
            </span>
          </button>
        `;
      }).join('');

      const branchesHtml = branchStatuses.map((b) => {
        const statusBadge = b.active
          ? `<span style="font-size:0.58rem; background:${b.bg}; color:${b.color}; padding:2px 6px; border-radius:999px; font-weight:800;">✓ نشط</span>`
          : b.unlocked
            ? `<button data-select-path="${b.id}" style="padding:3px 8px; border-radius:6px; border:1px solid ${b.border}; background:${b.bg}; color:${b.color}; font-size:0.6rem; font-weight:800; cursor:pointer; white-space:nowrap;">اختيار</button>`
            : `<span style="font-size:0.58rem; color:#64748b; white-space:nowrap;">🔒 مغلق</span>`;

        return `
          <div style="background:#0f172a; border:1px solid ${b.active ? b.border : b.unlocked ? 'rgba(148,163,184,0.32)' : '#1e293b'}; border-radius:8px; padding:6px 7px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
              <div style="font-size:0.68rem; font-weight:800; color:${b.unlocked ? '#f1f5f9' : '#94a3b8'};">${b.icon} ${b.titleAr}</div>
              ${statusBadge}
            </div>
            <div style="font-size:0.58rem; color:${b.unlocked ? '#cbd5e1' : '#64748b'}; margin-top:2px; line-height:1.3;">${b.hintAr}</div>
          </div>
        `;
      }).join('');

      bodyHtml = `
        ${crisisHtml}
        ${pulsePillHtml}

        <div style="background:rgba(2,6,23,0.52); border:1px solid ${activePathMeta.border}; border-radius:10px; padding:8px; margin-bottom:7px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <div style="font-size:0.61rem; color:#94a3b8;">📅 ${sched.dayNameAr} · ${timeSystem.getFormattedDate()} (أسبوع ${weekNum})</div>
            <span style="font-size:0.57rem; background:${activePathMeta.bg}; color:${activePathMeta.color}; padding:1px 6px; border-radius:999px; font-weight:800;">${activePathMeta.badgeAr}</span>
          </div>
          <div style="font-weight:900; font-size:0.78rem; color:${activePathMeta.color}; margin-top:2px;">${activePathMeta.icon} ${activePathMeta.titleAr}</div>
          <div style="font-size:0.61rem; color:#cbd5e1; margin-top:1px;">${activePathMeta.id === 'ausbildung' ? foundationStage.labelAr : sched.labelAr}</div>
        </div>

        <div style="background:#162032; border:1px solid #334155; border-radius:10px; padding:8px; margin-bottom:7px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px; font-size:0.74rem;">
            <strong>${rank.titleAr}</strong>
            <span style="color:#4ade80; font-weight:800;">${rank.monthlySalary} €</span>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:0.68rem; color:#cbd5e1; margin-bottom:3px;">
            <span>ثقة TechNova IT</span><strong style="color:${trustColor};">${rank.trust}%</strong>
          </div>
          <div style="height:5px; background:#0f172a; border-radius:999px; overflow:hidden; margin-bottom:7px;">
            <div style="width:${rank.trust}%; height:100%; background:${trustColor};"></div>
          </div>
          <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:4px; text-align:center;">
            <div style="background:#0f172a; border-radius:6px; padding:4px;">
              <div style="color:#38bdf8; font-weight:800; font-size:0.76rem;">${rank.xp}</div>
              <div style="color:#94a3b8; font-size:0.6rem;">XP</div>
            </div>
            <div style="background:#0f172a; border-radius:6px; padding:4px;">
              <div style="color:${rank.warnings > 0 ? '#f87171' : '#4ade80'}; font-weight:800; font-size:0.76rem;">${rank.warnings}/3</div>
              <div style="color:#94a3b8; font-size:0.6rem;">إنذارات</div>
            </div>
            <div style="background:#0f172a; border-radius:6px; padding:4px;">
              <div style="color:#fbbf24; font-weight:800; font-size:0.76rem;">${career.totalShifts}</div>
              <div style="color:#94a3b8; font-size:0.6rem;">أيام</div>
            </div>
          </div>
        </div>

        ${studioSnapHtml}
        ${ihkHtml}

        <div style="display:flex; flex-direction:column; gap:5px; margin-bottom:7px;">
          <button data-act="berichtsheft" ${reportDone ? 'disabled' : ''} style="width:100%; padding:7px; border-radius:8px; border:none; cursor:${reportDone ? 'default' : 'pointer'}; background:${reportDone ? '#1e293b' : 'linear-gradient(135deg,#22c55e,#15803d)'}; color:${reportDone ? '#94a3b8' : '#022c22'}; font-weight:800; font-size:0.72rem;">
            ${reportDone ? '✅ تم تسليم Berichtsheft للأسبوع' : '📝 تسليم Berichtsheft (+6 ثقة · +18 XP)'}
          </button>
          <button data-act="freelance" ${(!canFreelanceNow || doneFreelanceToday) ? 'disabled' : ''} style="width:100%; padding:7px; border-radius:8px; border:1px solid rgba(56,189,248,0.35); cursor:${(!canFreelanceNow || doneFreelanceToday) ? 'default' : 'pointer'}; background:${(!canFreelanceNow || doneFreelanceToday) ? '#1e293b' : 'rgba(2,132,199,0.28)'}; color:${(!canFreelanceNow || doneFreelanceToday) ? '#94a3b8' : '#e0f2fe'}; font-weight:800; font-size:0.71rem;">
            ${doneFreelanceToday ? '✓ أنجزت Freelance اليوم' : canFreelanceNow ? `💻 Freelance سريع (+${sideFreelancePay} €)` : '🔒 Freelance بالعطلة أو عبر اللابتوب'}
          </button>
        </div>

        ${useCareerPath && actionsHtml ? `
        <div style="background:#162032; border:1px solid #334155; border-radius:10px; padding:7px; margin-bottom:7px;">
          <div style="font-size:0.68rem; font-weight:900; color:#7dd3fc; margin-bottom:5px;">⚡ مهام وعقود المسار الحالي</div>
          <div style="display:flex; flex-direction:column; gap:4px;">${actionsHtml}</div>
        </div>` : ''}

        ${useCareerPath && branchesHtml ? `
        <div style="background:#162032; border:1px solid #334155; border-radius:10px; padding:7px;">
          <div style="font-size:0.68rem; font-weight:900; color:#fde68a; margin-bottom:5px;">🧭 مسارات التطور المفتوحة</div>
          <div style="display:flex; flex-direction:column; gap:5px;">${branchesHtml}</div>
        </div>` : ''}
      `;
    } else if (this._activeTab === 'budget') {
      const meals = getFridgeMeals();
      const pfandCount = getPfandCount();
      const pfandVal = (pfandCount * 0.25).toFixed(2).replace('.', ',');
      const activeBills = germanEconomySystem.getActiveBills();

      const billsCardsHtml = activeBills.length > 0
        ? activeBills
            .map((b) => {
              const totalDue = b.amount + (b.lateFee || 0);
              const isOverdue = b.mahnstufe > 0;
              const canAfford = money >= totalDue;
              const statusColor = b.mahnstufe === 3 ? '#ef4444' : b.mahnstufe === 2 ? '#dc2626' : b.mahnstufe === 1 ? '#f59e0b' : '#38bdf8';
              const statusText = b.mahnstufe === 3
                ? '⛔ Abmahnung vom Vermieter'
                : b.mahnstufe === 2
                  ? `🚨 2. Mahnung (+${Number(b.lateFee || 0).toFixed(2)} €)`
                  : b.mahnstufe === 1
                    ? `⚠️ 1. Mahnung (+${Number(b.lateFee || 0).toFixed(2)} €)`
                    : `استحقاق: يوم ${b.dueDay}`;

              return `
                <div style="background:#0f172a; border:1px solid ${statusColor}; border-radius:8px; padding:7px 8px; margin-bottom:5px;">
                  <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
                    <div>
                      <div style="font-weight:800; font-size:0.73rem; color:#f8fafc;">${b.category === 'rent' ? '🏠' : b.category === 'gez' ? '📺' : b.category === 'ticket' ? '🎫' : b.category === 'legacy' ? '📌' : '⚡'} ${b.titleAr}</div>
                      <div style="font-size:0.63rem; color:#94a3b8;" dir="ltr">${b.titleDe}</div>
                      <div style="font-size:0.64rem; font-weight:800; color:${statusColor}; margin-top:2px;">${statusText}</div>
                    </div>
                    <div style="text-align:left; white-space:nowrap;">
                      <div style="font-weight:900; font-size:0.86rem; color:#f8fafc;">${totalDue.toFixed(2)} €</div>
                      ${b.lateFee > 0 ? `<div style="font-size:0.59rem; color:#ef4444;">(غرامة +${b.lateFee.toFixed(2)}€)</div>` : ''}
                    </div>
                  </div>
                  <button type="button" data-pay-bill="${b.id}" ${canAfford ? '' : 'disabled'} style="
                    margin-top:5px; width:100%; border:none; border-radius:6px; padding:6px;
                    font-size:0.71rem; font-weight:800; cursor:${canAfford ? 'pointer' : 'default'};
                    background:${canAfford ? 'linear-gradient(135deg, #16a34a, #15803d)' : '#334155'};
                    color:#ffffff;
                  ">
                    ${canAfford ? `💳 SEPA Überweisung (${totalDue.toFixed(2)} € دفع الآن)` : `💸 الرصيد لا يكفي (${totalDue.toFixed(2)} €)`}
                  </button>
                </div>
              `;
            })
            .join('')
        : `<div style="background:rgba(20,83,45,0.2); border:1px solid rgba(74,222,128,0.35); border-radius:8px; padding:8px; text-align:center; font-size:0.72rem; color:#86efac; font-weight:700;">
            ✅ جميع الفواتير مسددة بالكامل! سجل ائتماني ممتاز لدى SCHUFA.
          </div>`;

      const txHtml = (career.transactions || [])
        .map((tx) => {
          const pos = tx.amount >= 0;
          return `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:5px 6px; background:#0f172a; border-radius:6px; font-size:0.69rem; gap:6px;">
              <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;"><span style="color:#64748b;">[ي${tx.day}]</span> ${tx.title}</span>
              <strong style="color:${pos ? '#4ade80' : '#f87171'}; direction:ltr; white-space:nowrap;">${pos ? '+' : ''}${tx.amount} €</strong>
            </div>
          `;
        })
        .join('');

      const ecoHead = useEconomyPulse
        ? dynamicEconomyPulseSystem.getEconomyHeadline()
        : null;
      const housingCardHtml = useEconomyPulse ? (() => {
        const rentSnap = dynamicEconomyPulseSystem.getRentMarketSnapshot();
        const vbTagHtml = rentSnap.vitaminBApplied
          ? `<div style="font-size:0.57rem; color:#4ade80; font-weight:800; margin-bottom:3px;">🤝 توصية Vitamin B نشطة: ${rentSnap.vitaminBDiscount > 0 ? `خصم ${rentSnap.vitaminBDiscount} € تأمين` : ''}${rentSnap.vitaminBDiscount > 0 && rentSnap.vitaminBSchufaEase > 0 ? ' · ' : ''}${rentSnap.vitaminBSchufaEase > 0 ? `تسهيل SCHUFA -${rentSnap.vitaminBSchufaEase}` : ''}</div>`
          : '';
        return `
        <div style="background:${rentSnap.alreadyUpgraded ? 'rgba(20,83,45,0.22)' : '#162032'}; border:1px solid ${rentSnap.alreadyUpgraded ? 'rgba(74,222,128,0.45)' : 'rgba(192,132,252,0.4)'}; border-radius:10px; padding:8px; margin-bottom:7px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:3px;">
            <strong style="font-size:0.71rem; color:${rentSnap.alreadyUpgraded ? '#86efac' : '#e9d5ff'};">${rentSnap.currentIcon} ${rentSnap.alreadyUpgraded ? '2-Zimmer Altbau' : 'ترقية السكن: 2-Zimmer Altbau'}</strong>
            <span style="font-size:0.61rem; color:#cbd5e1; direction:ltr;">${rentSnap.alreadyUpgraded ? `${rentSnap.currentRent} €/دورة` : `إيجار ${rentSnap.altbauRentIfSignedNow} €`}</span>
          </div>
          ${vbTagHtml}
          <div style="font-size:0.6rem; color:#94a3b8; line-height:1.35; margin-bottom:${rentSnap.alreadyUpgraded ? '0' : '5px'};">
            ${rentSnap.hintAr}${rentSnap.alreadyUpgraded ? '' : ` · تأمين: ${rentSnap.altbauDeposit} € · SCHUFA ≥ ${rentSnap.altbauMinSchufa}`}
          </div>
          ${rentSnap.alreadyUpgraded ? '' : `
            <button type="button" data-act="upgradeHousing" ${rentSnap.canUpgrade ? '' : 'disabled'} style="width:100%; border:none; border-radius:7px; padding:6px; font-size:0.68rem; font-weight:800; cursor:${rentSnap.canUpgrade ? 'pointer' : 'default'}; background:${rentSnap.canUpgrade ? 'linear-gradient(135deg,#9333ea,#6366f1)' : '#334155'}; color:${rentSnap.canUpgrade ? '#ffffff' : '#94a3b8'};">
              ${rentSnap.canUpgrade ? `🔑 توقيع عقد 2-Zimmer Altbau (-${rentSnap.altbauDeposit} € تأمين)` : '🔒 غير متاح حالياً'}
            </button>
          `}
        </div>
      `;
      })() : '';

      const sAct = suretySnap.active;
      const curDayNow = Math.max(1, Math.floor(Number(gameState.state.time?.day) || 1));
      const suretyBannerHtml = sAct && sAct.status === 'offered'
        ? `
          <div style="background:rgba(16,185,129,0.16); border:1.5px solid #34d399; border-radius:10px; padding:7px 8px; margin-bottom:7px;">
            <div style="font-size:0.7rem; font-weight:900; color:#a7f3d0;">🤝 كفالة عاجلة من ${sAct.actorName}</div>
            <div style="font-size:0.59rem; color:#e2e8f0; margin:2px 0 5px; line-height:1.32;">يغطّي <strong>${Number(sAct.amountCovered || 0).toFixed(0)} €</strong>${sAct.waivedFee > 0 ? ` ويُلغي غرامة ${Number(sAct.waivedFee || 0).toFixed(2)} €` : ''} عن «${sAct.billTitleAr}». سداد خلال 4 أيام!</div>
            <div style="display:flex; gap:5px;">
              <button type="button" data-act="acceptSurety" style="flex:1; border:none; border-radius:6px; padding:5px; background:#16a34a; color:#fff; font-size:0.65rem; font-weight:800; cursor:pointer;">✓ قبول الكفالة</button>
              <button type="button" data-act="declineSurety" style="padding:5px 8px; border:1px solid #475569; border-radius:6px; background:#1e293b; color:#cbd5e1; font-size:0.62rem; font-weight:700; cursor:pointer;">رفض</button>
            </div>
          </div>
        `
        : sAct && sAct.status === 'active'
          ? `
          <div style="background:rgba(245,158,11,0.16); border:1.5px solid #fbbf24; border-radius:10px; padding:7px 8px; margin-bottom:7px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:5px;">
              <strong style="font-size:0.69rem; color:#fde68a;">⏳ سداد كفالة ${sAct.actorName}</strong>
              <span style="font-size:0.58rem; color:#fca5a5; font-weight:800;">باقي ${Math.max(0, (Number(sAct.dueDay) || curDayNow) - curDayNow)} يوم</span>
            </div>
            <div style="font-size:0.58rem; color:#e2e8f0; margin:2px 0 5px;">تأخير السداد يكسر الثقة بشدة ويشوّه السمعة في الحي!</div>
            <button type="button" data-act="repaySurety" ${money >= Number(sAct.amountCovered || 0) ? '' : 'disabled'} style="width:100%; border:none; border-radius:6px; padding:5px; background:${money >= Number(sAct.amountCovered || 0) ? 'linear-gradient(135deg,#f59e0b,#d97706)' : '#334155'}; color:${money >= Number(sAct.amountCovered || 0) ? '#0f172a' : '#94a3b8'}; font-size:0.66rem; font-weight:900; cursor:${money >= Number(sAct.amountCovered || 0) ? 'pointer' : 'default'};">
              💸 ردّ الكفالة الآن (${Number(sAct.amountCovered || 0).toFixed(0)} €)
            </button>
          </div>
        `
          : '';

      bodyHtml = `
        ${suretyBannerHtml}
        <!-- Sparkasse Girokonto Header -->
        <div style="background:linear-gradient(135deg, rgba(220,38,38,0.18) 0%, rgba(15,23,42,0.95) 100%); border:1px solid rgba(239,68,68,0.45); border-radius:11px; padding:9px; margin-bottom:7px;">
          <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid rgba(148,163,184,0.18); padding-bottom:5px; margin-bottom:6px;">
            <div>
              <span style="font-size:0.75rem; font-weight:900; color:#f87171;">🏦 Berliner Sparkasse</span>
              <div style="font-size:0.6rem; color:#cbd5e1;" dir="ltr">IBAN: DE89 1005 0000 1234 5678 00</div>
            </div>
            <span style="font-size:0.64rem; background:rgba(2,6,23,0.7); padding:2px 7px; border-radius:6px; color:#94a3b8;">Girokonto</span>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:flex-end;">
            <div>
              <div style="font-size:0.63rem; color:#94a3b8;">الرصيد المتاح</div>
              <div style="font-size:1.22rem; font-weight:900; color:#4ade80; direction:ltr; text-align:right;">${moneyStr} €</div>
            </div>
            <div style="text-align:left;">
              <div style="font-size:0.61rem; color:#94a3b8;">الراتب القادم</div>
              <div style="font-size:0.78rem; font-weight:800; color:#fbbf24;">بعد ${bills.daysUntilPayday} يوم (+${bills.salary} €)</div>
            </div>
          </div>
        </div>

        ${ecoHead ? `<!-- Market Pulse Pill -->
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; background:${ecoHead.bg}; border:1px solid ${ecoHead.border}; border-radius:9px; padding:5px 8px; margin-bottom:7px;">
          <div style="font-size:0.64rem; font-weight:800; color:${ecoHead.color};">نبض السوق والحي: ${ecoHead.pillText}</div>
          <div style="font-size:0.58rem; color:#e2e8f0;">${String(ecoHead?.summaryAr || '').split('،')[0]}</div>
        </div>` : ''}

        ${housingCardHtml}

        <!-- SCHUFA Credit Score Widget -->
        <div style="background:#162032; border:1px solid rgba(56,189,248,0.3); border-radius:10px; padding:8px; margin-bottom:7px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <strong style="font-size:0.72rem; color:#e2e8f0;">📊 تقييم SCHUFA الائتماني</strong>
            <span style="background:${schufaInfo.bg}; color:${schufaInfo.color}; font-weight:900; font-size:0.66rem; padding:2px 7px; border-radius:6px;">
              ${schufaInfo.badge} (${curSchufa}/100)
            </span>
          </div>
          <div style="height:6px; background:#0f172a; border-radius:999px; overflow:hidden; margin-bottom:5px;">
            <div style="width:${curSchufa}%; height:100%; background:linear-gradient(90deg, #ef4444 0%, #fbbf24 50%, #22c55e 100%);"></div>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:0.62rem; color:#94a3b8;">
            <span>${schufaInfo.descAr}</span>
          </div>
          <div style="margin-top:5px; padding-top:4px; border-top:1px solid rgba(148,163,184,0.15); display:flex; justify-content:space-between; font-size:0.63rem;">
            <span style="color:#cbd5e1;">سمعة الجيران (Ruhezeit):</span>
            <strong style="color:${neighborInfo.color};">${neighborInfo.badge} (${neighborRep}/100)</strong>
          </div>
        </div>

        <!-- Bills & SEPA Überweisung -->
        <div style="margin-bottom:7px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <span style="font-size:0.68rem; font-weight:800; color:#cbd5e1;">📋 الفواتير والالتزامات المستحقة (${activeBills.length})</span>
            ${overdueBillsList.length > 0 ? `<span style="font-size:0.61rem; color:#f87171; font-weight:800;">⚠️ ${overdueBillsList.length} متأخرة</span>` : ''}
          </div>
          ${billsCardsHtml}
        </div>

        <!-- Fridge & Pfand quick stats -->
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:5px; margin-bottom:7px;">
          <div style="background:#162032; border:1px solid #334155; border-radius:8px; padding:6px; font-size:0.69rem;">
            <div style="color:#94a3b8; font-size:0.62rem;">🧊 وجبات الثلاجة</div>
            <strong style="color:${meals > 0 ? '#4ade80' : '#f87171'};">${meals} وجبات</strong>
          </div>
          <div style="background:#162032; border:1px solid #334155; border-radius:8px; padding:6px; font-size:0.69rem;">
            <div style="color:#94a3b8; font-size:0.62rem;">♻️ قناني Pfand</div>
            <strong style="color:#fbbf24;">${pfandCount} 🍾 (${pfandVal}€)</strong>
          </div>
        </div>

        <!-- Transaction Ledger -->
        <div style="font-size:0.68rem; font-weight:800; color:#cbd5e1; margin-bottom:4px;">📜 سجل العمليات (Umsätze)</div>
        <div style="max-height:160px; overflow-y:auto; display:flex; flex-direction:column; gap:4px; border:1px solid #1e293b; border-radius:8px; padding:4px;">
          ${txHtml || '<div style="color:#64748b; text-align:center; padding:10px; font-size:0.68rem;">لا توجد عمليات بعد</div>'}
        </div>
      `;
    } else if (this._activeTab === 'shop') {
      const needs = gameState.state.player?.needs || {};
      const isFull = (needs.hunger ?? 80) > 88;
      const canOrder = money >= 12 && !isFull;
      const ownedScooter = ownsPersonalScooter();
      const canBuyScooter = !ownedScooter && money >= SCOOTER_BUY_PRICE;
      const dStats = getDeliveryStats();
      const inStreetScene = Boolean(document.querySelector('.gs-root'));
      const marketFeelShop = useCareerPath
        ? (careerPathSystem.getMarketFeelSnapshot?.() || { isFreelance: false, multiplierLabel: '×1.00', icon: '⚖️', color: '#38bdf8' })
        : { isFreelance: false, multiplierLabel: '×1.00', icon: '⚖️', color: '#38bdf8' };
      const scooterHtml = `
        <div style="background:rgba(13,148,136,0.16); border:1px solid ${ownedScooter ? '#22c55e' : 'rgba(45,212,191,0.5)'}; border-radius:10px; padding:7px; margin-bottom:7px; display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <div>
            <div style="font-weight:800; font-size:0.74rem; color:#5eead4;">🛴 سكوتر خاص (E-Scooter)</div>
            <div style="font-size:0.65rem; color:#cbd5e1; margin-top:2px; line-height:1.3;">${ownedScooter ? 'مملوك — ركوب مجاني بالشارع دائماً!' : 'بدل إيجار €1.00 كل مشوار — امتلكه للأبد!'}</div>
          </div>
          <button data-act="buyScooter" ${ownedScooter ? 'disabled' : ''} style="
            padding:5px 8px; border-radius:7px; border:none; white-space:nowrap;
            cursor:${ownedScooter ? 'default' : 'pointer'}; font-weight:800; font-size:0.69rem;
            background:${ownedScooter ? '#14532d' : canBuyScooter ? 'linear-gradient(135deg,#0d9488,#0284c7)' : '#475569'};
            color:${ownedScooter ? '#86efac' : '#fff'};
          ">
            ${ownedScooter ? '✓ مملوك' : `${SCOOTER_BUY_PRICE} €`}
          </button>
        </div>
        <div style="background:rgba(249,115,22,0.14); border:1px solid rgba(251,146,60,0.5); border-radius:10px; padding:7px; margin-bottom:7px; display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <div>
            <div style="font-weight:800; font-size:0.74rem; color:#fdba74;">🛵 عمل توصيل (Liefer-Blitz) ${marketFeelShop.isFreelance ? `<span style="font-size:0.57rem; color:${marketFeelShop.color}; background:rgba(15,23,42,0.65); padding:1px 5px; border-radius:999px; direction:ltr;">${marketFeelShop.icon} ${marketFeelShop.multiplierLabel}</span>` : ''}</div>
            <div style="font-size:0.65rem; color:#cbd5e1; margin-top:2px; line-height:1.3;">التوصيلات: ${dStats.completed} · Streak: 🔥×${dStats.streak}</div>
          </div>
          <button data-act="toggleDelivery" ${inStreetScene ? '' : 'disabled'} style="
            padding:5px 8px; border-radius:7px; border:none; white-space:nowrap;
            cursor:${inStreetScene ? 'pointer' : 'default'}; font-weight:800; font-size:0.69rem;
            background:${inStreetScene ? 'linear-gradient(135deg,#f97316,#ea580c)' : '#475569'};
            color:#fff;
          ">
            ${inStreetScene ? 'تشغيل / إيقاف' : 'بالشارع'}
          </button>
        </div>
      `;
      const lieferandoHtml = `
        <div style="background:rgba(234,88,12,0.14); border:1px solid rgba(251,146,60,0.48); border-radius:10px; padding:7px; margin-bottom:7px; display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <div>
            <div style="font-weight:800; font-size:0.74rem; color:#fdba74;">🛵 Lieferando — توصيل طعام</div>
            <div style="font-size:0.65rem; color:#cbd5e1; margin-top:2px; line-height:1.3;">وجبة ساخنة فورية (+42 شبع · +12 طاقة · +1 Pfand)</div>
          </div>
          <button data-act="lieferando" ${canOrder ? '' : 'disabled'} style="
            padding:5px 8px; border-radius:7px; border:none; white-space:nowrap;
            cursor:${canOrder ? 'pointer' : 'default'}; font-weight:800; font-size:0.69rem;
            background:${canOrder ? 'linear-gradient(135deg,#f97316,#ea580c)' : '#475569'};
            color:#fff;
          ">
            ${isFull ? 'شبعان' : '12 €'}
          </button>
        </div>
        <div style="font-size:0.66rem; font-weight:800; color:#94a3b8; margin:2px 0 5px;">🛒 متجر التطويرات</div>
      `;
      bodyHtml = scooterHtml + lieferandoHtml + UPGRADES_CATALOG.map((u) => {
        const owned = ausbildungSystem.hasUpgrade(u.id);
        const locked = Boolean(u.requires && !ausbildungSystem.hasUpgrade(u.requires));
        const canAfford = money >= u.price;
        return `
          <div style="background:#162032; border:1px solid ${owned ? '#22c55e' : '#334155'}; border-radius:9px; padding:7px; margin-bottom:5px; display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <div>
              <div style="font-weight:800; font-size:0.74rem;">${u.icon} ${u.nameAr}</div>
              <div style="font-size:0.65rem; color:#94a3b8; margin-top:2px; line-height:1.3;">${u.descAr}</div>
            </div>
            <button data-buy="${u.id}" ${(owned || locked) ? 'disabled' : ''} style="
              padding:5px 8px; border-radius:7px; border:none; white-space:nowrap;
              cursor:${(owned || locked) ? 'default' : 'pointer'}; font-weight:800; font-size:0.69rem;
              background:${owned ? '#14532d' : locked ? '#334155' : canAfford ? '#0284c7' : '#475569'};
              color:${owned ? '#86efac' : '#fff'};
            ">
              ${owned ? '✓ مملوك' : locked ? '🔒' : `${u.price}€`}
            </button>
          </div>
        `;
      }).join('');
    } else if (this._activeTab === 'compass') {
      if (!useCompass || !useMemory || !useInnerLife || !useSeason || !useOpp || !useSocial) {
        bodyHtml = `<div style="background:#0f172a; border:1px dashed #334155; border-radius:10px; padding:16px; text-align:center; font-size:0.72rem; color:#94a3b8;">🧭 النظام متوقف مؤقتاً لتسريع التجربة الأساسية.</div>`;
      } else {
      const activeAspIds = new Set(lifeCompassSystem.getActiveIds());
      const aspirationsHtml = lifeCompassSystem.getCatalog().map((asp) => {
        const isOn = activeAspIds.has(asp.id);
        return `
          <button type="button" data-asp="${asp.id}" style="
            width:100%; text-align:start; padding:6px 8px; border-radius:8px; cursor:pointer;
            border:1px solid ${isOn ? '#38bdf8' : '#334155'};
            background:${isOn ? 'rgba(2,132,199,0.22)' : '#0f172a'};
            color:#f8fafc; margin-bottom:4px; display:flex; align-items:flex-start; gap:6px;
          ">
            <span style="font-size:0.95rem; line-height:1.1;">${asp.icon}</span>
            <span style="flex:1;">
              <span style="display:block; font-weight:800; font-size:0.7rem; color:${isOn ? '#7dd3fc' : '#e2e8f0'};">${isOn ? '✓ ' : ''}${asp.titleAr}</span>
              <span style="display:block; font-size:0.6rem; color:#94a3b8; line-height:1.25;">${asp.hintAr}</span>
            </span>
          </button>
        `;
      }).join('');

      const circlesHtml = CIRCLE_IDS.map((cid) => {
        const desc = worldMemorySystem.getCircleDescriptor(cid);
        return `
          <div style="background:#0f172a; border:1px solid rgba(148,163,184,0.2); border-radius:8px; padding:6px 7px; display:flex; justify-content:space-between; align-items:center; gap:5px; margin-bottom:4px;">
            <div style="min-width:0;">
              <div style="font-size:0.68rem; font-weight:800; color:#e2e8f0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${desc.icon} ${desc.nameAr}</div>
              <div style="font-size:0.58rem; color:#64748b;" dir="ltr">${desc.nameDe}</div>
            </div>
            <span style="background:${desc.bg}; color:${desc.color}; font-size:0.6rem; font-weight:900; padding:2px 6px; border-radius:999px; white-space:nowrap;">${desc.badge}</span>
          </div>
        `;
      }).join('');

      const doors = lifeCompassSystem.getOpenDoors();
      const openDoors = doors.filter((d) => d.open);
      const doorsHtml = openDoors.length > 0
        ? openDoors.map((d) => `
            <div style="background:rgba(20,83,45,0.22); border:1px solid rgba(74,222,128,0.38); border-radius:8px; padding:6px 8px; margin-bottom:4px;">
              <div style="font-weight:800; font-size:0.7rem; color:#86efac;">${d.icon} ${d.titleAr}</div>
              <div style="font-size:0.6rem; color:#cbd5e1; margin-top:2px; line-height:1.3;">${d.descAr}</div>
            </div>
          `).join('')
        : `<div style="background:#0f172a; border:1px dashed #334155; border-radius:8px; padding:8px; font-size:0.64rem; color:#94a3b8; text-align:center;">تابع يومياتك والتزامك في برلين — الأبواب ستُفتح تدريجياً مع أفعالك.</div>`;

      const timeline = lifeCompassSystem.getTimelineHighlights(6);
      const timelineHtml = timeline.map((mem) => {
        const dotColor = mem.sentiment === 'positive' ? '#4ade80' : mem.sentiment === 'negative' ? '#f87171' : '#38bdf8';
        return `
          <div style="display:flex; gap:6px; align-items:flex-start; padding:4px 5px; border-right:2px solid ${dotColor}; background:rgba(15,23,42,0.75); border-radius:6px 0 0 6px; margin-bottom:4px;">
            <span style="font-size:0.59rem; font-weight:800; color:#94a3b8; white-space:nowrap;">ي${mem.day}</span>
            <span style="font-size:0.64rem; color:#e2e8f0; line-height:1.32;">${mem.summaryAr}</span>
          </div>
        `;
      }).join('');

      const mental = innerLifeSystem.getMentalStateDescriptor();
      const langTier = innerLifeSystem.getLanguageTierLabel();
      const activeHabits = innerLifeSystem.getActiveHabits();
      const habitsHtml = activeHabits.length > 0
        ? activeHabits.map((h) => `
            <div style="background:rgba(15,23,42,0.85); border:1px solid rgba(251,191,36,0.35); border-radius:8px; padding:6px 8px; margin-bottom:4px; display:flex; gap:6px; align-items:flex-start;">
              <span style="font-size:0.95rem; line-height:1.1;">${h.icon}</span>
              <div>
                <div style="font-size:0.69rem; font-weight:800; color:#fde68a;">${h.titleAr} <span style="font-size:0.58rem; color:#94a3b8; font-weight:600;" dir="ltr">(${h.titleDe})</span></div>
                <div style="font-size:0.59rem; color:#cbd5e1; margin-top:1px; line-height:1.28;">${h.descAr}</div>
              </div>
            </div>
          `).join('')
        : `<div style="background:#0f172a; border:1px dashed #334155; border-radius:8px; padding:7px; font-size:0.61rem; color:#94a3b8; text-align:center;">عاداتك تتشكّل بصمت مع روتينك اليومي وأسلوب تعاملك.</div>`;

      const calInfo = seasonAndCalendarSystem.getCalendarInfo();
      const econMod = seasonAndCalendarSystem.getEconomicModifiers();
      const activeOpps = opportunityWindowSystem.getActiveOpportunities();
      const festivalBadge = calInfo.activeFestival
        ? `<div style="font-size:0.57rem; color:#fde68a; margin-top:3px; font-weight:700;">${calInfo.activeFestival.icon} ${calInfo.activeFestival.titleAr}</div>`
        : '';

      const oppsHtml = activeOpps.length > 0
        ? activeOpps.map((o) => {
            const remLabel = opportunityWindowSystem.getRemainingLabelAr(o);
            const stakes = opportunityWindowSystem.describeOpportunityStakes?.(o) || { hasStakes: false };
            const isConfirming = this._confirmOppId === o.id;
            const moneyTag = o.moneyDelta > 0
              ? `<span style="color:#4ade80; font-weight:800;">+${o.moneyDelta} €</span>`
              : o.moneyDelta < 0
                ? `<span style="color:#fbbf24; font-weight:800;">${o.moneyDelta} €</span>`
                : '';
            const stakesHtml = stakes.hasStakes
              ? `<div style="background:rgba(127,29,29,0.28); border:1px solid rgba(248,113,113,0.4); border-radius:6px; padding:4px 6px; margin-bottom:5px; font-size:0.56rem; line-height:1.35; color:#fecaca;">
                  ${stakes.isHarshWeather ? `<div>⚡ مكافأة مخاطرة: <strong style="color:#4ade80;">+${stakes.payBonus} €</strong> · 🧠 إرهاق مضاعف: <strong>+${stakes.doubledDebt}</strong></div>` : ''}
                  ${stakes.conflictFriendName ? `<div>💔 سيلغي دعوة <strong>${stakes.conflictFriendName}</strong> ويُضعف الثقة!</div>` : ''}
                </div>`
              : '';
            return `
              <div style="background:rgba(15,23,42,0.92); border:1px solid ${stakes.hasStakes ? 'rgba(248,113,113,0.55)' : 'rgba(251,191,36,0.42)'}; border-radius:9px; padding:7px 8px; margin-bottom:5px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; margin-bottom:2px;">
                  <span style="font-size:0.68rem; font-weight:800; color:#fef08a;">${o.icon} ${o.titleAr}</span>
                  <span style="font-size:0.55rem; color:#fca5a5; white-space:nowrap; font-weight:700;">${remLabel}</span>
                </div>
                <div style="font-size:0.59rem; color:#cbd5e1; line-height:1.3; margin-bottom:4px;">${o.descAr} ${moneyTag}</div>
                ${stakesHtml}
                <div style="display:flex; gap:5px;">
                  <button type="button" data-opp-accept="${o.id}" data-opp-stakes="${stakes.hasStakes ? '1' : '0'}" style="flex:1; padding:4px 6px; border-radius:6px; border:none; background:${isConfirming ? '#dc2626' : stakes.hasStakes ? '#d97706' : '#16a34a'}; color:#fff; font-size:0.62rem; font-weight:800; cursor:pointer;">${isConfirming ? '⚠️ تأكيد رغم المخاطرة؟' : '✓ قبول'}</button>
                  <button type="button" data-opp-decline="${o.id}" style="padding:4px 8px; border-radius:6px; border:1px solid #475569; background:#1e293b; color:#cbd5e1; font-size:0.61rem; font-weight:700; cursor:pointer;">${isConfirming ? 'إلغاء' : 'تجاهل'}</button>
                </div>
              </div>
            `;
          }).join('')
        : `<div style="background:#0f172a; border:1px dashed #334155; border-radius:8px; padding:7px; font-size:0.6rem; color:#94a3b8; text-align:center;">لا توجد فرص عابرة اليوم — تفقّد البوصلة مع مرور الأيام.</div>`;

      const vbOffers = socialGraphSystem.getVitaminBOffers?.() || [];
      const vbHtml = vbOffers.map((vb) => {
        const btnHtml = vb.claimed
          ? `<span style="font-size:0.56rem; color:#4ade80; font-weight:800; white-space:nowrap;">✓ مُفعّلة</span>`
          : vb.unlocked
            ? `<button type="button" data-vb-claim="${vb.id}" style="padding:3px 7px; border-radius:6px; border:none; background:linear-gradient(135deg,#16a34a,#059669); color:#fff; font-size:0.58rem; font-weight:800; cursor:pointer; white-space:nowrap;">تفعيل</button>`
            : `<span style="font-size:0.55rem; color:#94a3b8; white-space:nowrap;">ثقة ${vb.currentTrust}/${vb.requiredTrust}</span>`;
        return `
          <div style="background:#0f172a; border:1px solid ${vb.claimed ? 'rgba(74,222,128,0.38)' : vb.unlocked ? 'rgba(251,191,36,0.52)' : '#1e293b'}; border-radius:8px; padding:6px 7px; margin-bottom:4px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:5px;">
              <span style="font-size:0.66rem; font-weight:800; color:${vb.unlocked || vb.claimed ? '#fef08a' : '#cbd5e1'};">${vb.icon} ${vb.titleAr}</span>
              ${btnHtml}
            </div>
            <div style="font-size:0.56rem; color:#94a3b8; margin-top:2px; line-height:1.28;">${vb.actorName}: ${vb.effectAr}</div>
          </div>
        `;
      }).join('');

      const rumors = worldMemorySystem.getRumors?.(4) || [];
      const rumorsHtml = rumors.length > 0
        ? rumors.map((r) => {
            const rc = r.sentiment === 'positive' ? '#4ade80' : r.sentiment === 'negative' ? '#f87171' : '#38bdf8';
            return `
              <div style="display:flex; gap:5px; align-items:flex-start; padding:4px 6px; border-right:2px solid ${rc}; background:rgba(15,23,42,0.8); border-radius:5px 0 0 5px; margin-bottom:4px; font-size:0.59rem; color:#e2e8f0; line-height:1.3;">
                <span style="color:#94a3b8; white-space:nowrap;">ي${r.day}</span>
                <span>${r.summaryAr}</span>
              </div>
            `;
          }).join('')
        : `<div style="background:#0f172a; border:1px dashed #334155; border-radius:8px; padding:6px; font-size:0.59rem; color:#94a3b8; text-align:center;">الحي هادئ حالياً — أفعالك الكبيرة تصنع حديث الشارع.</div>`;

      bodyHtml = `
        <div style="background:linear-gradient(135deg, rgba(14,165,233,0.18), rgba(15,23,42,0.92)); border:1px solid rgba(56,189,248,0.35); border-radius:10px; padding:7px 8px; margin-bottom:7px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <div style="font-size:0.75rem; font-weight:900; color:#7dd3fc;">🧭 بوصلة الحياة (Kompass)</div>
            <div style="font-size:0.6rem; font-weight:800; color:#e0f2fe; background:rgba(2,132,199,0.28); padding:2px 6px; border-radius:999px;">${calInfo.labelAr}</div>
          </div>
          <div style="font-size:0.58rem; color:#cbd5e1; margin-top:2px;">يوم ${calInfo.dayInSeason}/${calInfo.daysPerSeason} في ${calInfo.nameDe} • ${econMod.noteAr}</div>
          ${festivalBadge}
        </div>

        <div style="font-size:0.66rem; font-weight:800; color:#fca5a5; margin-bottom:4px;">⏳ فرص عابرة (${activeOpps.length})</div>
        <div style="margin-bottom:8px;">${oppsHtml}</div>

        <div style="font-size:0.66rem; font-weight:800; color:#fde68a; margin-bottom:4px;">🤝 توصيات Vitamin B</div>
        <div style="margin-bottom:8px;">${vbHtml}</div>

        <div style="font-size:0.66rem; font-weight:800; color:#7dd3fc; margin-bottom:4px;">🗣️ شائعات الحي (${rumors.length})</div>
        <div style="margin-bottom:8px;">${rumorsHtml}</div>

        <div style="background:${mental.bg}; border:1px solid ${mental.color}55; border-radius:9px; padding:6px 8px; margin-bottom:6px;">
          <div style="font-size:0.65rem; font-weight:900; color:${mental.color};">🫧 الحالة الذهنية: ${mental.labelAr}</div>
          <div style="font-size:0.59rem; color:#e2e8f0; margin-top:2px; line-height:1.3;">${mental.hintAr}</div>
          <div style="font-size:0.57rem; color:${langTier.color}; margin-top:3px; font-weight:700;">🗣️ إدراك الألمانية (${langTier.code}): ${langTier.labelAr}${langTier.isUniversity ? ' · 🏛️ تسريع جامعي' : ''}</div>
        </div>

        <div style="font-size:0.66rem; font-weight:800; color:#fde68a; margin-bottom:4px;">🧩 عاداتك المتشكّلة</div>
        <div style="margin-bottom:8px;">${habitsHtml}</div>

        <div style="font-size:0.66rem; font-weight:800; color:#fde68a; margin-bottom:4px;">✨ طموحاتي (${activeAspIds.size}/${MAX_ACTIVE_ASPIRATIONS})</div>
        <div style="margin-bottom:8px;">${aspirationsHtml}</div>

        <div style="font-size:0.66rem; font-weight:800; color:#7dd3fc; margin-bottom:4px;">🎭 مكانتك في الدوائر الأربع</div>
        <div style="margin-bottom:8px;">${circlesHtml}</div>

        <div style="font-size:0.66rem; font-weight:800; color:#86efac; margin-bottom:4px;">🚪 الأبواب المفتوحة (${openDoors.length})</div>
        <div style="margin-bottom:8px;">${doorsHtml}</div>

        <div style="font-size:0.66rem; font-weight:800; color:#cbd5e1; margin-bottom:4px;">📜 محطات حياتي</div>
        <div>${timelineHtml || '<div style="font-size:0.64rem; color:#64748b;">لا توجد محطات مسجلة بعد.</div>'}</div>
      `;
      }
    } else {
      // Unified Messages & Contacts (Kontakte & Chat)
      const day1CardHtml = day1Obj
        ? `<div style="background:rgba(2,132,199,0.18); border:1px solid rgba(56,189,248,0.45); border-radius:9px; padding:6px 8px; margin-bottom:6px; font-size:0.65rem; font-weight:800; color:#e0f2fe; line-height:1.35;">🎯 ${day1Obj}</div>`
        : '';
      const sundayTeaDone = Number(gameState.state?.meta?.sundayTeaDay) === sched.day;
      const rhythmCardHtml = rhythm.isSunday
        ? `<div style="background:rgba(20,83,45,0.28); border:1px solid rgba(74,222,128,0.48); border-radius:9px; padding:6px 8px; margin-bottom:6px; display:flex; justify-content:space-between; align-items:center; gap:6px;">
             <div style="font-size:0.61rem; color:#dcfce7; line-height:1.3;"><strong>${rhythm.badgeAr}</strong><br><span style="color:#bbf7d0;">${rhythm.hintAr}</span></div>
             <button type="button" data-act="sundayTea" ${sundayTeaDone ? 'disabled' : ''} style="border:none; border-radius:7px; padding:5px 8px; font-size:0.62rem; font-weight:800; white-space:nowrap; cursor:${sundayTeaDone ? 'default' : 'pointer'}; background:${sundayTeaDone ? '#1e293b' : '#16a34a'}; color:${sundayTeaDone ? '#64748b' : '#fff'};">${sundayTeaDone ? '✓ تم' : '☕ شاي'}</button>
           </div>`
        : rhythm.badgeAr
          ? `<div style="background:rgba(15,23,42,0.75); border:1px solid rgba(148,163,184,0.3); border-radius:8px; padding:5px 8px; margin-bottom:6px; font-size:0.6rem; color:#e2e8f0;"><strong>${rhythm.badgeAr}</strong> · <span style="color:#94a3b8;">${rhythm.hintAr}</span></div>`
          : '';
      const subBar = day1CardHtml + rhythmCardHtml + (useSocial
        ? `
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:4px; margin-bottom:7px;">
          <button type="button" data-msgmode="contacts" style="
            padding:5px; border-radius:7px; border:1px solid ${this._messagesMode === 'contacts' ? '#38bdf8' : '#334155'};
            background:${this._messagesMode === 'contacts' ? 'rgba(2,132,199,0.28)' : '#0f172a'};
            color:${this._messagesMode === 'contacts' ? '#e0f2fe' : '#94a3b8'}; font-size:0.65rem; font-weight:800; cursor:pointer;
          ">💬 المحادثات${socialUnread ? ` (${socialUnread})` : ''}</button>
          <button type="button" data-msgmode="alerts" style="
            padding:5px; border-radius:7px; border:1px solid ${this._messagesMode === 'alerts' ? '#38bdf8' : '#334155'};
            background:${this._messagesMode === 'alerts' ? 'rgba(2,132,199,0.28)' : '#0f172a'};
            color:${this._messagesMode === 'alerts' ? '#e0f2fe' : '#94a3b8'}; font-size:0.65rem; font-weight:800; cursor:pointer;
          ">📋 إشعارات الشركة${unreadMsgs ? ` (${unreadMsgs})` : ''}</button>
        </div>
      `
        : `
        <div style="margin-bottom:7px; padding:5px 8px; border-radius:7px; border:1px solid #38bdf8; background:rgba(2,132,199,0.2); color:#e0f2fe; font-size:0.65rem; font-weight:800; text-align:center;">
          📋 إشعارات الشركة${unreadMsgs ? ` (${unreadMsgs})` : ''}
        </div>
      `);

      if (this._messagesMode === 'alerts') {
        const legacyHtml = career.messages
          .map(
            (m) => `
            <div style="background:#162032; border:1px solid ${m.answered ? '#334155' : 'rgba(56,189,248,0.45)'}; border-radius:9px; padding:7px; margin-bottom:6px;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span style="font-weight:800; color:#38bdf8; font-size:0.72rem;">${m.from}</span>
                <span style="font-size:0.61rem; color:#64748b;">يوم ${m.day || 1}</span>
              </div>
              <div style="font-size:0.72rem; margin:4px 0 6px; line-height:1.42; white-space:pre-line;">${m.text}</div>
              ${
                m.answered
                  ? `<div style="color:#4ade80; font-size:0.67rem; font-weight:700; background:rgba(20,83,45,0.25); padding:5px 6px; border-radius:6px;">${m.outcome || '✓ تم الرد'}</div>`
                  : `<div style="display:flex; flex-direction:column; gap:4px;">
                      ${(m.choices || [])
                        .map(
                          (c, idx) => `
                        <button data-mid="${m.id}" data-cidx="${idx}" style="
                          width:100%; text-align:start; padding:5px 7px; border-radius:6px; border:none; cursor:pointer;
                          background:#0284c7; color:#fff; font-size:0.68rem; font-weight:700; line-height:1.35;
                        ">${c.label}</button>
                      `
                        )
                        .join('')}
                    </div>`
              }
            </div>
          `
          )
          .join('') || '<div style="color:#64748b; text-align:center; padding:16px; font-size:0.74rem;">لا توجد إشعارات رسمية</div>';

        bodyHtml = subBar + legacyHtml;
      } else if (this._activeChatActorId && socialGraphSystem.getContactMeta(this._activeChatActorId)) {
        const meta = socialGraphSystem.getContactMeta(this._activeChatActorId);
        const st = socialGraphSystem.getContactState(this._activeChatActorId);
        const rel = socialGraphSystem.getRelationshipLabel(this._activeChatActorId);
        const thread = socialGraphSystem.getThread(this._activeChatActorId);
        socialGraphSystem.markThreadRead(this._activeChatActorId);

        const threadHtml = thread.map((msg) => {
          const isPlayer = msg.from === 'player';
          const choicesHtml = !isPlayer && !msg.answered && msg.choices?.length
            ? `<div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
                ${msg.choices.map((ch, idx) => `
                  <button type="button" data-sreply="${meta.id}" data-smsg="${msg.id}" data-sidx="${idx}" style="
                    width:100%; text-align:start; padding:5px 7px; border-radius:7px; border:none; cursor:pointer;
                    background:#0284c7; color:#fff; font-size:0.66rem; font-weight:700; line-height:1.32;
                  ">${ch.label}</button>
                `).join('')}
              </div>`
            : '';

          return `
            <div style="
              align-self:${isPlayer ? 'flex-start' : 'stretch'};
              background:${isPlayer ? 'rgba(2,132,199,0.28)' : '#162032'};
              border:1px solid ${isPlayer ? 'rgba(56,189,248,0.45)' : (!msg.answered && msg.choices?.length ? 'rgba(251,191,36,0.55)' : '#334155')};
              border-radius:9px; padding:6px 8px; margin-bottom:5px;
            ">
              <div style="display:flex; justify-content:space-between; font-size:0.59rem; color:#94a3b8; margin-bottom:2px;">
                <span>${isPlayer ? 'أنت' : meta.name}</span>
                <span>ي${msg.day || 1}</span>
              </div>
              <div style="font-size:0.69rem; color:#f1f5f9; line-height:1.4;">${isPlayer || !useInnerLife ? msg.text : innerLifeSystem.applyLanguageFilter(msg.text)}</div>
              ${choicesHtml}
            </div>
          `;
        }).join('') || `<div style="text-align:center; color:#64748b; font-size:0.68rem; padding:14px;">لا توجد رسائل بعد — سيراسلك ${meta.name} مع تقدّم أحداث حياتك.</div>`;

        const actorMems = useMemory ? worldMemorySystem.getMemoriesForActor(meta.id, 2) : [];
        const npcLife = useNpcLife ? npcLifeLoopSystem.getNpcState(meta.id) : null;
        const npcLifeDesc = useNpcLife ? npcLifeLoopSystem.getStatusDescriptor(meta.id) : { ar: '' };
        const memChipHtml = actorMems.length
          ? `<div style="background:rgba(15,23,42,0.75); border:1px solid rgba(148,163,184,0.2); border-radius:8px; padding:5px 7px; margin-bottom:6px; font-size:0.6rem; color:#cbd5e1;">
              <strong style="color:#fde68a;">🧠 ما يتذكّره عنك:</strong> ${actorMems[0].summaryAr}
            </div>`
          : '';

        bodyHtml = `
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; gap:6px;">
            <button type="button" id="chat-back-btn" style="background:#1e293b; color:#e2e8f0; border:1px solid #475569; border-radius:7px; padding:3px 8px; font-size:0.64rem; font-weight:800; cursor:pointer;">→ الكل</button>
            <div style="text-align:end; min-width:0; flex:1;">
              <div style="font-weight:800; font-size:0.74rem; color:#f8fafc;">${meta.icon} ${meta.name}</div>
              <div style="font-size:0.59rem; color:${rel.color}; font-weight:700;">${rel.labelAr} · ${npcLifeDesc.ar}</div>
              ${npcLife?.currentLocation ? `<div style="font-size:0.55rem; color:#64748b;">📍 ${npcLife.currentLocation}</div>` : ''}
            </div>
          </div>
          ${memChipHtml}
          <div style="display:flex; flex-direction:column;">${threadHtml}</div>
        `;
      } else {
        if (this._activeChatActorId) this._activeChatActorId = null;
        const castHtml = socialGraphSystem.getCast().map((c) => {
          const st = socialGraphSystem.getContactState(c.id);
          const rel = socialGraphSystem.getRelationshipLabel(c.id);
          const unread = socialGraphSystem.getUnreadCount(c.id);
          const thread = socialGraphSystem.getThread(c.id);
          const last = thread[thread.length - 1];
          const lastText = String(last?.text ?? '');
          const preview = last ? (lastText.length > 42 ? `${lastText.slice(0, 40)}…` : lastText) : c.roleAr;

          return `
            <button type="button" data-openchat="${c.id}" style="
              width:100%; text-align:start; background:#162032;
              border:1px solid ${unread ? 'rgba(56,189,248,0.6)' : '#334155'};
              border-radius:9px; padding:7px 8px; margin-bottom:5px; cursor:pointer;
              display:flex; align-items:flex-start; gap:7px; color:#f8fafc;
            ">
              <span style="font-size:1.15rem; line-height:1.1;">${c.icon}</span>
              <span style="flex:1; min-width:0;">
                <span style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
                  <strong style="font-size:0.72rem; color:#f8fafc;">${c.name}</strong>
                  ${unread ? `<span style="background:#ef4444; color:#fff; border-radius:999px; font-size:0.58rem; font-weight:900; padding:1px 5px;">${unread}</span>` : `<span style="font-size:0.58rem; color:#64748b;">${st?.mood ?? ''}</span>`}
                </span>
                <span style="display:block; font-size:0.6rem; color:${rel.color}; font-weight:700; margin-top:1px;">${rel.labelAr}</span>
                <span style="display:block; font-size:0.61rem; color:#94a3b8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:2px;">${preview}</span>
              </span>
            </button>
          `;
        }).join('');

        bodyHtml = subBar + castHtml;
      }
    }

    const prevBodyScroll = this._phoneShell.querySelector('.gtap-body')?.scrollTop || 0;
    const prevTab = this._lastRenderedTab;
    this._lastRenderedTab = this._activeTab;

    this._phoneShell.innerHTML = `
      <div class="gtap-status">
        <span>${timeSystem.getFormattedTime()}</span>
        <span class="gtap-notch"></span>
        <span>5G DE 🔋92%</span>
      </div>
      <div class="gtap-head">
        <strong style="font-size:0.78rem; color:#38bdf8; white-space:nowrap;">MeinWeg · <span style="color:#4ade80; direction:ltr; display:inline-block;">${moneyStr} €</span></strong>
        <button id="phone-close" style="background:rgba(239,68,68,0.22); color:#fecaca; border:1px solid rgba(239,68,68,0.45); border-radius:7px; padding:2px 8px; font-weight:800; font-size:0.72rem; cursor:pointer;">✕</button>
      </div>
      <div class="gtap-body">${bodyHtml}</div>
      <div class="gtap-dock">
        ${tabs
          .map(
            (t) => `
          <button data-tab="${t.id}" data-locked="${t.locked ? '1' : '0'}" class="gtap-tab ${this._activeTab === t.id ? 'active' : ''}" style="${t.locked ? 'opacity:0.46;' : ''}">
            <span style="font-size:0.92rem;">${t.locked ? '🔒' : t.icon}</span>
            <span>${t.label}</span>
            ${t.dot ? '<span style="position:absolute; top:2px; left:5px; width:6px; height:6px; border-radius:50%; background:#ef4444;"></span>' : ''}
          </button>
        `
          )
          .join('')}
      </div>
      <div class="gtap-homebar"></div>
    `;

    if (prevTab === this._activeTab && prevBodyScroll > 0) {
      const nextBody = this._phoneShell.querySelector('.gtap-body');
      if (nextBody) nextBody.scrollTop = prevBodyScroll;
    }

    this._phoneShell.querySelector('#phone-close')?.addEventListener('click', () => this.closeModal());

    this._phoneShell.querySelector('[data-act="sundayTea"]')?.addEventListener('click', () => {
      const res = ausbildungSystem.doSundayTeaRitual();
      if (!res.ok) {
        this.playTone('click');
        eventBus.emit('ui:toast', res.msg);
      }
      this._renderPhone();
    });

    this._phoneShell.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.tab;
        if (!isPhoneTabUnlocked(id)) {
          this.playTone('click');
          eventBus.emit('ui:toast', TAB_UNLOCK_HINTS[id] || '🔒 هذا التبويب يُفتح مع تقدّم الأيام.');
          return;
        }
        this._activeTab = id;
        this.playTone('click');
        this._renderPhone();
      });
    });

    this._phoneShell.querySelector('[data-act="crisisRescue"]')?.addEventListener('click', () => {
      this.playTone('click');
      this.closeModal();
      openCrisisRescueModal({
        onClose: () => {
          this._updateBadge();
          eventBus.emit('hud:refresh');
        }
      });
    });

    this._phoneShell.querySelector('[data-act="ihkOfficial"]')?.addEventListener('click', () => {
      this.playTone('click');
      this.closeModal();
      openIHKExamModal({
        mode: 'official',
        onClose: () => {
          this._updateBadge();
          eventBus.emit('hud:refresh');
        }
      });
    });

    this._phoneShell.querySelector('[data-act="ihkPractice"]')?.addEventListener('click', () => {
      this.playTone('click');
      this.closeModal();
      openIHKExamModal({
        mode: 'practice',
        onClose: () => {
          this._updateBadge();
          eventBus.emit('hud:refresh');
        }
      });
    });

    this._phoneShell.querySelector('[data-act="viewCert"]')?.addEventListener('click', () => {
      this.playTone('click');
      this.closeModal();
      openIHKCertificateModal({ onClose: () => this.openModal('career') });
    });

    this._phoneShell.querySelector('[data-act="berichtsheft"]')?.addEventListener('click', () => {
      const res = ausbildungSystem.submitBerichtsheft();
      if (res.ok) {
        playCash();
        spawnFloatingPop('📝 +XP · +Berichtsheft', { tone: 'cash', y: 98 });
      } else {
        this.playTone('click');
      }
      eventBus.emit('ui:toast', res.msg);
      this._renderPhone();
    });

    this._phoneShell.querySelector('[data-act="freelance"]')?.addEventListener('click', () => {
      const res = ausbildungSystem.doFreelanceGig();
      if (res.ok) {
        playCash();
        const debt = isFeatureEnabled('innerLifeSystem') ? Number(innerLifeSystem?.getCognitiveDebt?.() ?? 0) : 0;
        spawnFloatingPop(debt >= 65 ? '💶 Freelance · خد راحة بعدها!' : '💶 +دخل Freelance!', { tone: 'cash', y: 98 });
      } else {
        this.playTone('click');
      }
      eventBus.emit('ui:toast', res.msg);
      this._renderPhone();
    });

    this._phoneShell.querySelectorAll('[data-path-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = careerPathSystem.performPathAction(btn.dataset.pathAct);
        this.playTone(res.ok ? 'cash' : 'click');
        eventBus.emit('ui:toast', res.msg);
        this._renderPhone();
      });
    });

    this._phoneShell.querySelectorAll('[data-select-path]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = careerPathSystem.selectPath(btn.dataset.selectPath);
        this.playTone(res.ok ? 'cash' : 'click');
        eventBus.emit('ui:toast', res.msg);
        this._renderPhone();
      });
    });

    this._phoneShell.querySelector('[data-act="upgradeHousing"]')?.addEventListener('click', () => {
      const res = dynamicEconomyPulseSystem.upgradeHousingToAltbau();
      this.playTone(res.ok ? 'cash' : 'click');
      eventBus.emit('ui:toast', res.msg);
      this._renderPhone();
    });

    this._phoneShell.querySelector('[data-act="acceptSurety"]')?.addEventListener('click', () => {
      const res = socialGraphSystem.acceptSurety?.();
      if (res) {
        this.playTone(res.ok ? 'cash' : 'warn');
        eventBus.emit('ui:toast', res.msg);
      }
      this._renderPhone();
    });

    this._phoneShell.querySelector('[data-act="declineSurety"]')?.addEventListener('click', () => {
      const res = socialGraphSystem.declineSurety?.();
      if (res) {
        this.playTone('click');
        eventBus.emit('ui:toast', res.msg);
      }
      this._renderPhone();
    });

    this._phoneShell.querySelector('[data-act="repaySurety"]')?.addEventListener('click', () => {
      const res = socialGraphSystem.repaySurety?.();
      if (res) {
        this.playTone(res.ok ? 'cash' : 'warn');
        eventBus.emit('ui:toast', res.msg);
      }
      this._renderPhone();
    });

    this._phoneShell.querySelectorAll('[data-vb-claim]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = socialGraphSystem.claimVitaminBFavor?.(btn.dataset.vbClaim);
        if (res) {
          this.playTone(res.ok ? 'cash' : 'warn');
          eventBus.emit('ui:toast', res.msg);
        }
        this._renderPhone();
      });
    });

    this._phoneShell.querySelector('[data-act="buyScooter"]')?.addEventListener('click', () => {
      const res = buyPersonalScooter();
      this.playTone(res.ok ? 'cash' : 'click');
      this._renderPhone();
    });

    this._phoneShell.querySelector('[data-act="toggleDelivery"]')?.addEventListener('click', () => {
      eventBus.emit('delivery:toggleShift');
      this.playTone('click');
      this.closeModal();
    });

    this._phoneShell.querySelector('[data-act="lieferando"]')?.addEventListener('click', () => {
      const p = gameState.state.player;
      const needs = p?.needs || {};
      if ((needs.hunger ?? 80) > 88) {
        eventBus.emit('ui:toast', '😌 لست جائعاً الآن');
        return;
      }
      if ((p.money || 0) < 12) {
        this.playTone('click');
        eventBus.emit('ui:toast', '💸 لا يوجد رصيد كافٍ للطلب (12 €)');
        return;
      }
      p.money = Math.round(((p.money || 0) - 12) * 100) / 100;
      ausbildungSystem.addTransaction('🛵 طلب طعام Lieferando', -12);
      addPfandBottles(1);
      if (p.needs) {
        p.needs.hunger = Math.min(100, (p.needs.hunger ?? 70) + 42);
        p.needs.energy = Math.min(100, (p.needs.energy ?? 80) + 12);
        p.needs.mood = Math.min(100, (p.needs.mood ?? 75) + 10);
      }
      const meta = (gameState.state.meta = gameState.state.meta || {});
      if (meta.dailyTasks) {
        if (timeSystem.getNormalizedDayTime() * 24 < 12) meta.dailyTasks.breakfast = true;
        else meta.dailyTasks.dinner = true;
      }
      this.playTone('cash');
      eventBus.emit('hud:refresh');
      eventBus.emit('ui:toast', '🛵 وصل طلب Lieferando (-12 € · +42 شبع · +1 قنينة Pfand)');
      this._renderPhone();
    });

    this._phoneShell.querySelectorAll('[data-pay-bill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const billId = btn.dataset.payBill;
        const res = germanEconomySystem.payBill(billId);
        if (res.ok) {
          playCash();
          spawnFloatingPop('🏦 تم سداد الفاتورة', { tone: 'ok', y: 98 });
        } else {
          this.playTone('warn');
        }
        eventBus.emit('ui:toast', res.msg);
        this._renderPhone();
      });
    });

    this._phoneShell.querySelectorAll('[data-buy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = ausbildungSystem.buyUpgrade(btn.dataset.buy);
        this.playTone(res.ok ? 'cash' : 'click');
        eventBus.emit('ui:toast', res.msg);
        eventBus.emit('upgrades:changed');
        this._renderPhone();
      });
    });

    this._phoneShell.querySelectorAll('[data-mid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ch = ausbildungSystem.answerMessage(btn.dataset.mid, Number(btn.dataset.cidx));
        if (!ch) return;
        this.playTone(ch.money ? 'cash' : 'click');
        if (!ch.resultText) eventBus.emit('ui:toast', '📩 تم إرسال الرد');
        this._renderPhone();
      });
    });

    this._phoneShell.querySelectorAll('[data-asp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = lifeCompassSystem.toggleAspiration(btn.dataset.asp);
        this.playTone('click');
        if (res?.msg) eventBus.emit('ui:toast', res.msg);
        this._renderPhone();
      });
    });

    this._phoneShell.querySelectorAll('[data-opp-accept]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.oppAccept;
        const hasStakes = btn.dataset.oppStakes === '1';
        if (hasStakes && this._confirmOppId !== id) {
          this._confirmOppId = id;
          this.playTone('warn');
          this._renderPhone();
          return;
        }
        this._confirmOppId = null;
        const res = opportunityWindowSystem.acceptOpportunity(id);
        this.playTone(res?.ok ? 'cash' : 'warn');
        if (res?.msg) eventBus.emit('ui:toast', res.msg);
        this._renderPhone();
      });
    });

    this._phoneShell.querySelectorAll('[data-opp-decline]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.oppDecline;
        if (this._confirmOppId === id) {
          this._confirmOppId = null;
          this.playTone('click');
          this._renderPhone();
          return;
        }
        const res = opportunityWindowSystem.declineOpportunity(id);
        this.playTone('click');
        if (res?.msg) eventBus.emit('ui:toast', res.msg);
        this._renderPhone();
      });
    });

    this._phoneShell.querySelectorAll('[data-msgmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._messagesMode = btn.dataset.msgmode;
        this._activeChatActorId = null;
        this.playTone('click');
        this._renderPhone();
      });
    });

    this._phoneShell.querySelectorAll('[data-openchat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._activeChatActorId = btn.dataset.openchat;
        socialGraphSystem.markThreadRead(this._activeChatActorId);
        this.playTone('click');
        this._renderPhone();
      });
    });

    this._phoneShell.querySelector('#chat-back-btn')?.addEventListener('click', () => {
      this._activeChatActorId = null;
      this.playTone('click');
      this._renderPhone();
    });

    this._phoneShell.querySelectorAll('[data-sreply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const actorId = btn.dataset.sreply;
        const msgId = btn.dataset.smsg;
        const idx = Number(btn.dataset.sidx);
        const ch = socialGraphSystem.answerMessage(actorId, msgId, idx);
        if (!ch) return;
        this.playTone('click');
        this._renderPhone();
      });
    });

    this._updateBadge();
  }

  openSparkasseApp() {
    this.openModal('budget');
  }

  closeModal() {
    clearTimeout(this._closeTimer);
    this._closeTimer = null;
    if (this._phoneShell) {
      const el = this._phoneShell;
      this._phoneShell = null;
      el.classList.remove('open');
      this._closeTimer = setTimeout(() => {
        el.remove();
        this._closeTimer = null;
      }, 180);
    }
  }

  unmount() {
    closeIHKModals();
    this._unsubs.forEach((u) => u && u());
    this._unsubs = [];
    if (this._unlockHandler) {
      ['pointerup', 'touchend', 'click', 'keydown'].forEach((ev) =>
        window.removeEventListener(ev, this._unlockHandler)
      );
      this._unlockHandler = null;
    }
    this.closeModal();
    this._phoneBtn?.remove();
    this._phoneBtn = null;
    this._badgeEl = null;
    if (this._ambientGain && this._ctx) {
      this._ambientGain.gain.setTargetAtTime(0, this._ctx.currentTime, 0.05);
    }
  }
}

export const audioAndPhone = new AudioAndPhoneSystem();
