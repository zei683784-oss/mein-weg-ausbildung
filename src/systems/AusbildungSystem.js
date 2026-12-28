import { gameState, ALL_PHONE_TABS, computeUnlockedPhoneTabsForDay } from '../core/GameState.js';
import { timeSystem } from './TimeSystem.js';
import { eventBus } from '../core/EventBus.js';
import { dailyEventsSystem } from './DailyEventsSystem.js';
import { dynamicEconomyPulseSystem } from './DynamicEconomyPulseSystem.js';
import { innerLifeSystem } from './InnerLifeSystem.js';
import { socialGraphSystem } from './SocialGraphSystem.js';
import { isFeatureEnabled } from '../core/FeatureFlags.js';
import { playSuccess, playAlert, spawnFloatingPop } from './JuiceFeedbackSystem.js';

export const CYCLE_DAYS = 7; // 1 full German week = 1 Ausbildung month

export const SALARY_TIERS = Object.freeze({
  probezeit: 920,
  year1: 950,
  year2: 1040,
  year3: 1180,
  ihk: 2400
});

export const UPGRADES_CATALOG = [
  {
    id: 'espresso',
    icon: '☕',
    nameAr: 'ماكينة إسبريسو للشقة',
    nameDe: 'Espresso-Maschine',
    descAr: 'تقلّل تعب الدوام بنسبة 25% وتزيد نشاطك اليومي',
    price: 140
  },
  {
    id: 'dual_monitor',
    icon: '🖥️',
    nameAr: 'شاشة ثانية للبرمجة',
    nameDe: 'Zweiter Monitor (27")',
    descAr: '+20% خبرة IT-XP إضافية في كل يوم عمل أو مدرسة',
    price: 190
  },
  {
    id: 'deutsch_b2',
    icon: '📘',
    nameAr: 'دورة ألماني B2 (Goethe)',
    nameDe: 'Deutschkurs B2 Zertifikat',
    descAr: '+12 ثقة الشركة فوراً + زيادة دائمة 10% على الراتب الشهري',
    price: 240
  },
  {
    id: 'thinkpad',
    icon: '💻',
    nameAr: 'لابتوب ThinkPad احترافي',
    nameDe: 'Pro Developer Laptop',
    descAr: '+35% خبرة IT-XP + يفتح مشاريع Freelance جانبية من الهاتف',
    price: 460
  },
  {
    id: 'driver_license',
    icon: '🪪',
    nameAr: 'شهادة السواقة الألمانية (Führerschein)',
    nameDe: 'Deutscher Führerschein (Klasse B)',
    descAr: 'إنجاز حياة كبير (+25 مزاج) ويفتح هدف شراء السيارة',
    price: 1450
  },
  {
    id: 'first_car',
    icon: '🚗',
    nameAr: 'أول سيارة خاصة بألمانيا',
    nameDe: 'Erstes eigenes Auto',
    descAr: 'هدف الحلم — راحة وحرية تنقل كاملة',
    price: 3800,
    requires: 'driver_license'
  }
];

const WEEKDAYS_AR = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const WEEKDAYS_DE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

export function getDay1StaggeredMessage(key) {
  if (key === 'mama') {
    return {
      id: 'init_mama',
      from: '❤️ Mama',
      text: 'الله يوفّقك بأول يوم بألمانيا يا ابني! كل منيح وخذ استراحة لو تعبت.',
      day: 1,
      answered: false,
      choices: [
        {
          label: 'لا تقلقي يا أمي، كله تمام (+8 مزاج · -4 إرهاق)',
          trust: 0,
          mood: 8,
          debtDelta: -4,
          money: 0,
          resultText: '❤️ الله يرضى عليك يا ابني ويفتحها بوشك!'
        },
        {
          label: 'بعتلك هدية بسيطة (-15 € · +14 مزاج)',
          trust: 0,
          mood: 14,
          debtDelta: -6,
          money: -15,
          resultText: '❤️ وصلت الهدية وفرحت أمك كتير!'
        }
      ]
    };
  }
  if (key === 'lukas') {
    return {
      id: 'init_lukas',
      from: '💻 Lukas (Azubi-Kollege)',
      text: 'أهلاً بأول يوم! عندي مساعدة سريعة بـ C++ لو فاضي بعد الدوام.',
      day: 1,
      answered: false,
      choices: [
        {
          label: 'يلا! مساعدة سريعة (+25 € · +15 XP)',
          trust: 2,
          mood: 4,
          money: 25,
          xp: 15,
          socialActorId: 'lukas',
          socialTrustDelta: 6,
          socialClosenessDelta: 6,
          resultText: '💻 خلّصتوا التمرين سوا (+25 € · +15 XP)!'
        },
        {
          label: 'اليوم برتاح، بكرا إن شاء الله',
          trust: 0,
          mood: 2,
          debtDelta: -3,
          money: 0,
          resultText: '👍 Lukas: "Kein Problem، المرة الجاية!"'
        }
      ]
    };
  }
  return null;
}

export function createDefaultCareer() {
  return {
    monthCount: 1,
    trust: 65,             // 0..100 Firma-Vertrauen
    warnings: 0,           // Abmahnungen (max 3)
    xp: 0,
    totalShifts: 0,
    berichtsheftWeek: 0,
    lastFreelanceDay: 0,
    upgrades: [],
    seenEvents: [],
    transactions: [
      { day: 1, title: 'رصيد البداية (Startkapital)', amount: 850 }
    ],
    messages: [
      {
        id: 'init_chef',
        from: '🏢 Herr Schneider (TechNova IT)',
        text: 'أهلاً بك باليوم الأول في TechNova IT! اشرب قهوتك، تفقّد البريد، وانطلق لأول دوام.',
        day: 1,
        answered: false,
        choices: [
          {
            label: 'حاضر Herr Schneider، جاهز تماماً (+5 ثقة)',
            trust: 5,
            mood: 4,
            money: 0,
            resultText: '👍 Herr Schneider: "Sehr gut! بالتوفيق بأول يوم."'
          },
          {
            label: 'تمام، رح ألحّق عالوقت (+2 ثقة)',
            trust: 2,
            mood: 0,
            money: 0,
            resultText: '📩 تم تأكيد استلام رسالة البداية.'
          }
        ]
      }
    ]
  };
}

class AusbildungSystem {
  constructor() {
    this._bound = false;
    this._bindEvents();
  }

  _bindEvents() {
    if (this._bound) return;
    this._bound = true;

    eventBus.on('time:newDay', (payload) => {
      const { prevDay, day, dayRoll } = payload || {};
      this._handleDayRollover(prevDay, day, dayRoll);
    });

    eventBus.on('time:tick', (payload) => {
      this.checkMidDayAndDailyBeats(payload || {});
    });

    eventBus.on('state:loaded', () => {
      this.ensure();
      this.syncPhoneTabUnlocks(null, { silent: true });
      eventBus.emit('phone:badge');
    });

    eventBus.on('state:reset', () => {
      this.ensure();
      this.syncPhoneTabUnlocks(1, { silent: true });
      eventBus.emit('phone:badge');
    });
  }

  ensure() {
    const st = gameState.state;
    const def = createDefaultCareer();
    if (!st.career || typeof st.career !== 'object') {
      st.career = def;
    } else {
      st.career = {
        ...def,
        ...st.career,
        upgrades: Array.isArray(st.career.upgrades) ? st.career.upgrades : [],
        seenEvents: Array.isArray(st.career.seenEvents) ? st.career.seenEvents : [],
        transactions: Array.isArray(st.career.transactions) ? st.career.transactions : def.transactions,
        messages: Array.isArray(st.career.messages) && st.career.messages.length ? st.career.messages : def.messages
      };
    }

    // Ensure fridgeMeals starts with a couple of starter meals for Step 2 integration
    if (st.player && !Number.isFinite(Number(st.player.fridgeMeals))) {
      st.player.fridgeMeals = 2;
    }

    const legacyXp = Number(st.meta?.ausbildungXp) || 0;
    if (legacyXp > st.career.xp) {
      st.career.xp = legacyXp;
    } else if (st.meta) {
      st.meta.ausbildungXp = st.career.xp;
    }
    return st.career;
  }

  getCurrentWeek(dayOverride = null) {
    const day = Number.isFinite(dayOverride) ? dayOverride : (Number(gameState.state.time?.day) || 1);
    return Math.floor((day - 1) / CYCLE_DAYS) + 1;
  }

  getTodaySchedule(dayOverride = null) {
    const day = Number.isFinite(dayOverride) ? dayOverride : (Number(gameState.state.time?.day) || 1);
    const weekday = timeSystem.getDayOfWeek(day); // 0 Sun .. 6 Sat
    const dayNameAr = WEEKDAYS_AR[weekday] || 'اليوم';
    const dayNameDe = WEEKDAYS_DE[weekday] || 'Heute';

    let type = 'work';
    let labelAr = '🏢 دوام شركة \u2066TechNova IT\u2069';
    let labelDe = '🏢 Betrieb (TechNova IT)';

    if (weekday === 0 || weekday === 6) {
      type = 'weekend';
      labelAr = '🌿 عطلة نهاية الأسبوع (\u2066Wochenende\u2069)';
      labelDe = '🌿 Wochenende (Frei)';
    } else if (weekday === 1 || weekday === 3) {
      type = 'school';
      labelAr = '🏫 مدرسة مهنية (\u2066Berufsschule IT\u2069)';
      labelDe = '🏫 Berufsschule IT';
    } else if (weekday === 5) {
      type = 'work';
      labelAr = '🏢 دوام شركة + موعد \u2066Berichtsheft\u2069';
      labelDe = '🏢 Betrieb + Berichtsheft-Abgabe';
    }

    return {
      day,
      weekday,
      dayNameAr,
      dayNameDe,
      type,
      isFriday: weekday === 5,
      isWeekend: type === 'weekend',
      labelAr,
      labelDe
    };
  }

  hasUpgrade(id) {
    const c = this.ensure();
    return c.upgrades.includes(id);
  }

  getRankInfo() {
    const c = this.ensure();
    const m = c.monthCount;
    const hasB2Bonus = this.hasUpgrade('deutsch_b2');
    const b2Bonus = hasB2Bonus ? 1.1 : 1.0;

    let stageKey = 'probezeit';
    let titleAr = 'فترة التجربة (Probezeit)';
    let titleDe = 'Probezeit';
    let baseSalary = SALARY_TIERS.probezeit;
    let nextMonthTarget = 3;

    if (m >= 10 && c.xp >= 600) {
      stageKey = 'ihk';
      titleAr = 'خريج IHK معتمد (Fachinformatiker)';
      titleDe = 'IHK-Abschluss (Ausgelernt)';
      baseSalary = SALARY_TIERS.ihk;
      nextMonthTarget = null;
    } else if (m >= 7) {
      stageKey = 'year3';
      titleAr = 'السنة الثالثة (3. Lehrjahr)';
      titleDe = '3. Lehrjahr';
      baseSalary = SALARY_TIERS.year3;
      nextMonthTarget = 10;
    } else if (m >= 4) {
      stageKey = 'year2';
      titleAr = 'السنة الثانية (2. Lehrjahr)';
      titleDe = '2. Lehrjahr';
      baseSalary = SALARY_TIERS.year2;
      nextMonthTarget = 7;
    } else if (m >= 2) {
      stageKey = 'year1';
      titleAr = 'السنة الأولى (1. Lehrjahr)';
      titleDe = '1. Lehrjahr';
      baseSalary = SALARY_TIERS.year1;
      nextMonthTarget = 4;
    }

    const raiseBonus = c.salaryRaiseUnlocked ? 80 : 0;
    const monthlySalary = Math.round(baseSalary * b2Bonus) + raiseBonus;
    return {
      stageKey,
      titleAr,
      titleDe,
      monthCount: m,
      baseSalary,
      hasB2Bonus,
      monthlySalary,
      nextMonthTarget,
      trust: c.trust,
      warnings: c.warnings,
      xp: c.xp
    };
  }

  getMonthlyBillSummary() {
    const rank = this.getRankInfo();
    const day = Number(gameState.state.time?.day) || 1;
    const dayInCycle = ((day - 1) % CYCLE_DAYS) + 1;
    const daysUntilPayday = CYCLE_DAYS - dayInCycle + 1;

    const rent = isFeatureEnabled('dynamicEconomyPulseSystem')
      ? dynamicEconomyPulseSystem.getCurrentCycleRent()
      : 420;
    const ticket = 49;
    const utilities = isFeatureEnabled('dynamicEconomyPulseSystem')
      ? Math.round(55 * dynamicEconomyPulseSystem.getPriceMultiplier('utilities') * 100) / 100
      : 55;
    const gez = 18.36;
    const totalBills = Math.round((rent + ticket + utilities + gez) * 100) / 100;
    const net = Math.round((rank.monthlySalary - totalBills) * 100) / 100;
    const ecoBills = Array.isArray(gameState.state.economy?.bills) ? gameState.state.economy.bills : [];
    const overdueBills = Math.round(
      ecoBills
        .filter((b) => b && b.status !== 'paid' && (b.status === 'mahnung1' || b.status === 'mahnung2' || b.status === 'abmahnung'))
        .reduce((sum, b) => sum + (Number(b.amount) || 0) + (Number(b.lateFee) || 0), 0) * 100
    ) / 100;

    return {
      salary: rank.monthlySalary,
      rent,
      ticket,
      utilities,
      gez,
      totalBills,
      net,
      daysUntilPayday,
      overdueBills
    };
  }

  addTransaction(title, amount) {
    const c = this.ensure();
    const day = Number(gameState.state.time?.day) || 1;
    c.transactions.unshift({
      day,
      title,
      amount: Math.round(amount * 100) / 100
    });
    if (c.transactions.length > 16) c.transactions.length = 16;
  }

  pushMessage(msg) {
    const c = this.ensure();
    const day = Number(gameState.state.time?.day) || 1;
    c.messages.unshift({
      id: `m_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      day,
      answered: false,
      ...msg
    });
    if (c.messages.length > 20) c.messages.length = 20;
    eventBus.emit('phone:badge');
  }

  getUnreadCount() {
    const c = this.ensure();
    const unreadMsgs = c.messages.filter((m) => !m.answered).length;
    const week = this.getCurrentWeek();
    const reportDue = c.berichtsheftWeek < week ? 1 : 0;
    const ecoBills = Array.isArray(gameState.state.economy?.bills) ? gameState.state.economy.bills : [];
    const overdue = ecoBills.some((b) => b && b.status !== 'paid' && (b.status === 'mahnung1' || b.status === 'mahnung2' || b.status === 'abmahnung')) ? 1 : 0;
    return unreadMsgs + reportDue + overdue;
  }

  isBerichtsheftDoneThisWeek() {
    const c = this.ensure();
    return c.berichtsheftWeek >= this.getCurrentWeek();
  }

  submitBerichtsheft() {
    const c = this.ensure();
    const week = this.getCurrentWeek();
    if (c.berichtsheftWeek >= week) {
      return { ok: false, msg: '✅ سلّمت دفتر التقارير (Berichtsheft) لهذا الأسبوع بالفعل!' };
    }

    const needs = gameState.state.player?.needs;
    if (needs && (needs.energy ?? 80) < 15) {
      return { ok: false, msg: '😴 طاقتك منخفضة جداً للكتابة — ارتح أو اشرب قهوة أولاً.' };
    }

    const bonusXp = this.hasUpgrade('dual_monitor') ? 6 : 0;
    const totalXp = 18 + bonusXp;
    c.berichtsheftWeek = week;
    c.trust = Math.min(100, c.trust + 6);
    c.xp += totalXp;
    if (gameState.state.meta) gameState.state.meta.ausbildungXp = c.xp;

    if (needs) {
      needs.energy = Math.max(5, (needs.energy ?? 80) - 10);
      needs.focus = Math.max(10, (needs.focus ?? 70) - 6);
      needs.mood = Math.min(100, (needs.mood ?? 75) + 5);
    }

    eventBus.emit('career:berichtsheftSubmitted', { week });
    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');
    return {
      ok: true,
      msg: `📝 تم تسليم Berichtsheft للأسبوع! (+6 ثقة الشركة · +${totalXp} XP${bonusXp ? ' شاملة مكافأة Dual Monitor' : ''})`
    };
  }

  doFreelanceGig() {
    const c = this.ensure();
    const day = Number(gameState.state.time?.day) || 1;
    const sched = this.getTodaySchedule();

    if (!this.hasUpgrade('thinkpad') && !sched.isWeekend) {
      return { ok: false, msg: '💻 مشاريع الـ Freelance متاحة بعطلة نهاية الأسبوع أو بعد شراء ThinkPad.' };
    }
    if (c.lastFreelanceDay === day) {
      return { ok: false, msg: '⏳ أنجزت مشروعاً جانبياً اليوم بالفعل — جرب غداً!' };
    }

    const needs = gameState.state.player?.needs;
    if (needs && ((needs.energy ?? 80) < 28 || (needs.focus ?? 70) < 22)) {
      return { ok: false, msg: '😴 تحتاج طاقة وتركيز أعلى لإنجاز مشروع برمجي.' };
    }

    const basePay = this.hasUpgrade('thinkpad') ? 54 : 38;
    const cappedMult = isFeatureEnabled('dynamicEconomyPulseSystem')
      ? Math.min(1.25, Math.max(0.8, Number(dynamicEconomyPulseSystem.getFreelanceRateMultiplier()) || 1.0))
      : 1.0;
    const pay = Math.round(basePay * cappedMult);
    const xp = this.hasUpgrade('thinkpad') ? 28 : 16;

    const meta = (gameState.state.meta = gameState.state.meta || {});
    if (sched.weekday === 0) {
      meta.sundayHeavyHustleDay = day;
    }

    c.lastFreelanceDay = day;
    c.xp += xp;
    if (meta) meta.ausbildungXp = c.xp;
    gameState.state.player.money = Math.round(((gameState.state.player.money || 0) + pay) * 100) / 100;
    this.addTransaction('💻 مشروع برمجي جانبي (Freelance)', pay);

    if (needs) {
      needs.energy = Math.max(5, (needs.energy ?? 80) - 24);
      needs.focus = Math.max(10, (needs.focus ?? 70) - 18);
      needs.stress = Math.min(100, (needs.stress ?? 15) + 10);
      needs.mood = Math.min(100, (needs.mood ?? 75) + 4);
    }
    timeSystem.advanceMinutes(90);

    eventBus.emit('career:freelanceCompleted', { pay, xp, mult: cappedMult });
    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');
    return { ok: true, pay, xp, mult: cappedMult, msg: `💻 أنجزت المهمة الجانبية! (+${pay} € · +${xp} XP)` };
  }

  buyUpgrade(id) {
    const c = this.ensure();
    const item = UPGRADES_CATALOG.find((u) => u.id === id);
    if (!item) return { ok: false, msg: 'العنصر غير موجود' };
    if (c.upgrades.includes(id)) return { ok: false, msg: 'تم الشراء بالفعل' };
    if (item.requires && !c.upgrades.includes(item.requires)) {
      return { ok: false, msg: '🔒 تحتاج شراء شهادة السواقة أولاً!' };
    }

    const p = gameState.state.player;
    if ((p.money || 0) < item.price) {
      return { ok: false, msg: `💸 رصيدك لا يكفي (تحتاج ${item.price} €)` };
    }

    p.money = Math.round((p.money - item.price) * 100) / 100;
    c.upgrades.push(id);
    this.addTransaction(`${item.icon} ${item.nameAr}`, -item.price);

    if (id === 'deutsch_b2') {
      c.trust = Math.min(100, c.trust + 12);
    }
    if (id === 'driver_license' && p.needs) {
      p.needs.mood = Math.min(100, (p.needs.mood ?? 75) + 25);
    }
    if (id === 'first_car' && p.needs) {
      p.needs.mood = 100;
      p.needs.stress = Math.max(0, (p.needs.stress ?? 20) - 30);
    }

    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');
    return { ok: true, msg: `🎉 مبروك! اشتريت ${item.nameAr}` };
  }

  payOverdueBills() {
    const ecoBills = Array.isArray(gameState.state.economy?.bills) ? gameState.state.economy.bills : [];
    const overdueCount = ecoBills.filter(
      (b) => b && b.status !== 'paid' && (b.status === 'mahnung1' || b.status === 'mahnung2' || b.status === 'abmahnung')
    ).length;
    if (overdueCount <= 0) return { ok: false, msg: 'لا توجد فواتير متأخرة' };
    return { ok: false, msg: '🏦 لتسديد الفواتير المتأخرة، استخدم التحويل البنكي SEPA من تطبيق Sparkasse.' };
  }

  _addPfandBottles(qty) {
    const p = gameState.state.player;
    if (!p || !qty) return;
    if (!Array.isArray(p.inventory)) p.inventory = [];
    const existing = p.inventory.find((it) => it.id === 'bottle' || it.id === 'pfand_bottle');
    if (existing) {
      existing.qty += qty;
    } else {
      p.inventory.push({ id: 'bottle', icon: '🍾', name: 'قنينة فارغة', nameDe: 'Leergut', qty });
    }
  }

  answerMessage(msgId, choiceIdx) {
    const c = this.ensure();
    const msg = c.messages.find((m) => m.id === msgId);
    const ch = msg?.choices?.[choiceIdx];
    if (!msg || !ch || msg.answered) return null;

    const p = gameState.state.player;
    const curMoney = Number(p.money) || 0;

    // Protect player from selecting an unaffordable optional expense
    if (ch.money && ch.money < 0 && !ch.allowDebt && curMoney < Math.abs(ch.money)) {
      eventBus.emit('ui:toast', `💸 رصيدك لا يكفي لهذا الخيار (تحتاج ${Math.abs(ch.money)} €)`);
      return null;
    }

    msg.answered = true;

    if (ch.money) {
      p.money = Math.round((curMoney + ch.money) * 100) / 100;
      this.addTransaction(msg.from, ch.money);
    }
    if (ch.addOverdue) {
      eventBus.emit('economy:deferBill', {
        amount: ch.addOverdue,
        category: ch.overdueCategory || 'other',
        titleAr: msg.from,
        titleDe: msg.from
      });
    }
    if (ch.trust) {
      c.trust = Math.max(0, Math.min(100, c.trust + ch.trust));
    }
    if (ch.xp) {
      c.xp += ch.xp;
      if (gameState.state.meta) gameState.state.meta.ausbildungXp = c.xp;
    }
    if (ch.addPfand) {
      this._addPfandBottles(ch.addPfand);
    }
    if (ch.addMeals) {
      p.fridgeMeals = (Number(p.fridgeMeals) || 0) + ch.addMeals;
    }
    if (ch.excuseToday) {
      const today = Number(gameState.state.time?.day) || 1;
      const meta = (gameState.state.meta = gameState.state.meta || {});
      meta.workedDay = today;
      meta.excusedDay = today;
    }

    if (ch.debtDelta && isFeatureEnabled('innerLifeSystem')) {
      if (ch.debtDelta > 0) innerLifeSystem.addCognitiveDebt(ch.debtDelta, `msg_${msg.id}`);
      else innerLifeSystem.relieveCognitiveDebt(Math.abs(ch.debtDelta), `msg_${msg.id}`);
    }
    if (ch.socialActorId && (ch.socialTrustDelta || ch.socialClosenessDelta) && isFeatureEnabled('socialGraphSystem')) {
      socialGraphSystem.adjustAxes?.(
        ch.socialActorId,
        {
          trust: ch.socialTrustDelta || 0,
          closeness: ch.socialClosenessDelta || 0
        },
        ch.socialMood || null
      );
    }

    if (p.needs) {
      const clamp = (val, delta) => Math.max(0, Math.min(100, (val ?? 70) + delta));
      if (ch.mood) p.needs.mood = clamp(p.needs.mood, ch.mood);
      if (ch.energy) p.needs.energy = clamp(p.needs.energy, ch.energy);
      if (ch.hunger) p.needs.hunger = clamp(p.needs.hunger, ch.hunger);
      if (ch.stress) p.needs.stress = clamp(p.needs.stress, ch.stress);
      if (ch.focus) p.needs.focus = clamp(p.needs.focus, ch.focus);
      if (ch.hygiene) p.needs.hygiene = clamp(p.needs.hygiene, ch.hygiene);
    }

    if (ch.advanceMins) {
      timeSystem.advanceMinutes(ch.advanceMins);
    }

    if (ch.resultText) {
      msg.outcome = ch.resultText;
      setTimeout(() => eventBus.emit('ui:toast', ch.resultText), 60);
    }

    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');
    return ch;
  }

  recordShiftResult({ destination, score, baseMoney, baseXp }) {
    const c = this.ensure();
    const day = Number(gameState.state.time?.day) || 1;
    const isWork = destination === 'work';

    let xpMult = 1.0;
    if (this.hasUpgrade('dual_monitor')) xpMult += 0.2;
    if (this.hasUpgrade('thinkpad')) xpMult += 0.35;

    const earnedXp = Math.round(baseXp * xpMult);
    const earnedMoney = Math.round(baseMoney);
    const trustDelta = score === 3 ? 6 : score === 2 ? 3 : -4;

    c.xp += earnedXp;
    c.trust = Math.max(0, Math.min(100, c.trust + trustDelta));
    c.totalShifts += 1;

    const meta = (gameState.state.meta = gameState.state.meta || {});
    meta.ausbildungXp = c.xp;
    meta.workedDay = day;

    const p = gameState.state.player;
    p.money = Math.round(((p.money || 0) + earnedMoney) * 100) / 100;

    const label = isWork ? '🏢 بدل دوام TechNova IT' : '🏫 مكافأة حصة Berufsschule';
    this.addTransaction(label, earnedMoney);

    const fatigueFactor = this.hasUpgrade('espresso') ? 0.75 : 1.0;
    const needs = p.needs;
    if (needs) {
      const stressDelta = score === 3 ? 6 : 15;
      needs.energy = Math.max(8, (needs.energy ?? 80) - Math.round(32 * fatigueFactor));
      needs.hunger = Math.max(10, (needs.hunger ?? 75) - 24);
      needs.stress = Math.min(100, (needs.stress ?? 15) + Math.round(stressDelta * fatigueFactor));
      needs.focus = Math.max(15, (needs.focus ?? 70) - Math.round(18 * fatigueFactor));
      needs.mood = Math.min(100, Math.max(20, (needs.mood ?? 75) + (score >= 2 ? 8 : -5)));
    }

    eventBus.emit('career:shiftCompleted', { destination, score, earnedMoney, earnedXp, trustDelta });
    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');
    return { earnedMoney, earnedXp, trustDelta, xpMult };
  }

  _handleDayRollover(prevDay, newDay, dayRoll) {
    const c = this.ensure();
    const p = gameState.state.player;
    const meta = (gameState.state.meta = gameState.state.meta || {});

    const steps = Math.max(1, Math.min(7, Number(dayRoll) || 1));
    for (let i = 0; i < steps; i++) {
      const finishedDay = prevDay + i;
      const sched = this.getTodaySchedule(finishedDay);

      // 1. Check skipped mandatory workday/school
      if (!sched.isWeekend && meta.workedDay !== finishedDay) {
        c.trust = Math.max(0, c.trust - 7);
        eventBus.emit('career:shiftSkipped', { day: finishedDay, dayNameAr: sched.dayNameAr });
        this.pushMessage({
          from: '🏢 Herr Schneider (TechNova IT)',
          text: `غياب غير مبرّر يوم ${sched.dayNameAr}! الالتزام بالدوام ضروري لتجاوز فترة التجربة.`,
          choices: [
            {
              label: 'أعتذر، لن يتكرر (+2 ثقة)',
              trust: 2,
              mood: -4,
              money: 0,
              resultText: '📩 Herr Schneider قبل اعتذارك — انتبه للأيام الجاية!'
            },
            {
              label: 'كنت مريضاً ونسيت أبعث الـ AU',
              trust: 0,
              mood: -2,
              money: 0,
              resultText: '📌 تذكير: المرة الجاية ابعت إجازة مرضية من الهاتف قبل الدوام.'
            }
          ]
        });
        if (c.trust <= 30 && c.warnings < 3) {
          c.warnings += 1;
          eventBus.emit('ui:toast', `⚠️ تلقّيت إنذاراً رسمياً (Abmahnung ${c.warnings}/3)!`);
        }
      }

      // 2. Check Friday Berichtsheft deadline
      const finishedWeek = this.getCurrentWeek(finishedDay);
      if (sched.isFriday && c.berichtsheftWeek < finishedWeek) {
        c.trust = Math.max(0, c.trust - 9);
        this.pushMessage({
          from: '📝 Herr Schneider (Berichtsheft)',
          text: 'انتهى يوم الجمعة ولم يصلني تقرير الـ Berichtsheft الأسبوعي! افتح الهاتف وسلّمه بانتظام.',
          choices: [
            {
              label: 'سألتزم به الأسبوع القادم (-4 مزاج)',
              trust: 1,
              mood: -4,
              money: 0,
              resultText: '📝 سجّلت تذكير لنفسك لتسليم التقرير مبكراً.'
            }
          ]
        });
      }

      // 3. Monthly Payday every CYCLE_DAYS (bills are issued & paid solely via GermanEconomySystem / Sparkasse SEPA)
      if (finishedDay % CYCLE_DAYS === 0) {
        const bills = this.getMonthlyBillSummary();
        p.money = Math.round(((p.money || 0) + bills.salary) * 100) / 100;
        this.addTransaction(`💶 راتب الشهر ${c.monthCount} (Ausbildungsvergütung)`, bills.salary);

        this.pushMessage({
          from: '💶 TechNova IT (Gehalt)',
          text: `تم تحويل راتبك الشهري (+${bills.salary} €)! تفقّد تطبيق Sparkasse لتسديد فواتير الدورة عبر SEPA (الإيجار + الكهرباء + التذكرة + GEZ = ${bills.totalBills.toFixed(2)} €).`,
          choices: [
            {
              label: 'ممتاز! (+6 مزاج)',
              trust: 0,
              mood: 6,
              money: 0,
              resultText: `💶 تم إيداع راتبك (+${bills.salary} €) — سدّد الفواتير من Sparkasse.`
            }
          ]
        });

        c.monthCount += 1;
        if (c.monthCount === 2) {
          if (c.trust >= 50) {
            this.pushMessage({
              from: '🎉 Herr Schneider (Probezeit)',
              text: 'مبروك! أداؤك ممتاز وتجاوزت فترة التجربة بنجاح — أهلاً بك رسمياً في السنة الأولى!',
              choices: [
                {
                  label: 'شكراً جزيلاً! (+12 مزاج · +50 € مكافأة)',
                  trust: 5,
                  mood: 12,
                  money: 50,
                  resultText: '🎓 مبروك تجاوز الـ Probezeit ونزلت مكافأة +50 €!'
                }
              ]
            });
          } else {
            c.warnings = Math.min(3, c.warnings + 1);
            this.pushMessage({
              from: '⚠️ Herr Schneider (Probezeit)',
              text: 'ثقة الشركة بك منخفضة بنهاية فترة التجربة! حسّن التزامك ودفتر التقارير حتى لا تخسر التدريب.',
              choices: [
                {
                  label: 'سأثبت نفسي هذا الشهر',
                  trust: 3,
                  mood: -5,
                  money: 0,
                  resultText: '💪 بداية جديدة — التزم بالدوام والـ Berichtsheft!'
                }
              ]
            });
          }
        }
      }
    }

    // 4. Generate 1–2 fresh contextual German daily life events for the new morning!
    const today = this.getTodaySchedule(newDay);
    const freshEvents = dailyEventsSystem.generateForDay({
      day: newDay,
      sched: today,
      state: gameState.state,
      career: c,
      hasUpgrade: (id) => this.hasUpgrade(id)
    });
    freshEvents.forEach((ev) => this.pushMessage(ev));

    // Refresh daily routine tasks for the new morning
    meta.dailyTasks = {
      wake: true,
      shower: false,
      breakfast: false,
      work: false,
      dinner: false,
      sleep: false
    };

    // Sync progressive phone tab unlocks cleanly on Day 2 (Sparkasse) & Day 3+ (Career + Compass)
    this.syncPhoneTabUnlocks(newDay, { silent: false });

    const evHint = freshEvents.length ? ' · 📩 رسالة جديدة!' : '';
    eventBus.emit('ui:toast', `📅 ${today.dayNameAr} (اليوم ${newDay}) — ${today.labelAr}${evHint}`);
    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');
  }

  getDay1Objective() {
    const meta = gameState.state?.meta || {};
    const day = Math.max(1, Math.floor(Number(gameState.state?.time?.day) || 1));
    if (day !== 1) return null;
    if (meta.workedDay === 1) {
      return 'أحسنت بأول دوام! تفقّد هاتفك أو ارتح باكراً قبل 23:30.';
    }
    return 'هدف اليوم 1: خذ قهوة أو تفقّد البريد، وانطلق لأول دوام في TechNova IT!';
  }

  syncPhoneTabUnlocks(dayOverride = null, { silent = false } = {}) {
    const meta = (gameState.state.meta = gameState.state.meta || {});
    const day = Number.isFinite(Number(dayOverride))
      ? Math.max(1, Math.floor(Number(dayOverride)))
      : Math.max(1, Math.floor(Number(gameState.state?.time?.day) || 1));

    const prev = new Set(
      Array.isArray(meta.unlockedPhoneTabs)
        ? meta.unlockedPhoneTabs.filter((t) => ALL_PHONE_TABS.includes(t))
        : []
    );
    const minForDay = computeUnlockedPhoneTabsForDay(day);
    const newlyUnlocked = [];
    for (let i = 0; i < minForDay.length; i++) {
      const id = minForDay[i];
      if (!prev.has(id)) {
        prev.add(id);
        newlyUnlocked.push(id);
      }
    }
    meta.unlockedPhoneTabs = Array.from(prev);

    if (!silent && newlyUnlocked.length > 0) {
      playSuccess();
      if (newlyUnlocked.includes('budget') && day === 2) {
        spawnFloatingPop('🏦 تم فتح Sparkasse!', { tone: 'gold', y: 98 });
        eventBus.emit('ui:toast', '🏦 اليوم 2: تم فتح تطبيق Sparkasse لمتابعة الفواتير وSCHUFA!');
      } else if (newlyUnlocked.includes('career') || newlyUnlocked.includes('compass')) {
        spawnFloatingPop('📱 انفتحت كل تطبيقات الهاتف!', { tone: 'ok', y: 98 });
        eventBus.emit(
          'ui:toast',
          isFeatureEnabled('lifeCompassSystem')
            ? '🎉 اليوم 3: تم فتح المسار المهني وبوصلة الحياة بالكامل!'
            : '🎉 اليوم 3: تم فتح تطبيق المسار المهني (Ausbildung) بالكامل!'
        );
      }
      eventBus.emit('phone:tabUnlocked', { day, newlyUnlocked, all: meta.unlockedPhoneTabs });
    }
    return meta.unlockedPhoneTabs;
  }

  doSundayTeaRitual() {
    const day = Math.max(1, Math.floor(Number(gameState.state?.time?.day) || 1));
    if (timeSystem.getDayOfWeek(day) !== 0) {
      return { ok: false, msg: '🌿 طقس الشاي الهادئ مخصص ليوم الأحد (Ruhetag).' };
    }
    const meta = (gameState.state.meta = gameState.state.meta || {});
    if (Number(meta.sundayTeaDay) === day) {
      return { ok: false, msg: '☕ استمتعت بطقس شاي الأحد اليوم بالفعل!' };
    }
    meta.sundayTeaDay = day;
    const p = gameState.state.player;
    if (p?.needs) {
      p.needs.mood = Math.min(100, (Number(p.needs.mood) || 75) + 12);
      p.needs.stress = Math.max(0, (Number(p.needs.stress) || 15) - 14);
      p.needs.energy = Math.min(100, (Number(p.needs.energy) || 80) + 10);
    }
    if (isFeatureEnabled('innerLifeSystem')) {
      innerLifeSystem.relieveCognitiveDebt(10, 'sunday_tea');
    }
    timeSystem.advanceMinutes(35);
    playSuccess();
    spawnFloatingPop('☕ راحة أحد · -10 إرهاق', { tone: 'ok', y: 98 });
    eventBus.emit('hud:refresh');
    eventBus.emit('ui:toast', '☕ لحظة شاي هادئة بيوم الأحد (Ruhetag): +12 مزاج · -10 إرهاق ذهني!');
    return { ok: true, msg: '☕ لحظة شاي هادئة بيوم الأحد (+12 مزاج · -10 إرهاق)' };
  }

  _buildMidDayMicroEvent(day, hour) {
    const weather = String(gameState.state?.meta?.currentWeather || 'clear').toLowerCase();
    const isRainy = weather === 'rainy' || weather === 'storm' || weather === 'snow';
    const slot = day % 4;
    if (slot === 0) {
      return {
        id: `mid_mama_${day}`,
        from: '❤️ Mama (مراسلة سريعة)',
        text: 'مرحباً حبيبي، كيف ماشي نهارك؟ لا تنسَ تشرب مي وتاكل لقمة دافئة.',
        choices: [
          { label: 'الحمد لله تمام يا أمي (+6 مزاج · -4 إرهاق)', mood: 6, debtDelta: -4, stress: -4, resultText: '❤️ صوت/رسالة أمك خفّفت ضغط النهار!' },
          { label: 'شوي مشغول، بحكيكِ المسا (+2 مزاج)', mood: 2, resultText: '❤️ الله يوفقك ويحميك يا رب.' }
        ]
      };
    }
    if (slot === 1) {
      return {
        id: `mid_doener_tip_${day}`,
        from: '🥙 Usta Mehmet (Döner)',
        text: 'زبون عندي بدو تظبيط سريع لطابعة/راوتر آخر الشارع — لو فاضي بتطلعلك لقمة وحصة حلوة.',
        choices: [
          { label: 'مساعدة سريعة (+18 € · +6 XP)', money: 18, xp: 6, debtDelta: 3, mood: 4, resultText: '🛠️ زبّطت الراوتر وUsta Mehmet حيّاك (+18 €)!' },
          { label: 'مشكور، نهارك سعيد', mood: 1, resultText: '🥙 "Kein Problem يا بطل، موفق!"' }
        ]
      };
    }
    if (slot === 2) {
      return {
        id: `mid_lukas_weather_${day}`,
        from: '💻 Lukas (استراحة ظهر)',
        text: isRainy
          ? 'شو هالمطر/البرد ببرلين اليوم! نصيحة خذ قهوة ساخنة وكمّل بهدوء.'
          : 'الجو اليوم حلو كتير بعد الظهر — مشي 10 دقايق بيفرفش الراس بعد الدوام.',
        choices: [
          { label: 'فكرة ممتازة! استراحة خفيفة (+6 مزاج · -5 إرهاق)', mood: 6, debtDelta: -5, stress: -5, socialActorId: 'lukas', socialClosenessDelta: 4, resultText: '☕ استراحة سريعة رجّعتلك تركيزك!' },
          { label: 'بدي كمّل شغلي هلق', mood: 0, resultText: '👍 Lukas: "بالتوفيق!"' }
        ]
      };
    }
    return {
      id: `mid_neighbor_${day}`,
      from: '🏡 Frau Müller (مدخل Nr. 14)',
      text: 'نهارك سعيد! لو شفت طرد صغير عند الباب خلي بالك عليه لالمسا، ومشكور سلفاً.',
      choices: [
        { label: 'أكيد من عيوني (+5 مزاج · -3 توتر)', mood: 5, stress: -3, resultText: '🏡 الابتسامة مع الجيران بتخلّي الحي أدفأ.' },
        { label: 'رح انتبه لو مرّيت من هناك', mood: 1, resultText: '👍 Frau Müller: "Vielen Dank!"' }
      ]
    };
  }

  checkMidDayAndDailyBeats(payload = {}) {
    const t = gameState.state?.time || {};
    const day = Number.isFinite(Number(payload.day)) ? Math.max(1, Math.floor(Number(payload.day))) : Math.max(1, Math.floor(Number(t.day) || 1));
    const hour = Number.isFinite(Number(payload.hour))
      ? Number(payload.hour) + (Number(payload.minute) || 0) / 60
      : (Number.isFinite(Number(t.hour)) ? Number(t.hour) + (Number(t.minute) || 0) / 60 : timeSystem.getNormalizedDayTime() * 24);
    const meta = (gameState.state.meta = gameState.state.meta || {});
    const dow = timeSystem.getDayOfWeek(day);
    const triggered = [];

    // 1. Day 1 staggered morning/afternoon texts (never dump all 3 at 07:00!)
    if (day === 1) {
      if (!meta.day1StaggerSent || typeof meta.day1StaggerSent !== 'object') {
        meta.day1StaggerSent = { mama: false, lukas: false };
      }
      if (!meta.day1StaggerSent.mama && hour >= 10) {
        meta.day1StaggerSent.mama = true;
        const msg = getDay1StaggeredMessage('mama');
        if (msg) {
          this.pushMessage(msg);
          playSuccess();
          spawnFloatingPop('💌 رسالة من Mama', { tone: 'info', y: 100 });
          eventBus.emit('ui:toast', '💌 وصلت رسالة دافئة من Mama!');
          triggered.push('day1_mama');
        }
      }
      if (!meta.day1StaggerSent.lukas && hour >= 14) {
        meta.day1StaggerSent.lukas = true;
        const msg = getDay1StaggeredMessage('lukas');
        if (msg) {
          this.pushMessage(msg);
          playAlert();
          spawnFloatingPop('💻 رسالة من Lukas', { tone: 'info', y: 100 });
          eventBus.emit('ui:toast', '💻 Lukas بعتلك رسالة بعد الظهر!');
          triggered.push('day1_lukas');
        }
      }
      return triggered;
    }

    // 2. Sunday Ruhetag: Warm Mama long call (09:00+)
    if (dow === 0 && hour >= 9 && Number(meta.sundayCallDay) !== day) {
      meta.sundayCallDay = day;
      this.pushMessage({
        id: `sun_mama_call_${day}`,
        from: '🌿❤️ Mama (اتصال الأحد)',
        text: 'أحد هادئ يا ابني! شو رأيك باتصال طويل عالراحة اليوم بدل ضغط الشغل؟',
        choices: [
          {
            label: '☕ اتصال طويل مع Mama (+18 مزاج · -14 إرهاق ذهن)',
            mood: 18,
            stress: -12,
            debtDelta: -14,
            advanceMins: 40,
            resultText: '❤️ مكالمة الأحد الدافئة خفّفت الغربة تماماً!'
          },
          {
            label: '🍵 رسالة صوتية + كوب شاي هادئ (+10 مزاج · -10 إرهاق)',
            mood: 10,
            stress: -10,
            debtDelta: -10,
            advanceMins: 20,
            resultText: '🌿 صباح أحد لطيف ومريح للأعصاب.'
          }
        ]
      });
      playSuccess();
      spawnFloatingPop('🌿 اتصال أحد من Mama', { tone: 'ok', y: 100 });
      eventBus.emit('ui:toast', '🌿 الأحد الهادئ (Ruhetag): اتصال خاص من Mama في هاتفك!');
      triggered.push('sunday_mama_call');
      return triggered;
    }

    // 3. Friday TGIF Emotional Shift: Lukas Friday evening invite (17:00+)
    if (dow === 5 && hour >= 17 && Number(meta.fridayInviteDay) !== day) {
      meta.fridayInviteDay = day;
      this.pushMessage({
        id: `fri_lukas_${day}`,
        from: '🎉 Lukas (ليلة الجمعة!)',
        text: 'Feierabend يا بطل! الشباب طالعين نغيّر جو بعد تعب الأسبوع — تجي معنا؟',
        choices: [
          {
            label: '🍻 طلعة الجمعة مع الأصدقاء (-16 € · +18 مزاج · -18 إرهاق · +ثقة Lukas)',
            money: -16,
            mood: 18,
            stress: -16,
            debtDelta: -18,
            socialActorId: 'lukas',
            socialTrustDelta: 6,
            socialClosenessDelta: 8,
            advanceMins: 60,
            resultText: '🎉 سهرة جمعة رهيبة فرّغت تعب الأسبوع كله!'
          },
          {
            label: '💻 رح كمّل شغل/توفير بالبيت (+10 توتر · +6 إرهاق · FOMO)',
            mood: -6,
            stress: 10,
            debtDelta: 6,
            resultText: '😔 بقيت لحالك توفر — بس حاسس بضغط الوحدة شوي.'
          }
        ]
      });
      playSuccess();
      spawnFloatingPop('🎉 دعوة جمعة من Lukas!', { tone: 'gold', y: 100 });
      eventBus.emit('ui:toast', '🎉 TGIF! Lukas عزمك على سهرة الجمعة — افتح الهاتف!');
      triggered.push('friday_lukas_invite');
      return triggered;
    }

    // 4. Mid-Day / Afternoon micro-interruption (once per day, 13:00-19:00, day >= 2)
    if (day >= 2 && hour >= 13 && hour < 19 && Number(meta.midDayEventDay) !== day) {
      meta.midDayEventDay = day;
      const micro = this._buildMidDayMicroEvent(day, hour);
      this.pushMessage(micro);
      playAlert();
      spawnFloatingPop('💬 نبض منتصف اليوم', { tone: 'info', y: 100 });
      eventBus.emit('ui:toast', `💬 ${micro.from}: رسالة سريعة!`);
      triggered.push(micro.id);
    }

    return triggered;
  }
}

export const ausbildungSystem = new AusbildungSystem();
