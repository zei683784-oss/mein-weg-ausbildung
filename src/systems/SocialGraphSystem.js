import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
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
    lastAnnaCheckDay: 0
  };
}

class SocialGraphSystem {
  constructor() {
    this._bound = false;
    this.init();
  }

  init() {
    if (this._bound) return;
    this._bound = true;

    eventBus.on('state:loaded', () => this.ensure());
    eventBus.on('state:reset', () => this.ensure());

    // Real existing & lightweight hooked gameplay events
    eventBus.on('economy:ruhezeitNoise', (payload) => this._onRuhezeitNoise(payload));
    eventBus.on('economy:billPaid', (payload) => this._onBillPaid(payload));
    eventBus.on('economy:mahnung', (payload) => this._onMahnung(payload));
    eventBus.on('career:shiftCompleted', (payload) => this._onShiftCompleted(payload));
    eventBus.on('career:shiftSkipped', (payload) => this._onShiftSkipped(payload));
    eventBus.on('career:berichtsheftSubmitted', (payload) => this._onBerichtsheft(payload));
    eventBus.on('career:freelanceCompleted', (payload) => this._onFreelance(payload));
    eventBus.on('world:trashSorted', () => this._onTrashSorted());
    eventBus.on('world:doenerBought', () => this._onDoenerBought());
    eventBus.on('world:bakeryBought', () => this._onBakeryBought());

    eventBus.on('time:newDay', ({ day }) => {
      this._syncDeliveriesFromMeta();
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
}

export const socialGraphSystem = new SocialGraphSystem();
