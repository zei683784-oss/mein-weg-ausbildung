/* ============================================================================
 * WorkdayMiniGames.js
 * Strike 2 — Fun, fast, mobile-first IT Ausbildung gameplay modes:
 *   Mode A: Fast IT Ticket Triage (Reigns / Papers Please swipe or 2-button)
 *   Mode B: 25-Second Live Server / Network Incident (red pulse + 3 short picks)
 *   Mode C: Visual Spot-the-Fault (inline SVG interactive hotspot boards)
 * Zero dry textbook trivia, zero code walls, zero backdrop-filter: blur,
 * zero requestAnimationFrame loops, clean timer/listener disposal.
 * ============================================================================ */

import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { innerLifeSystem } from '../systems/InnerLifeSystem.js';
import { germanEconomySystem } from '../systems/GermanEconomySystem.js';
import { isFeatureEnabled } from '../core/FeatureFlags.js';
import {
  playSnap,
  playSuccess,
  playError,
  playAlert,
  playCash,
  spawnFloatingPop
} from '../systems/JuiceFeedbackSystem.js';

let _activeCleanup = null;

export function cleanupActiveMiniGame() {
  if (typeof _activeCleanup === 'function') {
    const fn = _activeCleanup;
    _activeCleanup = null;
    try { fn(); } catch { /* ignore */ }
  }
}

function _registerCleanup(fn) {
  cleanupActiveMiniGame();
  _activeCleanup = fn;
}

function _clamp(v, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(Number(v) || 0)));
}

function _applyStakes({ xp = 0, mood = 0, debt = 0, rep = 0, money = 0, stress = 0 } = {}) {
  try {
    const st = gameState?.state;
    if (!st) return;
    const career = (st.career = st.career || {});
    const meta = (st.meta = st.meta || {});
    const player = (st.player = st.player || {});
    const needs = (player.needs = player.needs || {});

    if (xp) {
      career.xp = Math.max(0, (Number(career.xp) || 0) + xp);
      meta.ausbildungXp = career.xp;
    }
    if (rep) {
      const curRep = Number.isFinite(Number(career.workReputation)) ? Number(career.workReputation) : 55;
      career.workReputation = _clamp(curRep + rep);
    }
    if (money) {
      player.money = Math.round(((Number(player.money) || 0) + money) * 100) / 100;
      germanEconomySystem.addTransaction?.(
        money > 0 ? '🔧 مكافأة مهمة IT (TechNova)' : '⚠️ غرامة مهمة IT',
        money
      );
    }
    if (mood) {
      needs.mood = _clamp((needs.mood ?? 70) + mood);
    }
    if (stress) {
      needs.stress = _clamp((needs.stress ?? 20) + stress);
    }
    if (isFeatureEnabled('innerLifeSystem')) {
      if (debt > 0) {
        innerLifeSystem?.addCognitiveDebt?.(debt, 'workday_mode');
      } else if (debt < 0) {
        innerLifeSystem?.relieveCognitiveDebt?.(Math.abs(debt), 'workday_win');
      }
    }
    eventBus?.emit?.('hud:refresh');
  } catch {
    /* keep gameplay resilient in headless or partial state */
  }
}

function _emitPop(text, tone = 'ok') {
  try {
    spawnFloatingPop(text, { tone, y: 112 });
  } catch { /* ignore */ }
}

function injectMiniGameStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById('wi-minigame-styles-v2')) return;
  document.getElementById('wi-minigame-styles')?.remove();
  const s = document.createElement('style');
  s.id = 'wi-minigame-styles-v2';
  s.textContent = `
    .mg2-wrap {
      direction: rtl;
      text-align: right;
      display: flex;
      flex-direction: column;
      gap: 8px;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .mg2-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }
    .mg2-title {
      font-size: 0.94rem;
      font-weight: 900;
      color: #f8fafc;
      margin: 0;
    }
    .mg2-badge {
      font-size: 0.68rem;
      font-weight: 800;
      padding: 3px 9px;
      border-radius: 999px;
      background: rgba(56, 189, 248, 0.18);
      border: 1px solid rgba(56, 189, 248, 0.45);
      color: #7dd3fc;
      white-space: nowrap;
    }
    .mg2-meters {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 6px;
    }
    .mg2-meter {
      background: rgba(2, 6, 23, 0.68);
      border: 1px solid rgba(148, 163, 184, 0.22);
      border-radius: 10px;
      padding: 5px 7px;
    }
    .mg2-meter-lbl {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 0.64rem;
      font-weight: 800;
      color: #cbd5e1;
      margin-bottom: 4px;
      white-space: nowrap;
    }
    .mg2-meter-bar {
      height: 5px;
      border-radius: 999px;
      background: rgba(30, 41, 59, 0.95);
      overflow: hidden;
    }
    .mg2-meter-fill {
      height: 100%;
      border-radius: 999px;
      transition: width 0.28s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.25s ease;
    }
    .mg2-card {
      background: linear-gradient(155deg, rgba(15, 23, 42, 0.96), rgba(30, 41, 59, 0.92));
      border: 1.5px solid rgba(56, 189, 248, 0.35);
      border-radius: 16px;
      padding: 12px 13px;
      touch-action: pan-y;
      user-select: none;
      -webkit-user-select: none;
      transition: transform 0.16s ease, border-color 0.2s ease, opacity 0.18s ease;
      position: relative;
    }
    .mg2-card.dragging { transition: none; }
    .mg2-card-from {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.72rem;
      font-weight: 800;
      color: #7dd3fc;
      background: rgba(2, 132, 199, 0.16);
      border: 1px solid rgba(56, 189, 248, 0.32);
      border-radius: 999px;
      padding: 2px 9px;
      margin-bottom: 6px;
    }
    .mg2-card-text {
      font-size: 0.89rem;
      font-weight: 800;
      line-height: 1.4;
      color: #f8fafc;
      margin: 0;
    }
    .mg2-swipe-hint {
      font-size: 0.65rem;
      color: #94a3b8;
      text-align: center;
      margin-top: 6px;
    }
    .mg2-btn-duo {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .mg2-btn-tri {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 7px;
    }
    .mg2-btn {
      border: 1.5px solid rgba(148, 163, 184, 0.32);
      border-radius: 13px;
      padding: 11px 10px;
      min-height: 48px;
      background: rgba(30, 41, 59, 0.94);
      color: #f8fafc;
      font-size: 0.8rem;
      font-weight: 900;
      line-height: 1.25;
      cursor: pointer;
      touch-action: manipulation;
      pointer-events: auto !important;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      text-align: center;
      transition: transform 0.1s ease, background 0.15s ease, border-color 0.15s ease;
    }
    .mg2-btn:active { transform: scale(0.96); }
    .mg2-btn.left {
      background: linear-gradient(145deg, rgba(180, 83, 9, 0.34), rgba(120, 53, 15, 0.45));
      border-color: rgba(251, 191, 36, 0.65);
      color: #fef3c7;
    }
    .mg2-btn.right {
      background: linear-gradient(145deg, rgba(2, 132, 199, 0.36), rgba(3, 105, 161, 0.48));
      border-color: rgba(56, 189, 248, 0.72);
      color: #e0f2fe;
    }
    .mg2-btn.tac {
      min-height: 62px;
      font-size: 0.75rem;
      padding: 8px 6px;
      background: rgba(15, 23, 42, 0.94);
      border-color: rgba(248, 113, 113, 0.45);
    }
    .mg2-btn.tac-ico { font-size: 1.2rem; line-height: 1; }
    .mg2-btn.ok {
      border-color: #4ade80 !important;
      background: rgba(20, 83, 45, 0.68) !important;
      color: #dcfce7 !important;
    }
    .mg2-btn.err {
      border-color: #f87171 !important;
      background: rgba(127, 29, 29, 0.68) !important;
      color: #fee2e2 !important;
    }
    .mg2-btn:disabled { opacity: 0.65; cursor: default; }

    .mg2-quip {
      min-height: 36px;
      display: flex;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 6px 10px;
      border-radius: 11px;
      background: rgba(2, 6, 23, 0.62);
      border: 1px solid rgba(148, 163, 184, 0.22);
      font-size: 0.77rem;
      font-weight: 800;
      color: #cbd5e1;
      line-height: 1.3;
    }
    .mg2-quip.ok { color: #86efac; border-color: rgba(74, 222, 128, 0.55); background: rgba(5, 46, 22, 0.55); }
    .mg2-quip.err { color: #fca5a5; border-color: rgba(248, 113, 113, 0.55); background: rgba(69, 10, 10, 0.55); }

    /* Mode B: 25s Live Incident */
    .mg2-incident {
      border: 2px solid rgba(239, 68, 68, 0.85);
      border-radius: 16px;
      padding: 11px;
      background: linear-gradient(155deg, rgba(42, 10, 16, 0.94), rgba(15, 23, 42, 0.96));
      animation: mg2RedPulse 1.15s ease-in-out infinite;
    }
    @keyframes mg2RedPulse {
      0%, 100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.28); border-color: rgba(239, 68, 68, 0.9); }
      50% { box-shadow: 0 0 18px 2px rgba(239, 68, 68, 0.45); border-color: rgba(252, 165, 165, 0.95); }
    }
    .mg2-timer-track {
      height: 8px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.95);
      overflow: hidden;
      border: 1px solid rgba(248, 113, 113, 0.45);
      margin-bottom: 8px;
    }
    .mg2-timer-fill {
      height: 100%;
      background: linear-gradient(90deg, #ef4444, #f59e0b, #22c55e);
      transition: width 0.2s linear;
    }
    .mg2-inc-timer-lbl {
      font-size: 0.72rem;
      font-weight: 900;
      color: #fecaca;
      direction: ltr;
    }

    /* Mode C: Visual Spot-the-Fault SVG Board */
    .mg2-svg-box {
      background: #07101f;
      border: 1.5px solid rgba(56, 189, 248, 0.35);
      border-radius: 14px;
      padding: 6px;
      overflow: hidden;
    }
    .mg2-svg-box svg {
      width: 100%;
      height: auto;
      max-height: 170px;
      display: block;
    }
    .mg2-hs { cursor: pointer; pointer-events: auto !important; }
    .mg2-hs:active { opacity: 0.8; }
    @keyframes mg2Blink {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.25; }
    }
    .mg2-blink { animation: mg2Blink 0.75s ease-in-out infinite; }

    @media (max-height: 500px) {
      .mg2-wrap { gap: 6px; }
      .mg2-card { padding: 9px 11px; }
      .mg2-card-text { font-size: 0.83rem; }
      .mg2-btn { min-height: 42px; padding: 8px 8px; font-size: 0.76rem; }
      .mg2-btn.tac { min-height: 52px; }
      .mg2-svg-box svg { max-height: 138px; }
    }
  `;
  document.head.appendChild(s);
}

/* ============================================================================
 * Mode A Deck — 14 Humorous Authentic German IT-Ausbildung & Berufsschule Cards
 * ============================================================================ */
export const TICKET_TRIAGE_DECK = [
  // ---- Betrieb (TechNova IT) ----
  {
    id: 'crack_software',
    ctx: 'work',
    speaker: '👔 Herr Schneider',
    prompt: 'بدنا نوفر 90€ من ميزانية الأوفيس… نزّل نسخة مكركة للمحاسبة ومشيها!',
    left: {
      label: '🛡️ رفض (DSGVO خطر)',
      ok: true,
      quip: 'Herr Schneider: "معك حق… غرامة الترخيص أكبر بكتير!"',
      m: { boss: -4, team: 12, sys: 16 },
      s: { xp: 14, mood: 6, rep: 7, debt: -2 }
    },
    right: {
      label: '😈 نزّلها بالسر',
      ok: false,
      quip: 'Frau Weber: "انتي فيروس طار! مين جاب هاد الفيروس؟"',
      m: { boss: 6, team: -10, sys: -22 },
      s: { xp: 4, mood: -8, rep: -8, debt: 5, stress: 10 }
    }
  },
  {
    id: 'caps_lock',
    ctx: 'work',
    speaker: '👩‍💼 Frau Weber',
    prompt: 'النظام عم يرفض باسوردي 10 مرات! شكلنا تهكرنا… انقذني فوراً!!',
    left: {
      label: '🔠 افحص Caps Lock',
      ok: true,
      quip: 'Frau Weber: "أوه… طلع شغال! تسلملي يا منقذ."',
      m: { boss: 10, team: 16, sys: 8 },
      s: { xp: 12, mood: 8, rep: 6, money: 5 }
    },
    right: {
      label: '🧹 فرمت الحساب',
      ok: false,
      quip: 'Lukas: "حذفت حسابها مشان Caps Lock؟ الله يسترنا!"',
      m: { boss: -14, team: -12, sys: -16 },
      s: { xp: 3, mood: -6, rep: -7, debt: 6, stress: 9 }
    }
  },
  {
    id: 'friday_deploy',
    ctx: 'work',
    speaker: '👔 Herr Schneider',
    prompt: 'الجمعة الساعة 16:55: "ارفع التحديث الكبير عالـ Production وروح عالبيت!"',
    left: {
      label: '⛔ أجّله للإثنين',
      ok: true,
      quip: 'Lukas: "أنقذت الويكند تبع الفريق كلو! Read-only Friday!"',
      m: { boss: -2, team: 18, sys: 18 },
      s: { xp: 15, mood: 9, rep: 6, debt: -3 }
    },
    right: {
      label: '🚀 ارفع وتوكل',
      ok: false,
      quip: 'Herr Schneider: "الهاتف ما عم يوقف رنين… ارجع عالمكتب!"',
      m: { boss: -18, team: -14, sys: -24 },
      s: { xp: 4, mood: -10, rep: -6, debt: 8, stress: 12 }
    }
  },
  {
    id: 'blame_before_demo',
    ctx: 'work',
    speaker: '👨‍💻 زميل المبيعات',
    prompt: 'قبل عرض العميل بدقيقتين: "الـ IT خربوا السلايدات… شو بدكم تقولوا؟"',
    left: {
      label: '🎥 صلّحها بهدوء + Log',
      ok: true,
      quip: 'Herr Schneider: "هدوء أعصاب ومهنية! العميل وافق."',
      m: { boss: 16, team: 14, sys: 10 },
      s: { xp: 14, mood: 6, rep: 8, money: 8 }
    },
    right: {
      label: '😤 هوشة بالاجتماع',
      ok: false,
      quip: 'Frau Weber: "الصوت وصل للمطبخ… المبيعات زعلانين!"',
      m: { boss: -14, team: -12, sys: 0 },
      s: { xp: 3, mood: -8, rep: -7, debt: 5, stress: 8 }
    }
  },
  {
    id: 'printer_vs_patch',
    ctx: 'work',
    speaker: '👩‍💼 Frau Weber',
    prompt: 'طابعة المطبخ معلّقة… وبنفس الوقت في ثغرة أمان حرجة بالسيرفر!',
    left: {
      label: '🛡️ الثغرة أولاً',
      ok: true,
      quip: 'Herr Schneider: "ترتيب أولويات مثالي! الطابعة بتستنى 10 دقايق."',
      m: { boss: 12, team: 4, sys: 20 },
      s: { xp: 15, mood: 5, rep: 7, debt: 1 }
    },
    right: {
      label: '🖨️ الطابعة أولاً',
      ok: false,
      quip: 'Lukas: "خلصت الورق بس السيرفر صار يغنّي مع بوتات!"',
      m: { boss: -10, team: 10, sys: -22 },
      s: { xp: 4, mood: -4, rep: -6, debt: 6, stress: 10 }
    }
  },
  {
    id: 'coffee_on_laptop',
    ctx: 'work',
    speaker: '🧑‍🔧 Lukas',
    prompt: 'دلق قهوة لاتيه على لابتوب الشركة وبده "ينشفه بالسشوار" بالسر!',
    left: {
      label: '⚡ افصل البطارية فوراً',
      ok: true,
      quip: 'Lukas: "يا كبير! أنقذت المذربورد وشكلي ما رح أندم عالقهوة!"',
      m: { boss: 8, team: 16, sys: 12 },
      s: { xp: 13, mood: 7, rep: 5 }
    },
    right: {
      label: '🔥 سشوار سخن',
      ok: false,
      quip: 'Herr Schneider: "ليش الكيبورد صاير مثل بطاطس مقلية؟"',
      m: { boss: -16, team: -6, sys: -14 },
      s: { xp: 2, mood: -7, rep: -7, debt: 5, stress: 8 }
    }
  },
  {
    id: 'ceo_giftcard',
    ctx: 'work',
    speaker: '📧 إيميل "المدير"',
    prompt: 'عنوان غريب: "أنا بالاجتماع، اشترِ 5 بطاقات Apple بـ 500€ بسرعة!"',
    left: {
      label: '🚫 بلّغ Phishing',
      ok: true,
      quip: 'Herr Schneider: "عيون صقر! هاد كان نصب CEO Fraud!"',
      m: { boss: 16, team: 10, sys: 16 },
      s: { xp: 15, mood: 7, rep: 8, money: 10 }
    },
    right: {
      label: '💳 ادفع بسرعة',
      ok: false,
      quip: 'Frau Weber: "المدير قاعد قدامك وما بده بطاقات Apple!"',
      m: { boss: -22, team: -8, sys: -12 },
      s: { xp: 2, mood: -10, rep: -10, debt: 6, stress: 12 }
    }
  },
  {
    id: 'admin_password_sticky',
    ctx: 'work',
    speaker: '👩‍💼 Frau Weber',
    prompt: 'ألصقت باسورد الـ Admin على الشاشة "مشان ما تنساه أبداً"!',
    left: {
      label: '🔐 Password Manager',
      ok: true,
      quip: 'Frau Weber: "آمن وسهل؟ تمام شلت الورقة الصفرا!"',
      m: { boss: 12, team: 12, sys: 16 },
      s: { xp: 13, mood: 6, rep: 6 }
    },
    right: {
      label: '🤷 اتركها، عمليّة',
      ok: false,
      quip: 'Lukas: "الزائر صوّر الشاشة قبل شوي… يا ويلنا!"',
      m: { boss: -12, team: 4, sys: -20 },
      s: { xp: 3, mood: -5, rep: -6, debt: 4, stress: 7 }
    }
  },

  // ---- Berufsschule (المعهد المهني) ----
  {
    id: 'group_slacker',
    ctx: 'school',
    speaker: '🧑‍🎓 زميل المشروع',
    prompt: 'قبل التسليم بساعة: "اعمل السلايدات كلها وبقرأ اسمي بالبداية بس!"',
    left: {
      label: '🤝 قسّم المهمة بوضوح',
      ok: true,
      quip: 'Lukas: "شاطر! وزّعنا الشغل وما أكلت التعب لحالك!"',
      m: { boss: 10, team: 14, sys: 12 },
      s: { xp: 14, mood: 8, debt: -2 }
    },
    right: {
      label: '😓 اعمل كل شي لحالك',
      ok: false,
      quip: 'Herr Schneider: "التنظيم جزء من الأوسبيلدونغ… ريّح أعصابك!"',
      m: { boss: 4, team: -8, sys: 6 },
      s: { xp: 8, mood: -6, debt: 7, stress: 8 }
    }
  },
  {
    id: 'school_wifi_down',
    ctx: 'school',
    speaker: '👨‍🏫 الأستاذ',
    prompt: 'واي فاي القاعة فصل أثناء العرض… شو بتقترح بسرعة؟',
    left: {
      label: '📱 Hotspot + نسخة محلية',
      ok: true,
      quip: 'Herr Schneider: "خطة B جاهزة دايماً! علامة ممتازة!"',
      m: { boss: 16, team: 12, sys: 14 },
      s: { xp: 14, mood: 7, rep: 4 }
    },
    right: {
      label: '😴 نلغي الحصة',
      ok: false,
      quip: 'Lukas: "الأستاذ عطانا واجب إضافي للبيت بسببك!"',
      m: { boss: -14, team: -10, sys: -6 },
      s: { xp: 3, mood: -6, debt: 4, stress: 6 }
    }
  },
  {
    id: 'usb_found_hall',
    ctx: 'school',
    speaker: '🧑‍🔧 Lukas',
    prompt: 'لقط فلاشة USB مكتوب عليها "أسئلة الامتحان" بممر المعهد!',
    left: {
      label: '⛔ سلّمها للـ IT',
      ok: true,
      quip: 'Herr Schneider: "ذكي! غالباً فيروس Rubber Ducky!"',
      m: { boss: 16, team: 8, sys: 18 },
      s: { xp: 15, mood: 6, rep: 5 }
    },
    right: {
      label: '🔌 حطها بجهازك',
      ok: false,
      quip: 'Frau Weber: "شاشة القاعة صارت تطلب بيتكوين!"',
      m: { boss: -16, team: -12, sys: -24 },
      s: { xp: 2, mood: -8, debt: 6, stress: 10 }
    }
  },
  {
    id: 'berichtsheft_late',
    ctx: 'school',
    speaker: '👩‍💼 Frau Weber',
    prompt: 'بتذكرك: آخر موعد لدفتر Berichtsheft الأسبوعي اليوم قبل 16:00!',
    left: {
      label: '📝 اكتب ملخص 3 دقائق',
      ok: true,
      quip: 'Herr Schneider: "منظّم على الطريقة الألمانية! برافو."',
      m: { boss: 16, team: 10, sys: 10 },
      s: { xp: 13, mood: 6, rep: 6, debt: -2 }
    },
    right: {
      label: '🙄 أجّلها للشهر الجاي',
      ok: false,
      quip: 'Herr Schneider: "تراكم الدفتر بيعمل صداع قبل امتحان IHK!"',
      m: { boss: -14, team: -4, sys: -6 },
      s: { xp: 3, mood: -5, rep: -5, debt: 5, stress: 7 }
    }
  },
  {
    id: 'german_acronym',
    ctx: 'school',
    speaker: '👨‍🏫 الأستاذ',
    prompt: 'الزميل مش فاهم مصطلح "Datensicherung" ومستحي يسأل الأستاذ!',
    left: {
      label: '💬 اشرحله: Backup',
      ok: true,
      quip: 'Lukas: "يا ريت كل الفريق مثلك! صرت بطل الكلاس."',
      m: { boss: 10, team: 18, sys: 10 },
      s: { xp: 13, mood: 9, rep: 4 }
    },
    right: {
      label: '😂 اضحك عليه',
      ok: false,
      quip: 'Frau Weber: "ما حدا خلق بيعرف كل شي… خليك فريق واحد."',
      m: { boss: -10, team: -18, sys: 0 },
      s: { xp: 2, mood: -7, rep: -5, debt: 3 }
    }
  },
  {
    id: 'no_backup_project',
    ctx: 'school',
    speaker: '🧑‍🎓 زميل المشروع',
    prompt: 'مشروع العرض شغال على لابتوبه بس… وما في لا Git ولا Backup!',
    left: {
      label: '☁️ ارفعه فوراً على Git',
      ok: true,
      quip: 'Lukas: "بعد 5 دقايق جهازه هنّج… الحمد لله رفعناه!"',
      m: { boss: 12, team: 16, sys: 18 },
      s: { xp: 15, mood: 7, rep: 5 }
    },
    right: {
      label: '🤞 اعتمد عالحظ',
      ok: false,
      quip: 'Herr Schneider: "ما حفظت؟ ابدأ من الصفر للأسف!"',
      m: { boss: -12, team: -14, sys: -18 },
      s: { xp: 3, mood: -9, debt: 7, stress: 9 }
    }
  }
];

/* ============================================================================
 * Mode B Incidents — 25-Second Live Server / Network Drills
 * ============================================================================ */
export const LIVE_INCIDENTS = [
  {
    id: 'db_spike',
    title: '🚨 ارتفاع ضغط قاعدة البيانات 99%',
    sub: 'الموقع عم يعلّق على كل المستخدمين! اختر قرارك خلال 25 ثانية:',
    choices: [
      { icon: '🔄', label: 'إعادة تشغيل ذكية', ok: true, quip: 'Herr Schneider: "الموقع رجع أخضر بـ 4 ثواني! بطل السيرفر!"', bonus: 15 },
      { icon: '🔥', label: 'حذف سجلات العملاء', ok: false, quip: 'Herr Schneider: "شووو؟! استنى لحظة… جيب الـ Backup فوراً!"' },
      { icon: '😴', label: 'انتظر للصبح', ok: false, quip: 'Frau Weber: "المبيعات عم يطرقوا الباب! خسرنا دقيقة غالية!"' }
    ]
  },
  {
    id: 'accounting_loop',
    title: '🚨 Network Loop بقسم المحاسبة',
    sub: 'الشبكة الداخلية عم تنهار وبروتوكول STP عم يصرخ!',
    choices: [
      { icon: '🛡️', label: 'عزل المحاسبة', ok: true, quip: 'Lukas: "عزل ممتاز! باقي الشركة شغالة بدون انقطاع!"', bonus: 14 },
      { icon: '🔌', label: 'فصل السيرفر كامل', ok: false, quip: 'Herr Schneider: "فصلت الشركة كلها مشان كبل واحد؟"' },
      { icon: '☕', label: 'اطلع استراحة قهوة', ok: false, quip: 'Frau Weber: "الرواتب واقفة والقهوة مو وقتها هلأ!"' }
    ]
  },
  {
    id: 'bad_update_live',
    title: '🚨 تحديث v3.2 أوقف تسجيل الدخول',
    sub: 'التذاكر عم تمطر! قرار تكتيكي واحد ينقذ الشفت:',
    choices: [
      { icon: '🤝', label: 'استدعاء Lukas + Rollback', ok: true, quip: 'Lukas: "رجعنا للنسخة المستقرة! شغل تيم أسطوري!"', bonus: 16 },
      { icon: '🎲', label: 'عدّل لايف بدون تست', ok: false, quip: 'Herr Schneider: "صاروا خطأين بدل واحد! ارجع خطوة لورا!"' },
      { icon: '🔇', label: 'سكّر تنبيهات المراقبة', ok: false, quip: 'Frau Weber: "إطفاء الإنذار ما بيطفي الحريق يا بطل!"' }
    ]
  },
  {
    id: 'ransom_ping',
    title: '🚨 تنبيه حركة مشبوهة على منفذ 445',
    sub: 'جهاز واحد عم يرسل آلاف الطلبات بالثانية بالشبكة!',
    choices: [
      { icon: '🔒', label: 'افصل الجهاز فوراً', ok: true, quip: 'Herr Schneider: "تدخّل سريع منع انتشار الهجوم! برافو!"', bonus: 18 },
      { icon: '📨', label: 'ابعتله إيميل اسأله', ok: false, quip: 'Lukas: "الفايروس ما بيقرأ الإيميلات! كان لازم تعزله!"' },
      { icon: '🔓', label: 'افتح باقي المنافذ', ok: false, quip: 'Herr Schneider: "فتحت الباب للزوار بالغلط! انتبه!"' }
    ]
  }
];

/* ============================================================================
 * Mode C Boards — Visual Spot-the-Fault (Inline SVG Interactive Hotspots)
 * ============================================================================ */
export const SPOT_FAULT_BOARDS = [
  {
    id: 'switch_amber',
    title: '🔍 اكشف العطل بلوحة السويتش',
    sub: 'اضغط مباشرة على الجزء العطلان:',
    faultId: 'port3',
    speakerWin: '🧑‍🔧 Lukas: "لقطت المنفذ البرتقالي بثانية! عيونك 4K."',
    speakerMiss: '💡 مو هاد — ركّز على الضوء المتقطّع الغريب!',
    svg: `
      <svg viewBox="0 0 360 150" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Network Switch">
        <rect x="14" y="28" width="332" height="94" rx="14" fill="#1e293b" stroke="#475569" stroke-width="3"/>
        <rect x="28" y="42" width="304" height="66" rx="8" fill="#0f172a"/>
        <text x="32" y="22" fill="#94a3b8" font-size="11" font-family="monospace">TECHNOVA CORE-SW-01 (24G)</text>
        <g class="mg2-hs" data-hs="port1"><rect x="44" y="58" width="42" height="36" rx="5" fill="#1e293b" stroke="#334155" stroke-width="2"/><circle cx="65" cy="50" r="6" fill="#22c55e"/><text x="65" y="103" text-anchor="middle" fill="#64748b" font-size="10">P1</text></g>
        <g class="mg2-hs" data-hs="port2"><rect x="102" y="58" width="42" height="36" rx="5" fill="#1e293b" stroke="#334155" stroke-width="2"/><circle cx="123" cy="50" r="6" fill="#22c55e"/><text x="123" y="103" text-anchor="middle" fill="#64748b" font-size="10">P2</text></g>
        <g class="mg2-hs" data-hs="port3"><rect x="160" y="58" width="42" height="36" rx="5" fill="#451a03" stroke="#f59e0b" stroke-width="2.5"/><circle class="mg2-blink" cx="181" cy="50" r="7.5" fill="#f59e0b"/><text x="181" y="81" text-anchor="middle" fill="#fde68a" font-size="13" font-weight="bold">!</text><text x="181" y="103" text-anchor="middle" fill="#fbbf24" font-size="10" font-weight="bold">P3</text></g>
        <g class="mg2-hs" data-hs="port4"><rect x="218" y="58" width="42" height="36" rx="5" fill="#1e293b" stroke="#334155" stroke-width="2"/><circle cx="239" cy="50" r="6" fill="#22c55e"/><text x="239" y="103" text-anchor="middle" fill="#64748b" font-size="10">P4</text></g>
        <g class="mg2-hs" data-hs="port5"><rect x="276" y="58" width="42" height="36" rx="5" fill="#1e293b" stroke="#334155" stroke-width="2"/><circle cx="297" cy="50" r="6" fill="#22c55e"/><text x="297" y="103" text-anchor="middle" fill="#64748b" font-size="10">P5</text></g>
      </svg>
    `
  },
  {
    id: 'pc_rear_lan',
    title: '🔍 اكشف العطل خلف كمبيوتر المحاسبة',
    sub: 'Frau Weber بدون إنترنت — اضغط على المشكلة:',
    faultId: 'lan',
    speakerWin: '👩‍💼 Frau Weber: "الكبل كان طالع من مكانه؟ Danke!"',
    speakerMiss: '💡 هاد الموصل سليم — شوف الكبل المفصول!',
    svg: `
      <svg viewBox="0 0 360 150" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="PC Rear Panel">
        <rect x="26" y="14" width="308" height="122" rx="14" fill="#1e293b" stroke="#475569" stroke-width="3"/>
        <text x="42" y="34" fill="#94a3b8" font-size="11" font-family="monospace">PC REAR I/O PANEL</text>
        <g class="mg2-hs" data-hs="psu"><rect x="44" y="50" width="66" height="58" rx="8" fill="#0f172a" stroke="#22c55e" stroke-width="2"/><circle cx="77" cy="79" r="14" fill="#1e293b" stroke="#22c55e" stroke-width="2"/><text x="77" y="122" text-anchor="middle" fill="#86efac" font-size="10">POWER OK</text></g>
        <g class="mg2-hs" data-hs="hdmi"><rect x="128" y="56" width="54" height="32" rx="5" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/><text x="155" y="76" text-anchor="middle" fill="#7dd3fc" font-size="10" font-weight="bold">HDMI</text><text x="155" y="122" text-anchor="middle" fill="#94a3b8" font-size="10">Connected</text></g>
        <g class="mg2-hs" data-hs="lan"><rect x="200" y="52" width="58" height="42" rx="6" fill="#3f1111" stroke="#ef4444" stroke-width="2.5"/><path class="mg2-blink" d="M229 94 C229 116, 250 118, 256 105" fill="none" stroke="#f87171" stroke-width="5" stroke-linecap="round"/><text x="229" y="77" text-anchor="middle" fill="#fecaca" font-size="10" font-weight="bold">LAN ✕</text><text x="229" y="126" text-anchor="middle" fill="#fca5a5" font-size="9.5" font-weight="bold">Unplugged!</text></g>
        <g class="mg2-hs" data-hs="usb"><rect x="274" y="56" width="44" height="40" rx="5" fill="#0f172a" stroke="#22c55e" stroke-width="2"/><text x="296" y="80" text-anchor="middle" fill="#86efac" font-size="10">USB</text><text x="296" y="122" text-anchor="middle" fill="#94a3b8" font-size="10">OK</text></g>
      </svg>
    `
  },
  {
    id: 'keyboard_caps',
    title: '🔍 ليش كلمة السر مرفوضة 10 مرات؟',
    sub: 'اضغط على السبب الغريب بلوحة المفاتيح:',
    faultId: 'caps',
    speakerWin: '👩‍💼 Frau Weber: "يا فضيحتي… CAPS LOCK كان شغال!"',
    speakerMiss: '💡 هاد المفتاح بريء — شوف المفتاح المضيء!',
    svg: `
      <svg viewBox="0 0 360 150" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Office Keyboard">
        <rect x="18" y="22" width="324" height="106" rx="14" fill="#1e293b" stroke="#475569" stroke-width="3"/>
        <g class="mg2-hs" data-hs="esc"><rect x="34" y="38" width="52" height="32" rx="6" fill="#0f172a" stroke="#334155" stroke-width="2"/><text x="60" y="58" text-anchor="middle" fill="#cbd5e1" font-size="11" font-weight="bold">ESC</text></g>
        <g class="mg2-hs" data-hs="tab"><rect x="96" y="38" width="60" height="32" rx="6" fill="#0f172a" stroke="#334155" stroke-width="2"/><text x="126" y="58" text-anchor="middle" fill="#cbd5e1" font-size="11">TAB</text></g>
        <g class="mg2-hs" data-hs="caps"><rect x="34" y="80" width="96" height="34" rx="7" fill="#78350f" stroke="#fbbf24" stroke-width="2.5"/><circle class="mg2-blink" cx="116" cy="91" r="5" fill="#facc15"/><text x="74" y="101" text-anchor="middle" fill="#fef08a" font-size="10.5" font-weight="bold">CAPS LOCK</text></g>
        <g class="mg2-hs" data-hs="space"><rect x="142" y="80" width="122" height="34" rx="6" fill="#0f172a" stroke="#334155" stroke-width="2"/><text x="203" y="101" text-anchor="middle" fill="#94a3b8" font-size="10">SPACE</text></g>
        <g class="mg2-hs" data-hs="enter"><rect x="274" y="38" width="54" height="76" rx="6" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/><text x="301" y="80" text-anchor="middle" fill="#7dd3fc" font-size="10.5" font-weight="bold">ENTER</text></g>
      </svg>
    `
  },
  {
    id: 'hot_fan',
    title: '🔍 جهاز الاختبار عم يطفي من الحرارة!',
    sub: 'اضغط على القطعة اللي عم تسخن زيادة:',
    faultId: 'fan',
    speakerWin: '🧑‍🔧 Lukas: "مروحة المعالج محشورة غبرة! تنظيف 2 دقيقة."',
    speakerMiss: '💡 حرارتها طبيعية — شوف القطعة الحمراء!',
    svg: `
      <svg viewBox="0 0 360 150" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="PC Internals">
        <rect x="22" y="14" width="316" height="122" rx="14" fill="#0f172a" stroke="#475569" stroke-width="3"/>
        <g class="mg2-hs" data-hs="ram"><rect x="44" y="36" width="24" height="78" rx="4" fill="#1e293b" stroke="#22c55e" stroke-width="2"/><text x="56" y="127" text-anchor="middle" fill="#86efac" font-size="9.5">RAM 34°</text></g>
        <g class="mg2-hs" data-hs="ssd"><rect x="86" y="64" width="66" height="46" rx="6" fill="#1e293b" stroke="#22c55e" stroke-width="2"/><text x="119" y="91" text-anchor="middle" fill="#86efac" font-size="10">SSD 38°</text></g>
        <g class="mg2-hs" data-hs="fan"><circle class="mg2-blink" cx="212" cy="74" r="38" fill="#450a0a" stroke="#ef4444" stroke-width="3.5"/><path d="M212 42 L222 74 L212 106 L202 74 Z M180 74 L212 64 L244 74 L212 84 Z" fill="#f87171"/><text x="212" y="127" text-anchor="middle" fill="#fca5a5" font-size="10" font-weight="bold">FAN 97°C 🔥</text></g>
        <g class="mg2-hs" data-hs="gpu"><rect x="268" y="42" width="54" height="68" rx="6" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/><text x="295" y="80" text-anchor="middle" fill="#7dd3fc" font-size="10">GPU 46°</text></g>
      </svg>
    `
  },
  {
    id: 'printer_jam',
    title: '🔍 طابعة المكتب عم تصفر وما بتطبع!',
    sub: 'اضغط على مصدر العطل مباشرة:',
    faultId: 'tray',
    speakerWin: '👩‍💼 Frau Weber: "ورقة عالقة بالدرج! دايماً منقذ المكتب."',
    speakerMiss: '💡 هاد الجزء طبيعي — شوف الدرج المحشور!',
    svg: `
      <svg viewBox="0 0 360 150" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Office Printer">
        <rect x="64" y="24" width="232" height="106" rx="14" fill="#1e293b" stroke="#475569" stroke-width="3"/>
        <g class="mg2-hs" data-hs="top"><rect x="96" y="14" width="168" height="24" rx="5" fill="#334155" stroke="#64748b" stroke-width="2"/><text x="180" y="30" text-anchor="middle" fill="#cbd5e1" font-size="10">SCANNER OK</text></g>
        <g class="mg2-hs" data-hs="lcd"><rect x="224" y="46" width="52" height="24" rx="4" fill="#0c4a6e" stroke="#38bdf8" stroke-width="1.5"/><text x="250" y="62" text-anchor="middle" fill="#e0f2fe" font-size="9">JAM!</text></g>
        <g class="mg2-hs" data-hs="toner"><rect x="86" y="46" width="112" height="24" rx="5" fill="#0f172a" stroke="#22c55e" stroke-width="2"/><text x="142" y="62" text-anchor="middle" fill="#86efac" font-size="9.5">TONER 82%</text></g>
        <g class="mg2-hs" data-hs="tray"><rect x="88" y="84" width="184" height="34" rx="6" fill="#451a03" stroke="#f59e0b" stroke-width="2.5"/><path class="mg2-blink" d="M118 98 L160 88 L194 106 L242 94" fill="none" stroke="#fef08a" stroke-width="5" stroke-linecap="round"/><text x="180" y="112" text-anchor="middle" fill="#fde68a" font-size="9.5" font-weight="bold">PAPER JAM</text></g>
      </svg>
    `
  }
];

function _pickCards(destination, count = 2, seed = 0) {
  const ctxKey = destination === 'school' ? 'school' : 'work';
  const primary = TICKET_TRIAGE_DECK.filter((c) => c.ctx === ctxKey);
  const fallback = TICKET_TRIAGE_DECK.filter((c) => c.ctx !== ctxKey);
  const pool = [...primary, ...fallback];
  const out = [];
  const start = Math.abs(Number(seed) || 0) % pool.length;
  for (let i = 0; i < Math.min(count, pool.length); i++) {
    out.push(pool[(start + i) % pool.length]);
  }
  return out;
}

/* ============================================================================
 * Mode A Runner — Fast IT Ticket Triage (Reigns / Papers Please style)
 * ============================================================================ */
export function runTicketTriageMode({
  cardEl,
  destination = 'work',
  badge = '1 / 3',
  cardCount = 2,
  seed = 0,
  onFinish = () => {}
} = {}) {
  const cards = _pickCards(destination, Math.max(1, cardCount), seed);
  let idx = 0;
  let wins = 0;
  let locked = false;
  let finished = false;
  let nextTimer = null;
  const meters = { boss: 60, team: 60, sys: 60 };

  const safeFinish = (payload) => {
    if (finished) return;
    finished = true;
    cleanupActiveMiniGame();
    onFinish(payload);
  };

  _registerCleanup(() => {
    if (nextTimer) {
      clearTimeout(nextTimer);
      nextTimer = null;
    }
  });

  if (!cardEl || typeof document === 'undefined') {
    safeFinish({ ok: true, wins: cards.length, total: cards.length, mode: 'triage', meters });
    return { finishNow: () => safeFinish({ ok: true, wins, total: cards.length, mode: 'triage', meters }) };
  }

  injectMiniGameStyles();

  const meterColor = (v) => (v >= 65 ? '#22c55e' : v >= 40 ? '#f59e0b' : '#ef4444');

  const sideSwap = cards.map(() => Math.random() < 0.5);

  const render = (quip = '', qCls = '') => {
    const rawCard = cards[idx] || cards[0];
    const c = sideSwap[idx]
      ? { ...rawCard, left: rawCard.right, right: rawCard.left }
      : rawCard;
    cardEl.innerHTML = `
      <div class="mg2-wrap">
        <div class="mg2-head">
          <h3 class="mg2-title">⚡ فرز التذاكر السريع</h3>
          <span class="mg2-badge">${idx + 1}/${cards.length} · ${badge}</span>
        </div>

        <div class="mg2-meters">
          <div class="mg2-meter">
            <div class="mg2-meter-lbl"><span>أعصاب المدير</span><span>${meters.boss}%</span></div>
            <div class="mg2-meter-bar"><div class="mg2-meter-fill" style="width:${meters.boss}%;background:${meterColor(meters.boss)};"></div></div>
          </div>
          <div class="mg2-meter">
            <div class="mg2-meter-lbl"><span>سمعة الفريق</span><span>${meters.team}%</span></div>
            <div class="mg2-meter-bar"><div class="mg2-meter-fill" style="width:${meters.team}%;background:${meterColor(meters.team)};"></div></div>
          </div>
          <div class="mg2-meter">
            <div class="mg2-meter-lbl"><span>استقرار النظام</span><span>${meters.sys}%</span></div>
            <div class="mg2-meter-bar"><div class="mg2-meter-fill" style="width:${meters.sys}%;background:${meterColor(meters.sys)};"></div></div>
          </div>
        </div>

        <div class="mg2-card" id="mg2-swipe-card">
          <div class="mg2-card-from">${c.speaker}</div>
          <p class="mg2-card-text">${c.prompt}</p>
          <div class="mg2-swipe-hint">اسحب يمين/يسار أو اضغط زر 👇</div>
        </div>

        <div class="mg2-btn-duo">
          <button type="button" class="mg2-btn left" id="mg2-opt-left">${c.left.label}</button>
          <button type="button" class="mg2-btn right" id="mg2-opt-right">${c.right.label}</button>
        </div>

        <div class="mg2-quip ${qCls}">${quip || '🎯 قرار سريع (~8 ثوانٍ) — راقب المؤشرات!'}</div>
      </div>
    `;

    const choose = (side) => {
      if (locked || finished) return;
      locked = true;
      const pick = side === 'left' ? c.left : c.right;
      const m = pick?.m || {};
      meters.boss = _clamp(meters.boss + (m.boss || 0));
      meters.team = _clamp(meters.team + (m.team || 0));
      meters.sys = _clamp(meters.sys + (m.sys || 0));
      _applyStakes(pick?.s || {});

      const btn = cardEl.querySelector(side === 'left' ? '#mg2-opt-left' : '#mg2-opt-right');
      const other = cardEl.querySelector(side === 'left' ? '#mg2-opt-right' : '#mg2-opt-left');
      if (btn) btn.classList.add(pick.ok ? 'ok' : 'err');
      if (btn) btn.disabled = true;
      if (other) other.disabled = true;

      if (pick.ok) {
        wins++;
        if (pick.s?.money) {
          playCash();
          _emitPop(`+${pick.s.money} € · +${pick.s?.xp || 10} XP`, 'cash');
        } else {
          playSuccess();
          _emitPop(`+${pick.s?.xp || 12} XP`, 'ok');
        }
      } else {
        playError();
        _emitPop('⚠️ +إرهاق / ضغط', 'err');
      }

      const qEl = cardEl.querySelector('.mg2-quip');
      if (qEl) {
        qEl.className = `mg2-quip ${pick.ok ? 'ok' : 'err'}`;
        qEl.textContent = pick.quip || '';
      }

      const fills = cardEl.querySelectorAll('.mg2-meter-fill');
      const vals = [meters.boss, meters.team, meters.sys];
      fills.forEach((f, i) => {
        f.style.width = `${vals[i]}%`;
        f.style.background = meterColor(vals[i]);
      });

      nextTimer = setTimeout(() => {
        idx++;
        locked = false;
        if (idx >= cards.length) {
          safeFinish({
            ok: wins >= Math.ceil(cards.length / 2),
            wins,
            total: cards.length,
            mode: 'triage',
            meters: { ...meters }
          });
        } else {
          render();
        }
      }, 980);
    };

    cardEl.querySelector('#mg2-opt-left')?.addEventListener('click', () => choose('left'));
    cardEl.querySelector('#mg2-opt-right')?.addEventListener('click', () => choose('right'));

    // Optional horizontal touch swipe
    const sw = cardEl.querySelector('#mg2-swipe-card');
    if (sw) {
      let sx = 0;
      let active = false;
      sw.addEventListener('pointerdown', (e) => {
        if (locked) return;
        active = true;
        sx = e.clientX || 0;
        sw.classList.add('dragging');
      });
      sw.addEventListener('pointermove', (e) => {
        if (!active || locked) return;
        const dx = (e.clientX || 0) - sx;
        sw.style.transform = `translateX(${Math.max(-90, Math.min(90, dx))}px) rotate(${dx * 0.04}deg)`;
      });
      const endSwipe = (e) => {
        if (!active) return;
        active = false;
        sw.classList.remove('dragging');
        const dx = (e.clientX || sx) - sx;
        sw.style.transform = '';
        if (locked) return;
        if (dx > 52) choose('left');
        else if (dx < -52) choose('right');
      };
      sw.addEventListener('pointerup', endSwipe);
      sw.addEventListener('pointercancel', endSwipe);
    }
  };

  render();
  return {
    meters,
    cards,
    chooseForTest: (side) => {
      const btn = cardEl.querySelector(side === 'left' ? '#mg2-opt-left' : '#mg2-opt-right');
      btn?.click?.();
    }
  };
}

/* ============================================================================
 * Mode B Runner — 25-Second Live Server / Network Incident
 * ============================================================================ */
export function runLiveIncidentMode({
  cardEl,
  badge = 'LIVE',
  durationSec = 25,
  seed = 0,
  onStationVisualUpdate = () => {},
  onFinish = () => {}
} = {}) {
  const inc = LIVE_INCIDENTS[Math.abs(Number(seed) || 0) % LIVE_INCIDENTS.length];
  const totalSec = Math.max(5, Number(durationSec) || 25);
  let remaining = totalSec;
  let finished = false;
  let locked = false;
  let tickTimer = null;
  let endTimer = null;
  let alertStep = 0;

  const stopTimers = () => {
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    if (endTimer) { clearTimeout(endTimer); endTimer = null; }
  };

  const safeFinish = (payload) => {
    if (finished) return;
    finished = true;
    stopTimers();
    cleanupActiveMiniGame();
    onFinish(payload);
  };

  _registerCleanup(stopTimers);

  if (!cardEl || typeof document === 'undefined') {
    safeFinish({ ok: true, timedOut: false, mode: 'incident', incidentId: inc.id });
    return { triggerTimeout: () => safeFinish({ ok: false, timedOut: true, mode: 'incident', incidentId: inc.id }) };
  }

  injectMiniGameStyles();
  playAlert();

  // Rotate order subtly while keeping 3 ultra-short options
  const opts = [...inc.choices];
  const rot = Math.abs(Number(seed) || 0) % opts.length;
  const ordered = [...opts.slice(rot), ...opts.slice(0, rot)];

  cardEl.innerHTML = `
    <div class="mg2-wrap mg2-incident">
      <div class="mg2-head">
        <h3 class="mg2-title">${inc.title}</h3>
        <span class="mg2-inc-timer-lbl" id="mg2-inc-sec">${remaining}s · ${badge}</span>
      </div>

      <div class="mg2-timer-track">
        <div class="mg2-timer-fill" id="mg2-inc-bar" style="width:100%;"></div>
      </div>

      <div class="mg2-card" style="border-color:rgba(248,113,113,0.45);">
        <p class="mg2-card-text">${inc.sub}</p>
      </div>

      <div class="mg2-btn-tri">
        ${ordered.map((o, i) => `
          <button type="button" class="mg2-btn tac" data-inc="${i}">
            <span class="mg2-tac-ico">${o.icon}</span>
            <span>${o.label}</span>
          </button>
        `).join('')}
      </div>

      <div class="mg2-quip" id="mg2-inc-quip">⚡ تصرّف قبل انتهاء الوقت!</div>
    </div>
  `;

  const secEl = cardEl.querySelector('#mg2-inc-sec');
  const barEl = cardEl.querySelector('#mg2-inc-bar');
  const qEl = cardEl.querySelector('#mg2-inc-quip');

  const resolve = (chosen, timedOut = false) => {
    if (locked || finished) return;
    locked = true;
    stopTimers();

    cardEl.querySelectorAll('[data-inc]').forEach((b) => { b.disabled = true; });

    if (timedOut) {
      playError();
      _applyStakes({ xp: 4, mood: -6, rep: -4, debt: 5, stress: 10 });
      _emitPop('⏱️ انتهى الوقت!', 'err');
      if (qEl) {
        qEl.className = 'mg2-quip err';
        qEl.textContent = 'Herr Schneider: "انتهى الوقت! Lukas تدخّل وأنقذنا هالمرة."';
      }
      endTimer = setTimeout(() => safeFinish({ ok: false, timedOut: true, mode: 'incident', incidentId: inc.id }), 1050);
      return;
    }

    if (chosen?.ok) {
      playCash();
      const bonus = Number(chosen.bonus) || 12;
      _applyStakes({ xp: 20, mood: 10, rep: 8, money: bonus, debt: -3 });
      onStationVisualUpdate?.('server', 'fixed');
      _emitPop(`⚡ بطل السيرفر! +${bonus} €`, 'gold');
      if (qEl) {
        qEl.className = 'mg2-quip ok';
        qEl.textContent = chosen.quip;
      }
      endTimer = setTimeout(() => safeFinish({ ok: true, timedOut: false, bonusMoney: bonus, mode: 'incident', incidentId: inc.id }), 1000);
    } else {
      playError();
      _applyStakes({ xp: 5, mood: -6, rep: -5, debt: 6, stress: 9 });
      _emitPop('💥 +إرهاق ذهني', 'err');
      if (qEl) {
        qEl.className = 'mg2-quip err';
        qEl.textContent = chosen?.quip || 'Herr Schneider: "خطأ متسرّع — ركّز أكتر!"';
      }
      endTimer = setTimeout(() => safeFinish({ ok: false, timedOut: false, mode: 'incident', incidentId: inc.id }), 1050);
    }
  };

  cardEl.querySelectorAll('[data-inc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.inc);
      const chosen = ordered[i];
      btn.classList.add(chosen?.ok ? 'ok' : 'err');
      resolve(chosen, false);
    });
  });

  tickTimer = setInterval(() => {
    if (finished || locked) return;
    remaining = Math.max(0, remaining - 1);
    alertStep++;
    if (secEl) secEl.textContent = `${remaining}s · ${badge}`;
    if (barEl) barEl.style.width = `${Math.max(0, (remaining / totalSec) * 100)}%`;
    if (remaining > 0 && remaining <= 10 && alertStep % 3 === 0) playAlert();
    else if (remaining > 10 && alertStep % 6 === 0) playAlert();
    if (remaining <= 0) resolve(null, true);
  }, 1000);

  return {
    incident: inc,
    cancel: stopTimers
  };
}

/* ============================================================================
 * Mode C Runner — Visual Spot-the-Fault (Interactive Inline SVG Board)
 * ============================================================================ */
export function runSpotTheFaultMode({
  cardEl,
  badge = '1 / 3',
  seed = 0,
  onStationVisualUpdate = () => {},
  onFinish = () => {}
} = {}) {
  const board = SPOT_FAULT_BOARDS[Math.abs(Number(seed) || 0) % SPOT_FAULT_BOARDS.length];
  let mistakes = 0;
  let solved = false;
  let finished = false;
  let endTimer = null;

  const safeFinish = (payload) => {
    if (finished) return;
    finished = true;
    cleanupActiveMiniGame();
    onFinish(payload);
  };

  _registerCleanup(() => {
    if (endTimer) { clearTimeout(endTimer); endTimer = null; }
  });

  if (!cardEl || typeof document === 'undefined') {
    safeFinish({ ok: true, mistakes: 0, mode: 'spot', boardId: board.id });
    return { board };
  }

  injectMiniGameStyles();

  cardEl.innerHTML = `
    <div class="mg2-wrap">
      <div class="mg2-head">
        <h3 class="mg2-title">${board.title}</h3>
        <span class="mg2-badge">${badge}</span>
      </div>
      <div class="mg2-svg-box">${board.svg}</div>
      <div class="mg2-quip" id="mg2-spot-quip">${board.sub}</div>
    </div>
  `;

  const qEl = cardEl.querySelector('#mg2-spot-quip');

  cardEl.querySelectorAll('[data-hs]').forEach((hs) => {
    hs.addEventListener('click', () => {
      if (solved || finished) return;
      const id = hs.getAttribute('data-hs');
      if (id === board.faultId) {
        solved = true;
        playSnap();
        playSuccess();
        const xpGain = mistakes === 0 ? 18 : 11;
        _applyStakes({ xp: xpGain, mood: 7, rep: mistakes === 0 ? 6 : 2 });
        _emitPop(`🔧 +${xpGain} XP`, 'ok');
        onStationVisualUpdate?.('weber', 'fixed');
        if (qEl) {
          qEl.className = 'mg2-quip ok';
          qEl.textContent = board.speakerWin;
        }
        endTimer = setTimeout(() => {
          safeFinish({ ok: mistakes <= 1, mistakes, mode: 'spot', boardId: board.id });
        }, 900);
      } else {
        mistakes++;
        playError();
        _applyStakes({ debt: 1 });
        _emitPop('❌ جرّب جزء تاني', 'err');
        if (qEl) {
          qEl.className = 'mg2-quip err';
          qEl.textContent = board.speakerMiss;
        }
      }
    });
  });

  return { board };
}

/* ============================================================================
 * Public API (Backwards Compatible with WorkdayInteriorScene.js)
 * ============================================================================ */
export function getStationTaskMeta(destination, stationId, day = 1) {
  const d = Number(day) || 1;
  if (destination === 'work') {
    if (stationId === 'weber') {
      return {
        titleAr: 'فحص بصري لمكتب Frau Weber',
        titleDe: 'Sichtprüfung: Frau Weber',
        btnAr: '🔍 اكشف العطل البصري (Frau Weber)'
      };
    }
    if (stationId === 'server') {
      return {
        titleAr: 'طارئ سيرفر حي (25 ثانية)',
        titleDe: 'Live Server-Notfall (25s)',
        btnAr: '🚨 معالجة الطارئ الحي (25 ث)'
      };
    }
    if (stationId === 'azubi') {
      return {
        titleAr: d % 2 === 1 ? 'فرز تذاكر IT السريع' : 'كشف العطل البصري بالجهاز',
        titleDe: d % 2 === 1 ? 'IT-Ticket Triage' : 'Hardware-Check',
        btnAr: d % 2 === 1 ? '⚡ فرز تذاكر الفريق السريع' : '🔍 اكشف العطل البصري'
      };
    }
    return {
      titleAr: 'تذاكر Herr Schneider السريعة',
      titleDe: 'Chef-Tickets (Triage)',
      btnAr: '⚡ قرارات التذاكر مع Herr Schneider'
    };
  }

  // Berufsschule IT (Zero boring trivia/code quizzes!)
  if (stationId === 'netLab') {
    return {
      titleAr: 'تحدي بصري: اكشف العطل بالشبكة',
      titleDe: 'Fehler-Check: Netzwerk-Labor',
      btnAr: '🔍 اكشف العطل باللوحة'
    };
  }
  if (stationId === 'studentDesk') {
    return {
      titleAr: 'مواقف المعهد السريعة (Triage)',
      titleDe: 'Berufsschule: Ticket-Triage',
      btnAr: '⚡ فرز مواقف المعهد السريع'
    };
  }
  return {
    titleAr: 'محاكاة طارئ IT حي (25 ثانية)',
    titleDe: 'Praxis-Notfallübung (25s)',
    btnAr: '🚨 طارئ عملي (25 ث)'
  };
}

export function openWorkdayMiniGame({
  cardEl,
  destination = 'work',
  stationId = 'manager',
  day = 1,
  stepIndex = 0,
  totalSteps = 3,
  onStationVisualUpdate = () => {},
  onFinish = () => {}
} = {}) {
  const badge = `${stepIndex + 1} / ${totalSteps}`;
  const seed = (Number(day) || 1) + Number(stepIndex || 0) * 3;

  if (destination === 'work') {
    if (stationId === 'weber') {
      return runSpotTheFaultMode({ cardEl, badge, seed: seed + 1, onStationVisualUpdate, onFinish });
    }
    if (stationId === 'server') {
      return runLiveIncidentMode({ cardEl, badge, durationSec: 25, seed, onStationVisualUpdate, onFinish });
    }
    if (stationId === 'azubi') {
      if (day % 2 === 1) {
        return runTicketTriageMode({ cardEl, destination: 'work', badge, cardCount: 2, seed, onFinish });
      }
      return runSpotTheFaultMode({ cardEl, badge, seed: seed + 3, onStationVisualUpdate, onFinish });
    }
    return runTicketTriageMode({ cardEl, destination: 'work', badge, cardCount: 2, seed: seed + 2, onFinish });
  }

  // Berufsschule IT — 3 distinct fun modes across the 3 stations!
  if (stationId === 'netLab') {
    return runSpotTheFaultMode({ cardEl, badge, seed, onStationVisualUpdate, onFinish });
  }
  if (stationId === 'studentDesk') {
    return runTicketTriageMode({ cardEl, destination: 'school', badge, cardCount: 2, seed, onFinish });
  }
  return runLiveIncidentMode({ cardEl, badge, durationSec: 25, seed: seed + 1, onStationVisualUpdate, onFinish });
}
