import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { isFeatureEnabled } from '../core/FeatureFlags.js';
import { timeSystem } from './TimeSystem.js';
import { seasonAndCalendarSystem } from './SeasonAndCalendarSystem.js';

const DECOR_DAILY_RELIEF_CAP = 4;
const DECOR_DEBT_RELIEF_MAP = {
  rgb_desk: 2,
  studio_audio: 3,
  cozy_studio: 4,
  gaming_pc: 3
};

function computeRoomDecorRelief(roomDecor) {
  if (!Array.isArray(roomDecor) || roomDecor.length === 0) return 0;
  const owned = new Set(roomDecor);
  let total = 0;
  for (const [id, bonus] of Object.entries(DECOR_DEBT_RELIEF_MAP)) {
    if (owned.has(id)) total += bonus;
  }
  return Math.min(DECOR_DAILY_RELIEF_CAP, total);
}

/* ============================================================================
 * InnerLifeSystem.js
 * Phase 2A: Perceptual Language Filter, Emergent Habits & Cognitive Debt
 *  - Purely qualitative, felt-reality design: no raw stat spam over 3D view.
 *  - applyLanguageFilter(germanText, arabicHint): masks complex bureaucratic
 *    idioms early on and clears up gradually as real German/XP grows.
 *  - Tracks silent behavioral patterns to emerge 1–3 authentic player habits.
 *  - Models cognitiveDebt (0–100) with subtle CSS desaturation & vignette.
 *  - Zero per-frame allocations; strictly event-driven.
 * ============================================================================ */

export const HARD_GERMAN_TERMS = [
  'Kündigungsfrist',
  'Mahngebühr',
  'Nebenkostenabrechnung',
  'Sozialversicherung',
  'Betriebskosten',
  'Ausbildungsvergütung',
  'Zwischenprüfung',
  'Zahlungsverzug',
  'Hausordnung',
  'Stromnachzahlung',
  'Ruhezeiten',
  'Verzugszinsen',
  'Pflichtversicherung',
  'Fristgerecht',
  'Nachzahlung'
];

export const HARD_GERMAN_TERMS_GLOSS = {
  Kündigungsfrist: 'مهلة إنهاء العقد',
  Mahngebühr: 'غرامة تأخير',
  Nebenkostenabrechnung: 'حساب المصاريف الإضافية',
  Sozialversicherung: 'التأمين الاجتماعي',
  Betriebskosten: 'تكاليف تشغيل البناية',
  Ausbildungsvergütung: 'راتب التدريب المهني',
  Zwischenprüfung: 'الامتحان النصفي',
  Zahlungsverzug: 'تأخر في السداد',
  Hausordnung: 'نظام البناية',
  Stromnachzahlung: 'فرق فاتورة الكهرباء',
  Ruhezeiten: 'ساعات الهدوء',
  Verzugszinsen: 'فوائد التأخير',
  Pflichtversicherung: 'التأمين الإلزامي',
  Fristgerecht: 'ضمن المهلة المحددة',
  Nachzahlung: 'دفعة إضافية لاحقة'
};

export const HABIT_CATALOG = [
  {
    id: 'puenktlich',
    icon: '⏱️',
    titleAr: 'دقيق بمواعيده',
    titleDe: 'Pünktlich',
    descAr: 'تحترم المواعيد وتلتزم بالدوام والفواتير دون تأخير.',
    check: (c) => (c.punctuality || 0) >= 3
  },
  {
    id: 'arbeitstier',
    icon: '⚡',
    titleAr: 'شغّيل لا يهدأ',
    titleDe: 'Arbeitstier',
    descAr: 'تجمع بين الدوام والعمل الجانبي بإصرار — تذكّر أن ترتاح أحياناً.',
    check: (c) => (c.overwork || 0) >= 3 || (c.hustle || 0) >= 4
  },
  {
    id: 'guter_nachbar',
    icon: '🏡',
    titleAr: 'ابن حارة محترم',
    titleDe: 'Guter Nachbar',
    descAr: 'تعتني بالبناية وتفرز النفايات وتتواصل بلطف مع جيرانك.',
    check: (c) => (c.neighborCare || 0) >= 2 && (c.socialWarmth || 0) >= 2
  },
  {
    id: 'zurueckgezogen',
    icon: '🎧',
    titleAr: 'منعزل قليلاً',
    titleDe: 'Zurückgezogen',
    descAr: 'تفضّل الهدوء وإنجاز أمورك وحدك عن التواصل اليومي.',
    check: (c) => (c.socialWarmth || 0) <= -2 || ((c.overwork || 0) >= 4 && (c.socialWarmth || 0) === 0)
  }
];

const MAX_ACTIVE_HABITS = 3;

export function createDefaultInnerLife() {
  return {
    cognitiveDebt: 10,
    habitCounters: {
      punctuality: 0,
      overwork: 0,
      neighborCare: 0,
      hustle: 0,
      socialWarmth: 0
    },
    activeHabits: [],
    lastReminderDay: 0,
    lastObservedDeliveries: 0,
    languageProgressBonus: 0
  };
}

function clamp(v, min = 0, max = 100) {
  return Math.max(min, Math.min(max, v));
}

class InnerLifeSystem {
  constructor() {
    this._bound = false;
    this._vignetteEl = null;
    this.init();
  }

  init() {
    if (!isFeatureEnabled('innerLifeSystem')) return;
    if (this._bound) return;
    this._bound = true;

    eventBus.on('state:loaded', () => {
      this.ensure();
      this.applyVisualState();
    });
    eventBus.on('state:reset', () => {
      this.ensure();
      this.applyVisualState();
    });

    // Behavior & habit signals from real gameplay events
    eventBus.on('career:shiftCompleted', (payload) => {
      const { destination, score } = payload || {};
      this._bumpHabit('punctuality', (score || 0) >= 2 ? 1 : 0);
      this._bumpHabit('overwork', destination === 'work' ? 1 : 0);
      this.addCognitiveDebt(destination === 'work' ? 11 : 8, 'shift');
    });

    eventBus.on('career:shiftSkipped', () => {
      this._bumpHabit('punctuality', -1);
      this.addCognitiveDebt(4, 'stress_skip');
    });

    eventBus.on('career:freelanceCompleted', () => {
      this._bumpHabit('hustle', 2);
      this._bumpHabit('overwork', 1);
      const curDay = Number(gameState.state.time?.day) || 1;
      const meta = gameState.state.meta || {};
      const stackedBonus = meta.workedDay === curDay ? 4 : 0;
      const extraDeliveryBonus = (Number(meta.deliveriesTodayDay) === curDay && (Number(meta.deliveriesTodayCount) || 0) >= 3) ? 3 : 0;
      this.addCognitiveDebt(13 + stackedBonus + extraDeliveryBonus, 'freelance');
      this.checkLateNightHustle('freelance');
    });

    eventBus.on('delivery:extraGrindDebt', (payload) => {
      const { debt = 4 } = payload || {};
      this.addCognitiveDebt(Math.max(1, Number(debt) || 4), 'delivery_grind');
      this.checkLateNightHustle('delivery_grind');
    });

    eventBus.on('economy:billPaid', (payload) => {
      const { bill } = payload || {};
      if ((bill?.mahnstufe || 0) === 0) {
        this._bumpHabit('punctuality', 1);
      }
    });

    eventBus.on('economy:ruhezeitNoise', () => {
      this._bumpHabit('neighborCare', -2);
    });

    eventBus.on('world:trashSorted', () => {
      this._bumpHabit('neighborCare', 1);
    });

    eventBus.on('world:bakeryBought', () => {
      const bonus = seasonAndCalendarSystem.getEconomicModifiers().comfortDebtReliefBonus || 0;
      this._bumpHabit('socialWarmth', 1);
      this.relieveCognitiveDebt(5 + bonus, 'bakery');
    });

    eventBus.on('world:doenerBought', () => {
      const bonus = seasonAndCalendarSystem.getEconomicModifiers().comfortDebtReliefBonus || 0;
      this._bumpHabit('socialWarmth', 1);
      this.relieveCognitiveDebt(6 + bonus, 'doener');
    });

    eventBus.on('social:replied', (payload) => {
      const { actorId } = payload || {};
      this._bumpHabit('socialWarmth', 1);
      if (actorId === 'lukas' || actorId === 'anna') {
        this.relieveCognitiveDebt(8, `chat_${actorId}`);
      } else {
        this.relieveCognitiveDebt(3, `chat_${actorId}`);
      }
    });

    eventBus.on('innerLife:calmBreak', (payload) => {
      const { relief = 12, reason = 'rest' } = payload || {};
      this.relieveCognitiveDebt(relief, reason);
    });

    eventBus.on('time:newDay', (payload) => {
      const { day } = payload || {};
      this._syncDeliveries();
      this._onNewDay(day);
    });

    eventBus.on('hud:refresh', () => {
      this._syncDeliveries();
    });
  }

  ensure() {
    const st = gameState.state;
    const base = createDefaultInnerLife();
    if (!st.innerLife || typeof st.innerLife !== 'object') {
      st.innerLife = base;
    }

    const il = st.innerLife;
    il.cognitiveDebt = Number.isFinite(Number(il.cognitiveDebt))
      ? clamp(Number(il.cognitiveDebt))
      : base.cognitiveDebt;

    if (!il.habitCounters || typeof il.habitCounters !== 'object') {
      il.habitCounters = { ...base.habitCounters };
    }
    for (const k of Object.keys(base.habitCounters)) {
      const v = Number(il.habitCounters[k]);
      il.habitCounters[k] = Number.isFinite(v) ? v : 0;
    }

    if (!Array.isArray(il.activeHabits)) {
      il.activeHabits = [];
    }
    if (!Number.isFinite(Number(il.lastReminderDay))) il.lastReminderDay = 0;
    if (!Number.isFinite(Number(il.lastObservedDeliveries))) {
      il.lastObservedDeliveries = Math.max(0, Number(st.meta?.deliveriesCompleted) || 0);
    }
    if (!Number.isFinite(Number(il.languageProgressBonus))) il.languageProgressBonus = 0;

    return il;
  }

  /**
   * Computes real German proficiency (0.0 to 1.0) from existing game state.
   */
  getGermanProficiency() {
    const st = gameState.state;
    const il = this.ensure();
    const xp = Math.max(0, Number(st.career?.xp) || 0);
    const day = Math.max(1, Number(st.time?.day) || 1);
    const upgrades = Array.isArray(st.career?.upgrades) ? st.career.upgrades : [];
    const hasB2 = upgrades.includes('deutsch_b2');
    const isUniversity = st.careerPath?.activePath === 'university';
    const bonus = Math.max(0, Number(il.languageProgressBonus) || 0);

    const dayRate = isUniversity ? 0.032 : 0.018;
    const uniImmersion = isUniversity ? 0.08 : 0;

    const score =
      0.18 +
      uniImmersion +
      Math.min(0.45, xp / 380) +
      Math.min(0.28, (day - 1) * dayRate) +
      (hasB2 ? 0.25 : 0) +
      bonus;
    return clamp(score * 100, 12, 100) / 100;
  }

  getLanguageTierLabel() {
    const p = this.getGermanProficiency();
    const isUniversity = gameState.state?.careerPath?.activePath === 'university';
    if (p >= 0.8) return { code: 'B2+', labelAr: 'تفهم الفروق الدقيقة بسلاسة', color: '#4ade80', isUniversity };
    if (p >= 0.58) return { code: 'B1', labelAr: 'اللغة تتضح يوماً بعد يوم', color: '#38bdf8', isUniversity };
    if (p >= 0.36) return { code: 'A2', labelAr: 'تفهم المعنى العام مع بعض الغموض', color: '#fbbf24', isUniversity };
    return { code: 'A1', labelAr: 'بعض التعابير الرسمية لا تزال غير واضحة', color: '#f87171', isUniversity };
  }

  getTermUnlockThreshold(term) {
    const idx = HARD_GERMAN_TERMS.indexOf(term);
    if (idx < 0) return 0.5;
    const span = Math.max(1, HARD_GERMAN_TERMS.length - 1);
    return Math.round((0.22 + (idx / span) * 0.54) * 100) / 100;
  }

  /**
   * Progressive decoding for official German documents (MailboxSystem):
   * Returns both plain text and safe HTML with crisp inline gloss badges for
   * unlocked HARD_GERMAN_TERMS.
   */
  applyLanguageFilterWithMeta(germanText = '', arabicHint = '') {
    const text = String(germanText || '');
    const prof = this.getGermanProficiency();
    const tier = this.getLanguageTierLabel();
    if (!text) {
      return { text: '', html: '', decodedTerms: [], lockedTerms: [], totalFound: 0, proficiency: prof, tier };
    }

    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    let outPlain = text;
    let outHtml = esc(text);
    const decodedTerms = [];
    const lockedTerms = [];

    for (const term of HARD_GERMAN_TERMS) {
      if (!text.includes(term)) continue;
      const threshold = this.getTermUnlockThreshold(term);
      const gloss = HARD_GERMAN_TERMS_GLOSS[term] || '';
      if (prof >= threshold) {
        decodedTerms.push({ term, gloss, threshold });
        const plainBadge = gloss ? `${term} [${gloss}]` : term;
        const htmlBadge = gloss
          ? `<span class="mb-decoded-term" style="display:inline-block;background:rgba(22,163,74,0.14);color:#14532d;border:1px solid rgba(22,163,74,0.42);border-radius:5px;padding:0 5px;font-weight:800;font-size:0.73rem;">${esc(term)} <span style="color:#15803d;font-weight:700;font-size:0.65rem;">(${esc(gloss)} ✓)</span></span>`
          : `<span class="mb-decoded-term" style="font-weight:800;color:#15803d;">${esc(term)}</span>`;
        outPlain = outPlain.split(term).join(plainBadge);
        outHtml = outHtml.split(esc(term)).join(htmlBadge);
      } else {
        lockedTerms.push({ term, gloss, threshold });
        const masked = prof < 0.3 ? '[...؟]' : `${term.slice(0, 4)}…؟`;
        const htmlMasked = `<span class="mb-locked-term" style="display:inline-block;background:rgba(245,158,11,0.18);color:#92400e;border:1px dashed rgba(217,119,6,0.55);border-radius:5px;padding:0 4px;font-weight:700;font-size:0.71rem;" title="يتضح مع تقدّم الألمانية">${esc(masked)}</span>`;
        outPlain = outPlain.split(term).join(masked);
        outHtml = outHtml.split(esc(term)).join(htmlMasked);
      }
    }

    if (prof < 0.42 && arabicHint && !outPlain.includes(arabicHint)) {
      outPlain = `${outPlain} (${arabicHint})`;
      outHtml = `${outHtml} <span style="color:#475569;font-size:0.7rem;">(${esc(arabicHint)})</span>`;
    }

    return {
      text: outPlain,
      html: outHtml,
      decodedTerms,
      lockedTerms,
      totalFound: decodedTerms.length + lockedTerms.length,
      proficiency: prof,
      tier
    };
  }

  /**
   * Perceptual Language Filter:
   * Subtly masks complex German bureaucratic/idiomatic terms early on,
   * leaving core UI & Arabic hints 100% readable.
   */
  applyLanguageFilter(germanText = '', arabicHint = '') {
    const text = String(germanText || '');
    if (!text) return '';
    const prof = this.getGermanProficiency();
    if (prof >= 0.78) return text;

    let out = text;
    if (prof < 0.62) {
      for (const term of HARD_GERMAN_TERMS) {
        if (out.includes(term)) {
          const masked = prof < 0.34
            ? '[...؟]'
            : `${term.slice(0, 4)}…؟`;
          out = out.split(term).join(masked);
        }
      }
    }

    // Subtle hint when still learning complex phrasing
    if (prof < 0.42 && arabicHint && !out.includes(arabicHint)) {
      return `${out} (${arabicHint})`;
    }
    return out;
  }

  /* ---------------- Emergent Habits ---------------- */

  _bumpHabit(key, delta) {
    const il = this.ensure();
    if (!(key in il.habitCounters) || !delta) return;
    il.habitCounters[key] = (Number(il.habitCounters[key]) || 0) + delta;
    this._recomputeHabits();
  }

  _recomputeHabits() {
    const il = this.ensure();
    const matched = HABIT_CATALOG
      .filter((h) => h.check(il.habitCounters))
      .map((h) => h.id)
      .slice(0, MAX_ACTIVE_HABITS);

    const prevKey = il.activeHabits.join(',');
    il.activeHabits = matched;
    const nextKey = matched.join(',');

    if (prevKey !== nextKey && matched.length > 0) {
      const latest = HABIT_CATALOG.find((h) => h.id === matched[matched.length - 1]);
      if (latest) {
        eventBus.emit('innerLife:habitEmerged', latest);
        eventBus.emit('ui:toast', `🧭 تشكلت لديك عادة جديدة: ${latest.icon} ${latest.titleAr}`);
      }
    }
  }

  getActiveHabits() {
    const il = this.ensure();
    const ids = new Set(il.activeHabits);
    return HABIT_CATALOG.filter((h) => ids.has(h.id));
  }

  /* ---------------- Cognitive Debt (Silent Burnout) ---------------- */

  getCognitiveDebt() {
    return this.ensure().cognitiveDebt;
  }

  getMentalStateDescriptor() {
    const debt = this.getCognitiveDebt();
    if (debt >= 72) {
      return {
        tier: 'exhausted',
        labelAr: 'ذهنك مثقل ومنهك جداً',
        hintAr: 'خذ استراحة حقيقية اليوم — قهوة هادئة، دردشة مع Lukas، أو راحة الأحد.',
        color: '#f87171',
        bg: 'rgba(248, 113, 113, 0.16)'
      };
    }
    if (debt >= 45) {
      return {
        tier: 'heavy',
        labelAr: 'تراكم ذهني واضح',
        hintAr: 'تشعر بثقل الأيام المتتالية. خفّف الـ Nebenjobs قليلاً.',
        color: '#fbbf24',
        bg: 'rgba(251, 191, 36, 0.16)'
      };
    }
    if (debt >= 24) {
      return {
        tier: 'tired_mild',
        labelAr: 'إرهاق خفيف مقبول',
        hintAr: 'إيقاعك معقول، لكن استراحة قصيرة تحافظ على صفاء ذهنك.',
        color: '#38bdf8',
        bg: 'rgba(56, 189, 248, 0.16)'
      };
    }
    return {
      tier: 'clear',
      labelAr: 'صفاء ذهني وتوازن جيد',
      hintAr: 'أنت متوازن بين شغلك وحياتك الشخصية حالياً.',
      color: '#4ade80',
      bg: 'rgba(74, 222, 128, 0.16)'
    };
  }

  addCognitiveDebt(amount, reason = 'work') {
    const il = this.ensure();
    const prev = il.cognitiveDebt;
    const next = clamp(prev + Math.max(0, Number(amount) || 0));
    il.cognitiveDebt = next;

    // Gentle stress drift when carrying heavy cognitive debt
    if (next >= 55 && gameState.state.player?.needs) {
      gameState.state.player.needs.stress = Math.min(100, (Number(gameState.state.player.needs.stress) || 0) + 3);
    }

    if (Math.floor(prev / 15) !== Math.floor(next / 15)) {
      eventBus.emit('innerLife:debtChanged', { prev, next, reason });
    }
    this.applyVisualState();
    return next;
  }

  relieveCognitiveDebt(amount, reason = 'rest') {
    const il = this.ensure();
    const prev = il.cognitiveDebt;
    const next = clamp(prev - Math.max(0, Number(amount) || 0));
    il.cognitiveDebt = next;

    if (Math.floor(prev / 15) !== Math.floor(next / 15)) {
      eventBus.emit('innerLife:debtChanged', { prev, next, reason });
    }
    this.applyVisualState();
    return next;
  }

  _syncDeliveries() {
    const il = this.ensure();
    const cur = Math.max(0, Number(gameState.state.meta?.deliveriesCompleted) || 0);
    if (cur <= il.lastObservedDeliveries) return;
    const delta = cur - il.lastObservedDeliveries;
    il.lastObservedDeliveries = cur;
    this._bumpHabit('hustle', delta);
    this.addCognitiveDebt(Math.min(21, delta * 7), 'delivery');
  }

  checkLateNightHustle(reason = 'hustle', hourOverride = null) {
    const t = gameState.state?.time || {};
    const curDay = Math.max(1, Math.floor(Number(t.day) || 1));
    const derivedHour = Number.isFinite(Number(t.hour))
      ? Number(t.hour) + (Number(t.minute) || 0) / 60
      : timeSystem.getNormalizedDayTime() * 24;
    const hour = Number.isFinite(Number(hourOverride)) ? Number(hourOverride) : derivedHour;
    const isLate = hour >= 23.5 || hour < 5;
    if (!isLate) return { isLate: false, addedDebt: 0, warned: false };

    const addedDebt = 5;
    this.addCognitiveDebt(addedDebt, `late_night_${reason}`);
    const meta = (gameState.state.meta = gameState.state.meta || {});
    let warned = false;
    if (Number(meta.lastLateNightWarnDay) !== curDay) {
      meta.lastLateNightWarnDay = curDay;
      warned = true;
      eventBus.emit(
        'ui:toast',
        '🔇 Ruhezeit (بعد 23:30): السهر بالشغل يراكم الإرهاق الذهني — تذكّر هدوء البناية!'
      );
    }
    return { isLate: true, addedDebt, warned };
  }

  applyEarlyRestBonus(sleepHourOverride = null) {
    const meta = (gameState.state.meta = gameState.state.meta || {});
    const needs = gameState.state.player?.needs;
    const t = gameState.state?.time || {};
    const derivedHour = Number.isFinite(Number(t.hour))
      ? Number(t.hour) + (Number(t.minute) || 0) / 60
      : timeSystem.getNormalizedDayTime() * 24;
    const sleepHour = Number.isFinite(Number(sleepHourOverride)) ? Number(sleepHourOverride) : derivedHour;

    const prevBonus = meta.lastSleepBonus && typeof meta.lastSleepBonus === 'object' ? meta.lastSleepBonus : {};
    const isEarlyRest = sleepHour >= 18 && sleepHour < 23.5;
    const isLateSleep = sleepHour >= 23.5 || sleepHour < 5;

    if (isEarlyRest) {
      this.relieveCognitiveDebt(3, 'early_rest');
      if (needs) {
        needs.focus = Math.min(100, (Number(needs.focus) || 70) + 8);
        needs.mood = Math.min(100, (Number(needs.mood) || 75) + 5);
        needs.energy = 100;
      }
    } else if (isLateSleep) {
      this.addCognitiveDebt(4, 'late_sleep');
      if (needs) {
        needs.focus = Math.max(10, (Number(needs.focus) || 70) - 5);
      }
    }

    meta.lastSleepBonus = {
      ...prevBonus,
      sleepHour: Math.round(sleepHour * 100) / 100,
      earlySleepGranted: isEarlyRest,
      earlySleepRelief: isEarlyRest ? 3 : 0,
      lateSleepPenalty: isLateSleep ? 4 : 0
    };
    return meta.lastSleepBonus;
  }

  _onNewDay(dayOverride = null) {
    const il = this.ensure();
    const curDay = Number.isFinite(Number(dayOverride))
      ? Number(dayOverride)
      : (Number(gameState.state.time?.day) || 1);
    const meta = (gameState.state.meta = gameState.state.meta || {});

    const finishedDay = Math.max(1, curDay - 1);
    const finishedDow = timeSystem.getDayOfWeek(finishedDay);
    const curDow = timeSystem.getDayOfWeek(curDay);
    const avoidedSundayHustle = Number(meta.sundayHeavyHustleDay) !== finishedDay;

    let ruhetagGranted = false;
    let baseSleepRelief = 4;

    if (finishedDow === 0 && avoidedSundayHustle) {
      // Positive Sunday Ruhetag reward: 2x recovery + mood/homesickness relief
      ruhetagGranted = true;
      baseSleepRelief = 16; // 2x standard calm Sunday recovery (8 -> 16)
      this.relieveCognitiveDebt(baseSleepRelief, 'sunday_ruhetag_bonus');
      const needs = gameState.state.player?.needs;
      if (needs) {
        needs.mood = Math.min(100, (Number(needs.mood) || 75) + 10);
        needs.stress = Math.max(0, (Number(needs.stress) || 15) - 10);
      }
      eventBus.emit('ui:toast', '🌿 مكافأة راحة الأحد (Ruhetag): استعادة ذهن 2× ومزاج أهدأ!');
    } else if (curDow === 0) {
      // Gentle calm Sunday morning reset
      baseSleepRelief = 8;
      this.relieveCognitiveDebt(baseSleepRelief, 'sunday_rest');
    } else {
      // Natural gentle daily decay if balanced
      this.relieveCognitiveDebt(baseSleepRelief, 'sleep_recovery');
    }

    meta.lastSleepBonus = {
      ...(meta.lastSleepBonus && typeof meta.lastSleepBonus === 'object' ? meta.lastSleepBonus : {}),
      day: finishedDay,
      ruhetagGranted,
      ruhetagRelief: ruhetagGranted ? baseSleepRelief : 0,
      sleepRecovery: baseSleepRelief
    };

    // Owned studio decor items genuinely help daily mental recovery (tightly capped at DECOR_DAILY_RELIEF_CAP = 4)
    const decorBonus = computeRoomDecorRelief(gameState.state?.meta?.roomDecor);
    if (decorBonus > 0) {
      this.relieveCognitiveDebt(decorBonus, 'room_decor');
    }

    // University career path accelerates living German comprehension daily
    if (gameState.state?.careerPath?.activePath === 'university') {
      il.languageProgressBonus = Math.min(0.6, Math.round(((Number(il.languageProgressBonus) || 0) + 0.025) * 1000) / 1000);
    }

    // Subtle organic phone reminder if debt stays high
    if (il.cognitiveDebt >= 58 && curDay - il.lastReminderDay >= 2) {
      il.lastReminderDay = curDay;
      eventBus.emit('ui:toast', '🫧 تحتاج استراحة حقيقية، ذهنك مثقل منذ أيام.');
    }

    this.applyVisualState();
  }

  /**
   * Subtle, non-annoying sensory feedback for cognitive debt:
   * gentle CSS desaturation + faint warm/grey vignette over viewport.
   */
  applyVisualState() {
    if (typeof document === 'undefined') return;
    const debt = this.getCognitiveDebt();
    const intensity = debt <= 35 ? 0 : Math.min(1, (debt - 35) / 65);

    const canvas = document.getElementById('game-canvas');
    if (canvas) {
      if (intensity > 0.02) {
        const sat = (1 - intensity * 0.34).toFixed(3);
        const bright = (1 - intensity * 0.07).toFixed(3);
        canvas.style.filter = `saturate(${sat}) brightness(${bright})`;
      } else {
        canvas.style.filter = '';
      }
    }

    if (intensity > 0.02) {
      if (!this._vignetteEl) {
        this._vignetteEl = document.createElement('div');
        this._vignetteEl.id = 'inner-life-vignette';
        this._vignetteEl.className = 'inner-life-vignette';
        document.body.appendChild(this._vignetteEl);
      }
      this._vignetteEl.style.opacity = (intensity * 0.62).toFixed(3);
    } else if (this._vignetteEl) {
      this._vignetteEl.style.opacity = '0';
    }
  }
}

export const innerLifeSystem = new InnerLifeSystem();
