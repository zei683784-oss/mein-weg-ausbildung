import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { germanEconomySystem } from '../systems/GermanEconomySystem.js';

/* ============================================================================
 * RecurringCharacters.js
 * Phase 2A — Lightweight Human Layer Registry
 *  - Single deterministic source of truth for the 5 recognizable recurring NPCs.
 *  - Zero new WebGLRenderers, zero polling loops, zero per-frame allocations.
 *  - Does NOT import or activate any frozen FEATURE_FLAGS system.
 *  - Reuses existing lore, StylizedNPCBuilder options, ped_*.glb tints,
 *    TimeSystem weekday/clock, and GermanEconomySystem opening hours.
 *  - Currency references (if any) strictly use Euro (€).
 * ============================================================================ */

export const RECURRING_CHARACTERS = Object.freeze({
  herr_becker: Object.freeze({
    id: 'herr_becker',
    name: 'Herr Becker',
    gender: 'male',
    roleAr: 'جار البناية · Haus Nr. 14',
    roleDe: 'Nachbar · Hausgemeinschaft Nr. 14',
    roleEn: 'Neighbor · Building 14',
    personalityTag: 'orderly',
    backgroundAr: 'جار منظّم في Lindenstraße 14؛ يحب الالتزام بساعات الهدوء (Ruhezeit) والنظافة ويقدّر الجيران الملتزمين.',
    backgroundDe: 'Ordnungsliebender Nachbar in Nr. 14. Achtet auf Ruhezeit und Mülltrennung.',
    backgroundEn: 'Tidy neighbor in Building 14 who values quiet hours (Ruhezeit) and clear hallways.',
    primaryLocation: 'stairwell / street (Nr. 14)',
    appearance: Object.freeze({
      idx: 11,
      shirtCol: '#374151',
      pantsCol: '#1e293b',
      skinCol: '#ebc3a1',
      hairCol: '#64748b',
      collarCol: '#cbd5e1',
      hairStyle: 1,
      glasses: true,
      hasBackpack: false,
      hasLaptopBag: false,
      glbTint: '#424852'
    })
  }),

  tobias: Object.freeze({
    id: 'tobias',
    name: 'Tobias',
    gender: 'male',
    roleAr: 'عامل الكاشير · EDEKA Kasse 1',
    roleDe: 'Kassierer · EDEKA Kasse 1',
    roleEn: 'Cashier · EDEKA Checkout 1',
    personalityTag: 'practical',
    backgroundAr: 'يعمل في سوبرماركت EDEKA طوال أيام الإثنين–السبت؛ عملي وسريع ويذكّر الزبائن بقناني Pfand وعطلة الأحد.',
    backgroundDe: 'Freundlicher, flotter Kassierer bei EDEKA (Mo–Sa). Sonntags ist geschlossen.',
    backgroundEn: 'Practical, upbeat cashier at EDEKA (Mon–Sat). Closed on Sundays.',
    primaryLocation: 'edeka (Kasse 1)',
    appearance: Object.freeze({
      idx: 17,
      shirtCol: '#1d4ed8',
      pantsCol: '#1e293b',
      skinCol: '#f1c7a6',
      hairCol: '#5c3a21',
      capCol: '#1d4ed8',
      collarCol: '#facc15',
      hairStyle: 3,
      glasses: false,
      hasBackpack: false,
      hasLaptopBag: false,
      glbTint: '#2f4159'
    })
  }),

  lukas: Object.freeze({
    id: 'lukas',
    name: 'Lukas',
    gender: 'male',
    roleAr: 'زميل التدريب Azubi · TechNova IT',
    roleDe: 'Azubi-Kollege · TechNova IT',
    roleEn: 'Apprentice Colleague · TechNova IT',
    personalityTag: 'helpful',
    backgroundAr: 'زميلك في الأوسبيلدونغ؛ يمر بنفس ضغط الدراسة والعمل، ويركب الباص 42 صباحاً ومساءً.',
    backgroundDe: 'Dein Azubi-Kollege bei TechNova IT und in der Berufsschule. Pendelt mit Linie 42.',
    backgroundEn: 'Your fellow IT apprentice at TechNova IT and vocational school. Takes Bus 42.',
    primaryLocation: 'work / school / street (Bus 42 & Café)',
    appearance: Object.freeze({
      idx: 5,
      shirtCol: '#0369a1',
      pantsCol: '#1e293b',
      skinCol: '#e3b28e',
      hairCol: '#78350f',
      collarCol: '#e2e8f0',
      hairStyle: 0,
      glasses: false,
      hasBackpack: true,
      hasLaptopBag: false,
      glbTint: '#4f6780'
    })
  }),

  anna: Object.freeze({
    id: 'anna',
    name: 'Anna',
    gender: 'female',
    roleAr: 'جارة الحي ومرتادة موقف الباص 42',
    roleDe: 'Nachbarin · Haltestelle 42',
    roleEn: 'Neighborhood Regular · Bus Stop 42',
    personalityTag: 'calm',
    backgroundAr: 'جارة هادئة تدرس التصميم في الحي؛ تلتقيها غالباً عند موقف الباص 42 أو أمام مقهى Café am Markt.',
    backgroundDe: 'Ruhige Nachbarin und Designstudentin. Häufig an Haltestelle 42 oder beim Café.',
    backgroundEn: 'Calm design student living nearby. Often seen waiting for Bus 42 or near the café.',
    primaryLocation: 'street (Bus 42 & Café)',
    appearance: Object.freeze({
      idx: 2,
      shirtCol: '#1f4d3a',
      pantsCol: '#111827',
      skinCol: '#f1c7a6',
      hairCol: '#3b2416',
      collarCol: '#e2e8f0',
      hairStyle: 1,
      glasses: false,
      hasPhone: true,
      hasBackpack: false,
      glbTint: '#5c6e58'
    })
  }),

  frau_mueller: Object.freeze({
    id: 'frau_mueller',
    name: 'Frau Müller',
    gender: 'female',
    roleAr: 'صاحبة المخبز · Bäckerei Müller · 3. OG',
    roleDe: 'Inhaberin · Bäckerei Müller · 3. OG',
    roleEn: 'Bakery Owner · Bäckerei Müller',
    personalityTag: 'warm',
    backgroundAr: 'تسكن في الطابق الثالث من البناية 14 وتفتح مخبزها باكراً؛ الأحد صباحاً فقط (07:00–12:00).',
    backgroundDe: 'Wohnt im 3. OG von Nr. 14 und führt die Bäckerei (Sonntags nur 07:00–12:00).',
    backgroundEn: 'Lives on the 3rd floor of Building 14 and runs the bakery (Sundays 07:00–12:00 only).',
    primaryLocation: 'street (Bäckerei Müller)',
    appearance: Object.freeze({
      idx: 4,
      shirtCol: '#7f1d1d',
      pantsCol: '#292524',
      skinCol: '#ebc3a1',
      hairCol: '#5c4033',
      collarCol: '#fef3c7',
      hairStyle: 2,
      glasses: false,
      hasBag: true,
      hasBackpack: false,
      glbTint: '#6e3440'
    })
  })
});

export const RECURRING_CHARACTER_LIST = Object.freeze(Object.values(RECURRING_CHARACTERS));

export const RECURRING_CHARACTER_NAMES = new Set(
  RECURRING_CHARACTER_LIST.flatMap((c) => [c.name, `${c.name} (Azubi)`])
);

export const STREET_RECURRING_IDS = Object.freeze([
  'herr_becker',
  'frau_mueller',
  'lukas',
  'anna'
]);

/**
 * Reads the current deterministic game clock snapshot without allocating heavy objects.
 */
export function getScheduleClockSnapshot(overrides = null) {
  const dow = Number.isFinite(overrides?.dow)
    ? overrides.dow
    : timeSystem.getWeekdayInfo().index;
  const hour = Number.isFinite(overrides?.hour)
    ? overrides.hour
    : timeSystem.getNormalizedDayTime() * 24;
  return { dow, hour, isSunday: dow === 0, isWeekend: dow === 0 || dow === 6 };
}

/**
 * Returns the deterministic physical presence slot for a recurring character
 * in a specific scene (`street` | `stairwell` | `edeka` | `work` | `school`),
 * or `null` if the character is believably absent (home, off-shift, break, Ruhezeit).
 */
export function getRecurringCharacterSlot(charId, sceneId, clockOverrides = null) {
  const { dow, hour, isSunday, isWeekend } = getScheduleClockSnapshot(clockOverrides);

  if (charId === 'herr_becker') {
    if (sceneId === 'stairwell' && !isSunday && hour >= 8.5 && hour < 10.5) {
      return {
        charId,
        sceneId,
        slotKey: 'stairwell_eg',
        role: 'stand',
        x: -0.78,
        y: -2.8,
        z: -3.95,
        yaw: Math.PI / 2 - 0.25,
        hasBag: false,
        hasPhone: false,
        hasBackpack: false,
        boardsBus: false
      };
    }
    if (sceneId === 'street') {
      if (!isSunday && hour >= 10.5 && hour < 12.5) {
        return {
          charId,
          sceneId,
          slotKey: 'nr14_weekday',
          role: 'recurringWait',
          x: -12.8,
          y: 0.14,
          z: 4.55,
          yaw: Math.PI + 0.35,
          hasBag: true,
          hasPhone: false,
          hasBackpack: false,
          boardsBus: false
        };
      }
      if (isSunday && hour >= 10.0 && hour < 11.5) {
        return {
          charId,
          sceneId,
          slotKey: 'nr14_sunday',
          role: 'recurringWait',
          x: -12.8,
          y: 0.14,
          z: 4.55,
          yaw: Math.PI + 0.28,
          hasBag: false,
          hasPhone: false,
          hasBackpack: false,
          boardsBus: false
        };
      }
    }
    return null;
  }

  if (charId === 'tobias') {
    if (sceneId === 'edeka') {
      const open = Number.isFinite(clockOverrides?.dow)
        ? (!isSunday && hour >= 7.0 && hour < 22.0)
        : germanEconomySystem.isEdekaOpen(null, hour);
      if (open) {
        return {
          charId,
          sceneId,
          slotKey: 'kasse_1',
          role: 'cashier',
          // Local coordinates inside Kasse 1 group at (3.55, 0, 2.55)
          x: 0.68,
          y: 0,
          z: 0.75,
          yaw: -Math.PI / 2,
          hasBag: false,
          hasPhone: false,
          hasBackpack: false,
          boardsBus: false
        };
      }
    }
    return null;
  }

  if (charId === 'lukas') {
    if (!isWeekend) {
      if (sceneId === 'street' && hour >= 7.25 && hour < 8.5) {
        return {
          charId,
          sceneId,
          slotKey: 'bus_morning',
          role: 'busWait',
          x: 12.1,
          y: 0.14,
          z: 4.45,
          yaw: Math.PI - 0.22,
          hasBag: false,
          hasPhone: false,
          hasBackpack: true,
          boardsBus: true
        };
      }
      if (sceneId === 'street' && hour >= 16.5 && hour < 18.5) {
        return {
          charId,
          sceneId,
          slotKey: 'bus_evening',
          role: 'busWait',
          x: 12.1,
          y: 0.14,
          z: 4.45,
          yaw: Math.PI - 0.22,
          hasBag: false,
          hasPhone: false,
          hasBackpack: true,
          boardsBus: true
        };
      }
      if (sceneId === 'work' && hour >= 8.5 && hour < 16.5) {
        return {
          charId,
          sceneId,
          slotKey: 'technova_coffee',
          role: 'stand',
          x: 4.95,
          y: 0,
          z: 4.05,
          yaw: -Math.PI * 0.72,
          hasBag: false,
          hasPhone: false,
          hasBackpack: false,
          boardsBus: false
        };
      }
      if (sceneId === 'school' && hour >= 8.5 && hour < 16.5) {
        return {
          charId,
          sceneId,
          slotKey: 'room204_desk',
          role: 'seated',
          x: 3.45,
          y: 0,
          z: -1.86,
          yaw: Math.PI,
          seated: true,
          hasBag: false,
          hasPhone: false,
          hasBackpack: false,
          boardsBus: false
        };
      }
    } else if (sceneId === 'street' && hour >= 13.0 && hour < 18.5) {
      return {
        charId,
        sceneId,
        slotKey: 'cafe_weekend',
        role: 'recurringWait',
        x: 3.55,
        y: 0.14,
        z: -8.65,
        yaw: 0.35,
        hasBag: false,
        hasPhone: false,
        hasBackpack: false,
        boardsBus: false
      };
    }
    return null;
  }

  if (charId === 'anna') {
    if (sceneId !== 'street') return null;
    if (!isSunday) {
      if ((hour >= 7.5 && hour < 9.5) || (hour >= 17.0 && hour < 19.5)) {
        return {
          charId,
          sceneId,
          slotKey: hour < 12 ? 'bus_morning' : 'bus_evening',
          role: 'busWait',
          x: 10.2,
          y: 0.14,
          z: 4.55,
          yaw: Math.PI,
          hasBag: false,
          hasPhone: true,
          hasBackpack: false,
          boardsBus: false
        };
      }
      if (hour >= 14.5 && hour < 17.0) {
        return {
          charId,
          sceneId,
          slotKey: 'cafe_afternoon',
          role: 'recurringWait',
          x: -2.35,
          y: 0.14,
          z: -8.65,
          yaw: 0.25,
          hasBag: false,
          hasPhone: true,
          hasBackpack: false,
          boardsBus: false
        };
      }
    } else if (hour >= 11.0 && hour < 14.5) {
      return {
        charId,
        sceneId,
        slotKey: 'cafe_sunday',
        role: 'recurringWait',
        x: -2.35,
        y: 0.14,
        z: -8.65,
        yaw: 0.22,
        hasBag: false,
        hasPhone: true,
        hasBackpack: false,
        boardsBus: false
      };
    }
    return null;
  }

  if (charId === 'frau_mueller') {
    if (sceneId !== 'street') return null;
    const bakeryOpen = Number.isFinite(clockOverrides?.dow)
      ? (isSunday ? (hour >= 7.0 && hour < 12.0) : (hour >= 6.5 && hour < 18.5))
      : germanEconomySystem.isBakeryOpen(null, hour);
    if (!bakeryOpen) return null;

    // Short believable lunch break on Mon–Sat (13:00–14:00)
    if (!isSunday && hour >= 13.0 && hour < 14.0) return null;

    return {
      charId,
      sceneId,
      slotKey: isSunday ? 'bakery_sunday' : 'bakery_shift',
      role: 'recurringWait',
      x: -2.2,
      y: 0.14,
      z: 4.75,
      yaw: Math.PI + 0.42,
      hasBag: true,
      hasPhone: false,
      hasBackpack: false,
      boardsBus: false
    };
  }

  return null;
}

/**
 * Brief single-line greeting (no full dialogue trees — Phase 2A scope).
 */
export function getRecurringGreeting(charId, { dow = 1, hour = 9, rain = 0, lang = 'ar' } = {}) {
  const isSunday = dow === 0;
  const pick = (ar, de, en) => (lang === 'de' ? de : lang === 'en' ? en : ar);

  if (charId === 'herr_becker') {
    if (isSunday) {
      return pick(
        'Herr Becker: "Sonntag ist Ruhetag! يوم أحد هادئ للجميع."',
        'Herr Becker: "Schönen ruhigen Sonntag!"',
        'Herr Becker: "Have a quiet Sunday!"'
      );
    }
    if (hour < 10.5) {
      return pick(
        'Herr Becker: "Guten Morgen! انتبه للهدوء بعد 22:00 وفرز النفايات تمام؟"',
        'Herr Becker: "Guten Morgen! Alles ordentlich im Hausflur?"',
        'Herr Becker: "Good morning! Hallway looks tidy today."'
      );
    }
    return pick(
      'Herr Becker: "Hallo Nachbar! طقس لطيف اليوم أمام Nr. 14."',
      'Herr Becker: "Hallo Nachbar! Alles gut in Nr. 14?"',
      'Herr Becker: "Hello neighbor! Everything good in Nr. 14?"'
    );
  }

  if (charId === 'tobias') {
    return pick(
      'Tobias: "Hallo! تفضل عند Kasse 1 — لا تنسَ قناني Pfand (0,25 € لكل وحدة)."',
      'Tobias: "Hallo! Bei Fragen einfach an Kasse 1 melden."',
      'Tobias: "Hi! Drop by Checkout 1 — don’t forget Pfand (€0.25 each)."'
    );
  }

  if (charId === 'lukas') {
    if (dow === 0 || dow === 6) {
      return pick(
        'Lukas: "هلا! استراحة أسبوعية أخيراً بعيداً عن التذاكر والسيرفرات."',
        'Lukas: "Endlich Wochenende — raus aus dem Serverraum!"',
        'Lukas: "Weekend at last — break from the server room!"'
      );
    }
    if (hour >= 8.5 && hour < 16.5) {
      return pick(
        'Lukas: "هلا! قهوة سريعة قبل ما نكمّل تذاكر اليوم؟"',
        'Lukas: "Hey! Kurzer Kaffee bevor wir die Tickets machen?"',
        'Lukas: "Hey! Quick coffee before tackling today’s tickets?"'
      );
    }
    return pick(
      'Lukas: "Guten Morgen! الباص 42 قرب يوصل — جاهز لدوام TechNova؟"',
      'Lukas: "Bus 42 kommt gleich — bereit für TechNova?"',
      'Lukas: "Bus 42 is almost here — ready for TechNova?"'
    );
  }

  if (charId === 'anna') {
    if (rain > 0.3) {
      return pick(
        'Anna: "مطر خفيف اليوم… الباص 42 أكيد بيتأخر دقيقتين!"',
        'Anna: "Typischer Regen — Bus 42 hat bestimmt 2 Min. Verspätung!"',
        'Anna: "Light rain today — Bus 42 is surely 2 mins late!"'
      );
    }
    if (hour >= 14.5 && hour < 17.0 || (isSunday && hour >= 11.0)) {
      return pick(
        'Anna: "Hallo! القهوة هون عند Café am Markt ممتازة جداً."',
        'Anna: "Hallo! Der Kaffee hier am Markt ist super."',
        'Anna: "Hi! The coffee here at Café am Markt is great."'
      );
    }
    return pick(
      'Anna: "Hallo! أنتظر الباص 42 — يوم موفق!"',
      'Anna: "Hallo! Ich warte auf Linie 42 — schönen Tag!"',
      'Anna: "Hi! Waiting for Bus 42 — have a good day!"'
    );
  }

  if (charId === 'frau_mueller') {
    if (isSunday) {
      return pick(
        'Frau Müller: "Guten Morgen! نفتح الأحد فقط من 07:00 إلى 12:00 — بريتزل طازج!"',
        'Frau Müller: "Sonntags nur 07:00–12:00 geöffnet — frische Brötchen!"',
        'Frau Müller: "Sundays 07:00–12:00 only — fresh rolls while they last!"'
      );
    }
    return pick(
      'Frau Müller: "Guten Morgen يا جار! بريتزل طازج وقهوة دافية بـ 4 €."',
      'Frau Müller: "Guten Morgen! Frische Brezel & Kaffee für 4 €."',
      'Frau Müller: "Good morning! Fresh pretzel & coffee for €4."'
    );
  }

  return pick('Hallo!', 'Hallo!', 'Hello!');
}

/* ============================================================================
 * Phase 2B — Persistent Encounter Memory Helpers (outside frozen FEATURE_FLAGS)
 * ============================================================================ */

function _ensureEncounterBucket() {
  const root = gameState.state || (gameState.state = {});
  if (!root.encounterMemory || typeof root.encounterMemory !== 'object') {
    root.encounterMemory = {};
  }
  return root.encounterMemory;
}

export function getEncounterRecord(charId) {
  if (!charId || !RECURRING_CHARACTERS[charId]) {
    return { met: false, encounterCount: 0, lastMetDay: 0, lastTopic: '', lastOpeningId: '' };
  }
  const bucket = _ensureEncounterBucket();
  const raw = bucket[charId];
  if (!raw || typeof raw !== 'object') {
    const clean = { met: false, encounterCount: 0, lastMetDay: 0, lastTopic: '', lastOpeningId: '' };
    bucket[charId] = clean;
    return { ...clean };
  }
  const count = Number.isFinite(Number(raw.encounterCount)) ? Math.max(0, Math.floor(Number(raw.encounterCount))) : 0;
  return {
    met: Boolean(raw.met || count > 0),
    encounterCount: count,
    lastMetDay: Number.isFinite(Number(raw.lastMetDay)) ? Math.max(0, Math.floor(Number(raw.lastMetDay))) : 0,
    lastTopic: typeof raw.lastTopic === 'string' ? raw.lastTopic : '',
    lastOpeningId: typeof raw.lastOpeningId === 'string' ? raw.lastOpeningId : ''
  };
}

export function recordEncounterOpen(charId, { day = null, openingId = '' } = {}) {
  if (!charId || !RECURRING_CHARACTERS[charId]) return null;
  const bucket = _ensureEncounterBucket();
  const prev = getEncounterRecord(charId);
  const resolvedDay = Number.isFinite(Number(day)) && Number(day) >= 1
    ? Math.floor(Number(day))
    : Math.max(1, Math.floor(Number(gameState.state?.time?.day) || 1));
  const next = {
    met: true,
    encounterCount: prev.encounterCount + 1,
    lastMetDay: resolvedDay,
    lastTopic: prev.lastTopic,
    lastOpeningId: typeof openingId === 'string' ? openingId.slice(0, 64) : prev.lastOpeningId
  };
  bucket[charId] = next;
  return { ...next };
}

export function recordEncounterTopic(charId, topicKey) {
  if (!charId || !RECURRING_CHARACTERS[charId]) return null;
  const bucket = _ensureEncounterBucket();
  const prev = getEncounterRecord(charId);
  const next = {
    ...prev,
    met: true,
    lastTopic: typeof topicKey === 'string' ? topicKey.slice(0, 64) : prev.lastTopic
  };
  bucket[charId] = next;
  return { ...next };
}

