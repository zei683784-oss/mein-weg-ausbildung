import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { ausbildungSystem } from './AusbildungSystem.js';
import { getSharedAudioContext, resumeSharedAudioContext } from './AudioAndPhone.js';

export const IHK_REQ_MONTH = 4;
export const IHK_REQ_XP = 300;

let activeExamEl = null;
let examTimerId = null;

function playExamSfx(type) {
  try {
    const ctx = resumeSharedAudioContext?.() || getSharedAudioContext?.();
    if (!ctx) return;
    const now = ctx.currentTime;

    const tone = (freq, dur, vol = 0.08, wave = 'triangle', delay = 0) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + delay);
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.exponentialRampToValueAtTime(vol, now + delay + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.02);
    };

    if (type === 'ok') {
      tone(587.3, 0.1, 0.08, 'triangle', 0);
      tone(880, 0.16, 0.09, 'triangle', 0.08);
    } else if (type === 'wrong') {
      tone(220, 0.16, 0.09, 'sawtooth', 0);
      tone(175, 0.2, 0.08, 'sawtooth', 0.12);
    } else if (type === 'fanfare') {
      tone(523.25, 0.13, 0.1, 'triangle', 0);
      tone(659.25, 0.13, 0.1, 'triangle', 0.11);
      tone(783.99, 0.14, 0.1, 'triangle', 0.22);
      tone(1046.5, 0.34, 0.12, 'triangle', 0.34);
    } else {
      tone(740, 0.05, 0.05, 'sine', 0);
    }
  } catch {
    // Ignore audio errors
  }
}

export function isOfficialIHKUnlocked() {
  const c = ausbildungSystem.ensure();
  if (c.ihkPassed) return false;
  return (c.monthCount >= IHK_REQ_MONTH && c.xp >= IHK_REQ_XP) || c.monthCount >= 10;
}

export function closeIHKModals() {
  if (examTimerId) {
    clearInterval(examTimerId);
    examTimerId = null;
  }
  if (activeExamEl) {
    activeExamEl.remove();
    activeExamEl = null;
  }
}

function injectIHKStyles() {
  if (document.getElementById('azubi-ihk-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-ihk-styles';
  s.textContent = `
    .ihk-backdrop {
      position: fixed; inset: 0; z-index: 9750;
      background: rgba(2, 6, 23, 0.88);
      backdrop-filter: blur(12px);
      display: flex; align-items: center; justify-content: center;
      padding: 12px;
      pointer-events: auto !important;
      user-select: none; -webkit-user-select: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .ihk-backdrop * { box-sizing: border-box; }
    .ihk-card {
      width: min(560px, 96vw);
      max-height: 91dvh; overflow-y: auto;
      background: linear-gradient(160deg, #0f172a 0%, #17253f 100%);
      border: 1.5px solid rgba(56, 189, 248, 0.45);
      border-radius: 20px; padding: 16px 18px;
      box-shadow: 0 28px 70px rgba(0, 0, 0, 0.78);
    }
    .ihk-card.crisis {
      background: linear-gradient(160deg, #1f0a10 0%, #0f172a 100%);
      border-color: rgba(239, 68, 68, 0.65);
    }
    .ihk-head {
      display: flex; justify-content: space-between; align-items: center; gap: 8px;
      padding-bottom: 10px; margin-bottom: 11px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.22);
    }
    .ihk-title { margin: 0; font-size: 1rem; font-weight: 900; color: #f8fafc; }
    .ihk-pill {
      font-size: 0.72rem; font-weight: 800; padding: 4px 10px; border-radius: 999px;
      background: rgba(56, 189, 248, 0.16); border: 1px solid rgba(56, 189, 248, 0.42);
      color: #7dd3fc; white-space: nowrap;
    }
    .ihk-pill.danger {
      background: rgba(239, 68, 68, 0.2); border-color: rgba(248, 113, 113, 0.6); color: #fecaca;
    }
    .ihk-pill.gold {
      background: rgba(250, 204, 21, 0.18); border-color: rgba(250, 204, 21, 0.55); color: #fde68a;
    }
    .ihk-progress {
      height: 7px; background: rgba(15, 23, 42, 0.9); border-radius: 999px;
      overflow: hidden; margin-bottom: 12px;
    }
    .ihk-progress-fill {
      height: 100%; background: linear-gradient(90deg, #38bdf8, #22c55e);
      transition: width 0.25s ease;
    }
    .ihk-box {
      background: rgba(2, 6, 23, 0.62);
      border: 1px solid rgba(148, 163, 184, 0.24);
      border-radius: 13px; padding: 12px; margin-bottom: 10px;
    }
    .ihk-sec-tag {
      font-size: 0.73rem; font-weight: 800; color: #38bdf8; margin-bottom: 5px;
    }
    .ihk-q {
      font-size: 0.89rem; font-weight: 700; line-height: 1.5; color: #f8fafc;
    }
    .ihk-term {
      background: #050a14; border: 1px solid rgba(56, 189, 248, 0.35);
      border-radius: 11px; padding: 10px 12px; margin-bottom: 10px;
      font-family: ui-monospace, Consolas, monospace; font-size: 0.76rem;
      line-height: 1.52; color: #e2e8f0; direction: ltr; text-align: left;
    }
    .ihk-code-line {
      display: flex; align-items: center; gap: 10px;
      padding: 7px 10px; border-radius: 8px; margin-bottom: 4px;
      background: rgba(15, 23, 42, 0.85); border: 1px solid transparent;
      font-family: ui-monospace, Consolas, monospace; font-size: 0.77rem;
      color: #e2e8f0; direction: ltr; text-align: left;
      cursor: pointer; touch-action: manipulation;
    }
    .ihk-code-line.hit { background: rgba(22, 163, 74, 0.3); border-color: #4ade80; }
    .ihk-code-line.miss { background: rgba(220, 38, 38, 0.3); border-color: #f87171; }
    .ihk-ln { color: #64748b; width: 16px; }

    .ihk-list { display: flex; flex-direction: column; gap: 7px; }
    .ihk-grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }

    .ihk-btn {
      width: 100%; border-radius: 11px; padding: 10px 12px;
      background: rgba(30, 41, 59, 0.9);
      border: 1px solid rgba(148, 163, 184, 0.3);
      color: #f8fafc; font-size: 0.82rem; font-weight: 700;
      text-align: start; cursor: pointer; touch-action: manipulation;
      pointer-events: auto !important;
      transition: transform 0.1s ease, background 0.15s ease;
    }
    .ihk-btn:active { transform: scale(0.98); }
    .ihk-btn.center { text-align: center; }
    .ihk-btn.mono { font-family: ui-monospace, Consolas, monospace; direction: ltr; text-align: left; font-size: 0.77rem; }
    .ihk-btn.pri {
      background: linear-gradient(135deg, #38bdf8, #0284c7);
      border-color: rgba(255,255,255,0.45); color: #020617; font-weight: 800; text-align: center;
    }
    .ihk-btn.grn {
      background: linear-gradient(135deg, #4ade80, #16a34a);
      border-color: rgba(255,255,255,0.45); color: #022c22; font-weight: 800; text-align: center;
    }
    .ihk-btn.red {
      background: linear-gradient(135deg, #ef4444, #b91c1c);
      border-color: rgba(255,255,255,0.35); color: #fff; font-weight: 800; text-align: center;
    }
    .ihk-btn.ok { background: rgba(22, 163, 74, 0.34); border-color: #4ade80; color: #dcfce7; }
    .ihk-btn.err { background: rgba(220, 38, 38, 0.36); border-color: #f87171; color: #fee2e2; }
    .ihk-btn.sel { background: rgba(14, 165, 233, 0.35); border-color: #38bdf8; color: #e0f2fe; }
    .ihk-btn.done { background: rgba(22, 163, 74, 0.22); border-color: #22c55e; color: #86efac; opacity: 0.68; }
    .ihk-btn:disabled { opacity: 0.55; cursor: default; }

    .ihk-fb {
      min-height: 20px; margin-top: 9px; text-align: center;
      font-size: 0.79rem; font-weight: 700; color: #7dd3fc;
    }
    .ihk-fb.ok { color: #4ade80; }
    .ihk-fb.err { color: #fca5a5; }

    /* Authentic German IHK Certificate Styling */
    .ihk-cert {
      background: linear-gradient(160deg, #fffdf5 0%, #f5eedc 100%);
      color: #0f172a;
      border: 4px double #b48a3c;
      border-radius: 14px;
      padding: 18px 16px;
      text-align: center;
      margin-bottom: 12px;
      position: relative;
      box-shadow: inset 0 0 28px rgba(180, 138, 60, 0.16);
    }
    .ihk-cert-org {
      font-size: 0.72rem; font-weight: 800; letter-spacing: 1px;
      color: #1e3a8a; text-transform: uppercase;
    }
    .ihk-cert-title {
      font-size: 1.25rem; font-weight: 900; color: #0f172a;
      margin: 4px 0 8px; font-family: Georgia, serif;
    }
    .ihk-cert-name {
      font-size: 1.15rem; font-weight: 900; color: #1e3a8a;
      padding: 5px 12px; margin: 6px auto;
      border-top: 1px solid #cbd5e1; border-bottom: 1px solid #cbd5e1;
      display: inline-block;
    }
    .ihk-cert-meta {
      display: flex; justify-content: space-around; align-items: center;
      margin-top: 12px; padding-top: 10px;
      border-top: 1px dashed #b48a3c; font-size: 0.76rem; color: #334155;
    }
    .ihk-seal {
      display: inline-flex; align-items: center; justify-content: center;
      width: 58px; height: 58px; border-radius: 50%;
      border: 3px double #b48a3c;
      background: radial-gradient(circle, #fef08a 0%, #d97706 100%);
      color: #451a03; font-weight: 900; font-size: 0.72rem;
      transform: rotate(-10deg);
      box-shadow: 0 4px 12px rgba(180, 138, 60, 0.35);
    }
  `;
  document.head.appendChild(s);
}

function createHost(isCrisis = false) {
  closeIHKModals();
  injectIHKStyles();

  const backdrop = document.createElement('div');
  backdrop.className = 'ihk-backdrop';
  backdrop.addEventListener('pointerdown', (e) => e.stopPropagation());
  backdrop.addEventListener('pointermove', (e) => e.stopPropagation());

  const card = document.createElement('div');
  card.className = `ihk-card ${isCrisis ? 'crisis' : ''}`;
  card.dir = 'rtl';
  backdrop.appendChild(card);
  document.body.appendChild(backdrop);
  activeExamEl = backdrop;
  return { backdrop, card };
}

function calcGermanGrade(score, total) {
  const pct = (score / Math.max(1, total)) * 100;
  if (pct >= 92) return { grade: '1,0', label: 'Sehr gut', passed: true };
  if (pct >= 81) return { grade: '1,7', label: 'Gut', passed: true };
  if (pct >= 67) return { grade: '2,3', label: 'Gut / Befriedigend', passed: true };
  if (pct >= 58) return { grade: '3,5', label: 'Ausreichend', passed: true };
  return { grade: '5,0', label: 'Nicht bestanden', passed: false };
}

/* ============================================================================
 * 1. Official German IHK Certificate Viewer
 * ============================================================================ */

export function openIHKCertificateModal({ onClose = () => {} } = {}) {
  const c = ausbildungSystem.ensure();
  const p = gameState.state.player || {};
  const rank = ausbildungSystem.getRankInfo();
  const { card } = createHost(false);

  card.innerHTML = `
    <div class="ihk-head">
      <h3 class="ihk-title">🏆 شهادة التخرّج الرسمية (IHK)</h3>
      <span class="ihk-pill gold">FACHINFORMATIKER</span>
    </div>

    <div class="ihk-cert" dir="ltr">
      <div class="ihk-cert-org">Industrie- und Handelskammer · Deutschland</div>
      <div class="ihk-cert-title">PRÜFUNGSZEUGNIS</div>
      <div style="font-size:0.78rem; color:#475569;">Hiermit wird bescheinigt, dass</div>
      <div class="ihk-cert-name">${String(p.name || 'Azubi').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')}</div>
      <div style="font-size:0.8rem; color:#1e293b; margin-top:4px; font-weight:700;">
        die Abschlussprüfung im Ausbildungsberuf<br>
        <span style="color:#0369a1;">Fachinformatiker (IT-Systeme & Entwicklung)</span><br>
        erfolgreich bestanden hat.
      </div>
      <div class="ihk-cert-meta">
        <div>
          <div style="font-weight:800; color:#0f172a;">Note: ${c.ihkGrade || '1,7'}</div>
          <div>${c.ihkGradeLabel || 'Bestanden'}</div>
        </div>
        <div class="ihk-seal">IHK<br>DE</div>
        <div>
          <div style="font-weight:800; color:#0f172a;">Datum</div>
          <div>${c.ihkDate || timeSystem.getFormattedDate()}</div>
        </div>
      </div>
    </div>

    <div class="ihk-box" style="text-align:center; font-size:0.81rem;">
      راتبك الشهري الجديد كموظف معتمد: <strong style="color:#4ade80;">${rank.monthlySalary} € / شهر</strong><br>
      <span style="color:#94a3b8; font-size:0.75rem;">استمر بالادخار لشهادة السواقة (Führerschein) وشراء سيارتك الأولى بألمانيا!</span>
    </div>

    <button type="button" class="ihk-btn pri" id="ihk-cert-close">✅ إغلاق</button>
  `;

  card.querySelector('#ihk-cert-close')?.addEventListener('click', () => {
    closeIHKModals();
    onClose();
  });
}

/* ============================================================================
 * 2. Interactive 4-Section IHK Abschlussprüfung (Official & Practice Mode)
 * ============================================================================ */

export function openIHKExamModal({ mode = 'official', onClose = () => {} } = {}) {
  const isOfficial = mode === 'official';
  const c = ausbildungSystem.ensure();
  const { card } = createHost(false);

  const TOTAL_POINTS = 8;
  let score = 0;
  let section = 0; // 0: intro, 1: networks(2q), 2: terminal(2steps), 3: codebug(2pts), 4: german-pairs(2pts), 5: result
  let secondsLeft = 240;

  const stopTimer = () => {
    if (examTimerId) {
      clearInterval(examTimerId);
      examTimerId = null;
    }
  };

  const formatTimer = () => {
    const m = Math.floor(secondsLeft / 60);
    const s = String(secondsLeft % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  const startTimer = () => {
    stopTimer();
    examTimerId = setInterval(() => {
      if (!activeExamEl) {
        stopTimer();
        return;
      }
      secondsLeft--;
      const tEl = card.querySelector('#ihk-timer');
      if (tEl) tEl.textContent = `⏱️ ${formatTimer()}`;
      if (secondsLeft <= 0) {
        stopTimer();
        section = 5;
        renderResult(true);
      }
    }, 1000);
  };

  const renderHeader = (secLabel, pct) => `
    <div class="ihk-head">
      <h3 class="ihk-title">🎓 ${isOfficial ? 'امتحان IHK النهائي' : 'امتحان IHK التجريبي (Probe)'}</h3>
      <div style="display:flex; gap:6px; align-items:center;">
        <span class="ihk-pill" id="ihk-timer">⏱️ ${formatTimer()}</span>
        <span class="ihk-pill gold">${score}/${TOTAL_POINTS}</span>
      </div>
    </div>
    <div class="ihk-progress"><div class="ihk-progress-fill" style="width:${pct}%"></div></div>
    <div class="ihk-sec-tag">${secLabel}</div>
  `;

  /* ---- Intro Screen ---- */
  const renderIntro = () => {
    card.innerHTML = `
      <div class="ihk-head">
        <h3 class="ihk-title">🎓 ${isOfficial ? 'IHK Abschlussprüfung (الرسمي)' : 'IHK Probeprüfung (تجريبي)'}</h3>
        <span class="ihk-pill gold">4 أقسام · 8 نقاط</span>
      </div>

      <div class="ihk-box">
        <div style="font-size:0.86rem; font-weight:800; color:#38bdf8; margin-bottom:6px;">
          ${isOfficial ? 'اللحظة الحاسمة في مسار الأوسبيلدونغ!' : 'تدرّب على جو امتحان الـ IHK الحقيقي:'}
        </div>
        <div style="font-size:0.8rem; color:#cbd5e1; line-height:1.55;">
          • <strong>القسم 1:</strong> الشبكات وأمن المعلومات (2 نقطة)<br>
          • <strong>القسم 2:</strong> إدارة سيرفر Linux بالـ Terminal (2 نقطة)<br>
          • <strong>القسم 3:</strong> اكتشاف وإصلاح خطأ C++ (2 نقطة)<br>
          • <strong>القسم 4:</strong> مصطلحات الـ IT الألمانية (2 نقطة)<br><br>
          شرط النجاح: <strong>5 من 8 نقاط</strong> خلال 4 دقائق.
          ${
            isOfficial
              ? '<br><strong style="color:#4ade80;">🏆 الجائزة: شهادة IHK رسمية + ترقية راتبك إلى 2400 €/شهر + مكافأة 250 €!</strong>'
              : '<br><strong style="color:#fde68a;">🧪 مكافأة التجريبي: +20 XP (مرة باليوم عند النجاح).</strong>'
          }
        </div>
      </div>

      <div class="ihk-grid2">
        <button type="button" class="ihk-btn grn" id="ihk-start">▶ بدء الامتحان الآن</button>
        <button type="button" class="ihk-btn center" id="ihk-cancel">رجوع</button>
      </div>
    `;

    card.querySelector('#ihk-start')?.addEventListener('click', () => {
      playExamSfx('click');
      section = 1;
      startTimer();
      renderSection1(0);
    });
    card.querySelector('#ihk-cancel')?.addEventListener('click', () => {
      closeIHKModals();
      onClose();
    });
  };

  /* ---- Section 1: Networking & Security (2 questions) ---- */
  const netQs = [
    {
      q: 'عميل بالشركة بيدخل على موقع داخلي عبر IP (192.168.10.5) ويفتح طبيعي، بس عبر الاسم (portal.technova.de) ما بيفتح. أي خدمة فيها العطل؟',
      opts: [
        { txt: 'DNS (Port 53) — خدمة ترجمة أسماء النطاقات', ok: true },
        { txt: 'HDMI — كبل الشاشة', ok: false },
        { txt: 'SMTP — خدمة إرسال الإيميلات', ok: false }
      ]
    },
    {
      q: 'قبل تفعيل بوابة دفع إلكتروني لعميل ألماني، أي إعداد أمان إلزامي لنقل البيانات بشكل مشفّر؟',
      opts: [
        { txt: 'تشغيل HTTPS (TLS) على Port 443 + Firewall محصور بالمنافذ اللازمة', ok: true },
        { txt: 'استخدام HTTP العادي على Port 80 لتسريع الموقع', ok: false },
        { txt: 'إيقاف التشفير والسماح بدخول root بدون كلمة سر', ok: false }
      ]
    }
  ];

  const renderSection1 = (qIdx) => {
    const item = netQs[qIdx];
    let locked = false;
    card.innerHTML = `
      ${renderHeader(`القسم 1/4: الشبكات وأمن المعلومات (${qIdx + 1}/2)`, qIdx === 0 ? 12 : 25)}
      <div class="ihk-box"><div class="ihk-q">${item.q}</div></div>
      <div class="ihk-list">
        ${item.opts.map((o, i) => `<button type="button" class="ihk-btn" data-o="${i}">${o.txt}</button>`).join('')}
      </div>
      <div class="ihk-fb" id="ihk-fb"></div>
    `;

    card.querySelectorAll('[data-o]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (locked) return;
        locked = true;
        const chosen = item.opts[Number(btn.dataset.o)];
        const fb = card.querySelector('#ihk-fb');
        if (chosen.ok) {
          score++;
          btn.classList.add('ok');
          playExamSfx('ok');
          if (fb) { fb.className = 'ihk-fb ok'; fb.textContent = '✅ إجابة صحيحة (+1 نقطة)'; }
        } else {
          btn.classList.add('err');
          playExamSfx('wrong');
          const rIdx = item.opts.findIndex((o) => o.ok);
          card.querySelector(`[data-o="${rIdx}"]`)?.classList.add('ok');
          if (fb) { fb.className = 'ihk-fb err'; fb.textContent = '❌ إجابة خاطئة'; }
        }
        setTimeout(() => {
          if (!activeExamEl) return;
          if (qIdx + 1 < netQs.length) renderSection1(qIdx + 1);
          else { section = 2; renderSection2(); }
        }, 780);
      });
    });
  };

  /* ---- Section 2: Linux Terminal (2 steps) ---- */
  const renderSection2 = () => {
    const steps = [
      {
        prompt: 'الخطوة 1: السيرفر بطيء جداً — أي أمر بيفحص مساحة القرص الصلب المتبقية (Disk Usage)؟',
        opts: [
          { cmd: 'df -h', ok: true, out: '<span style="color:#f87171;">/dev/sda1  100% FULL (/var/log/app.log = 48GB)</span>' },
          { cmd: 'rm -rf /', ok: false, out: '<span style="color:#f87171;">CRITICAL: تدمير النظام بالكامل!</span>' },
          { cmd: 'whoami', ok: false, out: 'root (ما بيعرض مساحة القرص)' }
        ]
      },
      {
        prompt: 'الخطوة 2: بعد تنظيف السجل الضخم، أي أمر بيعيد تشغيل خدمة Nginx بشكل آمن؟',
        opts: [
          { cmd: 'sudo systemctl restart nginx', ok: true, out: '<span style="color:#4ade80;">● nginx.service — active (running) [200 OK]</span>' },
          { cmd: 'shutdown -h now', ok: false, out: '<span style="color:#f87171;">تم إيقاف السيرفر!</span>' },
          { cmd: 'mkdir nginx', ok: false, out: 'mkdir: cannot create directory' }
        ]
      }
    ];

    let sIdx = 0;
    const logs = ['root@ihk-exam-srv:~# <span style="color:#fbbf24;">ALERT: Disk space critical & HTTP 503</span>'];

    const draw = () => {
      const st = steps[sIdx];
      let locked = false;
      card.innerHTML = `
        ${renderHeader(`القسم 2/4: Linux Terminal العملي (${sIdx + 1}/2)`, sIdx === 0 ? 40 : 52)}
        <div class="ihk-term">${logs.join('<br>')}</div>
        <div class="ihk-box"><div class="ihk-q">${st.prompt}</div></div>
        <div class="ihk-list">
          ${st.opts.map((o, i) => `<button type="button" class="ihk-btn mono" data-t="${i}">$ ${o.cmd}</button>`).join('')}
        </div>
        <div class="ihk-fb" id="ihk-fb"></div>
      `;

      card.querySelectorAll('[data-t]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (locked) return;
          locked = true;
          const chosen = st.opts[Number(btn.dataset.t)];
          logs.push(`<span style="color:#38bdf8;">$ ${chosen.cmd}</span>`);
          logs.push(chosen.out);
          const fb = card.querySelector('#ihk-fb');
          if (chosen.ok) {
            score++;
            btn.classList.add('ok');
            playExamSfx('ok');
            if (fb) { fb.className = 'ihk-fb ok'; fb.textContent = '✅ أمر احترافي (+1 نقطة)'; }
          } else {
            btn.classList.add('err');
            playExamSfx('wrong');
            if (fb) { fb.className = 'ihk-fb err'; fb.textContent = '❌ أمر غير صحيح'; }
          }
          setTimeout(() => {
            if (!activeExamEl) return;
            sIdx++;
            if (sIdx < steps.length) draw();
            else { section = 3; renderSection3(); }
          }, 820);
        });
      });
    };
    draw();
  };

  /* ---- Section 3: C++ Code Bug Hunt (2 points) ---- */
  const renderSection3 = () => {
    const lines = [
      'int* arr = new int[5];',
      'for (int i = 0; i <= 5; i++) {',
      '  arr[i] = i * 10;',
      '}',
      'delete[] arr;'
    ];
    const bugIdx = 1;
    const fixes = [
      { txt: 'for (int i = 0; i < 5; i++) {', ok: true },
      { txt: 'for (int i = 1; i <= 6; i++) {', ok: false },
      { txt: 'delete arr;', ok: false }
    ];

    let stage = 'find'; // 'find' | 'fix'
    let attempts = 0;

    const draw = (fbTxt = '', fbCls = '') => {
      card.innerHTML = `
        ${renderHeader(`القسم 3/4: تصحيح كود C++ (${stage === 'find' ? 'اكتشف الخطأ' : 'اختر التصحيح'})`, stage === 'find' ? 66 : 78)}
        <div class="ihk-box">
          <div class="ihk-q" style="margin-bottom:9px;">
            ${stage === 'find'
              ? 'البرنامج فيه خطأ Out-of-Bounds (تجاوز حدود المصفوفة). اضغط عالسطر الغلط:'
              : 'ممتاز! اختر التصحيح الصحيح للسطر رقم 2:'}
          </div>
          ${lines.map((ln, i) => `
            <div class="ihk-code-line ${stage === 'fix' && i === bugIdx ? 'hit' : ''}" data-ln="${i}">
              <span class="ihk-ln">${i + 1}</span>
              <span>${ln.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</span>
            </div>
          `).join('')}
        </div>
        ${
          stage === 'fix'
            ? `<div class="ihk-list">
                ${fixes.map((f, i) => `<button type="button" class="ihk-btn mono" data-fx="${i}">${f.txt}</button>`).join('')}
              </div>`
            : ''
        }
        <div class="ihk-fb ${fbCls}">${fbTxt}</div>
      `;

      if (stage === 'find') {
        card.querySelectorAll('[data-ln]').forEach((el) => {
          el.addEventListener('click', () => {
            const i = Number(el.dataset.ln);
            if (i === bugIdx) {
              if (attempts === 0) score++;
              stage = 'fix';
              playExamSfx('ok');
              draw(attempts === 0 ? '✅ لقطته من أول مرة (+1 نقطة)!' : '✅ صح — اختر التصحيح الآن:', 'ok');
            } else {
              attempts++;
              el.classList.add('miss');
              playExamSfx('wrong');
              draw('❌ هاد السطر سليم — انتبه لشرط الحلقة مع حجم المصفوفة [5]!', 'err');
            }
          });
        });
      } else {
        let locked = false;
        card.querySelectorAll('[data-fx]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (locked) return;
            locked = true;
            const chosen = fixes[Number(btn.dataset.fx)];
            if (chosen.ok) {
              score++;
              btn.classList.add('ok');
              playExamSfx('ok');
              const fb = card.querySelector('.ihk-fb');
              if (fb) { fb.className = 'ihk-fb ok'; fb.textContent = '✅ تصحيح مثالي! المصفوفة من 0 إلى 4 (+1 نقطة)'; }
            } else {
              btn.classList.add('err');
              playExamSfx('wrong');
              const fb = card.querySelector('.ihk-fb');
              if (fb) { fb.className = 'ihk-fb err'; fb.textContent = '❌ الصحيح: i < 5'; }
            }
            setTimeout(() => {
              if (!activeExamEl) return;
              section = 4;
              renderSection4();
            }, 820);
          });
        });
      }
    };
    draw();
  };

  /* ---- Section 4: German IT Terminology Matching (2 points) ---- */
  const renderSection4 = () => {
    const pairs = [
      { l: 'Schnittstelle', r: 'واجهة برمجية (API / Interface)' },
      { l: 'Datensicherung', r: 'النسخ الاحتياطي (Backup)' },
      { l: 'Verschlüsselung', r: 'التشفير لحماية البيانات' }
    ];
    const rightCol = [
      { id: 1, txt: pairs[1].r },
      { id: 2, txt: pairs[2].r },
      { id: 0, txt: pairs[0].r }
    ];

    let selL = null;
    const matched = new Set();
    let mistakes = 0;

    const draw = (fbTxt = '', fbCls = '') => {
      card.innerHTML = `
        ${renderHeader('القسم 4/4: مصطلحات الـ IT الألمانية (WISO & Fachbegriffe)', 92)}
        <div class="ihk-box">
          <div class="ihk-q">اضغط على المصطلح الألماني ثم اضغط على معناه الصحيح:</div>
        </div>
        <div class="ihk-grid2">
          <div class="ihk-list">
            ${pairs.map((p, i) => `
              <button type="button" class="ihk-btn mono ${matched.has(i) ? 'done' : selL === i ? 'sel' : ''}"
                data-l="${i}" ${matched.has(i) ? 'disabled' : ''}>${p.l}</button>
            `).join('')}
          </div>
          <div class="ihk-list">
            ${rightCol.map((r) => `
              <button type="button" class="ihk-btn ${matched.has(r.id) ? 'done' : ''}"
                data-r="${r.id}" ${matched.has(r.id) ? 'disabled' : ''}>${r.txt}</button>
            `).join('')}
          </div>
        </div>
        <div class="ihk-fb ${fbCls}">${fbTxt}</div>
      `;

      card.querySelectorAll('[data-l]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selL = Number(btn.dataset.l);
          draw('اختر المعنى المطابق من العمود المقابل ⬅');
        });
      });

      card.querySelectorAll('[data-r]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (selL === null) {
            draw('اضغط على المصطلح الألماني أولاً!');
            return;
          }
          const rid = Number(btn.dataset.r);
          if (rid === selL) {
            matched.add(rid);
            selL = null;
            playExamSfx('ok');
            if (matched.size >= pairs.length) {
              const pts = mistakes === 0 ? 2 : mistakes === 1 ? 1 : 0;
              score += pts;
              stopTimer();
              draw(`✅ أنهيت القسم الأخير (+${pts} نقطة)! جاري حساب النتيجة...`, 'ok');
              setTimeout(() => {
                if (!activeExamEl) return;
                section = 5;
                renderResult(false);
              }, 850);
            } else {
              draw('✅ ربط صحيح!', 'ok');
            }
          } else {
            mistakes++;
            selL = null;
            playExamSfx('wrong');
            draw('❌ مش مطابقين — جرّب مرة تانية.', 'err');
          }
        });
      });
    };
    draw();
  };

  /* ---- Final Result & Official Promotion ---- */
  const renderResult = (timedOut) => {
    stopTimer();
    const res = calcGermanGrade(score, TOTAL_POINTS);
    const p = gameState.state.player;
    const today = Number(gameState.state.time?.day) || 1;
    const meta = (gameState.state.meta = gameState.state.meta || {});

    if (res.passed) {
      playExamSfx('fanfare');
      if (isOfficial) {
        c.ihkPassed = true;
        c.ihkGrade = res.grade;
        c.ihkGradeLabel = res.label;
        c.ihkScore = score;
        c.ihkDate = timeSystem.getFormattedDate();
        // Promote career so AusbildungSystem immediately applies 2400 € full salary!
        c.monthCount = Math.max(c.monthCount, 10);
        c.xp = Math.max(c.xp, 600);
        c.trust = Math.min(100, c.trust + 15);
        meta.ausbildungXp = c.xp;

        p.money = Math.round(((p.money || 0) + 250) * 100) / 100;
        ausbildungSystem.addTransaction('🏆 مكافأة التخرّج من IHK (TechNova IT)', 250);
        if (p.needs) {
          p.needs.mood = 100;
          p.needs.stress = Math.max(0, (p.needs.stress ?? 20) - 35);
        }
        ausbildungSystem.pushMessage({
          from: '🏆 Herr Schneider (TechNova IT)',
          text: `ألف مبروك التخرّج بدرجة ${res.grade} (${res.label})! تم تثبيتك رسمياً كـ Fachinformatiker براتب شهري 2400 € ومكافأة تخرّج 250 €!`,
          choices: [
            {
              label: 'شكراً على الثقة! فخور بهذا الإنجاز (+10 مزاج)',
              mood: 10,
              resultText: '🎓 رسمياً: أنت الآن خريج IT معتمد في ألمانيا!'
            }
          ]
        });
        eventBus.emit('hud:refresh');
        eventBus.emit('phone:badge');
        openIHKCertificateModal({ onClose });
        return;
      } else if (meta.lastPracticeExamDay !== today) {
        meta.lastPracticeExamDay = today;
        c.xp += 20;
        meta.ausbildungXp = c.xp;
        if (p.needs) p.needs.focus = Math.min(100, (p.needs.focus ?? 70) + 10);
        eventBus.emit('hud:refresh');
      }
    } else {
      playExamSfx('wrong');
      if (p.needs) p.needs.stress = Math.min(100, (p.needs.stress ?? 20) + 12);
      eventBus.emit('hud:refresh');
    }

    card.innerHTML = `
      <div class="ihk-head">
        <h3 class="ihk-title">${res.passed ? '🎉 نجحت بالامتحان التجريبي!' : '📉 لم تنجح هذه المرة'}</h3>
        <span class="ihk-pill ${res.passed ? 'gold' : 'danger'}">Note ${res.grade}</span>
      </div>

      <div class="ihk-box" style="text-align:center;">
        <div style="font-size:1.45rem; font-weight:900; color:${res.passed ? '#4ade80' : '#f87171'};">
          ${score} / ${TOTAL_POINTS} نقطة
        </div>
        <div style="font-size:0.84rem; color:#cbd5e1; margin-top:4px;">
          ${timedOut ? 'انتهى الوقت المخصص للامتحان. ' : ''}التقدير الألماني: <strong>${res.grade} (${res.label})</strong>
        </div>
        <div style="font-size:0.78rem; color:#94a3b8; margin-top:8px;">
          ${
            res.passed
              ? '✅ مستواك ممتاز وجاهز للامتحان الرسمي (+20 XP تدريب يومي)!'
              : '📚 راجع جلسات الدراسة على لابتوب الشقة وجرّب مجدداً!'
          }
        </div>
      </div>

      <button type="button" class="ihk-btn pri" id="ihk-end">✅ إغلاق</button>
    `;

    card.querySelector('#ihk-end')?.addEventListener('click', () => {
      closeIHKModals();
      onClose();
    });
  };

  renderIntro();
}

/* ============================================================================
 * 3. High-Stakes Contract Rescue Session (Triggered at Abmahnung 3/3!)
 * ============================================================================ */

export function openCrisisRescueModal({ onClose = () => {} } = {}) {
  const c = ausbildungSystem.ensure();
  const { card } = createHost(true);

  const scenarios = [
    {
      q: '1/3 — Herr Schneider: "سيرفر العملاء متوقف الآن بعد آخر تحديث، والعميل عالخط! شو أوّل قرار تقني بتتخذه؟"',
      opts: [
        { txt: 'أفحص الـ Logs وأعمل Rollback فوري للنسخة المستقرة وأبلّغ الفريق', ok: true },
        { txt: 'أمسح قاعدة البيانات وأعيد تثبيت النظام من الصفر', ok: false },
        { txt: 'أقفل الموبايل وأطلع استراحة', ok: false }
      ]
    },
    {
      q: '2/3 — Frau Weber بعتتلك لقطة شاشة لإيميل يطلب كلمة سر الـ VPN عبر رابط خارجي (http://techn0va-reset.xyz). شو بتقلها؟',
      opts: [
        { txt: 'لا تضغطي الرابط أبداً — هاد تصيّد (Phishing)، احذفيه وبلّغي الـ IT Security فوراً', ok: true },
        { txt: 'سجّلي دخولك بسرعة حتى ما ينحذف حسابك', ok: false },
        { txt: 'ابعثي الرابط لكل الموظفين ليحدّثوا كلمات سرهم', ok: false }
      ]
    },
    {
      q: '3/3 — Herr Schneider: "عندك 3 إنذارات بسبب الغياب والتأخير. ليش لازم نعطيك فرصة أخيرة بـ TechNova IT؟"',
      opts: [
        { txt: 'بتحمّل المسؤولية، رح أسلّم الـ Berichtsheft كل أسبوع وألتزم بالدوام والفواتير 100%', ok: true },
        { txt: 'مو غلطي، الباص والأوسبيلدونغ صعبين كتير', ok: false },
        { txt: 'ما بيهمني، بلاقي شركة تانية بكرا', ok: false }
      ]
    }
  ];

  let idx = 0;
  let score = 0;

  const renderIntro = () => {
    card.innerHTML = `
      <div class="ihk-head">
        <h3 class="ihk-title" style="color:#f87171;">🚨 أزمة عقد — Abmahnung 3/3</h3>
        <span class="ihk-pill danger">الفرصة الأخيرة</span>
      </div>

      <div class="ihk-box">
        <div style="font-size:0.86rem; font-weight:800; color:#fecaca; margin-bottom:6px;">
          Herr Schneider استدعاك لاجتماع عاجل!
        </div>
        <div style="font-size:0.8rem; color:#cbd5e1; line-height:1.55;">
          بسبب تراكم الإنذارات، عقد الأوسبيلدونغ مهدّد بالفسخ (<strong>Kündigung</strong>).<br>
          قدّامك <strong>اختبار إنقاذ عملي</strong> من 3 قرارات حاسمة (تحتاج <strong>2/3</strong> للنجاح):<br>
          • <strong>إذا نجحت:</strong> تتصفّر إنذاراتك وترجع ثقة الشركة إلى 52%.<br>
          • <strong>إذا فشلت:</strong> يُفسخ العقد وتبدأ من جديد في فترة التجربة (مع الحفاظ على تطويراتك).
        </div>
      </div>

      <button type="button" class="ihk-btn red" id="cr-start">⚡ دخول جلسة الإنقاذ الآن</button>
    `;

    card.querySelector('#cr-start')?.addEventListener('click', () => {
      playExamSfx('click');
      renderStep();
    });
  };

  const renderStep = () => {
    const item = scenarios[idx];
    let locked = false;
    card.innerHTML = `
      <div class="ihk-head">
        <h3 class="ihk-title" style="color:#f87171;">🚨 جلسة الإنقاذ — Herr Schneider</h3>
        <span class="ihk-pill danger">${idx + 1} / ${scenarios.length}</span>
      </div>
      <div class="ihk-progress"><div class="ihk-progress-fill" style="width:${Math.round(((idx + 1) / 3) * 100)}%; background:#ef4444;"></div></div>
      <div class="ihk-box"><div class="ihk-q">${item.q}</div></div>
      <div class="ihk-list">
        ${item.opts.map((o, i) => `<button type="button" class="ihk-btn" data-co="${i}">${o.txt}</button>`).join('')}
      </div>
      <div class="ihk-fb" id="cr-fb"></div>
    `;

    card.querySelectorAll('[data-co]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (locked) return;
        locked = true;
        const chosen = item.opts[Number(btn.dataset.co)];
        const fb = card.querySelector('#cr-fb');
        if (chosen.ok) {
          score++;
          btn.classList.add('ok');
          playExamSfx('ok');
          if (fb) { fb.className = 'ihk-fb ok'; fb.textContent = '✅ جواب مقنع واحترافي!'; }
        } else {
          btn.classList.add('err');
          playExamSfx('wrong');
          if (fb) { fb.className = 'ihk-fb err'; fb.textContent = '❌ Herr Schneider غير راضٍ عن هذا القرار!'; }
        }
        setTimeout(() => {
          if (!activeExamEl) return;
          idx++;
          if (idx < scenarios.length) renderStep();
          else renderOutcome();
        }, 850);
      });
    });
  };

  const renderOutcome = () => {
    const saved = score >= 2;
    const p = gameState.state.player;

    if (saved) {
      playExamSfx('fanfare');
      c.warnings = 0;
      c.probezeitWarnings = 0;
      c.trust = 52;
      c.xp += 25;
      if (gameState.state.meta) gameState.state.meta.ausbildungXp = c.xp;
      if (p.needs) {
        p.needs.stress = Math.max(0, (p.needs.stress ?? 40) - 25);
        p.needs.mood = Math.min(100, (p.needs.mood ?? 60) + 18);
      }
      ausbildungSystem.pushMessage({
        from: '🏢 Herr Schneider (TechNova IT)',
        text: 'أثبتّ كفاءتك تحت الضغط! صفّرنا الإنذارات وأعطيناك صفحة جديدة — لا تضيّعها!',
        choices: [
          { label: 'شكراً على الفرصة التانية (+5 مزاج)', mood: 5, resultText: '💪 بداية جديدة بثقة متجددة!' }
        ]
      });
      eventBus.emit('ui:toast', '🛡️ أنقذت عقد الأوسبيلدونغ! تصفّرت الإنذارات (0/3)');
    } else {
      playExamSfx('wrong');
      c.monthCount = 1;
      c.warnings = 0;
      c.probezeitWarnings = 0;
      c.trust = 50;
      c.xp = Math.floor((c.xp || 0) * 0.5);
      if (gameState.state.meta) gameState.state.meta.ausbildungXp = c.xp;

      const penalty = Math.min(100, Math.max(0, Number(p.money) || 0));
      if (penalty > 0) {
        p.money = Math.round(((p.money || 0) - penalty) * 100) / 100;
        ausbildungSystem.addTransaction('📄 رسوم نقل لعقد تدريب جديد', -penalty);
      }
      if (p.needs) {
        p.needs.mood = 45;
        p.needs.stress = 50;
      }
      ausbildungSystem.pushMessage({
        from: '📄 عقد أوسبيلدونغ جديد (Probezeit)',
        text: 'تم فسخ العقد السابق وبدأت من الشهر 1 في فترة تجربة جديدة مع الحفاظ على تطويراتك ومعدّاتك.',
        choices: [
          { label: 'رح أبدأ بقوة هالمرة', mood: 5, resultText: '🔄 انطلاقة جديدة في فترة التجربة!' }
        ]
      });
      eventBus.emit('ui:toast', '📄 تم فسخ العقد — بدأت فترة تجربة جديدة من الشهر 1');
    }

    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');

    card.innerHTML = `
      <div class="ihk-head">
        <h3 class="ihk-title" style="color:${saved ? '#4ade80' : '#f87171'};">
          ${saved ? '🛡️ أنقذت عقدك بنجاح!' : '📄 تم فسخ العقد (Kündigung)'}
        </h3>
        <span class="ihk-pill ${saved ? 'gold' : 'danger'}">${score} / 3</span>
      </div>

      <div class="ihk-box" style="text-align:center; font-size:0.84rem; line-height:1.55;">
        ${
          saved
            ? 'أقنعت Herr Schneider بمهارتك التقنية!<br><strong style="color:#4ade80;">الإنذارات: 0/3 · ثقة الشركة: 52% · +25 XP</strong>'
            : 'لم تقنع الشركة بجدوى الاستمرار.<br><strong style="color:#fca5a5;">عدت إلى الشهر 1 (Probezeit) مع خسارة نصف الـ XP (تطويراتك بقيت معك).</strong>'
        }
      </div>

      <button type="button" class="ihk-btn ${saved ? 'grn' : 'pri'}" id="cr-done">✅ متابعة</button>
    `;

    card.querySelector('#cr-done')?.addEventListener('click', () => {
      closeIHKModals();
      onClose();
    });
  };

  renderIntro();
}
