import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from '../systems/TimeSystem.js';

export class LaptopUI {
  constructor() {
    this._el = null;
    this._activeTab = 'mail';
    this._heaterLevel = 3;
    this._emails = [
      {
        id: 1,
        from: 'Herr Weber (Ausbilder)',
        subject: 'Willkommen im Team! – الأسبوع الأول',
        body: 'أهلاً بك في التدريب المهني (Fachinformatiker). لا تنسَ كتابة تقريرك الأسبوعي في تطبيق Berichtsheft وإنجاز مهمة البرمجة اليومية.',
        read: false
      },
      {
        id: 2,
        from: 'Berufsschule IT',
        subject: 'جدول الدوام المدرسي',
        body: 'الدوام المدرسي يبدأ قريباً. راجع أساسيات الشبكات (IP/Subnetting) و C++ لتكون جاهزاً.',
        read: false
      },
      {
        id: 3,
        from: 'Hausverwaltung',
        subject: 'تأكيد استلام إيجار الغرفة',
        body: 'تم استلام إيجار الشهر الأول بنجاح (420 €). التدفئة والإنترنت مشمولان بالعقد.',
        read: true
      }
    ];
    this._tasks = [
      {
        id: 't1',
        title: 'إصلاح خطأ حلقة C++',
        question: 'ما ناتج: for(int i=0; i<3; i++) sum += i; (إذا sum=0)؟',
        options: ['3', '6', '2'],
        answer: 0,
        reward: 25,
        done: false
      },
      {
        id: 't2',
        title: 'أساسيات الشبكات (IP)',
        question: 'أي بورت يُستخدم افتراضياً لبروتوكول HTTPS؟',
        options: ['80', '443', '22'],
        answer: 1,
        reward: 30,
        done: false
      },
      {
        id: 't3',
        title: 'أوامر Linux',
        question: 'أي أمر يُظهر المسار الحالي في الطرفية (Terminal)؟',
        options: ['ls', 'cd', 'pwd'],
        answer: 2,
        reward: 20,
        done: false
      }
    ];
    this._reportSubmittedToday = false;

    // Listen directly for radiator & bed without touching other files
    if (window.__azubiRoomUnsub) window.__azubiRoomUnsub();
    window.__azubiRoomUnsub = eventBus.on('interaction:trigger', (target) => {
      if (!target || this._el) return;
      if (target.id === 'radiator') {
        setTimeout(() => document.querySelector('.toast')?.remove(), 0);
        this.openRadiator();
      } else if (target.id === 'bed') {
        setTimeout(() => document.querySelector('.toast')?.remove(), 0);
        this.openSleep();
      }
    });
  }

  _createOverlay() {
    this._el = document.createElement('div');
    this._el.id = 'azubi-os-overlay';
    this._el.style.cssText = `
      position: fixed; inset: 0; z-index: 90;
      background: rgba(2, 6, 23, 0.82);
      backdrop-filter: blur(10px);
      display: flex; align-items: center; justify-content: center;
      padding: 14px; font-family: system-ui, sans-serif; color: #f8fafc;
    `;
    // Prevent 3D camera from rotating while modal is open
    this._el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this._el.addEventListener('pointermove', (e) => e.stopPropagation());
    document.body.appendChild(this._el);
  }

  open() {
    if (this._el) return;
    this._createOverlay();
    this._render();
  }

  openRadiator() {
    if (this._el) return;
    this._createOverlay();
    const temps = ['14°C (مطفأة)', '16°C (باردة)', '18°C (معتدلة)', '20°C (مثالية)', '22°C (دافئة)', '25°C (حارة)'];

    const renderHeater = () => {
      this._el.innerHTML = `
        <div style="
          width: 100%; max-width: 420px; background: #0f172a;
          border: 1.5px solid #334155; border-radius: 16px; padding: 18px;
          box-shadow: 0 20px 50px rgba(0,0,0,0.65); text-align: center;
        ">
          <div style="font-size: 1.3rem; font-weight: 800; margin-bottom: 6px;">🔥 التحكم بالتدفئة (Heizung)</div>
          <div style="font-size: 0.9rem; color: #94a3b8; margin-bottom: 14px;">
            الحرارة الحالية: <strong style="color:#fb923c;">${temps[this._heaterLevel]}</strong>
          </div>
          <div style="display:flex; justify-content:center; gap:8px; margin-bottom: 18px;">
            ${[0, 1, 2, 3, 4, 5].map((lvl) => `
              <button data-lvl="${lvl}" style="
                width: 46px; height: 46px; border-radius: 12px; border: none; cursor: pointer;
                font-weight: 800; font-size: 1rem;
                background: ${this._heaterLevel === lvl ? '#ea580c' : '#1e293b'};
                color: #fff; box-shadow: ${this._heaterLevel === lvl ? '0 0 12px #ea580c88' : 'none'};
              ">${lvl}</button>
            `).join('')}
          </div>
          <button id="modal-close" style="
            width: 100%; padding: 10px; border-radius: 10px; border: none;
            background: #334155; color: #fff; font-weight: 700; cursor: pointer;
          ">حفظ وإغلاق</button>
        </div>
      `;

      this._el.querySelectorAll('[data-lvl]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this._heaterLevel = Number(btn.dataset.lvl);
          const needs = gameState.state.player.needs;
          if (needs && this._heaterLevel === 3) {
            needs.stress = Math.max(0, (needs.stress ?? 15) - 3);
            eventBus.emit('hud:refresh');
          }
          renderHeater();
        });
      });

      this._el.querySelector('#modal-close').addEventListener('click', () => {
        this.close();
        eventBus.emit('ui:toast', `🔥 تم ضبط التدفئة على الدرجة ${this._heaterLevel}`);
      });
    };

    renderHeater();
  }

  openSleep() {
    if (this._el) return;
    this._createOverlay();
    const energy = Math.round(gameState.state.player.needs?.energy ?? 90);

    this._el.innerHTML = `
      <div style="
        width: 100%; max-width: 420px; background: #0f172a;
        border: 1.5px solid #334155; border-radius: 16px; padding: 20px;
        box-shadow: 0 20px 50px rgba(0,0,0,0.65); text-align: center;
      ">
        <div style="font-size: 2rem; margin-bottom: 6px;">🛏️</div>
        <div style="font-size: 1.25rem; font-weight: 800; margin-bottom: 6px;">النوم حتى صباح الغد؟</div>
        <div style="font-size: 0.88rem; color: #94a3b8; margin-bottom: 16px; line-height: 1.5;">
          طاقتك الحالية: <strong style="color:#38bdf8;">${energy}%</strong><br>
          سيتم شحن الطاقة لـ 100% وتقليل التوتر والانتقال لليوم التالي (07:00).
        </div>
        <div style="display:flex; gap:10px;">
          <button id="sleep-confirm" style="
            flex: 1; padding: 11px; border-radius: 10px; border: none;
            background: #0284c7; color: #fff; font-weight: 700; cursor: pointer;
          ">نعم، نم الآن 🌙</button>
          <button id="sleep-cancel" style="
            flex: 1; padding: 11px; border-radius: 10px; border: none;
            background: #334155; color: #fff; font-weight: 700; cursor: pointer;
          ">إلغاء</button>
        </div>
      </div>
    `;
    this._el.querySelector('#sleep-cancel').addEventListener('click', () => this.close());
    this._el.querySelector('#sleep-confirm').addEventListener('click', () => {
      const needs = gameState.state.player.needs;
      if (needs) {
        needs.energy = 100;
        needs.stress = Math.max(0, (needs.stress ?? 15) - 20);
        needs.hunger = Math.max(15, (needs.hunger ?? 80) - 15);
      }
      if (gameState.state.time) {
        gameState.state.time.day = (gameState.state.time.day ?? 1) + 1;
        gameState.state.time.hour = 7;
        gameState.state.time.minute = 0;
      }
      this._reportSubmittedToday = false;
      this.close();
      eventBus.emit('time:tick');
      eventBus.emit('hud:refresh');
      eventBus.emit('ui:toast', '☀️ صباح الخير! يوم جديد وطاقة 100%');
    });
  }

  close() {
    if (this._el) {
      this._el.remove();
      this._el = null;
    }
    eventBus.emit('laptop:close');
  }

  _render() {
    if (!this._el) return;
    const p = gameState.state.player;
    const unread = this._emails.filter((e) => !e.read).length;

    const tabs = [
      { id: 'mail', icon: '📧', label: `البريد${unread ? ` (${unread})` : ''}` },
      { id: 'report', icon: '📝', label: 'Berichtsheft' },
      { id: 'code', icon: '💻', label: 'مهمات IT' },
      { id: 'bank', icon: '🏦', label: 'البنك' }
    ];

    this._el.innerHTML = `
      <div style="
        width: 100%; max-width: 780px; height: 100%; max-height: 420px;
        background: #0f172a; border: 1.5px solid #334155; border-radius: 16px;
        display: flex; flex-direction: column; overflow: hidden;
        box-shadow: 0 20px 50px rgba(0,0,0,0.65);
      ">
        <div style="
          display: flex; align-items: center; justify-content: space-between;
          padding: 10px 16px; background: #1e293b; border-bottom: 1px solid #334155;
        ">
          <div style="display:flex; align-items:center; gap:8px; font-weight:700;">
            <span>🖥️</span>
            <span>Azubi OS v1.0</span>
            <span style="font-size:0.78rem; color:#94a3b8; font-weight:400;">
              • ${timeSystem.getFormattedTime()} • ${p.money ?? 850} €
            </span>
          </div>
          <button id="os-close" style="
            background: #ef4444; color: #fff; border: none; border-radius: 8px;
            padding: 5px 12px; font-weight: 700; cursor: pointer;
          ">إغلاق ✕</button>
        </div>

        <div style="display: flex; flex: 1; overflow: hidden;">
          <div style="
            width: 155px; background: #162032; border-left: 1px solid #334155;
            padding: 10px; display: flex; flex-direction: column; gap: 8px;
          ">
            ${tabs.map((t) => `
              <button data-tab="${t.id}" style="
                display:flex; align-items:center; gap:8px; width:100%;
                padding: 10px 10px; border-radius: 10px; border: none; cursor: pointer;
                text-align: right; font-weight: 600; font-size: 0.88rem;
                background: ${this._activeTab === t.id ? '#0284c7' : 'transparent'};
                color: ${this._activeTab === t.id ? '#fff' : '#cbd5e1'};
              ">
                <span>${t.icon}</span><span>${t.label}</span>
              </button>
            `).join('')}
          </div>

          <div id="os-content" style="flex: 1; padding: 14px; overflow-y: auto;">
            ${this._renderTabContent()}
          </div>
        </div>
      </div>
    `;

    this._el.querySelector('#os-close').addEventListener('click', () => this.close());
    this._el.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._activeTab = btn.dataset.tab;
        this._render();
      });
    });

    this._bindTabActions();
  }

  _renderTabContent() {
    if (this._activeTab === 'mail') {
      return this._emails.map((m) => `
        <div data-mail="${m.id}" style="
          padding: 12px; margin-bottom: 10px; border-radius: 10px; cursor: pointer;
          background: ${m.read ? '#1e293b' : '#172554'};
          border: 1px solid ${m.read ? '#334155' : '#38bdf8'};
        ">
          <div style="display:flex; justify-content:space-between; font-size:0.8rem; color:#94a3b8;">
            <span>${m.from}</span>
            <span>${m.read ? 'مقروء' : '🔵 جديد'}</span>
          </div>
          <div style="font-weight:700; margin: 4px 0;">${m.subject}</div>
          <div style="font-size:0.86rem; color:#cbd5e1; line-height:1.45;">${m.body}</div>
        </div>
      `).join('');
    }

    if (this._activeTab === 'report') {
      if (this._reportSubmittedToday) {
        return `
          <div style="padding:20px; text-align:center; background:#14532d55; border:1px solid #22c55e; border-radius:12px;">
            <div style="font-size:1.8rem;">✅</div>
            <div style="font-weight:700; margin-top:6px;">تم تسليم تقرير اليوم (Berichtsheft)!</div>
            <div style="font-size:0.85rem; color:#cbd5e1; margin-top:4px;">تمت زيادة التركيز وتقليل التوتر.</div>
          </div>
        `;
      }
      return `
        <div style="font-weight:700; margin-bottom:8px;">📝 دفتر التقارير (Berichtsheft)</div>
        <p style="font-size:0.85rem; color:#94a3b8; margin-bottom:10px;">
          اكتب ملخص ما تعلمته اليوم لتسليمه للمشرف (Ausbilder):
        </p>
        <textarea id="report-text" rows="4" placeholder="مثال: قمت بمراجعة أساسيات C++ وإعداد بيئة العمل..." style="
          width:100%; padding:10px; border-radius:10px; border:1px solid #475569;
          background:#1e293b; color:#f8fafc; resize:none; font-family:inherit;
        "></textarea>
        <button id="report-submit" style="
          margin-top:10px; padding:10px 18px; border-radius:10px; border:none;
          background:#10b981; color:#fff; font-weight:700; cursor:pointer;
        ">تسليم التقرير (+10 تركيز)</button>
      `;
    }

    if (this._activeTab === 'code') {
      return this._tasks.map((t) => `
        <div style="
          padding: 12px; margin-bottom: 10px; border-radius: 10px;
          background: #1e293b; border: 1px solid ${t.done ? '#22c55e' : '#334155'};
        ">
          <div style="display:flex; justify-content:space-between; font-weight:700;">
            <span>${t.title}</span>
            <span style="color:#34d399;">+${t.reward} €</span>
          </div>
          <div style="font-size:0.85rem; color:#cbd5e1; margin:6px 0 10px;">${t.question}</div>
          ${t.done
            ? `<div style="color:#4ade80; font-size:0.85rem; font-weight:700;">✅ تم الإنجاز</div>`
            : `<div style="display:flex; gap:8px; flex-wrap:wrap;">
                ${t.options.map((opt, idx) => `
                  <button data-task="${t.id}" data-opt="${idx}" style="
                    padding:6px 14px; border-radius:8px; border:1px solid #475569;
                    background:#0f172a; color:#f8fafc; cursor:pointer; font-weight:600;
                  ">${opt}</button>
                `).join('')}
              </div>`
          }
        </div>
      `).join('');
    }

    const money = gameState.state.player.money ?? 850;
    return `
      <div style="padding:16px; border-radius:12px; background:linear-gradient(135deg,#0f766e,#0284c7); margin-bottom:12px;">
        <div style="font-size:0.85rem; opacity:0.9;">الرصيد الحالي (Sparkasse Azubi)</div>
        <div style="font-size:2rem; font-weight:800; margin-top:4px;">${money} €</div>
      </div>
      <div style="background:#1e293b; border-radius:10px; padding:12px; font-size:0.88rem; display:flex; flex-direction:column; gap:8px;">
        <div style="display:flex; justify-content:space-between;">
          <span>راتب الأوسبيلدونغ الشهري</span><span style="color:#4ade80;">+850 €</span>
        </div>
        <div style="display:flex; justify-content:space-between;">
          <span>إيجار الغرفة (WG-Zimmer)</span><span style="color:#f87171;">-420 €</span>
        </div>
        <div style="display:flex; justify-content:space-between;">
          <span>Deutschlandticket</span><span style="color:#f87171;">-49 €</span>
        </div>
      </div>
    `;
  }

  _bindTabActions() {
    this._el.querySelectorAll('[data-mail]').forEach((card) => {
      card.addEventListener('click', () => {
        const m = this._emails.find((x) => x.id === Number(card.dataset.mail));
        if (m && !m.read) {
          m.read = true;
          this._render();
        }
      });
    });

    const submitBtn = this._el.querySelector('#report-submit');
    if (submitBtn) {
      submitBtn.addEventListener('click', () => {
        const txt = (this._el.querySelector('#report-text')?.value || '').trim();
        if (txt.length < 4) {
          eventBus.emit('ui:toast', 'اكتب بضع كلمات في التقرير أولاً');
          return;
        }
        this._reportSubmittedToday = true;
        const needs = gameState.state.player.needs;
        if (needs) {
          needs.focus = Math.min(100, (needs.focus ?? 75) + 10);
          needs.stress = Math.max(0, (needs.stress ?? 15) - 5);
        }
        eventBus.emit('hud:refresh');
        eventBus.emit('ui:toast', '✅ تم تسليم Berichtsheft بنجاح!');
        this._render();
      });
    }

    this._el.querySelectorAll('[data-task]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const task = this._tasks.find((t) => t.id === btn.dataset.task);
        const opt = Number(btn.dataset.opt);
        if (!task || task.done) return;

        if (opt === task.answer) {
          task.done = true;
          gameState.state.player.money = (gameState.state.player.money ?? 850) + task.reward;
          const needs = gameState.state.player.needs;
          if (needs) {
            needs.energy = Math.max(0, (needs.energy ?? 90) - 8);
            needs.focus = Math.min(100, (needs.focus ?? 75) + 5);
          }
          eventBus.emit('hud:refresh');
          eventBus.emit('ui:toast', `🎉 إجابة صحيحة! ربحت +${task.reward} €`);
          this._render();
        } else {
          eventBus.emit('ui:toast', '❌ إجابة خاطئة، حاول مرة أخرى!');
        }
      });
    });
  }
}


    
