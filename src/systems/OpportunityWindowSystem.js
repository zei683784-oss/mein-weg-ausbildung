import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { seasonAndCalendarSystem } from './SeasonAndCalendarSystem.js';
import { lifeCompassSystem } from './LifeCompassSystem.js';
import { socialGraphSystem } from './SocialGraphSystem.js';
import { worldMemorySystem } from './WorldMemorySystem.js';
import { innerLifeSystem } from './InnerLifeSystem.js';

/* ============================================================================
 * OpportunityWindowSystem.js
 * Phase 2B: Ephemeral Opportunity Windows (Real FOMO & Opportunity Cost)
 *  - Spawns 1–2 grounded, time-limited opportunities every ~2 days.
 *  - Tailored to active LifeCompass aspirations, SocialGraph bonds, and season.
 *  - Opportunities genuinely expire after 1–2 days if missed.
 *  - Accepting a time-heavy opportunity can expire a conflicting same-day window.
 *  - Strictly event-driven; zero per-frame allocations.
 * ============================================================================ */

const MAX_ACTIVE_OPPORTUNITIES = 3;
const MAX_HISTORY_ITEMS = 24;

export function createDefaultOpportunitiesState() {
  return {
    active: [],
    history: [],
    lastSpawnDay: 0,
    seq: 1
  };
}

function getSocialInviteCopy(season, actorId) {
  const isLukas = actorId === 'lukas';
  const name = isLukas ? 'Lukas' : 'Anna';
  if (season === 'winter') {
    return {
      titleAr: `جولة مسائية في Weihnachtsmarkt مع ${name}`,
      titleDe: `Weihnachtsmarkt-Spaziergang mit ${name}`,
      descAr: `دعوة عفوية دافئة رغم البرد — تخفف الإرهاق وتقرّبك من ${name}.`
    };
  }
  if (season === 'summer') {
    return {
      titleAr: `جلسة غروب ومشروب بارد مع ${name}`,
      titleDe: `Sommerabend-Treffen mit ${name}`,
      descAr: `لحظة صيفية قصيرة خارج الروتين — تصفّي ذهنك وتعمّق الصداقة.`
    };
  }
  if (season === 'autumn') {
    return {
      titleAr: `قهوة خريفية ودردشة صريحة مع ${name}`,
      titleDe: `Herbstkaffee mit ${name}`,
      descAr: `مطر خفيف وقهوة دافئة — فرصة حقيقية للراحة والتفضفضة.`
    };
  }
  return {
    titleAr: `تمشية ربيعية في الحديقة مع ${name}`,
    titleDe: `Frühlingsspaziergang mit ${name}`,
    descAr: `استراحة منعشة بعد الدوام مع ${name} لتجديد الطاقة.`
  };
}

function getSeasonalSpecialTemplate(season, day) {
  if (season === 'winter') {
    return {
      archetype: 'seasonal_special',
      icon: '🎄',
      titleAr: 'مساعدة تقنية سريعة لكشك Weihnachtsmarkt',
      titleDe: 'Kassensystem-Hilfe am Weihnachtsmarkt',
      descAr: 'جهاز الدفع تعطل في البرد! ساعة عمل واحدة مقابل مبلغ جيد ووجبة دافئة.',
      moneyDelta: 45,
      debtDelta: 6,
      stressDelta: 4,
      circle: 'market',
      circleDelta: 5,
      xpDelta: 12,
      timeHeavy: true,
      durationDays: 1,
      conflictGroup: 'same_day_heavy',
      actorId: 'world',
      memAr: 'ساعدت في إصلاح نظام الدفع في Weihnachtsmarkt وسط أجواء الشتاء.',
      memDe: 'Kassensystem am Weihnachtsmarkt im Winter repariert.'
    };
  }
  if (season === 'summer') {
    return {
      archetype: 'seasonal_special',
      icon: '🎶',
      titleAr: 'حضور أمسية Sommerfest في الحي',
      titleDe: 'Sommerfest im Kiez',
      descAr: 'فرصة لا تتكرر هذا الفصل للتعرف على جيران جدد وتفريغ التوتر.',
      moneyDelta: -10,
      debtDelta: -18,
      stressDelta: -16,
      moodDelta: 18,
      circle: 'neighborhood',
      circleDelta: 6,
      xpDelta: 6,
      timeHeavy: false,
      durationDays: 1,
      conflictGroup: '',
      actorId: 'frau_mueller',
      memAr: 'شاركت في أمسية Sommerfest وتعرفت أكثر على أجواء الحي.',
      memDe: 'Sommerfest im Kiez besucht und Nachbarn getroffen.'
    };
  }
  if (season === 'autumn') {
    return {
      archetype: 'seasonal_special',
      icon: '🥧',
      titleAr: 'مساعدة Usta Mehmet في تجهيز طلبات المساء',
      titleDe: 'Abendspitze bei Usta Mehmet',
      descAr: 'موسم الخريف مزدحم — مساعدة سريعة مقابل عشاء ساخن ودفعة لطيفة.',
      moneyDelta: 30,
      debtDelta: -4,
      stressDelta: 2,
      moodDelta: 8,
      circle: 'neighborhood',
      circleDelta: 5,
      xpDelta: 8,
      timeHeavy: true,
      durationDays: 1,
      conflictGroup: 'same_day_heavy',
      actorId: 'usta_mehmet',
      memAr: 'ساعدت Usta Mehmet في ضغط الخريف وكسبت ثقته ووجبة دافئة.',
      memDe: 'Bei Usta Mehmet in der Herbst-Abendspitze ausgeholfen.'
    };
  }
  return {
    archetype: 'seasonal_special',
    icon: '🌸',
    titleAr: 'يوم تطوع خفيف في حديقة Lindenstraße',
    titleDe: 'Frühlingsputz im Nachbarschaftshof',
    descAr: 'تنظيم بسيط مع سكان البناية لاستقبال الربيع — يرفع سمعتك بالحي فوراً.',
    moneyDelta: 0,
    debtDelta: -10,
    stressDelta: -8,
    moodDelta: 12,
    circle: 'neighborhood',
    circleDelta: 7,
    xpDelta: 6,
    timeHeavy: false,
    durationDays: 2,
    conflictGroup: '',
    actorId: 'herr_becker',
    memAr: 'شاركت مع سكان البناية في يوم استقبال الربيع وكسبت احترامهم.',
    memDe: 'Beim Frühlingsputz im Hof der Lindenstraße 14 mitgeholfen.'
  };
}

class OpportunityWindowSystem {
  constructor() {
    this._bound = false;
    this._bindEvents();
  }

  _bindEvents() {
    if (this._bound) return;
    this._bound = true;

    eventBus.on('time:newDay', ({ day }) => {
      this._onNewDay(day);
    });

    eventBus.on('state:loaded', () => {
      this.ensure();
    });

    eventBus.on('state:reset', () => {
      this.ensure();
    });
  }

  ensure() {
    const st = gameState.state;
    const base = createDefaultOpportunitiesState();
    if (!st.opportunities || typeof st.opportunities !== 'object') {
      st.opportunities = base;
    }

    const opp = st.opportunities;
    if (!Array.isArray(opp.active)) opp.active = [];
    if (!Array.isArray(opp.history)) opp.history = [];
    if (!Number.isFinite(Number(opp.lastSpawnDay))) opp.lastSpawnDay = 0;
    if (!Number.isFinite(Number(opp.seq)) || opp.seq < 1) opp.seq = 1;

    // Seed one welcoming day-1 opportunity so the player discovers the feature naturally
    if (!this._seeding && opp.active.length === 0 && opp.history.length === 0 && opp.lastSpawnDay === 0) {
      this._seeding = true;
      try {
        const curDay = Math.max(1, Number(st.time?.day) || 1);
        this.spawnOpportunitiesIfDue(curDay, { force: true, maxToAdd: 2 });
      } finally {
        this._seeding = false;
      }
    }

    return opp;
  }

  getActiveOpportunities() {
    const opp = this.ensure();
    const curDay = Math.max(1, Number(gameState.state.time?.day) || 1);
    return opp.active.filter((item) => item && item.status === 'active' && (item.expiresDay || curDay) >= curDay);
  }

  getHistory(limit = 8) {
    const opp = this.ensure();
    return opp.history.slice(0, Math.max(1, limit));
  }

  getRemainingLabelAr(item) {
    const curDay = Math.max(1, Number(gameState.state.time?.day) || 1);
    const diff = (Number(item?.expiresDay) || curDay) - curDay;
    if (diff <= 0) return '⏳ ينتهي اليوم';
    if (diff === 1) return '⏳ باقي يوم واحد';
    return `⏳ باقي ${diff} أيام`;
  }

  _buildCandidateByArchetype(archetype, day, season, aspirations) {
    const opp = this.ensure();
    const id = `opp_${opp.seq++}_${day}`;

    if (archetype === 'it_rescue') {
      const pay = 55 + ((day * 13) % 36); // €55–€90
      return {
        id,
        archetype: 'it_rescue',
        icon: '💻',
        titleAr: `إنقاذ جهاز/شبكة عاجل (+${pay} €)`,
        titleDe: `Dringender IT-Notfall (+${pay} €)`,
        descAr: 'مكتب صغير قرب المحطة يحتاج حلاً سريعاً اليوم — يرفع سمعتك بالسوق لكنه يستهلك طاقة ذهنية.',
        createdDay: day,
        expiresDay: day, // Same day!
        status: 'active',
        timeHeavy: true,
        conflictGroup: 'same_day_heavy',
        moneyDelta: pay,
        debtDelta: 13,
        stressDelta: 9,
        moodDelta: 2,
        xpDelta: 18,
        circle: 'market',
        circleDelta: 7,
        actorId: 'world',
        memAr: `أنجزت مهمة إنقاذ تقني عاجلة وكسبت ${pay} € وسمعة قوية بالسوق.`,
        memDe: `Dringenden IT-Auftrag erledigt (+${pay} €).`
      };
    }

    if (archetype === 'social_invite') {
      const actorId = (day % 2 === 0) ? 'anna' : 'lukas';
      const copy = getSocialInviteCopy(season, actorId);
      return {
        id,
        archetype: 'social_invite',
        icon: '☕',
        titleAr: copy.titleAr,
        titleDe: copy.titleDe,
        descAr: copy.descAr,
        createdDay: day,
        expiresDay: day + 1,
        status: 'active',
        timeHeavy: false,
        conflictGroup: '',
        moneyDelta: -8,
        debtDelta: -20,
        stressDelta: -16,
        moodDelta: 18,
        xpDelta: 6,
        circle: 'social',
        circleDelta: 8,
        actorId,
        trustDelta: 9,
        closenessDelta: 10,
        memAr: `قبلت دعوة ${actorId === 'lukas' ? 'Lukas' : 'Anna'} وقضيت وقتاً خفيفاً أعاد لك صفاء ذهنك.`,
        memDe: `${copy.titleDe} — tat richtig gut.`
      };
    }

    if (archetype === 'flohmarkt_bargain') {
      const cost = 18;
      return {
        id,
        archetype: 'flohmarkt_bargain',
        icon: '🛍️',
        titleAr: `لقطة Flohmarkt تقنية (-${cost} €)`,
        titleDe: `Flohmarkt-Schnäppchen (-${cost} €)`,
        descAr: 'كتاب ألمانية وتجهيزات مكتبية نظيفة بسعر ممتاز ليوم واحد فقط.',
        createdDay: day,
        expiresDay: day,
        status: 'active',
        timeHeavy: false,
        conflictGroup: '',
        moneyDelta: -cost,
        debtDelta: -5,
        stressDelta: -4,
        moodDelta: 10,
        xpDelta: 16,
        langBonus: 0.04,
        circle: 'market',
        circleDelta: 3,
        actorId: 'world',
        memAr: 'اغتنمت صفقة مميزة من سوق Flohmarkt عززت دراستك ومزاجك.',
        memDe: 'Gutes Technik- & Sprachbuch auf dem Flohmarkt gefunden.'
      };
    }

    if (archetype === 'azubi_meetup') {
      return {
        id,
        archetype: 'azubi_meetup',
        icon: '🗣️',
        titleAr: 'لقاء متدربي Azubi وتمرين ألمانية',
        titleDe: 'Azubi-Sprachmeetup',
        descAr: 'ساعتان مع شباب التدريب المهني — يحسّن لغتك وسمعتك المهنية.',
        createdDay: day,
        expiresDay: day + 1,
        status: 'active',
        timeHeavy: true,
        conflictGroup: 'same_day_heavy',
        moneyDelta: 0,
        debtDelta: 6,
        stressDelta: -4,
        moodDelta: 8,
        xpDelta: 22,
        langBonus: 0.06,
        circle: 'work',
        circleDelta: 6,
        actorId: 'herr_schneider',
        trustDelta: 4,
        memAr: 'شاركت في لقاء Azubi وتدربت على الألمانية المهنية.',
        memDe: 'Am Azubi-Meetup teilgenommen und Deutsch geübt.'
      };
    }

    if (archetype === 'vitamin_b_favor') {
      const candidates = ['herr_becker', 'frau_mueller', 'usta_mehmet'];
      const picked = candidates[day % candidates.length];
      const names = {
        herr_becker: 'Herr Becker',
        frau_mueller: 'Frau Müller',
        usta_mehmet: 'Usta Mehmet'
      };
      const actorName = names[picked] || 'Herr Becker';
      return {
        id,
        archetype: 'vitamin_b_favor',
        icon: '🤝',
        titleAr: `خدمة جيرة / توصية Vitamin B من ${actorName}`,
        titleDe: `Nachbarschaftshilfe & Vitamin B (${actorName})`,
        descAr: `معروف بسيط يفتح لك باب ثقة ومكانة أقوى داخل الحي.`,
        createdDay: day,
        expiresDay: day + 1,
        status: 'active',
        timeHeavy: false,
        conflictGroup: '',
        moneyDelta: picked === 'usta_mehmet' ? 15 : 20,
        debtDelta: 2,
        stressDelta: -5,
        moodDelta: 10,
        xpDelta: 10,
        circle: 'neighborhood',
        circleDelta: 8,
        actorId: picked,
        trustDelta: 8,
        closenessDelta: 6,
        memAr: `قدمت مساعدة بسيطة لـ ${actorName} وكسبت توصية طيبة في الحي.`,
        memDe: `${actorName} geholfen und Vertrauen in der Nachbarschaft gestärkt.`
      };
    }

    // Fallback / seasonal_special
    const spec = getSeasonalSpecialTemplate(season, day);
    return {
      id,
      ...spec,
      createdDay: day,
      expiresDay: day + (spec.durationDays - 1),
      status: 'active'
    };
  }

  _pickArchetypes(day, season, existingActive) {
    const activeTypes = new Set(existingActive.map((o) => o.archetype));
    const aspIds = new Set(lifeCompassSystem.getActiveIds());
    const pool = [];

    // Bias weights softly toward active aspirations
    if (aspIds.has('independent_income') || aspIds.has('stable_finances')) {
      pool.push('it_rescue', 'it_rescue', 'flohmarkt_bargain');
    } else {
      pool.push('it_rescue', 'flohmarkt_bargain');
    }

    if (aspIds.has('ausbildung_mastery')) {
      pool.push('azubi_meetup', 'azubi_meetup');
    } else {
      pool.push('azubi_meetup');
    }

    if (aspIds.has('neighborhood_trust') || aspIds.has('better_apartment')) {
      pool.push('vitamin_b_favor', 'vitamin_b_favor', 'social_invite');
    } else {
      pool.push('vitamin_b_favor', 'social_invite');
    }

    // Seasonal special rises naturally around the middle/festival of the season
    const cal = seasonAndCalendarSystem.getCalendarInfo(day);
    if (cal.activeFestival || cal.dayInSeason === 4 || cal.dayInSeason === 5) {
      pool.push('seasonal_special', 'seasonal_special', 'seasonal_special');
    } else {
      pool.push('seasonal_special');
    }

    const filtered = pool.filter((t) => !activeTypes.has(t));
    if (filtered.length === 0) return [];

    // Deterministic-friendly variety (works cleanly in Node tests too)
    const unique = [];
    for (let i = 0; i < filtered.length; i++) {
      const idx = (day * 3 + i * 5) % filtered.length;
      const t = filtered[idx];
      if (!unique.includes(t)) unique.push(t);
    }
    return unique;
  }

  spawnOpportunitiesIfDue(dayOverride = null, { force = false, maxToAdd = 2 } = {}) {
    const opp = this.ensure();
    const day = Number.isFinite(Number(dayOverride))
      ? Math.max(1, Number(dayOverride))
      : Math.max(1, Number(gameState.state.time?.day) || 1);

    if (!force && opp.lastSpawnDay > 0 && day - opp.lastSpawnDay < 2) {
      return [];
    }

    const active = opp.active.filter((item) => item && item.status === 'active');
    const availableSlots = Math.max(0, MAX_ACTIVE_OPPORTUNITIES - active.length);
    if (availableSlots === 0) return [];

    const season = seasonAndCalendarSystem.getCalendarInfo(day).season;
    const aspIds = lifeCompassSystem.getActiveIds();
    const picks = this._pickArchetypes(day, season, active);
    const toSpawnCount = Math.min(availableSlots, maxToAdd, picks.length);
    const spawned = [];

    for (let i = 0; i < toSpawnCount; i++) {
      const item = this._buildCandidateByArchetype(picks[i], day, season, aspIds);
      opp.active.unshift(item);
      spawned.push(item);
    }

    if (spawned.length > 0) {
      opp.lastSpawnDay = day;
      if (!force) {
        const first = spawned[0];
        eventBus.emit('ui:toast', `⏳ فرصة عابرة جديدة: ${first.icon} ${first.titleAr} (تفقّد البوصلة!)`);
      }
      eventBus.emit('opportunities:spawned', spawned);
      eventBus.emit('phone:badge');
    }

    return spawned;
  }

  acceptOpportunity(id) {
    const opp = this.ensure();
    const idx = opp.active.findIndex((item) => item.id === id && item.status === 'active');
    if (idx < 0) return { ok: false, msg: 'هذه الفرصة لم تعد متاحة' };

    const item = opp.active[idx];
    const p = gameState.state.player;
    const money = Number(p?.money) || 0;
    const cost = Number(item.moneyDelta) || 0;

    if (cost < 0 && money < Math.abs(cost)) {
      return { ok: false, msg: `💸 الرصيد لا يكفي (${Math.abs(cost)} €)` };
    }

    // Apply financial delta
    if (cost !== 0 && p) {
      p.money = Math.round((money + cost) * 100) / 100;
      const c = gameState.state.career;
      if (c && Array.isArray(c.transactions)) {
        c.transactions.unshift({
          day: Number(gameState.state.time?.day) || 1,
          title: `${item.icon} ${item.titleDe}`,
          amount: cost
        });
        if (c.transactions.length > 20) c.transactions.length = 20;
      }
    }

    // Apply needs
    if (p?.needs) {
      if (item.stressDelta) {
        p.needs.stress = Math.max(0, Math.min(100, (Number(p.needs.stress) || 15) + item.stressDelta));
      }
      if (item.moodDelta) {
        p.needs.mood = Math.max(0, Math.min(100, (Number(p.needs.mood) || 75) + item.moodDelta));
      }
    }

    // Apply XP
    if (item.xpDelta && gameState.state.career) {
      gameState.state.career.xp = Math.max(0, (Number(gameState.state.career.xp) || 0) + item.xpDelta);
    }

    // Apply language proficiency bonus
    if (item.langBonus) {
      const il = innerLifeSystem.ensure();
      il.languageProgressBonus = Math.min(0.45, (Number(il.languageProgressBonus) || 0) + item.langBonus);
    }

    // Apply cognitive debt delta
    if (item.debtDelta > 0) {
      innerLifeSystem.addCognitiveDebt(item.debtDelta, `opp_${item.archetype}`);
    } else if (item.debtDelta < 0) {
      innerLifeSystem.relieveCognitiveDebt(Math.abs(item.debtDelta), `opp_${item.archetype}`);
    }

    // Apply reputation circle shift
    if (item.circle && item.circleDelta) {
      worldMemorySystem.shiftCircle(item.circle, item.circleDelta, item.titleDe);
    }

    // Apply social bond shift if tied to an NPC
    if (item.actorId && item.actorId !== 'world' && (item.trustDelta || item.closenessDelta)) {
      const contact = socialGraphSystem.getContactState(item.actorId);
      if (contact) {
        if (item.trustDelta) contact.trust = Math.max(0, Math.min(100, (Number(contact.trust) || 50) + item.trustDelta));
        if (item.closenessDelta) contact.closeness = Math.max(0, Math.min(100, (Number(contact.closeness) || 35) + item.closenessDelta));
      }
    }

    // Record memory
    worldMemorySystem.recordMemory({
      actorId: item.actorId || 'world',
      circle: item.circle || 'social',
      type: 'opportunity',
      day: Number(gameState.state.time?.day) || 1,
      location: 'Berlin',
      sentiment: 'positive',
      weight: item.archetype === 'social_invite' ? 4 : 3,
      summaryAr: item.memAr || item.titleAr,
      summaryDe: item.memDe || item.titleDe,
      tags: ['opportunity', item.archetype],
      dedupeKey: `opp_done_${item.id}`
    });

    // Archive accepted item
    item.status = 'accepted';
    opp.active.splice(idx, 1);
    opp.history.unshift({ ...item, resolvedDay: Number(gameState.state.time?.day) || 1 });

    // Opportunity Cost: accepting a time-heavy opportunity expires conflicting same-day heavy windows
    let expiredConflicts = 0;
    if (item.timeHeavy && item.conflictGroup) {
      for (let i = opp.active.length - 1; i >= 0; i--) {
        const other = opp.active[i];
        if (other.status === 'active' && other.conflictGroup === item.conflictGroup && other.expiresDay <= item.expiresDay) {
          other.status = 'expired';
          opp.history.unshift({ ...other, resolvedDay: Number(gameState.state.time?.day) || 1 });
          opp.active.splice(i, 1);
          expiredConflicts++;
        }
      }
    }

    if (opp.history.length > MAX_HISTORY_ITEMS) opp.history.length = MAX_HISTORY_ITEMS;

    const conflictNote = expiredConflicts > 0 ? ' (انتهت فرصة أخرى متضاربة اليوم)' : '';
    const msg = `✅ ${item.titleAr}${conflictNote}`;
    eventBus.emit('opportunities:accepted', { item, expiredConflicts });
    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');
    return { ok: true, item, expiredConflicts, msg };
  }

  declineOpportunity(id) {
    const opp = this.ensure();
    const idx = opp.active.findIndex((item) => item.id === id && item.status === 'active');
    if (idx < 0) return { ok: false, msg: 'الفرصة غير موجودة' };

    const item = opp.active[idx];
    item.status = 'declined';
    opp.active.splice(idx, 1);
    opp.history.unshift({ ...item, resolvedDay: Number(gameState.state.time?.day) || 1 });
    if (opp.history.length > MAX_HISTORY_ITEMS) opp.history.length = MAX_HISTORY_ITEMS;

    eventBus.emit('opportunities:declined', { item });
    eventBus.emit('phone:badge');
    return { ok: true, msg: 'تجاوزت هذه الفرصة — ستظهر فرص أخرى قريباً.' };
  }

  _onNewDay(dayOverride = null) {
    const opp = this.ensure();
    const curDay = Number.isFinite(Number(dayOverride))
      ? Math.max(1, Number(dayOverride))
      : Math.max(1, Number(gameState.state.time?.day) || 1);

    let expiredInvite = null;
    for (let i = opp.active.length - 1; i >= 0; i--) {
      const item = opp.active[i];
      if ((Number(item.expiresDay) || 0) < curDay) {
        item.status = 'expired';
        if (item.archetype === 'social_invite' && !expiredInvite) {
          expiredInvite = item;
        }
        opp.history.unshift({ ...item, resolvedDay: curDay });
        opp.active.splice(i, 1);
      }
    }
    if (opp.history.length > MAX_HISTORY_ITEMS) opp.history.length = MAX_HISTORY_ITEMS;

    if (expiredInvite) {
      eventBus.emit('ui:toast', `🍂 فاتتك "${expiredInvite.titleAr}" — الأيام تمضي بسرعة.`);
    }

    this.spawnOpportunitiesIfDue(curDay);
  }
}

export const opportunityWindowSystem = new OpportunityWindowSystem();
