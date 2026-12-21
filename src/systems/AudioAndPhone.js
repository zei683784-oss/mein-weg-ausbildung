import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { settingsSystem } from './SettingsSystem.js';
import { timeSystem } from './TimeSystem.js';
import { ausbildungSystem, UPGRADES_CATALOG } from './AusbildungSystem.js';
import { getFridgeMeals, getPfandCount } from './LifeEconomyModule.js';
import {
  IHK_REQ_MONTH,
  IHK_REQ_XP,
  isOfficialIHKUnlocked,
  openIHKExamModal,
  openCrisisRescueModal,
  openIHKCertificateModal,
  closeIHKModals
} from './IHKExamModule.js';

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
    this._modal = null;
    this._modalCard = null;
    this._activeTab = 'career';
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
    if (this._initialized) return this._ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      this._ctx = new AudioCtx();
    } catch {
      return null;
    }
    const ctx = this._ctx;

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
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  _startAmbient() {
    const ctx = this._ctx;
    if (!ctx) return;

    const street = ctx.createBufferSource();
    street.buffer = this._noiseBuffer;
    street.loop = true;
    const streetFilter = ctx.createBiquadFilter();
    streetFilter.type = 'lowpass';
    streetFilter.frequency.value = 520;
    const streetGain = ctx.createGain();
    streetGain.gain.value = 0.5;
    street.connect(streetFilter);
    streetFilter.connect(streetGain);
    streetGain.connect(this._ambientGain);
    street.start();

    const hum = ctx.createOscillator();
    hum.type = 'sawtooth';
    hum.frequency.value = 120;
    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 260;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.12;
    hum.connect(humFilter);
    humFilter.connect(humGain);
    humGain.connect(this._ambientGain);
    hum.start();

    this.syncVolumes();
  }

  syncVolumes() {
    if (!this._ctx || !this._ambientGain) return;
    const { music } = this._getVolumes();
    this._ambientGain.gain.setTargetAtTime(music * 0.16, this._ctx.currentTime, 0.15);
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

    let lastStepAt = 0;
    this._unsubs.push(
      eventBus.on('input:move', ({ x, y }) => {
        if (Math.hypot(x || 0, y || 0) > 0.25) {
          const now = performance.now();
          if (now - lastStepAt > 420) {
            lastStepAt = now;
            this.playTone('step');
          }
        }
      }),
      eventBus.on('laptop:open', () => this.playTone('typing')),
      eventBus.on('interaction:trigger', (t) => {
        if (!t) return;
        const map = {
          shower: 'shower',
          sink: 'shower',
          toilet: 'flush',
          fridge: 'fridge',
          door: 'door'
        };
        if (t.id === 'laptop') return;
        this.playTone(map[t.id] || 'click');
      }),
      eventBus.on('settings:changed', () => this.syncVolumes()),
      eventBus.on('phone:badge', () => this._updateBadge()),
      eventBus.on('hud:refresh', () => this._updateBadge())
    );

    this._updateBadge();
    this._resume();
  }

  _mountButton() {
    const btn = document.createElement('button');
    btn.id = 'azubi-phone-btn';
    btn.style.cssText = `
      position: fixed;
      top: 72px;
      left: 14px;
      z-index: 42;
      padding: 8px 12px;
      border-radius: 999px;
      border: 1px solid rgba(56, 189, 248, 0.5);
      background: rgba(15, 23, 42, 0.88);
      color: #f8fafc;
      font-weight: 700;
      font-size: 0.78rem;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      backdrop-filter: blur(8px);
    `;
    btn.innerHTML = `
      <span>📱 الهاتف والميزانية</span>
      <span id="azubi-phone-badge" style="
        display: none;
        min-width: 18px;
        height: 18px;
        padding: 0 5px;
        border-radius: 999px;
        background: #ef4444;
        color: #fff;
        font-size: 0.68rem;
        font-weight: 800;
        align-items: center;
        justify-content: center;
      ">0</span>
    `;
    btn.addEventListener('click', () => {
      this.playTone('click');
      this.openModal();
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
    const count = ausbildungSystem.getUnreadCount() + crisisUrgent + ihkReady;
    if (count > 0) {
      this._badgeEl.textContent = crisisUrgent ? '!' : String(count);
      this._badgeEl.style.display = 'inline-flex';
    } else {
      this._badgeEl.style.display = 'none';
    }
  }

  /* ---------------- 4-Tab Smartphone UI ---------------- */

  openModal(tab = null) {
    if (tab) this._activeTab = tab;
    if (this._modal) {
      this._renderModal();
      return;
    }

    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position: fixed; inset: 0; z-index: 95;
      background: rgba(2, 6, 23, 0.82);
      backdrop-filter: blur(8px);
      display: flex; align-items: center; justify-content: center;
      padding: 12px;
      pointer-events: auto;
    `;
    overlay.addEventListener('pointerdown', (e) => e.stopPropagation());
    overlay.addEventListener('pointermove', (e) => e.stopPropagation());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.closeModal();
    });

    const card = document.createElement('div');
    card.dir = 'rtl';
    card.style.cssText = `
      width: 100%;
      max-width: 580px;
      max-height: 88dvh;
      display: flex;
      flex-direction: column;
      background: linear-gradient(160deg, #0f172a 0%, #16223a 100%);
      border: 1px solid rgba(56, 189, 248, 0.36);
      border-radius: 18px;
      padding: 14px;
      color: #f8fafc;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7);
    `;
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    this._modal = overlay;
    this._modalCard = card;
    this._renderModal();
  }

  _renderModal() {
    if (!this._modalCard) return;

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

    const tabs = [
      { id: 'career', label: '🎓 المسار', dot: !reportDone || inCrisis || ihkUnlocked },
      { id: 'budget', label: '💶 الميزانية', dot: bills.overdueBills > 0 },
      { id: 'shop', label: '🛒 التطويرات', dot: false },
      { id: 'messages', label: `📩 الرسائل${unreadMsgs ? ` (${unreadMsgs})` : ''}`, dot: unreadMsgs > 0 }
    ];

    let bodyHtml = '';

    if (this._activeTab === 'career') {
      const trustColor = rank.trust >= 65 ? '#4ade80' : rank.trust >= 40 ? '#fbbf24' : '#f87171';
      const weekNum = ausbildungSystem.getCurrentWeek();
      const canFreelanceNow = ausbildungSystem.hasUpgrade('thinkpad') || sched.isWeekend;
      const doneFreelanceToday = career.lastFreelanceDay === sched.day;

      const crisisBannerHtml = inCrisis
        ? `
          <div style="background:rgba(127,29,29,0.45); border:1.5px solid #ef4444; border-radius:12px; padding:11px; margin-bottom:10px;">
            <div style="font-weight:900; color:#fecaca; font-size:0.88rem; margin-bottom:4px;">
              🚨 إنذار نهائي (Abmahnung 3/3) — عقدك بخطر!
            </div>
            <div style="font-size:0.76rem; color:#fde2e2; margin-bottom:8px; line-height:1.4;">
              Herr Schneider بانتظارك لجلسة إنقاذ عاجلة — أثبت كفاءتك لتصفير الإنذارات قبل فسخ العقد.
            </div>
            <button data-act="crisisRescue" style="
              width:100%; padding:9px; border-radius:9px; border:none; cursor:pointer;
              background:linear-gradient(135deg, #ef4444, #b91c1c); color:#fff;
              font-weight:800; font-size:0.82rem;
            ">⚡ دخول جلسة الإنقاذ الآن</button>
          </div>
        `
        : '';

      let ihkCardHtml = '';
      if (career.ihkPassed) {
        ihkCardHtml = `
          <div style="background:rgba(20,83,45,0.3); border:1px solid rgba(250,204,21,0.55); border-radius:12px; padding:10px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <div>
              <div style="font-weight:800; color:#fde68a; font-size:0.85rem;">🏆 خريج IHK معتمد (Note ${career.ihkGrade || '1,7'})</div>
              <div style="font-size:0.73rem; color:#bbf7d0;">راتب موظف كامل نشط: ${rank.monthlySalary} €/شهر</div>
            </div>
            <button data-act="viewCert" style="
              padding:7px 11px; border-radius:9px; border:none; cursor:pointer;
              background:#eab308; color:#1e293b; font-weight:800; font-size:0.76rem; white-space:nowrap;
            ">📜 الشهادة</button>
          </div>
        `;
      } else if (ihkUnlocked) {
        ihkCardHtml = `
          <div style="background:rgba(8,47,73,0.55); border:1.5px solid #38bdf8; border-radius:12px; padding:11px; margin-bottom:10px;">
            <div style="font-weight:900; color:#fde68a; font-size:0.88rem; margin-bottom:4px;">
              🎓 امتحان التخرّج الرسمي جاهز (IHK Abschlussprüfung)
            </div>
            <div style="font-size:0.75rem; color:#cbd5e1; margin-bottom:8px;">
              تجاوزه لتحصل على شهادة الـ IHK وتقفز براتبك إلى 2400 € شهرياً + مكافأة 250 €!
            </div>
            <button data-act="ihkOfficial" style="
              width:100%; padding:10px; border-radius:10px; border:none; cursor:pointer;
              background:linear-gradient(135deg, #facc15, #eab308); color:#1e293b;
              font-weight:900; font-size:0.84rem;
            ">🏆 بدء امتحان التخرّج الرسمي الآن</button>
          </div>
        `;
      } else {
        const mPct = Math.min(100, Math.round((rank.monthCount / IHK_REQ_MONTH) * 100));
        const xPct = Math.min(100, Math.round((rank.xp / IHK_REQ_XP) * 100));
        ihkCardHtml = `
          <div style="background:#162032; border:1px solid #334155; border-radius:12px; padding:10px; margin-bottom:10px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
              <strong style="font-size:0.82rem; color:#fde68a;">🎓 هدف التخرّج: امتحان IHK</strong>
              <span style="font-size:0.7rem; color:#94a3b8;">الشهر ${rank.monthCount}/${IHK_REQ_MONTH} · ${rank.xp}/${IHK_REQ_XP} XP</span>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-bottom:8px;">
              <div style="height:6px; background:#0f172a; border-radius:999px; overflow:hidden;">
                <div style="width:${mPct}%; height:100%; background:#38bdf8;"></div>
              </div>
              <div style="height:6px; background:#0f172a; border-radius:999px; overflow:hidden;">
                <div style="width:${xPct}%; height:100%; background:#4ade80;"></div>
              </div>
            </div>
            <button data-act="ihkPractice" style="
              width:100%; padding:8px; border-radius:9px; border:1px solid rgba(250,204,21,0.4);
              background:rgba(250,204,21,0.12); color:#fde68a;
              font-weight:800; font-size:0.77rem; cursor:pointer;
            ">🧪 تجربة امتحان IHK التجريبي (Probeprüfung · +20 XP)</button>
          </div>
        `;
      }

      bodyHtml = `
        ${crisisBannerHtml}

        <div style="background:rgba(2,6,23,0.52); border:1px solid rgba(56,189,248,0.28); border-radius:12px; padding:11px; margin-bottom:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <div>
              <div style="font-size:0.74rem; color:#94a3b8;">📅 ${sched.dayNameAr} · ${timeSystem.getFormattedDate()} (الأسبوع ${weekNum})</div>
              <div style="font-weight:800; font-size:0.95rem; color:#38bdf8; margin-top:2px;">${sched.labelAr}</div>
            </div>
            <span style="background:rgba(56,189,248,0.16); color:#7dd3fc; border:1px solid rgba(56,189,248,0.35); border-radius:999px; padding:4px 10px; font-size:0.72rem; font-weight:800; white-space:nowrap;">
              الشهر ${rank.monthCount}
            </span>
          </div>
        </div>

        <div style="background:#162032; border:1px solid #334155; border-radius:12px; padding:11px; margin-bottom:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <strong style="font-size:0.9rem;">${rank.titleAr}</strong>
            <span style="color:#4ade80; font-weight:800; font-size:0.84rem;">الراتب: ${rank.monthlySalary} €/شهر</span>
          </div>

          <div style="font-size:0.76rem; color:#cbd5e1; display:flex; justify-content:space-between; margin-bottom:4px;">
            <span>ثقة شركة TechNova IT</span>
            <strong style="color:${trustColor};">${rank.trust}%</strong>
          </div>
          <div style="height:8px; background:#0f172a; border-radius:999px; overflow:hidden; margin-bottom:10px;">
            <div style="width:${rank.trust}%; height:100%; background:${trustColor}; transition:width 0.25s;"></div>
          </div>

          <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:6px; text-align:center;">
            <div style="background:#0f172a; border-radius:8px; padding:7px;">
              <div style="color:#38bdf8; font-weight:800; font-size:0.88rem;">${rank.xp} XP</div>
              <div style="color:#94a3b8; font-size:0.68rem;">خبرة IT</div>
            </div>
            <div style="background:#0f172a; border-radius:8px; padding:7px;">
              <div style="color:${rank.warnings > 0 ? '#f87171' : '#4ade80'}; font-weight:800; font-size:0.88rem;">${rank.warnings} / 3</div>
              <div style="color:#94a3b8; font-size:0.68rem;">إنذارات Abmahnung</div>
            </div>
            <div style="background:#0f172a; border-radius:8px; padding:7px;">
              <div style="color:#fbbf24; font-weight:800; font-size:0.88rem;">${career.totalShifts}</div>
              <div style="color:#94a3b8; font-size:0.68rem;">أيام مكتملة</div>
            </div>
          </div>
        </div>

        ${ihkCardHtml}

        <div style="display:flex; flex-direction:column; gap:8px;">
          <button data-act="berichtsheft" ${reportDone ? 'disabled' : ''} style="
            width:100%; padding:10px 12px; border-radius:10px; border:none; cursor:${reportDone ? 'default' : 'pointer'};
            background:${reportDone ? '#1e293b' : 'linear-gradient(135deg, #22c55e, #15803d)'};
            color:${reportDone ? '#94a3b8' : '#022c22'}; font-weight:800; font-size:0.83rem;
          ">
            ${reportDone ? '✅ تم تسليم Berichtsheft لهذا الأسبوع' : '📝 كتابة وتسليم دفتر التقارير Berichtsheft (+6 ثقة · +18 XP)'}
          </button>

          <button data-act="freelance" ${(!canFreelanceNow || doneFreelanceToday) ? 'disabled' : ''} style="
            width:100%; padding:10px 12px; border-radius:10px; border:1px solid rgba(56,189,248,0.35);
            cursor:${(!canFreelanceNow || doneFreelanceToday) ? 'default' : 'pointer'};
            background:${(!canFreelanceNow || doneFreelanceToday) ? '#1e293b' : 'rgba(2,132,199,0.28)'};
            color:${(!canFreelanceNow || doneFreelanceToday) ? '#94a3b8' : '#e0f2fe'};
            font-weight:800; font-size:0.82rem;
          ">
            ${
              doneFreelanceToday
                ? '✓ أنجزت مشروع Freelance اليوم'
                : canFreelanceNow
                  ? `💻 مشروع برمجي جانبي سريع (+${ausbildungSystem.hasUpgrade('thinkpad') ? '75' : '48'} € · 90 د)`
                  : '🔒 مشاريع Freelance متاحة بالعطلة أو عبر لابتوب الشقة'
            }
          </button>
        </div>
      `;
    } else if (this._activeTab === 'budget') {
      const meals = getFridgeMeals();
      const pfandCount = getPfandCount();
      const pfandVal = (pfandCount * 0.25).toFixed(2).replace('.', ',');

      const txHtml = (career.transactions || [])
        .map((tx) => {
          const pos = tx.amount >= 0;
          return `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 8px; background:#0f172a; border-radius:8px; font-size:0.78rem;">
              <span><span style="color:#64748b;">[يوم ${tx.day}]</span> ${tx.title}</span>
              <strong style="color:${pos ? '#4ade80' : '#f87171'}; direction:ltr;">${pos ? '+' : ''}${tx.amount} €</strong>
            </div>
          `;
        })
        .join('');

      bodyHtml = `
        <div style="background:rgba(2,6,23,0.55); border:1px solid rgba(74,222,128,0.3); border-radius:12px; padding:12px; margin-bottom:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div>
              <div style="font-size:0.75rem; color:#94a3b8;">الرصيد البنكي الحالي</div>
              <div style="font-size:1.35rem; font-weight:900; color:#4ade80;">${moneyStr} €</div>
            </div>
            <div style="text-align:left;">
              <div style="font-size:0.72rem; color:#94a3b8;">الراتب والفواتير بعد</div>
              <div style="font-size:0.95rem; font-weight:800; color:#fbbf24;">${bills.daysUntilPayday} يوم</div>
            </div>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-top:10px; font-size:0.77rem;">
            <div style="background:#162032; padding:6px 8px; border-radius:8px;">الراتب الشهري: <strong style="color:#4ade80;">+${bills.salary} €</strong></div>
            <div style="background:#162032; padding:6px 8px; border-radius:8px;">إيجار WG-Miete: <strong style="color:#f87171;">-${bills.rent} €</strong></div>
            <div style="background:#162032; padding:6px 8px; border-radius:8px;">Deutschlandticket: <strong style="color:#f87171;">-${bills.ticket} €</strong></div>
            <div style="background:#162032; padding:6px 8px; border-radius:8px;">كهرباء وإنترنت: <strong style="color:#f87171;">-${bills.utilities} €</strong></div>
          </div>
          <div style="margin-top:8px; font-size:0.78rem; color:#cbd5e1; text-align:center;">
            صافي التوفير الشهري المتوقع: <strong style="color:#38bdf8;">+${bills.net} €</strong>
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:7px; margin-bottom:10px;">
          <div style="background:#162032; border:1px solid #334155; border-radius:10px; padding:8px 10px; font-size:0.78rem;">
            <div style="color:#94a3b8; font-size:0.7rem;">🧊 وجبات الثلاجة (EDEKA)</div>
            <strong style="color:${meals > 0 ? '#4ade80' : '#f87171'}; font-size:0.9rem;">${meals} وجبات</strong>
          </div>
          <div style="background:#162032; border:1px solid #334155; border-radius:10px; padding:8px 10px; font-size:0.78rem;">
            <div style="color:#94a3b8; font-size:0.7rem;">♻️ قناني Pfand الفارغة</div>
            <strong style="color:#fbbf24; font-size:0.9rem;">${pfandCount} 🍾 (${pfandVal} €)</strong>
          </div>
        </div>

        ${
          bills.overdueBills > 0
            ? `<button data-act="payOverdue" style="
                width:100%; margin-bottom:10px; padding:10px; border-radius:10px; border:none; cursor:pointer;
                background:#dc2626; color:#fff; font-weight:800; font-size:0.84rem;
              ">⚠️ تسديد فواتير متأخرة الآن (-${bills.overdueBills} €)</button>`
            : ''
        }

        <div style="font-size:0.78rem; font-weight:700; color:#94a3b8; margin-bottom:6px;">آخر الحركات المالية</div>
        <div style="display:flex; flex-direction:column; gap:5px;">
          ${txHtml || '<div style="color:#64748b; font-size:0.8rem;">لا توجد حركات بعد</div>'}
        </div>
      `;
    } else if (this._activeTab === 'shop') {
      const itemsHtml = UPGRADES_CATALOG.map((u) => {
        const owned = ausbildungSystem.hasUpgrade(u.id);
        const locked = Boolean(u.requires && !ausbildungSystem.hasUpgrade(u.requires));
        const canAfford = money >= u.price;
        return `
          <div style="background:#162032; border:1px solid ${owned ? '#22c55e' : '#334155'}; border-radius:11px; padding:10px; display:flex; justify-content:space-between; align-items:center; gap:10px;">
            <div>
              <div style="font-weight:800; font-size:0.85rem;">${u.icon} ${u.nameAr}</div>
              <div style="font-size:0.74rem; color:#94a3b8; margin-top:2px;">${u.descAr}</div>
            </div>
            <button data-buy="${u.id}" ${(owned || locked) ? 'disabled' : ''} style="
              padding:7px 11px; border-radius:9px; border:none; white-space:nowrap;
              cursor:${(owned || locked) ? 'default' : 'pointer'};
              font-weight:800; font-size:0.78rem;
              background:${owned ? '#14532d' : locked ? '#334155' : canAfford ? '#0284c7' : '#475569'};
              color:${owned ? '#86efac' : '#fff'};
            ">
              ${owned ? '✓ مملوك' : locked ? '🔒 مقفل' : `${u.price} €`}
            </button>
          </div>
        `;
      }).join('');

      bodyHtml = `
        <div style="font-size:0.78rem; color:#cbd5e1; margin-bottom:8px;">
          استثمر راتبك بتطويرات تسرّع تقدّمك وتفتح عقود Freelance أقوى (رصيدك: <strong style="color:#4ade80;">${moneyStr} €</strong>):
        </div>
        <div style="display:flex; flex-direction:column; gap:8px;">${itemsHtml}</div>
      `;
    } else {
      const msgHtml = career.messages
        .map(
          (m) => `
          <div style="background:#162032; border:1px solid ${m.answered ? '#334155' : 'rgba(56,189,248,0.45)'}; border-radius:11px; padding:10px; margin-bottom:8px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span style="font-weight:800; color:#38bdf8; font-size:0.83rem;">${m.from}</span>
              <span style="font-size:0.7rem; color:#64748b;">يوم ${m.day || 1}</span>
            </div>
            <div style="font-size:0.82rem; margin:5px 0 8px; line-height:1.45;">${m.text}</div>
            ${
              m.answered
                ? `<div style="color:#4ade80; font-size:0.75rem; font-weight:700; background:rgba(20,83,45,0.25); padding:6px 8px; border-radius:8px;">${m.outcome || '✓ تم الرد'}</div>`
                : `<div style="display:flex; gap:6px; flex-wrap:wrap;">
                    ${(m.choices || [])
                      .map(
                        (c, idx) => `
                      <button data-mid="${m.id}" data-cidx="${idx}" style="
                        padding:6px 10px; border-radius:8px; border:none; cursor:pointer;
                        background:#0284c7; color:#fff; font-size:0.75rem; font-weight:700;
                      ">${c.label}</button>
                    `
                      )
                      .join('')}
                  </div>`
            }
          </div>
        `
        )
        .join('');

      bodyHtml = msgHtml || '<div style="color:#64748b; text-align:center; padding:20px;">لا توجد رسائل حالياً</div>';
    }

    this._modalCard.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
        <strong style="font-size:0.96rem;">📱 هاتف الأوسبيلدونغ (MeinWeg OS)</strong>
        <button id="phone-close" style="background:#ef4444; color:#fff; border:none; border-radius:8px; padding:4px 10px; font-weight:800; cursor:pointer;">✕</button>
      </div>

      <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:5px; margin-bottom:10px;">
        ${tabs
          .map(
            (t) => `
          <button data-tab="${t.id}" style="
            position:relative; padding:7px 4px; border-radius:9px; border:none; cursor:pointer;
            font-size:0.74rem; font-weight:800;
            background:${this._activeTab === t.id ? '#0284c7' : '#1e293b'};
            color:${this._activeTab === t.id ? '#fff' : '#cbd5e1'};
          ">
            ${t.label}
            ${t.dot ? '<span style="position:absolute; top:3px; left:4px; width:7px; height:7px; border-radius:50%; background:#ef4444;"></span>' : ''}
          </button>
        `
          )
          .join('')}
      </div>

      <div style="overflow-y:auto; padding-inline-end:2px;">
        ${bodyHtml}
      </div>
    `;

    this._modalCard.querySelector('#phone-close')?.addEventListener('click', () => this.closeModal());

    this._modalCard.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._activeTab = btn.dataset.tab;
        this.playTone('click');
        this._renderModal();
      });
    });

    this._modalCard.querySelector('[data-act="crisisRescue"]')?.addEventListener('click', () => {
      this.playTone('click');
      this.closeModal();
      openCrisisRescueModal({
        onClose: () => {
          this._updateBadge();
          eventBus.emit('hud:refresh');
        }
      });
    });

    this._modalCard.querySelector('[data-act="ihkOfficial"]')?.addEventListener('click', () => {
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

    this._modalCard.querySelector('[data-act="ihkPractice"]')?.addEventListener('click', () => {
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

    this._modalCard.querySelector('[data-act="viewCert"]')?.addEventListener('click', () => {
      this.playTone('click');
      this.closeModal();
      openIHKCertificateModal({
        onClose: () => this.openModal('career')
      });
    });

    this._modalCard.querySelector('[data-act="berichtsheft"]')?.addEventListener('click', () => {
      const res = ausbildungSystem.submitBerichtsheft();
      this.playTone(res.ok ? 'cash' : 'click');
      eventBus.emit('ui:toast', res.msg);
      this._renderModal();
    });

    this._modalCard.querySelector('[data-act="freelance"]')?.addEventListener('click', () => {
      const res = ausbildungSystem.doFreelanceGig();
      this.playTone(res.ok ? 'cash' : 'click');
      eventBus.emit('ui:toast', res.msg);
      this._renderModal();
    });

    this._modalCard.querySelector('[data-act="payOverdue"]')?.addEventListener('click', () => {
      const res = ausbildungSystem.payOverdueBills();
      this.playTone(res.ok ? 'cash' : 'click');
      eventBus.emit('ui:toast', res.msg);
      this._renderModal();
    });

    this._modalCard.querySelectorAll('[data-buy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = ausbildungSystem.buyUpgrade(btn.dataset.buy);
        this.playTone(res.ok ? 'cash' : 'click');
        eventBus.emit('ui:toast', res.msg);
        this._renderModal();
      });
    });

    this._modalCard.querySelectorAll('[data-mid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ch = ausbildungSystem.answerMessage(btn.dataset.mid, Number(btn.dataset.cidx));
        if (!ch) return;
        this.playTone(ch.money ? 'cash' : 'click');
        if (!ch.resultText) eventBus.emit('ui:toast', '📩 تم إرسال الرد');
        this._renderModal();
      });
    });

    this._updateBadge();
  }

  closeModal() {
    if (this._modal) {
      this._modal.remove();
      this._modal = null;
      this._modalCard = null;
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
