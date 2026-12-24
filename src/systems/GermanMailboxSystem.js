import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { ausbildungSystem } from './AusbildungSystem.js';
import { getSharedAudioContext, resumeSharedAudioContext } from './AudioAndPhone.js';

/* ============================================================================
 * GermanMailboxSystem.js
 * Authentic German "Briefkasten" (Physical Postal Mailbox) for your WG:
 *  - Sealed Deutsche Post envelopes with 0,85 € stamps addressed to your WG
 *  - Tactile paper-tear opening sound + official German DIN-5008 style letters:
 *      * Bürgeramt Anmeldung (Meldebestätigung)
 *      * Techniker Krankenkasse (TK Gesundheitskarte & Bonus)
 *      * ARD ZDF Rundfunkbeitrag (GEZ — split with WG roommate or pay full!)
 *      * TechNova IT Early Feedback Bonus from Herr Schneider
 *      * Finanzamt Steuererklärung (German Tax Refund scaling with your gear!)
 *      * IHK Ausbildungsnachweis Confirmation & Energy Credit Rebate
 *  - Unread badge updates automatically every game day — ZERO edits to scenes!
 * ============================================================================ */

let activeMailEl = null;

function playPaperSfx(type) {
  try {
    const ctx = resumeSharedAudioContext?.() || getSharedAudioContext?.();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (type === 'tear') {
      const len = Math.floor(ctx.sampleRate * 0.22);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const flt = ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(1900, now);
      flt.frequency.exponentialRampToValueAtTime(3400, now + 0.2);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      src.connect(flt).connect(g).connect(ctx.destination);
      src.start(now);
    } else if (type === 'stamp') {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(520, now);
      o.frequency.exponentialRampToValueAtTime(780, now + 0.14);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      o.connect(g).connect(ctx.destination);
      o.start(now);
      o.stop(now + 0.18);
    }
  } catch {
    // Ignore audio errors
  }
}

const GERMAN_LETTERS = [
  {
    id: 'buergeramt_anmeldung',
    unlockDay: 1,
    senderDe: 'Bürgeramt Berlin-Mitte',
    subjectDe: 'Amtliche Meldebestätigung (Anmeldung)',
    subjectAr: 'تأكيد تسجيل السكن الرسمي (Anmeldung)',
    stampColor: '#1d4ed8',
    icon: '🏛️',
    bodyAr: 'تم تسجيل عنوان سكنك بنجاح في Lindenstraße 14! هي أهم ورقة ببداية حياتك بألمانيا لفتح الحساب البنكي واستلام الرقم الضريبي (Steuer-ID).',
    choices: [
      {
        label: '✅ حفظ الورقة وتفعيل الرقم الضريبي (+25 € مكافأة بداية · +20 XP)',
        money: 25,
        xp: 20,
        mood: 8,
        tx: '🏛️ تأكيد Anmeldung والرقم الضريبي'
      }
    ]
  },
  {
    id: 'tk_krankenkasse',
    unlockDay: 1,
    senderDe: 'Techniker Krankenkasse (TK)',
    subjectDe: 'Ihre elektronische Gesundheitskarte (eGK)',
    subjectAr: 'وصول بطاقة التأمين الصحي الألماني (TK)',
    stampColor: '#0284c7',
    icon: '🏥',
    bodyAr: 'وصلت بطاقة التأمين الصحي الخاصة بك بالبريد! برنامج المكافآت في TK بيعطيك بونص سنوي إذا حافظت على صحتك ونشاطك.',
    choices: [
      {
        label: '💳 تفعيل البطاقة وبرنامج المكافآت (+15 € بونص صحي · +10 مزاج)',
        money: 15,
        xp: 12,
        mood: 10,
        tx: '🏥 بونص التأمين الصحي TK'
      }
    ]
  },
  {
    id: 'gez_rundfunk',
    unlockDay: 2,
    senderDe: 'ARD ZDF Deutschlandradio',
    subjectDe: 'Rundfunkbeitrag — Beitragsservice Köln',
    subjectAr: 'رسالة رسوم التلفزيون والإذاعة الشهيرة (GEZ)',
    stampColor: '#dc2626',
    icon: '📺',
    bodyAr: 'أشهر ظرف بيوصل لكل ساكن جديد بألمانيا! الرسم الشهري 18,36 € للشقة كاملة — بس لأنك ساكن بـ WG بتقدر تقسمها مع زميلك بالنص.',
    choices: [
      {
        label: '🤝 تقسيم الفاتورة مع زميل الـ WG (-9,18 € · +15 XP ذكاء معيشي)',
        money: -9.18,
        xp: 15,
        mood: 4,
        tx: '📺 حصة Rundfunkbeitrag (WG)'
      },
      {
        label: '💶 دفع الفاتورة كاملة لوحدك (-18,36 € · +10 XP)',
        money: -18.36,
        xp: 10,
        mood: 0,
        tx: '📺 فاتورة Rundfunkbeitrag كاملة'
      }
    ]
  },
  {
    id: 'technova_praise',
    unlockDay: 3,
    senderDe: 'TechNova IT GmbH — Personalabteilung',
    subjectDe: 'Zwischenfeedback & Leistungsprämie',
    subjectAr: 'تقييم إيجابي ومكافأة أداء من Herr Schneider',
    stampColor: '#15803d',
    icon: '🏢',
    bodyAr: 'Herr Schneider لاحظ التزامك وحماسك بمهام الشبكة والصيانة، وبعتلك عرض تستلم مهمة توثيق إضافية مقابل مكافأة فورية!',
    choices: [
      {
        label: '⚡ قبول التوثيق الإضافي (+55 € · +25 XP · +6% ثقة الشركة)',
        money: 55,
        xp: 25,
        trust: 6,
        energy: -10,
        tx: '🏢 مكافأة أداء TechNova IT'
      },
      {
        label: '🙏 شكر المدير والتركيز عالدراسة (+20 € · +10 طاقة)',
        money: 20,
        xp: 10,
        trust: 2,
        energy: 10,
        tx: '🏢 تقدير TechNova IT'
      }
    ]
  },
  {
    id: 'finanzamt_tax',
    unlockDay: 5,
    senderDe: 'Finanzamt Berlin — Einkommensteuer',
    subjectDe: 'Steuerbescheid — Rückerstattung (Werbungskosten)',
    subjectAr: 'استرجاع ضريبي من مصلحة الضرائب (Finanzamt)!',
    stampColor: '#7c3aed',
    icon: '💶',
    bodyAr: 'قدّمت إقرارك الضريبي (Steuererklärung) وحسبت مصاريف اللابتوب وتذكرة التنقل! مصلحة الضرائب وافقت على تحويل مبلغ الاسترجاع لحسابك فوراً.',
    dynamicBonus: () => {
      const ups = gameState.state.career?.upgrades?.length || 0;
      return 125 + Math.min(85, ups * 25);
    },
    choices: [
      {
        label: '🏦 تحويل الاسترجاع الضريبي لحسابك فوراً (+XP +مزاج)',
        useDynamicMoney: true,
        xp: 35,
        mood: 14,
        tx: '💶 استرجاع ضريبي Finanzamt'
      }
    ]
  },
  {
    id: 'strom_rebate',
    unlockDay: 7,
    senderDe: 'Vattenfall Strom — Jahresabrechnung',
    subjectDe: 'Guthaben aus Ihrer Stromabrechnung',
    subjectAr: 'رصيد مسترجع من شركة الكهرباء (Guthaben)',
    stampColor: '#0f766e',
    icon: '⚡',
    bodyAr: 'استهلاكك للكهرباء هالفترة كان اقتصادي ومنظّم — شركة الكهرباء رجّعتلك فرق الفاتورة كرصيد مباشر.',
    choices: [
      {
        label: '💰 استلام رصيد الكهرباء (+48 € · +8 مزاج)',
        money: 48,
        xp: 12,
        mood: 8,
        tx: '⚡ استرجاع فاتورة الكهرباء'
      }
    ]
  },
  {
    id: 'ihk_letter',
    unlockDay: 9,
    senderDe: 'IHK — Industrie- und Handelskammer',
    subjectDe: 'Bestätigung Ausbildungsnachweis & Prüfungsvorbereitung',
    subjectAr: 'رسالة رسمية من غرفة التجارة والصناعة (IHK)',
    stampColor: '#b45309',
    icon: '🎓',
    bodyAr: 'غرفة IHK أكدت تسجيل ملف تدريبك بنجاح وأرسلتلك حزمة نماذج تدريبية رسمية بتساعدك تتفوّق بالامتحان النهائي.',
    choices: [
      {
        label: '📘 دراسة حزمة IHK الرسمية (+45 XP · +5% ثقة الشركة)',
        money: 0,
        xp: 45,
        trust: 5,
        mood: 10,
        tx: ''
      }
    ]
  }
];

function ensureMailState() {
  const meta = (gameState.state.meta = gameState.state.meta || {});
  if (!Array.isArray(meta.mailOpened)) meta.mailOpened = [];
  if (!Array.isArray(meta.mailHandled)) meta.mailHandled = [];
  return meta;
}

function getUnlockedLetters() {
  const day = Number(gameState.state.time?.day) || 1;
  return GERMAN_LETTERS.filter((l) => day >= l.unlockDay);
}

export function getUnreadMailCount() {
  const meta = ensureMailState();
  const handled = new Set(meta.mailHandled);
  return getUnlockedLetters().filter((l) => !handled.has(l.id)).length;
}

function injectMailStyles() {
  if (document.getElementById('azubi-mailbox-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-mailbox-styles';
  s.textContent = `
    .mb-btn {
      position: fixed;
      left: calc(144px + env(safe-area-inset-left, 0px));
      top: 158px;
      z-index: 44;
      height: 34px;
      padding: 0 11px;
      border-radius: 11px;
      border: 1px solid rgba(251, 191, 36, 0.56);
      background: rgba(15, 23, 42, 0.84);
      backdrop-filter: blur(8px);
      color: #fef3c7;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      font-size: 0.73rem;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      cursor: pointer;
      pointer-events: auto !important;
      touch-action: manipulation;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
      white-space: nowrap;
    }
    @media (max-height: 500px) {
      .mb-btn {
        left: calc(122px + env(safe-area-inset-left, 0px));
        top: calc(139px + env(safe-area-inset-top, 0px));
        height: 28px;
        padding: 0 9px;
        border-radius: 9px;
        font-size: 0.67rem;
      }
    }
    .mb-badge {
      position: absolute; top: -5px; right: -5px;
      min-width: 17px; height: 17px; padding: 0 4px;
      border-radius: 999px; background: #ef4444; color: #fff;
      font-size: 0.64rem; font-weight: 900;
      display: none; align-items: center; justify-content: center;
    }
    body.azubi-clean-hud .mb-btn {
      opacity: 0.08 !important;
      pointer-events: none !important;
    }

    .mb-backdrop {
      position: fixed; inset: 0; z-index: 9725;
      background: rgba(2, 6, 23, 0.84);
      backdrop-filter: blur(8px);
      display: flex; align-items: center; justify-content: center;
      padding: 10px;
      pointer-events: auto !important;
      user-select: none; -webkit-user-select: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .mb-backdrop * { box-sizing: border-box; }
    .mb-shell {
      width: min(560px, 96vw);
      max-height: 90dvh;
      display: flex; flex-direction: column;
      background: linear-gradient(155deg, #0b1220 0%, #16223c 100%);
      border: 1.5px solid rgba(251, 191, 36, 0.5);
      border-radius: 18px;
      overflow: hidden;
      box-shadow: 0 26px 66px rgba(0, 0, 0, 0.82);
    }
    .mb-head {
      display: flex; justify-content: space-between; align-items: center;
      padding: 10px 14px;
      background: #060b16;
      border-bottom: 1px solid rgba(148, 163, 184, 0.22);
    }
    .mb-list {
      padding: 11px 13px; overflow-y: auto; flex: 1;
      display: flex; flex-direction: column; gap: 9px;
    }

    /* Sealed German Envelope Card */
    .mb-envelope {
      position: relative;
      background: linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%);
      color: #0f172a;
      border: 2px solid #cbd5e1;
      border-radius: 12px;
      padding: 11px 12px;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
    }
    .mb-envelope.done {
      opacity: 0.62;
      background: #1e293b;
      color: #cbd5e1;
      border-color: #334155;
    }
    .mb-stamp {
      display: inline-block;
      padding: 2px 6px;
      border: 1.5px dashed rgba(255, 255, 255, 0.85);
      border-radius: 4px;
      color: #fff;
      font-size: 0.6rem;
      font-weight: 900;
      direction: ltr;
    }
    .mb-open-btn {
      margin-top: 8px; width: 100%; border: none; border-radius: 9px;
      padding: 8px 12px; font-weight: 900; font-size: 0.78rem;
      cursor: pointer; touch-action: manipulation;
      background: linear-gradient(135deg, #facc15, #eab308); color: #1e293b;
    }

    /* Opened Official Paper Letter */
    .mb-paper {
      background: #fffdf8;
      color: #0f172a;
      border: 2px solid #94a3b8;
      border-radius: 12px;
      padding: 13px 14px;
    }
    .mb-choice-btn {
      width: 100%; text-align: right; border: none; border-radius: 9px;
      padding: 9px 11px; margin-top: 6px;
      font-weight: 800; font-size: 0.76rem;
      cursor: pointer; touch-action: manipulation;
      background: linear-gradient(135deg, #0284c7, #0369a1); color: #ffffff;
    }
  `;
  document.head.appendChild(s);
}

export function closeMailboxModal() {
  if (activeMailEl) {
    activeMailEl.remove();
    activeMailEl = null;
  }
}

export function openMailboxModal({ onBadgeChange = () => {} } = {}) {
  closeMailboxModal();
  injectMailStyles();
  ausbildungSystem.ensure();

  const backdrop = document.createElement('div');
  backdrop.className = 'mb-backdrop';
  backdrop.addEventListener('pointerdown', (e) => e.stopPropagation());
  backdrop.addEventListener('pointermove', (e) => e.stopPropagation());
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeMailboxModal();
  });

  const shell = document.createElement('div');
  shell.className = 'mb-shell';
  shell.dir = 'rtl';
  backdrop.appendChild(shell);
  document.body.appendChild(backdrop);
  activeMailEl = backdrop;

  const render = () => {
    const meta = ensureMailState();
    const openedSet = new Set(meta.mailOpened);
    const handledSet = new Set(meta.mailHandled);
    const letters = getUnlockedLetters();
    const pName = gameState.state.player?.name || 'Azubi IT';

    const itemsHtml = letters
      .slice()
      .reverse()
      .map((l) => {
        const isHandled = handledSet.has(l.id);
        const isOpened = openedSet.has(l.id);
        const dynAmt = typeof l.dynamicBonus === 'function' ? l.dynamicBonus() : null;

        if (isHandled) {
          return `
            <div class="mb-envelope done">
              <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.76rem;">
                <strong>${l.icon} ${l.subjectAr}</strong>
                <span style="color:#4ade80; font-weight:800;">✓ مُعالَج</span>
              </div>
              <div style="font-size:0.67rem; opacity:0.8; margin-top:2px;" dir="ltr">${l.senderDe}</div>
            </div>
          `;
        }

        if (!isOpened) {
          return `
            <div class="mb-envelope">
              <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                <div>
                  <div style="font-size:0.66rem; color:#475569; font-weight:700;" dir="ltr">Absender: ${l.senderDe}</div>
                  <div style="font-size:0.84rem; font-weight:900; margin-top:2px;">${l.icon} ${l.subjectAr}</div>
                  <div style="font-size:0.68rem; color:#334155; margin-top:2px;" dir="ltr">An: ${pName} · Lindenstraße 14 (WG)</div>
                </div>
                <span class="mb-stamp" style="background:${l.stampColor};">DEUTSCHE POST<br>0,85 €</span>
              </div>
              <button type="button" class="mb-open-btn" data-open="${l.id}">✉️ فتح الظرف وقراءة الرسالة</button>
            </div>
          `;
        }

        return `
          <div class="mb-paper">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #1e3a8a; padding-bottom:6px; margin-bottom:7px;">
              <div>
                <div style="font-weight:900; color:#1e3a8a; font-size:0.8rem;" dir="ltr">${l.senderDe}</div>
                <div style="font-size:0.7rem; color:#475569;" dir="ltr">${l.subjectDe}</div>
              </div>
              <span style="font-size:1.25rem;">${l.icon}</span>
            </div>
            <div style="font-size:0.82rem; font-weight:800; margin-bottom:4px;">${l.subjectAr}</div>
            <div style="font-size:0.75rem; color:#334155; line-height:1.5; margin-bottom:7px;">
              ${l.bodyAr}
              ${dynAmt ? `<br><strong style="color:#15803d;">مبلغ الاسترجاع المحتسب لك: +${dynAmt} €</strong>` : ''}
            </div>
            ${l.choices
              .map((ch, ci) => {
                const lbl = ch.useDynamicMoney && dynAmt
                  ? `🏦 استلام الاسترجاع الضريبي (+${dynAmt} € · +${ch.xp} XP)`
                  : ch.label;
                return `<button type="button" class="mb-choice-btn" data-act-mail="${l.id}" data-cidx="${ci}">${lbl}</button>`;
              })
              .join('')}
          </div>
        `;
      })
      .join('');

    shell.innerHTML = `
      <div class="mb-head">
        <div>
          <strong style="font-size:0.92rem; color:#fde047;">📬 صندوق البريد الألماني (Briefkasten)</strong>
          <div style="font-size:0.68rem; color:#94a3b8;">Lindenstraße 14 · ${timeSystem.getFormattedDate()}</div>
        </div>
        <button type="button" id="mb-close" style="background:rgba(239,68,68,0.24); color:#fecaca; border:1px solid rgba(239,68,68,0.48); border-radius:8px; padding:4px 10px; font-weight:800; cursor:pointer;">✕</button>
      </div>
      <div class="mb-list">
        ${itemsHtml || '<div style="text-align:center; color:#94a3b8; padding:24px;">صندوق البريد فارغ حالياً — تفقّده بالأيام القادمة!</div>'}
      </div>
    `;

    shell.querySelector('#mb-close')?.addEventListener('click', closeMailboxModal);

    shell.querySelectorAll('[data-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.open;
        const m = ensureMailState();
        if (!m.mailOpened.includes(id)) m.mailOpened.push(id);
        playPaperSfx('tear');
        render();
      });
    });

    shell.querySelectorAll('[data-act-mail]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.actMail;
        const ci = Number(btn.dataset.cidx);
        const letter = GERMAN_LETTERS.find((x) => x.id === id);
        if (!letter) return;
        const ch = letter.choices[ci];
        if (!ch) return;

        const m = ensureMailState();
        if (m.mailHandled.includes(id)) return;

        const p = gameState.state.player;
        const c = ausbildungSystem.ensure();
        const deltaMoney = ch.useDynamicMoney && typeof letter.dynamicBonus === 'function'
          ? letter.dynamicBonus()
          : Number(ch.money) || 0;

        if (deltaMoney < 0 && (p.money || 0) < Math.abs(deltaMoney)) {
          eventBus.emit('ui:toast', `💸 تحتاج ${Math.abs(deltaMoney).toFixed(2)} € لدفع هذه الفاتورة`);
          return;
        }

        m.mailHandled.push(id);
        if (deltaMoney !== 0) {
          p.money = Math.round(((p.money || 0) + deltaMoney) * 100) / 100;
          if (ch.tx) ausbildungSystem.addTransaction(ch.tx, deltaMoney);
        }
        if (ch.xp) {
          c.xp += ch.xp;
          m.ausbildungXp = c.xp;
        }
        if (ch.trust) {
          c.trust = Math.max(0, Math.min(100, c.trust + ch.trust));
        }
        if (p.needs) {
          if (ch.mood) p.needs.mood = Math.max(0, Math.min(100, (p.needs.mood ?? 75) + ch.mood));
          if (ch.energy) p.needs.energy = Math.max(5, Math.min(100, (p.needs.energy ?? 80) + ch.energy));
        }

        playPaperSfx('stamp');
        eventBus.emit('hud:refresh');
        eventBus.emit('phone:badge');
        const moneyTxt = deltaMoney > 0 ? `+${deltaMoney} €` : deltaMoney < 0 ? `${deltaMoney} €` : '';
        const xpTxt = ch.xp ? `+${ch.xp} XP` : '';
        eventBus.emit('ui:toast', `📬 تمت معالجة رسالة ${letter.senderDe} (${[moneyTxt, xpTxt].filter(Boolean).join(' · ')})`);
        onBadgeChange();
        render();
      });
    });
  };

  render();
}

export function attachGermanMailboxHUD(scene, renderer = null, { preset = 'interior' } = {}) {
  if (!scene || preset !== 'interior') return { dispose() {} };

  injectMailStyles();
  const hostParent = renderer?.domElement?.parentElement?.parentElement || document.body;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mb-btn';
  btn.dir = 'rtl';
  btn.innerHTML = '<span>📬 البريد</span><span class="mb-badge" id="mb-badge">0</span>';

  const badge = btn.querySelector('#mb-badge');
  const syncBadge = () => {
    if (!badge) return;
    const cnt = getUnreadMailCount();
    if (cnt > 0) {
      badge.textContent = String(cnt);
      badge.style.display = 'inline-flex';
    } else {
      badge.style.display = 'none';
    }
  };

  btn.addEventListener('pointerdown', (e) => e.stopPropagation());
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    openMailboxModal({ onBadgeChange: syncBadge });
  });
  hostParent.appendChild(btn);

  const unsubHud = eventBus.on('hud:refresh', syncBadge);
  const unsubDay = eventBus.on('time:newDay', syncBadge);
  syncBadge();

  return {
    dispose() {
      unsubHud?.();
      unsubDay?.();
      closeMailboxModal();
      btn.remove();
    }
  };
}
