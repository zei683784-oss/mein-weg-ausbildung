import { eventBus } from './EventBus.js';

function createDefaultCareerState() {
  return {
    monthCount: 1,
    trust: 65,
    warnings: 0,
    xp: 0,
    totalShifts: 0,
    berichtsheftWeek: 0,
    lastFreelanceDay: 0,
    upgrades: [],
    transactions: [
      { day: 1, title: 'رصيد البداية (Startkapital)', amount: 850 }
    ],
    messages: [],
    workReputation: 55,
    probezeitWarnings: 0,
    shiftsCompleted: 0,
    salaryRaiseUnlocked: false
  };
}

function createDefaultEconomyState() {
  return {
    schufa: 72,
    neighborReputation: 65,
    bills: [],
    mailbox: [],
    lastMailDay: 0,
    sundayReminderDay: 0,
    lastRuhezeitComplaintDay: 0
  };
}

function createDefaultWorldMemoryState() {
  return {
    memories: [],
    rumors: [],
    circles: {
      work: 52,
      neighborhood: 56,
      market: 46,
      social: 48
    },
    lastObservedDeliveries: 0,
    seq: 1
  };
}

function createDefaultSocialGraphState() {
  return {
    contacts: {},
    threads: {},
    seq: 10,
    lastLukasCheckDay: 1,
    lastAnnaCheckDay: 0,
    vitaminB: {
      claimed: {},
      activePerks: {
        altbauDiscount: 0,
        altbauSchufaEase: 0,
        workHurdleEase: false,
        contractBoost: false
      }
    },
    surety: {
      lastOfferedCycle: 0,
      active: null,
      history: []
    }
  };
}

function createDefaultLifeCompassState() {
  return {
    activeAspirations: ['stable_finances', 'ausbildung_mastery']
  };
}

function createDefaultNPCLifeLoopState() {
  return {
    npcStates: {},
    activeCrises: {},
    resolvedCrises: {},
    lastRippleDay: 0,
    lastClueToastDay: 0,
    perks: {
      bakeryStammgast: false,
      doenerVip: false,
      beckerAlly: false,
      lukasConfidant: false
    }
  };
}

function createDefaultInnerLifeState() {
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

function createDefaultSeasonCalendarState() {
  return {
    year: 1,
    season: 'spring',
    dayInSeason: 1,
    lastFestivalKey: ''
  };
}

function createDefaultOpportunitiesState() {
  return {
    active: [],
    history: [],
    lastSpawnDay: 0,
    seq: 1
  };
}

function createDefaultDynamicEconomyState() {
  return {
    cycleId: 'stable',
    cycleStartDay: 1,
    nextShiftDay: 9,
    cycleSeq: 1,
    housingTier: 'wg_room',
    signedLeaseRent: 420,
    leaseSignedDay: null,
    lastHousingComfortDay: 0
  };
}

function createDefaultCareerPathState() {
  return {
    activePath: 'ausbildung',
    unlockedPaths: ['ausbildung'],
    pathSelectedDay: 1,
    actionCooldowns: {},
    studioRetainers: 2,
    lastStudioPayoutCycle: 0,
    contractsCompleted: 0,
    history: [{ pathId: 'ausbildung', day: 1 }]
  };
}

export const ALL_PHONE_TABS = ['messages', 'shop', 'budget', 'career', 'compass'];

export function computeUnlockedPhoneTabsForDay(day = 1) {
  const d = Math.max(1, Math.floor(Number(day) || 1));
  if (d >= 3) return [...ALL_PHONE_TABS];
  if (d >= 2) return ['messages', 'shop', 'budget'];
  return ['messages', 'shop'];
}

const ENCOUNTER_MEMORY_IDS = ['herr_becker', 'tobias', 'lukas', 'anna', 'frau_mueller'];

function createDefaultEncounterRecord() {
  return {
    met: false,
    encounterCount: 0,
    lastMetDay: 0,
    lastTopic: '',
    lastOpeningId: ''
  };
}

function createDefaultEncounterMemoryState() {
  const out = {};
  for (const id of ENCOUNTER_MEMORY_IDS) {
    out[id] = createDefaultEncounterRecord();
  }
  return out;
}

function sanitizeEncounterMemory(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = createDefaultEncounterMemoryState();
  for (const id of ENCOUNTER_MEMORY_IDS) {
    const rec = src[id];
    if (!rec || typeof rec !== 'object') continue;
    const count = Number.isFinite(Number(rec.encounterCount))
      ? Math.max(0, Math.floor(Number(rec.encounterCount)))
      : 0;
    const lastMetDay = Number.isFinite(Number(rec.lastMetDay))
      ? Math.max(0, Math.floor(Number(rec.lastMetDay)))
      : 0;
    const lastTopic = typeof rec.lastTopic === 'string' ? rec.lastTopic.slice(0, 64) : '';
    const lastOpeningId = typeof rec.lastOpeningId === 'string' ? rec.lastOpeningId.slice(0, 64) : '';
    out[id] = {
      met: Boolean(rec.met || count > 0),
      encounterCount: count,
      lastMetDay,
      lastTopic,
      lastOpeningId
    };
  }
  return out;
}

export function createDefaultLaptopState() {
  return {
    emails: [
      {
        id: 1,
        from: 'Herr Weber (Ausbilder)',
        subject: 'Willkommen im Team! – الأسبوع الأول',
        body: 'أهلاً بك في التدريب المهني (Fachinformatiker). لا تنسَ كتابة تقريرك الأسبوعي في تطبيق Berichtsheft وإنجاز مهمة البرمجة اليومية.',
        read: false
      },
      {
        id: 2,
        from: 'Berufsschule IT',
        subject: 'جدول الدوام المدرسي',
        body: 'الدوام المدرسي يبدأ قريباً. راجع أساسيات الشبكات (IP/Subnetting) و C++ لتكون جاهزاً.',
        read: false
      },
      {
        id: 3,
        from: 'Hausverwaltung',
        subject: 'تأكيد استلام إيجار الغرفة',
        body: 'تم استلام إيجار الشهر الأول بنجاح (420 €). التدفئة والإنترنت مشمولان بالعقد.',
        read: true
      }
    ],
    tasks: [
      {
        id: 't1',
        title: 'إصلاح خطأ حلقة C++',
        question: 'ما ناتج: for(int i=0; i<3; i++) sum += i; (إذا sum=0)؟',
        options: ['3', '6', '2'],
        answer: 0,
        reward: 25,
        done: false
      },
      {
        id: 't2',
        title: 'أساسيات الشبكات (IP)',
        question: 'أي بورت يُستخدم افتراضياً لبروتوكول HTTPS؟',
        options: ['80', '443', '22'],
        answer: 1,
        reward: 30,
        done: false
      },
      {
        id: 't3',
        title: 'أوامر Linux',
        question: 'أي أمر يُظهر المسار الحالي في الطرفية (Terminal)؟',
        options: ['ls', 'cd', 'pwd'],
        answer: 2,
        reward: 20,
        done: false
      }
    ],
    reportSubmittedDay: 0
  };
}

function sanitizeLaptopState(raw) {
  const base = createDefaultLaptopState();
  const src = raw && typeof raw === 'object' ? raw : {};
  const emails = Array.isArray(src.emails) && src.emails.length > 0
    ? src.emails
        .filter((m) => m && typeof m === 'object' && m.id !== undefined)
        .map((m) => ({
          id: Number(m.id),
          from: String(m.from ?? ''),
          subject: String(m.subject ?? ''),
          body: String(m.body ?? ''),
          read: Boolean(m.read)
        }))
    : base.emails;
  const tasks = Array.isArray(src.tasks) && src.tasks.length > 0
    ? src.tasks
        .filter((t) => t && typeof t === 'object' && typeof t.id === 'string' && Array.isArray(t.options))
        .map((t) => ({
          id: String(t.id),
          title: String(t.title ?? ''),
          question: String(t.question ?? ''),
          options: t.options.map((o) => String(o)),
          answer: Number.isFinite(Number(t.answer)) ? Math.floor(Number(t.answer)) : 0,
          reward: Number.isFinite(Number(t.reward)) ? Number(t.reward) : 0,
          done: Boolean(t.done)
        }))
    : base.tasks;
  return {
    emails: emails.length > 0 ? emails : base.emails,
    tasks: tasks.length > 0 ? tasks : base.tasks,
    reportSubmittedDay: Number.isFinite(Number(src.reportSubmittedDay))
      ? Math.max(0, Math.floor(Number(src.reportSubmittedDay)))
      : 0
  };
}

function createDefaultState() {
  return {
    meta: {
      version: 3,
      saveSlot: 1,
      lastSaved: null,
      updatedAt: null,
      ownsScooter: false,
      deliveriesCompleted: 0,
      deliveryStreak: 0,
      unlockedPhoneTabs: ['messages', 'shop'],
      day1StaggerSent: { mama: false, lukas: false },
      midDayEventDay: 0,
      fridayInviteDay: 0,
      sundayCallDay: 0,
      sundayTeaDay: 0,
      sundayHeavyHustleDay: 0,
      deliveriesTodayDay: 0,
      deliveriesTodayCount: 0,
      lastLateNightWarnDay: 0,
      lastSleepBonus: null,
      laptopStudyDay: 0,
      laptopStudyCount: 0
    },
    settings: {
      language: 'de',
      graphics: 'medium',
      shadows: true,
      showFps: false,
      musicVolume: 0.5,
      sfxVolume: 0.7,
      sensitivity: 1.0
    },
    time: {
      day: 1,
      month: 9,
      year: 2026,
      minutes: 8 * 60 // 08:00
    },
    player: {
      name: 'Azubi',
      age: 19,
      gender: 'male',
      livingSituation: 'wg',
      money: 850,
      appearance: {
        skinTone: '#d9a78b',
        hairStyle: 'short',
        hairColor: '#18181b',
        shirtColor: '#111827',
        pantsColor: '#111827'
      },
      needs: {
        hunger: 80,
        energy: 90,
        hygiene: 85,
        stress: 15,
        focus: 75,
        mood: 80,
        bladder: 85
      }
    },
    career: createDefaultCareerState(),
    economy: createDefaultEconomyState(),
    encounterMemory: createDefaultEncounterMemoryState(),
    worldMemory: createDefaultWorldMemoryState(),
    socialGraph: createDefaultSocialGraphState(),
    lifeCompass: createDefaultLifeCompassState(),
    npcLifeLoop: createDefaultNPCLifeLoopState(),
    innerLife: createDefaultInnerLifeState(),
    seasonCalendar: createDefaultSeasonCalendarState(),
    opportunities: createDefaultOpportunitiesState(),
    dynamicEconomy: createDefaultDynamicEconomyState(),
    careerPath: createDefaultCareerPathState(),
    laptop: createDefaultLaptopState()
  };
}

class GameState {
  constructor() {
    this.state = createDefaultState();
  }

  reset() {
    const savedSettings = { ...this.state.settings };
    this.state = createDefaultState();
    this.state.settings = savedSettings;
    eventBus.emit('state:reset', this.state);
  }

  serialize() {
    const data = JSON.parse(JSON.stringify(this.state));
    data.meta = data.meta || {};
    const now = new Date().toISOString();
    data.meta.lastSaved = now;
    data.meta.updatedAt = now;
    return data;
  }

  deserialize(data) {
    if (!data || typeof data !== 'object') return false;
    const base = createDefaultState();
    const currentSettings = this.state?.settings || base.settings;
    const rawCareer = data.career && typeof data.career === 'object' && !Array.isArray(data.career) ? data.career : {};
    const rawEconomy = data.economy && typeof data.economy === 'object' && !Array.isArray(data.economy) ? data.economy : {};
    const baseEconomy = createDefaultEconomyState();
    const stripNullish = (obj) => {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
      const out = {};
      for (const [k, v] of Object.entries(obj)) {
        if (v !== null && v !== undefined) out[k] = v;
      }
      return out;
    };

    const rawTime = data.time && typeof data.time === 'object' && !Array.isArray(data.time) ? data.time : {};
    const saveDay = Number.isFinite(Number(rawTime.day)) && Number(rawTime.day) >= 1
      ? Math.floor(Number(rawTime.day))
      : 1;
    const minTabs = computeUnlockedPhoneTabsForDay(saveDay);
    const rawTabs = Array.isArray(data.meta?.unlockedPhoneTabs)
      ? data.meta.unlockedPhoneTabs.filter((t) => ALL_PHONE_TABS.includes(t))
      : [];
    const unlockedPhoneTabs = Array.from(new Set([...minTabs, ...rawTabs]));
    const rawStagger = data.meta?.day1StaggerSent && typeof data.meta.day1StaggerSent === 'object'
      ? data.meta.day1StaggerSent
      : {};

    const validBillStatuses = new Set(['pending', 'mahnung1', 'mahnung2', 'abmahnung', 'paid']);
    const rawBillsSource = Array.isArray(rawEconomy.bills)
      ? rawEconomy.bills
      : (Array.isArray(rawCareer.bills) ? rawCareer.bills : []);
    const seenBillIds = new Set();
    const sanitizedBills = [];
    for (const item of rawBillsSource) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 80) : '';
      if (!id || seenBillIds.has(id)) continue;
      seenBillIds.add(id);
      const amount = Number.isFinite(Number(item.amount)) ? Math.max(0, Math.round(Number(item.amount) * 100) / 100) : 0;
      const lateFee = Number.isFinite(Number(item.lateFee)) ? Math.max(0, Math.round(Number(item.lateFee) * 100) / 100) : 0;
      const mahnstufe = Number.isFinite(Number(item.mahnstufe)) ? Math.max(0, Math.min(3, Math.floor(Number(item.mahnstufe)))) : 0;
      const issuedDay = Number.isFinite(Number(item.issuedDay)) && Number(item.issuedDay) >= 1 ? Math.floor(Number(item.issuedDay)) : saveDay;
      const dueDay = Number.isFinite(Number(item.dueDay)) && Number(item.dueDay) >= 1 ? Math.floor(Number(item.dueDay)) : saveDay + 3;
      const cycle = Number.isFinite(Number(item.cycle)) && Number(item.cycle) >= 1 ? Math.floor(Number(item.cycle)) : Math.floor((issuedDay - 1) / 7) + 1;
      const status = validBillStatuses.has(item.status) ? item.status : 'pending';
      sanitizedBills.push({
        id,
        category: typeof item.category === 'string' && item.category.trim() ? item.category.trim().slice(0, 32) : 'other',
        titleAr: typeof item.titleAr === 'string' ? item.titleAr : 'فاتورة',
        titleDe: typeof item.titleDe === 'string' ? item.titleDe : 'Rechnung',
        senderDe: typeof item.senderDe === 'string' ? item.senderDe : '',
        amount,
        issuedDay,
        dueDay,
        status,
        mahnstufe,
        lateFee,
        paidDay: item.paidDay !== null && item.paidDay !== undefined && Number.isFinite(Number(item.paidDay))
          ? Math.floor(Number(item.paidDay))
          : null,
        cycle,
        ...(item.paidBySurety ? { paidBySurety: true } : {})
      });
    }

    // One-time safe migration: move legacy career.overdueBills into economy.bills (never double-charge)
    const legacyOverdue = Number.isFinite(Number(rawCareer.overdueBills))
      ? Math.max(0, Math.round(Number(rawCareer.overdueBills) * 100) / 100)
      : 0;
    if (legacyOverdue > 0 && !seenBillIds.has('bill_legacy_overdue')) {
      seenBillIds.add('bill_legacy_overdue');
      sanitizedBills.push({
        id: 'bill_legacy_overdue',
        category: 'legacy',
        titleAr: 'فواتير متأخرة مرحلة (حفظ سابق)',
        titleDe: 'Übertragene Alt-Forderungen',
        senderDe: 'Ausbildung-Übertrag',
        amount: legacyOverdue,
        issuedDay: saveDay,
        dueDay: saveDay + 3,
        status: 'pending',
        mahnstufe: 0,
        lateFee: 0,
        paidDay: null,
        cycle: Math.floor((saveDay - 1) / 7) + 1
      });
    }

    this.state = {
      meta: {
        ...base.meta,
        ...stripNullish(data.meta),
        ownsScooter: Boolean(data.meta?.ownsScooter ?? data.player?.ownsScooter ?? false),
        deliveriesCompleted: Math.max(0, Number(data.meta?.deliveriesCompleted ?? data.career?.deliveriesCompleted) || 0),
        deliveryStreak: Math.max(0, Number(data.meta?.deliveryStreak ?? data.career?.deliveryStreak) || 0),
        unlockedPhoneTabs,
        day1StaggerSent: {
          mama: Boolean(rawStagger.mama || saveDay >= 2),
          lukas: Boolean(rawStagger.lukas || saveDay >= 2)
        },
        midDayEventDay: Number.isFinite(Number(data.meta?.midDayEventDay)) ? Math.max(0, Math.floor(Number(data.meta.midDayEventDay))) : 0,
        fridayInviteDay: Number.isFinite(Number(data.meta?.fridayInviteDay)) ? Math.max(0, Math.floor(Number(data.meta.fridayInviteDay))) : 0,
        sundayCallDay: Number.isFinite(Number(data.meta?.sundayCallDay)) ? Math.max(0, Math.floor(Number(data.meta.sundayCallDay))) : 0,
        sundayTeaDay: Number.isFinite(Number(data.meta?.sundayTeaDay)) ? Math.max(0, Math.floor(Number(data.meta.sundayTeaDay))) : 0,
        sundayHeavyHustleDay: Number.isFinite(Number(data.meta?.sundayHeavyHustleDay)) ? Math.max(0, Math.floor(Number(data.meta.sundayHeavyHustleDay))) : 0,
        deliveriesTodayDay: Number.isFinite(Number(data.meta?.deliveriesTodayDay)) ? Math.max(0, Math.floor(Number(data.meta.deliveriesTodayDay))) : 0,
        deliveriesTodayCount: Number.isFinite(Number(data.meta?.deliveriesTodayCount)) ? Math.max(0, Math.floor(Number(data.meta.deliveriesTodayCount))) : 0,
        lastLateNightWarnDay: Number.isFinite(Number(data.meta?.lastLateNightWarnDay)) ? Math.max(0, Math.floor(Number(data.meta.lastLateNightWarnDay))) : 0,
        lastSleepBonus: data.meta?.lastSleepBonus && typeof data.meta.lastSleepBonus === 'object'
          ? { ...data.meta.lastSleepBonus }
          : null,
        laptopStudyDay: Number.isFinite(Number(data.meta?.laptopStudyDay)) ? Math.max(0, Math.floor(Number(data.meta.laptopStudyDay))) : 0,
        laptopStudyCount: Number.isFinite(Number(data.meta?.laptopStudyCount)) ? Math.max(0, Math.floor(Number(data.meta.laptopStudyCount))) : 0
      },
      settings: { ...base.settings, ...currentSettings },
      time: {
        ...base.time,
        ...stripNullish(rawTime),
        day: saveDay,
        month: Number.isFinite(Number(rawTime.month)) && Number(rawTime.month) >= 1 && Number(rawTime.month) <= 12
          ? Math.floor(Number(rawTime.month))
          : base.time.month,
        year: Number.isFinite(Number(rawTime.year)) && Number(rawTime.year) >= 2000
          ? Math.floor(Number(rawTime.year))
          : base.time.year,
        minutes: Number.isFinite(Number(rawTime.minutes)) ? Number(rawTime.minutes) : base.time.minutes
      },
      player: {
        ...base.player,
        ...stripNullish(data.player),
        appearance: {
          ...base.player.appearance,
          ...stripNullish(data.player?.appearance)
        },
        needs: {
          ...base.player.needs,
          ...stripNullish(data.player?.needs)
        }
      },
      career: {
        ...base.career,
        ...stripNullish(rawCareer),
        overdueBills: 0,
        upgrades: Array.isArray(rawCareer.upgrades) ? rawCareer.upgrades : [],
        transactions: Array.isArray(rawCareer.transactions) ? rawCareer.transactions : base.career.transactions,
        messages: Array.isArray(rawCareer.messages) ? rawCareer.messages : [],
        workReputation: Number.isFinite(Number(rawCareer.workReputation))
          ? Math.max(0, Math.min(100, Number(rawCareer.workReputation)))
          : base.career.workReputation,
        probezeitWarnings: Math.max(0, Math.min(3, Number(rawCareer.probezeitWarnings) || 0)),
        shiftsCompleted: Math.max(0, Number(rawCareer.shiftsCompleted) || 0),
        salaryRaiseUnlocked: Boolean(rawCareer.salaryRaiseUnlocked)
      },
      economy: {
        schufa: Number.isFinite(Number(rawEconomy.schufa ?? rawCareer.schufa))
          ? Number(rawEconomy.schufa ?? rawCareer.schufa)
          : baseEconomy.schufa,
        neighborReputation: Number.isFinite(Number(rawEconomy.neighborReputation ?? rawCareer.neighborReputation))
          ? Number(rawEconomy.neighborReputation ?? rawCareer.neighborReputation)
          : baseEconomy.neighborReputation,
        bills: sanitizedBills,
        mailbox: Array.isArray(rawEconomy.mailbox)
          ? rawEconomy.mailbox
          : (Array.isArray(data.meta?.mailbox) ? data.meta.mailbox : []),
        lastMailDay: Number(rawEconomy.lastMailDay ?? data.meta?.lastMailDay) || 0,
        sundayReminderDay: Number(rawEconomy.sundayReminderDay ?? data.meta?.sundayReminderDay) || 0,
        lastRuhezeitComplaintDay: Number(rawEconomy.lastRuhezeitComplaintDay) || 0
      },
      encounterMemory: sanitizeEncounterMemory(data.encounterMemory),
      worldMemory: (() => {
        const raw = data.worldMemory && typeof data.worldMemory === 'object' ? data.worldMemory : {};
        const rawCircles = raw.circles && typeof raw.circles === 'object' ? raw.circles : {};
        const numOr = (val, fallback, min = 0, max = 100) => (
          val !== null && val !== undefined && val !== '' && Number.isFinite(Number(val))
            ? Math.max(min, Math.min(max, Number(val)))
            : fallback
        );
        const rawRumors = Array.isArray(raw.rumors)
          ? raw.rumors.filter((r) => r && typeof r === 'object' && typeof r.summaryAr === 'string').slice(0, 12)
          : [];
        return {
          memories: Array.isArray(raw.memories) ? raw.memories : [],
          rumors: rawRumors,
          circles: {
            work: numOr(rawCircles.work, base.worldMemory.circles.work),
            neighborhood: numOr(rawCircles.neighborhood, base.worldMemory.circles.neighborhood),
            market: numOr(rawCircles.market, base.worldMemory.circles.market),
            social: numOr(rawCircles.social, base.worldMemory.circles.social)
          },
          lastObservedDeliveries: raw.lastObservedDeliveries !== null && raw.lastObservedDeliveries !== undefined && Number.isFinite(Number(raw.lastObservedDeliveries))
            ? Math.max(0, Number(raw.lastObservedDeliveries))
            : Math.max(0, Number(data.meta?.deliveriesCompleted ?? data.career?.deliveriesCompleted) || 0),
          seq: raw.seq !== null && raw.seq !== undefined && Number.isFinite(Number(raw.seq)) && Number(raw.seq) >= 1 ? Number(raw.seq) : 1
        };
      })(),
      socialGraph: (() => {
        const raw = data.socialGraph && typeof data.socialGraph === 'object' ? data.socialGraph : {};
        const rawVb = raw.vitaminB && typeof raw.vitaminB === 'object' ? raw.vitaminB : {};
        const rawVbPerks = rawVb.activePerks && typeof rawVb.activePerks === 'object' ? rawVb.activePerks : {};
        const rawSurety = raw.surety && typeof raw.surety === 'object' ? raw.surety : {};
        const rawSuretyActive = rawSurety.active && typeof rawSurety.active === 'object' && rawSurety.active.actorId
          ? { ...rawSurety.active }
          : null;
        const numOr = (val, fallback, min = 0, max = Infinity) => (
          val !== null && val !== undefined && val !== '' && Number.isFinite(Number(val))
            ? Math.max(min, Math.min(max, Number(val)))
            : fallback
        );
        return {
          contacts: raw.contacts && typeof raw.contacts === 'object' ? raw.contacts : {},
          threads: raw.threads && typeof raw.threads === 'object' ? raw.threads : {},
          seq: numOr(raw.seq, 10, 1),
          lastLukasCheckDay: numOr(raw.lastLukasCheckDay, 1, 0),
          lastAnnaCheckDay: numOr(raw.lastAnnaCheckDay, 0, 0),
          vitaminB: {
            claimed: rawVb.claimed && typeof rawVb.claimed === 'object' ? { ...rawVb.claimed } : {},
            activePerks: {
              altbauDiscount: numOr(rawVbPerks.altbauDiscount, 0, 0, 250),
              altbauSchufaEase: numOr(rawVbPerks.altbauSchufaEase, 0, 0, 12),
              workHurdleEase: Boolean(rawVbPerks.workHurdleEase),
              contractBoost: Boolean(rawVbPerks.contractBoost)
            }
          },
          surety: {
            lastOfferedCycle: Math.floor(numOr(rawSurety.lastOfferedCycle, 0, 0)),
            active: rawSuretyActive,
            history: Array.isArray(rawSurety.history) ? rawSurety.history.slice(0, 12) : []
          }
        };
      })(),
      lifeCompass: (() => {
        const raw = data.lifeCompass && typeof data.lifeCompass === 'object' ? data.lifeCompass : {};
        return {
          activeAspirations: Array.isArray(raw.activeAspirations)
            ? raw.activeAspirations.slice(0, 3)
            : [...base.lifeCompass.activeAspirations]
        };
      })(),
      npcLifeLoop: (() => {
        const raw = data.npcLifeLoop && typeof data.npcLifeLoop === 'object' ? data.npcLifeLoop : {};
        const rawPerks = raw.perks && typeof raw.perks === 'object' ? raw.perks : {};
        return {
          npcStates: raw.npcStates && typeof raw.npcStates === 'object' ? raw.npcStates : {},
          activeCrises: raw.activeCrises && typeof raw.activeCrises === 'object' ? raw.activeCrises : {},
          resolvedCrises: raw.resolvedCrises && typeof raw.resolvedCrises === 'object' ? raw.resolvedCrises : {},
          lastRippleDay: Number.isFinite(Number(raw.lastRippleDay)) ? Number(raw.lastRippleDay) : 0,
          lastClueToastDay: Number.isFinite(Number(raw.lastClueToastDay)) ? Number(raw.lastClueToastDay) : 0,
          perks: {
            bakeryStammgast: Boolean(rawPerks.bakeryStammgast),
            doenerVip: Boolean(rawPerks.doenerVip),
            beckerAlly: Boolean(rawPerks.beckerAlly),
            lukasConfidant: Boolean(rawPerks.lukasConfidant)
          }
        };
      })(),
      innerLife: (() => {
        const raw = data.innerLife && typeof data.innerLife === 'object' ? data.innerLife : {};
        const rawHabits = raw.habitCounters && typeof raw.habitCounters === 'object' ? raw.habitCounters : {};
        return {
          cognitiveDebt: Number.isFinite(Number(raw.cognitiveDebt))
            ? Math.max(0, Math.min(100, Number(raw.cognitiveDebt)))
            : base.innerLife.cognitiveDebt,
          habitCounters: {
            punctuality: Number.isFinite(Number(rawHabits.punctuality)) ? Number(rawHabits.punctuality) : 0,
            overwork: Number.isFinite(Number(rawHabits.overwork)) ? Number(rawHabits.overwork) : 0,
            neighborCare: Number.isFinite(Number(rawHabits.neighborCare)) ? Number(rawHabits.neighborCare) : 0,
            hustle: Number.isFinite(Number(rawHabits.hustle)) ? Number(rawHabits.hustle) : 0,
            socialWarmth: Number.isFinite(Number(rawHabits.socialWarmth)) ? Number(rawHabits.socialWarmth) : 0
          },
          activeHabits: Array.isArray(raw.activeHabits) ? raw.activeHabits.slice(0, 3) : [],
          lastReminderDay: Number.isFinite(Number(raw.lastReminderDay)) ? Number(raw.lastReminderDay) : 0,
          lastObservedDeliveries: Number.isFinite(Number(raw.lastObservedDeliveries))
            ? Math.max(0, Number(raw.lastObservedDeliveries))
            : Math.max(0, Number(data.meta?.deliveriesCompleted ?? data.career?.deliveriesCompleted) || 0),
          languageProgressBonus: Number.isFinite(Number(raw.languageProgressBonus))
            ? Math.max(0, Number(raw.languageProgressBonus))
            : 0
        };
      })(),
      seasonCalendar: (() => {
        const raw = data.seasonCalendar && typeof data.seasonCalendar === 'object' ? data.seasonCalendar : {};
        const day = Math.max(1, Math.floor(Number(data.time?.day) || 1));
        const zeroIdx = day - 1;
        const derivedYear = Math.floor(zeroIdx / 40) + 1;
        const seasonOrder = ['spring', 'summer', 'autumn', 'winter'];
        const dayInYear = zeroIdx % 40;
        const derivedSeason = seasonOrder[Math.floor(dayInYear / 10)] || 'spring';
        const derivedDayInSeason = (dayInYear % 10) + 1;
        return {
          year: Number.isFinite(Number(raw.year)) && Number(raw.year) >= 1 ? Math.floor(Number(raw.year)) : derivedYear,
          season: seasonOrder.includes(raw.season) ? raw.season : derivedSeason,
          dayInSeason: Number.isFinite(Number(raw.dayInSeason)) && Number(raw.dayInSeason) >= 1 && Number(raw.dayInSeason) <= 10
            ? Math.floor(Number(raw.dayInSeason))
            : derivedDayInSeason,
          lastFestivalKey: typeof raw.lastFestivalKey === 'string' ? raw.lastFestivalKey : ''
        };
      })(),
      opportunities: (() => {
        const raw = data.opportunities && typeof data.opportunities === 'object' ? data.opportunities : {};
        return {
          active: Array.isArray(raw.active) ? raw.active : [],
          history: Array.isArray(raw.history) ? raw.history : [],
          lastSpawnDay: Number.isFinite(Number(raw.lastSpawnDay)) ? Math.max(0, Number(raw.lastSpawnDay)) : 0,
          seq: Number.isFinite(Number(raw.seq)) && Number(raw.seq) >= 1 ? Math.floor(Number(raw.seq)) : 1
        };
      })(),
      dynamicEconomy: (() => {
        const raw = data.dynamicEconomy && typeof data.dynamicEconomy === 'object' ? data.dynamicEconomy : {};
        const validCycles = ['stable', 'boom', 'inflation', 'tight_market'];
        const validTiers = ['wg_room', 'modern_studio'];
        const day = Math.max(1, Math.floor(Number(data.time?.day) || 1));
        const housingTier = validTiers.includes(raw.housingTier) ? raw.housingTier : 'wg_room';
        return {
          cycleId: validCycles.includes(raw.cycleId) ? raw.cycleId : 'stable',
          cycleStartDay: Number.isFinite(Number(raw.cycleStartDay)) && Number(raw.cycleStartDay) >= 1
            ? Math.floor(Number(raw.cycleStartDay))
            : day,
          nextShiftDay: Number.isFinite(Number(raw.nextShiftDay)) && Number(raw.nextShiftDay) >= 1
            ? Math.floor(Number(raw.nextShiftDay))
            : day + 8,
          cycleSeq: Number.isFinite(Number(raw.cycleSeq)) && Number(raw.cycleSeq) >= 1
            ? Math.floor(Number(raw.cycleSeq))
            : 1,
          housingTier,
          signedLeaseRent: Number.isFinite(Number(raw.signedLeaseRent)) && Number(raw.signedLeaseRent) >= 200
            ? Number(raw.signedLeaseRent)
            : (housingTier === 'modern_studio' ? 640 : 420),
          leaseSignedDay: Number.isFinite(Number(raw.leaseSignedDay)) ? Math.floor(Number(raw.leaseSignedDay)) : null,
          lastHousingComfortDay: Number.isFinite(Number(raw.lastHousingComfortDay)) ? Math.floor(Number(raw.lastHousingComfortDay)) : 0
        };
      })(),
      careerPath: (() => {
        const raw = data.careerPath && typeof data.careerPath === 'object' ? data.careerPath : {};
        const validPaths = ['ausbildung', 'specialist', 'university', 'freelance', 'studio'];
        const activePath = validPaths.includes(raw.activePath) ? raw.activePath : 'ausbildung';
        const unlocked = Array.isArray(raw.unlockedPaths)
          ? raw.unlockedPaths.filter((p) => validPaths.includes(p))
          : ['ausbildung'];
        if (!unlocked.includes('ausbildung')) unlocked.unshift('ausbildung');
        if (!unlocked.includes(activePath)) unlocked.push(activePath);
        return {
          activePath,
          unlockedPaths: Array.from(new Set(unlocked)),
          pathSelectedDay: Number.isFinite(Number(raw.pathSelectedDay)) && Number(raw.pathSelectedDay) >= 1
            ? Math.floor(Number(raw.pathSelectedDay))
            : 1,
          actionCooldowns: raw.actionCooldowns && typeof raw.actionCooldowns === 'object' ? { ...raw.actionCooldowns } : {},
          studioRetainers: Number.isFinite(Number(raw.studioRetainers)) && Number(raw.studioRetainers) >= 1
            ? Math.floor(Number(raw.studioRetainers))
            : 2,
          lastStudioPayoutCycle: Number.isFinite(Number(raw.lastStudioPayoutCycle))
            ? Math.max(0, Math.floor(Number(raw.lastStudioPayoutCycle)))
            : 0,
          contractsCompleted: Number.isFinite(Number(raw.contractsCompleted))
            ? Math.max(0, Math.floor(Number(raw.contractsCompleted)))
            : 0,
          history: Array.isArray(raw.history) && raw.history.length > 0
            ? raw.history
            : [{ pathId: activePath, day: Math.max(1, Math.floor(Number(data.time?.day) || 1)) }]
        };
      })(),
      laptop: sanitizeLaptopState(data.laptop)
    };
    eventBus.emit('state:loaded', this.state);
    return true;
  }

  loadFromObject(data) {
    return this.deserialize(data);
  }
}

export const gameState = new GameState();
