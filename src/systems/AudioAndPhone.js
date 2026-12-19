import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { settingsSystem } from './SettingsSystem.js';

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
    this._modal = null;

    this._messages = [
      {
        id: 'm1',
        from: 'Herr Weber (Firma)',
        text: 'تذكير: سلّم تقرير Berichtsheft قبل نهاية الأسبوع.',
        answered: false,
        choices: [
          { label: 'تم، رح سلّمه اليوم (+مزاج)', mood: 6, money: 0 },
          { label: 'أطلب تمديد بسيط (-مزاج)', mood: -5, money: 0 }
        ]
      },
      {
        id: 'm2',
        from: 'Mama',
        text: 'كيف الأكل معك بألمانيا؟ لا تنسَ تشتري خضار وفواكه.',
        answered: false,
        choices: [
          { label: 'تمام يا أمي، عم أطبخ (-12 €، +مزاج)', mood: 8, money: -12 },
          { label: 'مشغول هلق بالبرمجة', mood: -2, money: 0 }
        ]
      },
      {
        id: 'm3',
        from: 'Lukas (Azubi-Freund)',
        text: 'بدنا نعمل مراجعة C++ أونلاين، تشارك؟',
        answered: false,
        choices: [
          { label: 'يلا، مكافأة بسيطة (+15 €)', mood: 5, money: 15 },
          { label: 'المرة الجاية', mood: 0, money: 0 }
        ]
      }
    ];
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

    // buffer ضجيج مشترك (ثانيتين)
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

    // شارع بعيد: ضجيج مفلتر بشكل ناعم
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

    // طنين الثلاجة (يُسمع على السماعات لأنه بتردد أعلى)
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

      default: // click
        this._tone(ctx, { dur: 0.09, freq: 880, freqEnd: 760, type: 'sine', gain: 0.22 * v });
        break;
    }
  }

  /* ---------------- mount / unmount ---------------- */

  mount() {
    this.unmount();
    this._mountButton();

    // فتح الصوت بأول لمسة (شرط المتصفح/الـ WebView)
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
        if (t.id === 'laptop') return; // laptop:open بيشغّل صوت الكتابة
        this.playTone(map[t.id] || 'click');
      }),
      eventBus.on('settings:changed', () => this.syncVolumes())
    );

    // جهّز الصوت فوراً (إذا في تفاعل سابق بيشتغل مباشرة)
    this._resume();
  }

  _mountButton() {
    const btn = document.createElement('button');
    btn.id = 'azubi-phone-btn';
    btn.textContent = '📱 الهاتف والميزانية';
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
    `;
    btn.addEventListener('click', () => {
      this.playTone('click');
      this.openModal();
    });
    document.body.appendChild(btn);
    this._phoneBtn = btn;
  }

  openModal() {
    if (this._modal) return;
    const p = gameState.state.player;
    const money = p.money ?? 850;

    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position: fixed; inset: 0; z-index: 95;
      background: rgba(2, 6, 23, 0.8);
      display: flex; align-items: center; justify-content: center; padding: 14px;
    `;
    overlay.addEventListener('pointerdown', (e) => e.stopPropagation());

    const msgHtml = this._messages
      .map(
        (m) => `
        <div style="background:#1e293b; border:1px solid #334155; border-radius:10px; padding:10px; margin-bottom:8px;">
          <div style="font-weight:700; color:#38bdf8; font-size:0.85rem;">${m.from}</div>
          <div style="font-size:0.84rem; margin:4px 0 8px;">${m.text}</div>
          ${
            m.answered
              ? `<div style="color:#4ade80; font-size:0.78rem;">✓ تم الرد</div>`
              : `<div style="display:flex; gap:6px; flex-wrap:wrap;">
                  ${m.choices
                    .map(
                      (c, idx) => `
                    <button data-mid="${m.id}" data-cidx="${idx}" style="
                      padding:5px 9px; border-radius:7px; border:none; cursor:pointer;
                      background:#0284c7; color:#fff; font-size:0.76rem; font-weight:600;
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

    overlay.innerHTML = `
      <div style="width:100%; max-width:560px; max-height:85dvh; overflow-y:auto; background:#0f172a; border:1px solid #334155; border-radius:16px; padding:14px; color:#f8fafc;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
          <strong>📱 إشعارات الهاتف والملخص الشهري</strong>
          <button id="phone-close" style="background:#ef4444; color:#fff; border:none; border-radius:8px; padding:4px 10px; cursor:pointer;">✕</button>
        </div>

        <div style="background:#162032; border-radius:10px; padding:10px; margin-bottom:12px; font-size:0.82rem;">
          <div>الرصيد الحالي: <strong style="color:#4ade80;">${money} €</strong></div>
          <div style="color:#94a3b8; margin-top:4px;">
            Ausbildungsvergütung: +850 € | WG-Miete: -420 € | Einkauf: -120 € | Internet: -35 € | Deutschlandticket: -49 €
          </div>
        </div>

        ${msgHtml}
      </div>
    `;

    overlay.querySelector('#phone-close').addEventListener('click', () => this.closeModal());
    overlay.querySelectorAll('[data-mid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const msg = this._messages.find((x) => x.id === btn.dataset.mid);
        const choice = msg?.choices?.[Number(btn.dataset.cidx)];
        if (!msg || !choice || msg.answered) return;
        msg.answered = true;
        p.money = (p.money ?? 850) + choice.money;
        if (p.needs) {
          p.needs.mood = Math.max(0, Math.min(100, (p.needs.mood ?? 80) + choice.mood));
        }
        this.playTone('click');
        eventBus.emit('hud:refresh');
        eventBus.emit('ui:toast', '📩 تم إرسال الرد');
        this.closeModal();
        this.openModal();
      });
    });

    document.body.appendChild(overlay);
    this._modal = overlay;
  }

  closeModal() {
    if (this._modal) {
      this._modal.remove();
      this._modal = null;
    }
  }

  unmount() {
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
    if (this._ambientGain && this._ctx) {
      this._ambientGain.gain.setTargetAtTime(0, this._ctx.currentTime, 0.05);
    }
  }
}

export const audioAndPhone = new AudioAndPhoneSystem();
