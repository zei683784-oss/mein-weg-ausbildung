import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { seasonAndCalendarSystem } from './SeasonAndCalendarSystem.js';
import { dynamicEconomyPulseSystem } from './DynamicEconomyPulseSystem.js';
import { isFeatureEnabled } from '../core/FeatureFlags.js';

/* ============================================================================
 * GermanEconomySystem.js
 * Comprehensive German Economy, SCHUFA Credit Score, Bills & Daily Rules:
 *  - Real days of the week synced to game date (Sonntagsruhe & Saturday reminder)
 *  - Realistic recurring German bills: Warmmiete, Strom & WLAN, Deutschlandticket, ARD ZDF GEZ
 *  - SCHUFA score tracking (0–100, default 72) with Mahnungen & late fees
 *  - One-tap SEPA Überweisung execution with audio feedback
 *  - Ruhezeit quiet hours monitoring (22:00–07:00) with neighborReputation (0–100)
 * ============================================================================ */

const CYCLE_DAYS = 7; // 1 full German week = 1 billing cycle / month
export const BASE_RENT_EUR = 420.00;
export const BASE_STROM_EUR = 55.00;
export const TICKET_EUR = 49.00;
export const GEZ_EUR = 18.36;
export const RUHEZEIT_START = 22;
export const RUHEZEIT_END = 7;

export const WEEKDAYS_AR = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const WEEKDAYS_DE_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
export const WEEKDAYS_DE_FULL = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

import { getSharedAudioContext, resumeSharedAudioContext } from './AudioAndPhone.js';

function getEcoAudioCtx() {
  try {
    return resumeSharedAudioContext?.() || getSharedAudioContext?.() || null;
  } catch {
    return null;
  }
}

function playSound(type) {
  const ctx = getEcoAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  try {
    if (type === 'sepa') {
      // Pleasant banking transaction chime (ascending major triad)
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.08);
        g.gain.setValueAtTime(0.001, now + i * 0.08);
        g.gain.exponentialRampToValueAtTime(0.07, now + i * 0.08 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.08 + 0.22);
        osc.connect(g).connect(ctx.destination);
        osc.start(now + i * 0.08);
        osc.stop(now + i * 0.08 + 0.25);
      });
    } else if (type === 'knock') {
      // Heavy wall knocking thud for Ruhezeit complaint
      [0, 0.16, 0.32].forEach((delay) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(110, now + delay);
        osc.frequency.exponentialRampToValueAtTime(45, now + delay + 0.1);
        g.gain.setValueAtTime(0.09, now + delay);
        g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.12);
        osc.connect(g).connect(ctx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + 0.14);
      });
    } else if (type === 'warn') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(180, now + 0.2);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
    }
  } catch {
    // Ignore audio context errors
  }
}

class GermanEconomySystem {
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
      const { day, hour } = payload || {};
      this._checkSaturdayReminder(day, hour);
    });

    eventBus.on('state:loaded', () => {
      this.ensure();
    });

    eventBus.on('state:reset', () => {
      this.ensure();
    });

    eventBus.on('economy:deferBill', (payload) => {
      this.addDeferredBill(payload || {});
    });
  }

  ensure() {
    const st = gameState.state;
    if (!st.economy || typeof st.economy !== 'object') {
      st.economy = {
        schufa: 72,
        neighborReputation: 65,
        bills: [],
        mailbox: [],
        lastMailDay: 0,
        sundayReminderDay: 0,
        lastRuhezeitComplaintDay: 0
      };
    }

    const eco = st.economy;
    if (!Number.isFinite(Number(eco.schufa))) eco.schufa = 72;
    if (!Number.isFinite(Number(eco.neighborReputation))) eco.neighborReputation = 65;
    if (!Array.isArray(eco.bills)) eco.bills = [];
    if (!Array.isArray(eco.mailbox)) eco.mailbox = [];
    if (!Number.isFinite(Number(eco.lastMailDay))) eco.lastMailDay = 0;
    if (!Number.isFinite(Number(eco.sundayReminderDay))) eco.sundayReminderDay = 0;

    // Seed initial bills for cycle 1 if empty
    if (eco.bills.length === 0) {
      this._seedInitialBills();
    }

    return eco;
  }

  _seedInitialBills() {
    const currentDay = Math.max(1, Math.floor(Number(gameState.state.time?.day) || 1));
    const cycleNum = Math.floor((currentDay - 1) / CYCLE_DAYS) + 1;
    const eco = gameState.state.economy;
    if (!eco) return;

    eco.bills = [
      {
        id: `bill_rent_c${cycleNum}`,
        category: 'rent',
        titleAr: 'إيجار الشقة الشهري (Warmmiete)',
        titleDe: 'Warmmiete (Lindenstraße 14, WG)',
        senderDe: 'Hausverwaltung Lindenstraße 14',
        amount: BASE_RENT_EUR,
        issuedDay: currentDay,
        dueDay: currentDay + 4,
        status: 'pending',
        mahnstufe: 0,
        lateFee: 0,
        paidDay: null,
        cycle: cycleNum
      },
      {
        id: `bill_strom_c${cycleNum}`,
        category: 'strom',
        titleAr: 'فاتورة الكهرباء والإنترنت (Strom & WLAN)',
        titleDe: 'Abschlagsrechnung Strom & Highspeed-WLAN',
        senderDe: 'Stadtwerke Berlin GmbH',
        amount: BASE_STROM_EUR,
        issuedDay: currentDay,
        dueDay: currentDay + 3,
        status: 'pending',
        mahnstufe: 0,
        lateFee: 0,
        paidDay: null,
        cycle: cycleNum
      },
      {
        id: `bill_ticket_c${cycleNum}`,
        category: 'ticket',
        titleAr: 'تذكرة المواصلات الشهرية (Deutschlandticket)',
        titleDe: 'Deutschlandticket (ÖPNV-Abo)',
        senderDe: 'BVG / Deutsche Bahn Abo-Center',
        amount: TICKET_EUR,
        issuedDay: currentDay,
        dueDay: currentDay + 3,
        status: 'pending',
        mahnstufe: 0,
        lateFee: 0,
        paidDay: null,
        cycle: cycleNum
      },
      {
        id: `bill_gez_c${cycleNum}`,
        category: 'gez',
        titleAr: 'رسوم البث الإذاعي والتلفزيوني (ARD ZDF / GEZ)',
        titleDe: 'Rundfunkbeitrag (Beitragsservice Köln)',
        senderDe: 'ARD ZDF Deutschlandradio Beitragsservice',
        amount: GEZ_EUR,
        issuedDay: currentDay,
        dueDay: currentDay + 2,
        status: 'pending',
        mahnstufe: 0,
        lateFee: 0,
        paidDay: null,
        cycle: cycleNum
      }
    ];
  }

  /* ---------------- Weekday & Calendar Helpers ---------------- */

  getWeekday(dayOverride = null) {
    return timeSystem.getDayOfWeek(dayOverride); // 0 = Sunday, 1 = Monday, ... 6 = Saturday
  }

  getWeekdayInfo(dayOverride = null) {
    const dow = this.getWeekday(dayOverride);
    return {
      index: dow,
      nameAr: WEEKDAYS_AR[dow] || 'اليوم',
      nameDeShort: WEEKDAYS_DE_SHORT[dow] || 'So',
      nameDeFull: WEEKDAYS_DE_FULL[dow] || 'Sonntag',
      isSunday: dow === 0,
      isSaturday: dow === 6,
      isWeekend: dow === 0 || dow === 6
    };
  }

  /* ---------------- SCHUFA Credit Score ---------------- */

  getSchufa() {
    const eco = this.ensure();
    return Math.max(0, Math.min(100, Math.round(Number(eco.schufa) || 72)));
  }

  getSchufaRating(scoreOverride = null) {
    const s = Number.isFinite(scoreOverride) ? scoreOverride : this.getSchufa();
    if (s >= 90) {
      return {
        labelAr: 'ممتاز',
        labelDe: 'Hervorragend',
        badge: '🟢 ممتاز (Hervorragend)',
        color: '#22c55e',
        bg: 'rgba(34, 197, 94, 0.16)',
        descAr: 'تصنيف ائتماني ممتاز — يفتح جميع عقود التقسيط وإيجار الشقق بسهولة'
      };
    }
    if (s >= 70) {
      return {
        labelAr: 'جيد جداً / إيجابي',
        labelDe: 'Positiv / Gut',
        badge: '🔵 إيجابي (Positiv)',
        color: '#38bdf8',
        bg: 'rgba(56, 189, 248, 0.16)',
        descAr: 'تصنيف ائتماني جيد ومعتمد لدى البنوك والشركات الألمانية'
      };
    }
    if (s >= 50) {
      return {
        labelAr: 'مقبول / يحتاج حذر',
        labelDe: 'Ausreichend',
        badge: '🟡 مقبول (Ausreichend)',
        color: '#fbbf24',
        bg: 'rgba(251, 191, 36, 0.16)',
        descAr: 'تصنيف متوسط — تجنّب التأخر في سداد الفواتير لتفادي تدهور التقييم'
      };
    }
    return {
      labelAr: 'حرج / سلبي',
      labelDe: 'Kritisch / Negativ',
      badge: '🔴 حرج (Negativer Eintrag)',
      color: '#ef4444',
      bg: 'rgba(239, 68, 68, 0.16)',
      descAr: 'تحذير: توجد قيود سلبية لدى SCHUFA تؤثر على العقود والبطاقات البنكية'
    };
  }

  updateSchufa(delta, reason = '') {
    const eco = this.ensure();
    const prev = this.getSchufa();
    const next = Math.max(0, Math.min(100, prev + Math.round(delta)));
    eco.schufa = next;

    if (delta !== 0) {
      const sign = delta > 0 ? '+' : '';
      const color = delta > 0 ? '#4ade80' : '#f87171';
      eventBus.emit('economy:schufaChanged', { prev, next, delta, reason });
      eventBus.emit('hud:refresh');
    }
    return next;
  }

  /* ---------------- Neighbor Reputation (Ruhezeit) ---------------- */

  getNeighborReputation() {
    const eco = this.ensure();
    return Math.max(0, Math.min(100, Math.round(Number(eco.neighborReputation) || 65)));
  }

  getNeighborRating(scoreOverride = null) {
    const r = Number.isFinite(scoreOverride) ? scoreOverride : this.getNeighborReputation();
    if (r >= 75) {
      return {
        labelAr: 'جيران ودودون ومتعاونون',
        labelDe: 'Gute Nachbarschaft',
        badge: '🤝 ممتاز',
        color: '#22c55e'
      };
    }
    if (r >= 50) {
      return {
        labelAr: 'علاقة طبيعية وهادئة',
        labelDe: 'Ruhige Nachbarschaft',
        badge: '🏠 عادي',
        color: '#38bdf8'
      };
    }
    return {
      labelAr: 'جيران متوترون ويشتكون',
      labelDe: 'Lärmbeschwerden drohen',
      badge: '⚠️ شكاوى',
      color: '#ef4444'
    };
  }

  updateNeighborReputation(delta, reason = '') {
    const eco = this.ensure();
    const prev = this.getNeighborReputation();
    const next = Math.max(0, Math.min(100, prev + Math.round(delta)));
    eco.neighborReputation = next;
    eventBus.emit('economy:reputationChanged', { prev, next, delta, reason });
    eventBus.emit('hud:refresh');
    return next;
  }

  /* ---------------- Ruhezeit (22:00–07:00) ---------------- */

  isRuhezeit(hourOverride = null) {
    const h = Number.isFinite(hourOverride)
      ? hourOverride
      : (timeSystem.getNormalizedDayTime() * 24);
    return h >= RUHEZEIT_START || h < RUHEZEIT_END;
  }

  isLateRuhezeit(hourOverride = null) {
    const h = Number.isFinite(hourOverride)
      ? hourOverride
      : (timeSystem.getNormalizedDayTime() * 24);
    return h >= 23.5 || h < 5.0;
  }

  triggerRuhezeitNoise(source = 'general') {
    if (!this.isRuhezeit()) return { isRuhezeit: false };

    const currentDay = Number(gameState.state.time?.day) || 1;
    const eco = this.ensure();

    // Prevent spamming complaints on the same in-game night
    if (eco.lastRuhezeitComplaintDay === currentDay) {
      return { isRuhezeit: true, penalized: false };
    }
    eco.lastRuhezeitComplaintDay = currentDay;

    playSound('knock');
    this.updateNeighborReputation(-6, 'Ruhezeit-Lärm nach 22:00');

    const p = gameState.state.player;
    if (p?.needs) {
      p.needs.stress = Math.min(100, (p.needs.stress ?? 15) + 12);
      p.needs.mood = Math.max(0, (p.needs.mood ?? 80) - 8);
    }

    eventBus.emit('economy:ruhezeitNoise', { source, day: currentDay });

    eventBus.emit(
      'ui:toast',
      '🔇 Ruhezeit! الجيران يشتكون من الضجة بعد العاشرة ليلاً (Herr Becker يطرق على الجدار)'
    );

    return { isRuhezeit: true, penalized: true };
  }

  /* ---------------- Sonntagsruhe (Sunday Shop Closing) ---------------- */

  isSunday(dayOverride = null) {
    return this.getWeekday(dayOverride) === 0;
  }

  getSundayInfo(dayOverride = null) {
    const isSun = this.isSunday(dayOverride);
    const curDay = Number.isFinite(Number(dayOverride)) ? Math.max(1, Number(dayOverride)) : Math.max(1, Number(gameState.state.time?.day) || 1);
    const avoidedHeavy = Number(gameState.state.meta?.sundayHeavyHustleDay) !== curDay;
    return {
      isSunday: isSun,
      isRuhetag: isSun,
      avoidedHeavy,
      titleAr: '🌿 أحد هادئ (Ruhetag)',
      descAr: avoidedHeavy
        ? 'EDEKA مغلق، المخبز صباحاً فقط — استرح اليوم لتكسب 2× استعادة ذهن ومزاج!'
        : 'تم تسجيل شغل ثقيل اليوم — راحة الأحد تقلّ عند الإرهاق.'
    };
  }

  isEdekaOpen(dayOverride = null, hourOverride = null) {
    if (this.isSunday(dayOverride)) return false;
    const h = Number.isFinite(hourOverride)
      ? hourOverride
      : (timeSystem.getNormalizedDayTime() * 24);
    return h >= 7.0 && h < 22.0;
  }

  isBakeryOpen(dayOverride = null, hourOverride = null) {
    const isSun = this.isSunday(dayOverride);
    const h = Number.isFinite(hourOverride)
      ? hourOverride
      : (timeSystem.getNormalizedDayTime() * 24);
    if (isSun) {
      // German Bakeries open Sunday mornings only (07:00–12:00)
      return h >= 7.0 && h < 12.0;
    }
    return h >= 6.5 && h < 18.5;
  }

  isShopOpen(shopId, dayOverride = null, hourOverride = null) {
    const h = Number.isFinite(hourOverride)
      ? hourOverride
      : (timeSystem.getNormalizedDayTime() * 24);
    if (shopId === 'edeka') return this.isEdekaOpen(dayOverride, h);
    if (shopId === 'bakery') return this.isBakeryOpen(dayOverride, h);
    if (shopId === 'doener') return h >= 11.0 && h < 22.0;
    if (shopId === 'cafe') return h >= 8.0 && h < 19.0;
    return true;
  }

  _checkSaturdayReminder(day, hour) {
    const dow = this.getWeekday(day);
    if (dow !== 6) return; // Only Saturday
    if (hour < 16) return; // After 16:00

    const eco = this.ensure();
    if (eco.sundayReminderDay === day) return;
    eco.sundayReminderDay = day;

    eventBus.emit(
      'ui:toast',
      '🛒 تذكير: غداً الأحد — EDEKA مغلق (Sonntagsruhe)، جهّز أغراضك اليوم!'
    );
  }

  /* ---------------- Bills & SEPA Überweisung ---------------- */

  getBills() {
    const eco = this.ensure();
    return eco.bills;
  }

  getActiveBills() {
    return this.getBills().filter((b) => b.status !== 'paid');
  }

  getOverdueBills() {
    return this.getBills().filter((b) => b.status === 'mahnung1' || b.status === 'mahnung2' || b.status === 'abmahnung');
  }

  getOverdueTotal() {
    return Math.round(
      this.getOverdueBills().reduce((sum, b) => sum + (Number(b.amount) || 0) + (Number(b.lateFee) || 0), 0) * 100
    ) / 100;
  }

  addDeferredBill({ amount, category = 'other', titleAr = 'فاتورة مؤجلة', titleDe = 'Gestundete Rechnung', senderDe = 'Zahlungserinnerung' } = {}) {
    const eco = this.ensure();
    const safeAmount = Math.round(Math.max(0, Number(amount) || 0) * 100) / 100;
    if (safeAmount <= 0) return null;

    const currentDay = Math.max(1, Math.floor(Number(gameState.state.time?.day) || 1));
    const cycleNum = Math.floor((currentDay - 1) / CYCLE_DAYS) + 1;

    // Avoid duplicating a GEZ bill that already exists unpaid in the current cycle
    if (category === 'gez') {
      const existingGez = eco.bills.find((b) => b && b.category === 'gez' && b.cycle === cycleNum && b.status !== 'paid');
      if (existingGez) {
        eventBus.emit('ui:toast', '📌 فاتورة GEZ لهذا الشهر موجودة مسبقاً في Sparkasse — لن تُحتسب مرتين.');
        return existingGez;
      }
    }

    const billId = `bill_deferred_${category}_d${currentDay}`;
    const existing = eco.bills.find((b) => b && b.id === billId);
    if (existing) return existing;

    const newBill = {
      id: billId,
      category,
      titleAr,
      titleDe,
      senderDe,
      amount: safeAmount,
      issuedDay: currentDay,
      dueDay: currentDay + 3,
      status: 'pending',
      mahnstufe: 0,
      lateFee: 0,
      paidDay: null,
      cycle: cycleNum
    };
    eco.bills.push(newBill);
    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');
    return newBill;
  }

  payBill(billId) {
    const eco = this.ensure();
    const bill = eco.bills.find((b) => b.id === billId);
    if (!bill) return { ok: false, msg: 'الفاتورة غير موجودة' };
    if (bill.status === 'paid') return { ok: false, msg: 'تم تسديد الفاتورة بالفعل' };

    const totalDue = Math.round((bill.amount + (bill.lateFee || 0)) * 100) / 100;
    const player = gameState.state.player;
    const curMoney = Number(player?.money || 0);

    if (curMoney < totalDue) {
      playSound('warn');
      return { ok: false, msg: `💸 الرصيد لا يكفي للتحويل البنكي (تحتاج ${totalDue.toFixed(2)} €)` };
    }

    // Deduct funds
    player.money = Math.round((curMoney - totalDue) * 100) / 100;
    const curDay = Number(gameState.state.time?.day) || 1;

    // Record positive SCHUFA impact
    const schufaGain = bill.mahnstufe > 0 ? 2 : 3;
    this.updateSchufa(schufaGain, `SEPA-Zahlung: ${bill.titleDe}`);

    // Update bill
    bill.status = 'paid';
    bill.paidDay = curDay;

    // Log transaction
    this.addTransaction(`🏦 SEPA: ${bill.titleDe}`, -totalDue);

    // Audio confirmation
    playSound('sepa');

    // Relieve player stress
    if (player.needs) {
      player.needs.stress = Math.max(0, (player.needs.stress ?? 15) - 8);
      player.needs.mood = Math.min(100, (player.needs.mood ?? 75) + 4);
    }

    eventBus.emit('economy:billPaid', { bill, totalDue, schufaGain });
    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');

    return {
      ok: true,
      msg: `✅ تم التحويل البنكي SEPA بنجاح (-${totalDue.toFixed(2)} € · +${schufaGain} SCHUFA)!`
    };
  }

  addTransaction(title, amount) {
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

  /* ---------------- Day Rollover & Mahnung Escalation ---------------- */

  _handleDayRollover(prevDay, newDay, dayRoll) {
    const eco = this.ensure();
    const currentDay = newDay;

    // 1. Escalate overdue bills into 1. Mahnung / 2. Mahnung / Abmahnung
    eco.bills.forEach((bill) => {
      if (bill.status === 'paid') return;

      const daysOverdue = currentDay - bill.dueDay;
      if (daysOverdue > 0) {
        if (bill.mahnstufe === 0) {
          // Escalation to 1. Mahnung
          bill.mahnstufe = 1;
          bill.status = 'mahnung1';
          bill.lateFee = 5.00;
          this.updateSchufa(-5, `1. Mahnung: ${bill.titleDe}`);
          eventBus.emit('economy:mahnung', { bill, level: 1 });
          eventBus.emit('ui:toast', `⚠️ 1. Mahnung: تأخر سداد ${bill.titleAr} (+5 € غرامة · -5 SCHUFA)!`);
        } else if (daysOverdue >= 3 && bill.mahnstufe === 1) {
          // Escalation to 2. Mahnung
          bill.mahnstufe = 2;
          bill.status = 'mahnung2';
          bill.lateFee = 15.00;
          this.updateSchufa(-8, `2. Mahnung: ${bill.titleDe}`);
          eventBus.emit('economy:mahnung', { bill, level: 2 });
          eventBus.emit('ui:toast', `🚨 2. Mahnung: إنذار أخير لسداد ${bill.titleAr} (+10 € غرامة · -8 SCHUFA)!`);
        } else if (daysOverdue >= 5 && bill.category === 'rent' && bill.mahnstufe === 2) {
          // Formal Abmahnung vom Vermieter for unpaid rent
          bill.mahnstufe = 3;
          bill.status = 'abmahnung';
          bill.lateFee = 25.00;
          this.updateSchufa(-15, 'Abmahnung vom Vermieter (Warmmiete)');
          this.updateNeighborReputation(-12, 'Vermieter-Abmahnung');
          eventBus.emit('economy:mahnung', { bill, level: 3 });
          const p = gameState.state.player;
          if (p?.needs) p.needs.stress = Math.min(100, (p.needs.stress ?? 20) + 25);
          eventBus.emit('ui:toast', '⛔ Abmahnung vom Vermieter: إنذار رسمي خطير من المؤجر بسبب تأخر الإيجار!');
        }
      }
    });

    // 2. Generate recurring bills every CYCLE_DAYS (week / month)
    const cycleNum = Math.floor((currentDay - 1) / CYCLE_DAYS) + 1;
    const dayInCycle = ((currentDay - 1) % CYCLE_DAYS) + 1;

    if (dayInCycle === 1 && cycleNum > 1) {
      const hasCycleBills = eco.bills.some((b) => b.cycle === cycleNum);
      if (!hasCycleBills) {
        const econMod = isFeatureEnabled('seasonAndCalendarSystem')
          ? seasonAndCalendarSystem.getEconomicModifiers()
          : { season: 'spring', stromMultiplier: 1 };
        const pulseUtilMult = isFeatureEnabled('dynamicEconomyPulseSystem')
          ? dynamicEconomyPulseSystem.getPriceMultiplier('utilities')
          : 1.0;
        const rentAmount = isFeatureEnabled('dynamicEconomyPulseSystem')
          ? dynamicEconomyPulseSystem.getCurrentCycleRent()
          : BASE_RENT_EUR;
        const housingMeta = isFeatureEnabled('dynamicEconomyPulseSystem')
          ? dynamicEconomyPulseSystem.getHousingMeta()
          : { id: 'wg_room', titleDe: 'Warmmiete (Lindenstraße 14, WG)' };
        const stromAmount = Math.round(BASE_STROM_EUR * (econMod.stromMultiplier || 1) * pulseUtilMult * 100) / 100;
        const notes = [];
        if (econMod.season === 'winter') notes.push('تدفئة شتوية +12%');
        if (pulseUtilMult > 1.05) notes.push(`غلاء السوق +${Math.round((pulseUtilMult - 1) * 100)}%`);
        const stromNote = notes.length ? ` (${notes.join(' · ')})` : '';
        eco.bills.push(
          {
            id: `bill_rent_c${cycleNum}`,
            category: 'rent',
            titleAr: `إيجار الشقة الشهري (${housingMeta.id === 'modern_studio' ? '2-Zimmer Altbau' : 'Warmmiete'})`,
            titleDe: `${housingMeta.titleDe} · Monat ${cycleNum}`,
            senderDe: housingMeta.id === 'modern_studio' ? 'Altbau Verwaltung Berlin' : 'Hausverwaltung Lindenstraße 14',
            amount: rentAmount,
            issuedDay: currentDay,
            dueDay: currentDay + 4,
            status: 'pending',
            mahnstufe: 0,
            lateFee: 0,
            paidDay: null,
            cycle: cycleNum
          },
          {
            id: `bill_strom_c${cycleNum}`,
            category: 'strom',
            titleAr: `فاتورة الكهرباء والتدفئة والإنترنت (Strom & WLAN)${stromNote}`,
            titleDe: `Abschlagsrechnung Strom & WLAN (Monat ${cycleNum})`,
            senderDe: 'Stadtwerke Berlin GmbH',
            amount: stromAmount,
            issuedDay: currentDay,
            dueDay: currentDay + 3,
            status: 'pending',
            mahnstufe: 0,
            lateFee: 0,
            paidDay: null,
            cycle: cycleNum
          },
          {
            id: `bill_ticket_c${cycleNum}`,
            category: 'ticket',
            titleAr: 'تذكرة المواصلات الشهرية (Deutschlandticket)',
            titleDe: `Deutschlandticket (Monat ${cycleNum})`,
            senderDe: 'BVG / Deutsche Bahn Abo-Center',
            amount: TICKET_EUR,
            issuedDay: currentDay,
            dueDay: currentDay + 3,
            status: 'pending',
            mahnstufe: 0,
            lateFee: 0,
            paidDay: null,
            cycle: cycleNum
          },
          {
            id: `bill_gez_c${cycleNum}`,
            category: 'gez',
            titleAr: 'رسوم البث التلفزيوني (ARD ZDF / GEZ)',
            titleDe: `Rundfunkbeitrag (Monat ${cycleNum})`,
            senderDe: 'ARD ZDF Deutschlandradio Beitragsservice',
            amount: GEZ_EUR,
            issuedDay: currentDay,
            dueDay: currentDay + 2,
            status: 'pending',
            mahnstufe: 0,
            lateFee: 0,
            paidDay: null,
            cycle: cycleNum
          }
        );
        eventBus.emit('ui:toast', `📬 صدرت فواتير الشهر الجديد (Warmmiete ${rentAmount.toFixed(0)}€, Strom ${stromAmount.toFixed(2)}€, Ticket ${TICKET_EUR.toFixed(0)}€, GEZ ${GEZ_EUR.toFixed(2)}€) — تفقّد Sparkasse!`);
      }
    }

    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');
  }
}

export const germanEconomySystem = new GermanEconomySystem();
