import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { isFeatureEnabled } from '../core/FeatureFlags.js';
import { worldMemorySystem } from './WorldMemorySystem.js';

/* ============================================================================
 * SeasonAndCalendarSystem.js
 * Phase 2B: Multi-Year Calendar, 4 Seasons, German Seasonal Festivals,
 * Daylight/Atmosphere Visual Profile, and Seasonal Economy Modifiers.
 *  - Pacing: 10 in-game days per season = 40 days per year (Year 1, 2, 3+).
 *  - Preserves existing TimeSystem weekday and 7-day billing cycle.
 *  - Strictly event-driven; zero per-frame allocations.
 * ============================================================================ */

export const DAYS_PER_SEASON = 10;
export const SEASON_ORDER = ['spring', 'summer', 'autumn', 'winter'];
export const DAYS_PER_YEAR = DAYS_PER_SEASON * SEASON_ORDER.length; // 40

export const SEASON_META = {
  spring: {
    id: 'spring',
    icon: '🌸',
    nameAr: 'الربيع',
    nameDe: 'Frühling',
    moodAr: 'نسيم خفيف وأزهار تتفتح في شارع Lindenstraße.',
    festival: {
      dayInSeason: 4,
      id: 'fruehlingsmarkt',
      icon: '🌷',
      titleAr: 'Frühlingsmarkt — مهرجان الربيع',
      titleDe: 'Frühlingsmarkt',
      descAr: 'أجواء ربيعية مبهجة وأكشاك ورود وخبز طازج في الحي!'
    },
    economy: {
      stromMultiplier: 1.0,
      deliveryTipMultiplier: 1.04,
      comfortDebtReliefBonus: 1,
      noteAr: 'فواتير طبيعية وأجواء مشجعة للعمل.'
    },
    daylight: {
      sunrise: 6.2,
      morningEnd: 10.5,
      sunsetStart: 18.2,
      nightStart: 20.0
    },
    atmosphere: {
      morning: { sky: '#dceffa', fog: 0.009, hemiSky: '#fff8ec', hemiGround: '#b8c7b2', hemiInt: 1.15, ambInt: 0.42, sun: '#ffe9c7', sunInt: 1.24 },
      noon: { sky: '#c9e4fb', fog: 0.007, hemiSky: '#f4f9ff', hemiGround: '#c4ccb8', hemiInt: 1.18, ambInt: 0.44, sun: '#fffcf2', sunInt: 1.28 },
      sunset: { sky: '#f2a77d', fog: 0.0105, hemiSky: '#ffd8be', hemiGround: '#8d7a6e', hemiInt: 1.0, ambInt: 0.4, sun: '#ffb47a', sunInt: 1.04 },
      night: { sky: '#0f1d38', fog: 0.013, hemiSky: '#4c628f', hemiGround: '#303948', hemiInt: 0.78, ambInt: 0.34, sun: '#9cb7e6', sunInt: 0.46 }
    },
    particles: {
      mode: 'blossom',
      color: '#ffd6e7',
      size: 0.22,
      opacity: 0.78,
      fallSpeed: 0.55,
      driftAmp: 0.85,
      count: 110
    }
  },
  summer: {
    id: 'summer',
    icon: '☀️',
    nameAr: 'الصيف',
    nameDe: 'Sommer',
    moodAr: 'أمسيات طويلة ومشرقة وحياة نشيطة في المقاهي والشارع.',
    festival: {
      dayInSeason: 5,
      id: 'sommerfest',
      icon: '🎶',
      titleAr: 'Sommerfest — مهرجان الصيف والليالي الطويلة',
      titleDe: 'Sommerfest & Lange Abende',
      descAr: 'موسيقى خفيفة وأجواء دافئة حتى وقت متأخر في برلين!'
    },
    economy: {
      stromMultiplier: 0.98,
      deliveryTipMultiplier: 1.12,
      comfortDebtReliefBonus: 0,
      noteAr: 'بقشيش التوصيل أعلى قليلاً في الأمسيات الصيفية.'
    },
    daylight: {
      sunrise: 5.2,
      morningEnd: 10.0,
      sunsetStart: 19.6,
      nightStart: 21.4
    },
    atmosphere: {
      morning: { sky: '#d7eeff', fog: 0.007, hemiSky: '#fff6de', hemiGround: '#c9bc9f', hemiInt: 1.2, ambInt: 0.44, sun: '#ffe8a8', sunInt: 1.32 },
      noon: { sky: '#b8dcfa', fog: 0.0058, hemiSky: '#f5faff', hemiGround: '#d4c8b0', hemiInt: 1.24, ambInt: 0.46, sun: '#fffbe6', sunInt: 1.36 },
      sunset: { sky: '#f79c52', fog: 0.009, hemiSky: '#ffd09c', hemiGround: '#96765f', hemiInt: 1.04, ambInt: 0.4, sun: '#ffaa5e', sunInt: 1.12 },
      night: { sky: '#101f3d', fog: 0.0115, hemiSky: '#4e6694', hemiGround: '#323a4a', hemiInt: 0.82, ambInt: 0.36, sun: '#a5bfe8', sunInt: 0.5 }
    },
    particles: {
      mode: 'none',
      color: '#ffffff',
      size: 0.1,
      opacity: 0,
      fallSpeed: 0,
      driftAmp: 0,
      count: 0
    }
  },
  autumn: {
    id: 'autumn',
    icon: '🍂',
    nameAr: 'الخريف',
    nameDe: 'Herbst',
    moodAr: 'أوراق ذهبية تتساقط وضوء كهرماني هادئ بعد الظهر.',
    festival: {
      dayInSeason: 6,
      id: 'erntedank',
      icon: '🥧',
      titleAr: 'Erntedank — عيد الحصاد وأجواء الخريف',
      titleDe: 'Erntedank & Herbstregen',
      descAr: 'رائحة القهوة والمخبوزات الدافئة تملأ الشارع مع نسمات الخريف.'
    },
    economy: {
      stromMultiplier: 1.04,
      deliveryTipMultiplier: 1.02,
      comfortDebtReliefBonus: 3,
      noteAr: 'الطعام الدافئ يخفف الإرهاق الذهني بشكل أفضل (+3 راحة).'
    },
    daylight: {
      sunrise: 6.9,
      morningEnd: 11.0,
      sunsetStart: 16.4,
      nightStart: 18.2
    },
    atmosphere: {
      morning: { sky: '#dfe3ea', fog: 0.0115, hemiSky: '#f5e6d2', hemiGround: '#a89075', hemiInt: 1.04, ambInt: 0.4, sun: '#ffdca8', sunInt: 1.12 },
      noon: { sky: '#cfdbe6', fog: 0.0095, hemiSky: '#f2e8dc', hemiGround: '#b2987e', hemiInt: 1.06, ambInt: 0.41, sun: '#ffe4be', sunInt: 1.16 },
      sunset: { sky: '#df8c52', fog: 0.013, hemiSky: '#f7c191', hemiGround: '#7d624c', hemiInt: 0.92, ambInt: 0.37, sun: '#f59e58', sunInt: 0.96 },
      night: { sky: '#0c1528', fog: 0.0155, hemiSky: '#435375', hemiGround: '#29303d', hemiInt: 0.72, ambInt: 0.31, sun: '#8fa6cc', sunInt: 0.4 }
    },
    particles: {
      mode: 'leaves',
      color: '#d97724',
      size: 0.28,
      opacity: 0.88,
      fallSpeed: 0.95,
      driftAmp: 1.25,
      count: 120
    }
  },
  winter: {
    id: 'winter',
    icon: '❄️',
    nameAr: 'الشتاء',
    nameDe: 'Winter',
    moodAr: 'غروب مبكر وضباب بارد وتساقط خفيف للثلوج في المساء.',
    festival: {
      dayInSeason: 5,
      id: 'weihnachtsmarkt',
      icon: '🎄',
      titleAr: 'Weihnachtsmarkt — سوق عيد الميلاد',
      titleDe: 'Weihnachtsmarkt',
      descAr: 'أضواء دافئة ورائحة اللوز المحمّص تملأ برلين رغم البرد!'
    },
    economy: {
      stromMultiplier: 1.12,
      deliveryTipMultiplier: 1.08,
      comfortDebtReliefBonus: 4,
      noteAr: 'التدفئة والكهرباء ~+12% شتاءً، والوجبات الدافئة تريح الذهن أكثر (+4).'
    },
    daylight: {
      sunrise: 7.8,
      morningEnd: 11.2,
      sunsetStart: 15.2,
      nightStart: 16.9
    },
    atmosphere: {
      morning: { sky: '#d4dfec', fog: 0.0145, hemiSky: '#e8f0fa', hemiGround: '#9aa4b2', hemiInt: 0.98, ambInt: 0.42, sun: '#e8f0ff', sunInt: 0.95 },
      noon: { sky: '#c8d6e6', fog: 0.013, hemiSky: '#e6effa', hemiGround: '#a4aebc', hemiInt: 1.02, ambInt: 0.43, sun: '#f2f6ff', sunInt: 1.0 },
      sunset: { sky: '#9ba3be', fog: 0.016, hemiSky: '#c7c1d6', hemiGround: '#6f7588', hemiInt: 0.84, ambInt: 0.36, sun: '#d4b4a8', sunInt: 0.78 },
      night: { sky: '#0b1426', fog: 0.0175, hemiSky: '#465d85', hemiGround: '#2b3446', hemiInt: 0.74, ambInt: 0.32, sun: '#9cb7e6', sunInt: 0.42 }
    },
    particles: {
      mode: 'snow',
      color: '#f1f5f9',
      size: 0.24,
      opacity: 0.85,
      fallSpeed: 1.15,
      driftAmp: 0.7,
      count: 140
    }
  }
};

export function createDefaultSeasonCalendar() {
  return {
    year: 1,
    season: 'spring',
    dayInSeason: 1,
    lastFestivalKey: ''
  };
}

export function computeCalendarFromDay(day) {
  const safeDay = Math.max(1, Math.floor(Number(day) || 1));
  const zeroIdx = safeDay - 1;
  const year = Math.floor(zeroIdx / DAYS_PER_YEAR) + 1;
  const dayInYear = zeroIdx % DAYS_PER_YEAR;
  const seasonIdx = Math.floor(dayInYear / DAYS_PER_SEASON);
  const season = SEASON_ORDER[seasonIdx] || 'spring';
  const dayInSeason = (dayInYear % DAYS_PER_SEASON) + 1;
  return { year, season, dayInSeason, day: safeDay };
}

class SeasonAndCalendarSystem {
  constructor() {
    this._bound = false;
    this._bindEvents();
  }

  _bindEvents() {
    if (!isFeatureEnabled('seasonAndCalendarSystem')) return;
    if (this._bound) return;
    this._bound = true;

    eventBus.on('time:newDay', (payload) => {
      const { prevDay, day } = payload || {};
      this._handleNewDay(prevDay, day);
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
    const curDay = Math.max(1, Math.floor(Number(st.time?.day) || 1));
    const derived = computeCalendarFromDay(curDay);
    const raw = st.seasonCalendar && typeof st.seasonCalendar === 'object' ? st.seasonCalendar : {};

    st.seasonCalendar = {
      year: derived.year,
      season: derived.season,
      dayInSeason: derived.dayInSeason,
      lastFestivalKey: typeof raw.lastFestivalKey === 'string' ? raw.lastFestivalKey : ''
    };
    return st.seasonCalendar;
  }

  getCalendarInfo(dayOverride = null) {
    const cal = dayOverride !== null
      ? computeCalendarFromDay(dayOverride)
      : this.ensure();
    const meta = SEASON_META[cal.season] || SEASON_META.spring;
    return {
      year: cal.year,
      season: meta.id,
      dayInSeason: cal.dayInSeason,
      daysPerSeason: DAYS_PER_SEASON,
      daysRemainingInSeason: DAYS_PER_SEASON - cal.dayInSeason,
      icon: meta.icon,
      nameAr: meta.nameAr,
      nameDe: meta.nameDe,
      moodAr: meta.moodAr,
      labelAr: `السنة ${cal.year} • ${meta.icon} ${meta.nameAr}`,
      labelDe: `Jahr ${cal.year} • ${meta.icon} ${meta.nameDe}`,
      activeFestival: this.getActiveFestival(cal.season, cal.dayInSeason, cal.year)
    };
  }

  getSeasonMeta(seasonOverride = null) {
    const id = seasonOverride || this.ensure().season;
    return SEASON_META[id] || SEASON_META.spring;
  }

  getActiveFestival(seasonOverride = null, dayInSeasonOverride = null, yearOverride = null) {
    const cal = this.ensure();
    const season = seasonOverride || cal.season;
    const dayInSeason = Number.isFinite(Number(dayInSeasonOverride))
      ? Number(dayInSeasonOverride)
      : cal.dayInSeason;
    const year = Number.isFinite(Number(yearOverride)) ? Number(yearOverride) : cal.year;

    const meta = SEASON_META[season] || SEASON_META.spring;
    if (meta.festival && meta.festival.dayInSeason === dayInSeason) {
      return { ...meta.festival, year, season, key: `${year}_${season}_${meta.festival.id}` };
    }
    if (season === 'winter' && dayInSeason === DAYS_PER_SEASON) {
      return {
        id: 'neujahr',
        icon: '🎆',
        titleAr: 'Silvester / Neujahr — ليلة رأس السنة',
        titleDe: 'Silvester & Neujahr',
        descAr: 'بداية سنة جديدة في ألمانيا — أمنيات وفرص جديدة بانتظارك!',
        year,
        season,
        key: `${year}_winter_neujahr`
      };
    }
    return null;
  }

  getPhaseForHour(hour, seasonOverride = null) {
    const meta = this.getSeasonMeta(seasonOverride);
    const dl = meta.daylight;
    const h = Number.isFinite(Number(hour)) ? Number(hour) : 12;
    if (h < dl.sunrise || h >= dl.nightStart) return 'night';
    if (h < dl.morningEnd) return 'morning';
    if (h >= dl.sunsetStart) return 'sunset';
    return 'noon';
  }

  getSeasonVisualProfile(hourOverride = null, dayOverride = null) {
    const cal = dayOverride !== null ? computeCalendarFromDay(dayOverride) : this.ensure();
    const meta = SEASON_META[cal.season] || SEASON_META.spring;
    const hour = Number.isFinite(Number(hourOverride)) ? Number(hourOverride) : 12;
    const phase = this.getPhaseForHour(hour, meta.id);
    const colors = meta.atmosphere[phase] || meta.atmosphere.noon;

    return {
      season: meta.id,
      icon: meta.icon,
      phase,
      daylight: meta.daylight,
      sky: colors.sky,
      fogDensity: colors.fog,
      hemiSky: colors.hemiSky,
      hemiGround: colors.hemiGround,
      hemiIntensity: colors.hemiInt,
      ambientIntensity: colors.ambInt,
      sunColor: colors.sun,
      sunIntensity: colors.sunInt,
      exposure: phase === 'night' ? 0.96 : meta.id === 'winter' ? 0.98 : 1.01,
      particles: meta.particles
    };
  }

  getEconomicModifiers(seasonOverride = null) {
    const meta = this.getSeasonMeta(seasonOverride);
    return {
      season: meta.id,
      icon: meta.icon,
      nameAr: meta.nameAr,
      ...meta.economy
    };
  }

  getWeeklyRhythmInfo(dayOverride = null, hourOverride = null) {
    const t = gameState.state?.time || {};
    const safeDay = Math.max(1, Math.floor(Number(dayOverride ?? t.day) || 1));
    const y = Number(t.year) || 2026;
    const mo = Number(t.month) || 9;
    const dow = new Date(Date.UTC(y, mo - 1, safeDay)).getUTCDay(); // 0 Sun .. 6 Sat
    const rawMins = Number(t.minutes);
    const derivedHour = Number.isFinite(Number(t.hour))
      ? Number(t.hour) + (Number(t.minute) || 0) / 60
      : (Number.isFinite(rawMins) ? (((rawMins % 1440) + 1440) % 1440) / 60 : 8);
    const hour = Number.isFinite(Number(hourOverride)) ? Number(hourOverride) : derivedHour;

    const isSunday = dow === 0;
    const isFriday = dow === 5;
    const isSaturday = dow === 6;
    const isRuhezeit = hour >= 21 || hour < 7;
    const isLateNight = hour >= 23.5 || hour < 5;

    let badgeAr = '';
    let hintAr = '';
    if (isSunday) {
      badgeAr = '🌿 أحد هادئ (Ruhetag)';
      hintAr = 'تجنّب الشغل الثقيل اليوم لمكافأة 2× استعادة ذهن ومزاج إضافي.';
    } else if (isFriday && hour >= 16) {
      badgeAr = '🎉 مساء الجمعة (Feierabend)';
      hintAr = 'نهاية الأسبوع بدأت — وقت مثالي للراحة مع الأصدقاء.';
    } else if (isLateNight) {
      badgeAr = '🌙 سهر متأخر (Ruhezeit)';
      hintAr = 'السهر بعد 23:30 يراكم الإرهاق الذهني ويزعج هدوء البناية.';
    } else if (isRuhezeit) {
      badgeAr = '🕯️ ساعات الهدوء (Ruhezeit)';
      hintAr = 'النوم قبل 23:30 يمنحك مكافأة استعادة إضافية وصباحاً صافياً.';
    }

    return {
      day: safeDay,
      weekday: dow,
      hour,
      isSunday,
      isFriday,
      isSaturday,
      isWeekend: isSunday || isSaturday,
      isRuhetag: isSunday,
      isRuhezeit,
      isLateNight,
      badgeAr,
      hintAr
    };
  }

  _handleNewDay(prevDay, newDay) {
    const prevCal = computeCalendarFromDay(prevDay);
    const nextCal = computeCalendarFromDay(newDay);

    const st = gameState.state;
    const prevLastFest = st.seasonCalendar?.lastFestivalKey || '';
    st.seasonCalendar = {
      year: nextCal.year,
      season: nextCal.season,
      dayInSeason: nextCal.dayInSeason,
      lastFestivalKey: prevLastFest
    };

    const meta = SEASON_META[nextCal.season] || SEASON_META.spring;

    if (prevCal.year !== nextCal.year) {
      eventBus.emit(
        'ui:toast',
        `🎉 عام جديد! السنة ${nextCal.year} بدأت في ألمانيا — ${meta.icon} ${meta.nameAr} (${meta.nameDe})`
      );
      eventBus.emit('season:newYear', { year: nextCal.year, season: nextCal.season });
      worldMemorySystem.recordMemory({
        actorId: 'world',
        circle: 'social',
        type: 'milestone',
        day: nextCal.day,
        location: 'Berlin',
        sentiment: 'positive',
        weight: 5,
        summaryAr: `دخول السنة ${nextCal.year} لك في ألمانيا مع بداية ${meta.nameAr}.`,
        summaryDe: `Beginn von Jahr ${nextCal.year} in Deutschland (${meta.nameDe}).`,
        tags: ['season', 'new_year', nextCal.season],
        dedupeKey: `new_year_${nextCal.year}`
      });
    } else if (prevCal.season !== nextCal.season) {
      eventBus.emit(
        'ui:toast',
        `${meta.icon} دخل فصل ${meta.nameAr} (${meta.nameDe}) — ${meta.moodAr}`
      );
      eventBus.emit('season:changed', {
        prevSeason: prevCal.season,
        season: nextCal.season,
        year: nextCal.year
      });
    }

    const fest = this.getActiveFestival(nextCal.season, nextCal.dayInSeason, nextCal.year);
    if (fest && st.seasonCalendar.lastFestivalKey !== fest.key) {
      st.seasonCalendar.lastFestivalKey = fest.key;
      eventBus.emit('ui:toast', `${fest.icon} ${fest.titleAr} — ${fest.descAr}`);
      eventBus.emit('season:festival', fest);
      worldMemorySystem.recordMemory({
        actorId: 'world',
        circle: 'social',
        type: 'festival',
        day: nextCal.day,
        location: 'Berlin',
        sentiment: 'positive',
        weight: 3,
        summaryAr: `حضرت أجواء ${fest.titleAr} في شوارع برلين.`,
        summaryDe: `Stimmung beim ${fest.titleDe} in Berlin.`,
        tags: ['festival', fest.id, nextCal.season],
        dedupeKey: `fest_${fest.key}`
      });
    }

    eventBus.emit('hud:refresh');
  }
}

export const seasonAndCalendarSystem = new SeasonAndCalendarSystem();
