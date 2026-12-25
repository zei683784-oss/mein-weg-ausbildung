import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { isFeatureEnabled } from '../core/FeatureFlags.js';
import { worldMemorySystem } from './WorldMemorySystem.js';

/* ============================================================================
 * SocialGraphSystem.js
 * Multi-Dimensional Social Graph & Memory-Aware Reactive Messaging
 *  - Reuses the existing repository cast (Herr Schneider, Frau Weber,
 *    Herr Becker, Frau Müller, Usta Mehmet/Döner, Lukas, Anna).
 *  - 4 hidden axes (0–100): familiarity, trust, respect, closeness.
 *  - Strictly event-driven; zero per-frame allocations.
 * ============================================================================ */

export const SOCIAL_CAST = [
  {
    id: 'herr_schneider',
    name: 'Herr Schneider',
    nameAr: 'Herr Schneider (المدرّب)',
    roleAr: 'مشرف الـ Ausbildung · TechNova IT',
    roleDe: 'Ausbilder · TechNova IT',
    icon: '🏢',
    circle: 'work',
    defaultGoal: 'التأكد من التزامك بالدوام والـ Berichtsheft وتأهيلك لامتحان IHK',
    defaultMood: 'جاد ومتابع',
    baseAxes: { familiarity: 42, trust: 62, respect: 68, closeness: 24 }
  },
  {
    id: 'frau_weber',
    name: 'Frau Weber',
    nameAr: 'Frau Weber (زميلة المكتب)',
    roleAr: 'موظفة · TechNova IT',
    roleDe: 'Kollegin · TechNova IT',
    icon: '💼',
    circle: 'work',
    defaultGoal: 'الحفاظ على سير عمل الشبكة والمكتب بدون أعطال',
    defaultMood: 'عمليّة وهادئة',
    baseAxes: { familiarity: 34, trust: 52, respect: 58, closeness: 28 }
  },
  {
    id: 'herr_becker',
    name: 'Herr Becker',
    nameAr: 'Herr Becker (جار البناية)',
    roleAr: 'ممثل سكان Lindenstraße 14',
    roleDe: 'Nachbar · Hausgemeinschaft Nr. 14',
    icon: '🏠',
    circle: 'neighborhood',
    defaultGoal: 'حفظ الهدوء (Ruhezeit) والالتزام بقواعد السكن وفرز النفايات',
    defaultMood: 'منظّم وحذر',
    baseAxes: { familiarity: 38, trust: 54, respect: 56, closeness: 26 }
  },
  {
    id: 'frau_mueller',
    name: 'Frau Müller',
    nameAr: 'Frau Müller (صاحبة المخبز)',
    roleAr: 'Bäckerei Müller · جارة الطابق الثالث',
    roleDe: 'Bäckerei Müller · 3. OG',
    icon: '🥨',
    circle: 'neighborhood',
    defaultGoal: 'خدمة أهل الحي بخبز طازج وبناء جيرة طيبة',
    defaultMood: 'ودودة ونشيطة',
    baseAxes: { familiarity: 30, trust: 52, respect: 54, closeness: 34 }
  },
  {
    id: 'doener_meister',
    name: 'Usta Mehmet',
    nameAr: 'Usta Mehmet (محل الدونر)',
    roleAr: 'صاحب Döner & Imbiss · Lindenstraße',
    roleDe: 'Döner & Imbiss · Lindenstraße',
    icon: '🥙',
    circle: 'market',
    defaultGoal: 'تقديم أسرع خدمة وكسب زبائن أوفياء من أهل الحي والموصّلين',
    defaultMood: 'مرح ومضياف',
    baseAxes: { familiarity: 28, trust: 50, respect: 52, closeness: 38 }
  },
  {
    id: 'lukas',
    name: 'Lukas',
    nameAr: 'Lukas (زميلك Azubi)',
    roleAr: 'زميل التدريب وصديق في Berlin',
    roleDe: 'Azubi-Kollege & Freund',
    icon: '💻',
    circle: 'social',
    defaultGoal: 'موازنة الدراسة والدوام والبحث عن رفقة لطيفة بعد الشغل',
    defaultMood: 'متحمّس ومرتاح',
    baseAxes: { familiarity: 50, trust: 56, respect: 52, closeness: 54 }
  },
  {
    id: 'anna',
    name: 'Anna',
    nameAr: 'Anna (جارة الشارع)',
    roleAr: 'جارة من الحي وتدرس التصميم',
    roleDe: 'Nachbarin · Lindenstraße',
    icon: '☕',
    circle: 'social',
    defaultGoal: 'التعرّف على وجوه لطيفة في الحي وتجربة مقاهي جديدة',
    defaultMood: 'هادئة ومبتسمة',
    baseAxes: { familiarity: 26, trust: 48, respect: 50, closeness: 36 }
  }
];

const CAST_BY_ID = Object.fromEntries(SOCIAL_CAST.map((c) => [c.id, c]));
const MAX_THREAD_LEN = 24;

function clamp(v, min = 0, max = 100) {
  return Math.max(min, Math.min(max, v));
}

export const VITAMIN_B_FAVORS = [
  {
    id: 'becker_altbau_ref',
    actorId: 'herr_becker',
    icon: '🔑',
    requiredTrust: 70,
    titleAr: 'توصية المؤجر لشقة 2-Zimmer Altbau',
    descAr: 'خطاب تزكية شخصي من Herr Becker يثبت التزامك بالهدوء والإيجار.',
    effectAr: 'خصم 150 € من تأمين Altbau + تسهيل شرط SCHUFA بمقدار -6 نقاط.'
  },
  {
    id: 'schneider_work_ref',
    actorId: 'herr_schneider',
    icon: '💼',
    requiredTrust: 70,
    titleAr: 'توصية مهنية من TechNova IT',
    descAr: 'شهادة ثقة من مدرّبك تفتح لك أولوية في المهام وترفع عائد الخبرة.',
    effectAr: '+15% XP إضافي بمهام المسار المهني + دفعة تقدير +90 €.'
  },
  {
    id: 'mueller_kiez_ref',
    actorId: 'frau_mueller',
    icon: '🥨',
    requiredTrust: 70,
    titleAr: 'تزكية أهل الحي من Bäckerei Müller',
    descAr: 'كلمة طيبة بين سكان Lindenstraße تعزز مكانتك وتخفّف ضغط التأمين.',
    effectAr: '+8 سمعة حي + تخفيض إضافي 100 € على تأمين Altbau.'
  },
  {
    id: 'lukas_secret_contract',
    actorId: 'lukas',
    icon: '🤝',
    requiredTrust: 70,
    titleAr: 'عقد شبكة حصري عبر Lukas',
    descAr: 'صديقك يرشّحك سراً لمهمة تقنية مدفوعة خارج السوق العام.',
    effectAr: 'يفتح فرصة عاجلة مخفية بعائد مرتفع (~185 € + 28 XP).'
  }
];

function createDefaultVitaminBState() {
  return {
    claimed: {},
    activePerks: {
      altbauDiscount: 0,
      altbauSchufaEase: 0,
      workHurdleEase: false,
      contractBoost: false
    }
  };
}

function createDefaultSuretyState() {
  return {
    lastOfferedCycle: 0,
    active: null,
    history: []
  };
}

export function createDefaultSocialGraph() {
  const contacts = {};
  const threads = {};

  for (const c of SOCIAL_CAST) {
    contacts[c.id] = {
      familiarity: c.baseAxes.familiarity,
      trust: c.baseAxes.trust,
      respect: c.baseAxes.respect,
      closeness: c.baseAxes.closeness,
      currentGoal: c.defaultGoal,
      mood: c.defaultMood,
      lastContactDay: 0
    };
    threads[c.id] = [];
  }

  // Seed 2 grounded starting threads so Contacts & Chat immediately feels alive
  threads.herr_becker.push({
    id: 'msg_becker_welcome',
    from: 'npc',
    day: 1,
    read: false,
    answered: false,
    text: 'أهلاً بك في Lindenstraße 14! (Willkommen im Haus!) إن التزمت بساعات الهدوء بعد 22:00 وفرز النفايات، سنكون جيراناً رائعين.',
    choices: [
      {
        label: 'شكراً Herr Becker، رح ألتزم بالقواعد تماماً',
        axes: { familiarity: 6, trust: 8, respect: 8, closeness: 4 },
        circleDelta: 4,
        memory: {
          type: 'promise_house_rules',
          sentiment: 'positive',
          weight: 3,
          summaryAr: 'طمأنت Herr Becker بأنك ستحترم قواعد البناية وهدوء الليل.',
          summaryDe: 'Herr Becker versichert, die Hausordnung zu achten.',
          tags: ['house_rules', 'polite']
        },
        replyText: '👍 هذا ما أتوقعه! إذا احتجت شيئاً بالبناية أنا بالطابق الأول.'
      },
      {
        label: 'حاضر، بس خبرني لو صار أي صوت بالغلط',
        axes: { familiarity: 8, trust: 4, respect: 3, closeness: 6 },
        circleDelta: 2,
        memory: {
          type: 'friendly_boundary',
          sentiment: 'neutral',
          weight: 2,
          summaryAr: 'اتفقت مع Herr Becker على التواصل بودّ إن حصل أي إزعاج غير مقصود.',
          summaryDe: 'Mit Herr Becker auf offene Nachbarschaftskommunikation geeinigt.',
          tags: ['communication']
        },
        replyText: '😊 اتفقنا! التواصل المباشر دائماً أفضل من الشكاوى.'
      }
    ]
  });

  threads.lukas.push({
    id: 'msg_lukas_intro',
    from: 'npc',
    day: 1,
    read: false,
    answered: false,
    text: 'هلا! أنا Lukas، زميلك بالـ Ausbildung في TechNova IT. أول أسبوع بألمانيا دايماً بيلخبط — إذا بدك مساعدة بالنظام أو قهوة بعد الدوام احكيلي!',
    choices: [
      {
        label: 'يا ريت! خلينا نشرب قهوة قريباً',
        axes: { familiarity: 10, trust: 6, respect: 4, closeness: 10 },
        circleDelta: 5,
        memory: {
          type: 'friendship_spark',
          sentiment: 'positive',
          weight: 4,
          summaryAr: 'بدأت صداقة دافئة مع Lukas واتفقتم على لقاء قريب بعد الدوام.',
          summaryDe: 'Guter Start in die Freundschaft mit Lukas.',
          tags: ['friendship', 'coffee']
        },
        replyText: '🔥 تمام! بنشوف حالنا بشارع Lindenstraße بعد الشغل.'
      },
      {
        label: 'شكراً، أهم شي أفهم شغل المكتب أول شي',
        axes: { familiarity: 5, trust: 6, respect: 8, closeness: 2 },
        circleDelta: 2,
        memory: {
          type: 'professional_focus',
          sentiment: 'neutral',
          weight: 2,
          summaryAr: 'فضّلت التركيز على التأقلم المهني مع Lukas في البداية.',
          summaryDe: 'Mit Lukas zuerst auf den Ausbildungsstart fokussiert.',
          tags: ['work_focus']
        },
        replyText: '👍 مفهوم تماماً، إذا علقت بأي تذكرة ابعتلي.'
      }
    ]
  });

  return {
    contacts,
    threads,
    seq: 10,
    lastLukasCheckDay: 1,
    lastAnnaCheckDay: 0,
    vitaminB: createDefaultVitaminBState(),
    surety: createDefaultSuretyState()
  };
}

class SocialGraphSystem {
  constructor() {
    this._bound = false;
    this.init();
  }

  init() {
    if (!isFeatureEnabled('socialGraphSystem')) return;
    if (this._bound) return;
    this._bound = true;

    eventBus.on('state:loaded', () => this.ensure());
    eventBus.on('state:reset', () => this.ensure());

    // Real existing & lightweight hooked gameplay events (defensively defaulted)
    eventBus.on('economy:ruhezeitNoise', (payload) => this._onRuhezeitNoise(payload || {}));
    eventBus.on('economy:billPaid', (payload) => this._onBillPaid(payload || {}));
    eventBus.on('economy:mahnung', (payload) => this._onMahnung(payload || {}));
    eventBus.on('career:shiftCompleted', (payload) => this._onShiftCompleted(payload || {}));
    eventBus.on('career:shiftSkipped', (payload) => this._onShiftSkipped(payload || {}));
    eventBus.on('career:berichtsheftSubmitted', (payload) => this._onBerichtsheft(payload || {}));
    eventBus.on('career:freelanceCompleted', (payload) => this._onFreelance(payload || {}));
    eventBus.on('world:trashSorted', () => this._onTrashSorted());
    eventBus.on('world:doenerBought', () => this._onDoenerBought());
    eventBus.on('world:bakeryBought', () => this._onBakeryBought());

    // Phase 3B rumor & life consequence listeners
    eventBus.on('npcCrisis:resolved', (payload) => this._onCrisisResolved(payload || {}));
    eventBus.on('career:pathChanged', (payload) => this._onCareerPathChanged(payload || {}));
    eventBus.on('opportunities:accepted', (payload) => this._onOpportunityAccepted(payload || {}));

    eventBus.on('time:newDay', (payload) => {
      const { day } = payload || {};
      this._syncDeliveriesFromMeta();
      this._checkSuretyDeadline(day);
      worldMemorySystem.decayOldRumors(day);
      this._maybeSendLivingPulse(day);
    });

    eventBus.on('hud:refresh', () => {
      this._syncDeliveriesFromMeta();
    });
  }

  ensure() {
    const st = gameState.state;
    const base = createDefaultSocialGraph();

    if (!st.socialGraph || typeof st.socialGraph !== 'object') {
      st.socialGraph = base;
    }

    const sg = st.socialGraph;
    if (!sg.contacts || typeof sg.contacts !== 'object') sg.contacts = {};
    if (!sg.threads || typeof sg.threads !== 'object') sg.threads = {};
    if (!Number.isFinite(Number(sg.seq)) || sg.seq < 1) sg.seq = 10;
    if (!Number.isFinite(Number(sg.lastLukasCheckDay))) sg.lastLukasCheckDay = 1;
    if (!Number.isFinite(Number(sg.lastAnnaCheckDay))) sg.lastAnnaCheckDay = 0;

    if (!sg.vitaminB || typeof sg.vitaminB !== 'object') sg.vitaminB = createDefaultVitaminBState();
    if (!sg.vitaminB.claimed || typeof sg.vitaminB.claimed !== 'object') sg.vitaminB.claimed = {};
    if (!sg.vitaminB.activePerks || typeof sg.vitaminB.activePerks !== 'object') {
      sg.vitaminB.activePerks = createDefaultVitaminBState().activePerks;
    }
    const vbPerks = sg.vitaminB.activePerks;
    vbPerks.altbauDiscount = Number.isFinite(Number(vbPerks.altbauDiscount)) ? Math.max(0, Math.min(250, Number(vbPerks.altbauDiscount))) : 0;
    vbPerks.altbauSchufaEase = Number.isFinite(Number(vbPerks.altbauSchufaEase)) ? Math.max(0, Math.min(12, Number(vbPerks.altbauSchufaEase))) : 0;
    vbPerks.workHurdleEase = Boolean(vbPerks.workHurdleEase);
    vbPerks.contractBoost = Boolean(vbPerks.contractBoost);

    if (!sg.surety || typeof sg.surety !== 'object') sg.surety = createDefaultSuretyState();
    if (!Number.isFinite(Number(sg.surety.lastOfferedCycle))) sg.surety.lastOfferedCycle = 0;
    if (!Array.isArray(sg.surety.history)) sg.surety.history = [];
    if (sg.surety.active && typeof sg.surety.active !== 'object') sg.surety.active = null;

    for (const c of SOCIAL_CAST) {
      const existing = sg.contacts[c.id];
      if (!existing || typeof existing !== 'object') {
        sg.contacts[c.id] = { ...base.contacts[c.id] };
      } else {
        existing.familiarity = Number.isFinite(Number(existing.familiarity))
          ? clamp(Number(existing.familiarity))
          : c.baseAxes.familiarity;
        existing.trust = Number.isFinite(Number(existing.trust))
          ? clamp(Number(existing.trust))
          : c.baseAxes.trust;
        existing.respect = Number.isFinite(Number(existing.respect))
          ? clamp(Number(existing.respect))
          : c.baseAxes.respect;
        existing.closeness = Number.isFinite(Number(existing.closeness))
          ? clamp(Number(existing.closeness))
          : c.baseAxes.closeness;
        existing.currentGoal = existing.currentGoal || c.defaultGoal;
        existing.mood = existing.mood || c.defaultMood;
        existing.lastContactDay = Number(existing.lastContactDay) || 0;
      }

      if (!Array.isArray(sg.threads[c.id])) {
        sg.threads[c.id] = base.threads[c.id] ? [...base.threads[c.id]] : [];
      }
    }

    return sg;
  }

  getCast() {
    return SOCIAL_CAST;
  }

  getContactMeta(actorId) {
    return CAST_BY_ID[actorId] || null;
  }

  getContactState(actorId) {
    const sg = this.ensure();
    return sg.contacts[actorId] || null;
  }

  getThread(actorId) {
    const sg = this.ensure();
    return sg.threads[actorId] || [];
  }

  getUnreadCount(actorId = null) {
    const sg = this.ensure();
    if (actorId) {
      const list = sg.threads[actorId] || [];
      return list.filter((m) => m.from === 'npc' && (!m.read || (m.choices?.length && !m.answered))).length;
    }
    let total = 0;
    for (const c of SOCIAL_CAST) {
      const list = sg.threads[c.id] || [];
      total += list.filter((m) => m.from === 'npc' && (!m.read || (m.choices?.length && !m.answered))).length;
    }
    return total;
  }

  markThreadRead(actorId) {
    const sg = this.ensure();
    const list = sg.threads[actorId];
    if (!list) return;
    let changed = false;
    for (const m of list) {
      if (m.from === 'npc' && !m.read) {
        m.read = true;
        changed = true;
      }
    }
    if (changed) {
      eventBus.emit('phone:badge');
    }
  }

  adjustAxes(actorId, deltas = {}, mood = null) {
    const sg = this.ensure();
    const st = sg.contacts[actorId];
    if (!st) return null;

    if (deltas.familiarity) st.familiarity = clamp(st.familiarity + deltas.familiarity);
    if (deltas.trust) st.trust = clamp(st.trust + deltas.trust);
    if (deltas.respect) st.respect = clamp(st.respect + deltas.respect);
    if (deltas.closeness) st.closeness = clamp(st.closeness + deltas.closeness);
    if (mood) st.mood = mood;
    st.lastContactDay = Number(gameState.state.time?.day) || 1;
    return st;
  }

  getRelationshipLabel(actorId) {
    const st = this.getContactState(actorId);
    if (!st) return { labelAr: 'شخص عابر', labelDe: 'Unbekannt', color: '#94a3b8' };

    const { familiarity: f, trust: t, respect: r, closeness: cl } = st;
    if (t < 36 || r < 34) {
      return { labelAr: 'علاقة متوترة وحذرة', labelDe: 'Angespannt', color: '#f87171' };
    }
    if (cl >= 70 && t >= 66) {
      return { labelAr: 'صديق قريب وموثوق جداً', labelDe: 'Enge Vertrauensperson', color: '#fbbf24' };
    }
    if (r >= 72 && t >= 68 && cl < 45) {
      return { labelAr: 'ثقة مهنية عالية بمسافة شخصية', labelDe: 'Professioneller Respekt', color: '#4ade80' };
    }
    if (t >= 68 && f >= 58) {
      return { labelAr: 'علاقة دافئة وموثوقة', labelDe: 'Vertrauenswürdig', color: '#4ade80' };
    }
    if (f >= 52) {
      return { labelAr: 'وجه مألوف ومعرفة طيبة', labelDe: 'Guter Bekannter', color: '#38bdf8' };
    }
    return { labelAr: 'معرفة أولية في بدايتها', labelDe: 'Lockerer Kontakt', color: '#94a3b8' };
  }

  getContextualGreeting(actorId) {
    const meta = this.getContactMeta(actorId);
    const st = this.getContactState(actorId);
    if (!meta || !st) return '';

    const memories = worldMemorySystem.getMemoriesForActor(actorId, 1);
    const topMem = memories[0] || null;
    if (topMem) {
      worldMemorySystem.markRecalled(topMem.id);
      if (topMem.sentiment === 'negative') {
        return `${meta.name}: ما زلت أتذكر (${topMem.summaryAr}) — أتمنى أن تكون الأمور أهدأ الآن.`;
      }
      if (topMem.sentiment === 'positive') {
        return `${meta.name}: أهلاً! أتذكر موقفك الطيب (${topMem.summaryAr}).`;
      }
    }

    if (st.trust >= 70) {
      return `${meta.name}: أهلاً بك دائماً! يسعدني التعامل مع شخص مثلك يُعتمد عليه.`;
    }
    if (st.familiarity >= 50) {
      return `${meta.name}: مرحباً مجدداً! كيف تسير أمورك هذا الأسبوع؟`;
    }
    return `${meta.name}: Hallo! أهلاً بك.`;
  }

  pushMessage(actorId, { text, choices = [], memoryId = null, mood = null, silent = false } = {}) {
    const sg = this.ensure();
    const meta = this.getContactMeta(actorId);
    if (!meta || !text) return null;

    const curDay = Number(gameState.state.time?.day) || 1;
    const thread = sg.threads[actorId] || (sg.threads[actorId] = []);
    const msg = {
      id: `smsg_${sg.seq++}_${curDay}`,
      from: 'npc',
      text: String(text),
      day: curDay,
      memoryId,
      read: false,
      answered: false,
      choices: Array.isArray(choices) ? choices : [],
      chosenLabel: null
    };

    thread.push(msg);
    if (thread.length > MAX_THREAD_LEN) {
      thread.splice(0, thread.length - MAX_THREAD_LEN);
    }

    if (sg.contacts[actorId]) {
      sg.contacts[actorId].lastContactDay = curDay;
      if (mood) sg.contacts[actorId].mood = mood;
    }

    if (!silent) {
      const preview = text.length > 52 ? `${text.slice(0, 50)}…` : text;
      eventBus.emit('ui:toast', `📩 رسالة من ${meta.name}: ${preview}`);
    }
    eventBus.emit('social:messageReceived', { actorId, msg });
    eventBus.emit('phone:badge');
    return msg;
  }

  answerMessage(actorId, msgId, choiceIndex) {
    const sg = this.ensure();
    const meta = this.getContactMeta(actorId);
    const thread = sg.threads[actorId];
    if (!meta || !thread) return null;

    const msg = thread.find((m) => m.id === msgId);
    if (!msg || msg.answered) return null;

    const choice = msg.choices?.[choiceIndex];
    if (!choice) return null;

    msg.answered = true;
    msg.read = true;
    msg.chosenLabel = choice.label;

    const curDay = Number(gameState.state.time?.day) || 1;
    thread.push({
      id: `smsg_${sg.seq++}_${curDay}`,
      from: 'player',
      text: choice.label,
      day: curDay,
      read: true,
      answered: true,
      choices: []
    });

    if (choice.axes) {
      this.adjustAxes(actorId, choice.axes, choice.nextMood || null);
    }
    if (choice.circleDelta) {
      worldMemorySystem.shiftCircle(meta.circle, choice.circleDelta, `reply:${actorId}`);
    }

    let memId = null;
    if (choice.memory) {
      const mem = worldMemorySystem.recordMemory({
        actorId,
        circle: meta.circle,
        type: choice.memory.type || 'conversation',
        day: curDay,
        location: 'Phone Chat',
        sentiment: choice.memory.sentiment || 'neutral',
        weight: choice.memory.weight || 3,
        summaryAr: choice.memory.summaryAr || '',
        summaryDe: choice.memory.summaryDe || '',
        tags: choice.memory.tags || ['chat_reply']
      });
      memId = mem?.id || null;
    }

    if (choice.replyText) {
      thread.push({
        id: `smsg_${sg.seq++}_${curDay}`,
        from: 'npc',
        text: choice.replyText,
        day: curDay,
        memoryId: memId,
        read: true,
        answered: true,
        choices: []
      });
    }

    if (thread.length > MAX_THREAD_LEN) {
      thread.splice(0, thread.length - MAX_THREAD_LEN);
    }

    eventBus.emit('social:replied', { actorId, msgId, choice });
    eventBus.emit('phone:badge');
    eventBus.emit('hud:refresh');
    return choice;
  }

  /* ---------------- Event-Driven Memory & Reactive Message Hooks ---------------- */

  _onRuhezeitNoise({ source = 'general', day } = {}) {
    const curDay = day || Number(gameState.state.time?.day) || 1;
    const mem = worldMemorySystem.recordMemory({
      actorId: 'herr_becker',
      circle: 'neighborhood',
      type: 'ruhezeit_complaint',
      day: curDay,
      location: 'Lindenstraße 14',
      sentiment: 'negative',
      weight: 6,
      summaryAr: 'طرق Herr Becker على الجدار بسبب الضجة أثناء ساعات الهدوء (Ruhezeit).',
      summaryDe: 'Lärmbeschwerde von Herr Becker während der Ruhezeit.',
      tags: ['ruhezeit', 'noise', 'complaint', source],
      dedupeKey: `ruhezeit_d${curDay}`
    });

    this.adjustAxes('herr_becker', { familiarity: 3, trust: -8, respect: -9, closeness: -6 }, 'متضايق');
    worldMemorySystem.shiftCircle('neighborhood', -6, 'ruhezeit_noise');
    worldMemorySystem.seedRumor?.({
      kind: 'ruhezeit',
      actorId: 'herr_becker',
      circle: 'neighborhood',
      sentiment: 'negative',
      day: curDay,
      strength: 2,
      repDelta: -2,
      summaryAr: 'الجيران تهامسوا عن ضجة بعد العاشرة ليلاً في الطابق الثاني.',
      summaryDe: 'Gerücht über Ruhestörung nach 22:00 Uhr.',
      dedupeKey: `rum_ruhezeit_d${curDay}`
    });

    this.pushMessage('herr_becker', {
      text: 'مساء الخير... هذا ليس لطيفاً. الآن وقت Ruhezeit بعد العاشرة ليلاً والضجة تصلني من شقتك.',
      memoryId: mem.id,
      mood: 'متضايق',
      choices: [
        {
          label: 'أعتذر بصدق، سأخفّض الصوت فوراً',
          axes: { trust: 6, respect: 7, closeness: 3 },
          circleDelta: 3,
          nextMood: 'أهدأ',
          memory: {
            type: 'ruhezeit_apology',
            sentiment: 'positive',
            weight: 3,
            summaryAr: 'اعتذرت لـ Herr Becker باحترام بعد ضجة الليل ووعدته بالهدوء.',
            summaryDe: 'Bei Herr Becker für den nächtlichen Lärm entschuldigt.',
            tags: ['apology', 'ruhezeit']
          },
          replyText: 'شكراً لتفهمك. ليلة هادئة!'
        },
        {
          label: 'لم أنتبه للوقت، سأستخدم سماعات',
          axes: { familiarity: 4, trust: 3, respect: 3, closeness: 1 },
          circleDelta: 1,
          nextMood: 'حذر',
          replyText: 'فكرة جيدة. القواعد هنا تريح الجميع.'
        },
        {
          label: 'كنت فقط أتحرّك في شقتي، أعتقد الصوت بسيط',
          axes: { trust: -6, respect: -7, closeness: -6 },
          circleDelta: -4,
          nextMood: 'منزعج',
          memory: {
            type: 'ruhezeit_argument',
            sentiment: 'negative',
            weight: 5,
            summaryAr: 'دافعت عن نفسك ببرود أمام Herr Becker بخصوص صوت الليل.',
            summaryDe: 'Abweisend auf die Lärmbeschwerde reagiert.',
            tags: ['conflict', 'ruhezeit']
          },
          replyText: 'آمل ألا تتكرر، وإلا سأضطر لإبلاغ إدارة البناية.'
        }
      ]
    });
  }

  _onBillPaid({ bill, schufaGain } = {}) {
    if (!bill) return;
    const curDay = Number(gameState.state.time?.day) || 1;
    const onTime = (bill.mahnstufe || 0) === 0;
    const isRent = bill.category === 'rent';

    const mem = worldMemorySystem.recordMemory({
      actorId: isRent ? 'herr_becker' : 'world',
      circle: isRent ? 'neighborhood' : 'market',
      type: onTime ? 'bill_paid_on_time' : 'bill_paid_late',
      day: curDay,
      location: 'Sparkasse SEPA',
      sentiment: onTime ? 'positive' : 'neutral',
      weight: isRent ? 6 : 3,
      summaryAr: onTime
        ? `سدّدت ${bill.titleAr} في موعدها وعززت سمعتك المالية لدى SCHUFA.`
        : `سدّدت ${bill.titleAr} بعد إنذار تأخير (Mahnung).`,
      summaryDe: onTime
        ? `${bill.titleDe} pünktlich per SEPA bezahlt.`
        : `${bill.titleDe} nach Mahnung beglichen.`,
      tags: onTime ? ['sepa', 'on_time', bill.category] : ['sepa', 'late_settled', bill.category],
      dedupeKey: `bill_paid_${bill.id}`
    });

    worldMemorySystem.shiftCircle(isRent ? 'neighborhood' : 'market', onTime ? 4 : 1, 'bill_paid');

    if (isRent) {
      this.adjustAxes('herr_becker', onTime ? { trust: 5, respect: 6 } : { trust: 1, respect: 1 }, onTime ? 'مرتاح' : 'حذر');
      if (onTime) {
        worldMemorySystem.seedRumor?.({
          kind: 'reliable_tenant',
          actorId: 'herr_becker',
          circle: 'neighborhood',
          sentiment: 'positive',
          day: curDay,
          strength: 2,
          repDelta: 2,
          summaryAr: 'سمعت إدارة البناية وأهل الطابق الأول أنك من أكثر المستأجرين التزاماً.',
          summaryDe: 'Guter Ruf als pünktlicher Mieter im Haus.',
          dedupeKey: `rum_rent_ok_${bill.id}`
        });
        this.pushMessage('herr_becker', {
          text: 'سمعت من إدارة البناية أن إيجارك وصل بموعده تماماً بدون أي تأخير. أناس ملتزمون مثلك يريحون الجميع!',
          memoryId: mem.id,
          mood: 'مرتاح',
          choices: [
            {
              label: 'الالتزام بالمواعيد أولوية عندي',
              axes: { trust: 4, respect: 5, familiarity: 3 },
              circleDelta: 2,
              replyText: 'رائع! هكذا تُبنى الثقة الحقيقية هنا.'
            },
            {
              label: 'شكراً، بصراحة تعوّدت على نظام SEPA',
              axes: { familiarity: 6, closeness: 4, trust: 2 },
              circleDelta: 1,
              replyText: '😊 بعد فترة يصير كل شيء أسهل وأوضح.'
            }
          ]
        });
      }
    }
  }

  _onMahnung({ bill, level } = {}) {
    if (!bill) return;
    const curDay = Number(gameState.state.time?.day) || 1;
    const mem = worldMemorySystem.recordMemory({
      actorId: bill.category === 'rent' ? 'herr_becker' : 'world',
      circle: 'neighborhood',
      type: `mahnung_${level || 1}`,
      day: curDay,
      location: 'Briefkasten Nr. 14',
      sentiment: 'negative',
      weight: level >= 3 ? 8 : 5,
      summaryAr: `وصل إنذار تأخير (Mahnung ${level || 1}) بخصوص ${bill.titleAr}.`,
      summaryDe: `Mahnung (${level || 1}) für ${bill.titleDe} erhalten.`,
      tags: ['mahnung', 'debt', bill.category],
      dedupeKey: `mahnung_${level}_${bill.id}`
    });

    worldMemorySystem.seedRumor?.({
      kind: 'late_bill',
      actorId: 'herr_becker',
      circle: 'neighborhood',
      sentiment: 'negative',
      day: curDay,
      strength: level >= 2 ? 4 : 3,
      repDelta: -3,
      summaryAr: 'لوحظت ظروف Mahnung رسمية في صندوق بريدك هذا الأسبوع.',
      summaryDe: 'Offizielle Mahnbriefe im Briefkasten bemerkt.',
      dedupeKey: `rum_mahnung_${level}_${bill.id}`
    });

    if (bill.category === 'rent') {
      this.adjustAxes('herr_becker', { trust: -6, respect: -5 }, 'قلق');
      this.pushMessage('herr_becker', {
        text: 'يا جار، رأيت ظرفاً رسمياً من إدارة البناية لك بالصندوق... أتمنى أن تحلّ موضوع الإيجار قريباً قبل أن تتعقّد الأمور.',
        memoryId: mem.id,
        mood: 'قلق',
        choices: [
          {
            label: 'شكراً على التنبيه، رح أسدّده من Sparkasse',
            axes: { trust: 3, respect: 3, closeness: 2 },
            circleDelta: 1,
            replyText: 'جيد جداً، لا تؤجّل هذه الظروف أبداً.'
          }
        ]
      });
    }

    // Phase 3B Surety / Bail offer in a genuine financial crunch
    this.checkSuretyOffer({ reason: 'mahnung', bill });
  }

  _onShiftCompleted({ destination, score, earnedMoney } = {}) {
    const curDay = Number(gameState.state.time?.day) || 1;
    const isWork = destination === 'work';
    const good = (score || 0) >= 2;

    const mem = worldMemorySystem.recordMemory({
      actorId: 'herr_schneider',
      circle: 'work',
      type: isWork ? (good ? 'work_shift_strong' : 'work_shift_rough') : 'school_day',
      day: curDay,
      location: isWork ? 'TechNova IT' : 'Berufsschule',
      sentiment: good ? 'positive' : 'negative',
      weight: good ? 5 : 4,
      summaryAr: isWork
        ? (good ? `قدّمت دواماً متميزاً في TechNova IT (+${earnedMoney || 0} €).` : 'مررت بيوم عمل صعب في TechNova IT وتراجع التركيز.')
        : 'حضرت حصة الـ Berufsschule وتقدّمت في مسار التدريب.',
      summaryDe: isWork
        ? (good ? 'Starke Leistung im Betrieb TechNova IT.' : 'Schwieriger Arbeitstag bei TechNova IT.')
        : 'Berufsschule besucht.',
      tags: isWork ? (good ? ['work', 'reliable'] : ['work', 'mistake']) : ['school', 'learning'],
      dedupeKey: `shift_${destination}_d${curDay}`
    });

    this.adjustAxes(
      'herr_schneider',
      good ? { familiarity: 4, trust: 5, respect: 6 } : { familiarity: 2, trust: -4, respect: -5 },
      good ? 'راضٍ' : 'متحفّظ'
    );
    worldMemorySystem.shiftCircle('work', good ? 5 : -3, 'shift_completed');

    if (isWork && good) {
      this.adjustAxes('frau_weber', { familiarity: 4, trust: 4, respect: 4 }, 'ممتنة');
      if ((Number(gameState.state.career?.totalShifts) || 0) % 2 === 1) {
        this.pushMessage('frau_weber', {
          text: 'لاحظت كيف رتّبت أمور المكتب اليوم بهدوء وتركيز. وجود متدرب يُعتمد عليه يفرّق معنا فعلاً!',
          memoryId: mem.id,
          mood: 'ممتنة',
          choices: [
            {
              label: 'شكراً Frau Weber، هذا يسعدني',
              axes: { familiarity: 5, trust: 4, respect: 5, closeness: 3 },
              circleDelta: 2,
              replyText: 'بكل صراحة تستحقها. واصل بنفس الأسلوب!'
            },
            {
              label: 'إذا احتجتِ أي مساعدة بالشبكة أنا جاهز',
              axes: { trust: 6, respect: 6, familiarity: 3 },
              circleDelta: 3,
              replyText: 'ممتاز، سأضع اسمك ببالي عند المهمة القادمة.'
            }
          ]
        });
      }
    }
  }

  _onShiftSkipped({ day, dayNameAr } = {}) {
    const curDay = day || Number(gameState.state.time?.day) || 1;
    worldMemorySystem.recordMemory({
      actorId: 'herr_schneider',
      circle: 'work',
      type: 'shift_skipped',
      day: curDay,
      location: 'TechNova IT',
      sentiment: 'negative',
      weight: 7,
      summaryAr: `تغيّبت عن دوام ${dayNameAr || 'اليوم'} بدون مبرّر رسمي.`,
      summaryDe: 'Unentschuldigtes Fehlen im Betrieb.',
      tags: ['absence', 'warning'],
      dedupeKey: `skip_d${curDay}`
    });
    this.adjustAxes('herr_schneider', { trust: -9, respect: -8, closeness: -4 }, 'منزعج');
    worldMemorySystem.shiftCircle('work', -7, 'shift_skipped');
  }

  _onBerichtsheft({ week } = {}) {
    const curDay = Number(gameState.state.time?.day) || 1;
    const mem = worldMemorySystem.recordMemory({
      actorId: 'herr_schneider',
      circle: 'work',
      type: 'berichtsheft_done',
      day: curDay,
      location: 'TechNova IT',
      sentiment: 'positive',
      weight: 4,
      summaryAr: `سلّمت تقرير Berichtsheft للأسبوع ${week || ''} بانتظام.`,
      summaryDe: `Berichtsheft für Woche ${week || ''} fristgerecht abgegeben.`,
      tags: ['berichtsheft', 'organized'],
      dedupeKey: `berichtsheft_w${week || curDay}`
    });
    this.adjustAxes('herr_schneider', { trust: 5, respect: 6, familiarity: 2 }, 'راضٍ');
    worldMemorySystem.shiftCircle('work', 4, 'berichtsheft');
    this.pushMessage('herr_schneider', {
      text: 'وصلني الـ Berichtsheft مرتباً وواضحاً. الالتزام بهذه التفاصيل هو ما يميّز المتدرب الناجح.',
      memoryId: mem.id,
      mood: 'راضٍ',
      choices: [
        {
          label: 'شكراً، سأحافظ على نفس الدقة',
          axes: { trust: 3, respect: 4 },
          circleDelta: 2,
          replyText: 'ممتاز، استمر!'
        }
      ]
    });
  }

  _onFreelance({ pay } = {}) {
    const curDay = Number(gameState.state.time?.day) || 1;
    worldMemorySystem.recordMemory({
      actorId: 'lukas',
      circle: 'market',
      type: 'freelance_gig',
      day: curDay,
      location: 'Berlin / Remote',
      sentiment: 'positive',
      weight: 4,
      summaryAr: `أنجزت مهمة تقنية جانبية (Freelance) وربحت +${pay || 0} €.`,
      summaryDe: `Kleinen IT-Nebenjob erfolgreich abgeschlossen (+${pay || 0} €).`,
      tags: ['freelance', 'side_income', 'tech'],
      dedupeKey: `freelance_d${curDay}`
    });
    worldMemorySystem.shiftCircle('market', 5, 'freelance');
  }

  _onTrashSorted() {
    const curDay = Number(gameState.state.time?.day) || 1;
    worldMemorySystem.recordMemory({
      actorId: 'herr_becker',
      circle: 'neighborhood',
      type: 'muelltrennung',
      day: curDay,
      location: 'Lindenstraße 14',
      sentiment: 'positive',
      weight: 3,
      summaryAr: 'التزمت بفرز النفايات (Mülltrennung) في البناية.',
      summaryDe: 'Mülltrennung sauber erledigt.',
      tags: ['muelltrennung', 'responsible'],
      dedupeKey: `trash_d${curDay}`
    });
    this.adjustAxes('herr_becker', { trust: 3, respect: 4, familiarity: 2 }, 'راضٍ');
    worldMemorySystem.shiftCircle('neighborhood', 3, 'muelltrennung');
  }

  _onDoenerBought() {
    const curDay = Number(gameState.state.time?.day) || 1;
    const isFirst = !worldMemorySystem.hasMemoryTag('doener_regular', 'doener_meister');
    const mem = worldMemorySystem.recordMemory({
      actorId: 'doener_meister',
      circle: 'market',
      type: 'doener_visit',
      day: curDay,
      location: 'Döner & Imbiss · Lindenstraße',
      sentiment: 'positive',
      weight: isFirst ? 3 : 2,
      summaryAr: isFirst ? 'تعرّفت على Usta Mehmet وجربت أطيب دونر بالحي.' : 'زيارة معتادة لمحل الدونر عند Usta Mehmet.',
      summaryDe: 'Bei Usta Mehmet einen Döner geholt.',
      tags: ['doener_regular', 'food'],
      dedupeKey: `doener_d${curDay}`
    });
    this.adjustAxes('doener_meister', { familiarity: 7, closeness: 5, trust: 2 }, 'مرح ومضياف');
    worldMemorySystem.shiftCircle('market', 2, 'doener_visit');

    if (isFirst) {
      this.pushMessage('doener_meister', {
        text: 'أهلاً بك يا بطل في المحل! المرة الجاية قلّي "بلا بصل" أو "زيادة صوص"، صرت من زبائن الحارة!',
        memoryId: mem.id,
        mood: 'مرح ومضياف',
        choices: [
          {
            label: 'الدونر خرافي! رح أرجع أكيد',
            axes: { familiarity: 6, closeness: 6, respect: 3 },
            circleDelta: 2,
            replyText: '😄 أهلاً وسهلاً فيك بأي وقت!'
          }
        ]
      });
    }
  }

  _onBakeryBought() {
    const curDay = Number(gameState.state.time?.day) || 1;
    const isFirst = !worldMemorySystem.hasMemoryTag('bakery_visit', 'frau_mueller');
    worldMemorySystem.recordMemory({
      actorId: 'frau_mueller',
      circle: 'neighborhood',
      type: 'bakery_visit',
      day: curDay,
      location: 'Bäckerei Müller',
      sentiment: 'positive',
      weight: isFirst ? 3 : 2,
      summaryAr: 'اشتريت خبزاً طازجاً من مخبز Frau Müller بالحي.',
      summaryDe: 'Frische Brötchen bei Bäckerei Müller gekauft.',
      tags: ['bakery_visit', 'neighborhood'],
      dedupeKey: `bakery_d${curDay}`
    });
    this.adjustAxes('frau_mueller', { familiarity: 6, closeness: 4, trust: 2 }, 'ودودة');
    worldMemorySystem.shiftCircle('neighborhood', 2, 'bakery_visit');
  }

  _syncDeliveriesFromMeta() {
    const wm = worldMemorySystem.ensure();
    const curCount = Math.max(0, Number(gameState.state.meta?.deliveriesCompleted) || 0);
    if (curCount <= wm.lastObservedDeliveries) return;

    const delta = curCount - wm.lastObservedDeliveries;
    wm.lastObservedDeliveries = curCount;
    const curDay = Number(gameState.state.time?.day) || 1;

    const mem = worldMemorySystem.recordMemory({
      actorId: 'doener_meister',
      circle: 'market',
      type: 'delivery_completed',
      day: curDay,
      location: 'Lindenstraße · Liefer-Blitz',
      sentiment: 'positive',
      weight: curCount >= 3 ? 5 : 4,
      summaryAr: `أنجزت توصيل Liefer-Blitz بنجاح (الإجمالي: ${curCount}).`,
      summaryDe: `Liefer-Blitz Bestellung abgeschlossen (${curCount} gesamt).`,
      tags: ['delivery', 'side_income', 'market'],
      dedupeKey: `delivery_total_${curCount}`
    });

    this.adjustAxes('doener_meister', { familiarity: 4 * Math.min(3, delta), trust: 4, respect: 4 }, 'مُعجب بنشاطك');
    worldMemorySystem.shiftCircle('market', Math.min(10, 4 * delta), 'delivery_completed');

    if (curCount === 1 || curCount === 3 || curCount === 5) {
      this.pushMessage('doener_meister', {
        text: curCount === 1
          ? 'شفتك عم توصّل طلبات بسرعة! شغّل حالك صح، أهل الشارع بيقدّروا الناس النشيطة.'
          : `ما شاء الله، وصلت لـ ${curCount} توصيلات! الكل صار يعرفك بشارع Lindenstraße.`,
        memoryId: mem.id,
        mood: 'مُعجب بنشاطك',
        choices: [
          {
            label: 'أكيد، عم ابنِي دخل جانبي ثابت',
            axes: { respect: 5, trust: 4, familiarity: 3 },
            circleDelta: 3,
            replyText: 'بالتوفيق! إذا زاد الشغل بخبّرك.'
          },
          {
            label: 'يعطيك العافية يا معلم، الشارع صار لعبتي',
            axes: { closeness: 6, familiarity: 5 },
            circleDelta: 2,
            replyText: '😂 يا عيني عليك، دير بالك بالسواقة بس!'
          }
        ]
      });
    }
  }

  _maybeSendLivingPulse(day) {
    const sg = this.ensure();
    const curDay = Number(day) || Number(gameState.state.time?.day) || 1;

    // Anna reaches out organically around Day 2+ once the player starts settling in
    if (curDay >= 2 && sg.lastAnnaCheckDay === 0 && this.getUnreadCount('anna') === 0) {
      sg.lastAnnaCheckDay = curDay;
      this.pushMessage('anna', {
        text: 'مرحباً! أعتقد أننا نسكن بنفس الشارع. كنت أجلس قرب المقهى أمس ورأيتك — كيف تشعر بأولى أيامك في Berlin؟',
        mood: 'فضولية وودودة',
        choices: [
          {
            label: 'حلوة بس لسا عم أتأقلم مع القوانين والأوراق',
            axes: { familiarity: 8, trust: 5, closeness: 8 },
            circleDelta: 4,
            memory: {
              type: 'anna_first_chat',
              sentiment: 'positive',
              weight: 4,
              summaryAr: 'فتحت حديثاً صادقاً مع Anna عن بدايتك وتحديات التأقلم في برلين.',
              summaryDe: 'Ehrliches erstes Gespräch mit Anna über den Start in Berlin.',
              tags: ['anna', 'friendship', 'honest']
            },
            replyText: 'أعرف هذا الشعور تماماً! الأوراق بالبداية متعبة بس المدينة جميلة.'
          },
          {
            label: 'الحمد لله ماشي تمام، شو أحلى مقهى بالحي؟',
            axes: { familiarity: 7, respect: 3, closeness: 6 },
            circleDelta: 3,
            memory: {
              type: 'anna_cafe_tip',
              sentiment: 'positive',
              weight: 3,
              summaryAr: 'سألت Anna عن أجمل مقهى في شارع Lindenstraße.',
              summaryDe: 'Anna nach einem guten Café in der Nähe gefragt.',
              tags: ['anna', 'cafe']
            },
            replyText: 'المقهى الزاوي عند المحطة قهوته طيبة جداً — لازم تجرّبه!'
          }
        ]
      });
      return;
    }

    // Lukas checks in every 3 days referencing real memory if available
    if (curDay - (sg.lastLukasCheckDay || 1) >= 3 && this.getUnreadCount('lukas') === 0) {
      sg.lastLukasCheckDay = curDay;
      const recentWork = worldMemorySystem.getMemoriesForActor('herr_schneider', 1)[0];
      const text = recentWork
        ? `كيفك اليوم؟ سمعت عن (${recentWork.summaryAr}) — بدك نلتقي ونروق شوي بعد الدوام؟`
        : 'كيفك؟ صار كم يوم ما حكينا، شو أخبار الـ Ausbildung والحياة في Berlin؟';

      this.pushMessage('lukas', {
        text,
        memoryId: recentWork?.id || null,
        choices: [
          {
            label: 'أكيد، فضفضة مع صديق بتريح البال',
            axes: { familiarity: 6, trust: 5, closeness: 8 },
            circleDelta: 3,
            replyText: 'هذا الحكي الصح! خلّينا دائماً على تواصل.'
          },
          {
            label: 'مضغوط هالأسبوع شوي، خلّيها للعطلة',
            axes: { familiarity: 2, trust: 3, respect: 4 },
            circleDelta: 1,
            replyText: 'ولا يهمك، العطلة أحلى وأهدأ.'
          }
        ]
      });
    }
  }

  /* ---------------- Phase 3B: Rumor Event Handlers ---------------- */

  _onCrisisResolved({ actorId, outcome } = {}) {
    if (!actorId) return;
    const curDay = Number(gameState.state.time?.day) || 1;
    const actorName = this.getContactMeta(actorId)?.name || actorId;

    if (outcome === 'helped') {
      worldMemorySystem.seedRumor?.({
        kind: `crisis_helped_${actorId}`,
        actorId,
        circle: 'neighborhood',
        sentiment: 'positive',
        day: curDay,
        strength: 4,
        repDelta: 4,
        summaryAr: `انتشر في الحي أنك وقفت بجانب ${actorName} وقت الأزمة دون تردّد.`,
        summaryDe: `Im Kiez spricht man gut darüber, wie du ${actorName} geholfen hast.`,
        dedupeKey: `rum_crisis_ok_${actorId}`
      });
    } else if (outcome === 'ignored_adapted') {
      worldMemorySystem.seedRumor?.({
        kind: `crisis_ignored_${actorId}`,
        actorId,
        circle: 'neighborhood',
        sentiment: 'negative',
        day: curDay,
        strength: 3,
        repDelta: -4,
        summaryAr: `تداول الجيران بعتب أنك تركت ${actorName} يواجه أزمته وحيداً.`,
        summaryDe: `Nachbarn reden darüber, dass ${actorName} allein gelassen wurde.`,
        dedupeKey: `rum_crisis_ign_${actorId}`
      });
    }
  }

  _onCareerPathChanged({ pathId, meta, day } = {}) {
    if (!pathId) return;
    const curDay = Number(day) || Number(gameState.state.time?.day) || 1;
    const title = meta?.titleAr || pathId;
    worldMemorySystem.seedRumor?.({
      kind: `career_growth_${pathId}`,
      actorId: 'herr_schneider',
      circle: 'neighborhood',
      sentiment: 'positive',
      day: curDay,
      strength: 3,
      repDelta: 2,
      summaryAr: `تقدّمك المهني إلى «${title}» صار حديث المعارف في الحي والشركة.`,
      summaryDe: `Karriereschritt zu ${meta?.titleDe || pathId} macht die Runde.`,
      dedupeKey: `rum_career_${pathId}_d${curDay}`
    });
  }

  _onOpportunityAccepted({ item } = {}) {
    if (!item || !item.isHarshWeather) return;
    const curDay = Number(gameState.state.time?.day) || 1;
    worldMemorySystem.seedRumor?.({
      kind: 'weather_hustle',
      actorId: 'doener_meister',
      circle: 'neighborhood',
      sentiment: 'positive',
      day: curDay,
      strength: 3,
      repDelta: 3,
      summaryAr: 'آخذ الحي يحكي عن إصرارك على العمل وتلبية الطلب العاجل رغم الطقس القاسي والليل.',
      summaryDe: 'Alle staunen über deinen Einsatz trotz rauem Wetter.',
      dedupeKey: `rum_hustle_${item.id}`
    });
  }

  /* ---------------- Phase 3B: Vitamin B (Personal Referrals & Doors) ---------------- */

  getVitaminBPerks() {
    const sg = this.ensure();
    return {
      altbauDiscount: Number(sg.vitaminB?.activePerks?.altbauDiscount) || 0,
      altbauSchufaEase: Number(sg.vitaminB?.activePerks?.altbauSchufaEase) || 0,
      workHurdleEase: Boolean(sg.vitaminB?.activePerks?.workHurdleEase),
      contractBoost: Boolean(sg.vitaminB?.activePerks?.contractBoost)
    };
  }

  getVitaminBOffers() {
    const sg = this.ensure();
    const claimedMap = sg.vitaminB?.claimed || {};
    return VITAMIN_B_FAVORS.map((f) => {
      const meta = this.getContactMeta(f.actorId);
      const st = this.getContactState(f.actorId);
      const currentTrust = Math.round(Number(st?.trust) || 0);
      const claimed = Boolean(claimedMap[f.id]);
      const unlocked = currentTrust >= f.requiredTrust;
      return {
        ...f,
        actorName: meta?.name || f.actorId,
        currentTrust,
        unlocked,
        claimed
      };
    });
  }

  claimVitaminBFavor(favorId) {
    const sg = this.ensure();
    const def = VITAMIN_B_FAVORS.find((f) => f.id === favorId);
    if (!def) return { ok: false, msg: 'هذه التوصية غير معروفة.' };

    if (sg.vitaminB.claimed[favorId]) {
      return { ok: false, msg: '✅ استخدمت هذه التوصية (Vitamin B) بالفعل.' };
    }

    const st = this.getContactState(def.actorId);
    const curTrust = Math.round(Number(st?.trust) || 0);
    if (curTrust < def.requiredTrust) {
      return {
        ok: false,
        msg: `🔒 تحتاج ثقة ${def.requiredTrust}+ مع ${this.getContactMeta(def.actorId)?.name || def.actorId} (حالياً: ${curTrust}).`
      };
    }

    const curDay = Number(gameState.state.time?.day) || 1;
    sg.vitaminB.claimed[favorId] = { day: curDay, actorId: def.actorId };
    const perks = sg.vitaminB.activePerks;
    let bonusMsg = '';

    if (favorId === 'becker_altbau_ref') {
      perks.altbauDiscount = Math.min(250, (Number(perks.altbauDiscount) || 0) + 150);
      perks.altbauSchufaEase = Math.min(12, (Number(perks.altbauSchufaEase) || 0) + 6);
      bonusMsg = 'خصم 150 € على تأمين 2-Zimmer Altbau وتسهيل شرط SCHUFA (-6)!';
    } else if (favorId === 'schneider_work_ref') {
      perks.workHurdleEase = true;
      const p = gameState.state.player;
      if (p) p.money = Math.round(((Number(p.money) || 0) + 90) * 100) / 100;
      const c = gameState.state.career;
      if (c && Array.isArray(c.transactions)) {
        c.transactions.unshift({ day: curDay, title: '💼 مكافأة تزكية TechNova IT (Vitamin B)', amount: 90 });
        if (c.transactions.length > 20) c.transactions.length = 20;
      }
      bonusMsg = '+15% XP إضافي في مهام المسار المهني + دفعة تقدير +90 €!';
    } else if (favorId === 'mueller_kiez_ref') {
      perks.altbauDiscount = Math.min(250, (Number(perks.altbauDiscount) || 0) + 100);
      worldMemorySystem.shiftCircle('neighborhood', 8, 'mueller_vitamin_b');
      bonusMsg = '+8 سمعة حي وخصم إضافي 100 € على تأمين Altbau!';
    } else if (favorId === 'lukas_secret_contract') {
      perks.contractBoost = true;
      eventBus.emit('social:vitaminBContract', { actorId: 'lukas', day: curDay, favorId });
      bonusMsg = 'فُتحت فرصة عقد تقني مخفي بعائد مرتفع داخل «بوصلة الحياة»!';
    }

    worldMemorySystem.recordMemory({
      actorId: def.actorId,
      circle: this.getContactMeta(def.actorId)?.circle || 'social',
      type: 'vitamin_b_claimed',
      day: curDay,
      location: 'Lindenstraße',
      sentiment: 'positive',
      weight: 6,
      summaryAr: `فتحت باباً عبر توصية Vitamin B من ${this.getContactMeta(def.actorId)?.name || def.actorId}: ${def.titleAr}.`,
      summaryDe: `Vitamin B genutzt: ${def.titleAr}.`,
      tags: ['vitamin_b', favorId],
      dedupeKey: `vb_${favorId}`
    });

    worldMemorySystem.seedRumor?.({
      kind: `vitamin_b_${def.actorId}`,
      actorId: def.actorId,
      circle: 'neighborhood',
      sentiment: 'positive',
      day: curDay,
      strength: 3,
      repDelta: 2,
      summaryAr: `يبدو أن علاقاتك القوية مع ${this.getContactMeta(def.actorId)?.name || def.actorId} بدأت تفتح لك أبواباً حقيقية في برلين.`,
      summaryDe: `Gute Kontakte (Vitamin B) öffnen Türen im Viertel.`,
      dedupeKey: `rum_vb_${favorId}`
    });

    this.pushMessage(def.actorId, {
      text: `🤝 أبشر! كلمت الجهة المسؤولة عنك وزكّيتك بنفسي (${def.titleAr}). أنت تستاهل!`,
      mood: 'داعم ومبتهج',
      silent: true
    });

    eventBus.emit('social:vitaminBClaimed', { favorId, def, perks: { ...perks } });
    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');
    return { ok: true, msg: `🤝 ${def.titleAr}: ${bonusMsg}`, perks: { ...perks } };
  }

  /* ---------------- Phase 3B: Surety / Bail in a Crunch ---------------- */

  getSuretyState() {
    const sg = this.ensure();
    return {
      lastOfferedCycle: Number(sg.surety?.lastOfferedCycle) || 0,
      active: sg.surety?.active ? { ...sg.surety.active } : null,
      history: Array.isArray(sg.surety?.history) ? [...sg.surety.history] : []
    };
  }

  _pickSuretyGuarantor() {
    const perks = gameState.state.npcLifeLoop?.perks || {};
    const muellerTrust = Number(this.getContactState('frau_mueller')?.trust) || 0;
    const lukasTrust = Number(this.getContactState('lukas')?.trust) || 0;
    const beckerTrust = Number(this.getContactState('herr_becker')?.trust) || 0;

    if (perks.bakeryStammgast || muellerTrust >= 76) return 'frau_mueller';
    if (perks.lukasConfidant || lukasTrust >= 70) return 'lukas';
    if (perks.beckerAlly && beckerTrust >= 65) return 'herr_becker';
    return null;
  }

  checkSuretyOffer({ reason = 'mahnung', bill = null, shortfall = 0 } = {}) {
    const sg = this.ensure();
    const curDay = Math.max(1, Math.floor(Number(gameState.state.time?.day) || 1));
    const cycle = Math.floor((curDay - 1) / 7) + 1;

    if (sg.surety.active && (sg.surety.active.status === 'offered' || sg.surety.active.status === 'active')) {
      return sg.surety.active;
    }
    if ((Number(sg.surety.lastOfferedCycle) || 0) >= cycle) return null;

    // Only trigger on a real money crunch
    const curMoney = Number(gameState.state.player?.money) || 0;
    const isMahnung = bill && (Number(bill.mahnstufe) || 0) >= 1 && bill.status !== 'paid';
    const billNeed = isMahnung ? Math.max(0, (Number(bill.amount) || 0) + (Number(bill.lateFee) || 0)) : 0;
    const hasRealCrunch = (isMahnung && curMoney < billNeed + 80) || shortfall > 0;
    if (!hasRealCrunch && reason !== 'force_test') return null;

    const actorId = this._pickSuretyGuarantor();
    if (!actorId) return null;

    const actorName = this.getContactMeta(actorId)?.name || actorId;
    const waivedFee = isMahnung ? Math.max(0, Number(bill.lateFee) || 0) : 0;
    const amountCovered = isMahnung
      ? Math.max(40, Math.round(Number(bill.amount) || 55))
      : Math.max(60, Math.min(250, Math.round(Number(shortfall) || 120)));

    const offer = {
      id: `surety_${sg.seq++}_${curDay}`,
      actorId,
      actorName,
      billId: bill?.id || null,
      billTitleAr: bill?.titleAr || 'ضائقة إيجار / مصاريف عاجلة',
      amountCovered,
      waivedFee,
      issuedDay: curDay,
      dueDay: curDay + 4,
      cycle,
      status: 'offered',
      reason
    };

    sg.surety.lastOfferedCycle = cycle;
    sg.surety.active = offer;

    this.pushMessage(actorId, {
      text: `🤝 سمعت إنك بضائقة مالية (${offer.billTitleAr}). لأنك وقفت معي وما قصّرت، مستعد أكفلك وأغطّي ${amountCovered} €${waivedFee > 0 ? ` وأوقّف غرامة ${waivedFee.toFixed(2)} €` : ''} — بس وعد ترجّعها خلال 4 أيام (من تطبيق Sparkasse).`,
      mood: 'داعم ومشفق'
    });

    eventBus.emit('social:suretyOffered', { surety: { ...offer } });
    eventBus.emit('phone:badge');
    return offer;
  }

  acceptSurety() {
    const sg = this.ensure();
    const active = sg.surety?.active;
    if (!active || active.status !== 'offered') {
      return { ok: false, msg: 'لا يوجد عرض كفالة متاح حالياً.' };
    }

    const curDay = Math.max(1, Math.floor(Number(gameState.state.time?.day) || 1));
    active.status = 'active';
    active.acceptedDay = curDay;
    active.dueDay = curDay + 4;

    const ecoBills = gameState.state.economy?.bills;
    const bill = active.billId && Array.isArray(ecoBills)
      ? ecoBills.find((b) => b && b.id === active.billId && b.status !== 'paid')
      : null;

    if (bill) {
      bill.lateFee = 0;
      bill.status = 'paid';
      bill.paidDay = curDay;
      bill.paidBySurety = true;
    } else if (gameState.state.player) {
      gameState.state.player.money = Math.round(((Number(gameState.state.player.money) || 0) + active.amountCovered) * 100) / 100;
    }

    const c = gameState.state.career;
    if (c && Array.isArray(c.transactions)) {
      c.transactions.unshift({
        day: curDay,
        title: `🤝 كفالة ${active.actorName} (سداد خلال 4 أيام)`,
        amount: bill ? 0 : active.amountCovered
      });
      if (c.transactions.length > 20) c.transactions.length = 20;
    }

    if (gameState.state.player?.needs) {
      gameState.state.player.needs.stress = Math.max(0, (Number(gameState.state.player.needs.stress) || 20) - 18);
    }

    worldMemorySystem.recordMemory({
      actorId: active.actorId,
      circle: this.getContactMeta(active.actorId)?.circle || 'neighborhood',
      type: 'surety_accepted',
      day: curDay,
      location: 'Lindenstraße',
      sentiment: 'positive',
      weight: 7,
      summaryAr: `قبلت كفالة ${active.actorName} بقيمة ${active.amountCovered} € وقت الزنقة — التزام السداد قبل يوم ${active.dueDay}.`,
      summaryDe: `Bürgschaft von ${active.actorName} (${active.amountCovered} €) angenommen.`,
      tags: ['surety', 'bailout', active.actorId],
      dedupeKey: `surety_acc_${active.id}`
    });

    worldMemorySystem.seedRumor?.({
      kind: 'surety_helped',
      actorId: active.actorId,
      circle: 'neighborhood',
      sentiment: 'neutral',
      day: curDay,
      strength: 3,
      repDelta: 0,
      summaryAr: `تحدّث البعض في الحي عن فزعة ${active.actorName} وكفالته لك في لحظة ضيقة.`,
      summaryDe: `${active.actorName} hat in einer Notlage ausgeholfen.`,
      dedupeKey: `rum_surety_acc_${active.id}`
    });

    eventBus.emit('social:suretyAccepted', { surety: { ...active } });
    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');
    return { ok: true, msg: `🤝 فعّلت كفالة ${active.actorName}! تذكّر سداد ${active.amountCovered} € قبل يوم ${active.dueDay} حتى لا تنهار الثقة.` };
  }

  declineSurety() {
    const sg = this.ensure();
    const active = sg.surety?.active;
    if (!active || active.status !== 'offered') {
      return { ok: false, msg: 'لا يوجد عرض كفالة لإغلاقه.' };
    }
    active.status = 'declined';
    sg.surety.history.unshift({ ...active });
    if (sg.surety.history.length > 12) sg.surety.history.length = 12;
    sg.surety.active = null;
    eventBus.emit('phone:badge');
    return { ok: true, msg: 'رفضت الكفالة وفضّلت حل الأمر بنفسك.' };
  }

  repaySurety() {
    const sg = this.ensure();
    const active = sg.surety?.active;
    if (!active || active.status !== 'active') {
      return { ok: false, msg: 'لا توجد كفالة نشطة للسداد.' };
    }

    const p = gameState.state.player;
    const money = Number(p?.money) || 0;
    const amount = Math.round(Number(active.amountCovered) || 0);
    if (money < amount) {
      return { ok: false, msg: `💸 الرصيد لا يكفي لسداد الكفالة (تحتاج ${Number(amount).toFixed(2)} €).` };
    }

    const curDay = Math.max(1, Math.floor(Number(gameState.state.time?.day) || 1));
    p.money = Math.round((money - amount) * 100) / 100;

    const c = gameState.state.career;
    if (c && Array.isArray(c.transactions)) {
      c.transactions.unshift({ day: curDay, title: `🤝 سداد كفالة ${active.actorName}`, amount: -amount });
      if (c.transactions.length > 20) c.transactions.length = 20;
    }

    active.status = 'repaid';
    active.repaidDay = curDay;
    sg.surety.history.unshift({ ...active });
    if (sg.surety.history.length > 12) sg.surety.history.length = 12;
    sg.surety.active = null;

    this.adjustAxes(active.actorId, { trust: 10, respect: 10, closeness: 6 }, 'فخور ومرتاح');
    const circle = this.getContactMeta(active.actorId)?.circle || 'neighborhood';
    worldMemorySystem.shiftCircle(circle, 5, 'surety_repaid');
    worldMemorySystem.seedRumor?.({
      kind: 'surety_repaid',
      actorId: active.actorId,
      circle: 'neighborhood',
      sentiment: 'positive',
      day: curDay,
      strength: 3,
      repDelta: 3,
      summaryAr: `أوفيت بكلمتك ورددت مبلغ الكفالة لـ ${active.actorName} في وقته — سمعتك ارتفعت!`,
      summaryDe: `Bürgschaft an ${active.actorName} pünktlich zurückgezahlt.`,
      dedupeKey: `rum_surety_paid_${active.id}`
    });

    this.pushMessage(active.actorId, {
      text: `🌟 يعطيك ألف عافية! كنت متأكد إنك قد كلمتك. شكراً لأنك رددت الـ ${amount} € بموعدها.`,
      mood: 'فخور ومرتاح'
    });

    eventBus.emit('social:suretyRepaid', { surety: { ...active } });
    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');
    return { ok: true, msg: `✅ سددت كفالة ${active.actorName} (-${amount} €) وكسبت +10 ثقة واحترام!` };
  }

  defaultSurety(reason = 'overdue') {
    const sg = this.ensure();
    const active = sg.surety?.active;
    if (!active || active.status !== 'active') return null;

    const curDay = Math.max(1, Math.floor(Number(gameState.state.time?.day) || 1));
    active.status = 'defaulted';
    active.defaultedDay = curDay;
    active.defaultReason = reason;
    sg.surety.history.unshift({ ...active });
    if (sg.surety.history.length > 12) sg.surety.history.length = 12;
    sg.surety.active = null;

    // Ignoring repayment burns trust sharply!
    this.adjustAxes(active.actorId, { trust: -26, respect: -22, closeness: -18 }, 'خائب ومجروح');
    const circle = this.getContactMeta(active.actorId)?.circle || 'neighborhood';
    worldMemorySystem.shiftCircle(circle, -12, 'surety_defaulted');
    worldMemorySystem.shiftCircle('neighborhood', -6, 'surety_defaulted_ripple');

    worldMemorySystem.recordMemory({
      actorId: active.actorId,
      circle,
      type: 'surety_defaulted',
      day: curDay,
      location: 'Lindenstraße',
      sentiment: 'negative',
      weight: 9,
      summaryAr: `تخلّفت عن سداد كفالة ${active.actorName} (${active.amountCovered} €) — انكسرت الثقة بشدة!`,
      summaryDe: `Bürgschaft gegenüber ${active.actorName} nicht zurückgezahlt.`,
      tags: ['surety_default', 'betrayal', active.actorId],
      dedupeKey: `surety_def_${active.id}`
    });

    worldMemorySystem.seedRumor?.({
      kind: 'surety_defaulted',
      actorId: active.actorId,
      circle: 'neighborhood',
      sentiment: 'negative',
      day: curDay,
      strength: 5,
      repDelta: -6,
      summaryAr: `صدمة في الحي: يُقال إنك لم تردّ مبلغ الكفالة لـ ${active.actorName} رغم وقفته معك!`,
      summaryDe: `Schlechtes Gerede: Bürgschaft von ${active.actorName} unbezahlt geblieben.`,
      dedupeKey: `rum_surety_def_${active.id}`
    });

    this.pushMessage(active.actorId, {
      text: `😔 بصراحة صدمتني… مرّ موعد الكفالة وما ردّيت الـ ${active.amountCovered} €. ما توقعت تنكسر الثقة بهالشكل.`,
      mood: 'خائب ومجروح'
    });

    eventBus.emit('social:suretyDefaulted', { surety: { ...active } });
    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');
    return active;
  }

  _checkSuretyDeadline(dayOverride = null) {
    const sg = this.ensure();
    const active = sg.surety?.active;
    if (!active || active.status !== 'active') return;
    const curDay = Number.isFinite(Number(dayOverride)) ? Number(dayOverride) : (Number(gameState.state.time?.day) || 1);
    if (curDay > (Number(active.dueDay) || 0)) {
      this.defaultSurety('overdue');
    }
  }
}

export const socialGraphSystem = new SocialGraphSystem();
