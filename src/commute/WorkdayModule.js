import { GermanStreetScene } from './GermanStreetScene.js';
import { WorkdayInteriorScene } from './WorkdayInteriorScene.js';
import { EdekaShopScene } from './EdekaShopScene.js';
import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { getUiLang, tr } from '../systems/I18nSystem.js';
import { eventBus } from '../core/EventBus.js';
import { ausbildungSystem } from '../systems/AusbildungSystem.js';
import { innerLifeSystem } from '../systems/InnerLifeSystem.js';
import { germanEconomySystem } from '../systems/GermanEconomySystem.js';
import { isFeatureEnabled } from '../core/FeatureFlags.js';
import { enhanceStreetScene } from '../systems/LifeEconomyModule.js';
import { HeldItemRig } from '../systems/HeldItemAndPropsModule.js';
import { applyVisualUpgrade } from '../systems/VisualUpgradePipeline.js';
import {
  playFeierabend,
  spawnFloatingPop,
  cleanupFloatingPops
} from '../systems/JuiceFeedbackSystem.js';
import {
  runTicketTriageMode,
  runLiveIncidentMode,
  runSpotTheFaultMode,
  cleanupActiveMiniGame
} from './WorkdayMiniGames.js';

let activeStreet = null;
let activeInterior = null;
let activeInteriorVisual = null;
let activeOverlay = null;
let activeAutoTimer = null;

const STREET_DEPS = { EdekaShopScene, HeldItemRig, applyVisualUpgrade };

/* Station task descriptors — zero dry textbook trivia; WorkdayMiniGames handles the 3 fun modes */
const SCHOOL_STATIONS = [
  { station: 'netLab', titleAr: 'لوحة الشبكة البصرية', titleDe: 'Netzwerk-Check', titleEn: 'Network Visual Check' },
  { station: 'studentDesk', titleAr: 'فرز مواقف المعهد', titleDe: 'Berufsschule Triage', titleEn: 'School Ticket Triage' },
  { station: 'teacher', titleAr: 'طارئ عملي (25 ثانية)', titleDe: 'Praxis-Notfall (25s)', titleEn: 'Live Drill (25s)' }
];

const WORK_STATIONS = [
  { station: 'weber', titleAr: 'فحص بصري — Frau Weber', titleDe: 'Check: Frau Weber', titleEn: 'Spot Fault: Weber' },
  { station: 'server', titleAr: 'طارئ سيرفر حي (25 ثانية)', titleDe: 'Server-Notfall (25s)', titleEn: 'Live Server Incident' },
  { station: 'manager', titleAr: 'فرز تذاكر Herr Schneider', titleDe: 'Tickets: Schneider', titleEn: 'Ticket Triage' },
  { station: 'azubi', titleAr: 'مهمة دعم سريعة', titleDe: 'Azubi Support', titleEn: 'Quick Support' }
];

const getLang = () => getUiLang();

function injectWorkdayStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById('azubi-workday-styles-v2')) return;
  document.getElementById('azubi-workday-styles')?.remove();
  const s = document.createElement('style');
  s.id = 'azubi-workday-styles-v2';
  s.textContent = `
    .wd-backdrop {
      position: fixed; inset: 0; z-index: 9600;
      background: radial-gradient(circle at 50% 25%, rgba(15, 23, 42, 0.94), rgba(2, 6, 23, 0.97));
      display: flex; align-items: center; justify-content: center;
      padding: 12px; pointer-events: auto !important;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc; user-select: none; -webkit-user-select: none;
      opacity: 0;
      transition: opacity 0.28s ease;
    }
    .wd-backdrop.wd-visible { opacity: 1; }
    .wd-backdrop * { box-sizing: border-box; }
    .wd-card {
      width: min(500px, 95vw); max-height: 92dvh; overflow-y: auto;
      background: linear-gradient(155deg, #0f172a 0%, #16223a 100%);
      border: 1.5px solid rgba(56, 189, 248, 0.42);
      border-radius: 20px; padding: 14px 16px;
      box-shadow: 0 22px 54px rgba(0, 0, 0, 0.72);
    }
    .wd-stamp-card {
      position: relative;
      border-color: rgba(251, 191, 36, 0.62);
      text-align: center;
      animation: wdStampIn 0.34s cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    @keyframes wdStampIn {
      0% { opacity: 0; transform: scale(0.92) translateY(10px); }
      100% { opacity: 1; transform: scale(1) translateY(0); }
    }
    .wd-rank-stamp {
      display: inline-block;
      margin: 4px auto 8px;
      padding: 6px 16px;
      border-radius: 12px;
      border: 2.5px solid #fbbf24;
      background: rgba(251, 191, 36, 0.14);
      color: #fef08a;
      font-size: 1.05rem;
      font-weight: 900;
      letter-spacing: 0.2px;
      transform: rotate(-2deg);
    }
    .wd-rank-stamp.hero {
      border-color: #4ade80;
      background: rgba(34, 197, 94, 0.16);
      color: #bbf7d0;
    }
    .wd-rank-stamp.warn {
      border-color: #f87171;
      background: rgba(239, 68, 68, 0.16);
      color: #fecaca;
    }
    .wd-stamp-head {
      display: flex; align-items: center; justify-content: space-between;
      gap: 8px; margin-bottom: 6px; font-size: 0.76rem; color: #94a3b8; font-weight: 800;
    }
    .wd-summary-grid {
      display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 10px 0;
    }
    .wd-stat {
      background: rgba(2, 6, 23, 0.65); border: 1px solid rgba(148, 163, 184, 0.24);
      border-radius: 11px; padding: 7px 4px; text-align: center;
    }
    .wd-stat-val { font-size: 0.9rem; font-weight: 900; color: #38bdf8; direction: ltr; }
    .wd-stat-val.pos { color: #4ade80; }
    .wd-stat-val.warn { color: #fca5a5; }
    .wd-stat-val.gold { color: #fbbf24; }
    .wd-stat-lbl { font-size: 0.62rem; color: #94a3b8; margin-top: 2px; font-weight: 700; }
    .wd-quote {
      background: rgba(30, 41, 59, 0.8);
      border: 1px solid rgba(148, 163, 184, 0.26);
      border-radius: 12px;
      padding: 8px 11px;
      font-size: 0.8rem;
      font-weight: 800;
      color: #e2e8f0;
      line-height: 1.38;
      margin: 8px 0 11px;
    }
    .wd-actions { display: flex; gap: 8px; margin-top: 6px; }
    .wd-btn {
      flex: 1; border: none; border-radius: 12px; padding: 11px 14px;
      min-height: 46px; font-size: 0.86rem; font-weight: 900;
      cursor: pointer; pointer-events: auto !important; touch-action: manipulation;
    }
    .wd-btn-pri {
      background: linear-gradient(135deg, #f59e0b, #ea580c);
      color: #0f172a;
      box-shadow: 0 6px 18px rgba(245, 158, 11, 0.34);
    }
    .wd-btn-pri:active { transform: scale(0.97); }
    .wd-auto-bar {
      height: 4px; border-radius: 999px; background: rgba(30, 41, 59, 0.9);
      overflow: hidden; margin-top: 8px;
    }
    .wd-auto-fill {
      height: 100%; width: 100%;
      background: linear-gradient(90deg, #fbbf24, #38bdf8);
      transform-origin: right center;
      animation: wdAutoDrain 3.5s linear forwards;
    }
    @keyframes wdAutoDrain {
      0% { transform: scaleX(1); }
      100% { transform: scaleX(0); }
    }
    @media (max-height: 480px) {
      .wd-card { padding: 11px 13px; }
      .wd-rank-stamp { font-size: 0.96rem; padding: 4px 13px; }
      .wd-summary-grid { gap: 5px; margin: 7px 0; }
      .wd-stat { padding: 5px 3px; }
      .wd-stat-val { font-size: 0.82rem; }
      .wd-quote { font-size: 0.74rem; padding: 6px 9px; margin: 6px 0 8px; }
      .wd-btn { min-height: 40px; padding: 8px 12px; font-size: 0.8rem; }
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

function clearActiveOverlay() {
  cleanupActiveMiniGame();
  if (activeAutoTimer) {
    clearTimeout(activeAutoTimer);
    activeAutoTimer = null;
  }
  if (activeOverlay) {
    try { activeOverlay.remove(); } catch { /* ignore */ }
    activeOverlay = null;
  }
}

/**
 * Pure, testable generator for the Feierabend Stamp Card rank, deltas, and
 * fatigue-aware NPC quote. Safely handles missing or null inputs.
 */
export function computeFeierabendReport(payload = {}) {
  const safe = payload && typeof payload === 'object' ? payload : {};
  const isWork = safe.destination !== 'school';
  const score = Math.max(0, Math.min(3, Number(safe.score) || 0));
  const bonusOk = safe.bonusResult ? Boolean(safe.bonusResult.ok) : null;
  const bonusMoney = Math.max(0, Number(safe.bonusResult?.bonusMoney) || 0);
  const debt = Math.max(0, Math.min(100, Number(safe.cognitiveDebt) || 0));
  const repNow = Math.max(0, Math.min(100, Number.isFinite(Number(safe.repNow)) ? Number(safe.repNow) : 55));
  const earnedMoney = Math.max(0, Math.round((Number(safe.earnedMoney) || 0) + bonusMoney));
  const earnedXp = Math.max(0, Math.round(Number(safe.earnedXp) || 0));
  const moodDelta = Number.isFinite(Number(safe.moodDelta))
    ? Number(safe.moodDelta)
    : (score >= 2 ? 8 : -5);
  const debtDelta = Number.isFinite(Number(safe.debtDelta))
    ? Number(safe.debtDelta)
    : (score === 3 ? 4 : 9);

  let rankKey = 'clean';
  let rankLabel = '👍 دوام نظيف';
  let gradeShort = '2,0';

  if (score >= 3 && bonusOk !== false) {
    rankKey = 'hero';
    rankLabel = '⚡ بطل السيرفر';
    gradeShort = '1,0';
  } else if (score <= 1 || (score === 2 && bonusOk === false)) {
    rankKey = 'warn';
    rankLabel = '😅 نجاة بأعجوبة';
    gradeShort = '3,5';
  }

  let speaker = 'Herr Schneider';
  let quote = '';
  if (debt >= 65) {
    speaker = rankKey === 'hero' ? 'Frau Weber' : 'Lukas';
    quote = rankKey === 'hero'
      ? 'Frau Weber: "شغلك أسطوري بس عيونك تعبانة… خدلك قهوة ونام بدري!"'
      : 'Lukas: "مخك شغال على 10% اليوم! روّح ريّح حالك، بكرا أحسن."';
  } else if (rankKey === 'hero') {
    speaker = isWork ? 'Herr Schneider' : 'Lukas';
    quote = isWork
      ? 'Herr Schneider: "أداء ممتاز! بهالهمّة رح تجتاز الـ Probezeit بابتسامة."'
      : 'Lukas: "يا كبير المعهد! الكلاس كله عم يحكي عن شطارتك اليوم."';
  } else if (rankKey === 'clean') {
    speaker = 'Frau Weber';
    quote = isWork
      ? 'Frau Weber: "دوام مرتب وبدون أزمات! Feierabend سعيد يا بطل."'
      : 'Frau Weber: "خطوة ثابتة بالأوسبيلدونغ! المهم الاستمرار."'
    ;
  } else {
    speaker = 'Herr Schneider';
    quote = isWork
      ? 'Herr Schneider: "يوم صعب ونجينا منه… بكرا ركّز أكتر وتابع الإشارات!"'
      : 'Lukas: "ولا يهمك، حتى المحترفين عندهم أيام معلّقة. استرجع طاقتك!"';
  }

  return {
    rankKey,
    rankLabel,
    gradeShort,
    speaker,
    quote,
    earnedMoney,
    earnedXp,
    moodDelta,
    debtDelta,
    repNow,
    cognitiveDebt: debt
  };
}

export function destroyDoorCommute() {
  clearActiveOverlay();
  cleanupFloatingPops();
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
  const pool = isWork ? WORK_STATIONS : SCHOOL_STATIONS;
  const day = gameState.state.time?.day || 1;
  const startIdx = (day - 1) % pool.length;
  const tasks = [0, 1, 2].map((i) => pool[(startIdx + i) % pool.length]);

  activeInterior = new WorkdayInteriorScene({
    destination,
    tasks,
    onComplete: ({ score = 0, earlyExit = false } = {}) => {
      activeInteriorVisual?.dispose?.();
      activeInteriorVisual = null;
      activeInterior = null;
      handleShiftWrapUp(destination, score, onClose, earlyExit);
    }
  });

  if (activeInterior._scene) {
    activeInteriorVisual = applyVisualUpgrade(
      activeInterior._scene,
      activeInterior._renderer || null,
      { preset: 'office' }
    );
  }
}

function handleShiftWrapUp(destination, score, onClose, earlyExit = false) {
  const isWork = destination === 'work';
  const day = Number(gameState.state.time?.day) || 1;

  // On Betrieb workdays where the player finished cleanly (>= 1 fault and no early exit Abmahnung),
  // trigger one snappy character-driven IT round (alternating Mode A/B/C)
  if (isWork && !earlyExit && score >= 1 && typeof document !== 'undefined' && document.body) {
    injectWorkdayStyles();
    clearActiveOverlay();

    const backdrop = document.createElement('div');
    backdrop.className = 'wd-backdrop';
    backdrop.dir = getLang() === 'ar' ? 'rtl' : 'ltr';
    const card = document.createElement('div');
    card.className = 'wd-card';
    backdrop.appendChild(card);
    document.body.appendChild(backdrop);
    activeOverlay = backdrop;
    requestAnimationFrame(() => backdrop.classList.add('wd-visible'));

    const finishRound = (bonusResult) => {
      backdrop.classList.remove('wd-visible');
      clearTimeout(activeAutoTimer);
      activeAutoTimer = setTimeout(() => {
        activeAutoTimer = null;
        clearActiveOverlay();
        renderFeierabendSummary(destination, score, onClose, bonusResult || {}, false);
      }, 280);
    };

    const modeIdx = day % 3;
    if (modeIdx === 0) {
      runTicketTriageMode({ cardEl: card, destination: 'work', badge: 'ختام الدوام', cardCount: 2, seed: day, onFinish: finishRound });
    } else if (modeIdx === 1) {
      runLiveIncidentMode({ cardEl: card, badge: 'LIVE 25s', durationSec: 25, seed: day, onFinish: finishRound });
    } else {
      runSpotTheFaultMode({ cardEl: card, badge: 'فحص أخير', seed: day, onFinish: finishRound });
    }
    return;
  }

  renderFeierabendSummary(destination, score, onClose, null, earlyExit);
}

function showFeierabendStampCard(report, onContinue) {
  clearActiveOverlay();
  if (typeof document === 'undefined' || !document.body) {
    onContinue?.();
    return;
  }

  injectWorkdayStyles();
  playFeierabend();
  if (report.earnedMoney > 0) {
    spawnFloatingPop(`+${report.earnedMoney} € · +${report.earnedXp} XP`, { tone: 'gold', y: 92 });
  }

  const backdrop = document.createElement('div');
  backdrop.className = 'wd-backdrop';
  backdrop.id = 'wd-feierabend-card';
  backdrop.dir = getLang() === 'ar' ? 'rtl' : 'ltr';

  const moodSign = report.moodDelta >= 0 ? '+' : '';
  const debtSign = report.debtDelta >= 0 ? '+' : '';
  const stampCls = report.rankKey === 'hero' ? 'hero' : report.rankKey === 'warn' ? 'warn' : '';
  const showDebt = isFeatureEnabled('innerLifeSystem');

  backdrop.innerHTML = `
    <div class="wd-card wd-stamp-card">
      <div class="wd-stamp-head">
        <span>🌅 Feierabend!</span>
        <span style="direction:ltr;">Note ${report.gradeShort}</span>
      </div>
      <div class="wd-rank-stamp ${stampCls}">${report.rankLabel}</div>

      <div class="wd-summary-grid" style="${showDebt ? '' : 'grid-template-columns:repeat(3,1fr);'}">
        <div class="wd-stat">
          <div class="wd-stat-val gold"><span dir="ltr" style="unicode-bidi:isolate;">+${report.earnedMoney} €</span></div>
          <div class="wd-stat-lbl">المكافأة</div>
        </div>
        <div class="wd-stat">
          <div class="wd-stat-val pos"><span dir="ltr" style="unicode-bidi:isolate;">+${report.earnedXp}</span></div>
          <div class="wd-stat-lbl">XP</div>
        </div>
        <div class="wd-stat">
          <div class="wd-stat-val ${report.moodDelta >= 0 ? 'pos' : 'warn'}"><span dir="ltr" style="unicode-bidi:isolate;">${moodSign}${report.moodDelta}</span></div>
          <div class="wd-stat-lbl">المزاج</div>
        </div>
        ${showDebt ? `<div class="wd-stat">
          <div class="wd-stat-val ${report.debtDelta <= 4 ? '' : 'warn'}"><span dir="ltr" style="unicode-bidi:isolate;">${debtSign}${report.debtDelta}</span></div>
          <div class="wd-stat-lbl">إرهاق ذهني</div>
        </div>` : ''}
      </div>

      <div class="wd-quote">${report.quote}</div>

      <div class="wd-actions">
        <button type="button" class="wd-btn wd-btn-pri" id="wd-go-street">${tr('انطلق للشارع 🌅', 'Ab auf die Straße 🌅', 'Step Outside 🌅')}</button>
      </div>
    </div>
  `;

  let done = false;
  const proceed = () => {
    if (done) return;
    done = true;
    backdrop.classList.remove('wd-visible');
    clearTimeout(activeAutoTimer);
    activeAutoTimer = setTimeout(() => {
      activeAutoTimer = null;
      clearActiveOverlay();
      onContinue?.();
    }, 280);
  };

  backdrop.querySelector('#wd-go-street')?.addEventListener('click', proceed);
  document.body.appendChild(backdrop);
  activeOverlay = backdrop;
  requestAnimationFrame(() => backdrop.classList.add('wd-visible'));
}

function renderFeierabendSummary(destination, score, onClose, bonusResult = null, earlyExit = false) {
  const isWork = destination === 'work';
  const sched = ausbildungSystem.getTodaySchedule();

  advanceTimeSafe(earlyExit ? 120 : 390);

  const effectiveScore = earlyExit ? Math.min(1, score) : score;
  const baseXp = earlyExit ? score * 8 : 20 + score * 15;
  const baseMoney = earlyExit ? (isWork ? score * 8 : 0) : (isWork ? 28 + score * 6 : 12 + score * 4);
  const res = ausbildungSystem.recordShiftResult({
    destination,
    score: effectiveScore,
    baseMoney,
    baseXp
  });

  // Track cognitive debt gently only when innerLifeSystem is enabled
  const debtBump = earlyExit ? 12 : (score >= 3 ? 4 : score === 2 ? 7 : 10);
  let cognitiveDebt = 15;
  if (isFeatureEnabled('innerLifeSystem')) {
    try { innerLifeSystem?.addCognitiveDebt?.(debtBump, isWork ? 'work_shift' : 'school_shift'); } catch { /* ignore */ }
    cognitiveDebt = Number(innerLifeSystem?.getCognitiveDebt?.() ?? 15);
  }
  const repNow = Number(gameState.state.career?.workReputation ?? 55);
  const warnNow = Number(gameState.state.career?.probezeitWarnings ?? 0);

  const report = computeFeierabendReport({
    destination,
    score: effectiveScore,
    bonusResult,
    cognitiveDebt,
    repNow,
    earnedMoney: earlyExit ? baseMoney : (res?.earnedMoney || baseMoney),
    earnedXp: earlyExit ? baseXp : (res?.earnedXp || baseXp),
    moodDelta: earlyExit ? -10 : (score >= 2 ? 8 : -5),
    debtDelta: debtBump
  });
  if (earlyExit) {
    report.stampTitle = 'خروج مبكر (Abmahnung)';
    report.stampTone = 'warn';
  }

  const trustSign = (res?.trustDelta ?? 0) >= 0 ? '+' : '';
  const reportDueFriday = sched.isFriday && !ausbildungSystem.isBerichtsheftDoneThisWeek();
  const fridayLine = reportDueFriday
    ? '\n📝 تذكير الجمعة: لا تنسَ تسليم تقرير Berichtsheft من تبويب المسار قبل النوم!'
    : '';

  ausbildungSystem.pushMessage({
    from: isWork ? '🏢 تقرير الدوام (TechNova IT)' : '🏫 تقرير اليوم (Berufsschule IT)',
    text:
      `🎉 نهاية دوام ${sched.dayNameAr} — ${report.rankLabel}\n` +
      `✅ المهام: ${score} / 3 · التقييم: ${report.gradeShort}\n` +
      `💶 +${report.earnedMoney} € · ⚡ +${report.earnedXp} XP · 🤝 ${trustSign}${res?.trustDelta ?? 0}% ثقة\n` +
      `🏛️ سمعة Probezeit: ${repNow}% · تحذيرات: ${warnNow}/3\n` +
      `${report.quote}${fridayLine}`,
    answered: true,
    outcome: '📋 تم حفظ التقرير اليومي تلقائياً.'
  });

  // Alive Feierabend Stamp Card (.wd-backdrop fades smoothly & waits for tap), then step onto sunset street
  showFeierabendStampCard(report, () => {
    activeStreet = enhanceStreetScene(
      new GermanStreetScene({
        mode: 'return',
        destination,
        spawnNearHome: false,
        onReturnHome: () => {
          activeStreet = null;
          eventBus.emit('ui:toast', tr(
            `🏠 وصلت شقتك بالسلامة (+${report.earnedMoney} € · +${report.earnedXp} XP)`,
            `🏠 Sicher zuhause! (+${report.earnedMoney} €)`,
            `🏠 Safe at home! (+${report.earnedMoney} €)`
          ));
          onClose({ worked: true, returnedHome: true });
        }
      }),
      STREET_DEPS
    );
  });
}
