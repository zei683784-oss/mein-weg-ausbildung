import { GermanStreetScene } from './GermanStreetScene.js';
import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { i18n } from '../systems/I18nSystem.js';
import { eventBus } from '../core/EventBus.js';

let activeStreet = null;
let activeOverlay = null;

const SCHOOL_TASKS = [
  {
    titleAr: 'حصة الشبكات (Netzwerktechnik)',
    titleDe: 'Netzwerktechnik',
    titleEn: 'Networking Class',
    qAr: 'الأستاذ سألك: أي بروتوكول بيحوّل اسم الموقع (مثل google.de) لعنوان IP؟',
    qDe: 'Welches Protokoll übersetzt Domainnamen (z.B. google.de) in IP-Adressen?',
    qEn: 'Which protocol translates domain names into IP addresses?',
    options: [
      { txt: 'DNS', ok: true },
      { txt: 'HDMI', ok: false },
      { txt: 'SMTP', ok: false }
    ]
  },
  {
    titleAr: 'حصة البرمجة (Anwendungsentwicklung)',
    titleDe: 'Programmierung (C++ / JS)',
    titleEn: 'Programming Class',
    qAr: 'أي رمز بنستخدمه لحذف الذاكرة المحجوزة ديناميكياً بـ new في C++؟',
    qDe: 'Mit welchem Schlüsselwort gibt man in C++ dynamischen Speicher von "new" frei?',
    qEn: 'Which keyword frees heap memory allocated with "new" in C++?',
    options: [
      { txt: 'remove', ok: false },
      { txt: 'delete', ok: true },
      { txt: 'clear', ok: false }
    ]
  },
  {
    titleAr: 'حصة أنظمة التشغيل (Linux)',
    titleDe: 'Betriebssysteme (Linux)',
    titleEn: 'Operating Systems (Linux)',
    qAr: 'أي أمر بالـ Terminal بيعرض الملفات الموجودة بالمجلد الحالي؟',
    qDe: 'Welcher Linux-Befehl listet Dateien im aktuellen Ordner auf?',
    qEn: 'Which Linux command lists files in the current directory?',
    options: [
      { txt: 'ls', ok: true },
      { txt: 'rm -rf', ok: false },
      { txt: 'ping', ok: false }
    ]
  },
  {
    titleAr: 'حصة الويب (Webentwicklung)',
    titleDe: 'Webentwicklung (HTTP)',
    titleEn: 'Web Development',
    qAr: 'شو بيعني كود الحالة HTTP 404 لما يطلعلك بالمتصفح؟',
    qDe: 'Was bedeutet der HTTP-Statuscode 404?',
    qEn: 'What does HTTP status code 404 mean?',
    options: [
      { txt: 'Server OK', ok: false },
      { txt: 'Not Found (الصفحة غير موجودة)', ok: true },
      { txt: 'No Internet', ok: false }
    ]
  },
  {
    titleAr: 'حصة Git وإدارة المشاريع',
    titleDe: 'Versionskontrolle (Git)',
    titleEn: 'Version Control (Git)',
    qAr: 'بعد ما عدّلت الكود وبدك ترفعه لـ GitHub، شو الترتيب الصح؟',
    qDe: 'Was ist die richtige Reihenfolge, um Änderungen auf GitHub zu laden?',
    qEn: 'What is the right order to push changes to GitHub?',
    options: [
      { txt: 'add → commit → push', ok: true },
      { txt: 'push → delete → add', ok: false },
      { txt: 'pull → format → commit', ok: false }
    ]
  },
  {
    titleAr: 'أمن المعلومات (IT-Sicherheit)',
    titleDe: 'IT-Sicherheit',
    titleEn: 'IT Security',
    qAr: 'أي واحد من هدول أأمن لنقل كلمات المرور على الشبكة؟',
    qDe: 'Welches Protokoll überträgt Passwörter verschlüsselt?',
    qEn: 'Which protocol transmits passwords securely?',
    options: [
      { txt: 'HTTP', ok: false },
      { txt: 'FTP', ok: false },
      { txt: 'HTTPS', ok: true }
    ]
  }
];

const WORK_TASKS = [
  {
    titleAr: 'تذكرة دعم فني #104 — Frau Weber',
    titleDe: 'IT-Ticket #104 — Frau Weber',
    titleEn: 'IT Ticket #104 — Frau Weber',
    qAr: 'موظفة المحاسبة بتقول الإنترنت فاصل على جهازها بس الموبايل شغال عالواي فاي. شو أول خطوة منطقية؟',
    qDe: 'Buchhaltung: Kein Internet am PC, aber WLAN am Handy läuft. Erster Schritt?',
    qEn: 'Accounting PC has no internet, but Wi-Fi works on phones. First step?',
    options: [
      { txt: 'فحص كبل الشبكة وإعدادات IP / DNS', ok: true },
      { txt: 'فرمتة الكمبيوتر فوراً', ok: false },
      { txt: 'تغيير شاشة الكمبيوتر', ok: false }
    ]
  },
  {
    titleAr: 'طلب من المدير — Herr Schneider',
    titleDe: 'Chef: Herr Schneider',
    titleEn: 'Manager: Herr Schneider',
    qAr: 'المدير سألك يوم الجمعة الساعة 15:00 عن دفتر تقارير الأوسبيلدونغ (Berichtsheft). شو الرد الاحترافي؟',
    qDe: 'Der Chef fragt am Freitag nach deinem Berichtsheft. Was antwortest du?',
    qEn: 'Your manager asks for your weekly Berichtsheft on Friday. Best response?',
    options: [
      { txt: 'جهّزته وكتبت مهام الأسبوع، رح أرسله لك للتوقيع فوراً', ok: true },
      { txt: 'نسيته، بكتبه الشهر الجاي', ok: false },
      { txt: 'مو مهم، أنا مبرمج مو كاتب', ok: false }
    ]
  },
  {
    titleAr: 'عطل بالسيرفر قبل التسليم',
    titleDe: 'Server-Fehler vor Release',
    titleEn: 'Server Bug Before Release',
    qAr: 'رفعت تحديث جديد والموقع وقف فجأة بآخر نص ساعة بالدوام. شو بتعمل؟',
    qDe: 'Nach dem Update stürzt die App ab. Was ist die sicherste Lösung?',
    qEn: 'An update broke production 30 mins before closing. Safest move?',
    options: [
      { txt: 'أعمل Rollback للنسخة المستقرة وأفحص الـ Logs بهدوء', ok: true },
      { txt: 'أطفي السيرفر وأروح عالبيت', ok: false },
      { txt: 'أحذف قاعدة البيانات', ok: false }
    ]
  },
  {
    titleAr: 'إيميل مشبوه في الشركة',
    titleDe: 'Verdächtige E-Mail',
    titleEn: 'Suspicious Company Email',
    qAr: 'وصل إيميل بيقول "حسابك البنكي رح يتسكر، اضغط الرابط وسجّل كلمة سر الشركة". شو بتعمل؟',
    qDe: 'Eine Mail verlangt dringend dein Firmen-Passwort über einen Link. Aktion?',
    qEn: 'An email urgently asks for your company password via a link. Action?',
    options: [
      { txt: 'بفتح الرابط لأتأكد', ok: false },
      { txt: 'ببلّغ قسم الـ IT Security وبحذفه (Phishing)', ok: true },
      { txt: 'ببعته لكل الموظفين', ok: false }
    ]
  },
  {
    titleAr: 'مراجعة كود (Code Review)',
    titleDe: 'Code Review im Team',
    titleEn: 'Team Code Review',
    qAr: 'زميلك كتب ملاحظة على كودك بالـ Pull Request إنه في دالة مكررة. كيف بتتصرف؟',
    qDe: 'Ein Kollege schlägt eine Verbesserung in deinem Pull Request vor.',
    qEn: 'A teammate suggests refactoring duplicate code in your PR.',
    options: [
      { txt: 'بشكره وبحسّن الدالة وبعمل Commit جديد', ok: true },
      { txt: 'بتجاهل التعليق وبدمج الكود غصب', ok: false },
      { txt: 'بحذف المشروع كله', ok: false }
    ]
  },
  {
    titleAr: 'تحضير جهاز موظف جديد',
    titleDe: 'Onboarding: Neuer Laptop',
    titleEn: 'Onboarding: New Laptop',
    qAr: 'عم تجهّز لابتوب لموظف جديد بالشركة. شو أهم شي تتأكد منه قبل التسليم؟',
    qDe: 'Du richtest einen Laptop für einen neuen Mitarbeiter ein. Was ist Pflicht?',
    qEn: 'Setting up a laptop for a new hire. What is mandatory?',
    options: [
      { txt: 'تحديث النظام، تثبيت VPN، وإنشاء حساب بصلاحيات مناسبة', ok: true },
      { txt: 'إعطاءه كلمة سر المدير Admin للكل', ok: false },
      { txt: 'تثبيت ألعاب فقط', ok: false }
    ]
  }
];

function getLang() {
  const sample = String(i18n.t('creation.title') || '');
  if (/[\u0600-\u06FF]/.test(sample)) return 'ar';
  const raw = String(
    i18n.lang ||
    i18n.currentLang ||
    document.documentElement.lang ||
    gameState.state.settings?.language ||
    'ar'
  ).toLowerCase();
  if (raw.startsWith('ar') || document.documentElement.dir === 'rtl') return 'ar';
  if (raw.startsWith('de')) return 'de';
  return 'en';
}

function tr(ar, de, en) {
  const l = getLang();
  return l === 'de' ? de : l === 'en' ? en : ar;
}

function injectWorkdayStyles() {
  if (document.getElementById('azubi-workday-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-workday-styles';
  s.textContent = `
    .wd-backdrop {
      position: fixed;
      inset: 0;
      z-index: 9600;
      background: radial-gradient(circle at 50% 25%, rgba(15, 23, 42, 0.92), rgba(2, 6, 23, 0.97));
      backdrop-filter: blur(12px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      pointer-events: auto !important;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
      user-select: none;
      -webkit-user-select: none;
    }
    .wd-backdrop * { box-sizing: border-box; }
    .wd-card {
      width: min(520px, 96vw);
      max-height: 92vh;
      overflow-y: auto;
      background: linear-gradient(155deg, #0f172a 0%, #16223a 100%);
      border: 1px solid rgba(56, 189, 248, 0.35);
      border-radius: 20px;
      padding: 18px 20px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
    }
    .wd-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 12px;
    }
    .wd-title {
      margin: 0;
      font-size: 1.08rem;
      font-weight: 800;
      color: #f8fafc;
    }
    .wd-badge {
      font-size: 0.72rem;
      font-weight: 800;
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(56, 189, 248, 0.16);
      border: 1px solid rgba(56, 189, 248, 0.4);
      color: #7dd3fc;
      white-space: nowrap;
    }
    .wd-info-bar {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 14px;
    }
    .wd-pill {
      background: rgba(30, 41, 59, 0.85);
      border: 1px solid rgba(148, 163, 184, 0.22);
      padding: 5px 10px;
      border-radius: 10px;
      font-size: 0.76rem;
      font-weight: 700;
      color: #cbd5e1;
    }
    .wd-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-bottom: 12px;
    }
    .wd-choice {
      background: rgba(30, 41, 59, 0.72);
      border: 1px solid rgba(148, 163, 184, 0.26);
      border-radius: 14px;
      padding: 12px;
      color: #f8fafc;
      text-align: start;
      cursor: pointer;
      transition: all 0.16s ease;
      display: flex;
      flex-direction: column;
      gap: 4px;
      pointer-events: auto !important;
    }
    .wd-choice:hover, .wd-choice.recommended {
      border-color: #38bdf8;
      background: rgba(14, 165, 233, 0.16);
    }
    .wd-choice:active { transform: scale(0.98); }
    .wd-choice-title { font-size: 0.88rem; font-weight: 800; }
    .wd-choice-sub { font-size: 0.72rem; color: #94a3b8; line-height: 1.35; }
    .wd-rec-tag {
      display: inline-block;
      margin-top: 4px;
      font-size: 0.66rem;
      font-weight: 800;
      color: #4ade80;
    }

    .wd-question-box {
      background: rgba(2, 6, 23, 0.55);
      border: 1px solid rgba(148, 163, 184, 0.2);
      border-radius: 14px;
      padding: 14px;
      margin-bottom: 12px;
    }
    .wd-q-sub {
      font-size: 0.74rem;
      font-weight: 700;
      color: #38bdf8;
      margin-bottom: 6px;
    }
    .wd-q-text {
      font-size: 0.92rem;
      font-weight: 700;
      line-height: 1.45;
      color: #f8fafc;
    }
    .wd-opt-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .wd-opt {
      width: 100%;
      text-align: start;
      background: rgba(30, 41, 59, 0.82);
      border: 1px solid rgba(148, 163, 184, 0.28);
      color: #f8fafc;
      padding: 11px 14px;
      border-radius: 12px;
      font-size: 0.85rem;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.15s ease;
      pointer-events: auto !important;
    }
    .wd-opt.correct {
      background: rgba(22, 163, 74, 0.35);
      border-color: #4ade80;
      color: #dcfce7;
    }
    .wd-opt.wrong {
      background: rgba(220, 38, 38, 0.35);
      border-color: #f87171;
      color: #fee2e2;
    }

    .wd-progress {
      height: 6px;
      background: rgba(30, 41, 59, 0.9);
      border-radius: 999px;
      overflow: hidden;
      margin-bottom: 14px;
    }
    .wd-progress-fill {
      height: 100%;
      background: linear-gradient(90deg, #38bdf8, #22c55e);
      transition: width 0.3s ease;
    }

    .wd-summary-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      margin: 12px 0 16px;
    }
    .wd-stat {
      background: rgba(2, 6, 23, 0.55);
      border: 1px solid rgba(148, 163, 184, 0.2);
      border-radius: 12px;
      padding: 10px 8px;
      text-align: center;
    }
    .wd-stat-val { font-size: 1rem; font-weight: 900; color: #38bdf8; }
    .wd-stat-lbl { font-size: 0.7rem; color: #94a3b8; margin-top: 2px; }

    .wd-actions {
      display: flex;
      gap: 10px;
      margin-top: 10px;
    }
    .wd-btn {
      flex: 1;
      border: none;
      border-radius: 12px;
      padding: 11px 14px;
      font-size: 0.86rem;
      font-weight: 800;
      cursor: pointer;
      pointer-events: auto !important;
    }
    .wd-btn-sec {
      background: rgba(30, 41, 59, 0.9);
      border: 1px solid rgba(148, 163, 184, 0.3);
      color: #e2e8f0;
    }
    .wd-btn-pri {
      background: linear-gradient(135deg, #38bdf8, #0284c7);
      color: #020617;
      box-shadow: 0 6px 20px rgba(56, 189, 248, 0.32);
    }
  `;
  document.head.appendChild(s);
}

function advanceTimeSafe(mins) {
  if (typeof timeSystem.advanceMinutes === 'function') {
    timeSystem.advanceMinutes(mins);
  } else if (typeof timeSystem.advanceHours === 'function') {
    timeSystem.advanceHours(mins / 60);
  }
}

export function destroyDoorCommute() {
  if (activeStreet) {
    activeStreet.destroy();
    activeStreet = null;
  }
  if (activeOverlay) {
    activeOverlay.remove();
    activeOverlay = null;
  }
}

export function launchDoorCommute({ onClose = () => {} } = {}) {
  destroyDoorCommute();
  injectWorkdayStyles();

  const day = gameState.state.time?.day || 1;
  const meta = (gameState.state.meta = gameState.state.meta || {});
  const workedToday = meta.workedDay === day;
  const recommended = day % 2 === 1 ? 'school' : 'work';
  const isRtl = getLang() === 'ar';
  const energy = Math.round(gameState.state.player?.needs?.energy ?? 90);
  const xp = meta.ausbildungXp || 0;

  const wrap = document.createElement('div');
  wrap.className = 'wd-backdrop';
  wrap.innerHTML = `
    <div class="wd-card" dir="${isRtl ? 'rtl' : 'ltr'}">
      <div class="wd-header">
        <h3 class="wd-title">🚪 ${tr('الخروج من الشقة', 'Wohnung verlassen', 'Leave Apartment')}</h3>
        <span class="wd-badge">${tr(`اليوم ${day}`, `Tag ${day}`, `Day ${day}`)} · XP ${xp}</span>
      </div>

      <div class="wd-info-bar">
        <span class="wd-pill">🕒 ${timeSystem.getFormattedTime()}</span>
        <span class="wd-pill">⚡ ${energy}%</span>
        <span class="wd-pill">🎫 Deutschlandticket ✓</span>
      </div>

      ${
        workedToday
          ? `<div style="margin-bottom:10px; font-size:0.78rem; color:#4ade80; font-weight:700;">
              ✅ ${tr('أنهيت دوامك اليوم! يمكنك الخروج لجولة في الشارع الألماني أو المخبز.', 'Schicht heute erledigt! Du kannst noch spazieren gehen.', 'Shift completed today! You can still walk the street.')}
            </div>`
          : ''
      }

      <div class="wd-grid">
        <button type="button" class="wd-choice ${recommended === 'school' ? 'recommended' : ''}" id="wd-go-school">
          <div class="wd-choice-title">🏫 ${tr('المدرسة المهنية', 'Berufsschule IT', 'Vocational School')}</div>
          <div class="wd-choice-sub">${tr('الشارع 3D + الباص 42 + حصص برمجة وشبكات', '3D-Straße + Bus 42 + IT-Unterricht', '3D Street + Bus 42 + IT Classes')}</div>
          ${recommended === 'school' ? `<span class="wd-rec-tag">★ ${tr('جدول اليوم', 'Heute im Plan', 'Today\'s Schedule')}</span>` : ''}
        </button>

        <button type="button" class="wd-choice ${recommended === 'work' ? 'recommended' : ''}" id="wd-go-work">
          <div class="wd-choice-title">🏢 ${tr('شركة TechNova IT', 'Firma: TechNova IT', 'TechNova IT Office')}</div>
          <div class="wd-choice-sub">${tr('الشارع 3D + الباص 42 + تذاكر ومهام الشركة', '3D-Straße + Bus 42 + Praxis & Tickets', '3D Street + Bus 42 + Office Tickets')}</div>
          ${recommended === 'work' ? `<span class="wd-rec-tag">★ ${tr('جدول اليوم', 'Heute im Plan', 'Today\'s Schedule')}</span>` : ''}
        </button>
      </div>

      <div class="wd-actions">
        <button type="button" class="wd-btn wd-btn-sec" id="wd-cancel">${tr('البقاء بالشقة', 'Bleiben', 'Stay Inside')}</button>
        <button type="button" class="wd-btn wd-btn-pri" id="wd-walk-only">🚶 ${tr('جولة بالشارع فقط', 'Nur Spaziergang', 'Free Street Walk')}</button>
      </div>
    </div>
  `;

  document.body.appendChild(wrap);
  activeOverlay = wrap;

  const startStreet = (destination, mode = 'morning') => {
    wrap.remove();
    activeOverlay = null;

    if (mode === 'morning' && energy < 15) {
      eventBus.emit('ui:toast', tr('😴 طاقتك منخفضة جداً! نم قليلاً قبل الدوام', '😴 Zu müde! Schlaf erst etwas.', '😴 Too tired! Sleep first.'));
      onClose({ worked: false });
      return;
    }

    activeStreet = new GermanStreetScene({
      mode,
      destination,
      onReturnHome: () => {
        activeStreet = null;
        onClose({ worked: false, returnedHome: true });
      },
      onArrive: (dest) => {
        activeStreet = null;
        openWorkdaySession(dest, onClose);
      }
    });
  };

  wrap.querySelector('#wd-go-school').addEventListener('click', () => startStreet('school', 'morning'));
  wrap.querySelector('#wd-go-work').addEventListener('click', () => startStreet('work', 'morning'));
  wrap.querySelector('#wd-walk-only').addEventListener('click', () => startStreet(recommended, 'return'));
  wrap.querySelector('#wd-cancel').addEventListener('click', () => {
    destroyDoorCommute();
    onClose({ worked: false });
  });
}

function openWorkdaySession(destination, onClose) {
  injectWorkdayStyles();
  const isWork = destination === 'work';
  const pool = isWork ? WORK_TASKS : SCHOOL_TASKS;
  const day = gameState.state.time?.day || 1;
  const startIdx = ((day - 1) * 3) % pool.length;
  const tasks = [0, 1, 2].map((i) => pool[(startIdx + i) % pool.length]);

  let step = 0;
  let score = 0;
  let locked = false;
  const isRtl = getLang() === 'ar';

  const wrap = document.createElement('div');
  wrap.className = 'wd-backdrop';
  document.body.appendChild(wrap);
  activeOverlay = wrap;

  const renderStep = () => {
    if (step >= tasks.length) {
      renderSummary();
      return;
    }
    locked = false;
    const item = tasks[step];
    const pct = Math.round((step / tasks.length) * 100);
    const headerTitle = isWork
      ? tr('🏢 يوم عمل — TechNova GmbH', '🏢 Arbeitstag — TechNova GmbH', '🏢 Workday — TechNova GmbH')
      : tr('🏫 يوم دراسي — Berufsschule IT', '🏫 Schultag — Berufsschule IT', '🏫 School Day — Berufsschule IT');

    wrap.innerHTML = `
      <div class="wd-card" dir="${isRtl ? 'rtl' : 'ltr'}">
        <div class="wd-header">
          <h3 class="wd-title">${headerTitle}</h3>
          <span class="wd-badge">${step + 1} / ${tasks.length}</span>
        </div>

        <div class="wd-progress"><div class="wd-progress-fill" style="width:${pct}%"></div></div>

        <div class="wd-question-box">
          <div class="wd-q-sub">${tr(item.titleAr, item.titleDe, item.titleEn)}</div>
          <div class="wd-q-text">${tr(item.qAr, item.qDe, item.qEn)}</div>
        </div>

        <div class="wd-opt-list">
          ${item.options
            .map(
              (opt, idx) => `
            <button type="button" class="wd-opt" data-idx="${idx}">${opt.txt}</button>`
            )
            .join('')}
        </div>
      </div>
    `;

    wrap.querySelectorAll('.wd-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (locked) return;
        locked = true;
        const idx = Number(btn.dataset.idx);
        const chosen = item.options[idx];
        if (chosen.ok) {
          score++;
          btn.classList.add('correct');
        } else {
          btn.classList.add('wrong');
          const rightIdx = item.options.findIndex((o) => o.ok);
          wrap.querySelector(`.wd-opt[data-idx="${rightIdx}"]`)?.classList.add('correct');
        }
        setTimeout(() => {
          step++;
          renderStep();
        }, 850);
      });
    });
  };

  const renderSummary = () => {
    advanceTimeSafe(390);

    const player = gameState.state.player;
    const needs = player.needs;
    const meta = (gameState.state.meta = gameState.state.meta || {});

    const earnedXp = 20 + score * 15;
    const dailyAllowance = isWork ? 28 + score * 6 : 12 + score * 4;
    const stressDelta = score === 3 ? 6 : 15;

    player.money = Math.round((player.money || 0) + dailyAllowance);
    meta.ausbildungXp = (meta.ausbildungXp || 0) + earnedXp;
    meta.workedDay = day;

    needs.energy = Math.max(8, (needs.energy ?? 80) - 32);
    needs.hunger = Math.max(10, (needs.hunger ?? 75) - 26);
    needs.stress = Math.min(100, (needs.stress ?? 15) + stressDelta);
    needs.focus = Math.max(15, (needs.focus ?? 70) - 18);
    needs.mood = Math.min(100, Math.max(20, (needs.mood ?? 75) + (score >= 2 ? 8 : -5)));

    const grade = score === 3 ? '1,0 (Sehr gut!)' : score === 2 ? '2,0 (Gut)' : '3,5 (Ausreichend)';

    wrap.innerHTML = `
      <div class="wd-card" dir="${isRtl ? 'rtl' : 'ltr'}">
        <div class="wd-header">
          <h3 class="wd-title">🎉 ${tr('نهاية الدوام (Feierabend!)', 'Feierabend!', 'Shift Complete!')}</h3>
          <span class="wd-badge">${grade}</span>
        </div>

        <div class="wd-progress"><div class="wd-progress-fill" style="width:100%"></div></div>

        <div style="font-size:0.84rem; color:#cbd5e1; margin-bottom:8px;">
          ${tr(
            `أنجزت ${score} من 3 مهام بنجاح. حان وقت العودة إلى بنايتك (رقم 14) في المساء.`,
            `Du hast ${score}/3 Aufgaben gelöst. Zeit für den Heimweg zu Haus Nr. 14!`,
            `You solved ${score}/3 tasks. Time to head back to Building Nr. 14!`
          )}
        </div>

        <div class="wd-summary-grid">
          <div class="wd-stat">
            <div class="wd-stat-val" style="color:#4ade80;">+${dailyAllowance} €</div>
            <div class="wd-stat-lbl">${tr('بدل تدريب', 'Vergütung', 'Stipend')}</div>
          </div>
          <div class="wd-stat">
            <div class="wd-stat-val">+${earnedXp} XP</div>
            <div class="wd-stat-lbl">${tr('خبرة IT', 'IT-XP', 'IT XP')}</div>
          </div>
          <div class="wd-stat">
            <div class="wd-stat-val" style="color:#fbbf24;">${timeSystem.getFormattedTime()}</div>
            <div class="wd-stat-lbl">${tr('الساعة الآن', 'Uhrzeit', 'Time Now')}</div>
          </div>
        </div>

        <div class="wd-actions">
          <button type="button" class="wd-btn wd-btn-sec" id="wd-fast-home">🏠 ${tr('عودة سريعة لمدخل العمارة', 'Direkt zu Haus Nr. 14', 'Quick to Building Nr. 14')}</button>
          <button type="button" class="wd-btn wd-btn-pri" id="wd-sunset-walk">🌇 ${tr('المشي بالغروب عالشارع', 'Heimweg bei Sonnenuntergang', 'Walk Home at Sunset')}</button>
        </div>
      </div>
    `;

    wrap.querySelector('#wd-fast-home').addEventListener('click', () => {
      wrap.remove();
      activeOverlay = null;
      activeStreet = new GermanStreetScene({
        mode: 'return',
        destination,
        spawnNearHome: true,
        onReturnHome: () => {
          activeStreet = null;
          eventBus.emit('ui:toast', tr(
            `🏠 وصلت لمدخل بنايتك! (+${dailyAllowance} € · +${earnedXp} XP)`,
            `🏠 An Haus Nr. 14 angekommen! (+${dailyAllowance} €)`,
            `🏠 Arrived at Building Nr. 14! (+${dailyAllowance} €)`
          ));
          onClose({ worked: true, returnedHome: true });
        }
      });
    });

    wrap.querySelector('#wd-sunset-walk').addEventListener('click', () => {
      wrap.remove();
      activeOverlay = null;
      activeStreet = new GermanStreetScene({
        mode: 'return',
        destination,
        onReturnHome: () => {
          activeStreet = null;
          eventBus.emit('ui:toast', tr(
            `🏠 وصلت شقتك بالسلامة (+${dailyAllowance} €)`,
            `🏠 Sicher zuhause! (+${dailyAllowance} €)`,
            `🏠 Safe at home! (+${dailyAllowance} €)`
          ));
          onClose({ worked: true, returnedHome: true });
        }
      });
    });
  };

  renderStep();
}
