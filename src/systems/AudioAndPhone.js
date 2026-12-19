import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';

class AudioAndPhoneSystem {
  constructor() {
    this._ctx = null;
    this._ambientGain = null;
    this._initialized = false;
    this._unsubs = [];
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

  _getVolumes() {
    const s = gameState.state.settings || {};
    const master = typeof s.masterVolume === 'number' ? s.masterVolume : 0.8;
    const sfx = typeof s.sfxVolume === 'number' ? s.sfxVolume : 0.8;
    const music = typeof s.musicVolume === 'number' ? s.musicVolume : 0.4;
    const muted = Boolean(s.muted);
    return {
      sfx: muted ? 0 : Math.max(0, Math.min(1, master * sfx)),
      music: muted ? 0 : Math.max(0, Math.min(1, master * music))
    };
  }

  _ensureContext() {
    if (this._initialized) return this._ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    this._ctx = new AudioCtx();
    this._ambientGain = this._ctx.createGain();
    this._ambientGain.gain.value = 0;
    this._ambientGain.connect(this._ctx.destination);
    this._startAmbientHum();
    this._initialized = true;
    return this._ctx;
  }

  _startAmbientHum() {
    if (!this._ctx || !this._ambientGain) return;
    const osc = this._ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 58;
    const filter = this._ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 140;
    osc.connect(filter);
    filter.connect(this._ambientGain);
    osc.start();
    this.syncVolumes();
  }

  syncVolumes() {
    const { music } = this._getVolumes();
    if (this._ambientGain && this._ctx) {
      this._ambientGain.gain.setTargetAtTime(music * 0.04, this._ctx.currentTime, 0.1);
    }
  }

  playTone(type = 'click') {
    const { sfx } = this._getVolumes();
    if (sfx <= 0) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (type === 'step') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(115, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.06);
      gain.gain.setValueAtTime(0.08 * sfx, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    } else if (type === 'typing') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(520 + Math.random() * 140, now);
      gain.gain.setValueAtTime(0.03 * sfx, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.04);
    } else if (type === 'shower') {
      const bufferSize = ctx.sampleRate * 0.25;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * 0.35;
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1100;
      gain.gain.setValueAtTime(0.14 * sfx, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620, now);
      gain.gain.setValueAtTime(0.06 * sfx, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    }
  }

  mount() {
    this.unmount();
    this._mountButton();

    let lastStepAt = 0;
    this._unsubs.push(
      eventBus.on('input:move', ({ x, y }) => {
        if (Math.hypot(x || 0, y || 0) > 0.25) {
          const now = performance.now();
          if (now - lastStepAt > 380) {
            lastStepAt = now;
            this.playTone('step');
          }
        }
      }),
      eventBus.on('laptop:open', () => this.playTone('typing')),
      eventBus.on('interaction:trigger', (t) => {
        if (!t) return;
        if (t.id === 'shower' || t.id === 'sink') this.playTone('shower');
        else if (t.id === 'laptop') this.playTone('typing');
        else this.playTone('click');
      }),
      eventBus.on('settings:changed', () => this.syncVolumes())
    );
  }

  _mountButton() {
    const btn = document.createElement('button');
    btn.id = 'azubi-phone-btn';
    btn.textContent = '📱 الهاتف والميزانية';
    btn.style.cssText = `
      position: fixed;
      bottom: 84px;
      right: 170px;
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
    this.closeModal();
    this._phoneBtn?.remove();
    this._phoneBtn = null;
  }
}

export const audioAndPhone = new AudioAndPhoneSystem();

