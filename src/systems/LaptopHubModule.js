import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { ausbildungSystem, UPGRADES_CATALOG } from './AusbildungSystem.js';
import { getSharedAudioContext, resumeSharedAudioContext } from './AudioAndPhone.js';

let activeLaptopEl = null;

function playLapSfx(type) {
  try {
    const ctx = resumeSharedAudioContext?.() || getSharedAudioContext?.();
    if (!ctx) return;
    const now = ctx.currentTime;

    const tone = (freq, dur, vol = 0.07, wave = 'sine', delay = 0) => {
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
      tone(587, 0.09, 0.08, 'triangle', 0);
      tone(880, 0.16, 0.08, 'triangle', 0.08);
    } else if (type === 'cash') {
      tone(659, 0.08, 0.08, 'triangle', 0);
      tone(880, 0.09, 0.08, 'triangle', 0.07);
      tone(1174, 0.18, 0.09, 'triangle', 0.15);
    } else if (type === 'wrong') {
      tone(220, 0.16, 0.08, 'sawtooth', 0);
    } else {
      tone(740, 0.05, 0.05, 'sine', 0);
    }
  } catch {
    // Ignore audio errors
  }
}

/* ============================================================================
 * Study & Freelance Content Pools
 * ============================================================================ */

const GERMAN_IT_DRILLS = [
  {
    q: 'المدير قالك: "Schick mir bitte das Protokoll bis Feierabend." — شو المقصود بـ Feierabend؟',
    opts: [
      { txt: 'نهاية ساعات الدوام الرسمي', ok: true },
      { txt: 'استراحة الغداء', ok: false },
      { txt: 'إجازة مرضية', ok: false }
    ]
  },
  {
    q: 'شو معنى المصطلح التقني الألماني "Datensicherung"؟',
    opts: [
      { txt: 'حذف قاعدة البيانات', ok: false },
      { txt: 'نسخ احتياطي للبيانات (Backup)', ok: true },
      { txt: 'سرعة الإنترنت', ok: false }
    ]
  },
  {
    q: 'مرضت الصبح وما بتقدر تداوم بألمانيا — شو اسم الإجراء الرسمي؟',
    opts: [
      { txt: 'Krankmeldung + Arbeitsunfähigkeitsbescheinigung (AU)', ok: true },
      { txt: 'Kehrwoche', ok: false },
      { txt: 'Abmahnung', ok: false }
    ]
  },
  {
    q: 'شو معنى "Schnittstelle" بمشاريع البرمجة الألمانية؟',
    opts: [
      { txt: 'واجهة برمجية / نقطة ربط (Interface / API)', ok: true },
      { txt: 'كلمة السر', ok: false },
      { txt: 'شاشة الكمبيوتر', ok: false }
    ]
  },
  {
    q: 'شو يعني "Probezeit" بعقد الأوسبيلدونغ؟',
    opts: [
      { txt: 'فترة التجربة (أول 1–4 أشهر)', ok: true },
      { txt: 'العطلة السنوية', ok: false },
      { txt: 'ساعات العمل الإضافية', ok: false }
    ]
  },
  {
    q: 'لما تقرأ على السيرفر "Wartungsarbeiten" — شو عم يصير؟',
    opts: [
      { txt: 'أعمال صيانة وتحديث للنظام', ok: true },
      { txt: 'هجوم اختراق', ok: false },
      { txt: 'توظيف جديد', ok: false }
    ]
  },
  {
    q: 'زميلك قالك "Können wir kurz eine Übergabe machen?" — شو بدو؟',
    opts: [
      { txt: 'تسليم واستلام المهام بينكما (Handover)', ok: true },
      { txt: 'نروح نشرب قهوة', ok: false },
      { txt: 'نفرمت السيرفر', ok: false }
    ]
  },
  {
    q: 'شو معنى "Verschlüsselung" بأمن المعلومات؟',
    opts: [
      { txt: 'التشفير (Encryption)', ok: true },
      { txt: 'ضغط الملفات', ok: false },
      { txt: 'تحديث المتصفح', ok: false }
    ]
  }
];

const IT_TECH_DRILLS = [
  {
    q: 'في C++، لما تحجز مصفوفة ديناميكياً عبر int* a = new int[10]; كيف بتحررها صح؟',
    opts: [
      { txt: 'delete[] a;', ok: true },
      { txt: 'delete a;', ok: false },
      { txt: 'free(a[10]);', ok: false }
    ]
  },
  {
    q: 'أي منفذ (Port) افتراضي يستخدمه بروتوكول SSH للاتصال الآمن بالسيرفر؟',
    opts: [
      { txt: 'Port 22', ok: true },
      { txt: 'Port 80', ok: false },
      { txt: 'Port 53', ok: false }
    ]
  },
  {
    q: 'أي أمر Linux بيعرض المساحة المتبقية على القرص الصلب بشكل مقروء؟',
    opts: [
      { txt: 'df -h', ok: true },
      { txt: 'mkdir -p', ok: false },
      { txt: 'cat /etc/hosts', ok: false }
    ]
  },
  {
    q: 'شو وظيفة بروتوكول DHCP بالشبكة المحلية؟',
    opts: [
      { txt: 'توزيع عناوين IP تلقائياً للأجهزة', ok: true },
      { txt: 'تشفير صفحات الويب', ok: false },
      { txt: 'ترجمة الكود إلى لغة آلة', ok: false }
    ]
  },
  {
    q: 'كود الحالة HTTP 502 Bad Gateway عادةً بيدل على شو؟',
    opts: [
      { txt: 'مشكلة اتصال بين الـ Proxy/Nginx والسيرفر الخلفي', ok: true },
      { txt: 'كلمة المرور خاطئة', ok: false },
      { txt: 'تم حفظ الملف بنجاح', ok: false }
    ]
  },
  {
    q: 'في Git، أي أمر بيورّجيك الفروقات (التعديلات) قبل ما تعمل commit؟',
    opts: [
      { txt: 'git diff', ok: true },
      { txt: 'git clone', ok: false },
      { txt: 'git init', ok: false }
    ]
  },
  {
    q: 'شو الفرق الجوهري بين const int* p و int* const p في C++؟',
    opts: [
      { txt: 'الأول القيمة ثابتة والمؤشر يتغير، والثاني المؤشر ثابت', ok: true },
      { txt: 'ما في أي فرق بينهما', ok: false },
      { txt: 'الاثنين بيمنعوا طباعة القيمة', ok: false }
    ]
  },
  {
    q: 'لإعادة تشغيل خدمة nginx على خادم Ubuntu Linux شو الأمر الصحيح؟',
    opts: [
      { txt: 'sudo systemctl restart nginx', ok: true },
      { txt: 'ping nginx --restart', ok: false },
      { txt: 'rm -rf /etc/nginx', ok: false }
    ]
  }
];

const BERICHT_ENTRIES = [
  'فحص وإصلاح أعطال الشبكة وتذاكر الدعم الفني (Helpdesk)',
  'مراقبة سجلات السيرفرات وتطبيق تحديثات Linux الآمنة',
  'تطوير ومراجعة كود C++ / JavaScript وإدارة Git Pull Requests',
  'توعية أمن المعلومات وفحص رسائل التصيّد (Phishing)',
  'حضور حصص Berufsschule: شبكات TCP/IP وأنظمة التشغيل'
];

const FREELANCE_CONTRACTS = [
  {
    id: 'landing_page',
    tier: 'مبتدئ',
    icon: '🌐',
    title: 'صفحة ويب لمقهى ألماني (Café Landing Page)',
    client: 'Café am Markt · Lindenstraße',
    pay: 52,
    xp: 18,
    energy: 20,
    mins: 80,
    reqText: 'متاح بعطلة نهاية الأسبوع (أو يومياً بعد شراء ThinkPad)',
    canUnlock: ({ sched, has }) => sched.isWeekend || has('thinkpad'),
    question: 'صاحب المقهى بدو الموقع يفتح بسرعة عالموبايل والصور ثقيلة (8MB). شو الحل الاحترافي؟',
    opts: [
      { txt: 'ضغط الصور لصيغة WebP وتفعيل Lazy Loading', ok: true },
      { txt: 'حذف كل الصور من الموقع', ok: false },
      { txt: 'تكبير حجم الخط بس', ok: false }
    ]
  },
  {
    id: 'shop_speedup',
    tier: 'متوسط · Dual Monitor',
    icon: '🖥️',
    title: 'تسريع قاعدة بيانات متجر إلكتروني',
    client: 'Bäckerei & Shop Online GmbH',
    pay: 95,
    xp: 32,
    energy: 25,
    mins: 100,
    reqText: '🔒 يتطلب شراء الشاشة التانية (Dual Monitor) من المتجر',
    canUnlock: ({ has }) => has('dual_monitor'),
    question: 'بحث المنتجات بالمتجر بياخد 4 ثواني لأن جدول الطلبات فيه مليون سطر. شو أول حل هندسي؟',
    opts: [
      { txt: 'إضافة Index على أعمدة البحث وتفعيل Caching للاستعلامات المتكررة', ok: true },
      { txt: 'مسح طلبات الزبائن القديمة كلها', ok: false },
      { txt: 'تغيير لون خلفية المتجر', ok: false }
    ]
  },
  {
    id: 'docker_deploy',
    tier: 'احترافي · ThinkPad + 150 XP',
    icon: '🚀',
    title: 'نشر سيرفر Linux + Docker + HTTPS لعميل',
    client: 'NordCloud Startups Berlin',
    pay: 145,
    xp: 48,
    energy: 28,
    mins: 120,
    reqText: '🔒 يتطلب لابتوب ThinkPad + خبرة 150 XP على الأقل',
    canUnlock: ({ has, xp }) => has('thinkpad') && xp >= 150,
    question: 'عم ترفع API للشركة على VPS جديد بـ Ubuntu. شو خطوة الأمان الأساسية قبل الفتح للعملاء؟',
    opts: [
      { txt: 'تفعيل Firewall (UFW) + شهادة SSL/HTTPS عبر Nginx ومنع دخول root بكلمة سر', ok: true },
      { txt: 'فتح كل المنافذ 1–65535 للجميع', ok: false },
      { txt: 'حفظ كلمات المرور بملف نصي عام عالويب', ok: false }
    ]
  }
];

/* ============================================================================
 * Styles & Helpers
 * ============================================================================ */

function injectLaptopStyles() {
  if (document.getElementById('azubi-laptop-hub-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-laptop-hub-styles';
  s.textContent = `
    .lh-backdrop {
      position: fixed; inset: 0; z-index: 9650;
      background: rgba(2, 6, 23, 0.84);
      backdrop-filter: blur(10px);
      display: flex; align-items: center; justify-content: center;
      padding: 10px;
      pointer-events: auto !important;
      user-select: none; -webkit-user-select: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .lh-backdrop * { box-sizing: border-box; }
    .lh-shell {
      width: min(620px, 97vw);
      max-height: 91dvh;
      display: flex; flex-direction: column;
      background: linear-gradient(160deg, #0b1220 0%, #111c33 100%);
      border: 2px solid rgba(56, 189, 248, 0.42);
      border-radius: 18px;
      overflow: hidden;
      box-shadow: 0 28px 70px rgba(0, 0, 0, 0.78);
    }
    .lh-bar {
      display: flex; justify-content: space-between; align-items: center; gap: 8px;
      padding: 9px 14px;
      background: #060b16;
      border-bottom: 1px solid rgba(148, 163, 184, 0.22);
      font-size: 0.78rem;
    }
    .lh-bar-left { display: flex; align-items: center; gap: 8px; font-weight: 800; color: #38bdf8; }
    .lh-bar-right { display: flex; align-items: center; gap: 8px; color: #cbd5e1; font-weight: 700; }
    .lh-close {
      background: rgba(239, 68, 68, 0.24); color: #fecaca;
      border: 1px solid rgba(239, 68, 68, 0.48);
      border-radius: 8px; padding: 4px 10px; font-weight: 800; cursor: pointer;
    }
    .lh-tabs {
      display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px;
      padding: 8px 12px;
      background: rgba(15, 23, 42, 0.72);
      border-bottom: 1px solid rgba(148, 163, 184, 0.16);
    }
    .lh-tab {
      position: relative;
      border: 1px solid rgba(148, 163, 184, 0.22);
      background: #162032; color: #cbd5e1;
      border-radius: 9px; padding: 7px 4px;
      font-size: 0.74rem; font-weight: 800;
      cursor: pointer; touch-action: manipulation;
    }
    .lh-tab.active {
      background: linear-gradient(135deg, #0284c7, #0369a1);
      border-color: #38bdf8; color: #fff;
    }
    .lh-dot {
      position: absolute; top: 4px; left: 5px;
      width: 7px; height: 7px; border-radius: 50%; background: #ef4444;
    }
    .lh-body {
      padding: 12px 14px 14px;
      overflow-y: auto; flex: 1;
    }
    .lh-card {
      background: rgba(15, 23, 42, 0.84);
      border: 1px solid rgba(148, 163, 184, 0.24);
      border-radius: 13px; padding: 11px 12px; margin-bottom: 9px;
    }
    .lh-card.hl {
      border-color: rgba(56, 189, 248, 0.5);
      background: rgba(8, 47, 73, 0.34);
    }
    .lh-card.ok {
      border-color: rgba(74, 222, 128, 0.5);
      background: rgba(20, 83, 45, 0.24);
    }
    .lh-title { font-size: 0.9rem; font-weight: 800; color: #f8fafc; margin-bottom: 4px; }
    .lh-desc { font-size: 0.76rem; color: #94a3b8; line-height: 1.45; }
    .lh-grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 9px; }
    .lh-grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px; margin-bottom: 9px; }
    .lh-stat {
      background: rgba(2, 6, 23, 0.6);
      border: 1px solid rgba(148, 163, 184, 0.2);
      border-radius: 10px; padding: 8px 6px; text-align: center;
    }
    .lh-stat-v { font-size: 0.92rem; font-weight: 900; color: #38bdf8; }
    .lh-stat-l { font-size: 0.68rem; color: #94a3b8; margin-top: 2px; }

    .lh-check {
      display: flex; align-items: center; gap: 8px;
      padding: 8px 10px; border-radius: 10px; margin-bottom: 6px;
      background: rgba(2, 6, 23, 0.52);
      border: 1px solid rgba(148, 163, 184, 0.22);
      font-size: 0.78rem; cursor: pointer;
    }
    .lh-check.on {
      border-color: #38bdf8; background: rgba(14, 165, 233, 0.18); color: #e0f2fe;
    }
    .lh-btn {
      width: 100%; border: none; border-radius: 10px; padding: 10px 12px;
      font-size: 0.82rem; font-weight: 800; cursor: pointer;
      touch-action: manipulation; pointer-events: auto !important;
      transition: transform 0.1s ease, opacity 0.15s ease;
    }
    .lh-btn:active { transform: scale(0.98); }
    .lh-btn:disabled { opacity: 0.48; cursor: default; }
    .lh-btn-pri { background: linear-gradient(135deg, #38bdf8, #0284c7); color: #020617; }
    .lh-btn-grn { background: linear-gradient(135deg, #4ade80, #16a34a); color: #022c22; }
    .lh-btn-sec {
      background: rgba(30, 41, 59, 0.9);
      border: 1px solid rgba(148, 163, 184, 0.32);
      color: #e2e8f0;
    }
    .lh-opt {
      width: 100%; text-align: start; margin-bottom: 7px;
      background: rgba(30, 41, 59, 0.9);
      border: 1px solid rgba(148, 163, 184, 0.3);
      color: #f8fafc; padding: 10px 12px; border-radius: 10px;
      font-size: 0.81rem; font-weight: 700; cursor: pointer;
    }
    .lh-opt.correct { background: rgba(22, 163, 74, 0.34); border-color: #4ade80; color: #dcfce7; }
    .lh-opt.wrong { background: rgba(220, 38, 38, 0.34); border-color: #f87171; color: #fee2e2; }
    .lh-note {
      margin-top: 8px; text-align: center; font-size: 0.78rem;
      font-weight: 700; color: #7dd3fc; min-height: 18px;
    }
    .lh-ltr {
      direction: ltr;
      unicode-bidi: isolate;
      display: inline-block;
    }
    @media (max-height: 520px) {
      .lh-backdrop { padding: 6px; }
      .lh-shell { max-height: 96dvh; border-radius: 14px; }
      .lh-bar { padding: 5px 10px; font-size: 0.72rem; }
      .lh-tabs { padding: 5px 10px; gap: 4px; }
      .lh-tab { padding: 5px 4px; font-size: 0.68rem; }
      .lh-body { padding: 8px 10px 10px; }
      .lh-grid3 { gap: 5px; margin-bottom: 6px; }
      .lh-stat { padding: 5px 4px; }
      .lh-stat-v { font-size: 0.82rem; }
      .lh-stat-l { font-size: 0.62rem; }
      .lh-card { padding: 8px 10px; margin-bottom: 6px; }
      .lh-title { font-size: 0.8rem; margin-bottom: 2px; }
      .lh-desc { font-size: 0.69rem; line-height: 1.3; margin-bottom: 6px !important; }
      .lh-btn { padding: 7px 10px; font-size: 0.74rem; }
    }
  `;
  document.head.appendChild(s);
}

function getXpMultiplier() {
  let m = 1.0;
  if (ausbildungSystem.hasUpgrade('dual_monitor')) m += 0.2;
  if (ausbildungSystem.hasUpgrade('thinkpad')) m += 0.35;
  return m;
}

function getStudyStateToday() {
  const today = Number(gameState.state.time?.day) || 1;
  const meta = (gameState.state.meta = gameState.state.meta || {});
  if (meta.laptopStudyDay !== today) {
    meta.laptopStudyDay = today;
    meta.laptopStudyCount = 0;
  }
  return { today, count: Number(meta.laptopStudyCount) || 0, max: 2 };
}

let activeQuizTimer = null;

export function closeLaptopHubModal() {
  if (activeQuizTimer) {
    clearTimeout(activeQuizTimer);
    activeQuizTimer = null;
  }
  if (activeLaptopEl) {
    activeLaptopEl.remove();
    activeLaptopEl = null;
  }
}

/* ============================================================================
 * Main AzubiOS Laptop Hub
 * ============================================================================ */

export function openLaptopHubModal({
  initialTab = 'study',
  onTaskCompleted = () => {},
  onOpenShop = null,
  onClose = () => {}
} = {}) {
  closeLaptopHubModal();
  injectLaptopStyles();
  ausbildungSystem.ensure();

  let activeTab = initialTab;
  let selectedReportLines = new Set([0, 2]);
  let activeQuiz = null; // { mode: 'german'|'tech'|'freelance', contract?, items, idx, score, locked }
  let noteMsg = '';

  const finishClose = () => {
    closeLaptopHubModal();
    onClose();
  };

  const backdrop = document.createElement('div');
  backdrop.className = 'lh-backdrop';
  backdrop.addEventListener('pointerdown', (e) => e.stopPropagation());
  backdrop.addEventListener('pointermove', (e) => e.stopPropagation());
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) finishClose();
  });

  const shell = document.createElement('div');
  shell.className = 'lh-shell';
  shell.dir = 'rtl';
  backdrop.appendChild(shell);
  document.body.appendChild(backdrop);
  activeLaptopEl = backdrop;

  const shuffleOpts = (opts) => {
    const out = opts.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  };

  const startStudyDrill = (track) => {
    const study = getStudyStateToday();
    if (study.count >= study.max) {
      playLapSfx('wrong');
      noteMsg = '⏳ أنجزت جلستي الدراسة اليوم (الحد الأقصى 2/يوم) — ارتح أو كمّل بكرا!';
      render();
      return;
    }
    const needs = gameState.state.player?.needs;
    if (needs && (needs.energy ?? 80) < 18) {
      playLapSfx('wrong');
      noteMsg = '😴 طاقتك منخفضة جداً للدراسة — اشرب قهوة أو نم أولاً.';
      render();
      return;
    }

    const pool = track === 'german' ? GERMAN_IT_DRILLS : IT_TECH_DRILLS;
    const offset = ((study.today - 1) * 3 + study.count * 2) % pool.length;
    const items = [0, 1, 2].map((i) => {
      const raw = pool[(offset + i) % pool.length];
      return { ...raw, opts: shuffleOpts(raw.opts) };
    });
    activeQuiz = { mode: track, items, idx: 0, score: 0, locked: false };
    noteMsg = '';
    playLapSfx('click');
    render();
  };

  const startFreelanceContract = (contract) => {
    const c = ausbildungSystem.ensure();
    const today = Number(gameState.state.time?.day) || 1;
    if (c.lastFreelanceDay === today) {
      playLapSfx('wrong');
      noteMsg = '⏳ أنجزت عقد Freelance اليوم بالفعل — جرّب مجدداً غداً!';
      render();
      return;
    }
    const needs = gameState.state.player?.needs;
    if (needs && ((needs.energy ?? 80) < contract.energy || (needs.focus ?? 70) < 20)) {
      playLapSfx('wrong');
      noteMsg = `😴 تحتاج طاقة (${contract.energy}%+) وتركيز (20%+) لإنجاز هذا العقد.`;
      render();
      return;
    }

    activeQuiz = {
      mode: 'freelance',
      contract,
      items: [{ q: contract.question, opts: shuffleOpts(contract.opts) }],
      idx: 0,
      score: 0,
      locked: false
    };
    noteMsg = '';
    playLapSfx('click');
    render();
  };

  const finishActiveQuiz = () => {
    const qz = activeQuiz;
    activeQuiz = null;
    const c = ausbildungSystem.ensure();
    const p = gameState.state.player;
    const needs = p.needs;
    const mult = getXpMultiplier();

    if (qz.mode === 'freelance') {
      const ct = qz.contract;
      const perfect = qz.score >= 1;
      const pay = perfect ? ct.pay : 0;
      const xpGain = Math.round((perfect ? ct.xp : 6) * mult);

      const todayNum = Number(gameState.state.time?.day) || 1;
      c.lastFreelanceDay = todayNum;
      if (timeSystem.getDayOfWeek?.() === 0 && gameState.state.meta) {
        gameState.state.meta.sundayHeavyHustleDay = todayNum;
      }
      c.xp += xpGain;
      if (gameState.state.meta) gameState.state.meta.ausbildungXp = c.xp;
      if (pay > 0) {
        p.money = Math.round(((p.money || 0) + pay) * 100) / 100;
        ausbildungSystem.addTransaction(`💻 Freelance: ${ct.title.split('(')[0].trim()}`, pay);
      }

      if (needs) {
        needs.energy = Math.max(5, (needs.energy ?? 80) - ct.energy);
        needs.focus = Math.max(10, (needs.focus ?? 70) - 14);
        needs.stress = Math.min(100, (needs.stress ?? 15) + (perfect ? 5 : 11));
        needs.mood = Math.max(0, Math.min(100, (needs.mood ?? 75) + (perfect ? 8 : -5)));
      }
      timeSystem.advanceMinutes(ct.mins);
      onTaskCompleted();
      eventBus.emit('hud:refresh');
      eventBus.emit('phone:badge');
      playLapSfx(perfect ? 'cash' : 'wrong');
      noteMsg = perfect
        ? `🎉 العميل مبسوط! سلّمت المشروع وحوّل لك +${pay} € (+${xpGain} XP)`
        : `❌ رفض العميل التسليم لوجود خطأ تقني (0 € · +${xpGain} XP تعلّم) — حاول مجدداً غداً!`;
      eventBus.emit('ui:toast', noteMsg);
      render();
      return;
    }

    // Study session completion
    const study = getStudyStateToday();
    gameState.state.meta.laptopStudyCount = study.count + 1;

    const baseXp = 10 + qz.score * 9;
    const b2Extra = qz.mode === 'german' && ausbildungSystem.hasUpgrade('deutsch_b2') ? 1.2 : 1.0;
    const xpGain = Math.round(baseXp * mult * b2Extra);
    const trustGain = qz.score === 3 ? 3 : qz.score === 2 ? 1 : 0;

    c.xp += xpGain;
    c.trust = Math.min(100, c.trust + trustGain);
    if (gameState.state.meta) gameState.state.meta.ausbildungXp = c.xp;

    if (needs) {
      needs.energy = Math.max(5, (needs.energy ?? 80) - 12);
      needs.focus = Math.min(100, (needs.focus ?? 70) + (qz.score >= 2 ? 12 : 4));
      needs.mood = Math.min(100, (needs.mood ?? 75) + (qz.score >= 2 ? 6 : 1));
    }
    timeSystem.advanceMinutes(35);
    onTaskCompleted();
    eventBus.emit('hud:refresh');
    playLapSfx('ok');

    const trTxt = trustGain ? ` · +${trustGain}% ثقة` : '';
    noteMsg = `🎓 أنهيت جلسة الدراسة (${qz.score}/3)! +${xpGain} XP${trTxt}`;
    eventBus.emit('ui:toast', noteMsg);
    render();
  };

  const renderQuizView = () => {
    const qz = activeQuiz;
    const cur = qz.items[qz.idx];
    const title =
      qz.mode === 'german'
        ? '🇩🇪 تدريب الألماني المهني (Deutsch für IT)'
        : qz.mode === 'tech'
          ? '💻 تدريب IHK والبرمجة'
          : `${qz.contract.icon} ${qz.contract.title}`;

    return `
      <div class="lh-card hl">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <strong style="font-size:0.88rem; color:#38bdf8;">${title}</strong>
          <span class="lh-ltr" style="font-size:0.74rem; color:#cbd5e1; font-weight:800;">${qz.idx + 1} / ${qz.items.length}</span>
        </div>
        <div style="font-size:0.9rem; font-weight:700; line-height:1.5; margin-bottom:12px;">${cur.q}</div>
        ${cur.opts
          .map((o, i) => `<button type="button" class="lh-opt" data-qopt="${i}">${o.txt}</button>`)
          .join('')}
      </div>
      <button type="button" class="lh-btn lh-btn-sec" id="lh-cancel-quiz">إلغاء والعودة</button>
    `;
  };

  const renderStudyTab = () => {
    const study = getStudyStateToday();
    const multPct = Math.round((getXpMultiplier() - 1) * 100);
    const rank = ausbildungSystem.getRankInfo();

    return `
      <div class="lh-grid3">
        <div class="lh-stat">
          <div class="lh-stat-v"><span class="lh-ltr">${study.count} / ${study.max}</span></div>
          <div class="lh-stat-l">جلسات اليوم</div>
        </div>
        <div class="lh-stat">
          <div class="lh-stat-v" style="color:#4ade80;"><span class="lh-ltr">${rank.xp} XP</span></div>
          <div class="lh-stat-l">خبرتك الكلية</div>
        </div>
        <div class="lh-stat">
          <div class="lh-stat-v" style="color:#fbbf24;"><span class="lh-ltr">+${multPct}%</span></div>
          <div class="lh-stat-l">مضاعف العتاد</div>
        </div>
      </div>

      <div class="lh-card hl">
        <div class="lh-title">🇩🇪 Deutsch für IT & Arbeitsplatz (ألماني مهني)</div>
        <div class="lh-desc" style="margin-bottom:10px;">
          3 مواقف ومصطلحات ألمانية تسمعها يومياً بالشركة · 35 دقيقة · +XP +تركيز +ثقة الشركة.
          ${ausbildungSystem.hasUpgrade('deutsch_b2') ? '<br><strong style="color:#4ade80;">✓ شهادة B2 نشطة (+20% خبرة إضافية)</strong>' : ''}
        </div>
        <button type="button" class="lh-btn lh-btn-pri" id="lh-study-de" ${study.count >= study.max ? 'disabled' : ''}>
          ▶ بدء جلسة الألماني المهني
        </button>
      </div>

      <div class="lh-card">
        <div class="lh-title">💻 IHK Praxis: C++ / Netzwerke / Linux</div>
        <div class="lh-desc" style="margin-bottom:10px;">
          3 أسئلة تقنية عملية تحضّرك لامتحان الـ IHK وتقوّي مستواك المهني · 35 دقيقة · +XP +تركيز.
        </div>
        <button type="button" class="lh-btn lh-btn-grn" id="lh-study-it" ${study.count >= study.max ? 'disabled' : ''}>
          ▶ بدء جلسة الـ IT والبرمجة
        </button>
      </div>
    `;
  };

  const renderBerichtTab = () => {
    const week = ausbildungSystem.getCurrentWeek();
    const done = ausbildungSystem.isBerichtsheftDoneThisWeek();
    const hasDual = ausbildungSystem.hasUpgrade('dual_monitor');

    return `
      <div class="lh-card ${done ? 'ok' : 'hl'}">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <strong style="font-size:0.9rem;">📝 Ausbildungsnachweis — الأسبوع ${week}</strong>
          <span style="font-size:0.74rem; font-weight:800; color:${done ? '#4ade80' : '#fbbf24'};">
            ${done ? '✓ موقّع من Herr Schneider' : '⏳ مطلوب قبل نهاية الجمعة'}
          </span>
        </div>
        <div class="lh-desc">
          اختر مهمتين أنجزتهما هالأسبوع لإعداد ملف الـ PDF وإرساله للمدير عبر نظام الشركة:
        </div>
      </div>

      <div style="margin-bottom:10px;">
        ${BERICHT_ENTRIES.map((txt, idx) => {
          const on = selectedReportLines.has(idx);
          return `
            <div class="lh-check ${on ? 'on' : ''}" data-bline="${idx}">
              <span>${on ? '☑️' : '⬜'}</span>
              <span>${txt}</span>
            </div>
          `;
        }).join('')}
      </div>

      <button type="button" class="lh-btn lh-btn-grn" id="lh-submit-bericht" ${done ? 'disabled' : ''}>
        ${
          done
            ? '✅ تم إرسال وتوقيع Berichtsheft لهذا الأسبوع'
            : `📤 إرسال التقرير لتوقيع المدير (+6% ثقة · +${hasDual ? '24' : '18'} XP)`
        }
      </button>
    `;
  };

  const renderFreelanceTab = () => {
    const c = ausbildungSystem.ensure();
    const sched = ausbildungSystem.getTodaySchedule();
    const doneToday = c.lastFreelanceDay === sched.day;
    const has = (id) => ausbildungSystem.hasUpgrade(id);

    const listHtml = FREELANCE_CONTRACTS.map((ct) => {
      const unlocked = ct.canUnlock({ sched, has, xp: c.xp });
      return `
        <div class="lh-card ${unlocked && !doneToday ? 'hl' : ''}">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px;">
            <strong style="font-size:0.86rem;">${ct.icon} ${ct.title}</strong>
            <span style="color:#4ade80; font-weight:900; font-size:0.85rem; white-space:nowrap;">+${ct.pay} €</span>
          </div>
          <div class="lh-desc" style="margin-bottom:8px;">
            العميل: ${ct.client} · <strong>${ct.tier}</strong> · ⏱️ ${ct.mins} د · +${Math.round(ct.xp * getXpMultiplier())} XP<br>
            ${unlocked ? '✅ جاهز للتنفيذ' : ct.reqText}
          </div>
          <button type="button" class="lh-btn ${unlocked ? 'lh-btn-pri' : 'lh-btn-sec'}" data-ct="${ct.id}" ${(!unlocked || doneToday) ? 'disabled' : ''}>
            ${doneToday ? '✓ أنجزت مشروعاً اليوم' : unlocked ? `⚡ قبول وتنفيذ العقد (+${ct.pay} €)` : '🔒 مقفل — طوّر عتادك'}
          </button>
        </div>
      `;
    }).join('');

    return `
      <div class="lh-desc" style="margin-bottom:8px;">
        اختر مشروعاً جانبياً لتزيد دخلك الشهري (عقد واحد باليوم — التطويرات تفتح عقوداً بأجر أعلى!):
      </div>
      ${listHtml}
    `;
  };

  const renderSetupTab = () => {
    const has = (id) => ausbildungSystem.hasUpgrade(id);
    const multPct = Math.round((getXpMultiplier() - 1) * 100);
    const ownedCount = UPGRADES_CATALOG.filter((u) => has(u.id)).length;

    const listHtml = UPGRADES_CATALOG.map((u) => {
      const owned = has(u.id);
      return `
        <div class="lh-card ${owned ? 'ok' : ''}" style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <div>
            <div class="lh-title" style="font-size:0.83rem;">${u.icon} ${u.nameAr}</div>
            <div class="lh-desc">${u.descAr}</div>
          </div>
          <span style="font-size:0.74rem; font-weight:800; color:${owned ? '#4ade80' : '#64748b'}; white-space:nowrap;">
            ${owned ? '✓ مُفعّل' : `${u.price} €`}
          </span>
        </div>
      `;
    }).join('');

    return `
      <div class="lh-grid3">
        <div class="lh-stat">
          <div class="lh-stat-v">${ownedCount} / ${UPGRADES_CATALOG.length}</div>
          <div class="lh-stat-l">تطويرات مملوكة</div>
        </div>
        <div class="lh-stat">
          <div class="lh-stat-v" style="color:#4ade80;">+${multPct}%</div>
          <div class="lh-stat-l">بونص الخبرة XP</div>
        </div>
        <div class="lh-stat">
          <div class="lh-stat-v" style="color:#fbbf24;">${has('espresso') ? '-25%' : '0%'}</div>
          <div class="lh-stat-l">تخفيف تعب الشغل</div>
        </div>
      </div>

      ${listHtml}

      ${
        typeof onOpenShop === 'function'
          ? `<button type="button" class="lh-btn lh-btn-pri" id="lh-go-shop">🛒 فتح متجر التطويرات للشراء</button>`
          : ''
      }
    `;
  };

  const render = () => {
    const hasThinkPad = ausbildungSystem.hasUpgrade('thinkpad');
    const hasDual = ausbildungSystem.hasUpgrade('dual_monitor');
    const osTitle = hasThinkPad ? 'ThinkPad X1 · AzubiOS Pro' : 'AzubiOS Workstation';
    const reportPending = !ausbildungSystem.isBerichtsheftDoneThisWeek();
    const money = Number(gameState.state.player?.money || 0).toFixed(2).replace('.00', '');

    const tabs = [
      { id: 'study', label: '🎓 الدراسة', dot: false },
      { id: 'bericht', label: '📝 Berichtsheft', dot: reportPending },
      { id: 'freelance', label: '💼 Freelance', dot: false },
      { id: 'setup', label: '⚙️ جهازي', dot: false }
    ];

    let contentHtml = '';
    if (activeQuiz) {
      contentHtml = renderQuizView();
    } else if (activeTab === 'study') {
      contentHtml = renderStudyTab();
    } else if (activeTab === 'bericht') {
      contentHtml = renderBerichtTab();
    } else if (activeTab === 'freelance') {
      contentHtml = renderFreelanceTab();
    } else {
      contentHtml = renderSetupTab();
    }

    shell.innerHTML = `
      <div class="lh-bar">
        <div class="lh-bar-left">
          <span>💻 ${osTitle}</span>
          ${hasDual ? '<span style="font-size:0.68rem; background:#0284c7; color:#fff; padding:2px 6px; border-radius:6px;">2×27"</span>' : ''}
        </div>
        <div class="lh-bar-right">
          <span>💶 <span class="lh-ltr">${money} €</span></span>
          <span>🕒 <span class="lh-ltr">${timeSystem.getFormattedTime()}</span></span>
          <button type="button" class="lh-close" id="lh-close">✕</button>
        </div>
      </div>

      <div class="lh-tabs">
        ${tabs.map((t) => `
          <button type="button" class="lh-tab ${activeTab === t.id ? 'active' : ''}" data-ltab="${t.id}">
            ${t.label}
            ${t.dot ? '<span class="lh-dot"></span>' : ''}
          </button>
        `).join('')}
      </div>

      <div class="lh-body">
        ${contentHtml}
        <div class="lh-note">${noteMsg}</div>
      </div>
    `;

    shell.querySelector('#lh-close')?.addEventListener('click', finishClose);

    shell.querySelectorAll('[data-ltab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeQuiz = null;
        activeTab = btn.dataset.ltab;
        noteMsg = '';
        playLapSfx('click');
        render();
      });
    });

    // Quiz answer handlers
    if (activeQuiz) {
      shell.querySelector('#lh-cancel-quiz')?.addEventListener('click', () => {
        activeQuiz = null;
        noteMsg = '';
        render();
      });
      shell.querySelectorAll('[data-qopt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!activeQuiz || activeQuiz.locked) return;
          activeQuiz.locked = true;
          const cur = activeQuiz.items[activeQuiz.idx];
          const chosen = cur.opts[Number(btn.dataset.qopt)];
          if (chosen?.ok) {
            activeQuiz.score++;
            btn.classList.add('correct');
            playLapSfx('ok');
          } else {
            btn.classList.add('wrong');
            playLapSfx('wrong');
            const rightIdx = cur.opts.findIndex((o) => o.ok);
            shell.querySelector(`[data-qopt="${rightIdx}"]`)?.classList.add('correct');
          }

          if (activeQuizTimer) clearTimeout(activeQuizTimer);
          activeQuizTimer = setTimeout(() => {
            activeQuizTimer = null;
            if (!activeLaptopEl || !activeQuiz) return;
            activeQuiz.idx++;
            activeQuiz.locked = false;
            if (activeQuiz.idx >= activeQuiz.items.length) {
              finishActiveQuiz();
            } else {
              render();
            }
          }, 780);
        });
      });
      return;
    }

    // Study buttons
    shell.querySelector('#lh-study-de')?.addEventListener('click', () => startStudyDrill('german'));
    shell.querySelector('#lh-study-it')?.addEventListener('click', () => startStudyDrill('tech'));

    // Berichtsheft checklist & submit
    shell.querySelectorAll('[data-bline]').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number(el.dataset.bline);
        if (selectedReportLines.has(idx)) selectedReportLines.delete(idx);
        else selectedReportLines.add(idx);
        playLapSfx('click');
        render();
      });
    });

    shell.querySelector('#lh-submit-bericht')?.addEventListener('click', () => {
      if (selectedReportLines.size < 2) {
        playLapSfx('wrong');
        noteMsg = '📝 اختر مهمتين على الأقل لإكمال تقرير الأسبوع!';
        render();
        return;
      }
      const res = ausbildungSystem.submitBerichtsheft();
      if (res.ok) {
        onTaskCompleted();
        playLapSfx('cash');
      } else {
        playLapSfx('wrong');
      }
      noteMsg = res.msg;
      eventBus.emit('ui:toast', res.msg);
      render();
    });

    // Freelance contract buttons
    shell.querySelectorAll('[data-ct]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ct = FREELANCE_CONTRACTS.find((x) => x.id === btn.dataset.ct);
        if (ct) startFreelanceContract(ct);
      });
    });

    // Direct jump to Phone Upgrade Shop
    shell.querySelector('#lh-go-shop')?.addEventListener('click', () => {
      closeLaptopHubModal();
      if (typeof onOpenShop === 'function') onOpenShop();
    });
  };

  render();
}
