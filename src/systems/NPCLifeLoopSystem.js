import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { isFeatureEnabled } from '../core/FeatureFlags.js';
import { worldMemorySystem } from './WorldMemorySystem.js';
import { socialGraphSystem, SOCIAL_CAST } from './SocialGraphSystem.js';
import { timeSystem } from './TimeSystem.js';
import { innerLifeSystem } from './InnerLifeSystem.js';

/* ============================================================================
 * NPCLifeLoopSystem.js
 * Phase 2A: Autonomous Off-Screen NPC Life-Loop & Unmarked Life Crises
 *  - Advances all 7 cast members independently on time:newDay and hour ticks.
 *  - Generates lightweight NPC-to-NPC ripples (gossip & neighbor sightings).
 *  - Triggers 4 grounded, unmarked crises discovered through real world clues
 *    (shorter shop hours, tired phone replies, subtle street toasts).
 *  - Resolving OR ignoring a crisis after several days leaves real, lasting
 *    outcomes in WorldMemorySystem & SocialGraphSystem.
 *  - Zero per-frame allocations; strictly event-driven.
 * ============================================================================ */

const LIFE_STATUSES = ['thriving', 'busy', 'stressed', 'financial_pressure', 'resting'];

const LIFE_STATUS_LABELS = {
  thriving: { ar: 'مرتاح ونشيط', de: 'Gut drauf' },
  busy: { ar: 'مشغول هالأيام', de: 'Beschäftigt' },
  stressed: { ar: 'مضغوط ومرهق', de: 'Gestresst' },
  financial_pressure: { ar: 'تحت ضغط مالي', de: 'Unter Druck' },
  resting: { ar: 'في استراحة', de: 'Am Ausruhen' }
};

const NPC_SCHEDULES = {
  herr_schneider: (dow, hour) => {
    if (dow === 0 || dow === 6) return 'في المنزل (Wochenende)';
    if (hour >= 8 && hour < 17) return 'TechNova IT · Büro';
    return 'في طريقه للبيت';
  },
  frau_weber: (dow, hour) => {
    if (dow === 0 || dow === 6) return 'في نزهة بوسط Berlin';
    if (hour >= 9 && hour < 18) return 'TechNova IT · Empfang';
    return 'المنزل';
  },
  herr_becker: (dow, hour) => {
    if (hour >= 10 && hour < 12 && dow !== 0) return 'Lindenstraße · أمام البناية';
    if (hour >= 15 && hour < 17) return 'Lindenstraße 14 · 1. OG';
    return 'شقته في Haus Nr. 14';
  },
  frau_mueller: (dow, hour) => {
    if (dow === 0) return hour >= 7 && hour < 12 ? 'Bäckerei Müller' : 'في شقتها بالطابق الثالث';
    if (hour >= 6 && hour < 15) return 'Bäckerei Müller';
    return 'الطابق الثالث · Haus Nr. 14';
  },
  doener_meister: (_dow, hour) => {
    if (hour >= 11 && hour < 22) return 'Döner & Imbiss · Lindenstraße';
    return 'استراحة بعد الدوام';
  },
  lukas: (dow, hour) => {
    if (dow === 0 || dow === 6) return hour >= 13 && hour < 19 ? 'مقهى قريب من المحطة' : 'المنزل';
    if (hour >= 8 && hour < 16) return 'TechNova IT / Berufsschule';
    if (hour >= 17 && hour < 20) return 'في استراحة / يدرس لامتحانه';
    return 'المنزل';
  },
  anna: (dow, hour) => {
    if (hour >= 10 && hour < 15 && dow !== 0) return 'مرسم التصميم';
    if (hour >= 15 && hour < 19) return 'مقهى الزاوية · Lindenstraße';
    return 'المنزل';
  }
};

export const UNMARKED_CRISES = {
  frau_mueller: {
    id: 'crisis_bakery_oven',
    actorId: 'frau_mueller',
    titleAr: 'عطل الفرن وارتفاع فواتير الطاقة في المخبز',
    titleDe: 'Ofenschaden & Energiekosten (Bäckerei Müller)',
    minDay: 3,
    expireDays: 5,
    clueToastAr: '👀 لاحظت لافتة صغيرة عند Bäckerei Müller: "Heute früher zu — Ofen defekt"… يبدو أن Frau Müller تمر بأسبوع صعب.',
    clueToastDe: 'Kleines Schild an der Bäckerei: "Heute früher zu — Ofen defekt".',
    messageText: 'مرحباً يا جار... عذراً إن وجدت المخبز يغلق باكراً هاليومين. (Wegen der Stromnachzahlung und dem defekten Backofen) الأمور ثقيلة شوي هذا الأسبوع.',
    choices: [
      {
        id: 'help_loan',
        label: 'أساعدك بمبلغ بسيط لتصليح الفرن (-45 €)',
        costMoney: 45,
        axes: { trust: 16, closeness: 14, respect: 12, familiarity: 8 },
        circleDelta: 10,
        goodwillBuffer: 3,
        mood: 'ممتنة جداً',
        outcome: 'helped',
        perkTag: 'bakery_stammgast',
        replyText: '🥹 لن أنسى وقفتك أبداً! من اليوم أنت Stammgast حقيقي عندي — خصم دائم على كل بريتزل وفطور ومعاملة خاصة للأبد.',
        summaryAr: 'ساندت Frau Müller مادياً في أزمة الفرن وفواتير الطاقة فصرت زبوناً دائماً (Stammgast) بخصم دائم ورصيد ودّي طويل.',
        summaryDe: 'Frau Müller finanziell in der Ofen-Krise geholfen — echter Stammgast-Rabatt.'
      },
      {
        id: 'help_word',
        label: 'أعملك دعاية بين زملاء TechNova والحي (0 €)',
        costMoney: 0,
        axes: { trust: 5, closeness: 4, respect: 4, familiarity: 3 },
        circleDelta: 3,
        moodDelta: 6,
        stressRelief: 4,
        mood: 'متفائلة وممتنة',
        outcome: 'helped_soft',
        replyText: '🙏 شكراً على لفتتك الطيبة! الدعاية بتساعد، رغم إن تكاليف الفرن لسا ثقيلة هالأسبوع.',
        summaryAr: 'دعمت مخبز Frau Müller بكلمة طيبة ودعاية بسيطة بين أهل الحي (دون خصم Stammgast دائم).',
        summaryDe: 'Für Bäckerei Müller geworben — nette Geste ohne Stammgast-Bonus.'
      },
      {
        id: 'ignore_now',
        label: 'إن شاء الله بتنحل، مضغوط شوي هالأيام',
        costMoney: 0,
        axes: { closeness: -3, trust: -2 },
        circleDelta: 0,
        mood: 'متعبة ومتحفظة',
        outcome: 'deferred',
        replyText: 'طيب… كل واحد عنده ظروفه. ما رح أثقل عليك.'
      }
    ],
    ignoredOutcome: {
      summaryAr: 'شعرت Frau Müller بخيبة أمل وتكيّفت مع أزمة الفرن وحدها؛ صارت تحيتك لها رسمية وباردة أكثر.',
      summaryDe: 'Frau Müller hat die Bäckerei-Krise allein überstanden — deutlich distanzierter.',
      axes: { closeness: -10, trust: -8, respect: -6 },
      circleDelta: -7,
      mood: 'متحفظة وباردة'
    }
  },
  doener_meister: {
    id: 'crisis_doener_pos',
    actorId: 'doener_meister',
    titleAr: 'عطل جهاز الدفع والشبكة وقت الذروة',
    titleDe: 'Kartenterminal & WLAN-Störung',
    minDay: 5,
    expireDays: 4,
    clueToastAr: '👀 من باب Döner & Imbiss تسمع Usta Mehmet منزعجاً: جهاز البطاقات (EC-Terminal) متوقف وقت الزحمة!',
    clueToastDe: 'Bei Usta Mehmet streikt das Kartenterminal in der Stoßzeit.',
    messageText: 'يا بطل، أنت شاطر بالـ IT صح؟ جهاز الدفع بالبطاقات (EC-Terminal) عم يكتب "Keine Verbindung zum Server" والزبائن طابور! إذا فيك تمر تلقي نظرة؟',
    choices: [
      {
        id: 'fix_it',
        label: 'أنزل أفحص الراوتر وDNS بنفسي (تعب ذهني وطاقة · VIP دائم)',
        costMoney: 0,
        costEnergy: 18,
        debtCost: 10,
        axes: { trust: 15, respect: 16, familiarity: 9, closeness: 11 },
        circleDelta: 12,
        mood: 'فخور وممتن',
        outcome: 'helped',
        perkTag: 'doener_vip',
        xpGain: 22,
        replyText: '🔥 يا وحش الـ IT! تعبت حالك ونزلت وقت الزحمة — رجع يشتغل بثانية! من اليوم أنت VIP عندي بخصم دائم على الدونر.',
        summaryAr: 'ضحّيت بطاقتك ووقتك وأصلحت عطل شبكة الدفع في محل Usta Mehmet وقت الذروة فكسبت ميزة VIP دائمة وسمعة قوية.',
        summaryDe: 'Vor Ort das Kartenterminal bei Usta Mehmet repariert — dauerhafter VIP-Status.'
      },
      {
        id: 'quick_tip',
        label: 'أبعتلك خطوات إعادة ضبط الجهاز عالسريع (0 جهد)',
        costMoney: 0,
        axes: { trust: 5, respect: 6, familiarity: 3, closeness: 3 },
        circleDelta: 3,
        mood: 'مرتاح',
        outcome: 'helped_soft',
        xpGain: 6,
        replyText: '👍 مشي الحال مؤقتاً بعد خطوتك. يعطيك العافية.',
        summaryAr: 'أرسلت لـ Usta Mehmet خطوات سريعة عن بُعد خفّفت العطل مؤقتاً.',
        summaryDe: 'Usta Mehmet telefonisch einen schnellen Tipp gegeben.'
      },
      {
        id: 'ignore_now',
        label: 'آسف، ما عندي وقت هاليومين',
        costMoney: 0,
        axes: { respect: -3, closeness: -3 },
        circleDelta: 0,
        mood: 'منزعج ومضغوط',
        outcome: 'deferred',
        replyText: 'آها… طيب بشوف حدا تاني، يعطيك العافية.'
      }
    ],
    ignoredOutcome: {
      summaryAr: 'اضطر Usta Mehmet لدفع مبلغ كبير لفني خارجي بعد خسائر يومين، وبردت معاملته معك بوضوح.',
      summaryDe: 'Usta Mehmet musste einen teuren Techniker rufen und reagiert merklich kühler.',
      axes: { respect: -8, closeness: -9, trust: -6 },
      circleDelta: -7,
      mood: 'بارد ومنشغل'
    }
  },
  lukas: {
    id: 'crisis_lukas_burnout',
    actorId: 'lukas',
    titleAr: 'إرهاق صامت وضغط امتحان وإيجار عند Lukas',
    titleDe: 'Überlastung & Prüfungsdruck (Lukas)',
    minDay: 6,
    expireDays: 5,
    clueToastAr: '👀 ردود Lukas اليوم مقتضبة جداً — يبدو أنه يمر بأسبوع مرهق بين الامتحان وتكاليف السكن.',
    clueToastDe: 'Lukas wirkt heute ungewöhnlich still und erschöpft.',
    messageText: 'هلا... آسف على قلة الرد. هالأسبوع مضغوط كتير بين الـ Zwischenprüfung والإيجار. حاسس مخي وقف.',
    choices: [
      {
        id: 'coffee_break',
        label: 'أعزمك على قهوة هادية سوا (-5 € · -10 طاقة · صداقة عميقة)',
        costMoney: 5,
        costEnergy: 10,
        axes: { closeness: 18, trust: 14, familiarity: 10, respect: 7 },
        circleDelta: 11,
        mood: 'مرتاح وممتن',
        outcome: 'helped',
        perkTag: 'lukas_confidant',
        debtRelief: 16,
        stressRelief: 14,
        moodDelta: 10,
        replyText: '😮‍💨 فعلاً كنت بحاجة لحدا يفهمني... شكراً إنك تركت شغلك وسألت. بعد القهوة حاسس نفسي رجعت أتنفس — ما رح أنساها.',
        summaryAr: 'ساندت Lukas وقت إرهاقه الصامت وعزمته على قهوة هادئة فصرت صديقه المقرّب الأول في برلين.',
        summaryDe: 'Lukas in seiner Burnout-Phase beigestanden — enge Freundschaft.'
      },
      {
        id: 'study_together',
        label: 'خلّينا نراجع أسئلة الامتحان سوا الليلة (+XP · تعب ذهني)',
        costMoney: 0,
        costEnergy: 16,
        debtCost: 8,
        axes: { trust: 8, respect: 11, closeness: 6, familiarity: 5 },
        circleDelta: 5,
        mood: 'متحمّس أخيراً',
        outcome: 'helped_soft',
        xpGain: 20,
        replyText: '🙌 المراجعة فادتنا للامتحان! رغم إننا تعبنا شوي، بس جهزنا صح.',
        summaryAr: 'راجعت مع Lukas أسئلة الامتحان رغم التعب؛ كسبت خبرة جيدة وتقدمت علاقتكما عملياً.',
        summaryDe: 'Gemeinsam mit Lukas trotz Müdigkeit für die Prüfung gelernt.'
      },
      {
        id: 'ignore_now',
        label: 'معلش فترة وبتعدي، بحكي معك لاحقاً',
        costMoney: 0,
        axes: { closeness: -4, trust: -2 },
        circleDelta: 0,
        mood: 'خائب وهادئ',
        outcome: 'deferred',
        replyText: 'تمام… بشوفك بعدين.'
      }
    ],
    ignoredOutcome: {
      summaryAr: 'شعر Lukas بالوحدة وتجاوز ضغط الامتحان بمفرده، وبدأ يبتعد عن الحديث اليومي معك.',
      summaryDe: 'Lukas hat sich spürbar zurückgezogen, nachdem du nicht da warst.',
      axes: { closeness: -12, trust: -8, familiarity: -4 },
      circleDelta: -8,
      mood: 'بارد ومنعزل'
    }
  },
  herr_becker: {
    id: 'crisis_becker_sick',
    actorId: 'herr_becker',
    titleAr: 'أسبوع مرض ووحدة لـ Herr Becker في Haus Nr. 14',
    titleDe: 'Krankheitswoche (Herr Becker)',
    minDay: 8,
    expireDays: 5,
    clueToastAr: '👀 شقة Herr Becker بالطابق الأول هادئة تماماً منذ يومين، ولم تره أمام باب Haus Nr. 14 كعادته.',
    clueToastDe: 'In der Wohnung von Herr Becker ist es seit zwei Tagen ungewöhnlich still.',
    messageText: 'Guten Tag... أعتذر، صوتي متعب هذا الأسبوع. نزلة برد ثقيلة ولم أستطع النزول لشراء الأغراض.',
    choices: [
      {
        id: 'bring_groceries',
        label: 'أجيبلك شوربة وخبز ومستلزمات من EDEKA (-12 € · جهد مشوار)',
        costMoney: 12,
        costEnergy: 12,
        debtCost: 4,
        axes: { trust: 18, respect: 16, closeness: 18, familiarity: 10 },
        circleDelta: 12,
        goodwillBuffer: 4,
        mood: 'متأثر وممتن جداً',
        outcome: 'helped',
        perkTag: 'becker_ally',
        replyText: '🥹 لم أكن أتوقع هذا اللطف من جار جديد. منذ اليوم لديك حليف وفيّ في Haus Nr. 14 — أي أمر يخص البناية أنا بصفك.',
        summaryAr: 'تكلّفت المشوار وأحضرت لـ Herr Becker أغراضه وقت مرضه فتحوّل إلى حليف وفيّ يدعمك في Haus Nr. 14.',
        summaryDe: 'Herr Becker während seiner Krankheit versorgt — echter Verbündeter im Haus.'
      },
      {
        id: 'check_in',
        label: 'أتمنى لك الشفاء العاجل، خبرني لو احتجت أي شيء (0 €)',
        costMoney: 0,
        axes: { trust: 4, respect: 5, closeness: 4, familiarity: 3 },
        circleDelta: 2,
        mood: 'دافئ ومرتاح',
        outcome: 'helped_soft',
        replyText: '🙏 شكراً لك على سؤالك اللطيف.',
        summaryAr: 'تفقّدت حال Herr Becker برسالة مهذبة دون خطوة عملية.',
        summaryDe: 'Herr Becker höflich gute Besserung gewünscht.'
      },
      {
        id: 'ignore_now',
        label: 'معافى إن شاء الله — أنا مشغول جداً الآن',
        costMoney: 0,
        axes: { closeness: -3, respect: -2 },
        circleDelta: 0,
        mood: 'رسمي ومتحفظ',
        outcome: 'deferred',
        replyText: 'مفهوم. شكراً على أي حال.'
      }
    ],
    ignoredOutcome: {
      summaryAr: 'تعافى Herr Becker ببطء بمفرده وبقيت معاملته معك رسمية وباردة جداً في ممرات البناية.',
      summaryDe: 'Herr Becker hat die Krankheitswoche allein überstanden — Verhältnis merklich abgekühlt.',
      axes: { closeness: -10, trust: -8, respect: -7 },
      circleDelta: -7,
      mood: 'رسمي وبارد'
    }
  }
};

export const CRISIS_KEYS = Object.keys(UNMARKED_CRISES);

export function createDefaultNPCLifeLoop() {
  const npcStates = {};
  for (const c of SOCIAL_CAST) {
    npcStates[c.id] = {
      lifeStatus: 'busy',
      currentLocation: 'Lindenstraße',
      goalProgress: 12,
      lastTickDay: 0,
      lastHourBucket: -1
    };
  }
  return {
    npcStates,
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

class NPCLifeLoopSystem {
  constructor() {
    this._bound = false;
    this.init();
  }

  init() {
    if (!isFeatureEnabled('npcLifeLoopSystem')) return;
    if (this._bound) return;
    this._bound = true;

    eventBus.on('state:loaded', () => this.ensure());
    eventBus.on('state:reset', () => this.ensure());
    eventBus.on('time:newDay', (payload) => {
      const { day } = payload || {};
      this.onNewDay(day);
    });
    eventBus.on('time:tick', (payload) => {
      const { day, hour } = payload || {};
      this.onTimeTick(day, hour);
    });
  }

  ensure() {
    const st = gameState.state;
    const base = createDefaultNPCLifeLoop();
    if (!st.npcLifeLoop || typeof st.npcLifeLoop !== 'object') {
      st.npcLifeLoop = base;
    }

    const loop = st.npcLifeLoop;
    if (!loop.npcStates || typeof loop.npcStates !== 'object') loop.npcStates = {};
    if (!loop.activeCrises || typeof loop.activeCrises !== 'object') loop.activeCrises = {};
    if (!loop.resolvedCrises || typeof loop.resolvedCrises !== 'object') loop.resolvedCrises = {};
    if (!loop.perks || typeof loop.perks !== 'object') loop.perks = { ...base.perks };
    if (!Number.isFinite(Number(loop.lastRippleDay))) loop.lastRippleDay = 0;
    if (!Number.isFinite(Number(loop.lastClueToastDay))) loop.lastClueToastDay = 0;

    for (const c of SOCIAL_CAST) {
      if (!loop.npcStates[c.id] || typeof loop.npcStates[c.id] !== 'object') {
        loop.npcStates[c.id] = { ...base.npcStates[c.id] };
      } else {
        const ns = loop.npcStates[c.id];
        if (!LIFE_STATUS_LABELS[ns.lifeStatus]) ns.lifeStatus = 'busy';
        ns.currentLocation = ns.currentLocation || 'Lindenstraße';
        ns.goalProgress = Number.isFinite(Number(ns.goalProgress))
          ? Math.max(0, Math.min(100, Number(ns.goalProgress)))
          : 12;
      }
    }

    return loop;
  }

  getNpcState(actorId) {
    const loop = this.ensure();
    return loop.npcStates[actorId] || null;
  }

  getStatusDescriptor(actorId) {
    const ns = this.getNpcState(actorId);
    const key = ns?.lifeStatus || 'busy';
    return LIFE_STATUS_LABELS[key] || LIFE_STATUS_LABELS.busy;
  }

  getActiveCrisis(actorId) {
    const loop = this.ensure();
    return loop.activeCrises[actorId] || null;
  }

  getActiveCrisesList() {
    const loop = this.ensure();
    return Object.values(loop.activeCrises || {});
  }

  hasPerk(perkName) {
    const loop = this.ensure();
    return Boolean(loop.perks?.[perkName]);
  }

  isBakeryEarlyClosed() {
    const crisis = this.getActiveCrisis('frau_mueller');
    if (!crisis) return false;
    const hour = Number(gameState.state.time?.hour ?? 10);
    return hour >= 13;
  }

  getBakeryPrice(basePrice = 4) {
    if (this.hasPerk('bakeryStammgast')) return Math.max(2, basePrice - 1);
    return basePrice;
  }

  getDoenerPrice(basePrice = 6) {
    if (this.hasPerk('doenerVip')) return Math.max(4, basePrice - 1);
    return basePrice;
  }

  onTimeTick(day, hour) {
    const loop = this.ensure();
    const curHour = Number.isFinite(Number(hour)) ? Number(hour) : Number(gameState.state.time?.hour ?? 8);
    // Only recompute on 2-hour buckets for ultra-lightweight mobile performance
    const bucket = Math.floor(curHour / 2);
    const dow = timeSystem.getDayOfWeek(day);

    for (const c of SOCIAL_CAST) {
      const ns = loop.npcStates[c.id];
      if (!ns || ns.lastHourBucket === bucket) continue;
      ns.lastHourBucket = bucket;
      const schedFn = NPC_SCHEDULES[c.id];
      ns.currentLocation = schedFn ? schedFn(dow, curHour) : 'Lindenstraße';
    }
  }

  onNewDay(dayOverride = null) {
    const loop = this.ensure();
    const curDay = Number.isFinite(Number(dayOverride))
      ? Number(dayOverride)
      : (Number(gameState.state.time?.day) || 1);
    const dow = timeSystem.getDayOfWeek(curDay);
    const curHour = Number(gameState.state.time?.hour ?? 8);

    // 1. Advance each NPC's independent daily state
    for (const c of SOCIAL_CAST) {
      const ns = loop.npcStates[c.id];
      if (ns.lastTickDay === curDay) continue;
      ns.lastTickDay = curDay;

      const activeCrisis = loop.activeCrises[c.id];
      if (activeCrisis) {
        ns.lifeStatus = c.id === 'frau_mueller' ? 'financial_pressure' : 'stressed';
      } else {
        // Gentle deterministic shift so NPCs feel alive off-screen
        const seed = (curDay * 17 + c.id.length * 13) % LIFE_STATUSES.length;
        const nextStatus = LIFE_STATUSES[seed];
        ns.lifeStatus = dow === 0 && seed % 2 === 0 ? 'resting' : nextStatus;
        ns.goalProgress = Math.min(100, ns.goalProgress + (ns.lifeStatus === 'thriving' ? 6 : 3));
      }

      const schedFn = NPC_SCHEDULES[c.id];
      ns.currentLocation = schedFn ? schedFn(dow, curHour) : 'Lindenstraße';
    }

    // 2. Expire ignored crises organically (NPC adapts on their own)
    for (const actorId of Object.keys(loop.activeCrises)) {
      const crisis = loop.activeCrises[actorId];
      const def = UNMARKED_CRISES[actorId];
      if (!crisis || !def) continue;
      if (curDay - crisis.startedDay >= def.expireDays) {
        this._expireCrisis(actorId, curDay);
      }
    }

    // 3. Maybe trigger one new unmarked crisis (at most 1 active at a time for grounded pacing)
    if (Object.keys(loop.activeCrises).length === 0) {
      for (const actorId of CRISIS_KEYS) {
        const def = UNMARKED_CRISES[actorId];
        if (loop.resolvedCrises[actorId]) continue;
        if (curDay >= def.minDay) {
          this.triggerCrisis(actorId, curDay);
          break;
        }
      }
    }

    // 4. Lightweight NPC-to-NPC ripples every 2 days
    if (curDay >= 2 && curDay - loop.lastRippleDay >= 2) {
      loop.lastRippleDay = curDay;
      this._emitNpcRipple(curDay);
    }

    eventBus.emit('npcLifeLoop:updated', { day: curDay });
  }

  triggerCrisis(actorId, dayOverride = null) {
    const loop = this.ensure();
    const def = UNMARKED_CRISES[actorId];
    if (!def || loop.activeCrises[actorId] || loop.resolvedCrises[actorId]) return null;

    const curDay = Number.isFinite(Number(dayOverride))
      ? Number(dayOverride)
      : (Number(gameState.state.time?.day) || 1);

    const crisisState = {
      id: def.id,
      actorId,
      startedDay: curDay,
      clueSeen: false,
      messageSent: true
    };
    loop.activeCrises[actorId] = crisisState;

    const ns = loop.npcStates[actorId];
    if (ns) {
      ns.lifeStatus = actorId === 'frau_mueller' ? 'financial_pressure' : 'stressed';
    }

    // Push organic phone clue (no yellow quest markers!)
    const msg = socialGraphSystem.pushMessage(actorId, {
      text: def.messageText,
      mood: actorId === 'lukas' ? 'مرهق وهادئ' : 'مضغوط',
      choices: def.choices.map((ch) => ({
        label: ch.label,
        crisisActorId: actorId,
        crisisChoiceId: ch.id,
        axes: ch.axes,
        circleDelta: ch.circleDelta,
        nextMood: ch.mood,
        replyText: ch.replyText
      }))
    });
    if (msg) {
      crisisState.messageId = msg.id;
    }

    // Hook listener for when the player answers this crisis message via Phone Chat
    eventBus.emit('npcCrisis:started', { actorId, crisis: crisisState, def });
    return crisisState;
  }

  resolveCrisisChoice(actorId, choiceId, options = {}) {
    const { fromSocialReply = false } = options || {};
    const loop = this.ensure();
    const def = UNMARKED_CRISES[actorId];
    const crisis = loop.activeCrises[actorId];
    if (!def || !crisis) return { ok: false, reason: 'no_active_crisis' };

    const choice = def.choices.find((c) => c.id === choiceId);
    if (!choice) return { ok: false, reason: 'invalid_choice' };

    if (choice.outcome === 'deferred') {
      if (!fromSocialReply && choice.axes) {
        socialGraphSystem.adjustAxes(actorId, choice.axes, choice.mood);
      }
      return { ok: true, deferred: true, outcome: 'deferred' };
    }

    // Deduct cost gently if specified
    if (choice.costMoney && Number(gameState.state.player?.money || 0) < choice.costMoney) {
      eventBus.emit('ui:toast', `💸 رصيدك لا يكفي لهذا الخيار (${choice.costMoney} €)`);
      return { ok: false, reason: 'insufficient_funds' };
    }
    if (choice.costMoney) {
      gameState.state.player.money = Math.round((Number(gameState.state.player.money || 0) - choice.costMoney) * 100) / 100;
    }
    if (choice.costEnergy && gameState.state.player?.needs) {
      const curEnergy = Number(gameState.state.player.needs.energy ?? 80);
      gameState.state.player.needs.energy = Math.max(5, curEnergy - choice.costEnergy);
    }
    if (choice.debtCost) {
      innerLifeSystem.addCognitiveDebt(choice.debtCost, `crisis_cost_${actorId}`);
    }
    if (choice.xpGain) {
      gameState.state.career = gameState.state.career || {};
      gameState.state.career.xp = (Number(gameState.state.career.xp) || 0) + choice.xpGain;
    }
    if (choice.debtRelief) {
      eventBus.emit('innerLife:calmBreak', { relief: choice.debtRelief, reason: `crisis_${actorId}` });
    }
    if (choice.stressRelief && gameState.state.player?.needs) {
      gameState.state.player.needs.stress = Math.max(0, (Number(gameState.state.player.needs.stress) || 0) - choice.stressRelief);
    }
    if (choice.moodDelta && gameState.state.player?.needs) {
      gameState.state.player.needs.mood = Math.min(100, (Number(gameState.state.player.needs.mood) || 75) + choice.moodDelta);
    }

    // Apply social axes & circle reputation if invoked directly (avoid double-apply on chat reply)
    const circle = socialGraphSystem.getContactMeta(actorId)?.circle || 'neighborhood';
    if (!fromSocialReply) {
      if (choice.axes) {
        socialGraphSystem.adjustAxes(actorId, choice.axes, choice.mood);
      }
      if (choice.circleDelta) {
        worldMemorySystem.shiftCircle(circle, choice.circleDelta, def.titleDe);
      }
    }
    if (choice.goodwillBuffer) {
      worldMemorySystem.shiftCircle(circle, choice.goodwillBuffer, `${actorId}_goodwill_buffer`);
    }

    // Apply lasting perks (only granted by costly/sacrificial choices!)
    if (!loop.perks || typeof loop.perks !== 'object') loop.perks = {};
    if (choice.perkTag === 'bakery_stammgast') loop.perks.bakeryStammgast = true;
    if (choice.perkTag === 'doener_vip') loop.perks.doenerVip = true;
    if (choice.perkTag === 'becker_ally') loop.perks.beckerAlly = true;
    if (choice.perkTag === 'lukas_confidant') loop.perks.lukasConfidant = true;

    const curDay = Number(gameState.state.time?.day) || 1;
    delete loop.activeCrises[actorId];
    loop.resolvedCrises[actorId] = {
      outcome: choice.outcome,
      choiceId: choice.id,
      day: curDay
    };

    const ns = loop.npcStates[actorId];
    if (ns) ns.lifeStatus = 'thriving';

    worldMemorySystem.recordMemory({
      actorId,
      circle,
      type: `crisis_${choice.outcome}`,
      day: curDay,
      location: ns?.currentLocation || 'Lindenstraße',
      sentiment: 'positive',
      weight: choice.outcome === 'helped' ? 9 : 4,
      summaryAr: choice.summaryAr || def.titleAr,
      summaryDe: choice.summaryDe || def.titleDe,
      tags: ['crisis', choice.outcome, actorId, ...(choice.perkTag ? [choice.perkTag] : [])],
      dedupeKey: `crisis_res_${actorId}`
    });

    eventBus.emit('npcCrisis:resolved', { actorId, outcome: choice.outcome, choice });
    return { ok: true, outcome: choice.outcome, choice };
  }

  _expireCrisis(actorId, curDay) {
    const loop = this.ensure();
    const def = UNMARKED_CRISES[actorId];
    if (!def || !loop.activeCrises[actorId]) return;

    delete loop.activeCrises[actorId];
    loop.resolvedCrises[actorId] = {
      outcome: 'ignored_adapted',
      day: curDay
    };

    const ns = loop.npcStates[actorId];
    if (ns) ns.lifeStatus = 'busy';

    const circle = socialGraphSystem.getContactMeta(actorId)?.circle || 'neighborhood';
    socialGraphSystem.adjustAxes(actorId, def.ignoredOutcome.axes, def.ignoredOutcome.mood);
    if (def.ignoredOutcome.circleDelta) {
      worldMemorySystem.shiftCircle(circle, def.ignoredOutcome.circleDelta, `ignored_${actorId}`);
    }
    worldMemorySystem.recordMemory({
      actorId,
      circle,
      type: 'crisis_adapted_alone',
      day: curDay,
      location: ns?.currentLocation || 'Lindenstraße',
      sentiment: 'negative',
      weight: 7,
      summaryAr: def.ignoredOutcome.summaryAr,
      summaryDe: def.ignoredOutcome.summaryDe,
      tags: ['crisis', 'adapted_alone', actorId],
      dedupeKey: `crisis_exp_${actorId}`
    });

    eventBus.emit('npcCrisis:expired', { actorId });
  }

  maybeShowStreetClue() {
    const loop = this.ensure();
    const curDay = Number(gameState.state.time?.day) || 1;
    if (loop.lastClueToastDay === curDay) return null;

    for (const actorId of Object.keys(loop.activeCrises)) {
      const st = loop.activeCrises[actorId];
      const def = UNMARKED_CRISES[actorId];
      if (!st || !def || st.clueSeen) continue;
      st.clueSeen = true;
      loop.lastClueToastDay = curDay;
      eventBus.emit('ui:toast', def.clueToastAr);
      return def;
    }
    return null;
  }

  _emitNpcRipple(curDay) {
    const ripples = [
      {
        actorId: 'lukas',
        text: 'صحيح، Frau Weber ذكرت بالمكتب إن Herr Schneider كان راضٍ عن تنظيم الـ Tickets هالأسبوع.',
        mood: 'متابع للأخبار'
      },
      {
        actorId: 'anna',
        text: 'شفت Herr Becker واقف قدام Bäckerei Müller الصبح عم يحكي معها عن ارتفاع أسعار الكهرباء بالحي.',
        mood: 'هادئة وملاحظة'
      },
      {
        actorId: 'doener_meister',
        text: 'اليوم الصبح مرّت Frau Müller وخدت علبة شاي — الجيران بهالشارع بيعرفوا بعض أكثر مما تتوقع!',
        mood: 'مضياف'
      }
    ];
    const pick = ripples[curDay % ripples.length];
    if (socialGraphSystem.getUnreadCount(pick.actorId) === 0) {
      socialGraphSystem.pushMessage(pick.actorId, {
        text: pick.text,
        mood: pick.mood,
        silent: true
      });
    }
  }
}

export const npcLifeLoopSystem = new NPCLifeLoopSystem();

// React seamlessly when player replies to a crisis message inside SocialGraphSystem chat
if (isFeatureEnabled('npcLifeLoopSystem')) {
  eventBus.on('social:replied', (payload) => {
    const { choice } = payload || {};
    if (choice?.crisisActorId && choice?.crisisChoiceId) {
      npcLifeLoopSystem.resolveCrisisChoice(choice.crisisActorId, choice.crisisChoiceId, { fromSocialReply: true });
    }
  });
}
