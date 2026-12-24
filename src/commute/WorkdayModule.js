import { GermanStreetScene } from './GermanStreetScene.js';
import { WorkdayInteriorScene } from './WorkdayInteriorScene.js';
import { EdekaShopScene } from './EdekaShopScene.js';
import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { i18n } from '../systems/I18nSystem.js';
import { eventBus } from '../core/EventBus.js';
import { ausbildungSystem } from '../systems/AusbildungSystem.js';
import { enhanceStreetScene } from '../systems/LifeEconomyModule.js';
import { HeldItemRig } from '../systems/HeldItemAndPropsModule.js';
import { applyVisualUpgrade } from '../systems/VisualUpgradePipeline.js';

let activeStreet = null;
let activeInterior = null;
let activeInteriorVisual = null;
let activeOverlay = null;

const STREET_DEPS = { EdekaShopScene, HeldItemRig, applyVisualUpgrade };

const SCHOOL_TASKS = [
  {
    station: 'netLab',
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
    station: 'studentDesk',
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
    station: 'teacher',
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
    station: 'studentDesk',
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
    station: 'teacher',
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
    station: 'netLab',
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
    station: 'weber',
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
    station: 'manager',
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
    station: 'server',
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
    station: 'azubi',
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
    station: 'weber',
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
    station: 'server',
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
      position: fixed; inset: 0; z-index: 9600;
      background: radial-gradient(circle at 50% 25%, rgba(15, 23, 42, 0.92), rgba(2, 6, 23, 0.97));
      backdrop-filter: blur(12px);
      display: flex; align-items: center; justify-content: center;
      padding: 16px; pointer-events: auto !important;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc; user-select: none; -webkit-user-select: none;
    }
    .wd-backdrop * { box-sizing: border-box; }
    .wd-card {
      width: min(520px, 96vw); max-height: 92vh; overflow-y: auto;
      background: linear-gradient(155deg, #0f172a 0%, #16223a 100%);
      border: 1px solid rgba(56, 189, 248, 0.35);
      border-radius: 20px; padding: 18px 20px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
    }
    .wd-header {
      display: flex; align-items: center; justify-content: space-between;
      gap: 10px; margin-bottom: 12px;
    }
    .wd-title { margin: 0; font-size: 1.08rem; font-weight: 800; color: #f8fafc; }
    .wd-badge {
      font-size: 0.72rem; font-weight: 800; padding: 4px 10px; border-radius: 999px;
      background: rgba(56, 189, 248, 0.16); border: 1px solid rgba(56, 189, 248, 0.4);
      color: #7dd3fc; white-space: nowrap;
    }
    .wd-progress {
      height: 6px; background: rgba(30, 41, 59, 0.9); border-radius: 999px;
      overflow: hidden; margin-bottom: 14px;
    }
    .wd-progress-fill { height: 100%; background: linear-gradient(90deg, #38bdf8, #22c55e); }
    .wd-summary-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 12px 0 14px; }
    .wd-stat {
      background: rgba(2, 6, 23, 0.55); border: 1px solid rgba(148, 163, 184, 0.2);
      border-radius: 12px; padding: 10px 8px; text-align: center;
    }
    .wd-stat-val { font-size: 1rem; font-weight: 900; color: #38bdf8; }
    .wd-stat-lbl { font-size: 0.7rem; color: #94a3b8; margin-top: 2px; }
    .wd-note {
      background: rgba(251, 191, 36, 0.14);
      border: 1px solid rgba(251, 191, 36, 0.4);
      color: #fde68a;
      border-radius: 10px;
      padding: 8px 10px;
      font-size: 0.78rem;
      margin-bottom: 12px;
    }
    .wd-actions { display: flex; gap: 10px; margin-top: 10px; }
    .wd-btn {
      flex: 1; border: none; border-radius: 12px; padding: 11px 14px;
      font-size: 0.86rem; font-weight: 800; cursor: pointer; pointer-events: auto !important;
    }
    .wd-btn-pri {
      background: linear-gradient(135deg, #38bdf8, #0284c7); color: #020617;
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

let activeFeierabendPill = null;
let activeFeierabendTimer = null;

function clearFeierabendPill() {
  clearTimeout(activeFeierabendTimer);
  activeFeierabendTimer = null;
  if (activeFeierabendPill) {
    activeFeierabendPill.remove();
    activeFeierabendPill = null;
  }
}

function showFeierabendPill(text) {
  clearFeierabendPill();
  const pill = document.createElement('div');
  pill.id = 'wd-feierabend-pill';
  pill.dir = getLang() === 'ar' ? 'rtl' : 'ltr';
  pill.textContent = text;
  pill.style.cssText = `
    position: fixed;
    top: calc(92px + env(safe-area-inset-top, 0px));
    left: 50%;
    transform: translate(-50%, -10px);
    z-index: 9800;
    pointer-events: none;
    max-width: min(92vw, 520px);
    padding: 9px 18px;
    border-radius: 999px;
    background: linear-gradient(135deg, rgba(15, 23, 42, 0.94), rgba(30, 41, 59, 0.94));
    border: 1.5px solid rgba(251, 191, 36, 0.65);
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.48);
    color: #fef3c7;
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    font-size: 0.84rem;
    font-weight: 800;
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    opacity: 0;
    transition: opacity 0.28s ease, transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
  `;
  document.body.appendChild(pill);
  activeFeierabendPill = pill;
  requestAnimationFrame(() => {
    if (activeFeierabendPill !== pill) return;
    pill.style.opacity = '1';
    pill.style.transform = 'translate(-50%, 0)';
  });
  activeFeierabendTimer = setTimeout(() => {
    if (activeFeierabendPill !== pill) return;
    pill.style.opacity = '0';
    pill.style.transform = 'translate(-50%, -8px)';
    setTimeout(() => {
      if (activeFeierabendPill === pill) {
        pill.remove();
        activeFeierabendPill = null;
      }
    }, 320);
  }, 5000);
}

export function destroyDoorCommute() {
  clearFeierabendPill();
  if (activeStreet) {
    activeStreet.destroy();
    activeStreet = null;
  }
  if (activeInteriorVisual) {
    activeInteriorVisual.dispose();
    activeInteriorVisual = null;
  }
  if (activeInterior) {
    activeInterior.destroy();
    activeInterior = null;
  }
  if (activeOverlay) {
    activeOverlay.remove();
    activeOverlay = null;
  }
}

export function launchDoorCommute({
  initialYaw = null,
  initialPitch = null,
  onClose = () => {}
} = {}) {
  destroyDoorCommute();
  ausbildungSystem.ensure();

  const sched = ausbildungSystem.getTodaySchedule();
  const meta = (gameState.state.meta = gameState.state.meta || {});
  const workedToday = meta.workedDay === sched.day;
  const isFree = sched.isWeekend || workedToday;
  const destination = sched.type === 'school' ? 'school' : 'work';

  activeStreet = enhanceStreetScene(
    new GermanStreetScene({
      mode: isFree ? 'freewalk' : 'morning',
      destination,
      spawnNearHome: true,
      fromDoor: true,
      initialYaw,
      initialPitch,
      onReturnHome: () => {
        activeStreet = null;
        onClose({ worked: false, returnedHome: true });
      },
      onArrive: (dest) => {
        activeStreet = null;
        openWorkdaySession(dest, onClose);
      }
    }),
    STREET_DEPS
  );

  if (sched.isWeekend) {
    eventBus.emit('ui:toast', `🌿 ${sched.dayNameAr} — عطلة نهاية الأسبوع! استمتع بجولتك بالشارع`);
  }
}

function openWorkdaySession(destination, onClose) {
  const isWork = destination === 'work';
  const pool = isWork ? WORK_TASKS : SCHOOL_TASKS;
  const day = gameState.state.time?.day || 1;
  const startIdx = ((day - 1) * 3) % pool.length;
  const tasks = [0, 1, 2].map((i) => pool[(startIdx + i) % pool.length]);

  activeInterior = new WorkdayInteriorScene({
    destination,
    tasks,
    onComplete: ({ score = 0 } = {}) => {
      activeInteriorVisual?.dispose?.();
      activeInteriorVisual = null;
      activeInterior = null;
      renderFeierabendSummary(destination, score, onClose);
    }
  });

  // Apply PBR reflections & micro-surface shading to TechNova IT / Berufsschule
  if (activeInterior._scene) {
    activeInteriorVisual = applyVisualUpgrade(
      activeInterior._scene,
      activeInterior._renderer || null,
      { preset: 'office' }
    );
  }
}

function renderFeierabendSummary(destination, score, onClose) {
  const isWork = destination === 'work';
  const sched = ausbildungSystem.getTodaySchedule();

  advanceTimeSafe(390);

  const baseXp = 20 + score * 15;
  const baseMoney = isWork ? 28 + score * 6 : 12 + score * 4;
  const res = ausbildungSystem.recordShiftResult({
    destination,
    score,
    baseMoney,
    baseXp
  });

  const gradeShort = score === 3 ? '1,0' : score === 2 ? '2,0' : '3,5';
  const grade = score === 3 ? '1,0 (Sehr gut!)' : score === 2 ? '2,0 (Gut)' : '3,5 (Ausreichend)';
  const trustSign = res.trustDelta >= 0 ? '+' : '';
  const reportDueFriday = sched.isFriday && !ausbildungSystem.isBerichtsheftDoneThisWeek();
  const feedbackAr =
    score === 3
      ? 'ملاحظة المدرب: أداء ممتاز جداً ودقة عالية في حل المهام!'
      : score === 2
        ? 'ملاحظة المدرب: شغل جيد اليوم، استمر بنفس الحماس.'
        : 'ملاحظة المدرب: تحتاج تركيز أكثر في المهام القادمة، بالتوفيق غداً.';
  const fridayLine = reportDueFriday
    ? '\n📝 تذكير الجمعة: لا تنسَ تسليم تقرير Berichtsheft من تبويب المسار قبل النوم!'
    : '';

  const repNow = Number(gameState.state.career?.workReputation ?? 55);
  const warnNow = Number(gameState.state.career?.probezeitWarnings ?? 0);
  // Deliver a clean read-only daily breakdown to the Phone (no blocking 2D quiz/button wall!)
  ausbildungSystem.pushMessage({
    from: isWork ? '🏢 تقرير الدوام (TechNova IT)' : '🏫 تقرير اليوم (Berufsschule IT)',
    text:
      `🎉 نهاية دوام ${sched.dayNameAr}\n` +
      `✅ المهام المنجزة: ${score} / 3\n` +
      `📊 التقييم: ${grade}\n` +
      `💶 البدل اليومي: +${res.earnedMoney} € · ⚡ +${res.earnedXp} XP · 🤝 ${trustSign}${res.trustDelta}% ثقة\n` +
      `🏛️ سمعة Probezeit: ${repNow}% · تحذيرات Abmahnung: ${warnNow}/3\n` +
      `${feedbackAr}${fridayLine}`,
    answered: true,
    outcome: '📋 تم حفظ التقرير اليومي تلقائياً.'
  });

  // Seamless transition directly onto the sunset street (no blocking modal!)
  activeStreet = enhanceStreetScene(
    new GermanStreetScene({
      mode: 'return',
      destination,
      spawnNearHome: false,
      onReturnHome: () => {
        activeStreet = null;
        eventBus.emit('ui:toast', tr(
          `🏠 وصلت شقتك بالسلامة (+${res.earnedMoney} € · +${res.earnedXp} XP)`,
          `🏠 Sicher zuhause! (+${res.earnedMoney} €)`,
          `🏠 Safe at home! (+${res.earnedMoney} €)`
        ));
        onClose({ worked: true, returnedHome: true });
      }
    }),
    STREET_DEPS
  );

  // Sleek non-blocking top-center notification pill (~5s)
  showFeierabendPill(tr(
    `Feierabend • +${res.earnedMoney} € • +${res.earnedXp} XP • التقييم ${gradeShort}`,
    `Feierabend • +${res.earnedMoney} € • +${res.earnedXp} XP • Note ${gradeShort}`,
    `Feierabend • +${res.earnedMoney} € • +${res.earnedXp} XP • Grade ${gradeShort}`
  ));
}
