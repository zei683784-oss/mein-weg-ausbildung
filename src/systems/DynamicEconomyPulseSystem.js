import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { isFeatureEnabled } from '../core/FeatureFlags.js';
import { seasonAndCalendarSystem } from './SeasonAndCalendarSystem.js';
import { worldMemorySystem } from './WorldMemorySystem.js';
import { innerLifeSystem } from './InnerLifeSystem.js';

/* ============================================================================
 * DynamicEconomyPulseSystem.js
 * Phase 3A: Dynamic Living Economy, Macro Market Cycles & Housing Upgrade.
 *  - Shifts organically every 7–14 days, lightly coupled with seasons.
 *  - Zero per-frame allocations; strictly event-driven.
 *  - Clean helpers for GermanEconomySystem, CareerPathSystem, and Phone OS.
 * ============================================================================ */

export const MARKET_CYCLES = {
  stable: {
    id: 'stable',
    icon: '⚖️',
    nameAr: 'استقرار طبيعي',
    nameDe: 'Stabile Marktlage',
    summaryAr: 'إيجارات وفواتير متوازنة وطلب اعتيادي على المهام التقنية.',
    color: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.16)',
    border: 'rgba(56, 189, 248, 0.42)',
    prices: {
      utilities: 1.0,
      living: 1.0,
      rentNewLease: 1.0,
      studioOverhead: 1.0
    },
    freelanceMultiplier: 1.0,
    demandLevel: 'normal'
  },
  boom: {
    id: 'boom',
    icon: '📈',
    nameAr: 'انتعاش تقني',
    nameDe: 'Tech-Boom',
    summaryAr: 'طلب قوي على المطورين وعوائد Freelance والعقود أعلى بـ +15%.',
    color: '#4ade80',
    bg: 'rgba(74, 222, 128, 0.16)',
    border: 'rgba(74, 222, 128, 0.45)',
    prices: {
      utilities: 1.0,
      living: 1.02,
      rentNewLease: 1.04,
      studioOverhead: 1.03
    },
    freelanceMultiplier: 1.15,
    demandLevel: 'high'
  },
  inflation: {
    id: 'inflation',
    icon: '🔥',
    nameAr: 'ضغط غلاء',
    nameDe: 'Inflation & Preisdruck',
    summaryAr: 'ارتفاع ملحوظ في تكاليف الكهرباء والمعيشة (+11%–13%) وضغط على الإيجارات الجديدة.',
    color: '#fb923c',
    bg: 'rgba(251, 146, 60, 0.16)',
    border: 'rgba(251, 146, 60, 0.45)',
    prices: {
      utilities: 1.13,
      living: 1.11,
      rentNewLease: 1.10,
      studioOverhead: 1.12
    },
    freelanceMultiplier: 1.03,
    demandLevel: 'moderate'
  },
  tight_market: {
    id: 'tight_market',
    icon: '🎯',
    nameAr: 'سوق تنافسي',
    nameDe: 'Angespannter Markt',
    summaryAr: 'المشاريع أقل توفراً — لكن أصحاب السمعة العالية في العمل والسوق يحتفظون بأفضل العوائد.',
    color: '#c084fc',
    bg: 'rgba(192, 132, 252, 0.16)',
    border: 'rgba(192, 132, 252, 0.45)',
    prices: {
      utilities: 1.02,
      living: 1.03,
      rentNewLease: 1.02,
      studioOverhead: 1.04
    },
    freelanceMultiplier: 0.92,
    demandLevel: 'tight'
  }
};

export const MARKET_CYCLE_IDS = Object.keys(MARKET_CYCLES);

export const HOUSING_TIERS = {
  wg_room: {
    id: 'wg_room',
    icon: '🚪',
    titleAr: 'غرفة WG (Lindenstraße 14)',
    titleDe: 'WG-Zimmer (Lindenstraße 14)',
    baseRent: 420,
    deposit: 0,
    minSchufa: 0,
    dailyDebtRelief: 0,
    dailyMoodBoost: 0
  },
  modern_studio: {
    id: 'modern_studio',
    icon: '🏡',
    titleAr: 'شقة 2-Zimmer Altbau',
    titleDe: '2-Zimmer Altbau (Prenzlauer Berg)',
    baseRent: 640,
    deposit: 650,
    minSchufa: 78,
    dailyDebtRelief: 3,
    dailyMoodBoost: 3
  }
};

export function createDefaultDynamicEconomy() {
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

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function addLedgerTransaction(title, amount) {
  const c = gameState.state.career;
  const day = Number(gameState.state.time?.day) || 1;
  if (c && Array.isArray(c.transactions)) {
    c.transactions.unshift({
      day,
      title,
      amount: Math.round(amount * 100) / 100
    });
    if (c.transactions.length > 20) c.transactions.length = 20;
  }
}

class DynamicEconomyPulseSystem {
  constructor() {
    this._bound = false;
    this._bindEvents();
  }

  _bindEvents() {
    if (!isFeatureEnabled('dynamicEconomyPulseSystem')) return;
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
    const base = createDefaultDynamicEconomy();
    if (!st.dynamicEconomy || typeof st.dynamicEconomy !== 'object') {
      st.dynamicEconomy = base;
    }

    const de = st.dynamicEconomy;
    if (!MARKET_CYCLES[de.cycleId]) de.cycleId = base.cycleId;
    if (!HOUSING_TIERS[de.housingTier]) de.housingTier = base.housingTier;
    const curDay = Math.max(1, Math.floor(Number(st.time?.day) || 1));
    if (!Number.isFinite(Number(de.cycleStartDay)) || de.cycleStartDay < 1) {
      de.cycleStartDay = curDay;
    }
    if (!Number.isFinite(Number(de.nextShiftDay)) || de.nextShiftDay < 1) {
      de.nextShiftDay = de.cycleStartDay + 8;
    }
    if (!Number.isFinite(Number(de.cycleSeq)) || de.cycleSeq < 1) {
      de.cycleSeq = 1;
    }
    if (!Number.isFinite(Number(de.signedLeaseRent)) || de.signedLeaseRent < 200) {
      de.signedLeaseRent = HOUSING_TIERS[de.housingTier].baseRent;
    }
    if (!Number.isFinite(Number(de.lastHousingComfortDay))) {
      de.lastHousingComfortDay = 0;
    }
    return de;
  }

  getCurrentCycleMeta() {
    const de = this.ensure();
    return MARKET_CYCLES[de.cycleId] || MARKET_CYCLES.stable;
  }

  getPriceMultiplier(category = 'utilities') {
    const meta = this.getCurrentCycleMeta();
    const val = meta.prices?.[category];
    return Number.isFinite(Number(val)) ? Number(val) : 1.0;
  }

  getFreelanceRateMultiplier() {
    const meta = this.getCurrentCycleMeta();
    let mult = meta.freelanceMultiplier || 1.0;

    if (meta.id === 'tight_market') {
      const workRep = worldMemorySystem.getCircleScore('work');
      const marketRep = worldMemorySystem.getCircleScore('market');
      const bestRep = Math.max(workRep, marketRep);
      if (bestRep >= 78) mult += 0.22; // rewards high reputation strongly
      else if (bestRep >= 65) mult += 0.12;
      else if (bestRep < 45) mult -= 0.06;
    }

    return Math.round(clamp(mult, 0.8, 1.25) * 100) / 100;
  }

  getHousingTier() {
    return this.ensure().housingTier;
  }

  getHousingMeta(tierOverride = null) {
    const tier = tierOverride || this.getHousingTier();
    return HOUSING_TIERS[tier] || HOUSING_TIERS.wg_room;
  }

  getCurrentCycleRent() {
    const de = this.ensure();
    if (de.housingTier === 'modern_studio') {
      return Math.round((Number(de.signedLeaseRent) || HOUSING_TIERS.modern_studio.baseRent) * 100) / 100;
    }
    return HOUSING_TIERS.wg_room.baseRent;
  }

  getRentMarketSnapshot() {
    const de = this.ensure();
    const cycle = this.getCurrentCycleMeta();
    const currentHousing = HOUSING_TIERS[de.housingTier] || HOUSING_TIERS.wg_room;
    const altbau = HOUSING_TIERS.modern_studio;
    const newLeaseRent = Math.round(altbau.baseRent * this.getPriceMultiplier('rentNewLease'));
    const schufa = Math.max(0, Math.min(100, Math.round(Number(gameState.state.economy?.schufa) || 72)));
    const money = Math.round((Number(gameState.state.player?.money) || 0) * 100) / 100;

    // Phase 3B Vitamin B personal recommendation discount / SCHUFA ease
    const vbPerks = gameState.state.socialGraph?.vitaminB?.activePerks || {};
    const vbDiscount = Math.max(0, Math.min(250, Math.round(Number(vbPerks.altbauDiscount) || 0)));
    const vbSchufaEase = Math.max(0, Math.min(12, Math.round(Number(vbPerks.altbauSchufaEase) || 0)));
    const effectiveDeposit = Math.max(250, altbau.deposit - vbDiscount);
    const effectiveMinSchufa = Math.max(60, altbau.minSchufa - vbSchufaEase);

    const alreadyUpgraded = de.housingTier === 'modern_studio';
    const hasSchufa = schufa >= effectiveMinSchufa;
    const hasDeposit = money >= effectiveDeposit;
    const canUpgrade = !alreadyUpgraded && hasSchufa && hasDeposit;

    let hintAr = '';
    if (alreadyUpgraded) {
      hintAr = 'تسكن حالياً في شقة 2-Zimmer Altbau — هدوء وراحة نفسية يومية.';
    } else if (!hasSchufa && !hasDeposit) {
      hintAr = `تحتاج SCHUFA قوية (≥ ${effectiveMinSchufa}) وتأميناً بقيمة ${effectiveDeposit} € للتوقيع.`;
    } else if (!hasSchufa) {
      hintAr = `ارفع تصنيف SCHUFA إلى ${effectiveMinSchufa}+ عبر سداد الفواتير بانتظام.`;
    } else if (!hasDeposit) {
      hintAr = `وفّر مبلغ التأمين (${effectiveDeposit} €) لإتمام عقد الإيجار الجديد.`;
    } else {
      hintAr = 'أنت مؤهل الآن لتوقيع عقد 2-Zimmer Altbau!';
    }

    return {
      housingTier: de.housingTier,
      currentTitleAr: currentHousing.titleAr,
      currentTitleDe: currentHousing.titleDe,
      currentIcon: currentHousing.icon,
      currentRent: this.getCurrentCycleRent(),
      altbauRentIfSignedNow: newLeaseRent,
      altbauDeposit: effectiveDeposit,
      altbauMinSchufa: effectiveMinSchufa,
      baseDeposit: altbau.deposit,
      baseMinSchufa: altbau.minSchufa,
      vitaminBApplied: vbDiscount > 0 || vbSchufaEase > 0,
      vitaminBDiscount: vbDiscount,
      vitaminBSchufaEase: vbSchufaEase,
      altbauDailyDebtRelief: altbau.dailyDebtRelief,
      altbauDailyMoodBoost: altbau.dailyMoodBoost,
      pressurePct: Math.round((this.getPriceMultiplier('rentNewLease') - 1) * 100),
      cycleId: cycle.id,
      cycleNameAr: cycle.nameAr,
      alreadyUpgraded,
      hasSchufa,
      hasDeposit,
      canUpgrade,
      hintAr
    };
  }

  getEconomyHeadline() {
    const de = this.ensure();
    const cycle = this.getCurrentCycleMeta();
    const curDay = Math.max(1, Math.floor(Number(gameState.state.time?.day) || 1));
    const daysLeft = Math.max(1, de.nextShiftDay - curDay);
    const freelancePct = Math.round((this.getFreelanceRateMultiplier() - 1) * 100);
    const utilPct = Math.round((this.getPriceMultiplier('utilities') - 1) * 100);

    return {
      cycleId: cycle.id,
      icon: cycle.icon,
      nameAr: cycle.nameAr,
      nameDe: cycle.nameDe,
      summaryAr: cycle.summaryAr,
      pillText: `${cycle.icon} ${cycle.nameAr}`,
      color: cycle.color,
      bg: cycle.bg,
      border: cycle.border,
      demandLevel: cycle.demandLevel,
      freelanceMultiplier: this.getFreelanceRateMultiplier(),
      freelanceDeltaPct: freelancePct,
      utilitiesDeltaPct: utilPct,
      daysUntilNextShift: daysLeft
    };
  }

  upgradeHousingToAltbau() {
    const de = this.ensure();
    if (de.housingTier === 'modern_studio') {
      return { ok: false, msg: '✅ أنت تسكن بالفعل في شقة 2-Zimmer Altbau!' };
    }

    const snap = this.getRentMarketSnapshot();
    if (!snap.hasSchufa) {
      return { ok: false, msg: `🔒 المؤجر يطلب تصنيف SCHUFA لا يقل عن ${snap.altbauMinSchufa} (حالي: ${gameState.state.economy?.schufa ?? 72}).` };
    }
    if (!snap.hasDeposit) {
      return { ok: false, msg: `💸 تحتاج مبلغ التأمين (${snap.altbauDeposit} €) لتوقيع العقد.` };
    }

    const curDay = Math.max(1, Math.floor(Number(gameState.state.time?.day) || 1));
    const player = gameState.state.player;
    player.money = Math.round(((Number(player.money) || 0) - snap.altbauDeposit) * 100) / 100;
    player.livingSituation = 'altbau_2z';

    de.housingTier = 'modern_studio';
    de.signedLeaseRent = snap.altbauRentIfSignedNow;
    de.leaseSignedDay = curDay;
    de.lastHousingComfortDay = curDay;

    addLedgerTransaction('🔑 تأمين عقد 2-Zimmer Altbau (Kaution)', -snap.altbauDeposit);

    if (player.needs) {
      player.needs.mood = Math.min(100, (Number(player.needs.mood) || 75) + 18);
      player.needs.stress = Math.max(0, (Number(player.needs.stress) || 20) - 14);
    }
    innerLifeSystem.relieveCognitiveDebt(12, 'altbau_move');

    worldMemorySystem.shiftCircle('neighborhood', 8, 'انتقال إلى شقة 2-Zimmer Altbau');
    worldMemorySystem.recordMemory({
      actorId: 'herr_becker',
      circle: 'neighborhood',
      type: 'milestone',
      day: curDay,
      location: 'Prenzlauer Berg',
      sentiment: 'positive',
      weight: 8,
      summaryAr: `انتقلت من غرفة الـ WG إلى شقتك الخاصة 2-Zimmer Altbau بإيجار ${de.signedLeaseRent} €/دورة.`,
      summaryDe: `Umzug in eine eigene 2-Zimmer Altbau-Wohnung (${de.signedLeaseRent} € Warmmiete).`,
      tags: ['housing', 'altbau', 'upgrade', 'milestone'],
      dedupeKey: 'housing_altbau_signed'
    });

    eventBus.emit('economy:housingUpgraded', {
      housingTier: de.housingTier,
      signedLeaseRent: de.signedLeaseRent,
      deposit: snap.altbauDeposit,
      day: curDay
    });
    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');

    return {
      ok: true,
      msg: `🏡 مبروك! وقّعت عقد 2-Zimmer Altbau (-${snap.altbauDeposit} € تأمين · إيجار ${de.signedLeaseRent} €/دورة · راحة ذهنية يومية)!`
    };
  }

  /**
   * Forces a shift to a specific market cycle (or picks the next weighted one).
   * Useful for deterministic simulation tests and internal transitions.
   */
  shiftMarketCycle(targetCycleId = null, currentDayOverride = null) {
    const de = this.ensure();
    const curDay = Math.max(1, Math.floor(Number(currentDayOverride ?? gameState.state.time?.day) || 1));
    const prevCycleId = de.cycleId;
    const nextId = targetCycleId && MARKET_CYCLES[targetCycleId]
      ? targetCycleId
      : this._pickNextCycle(prevCycleId, curDay);

    const spanDays = 8 + ((de.cycleSeq * 3 + curDay) % 5); // 8..12 days (~1–2 weeks)
    de.cycleId = nextId;
    de.cycleStartDay = curDay;
    de.nextShiftDay = curDay + spanDays;
    de.cycleSeq += 1;

    const meta = MARKET_CYCLES[nextId];
    if (nextId !== prevCycleId) {
      eventBus.emit('economy:marketCycleChanged', {
        prevCycleId,
        cycleId: nextId,
        meta,
        day: curDay,
        nextShiftDay: de.nextShiftDay
      });
      eventBus.emit('ui:toast', `📊 نبض السوق: ${meta.icon} ${meta.nameAr} — ${meta.summaryAr}`);
      eventBus.emit('hud:refresh');
      eventBus.emit('phone:badge');
    }

    return meta;
  }

  _pickNextCycle(prevCycleId, curDay) {
    const cal = seasonAndCalendarSystem.getCalendarInfo(curDay);
    const season = cal.season || 'spring';

    // Weighted pool lightly coupled to German seasons
    const weights = {
      stable: 2,
      boom: season === 'spring' || season === 'summer' ? 3 : 1,
      inflation: season === 'winter' || season === 'autumn' ? 3 : 1,
      tight_market: season === 'winter' ? 2 : 1
    };

    // Avoid repeating the exact same cycle
    weights[prevCycleId] = 0;

    const pool = [];
    for (const id of MARKET_CYCLE_IDS) {
      const w = weights[id] || 0;
      for (let i = 0; i < w; i++) pool.push(id);
    }

    if (pool.length === 0) return 'stable';
    const seed = (curDay * 7 + (this.ensure().cycleSeq || 1) * 13) % pool.length;
    return pool[seed];
  }

  _handleNewDay(_prevDay, newDay) {
    const de = this.ensure();
    const curDay = Math.max(1, Math.floor(Number(newDay) || 1));

    // 1. Shift macro market cycle every 1–2 weeks
    if (curDay >= de.nextShiftDay) {
      this.shiftMarketCycle(null, curDay);
    }

    // 2. Apply daily comfort benefit if player upgraded to 2-Zimmer Altbau
    if (de.housingTier === 'modern_studio' && de.lastHousingComfortDay !== curDay) {
      de.lastHousingComfortDay = curDay;
      const meta = HOUSING_TIERS.modern_studio;
      innerLifeSystem.relieveCognitiveDebt(meta.dailyDebtRelief, 'altbau_comfort');
      const needs = gameState.state.player?.needs;
      if (needs) {
        needs.mood = Math.min(100, (Number(needs.mood) || 75) + meta.dailyMoodBoost);
      }
    }
  }
}

export const dynamicEconomyPulseSystem = new DynamicEconomyPulseSystem();
