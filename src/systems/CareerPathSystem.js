import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { isFeatureEnabled } from '../core/FeatureFlags.js';
import { timeSystem } from './TimeSystem.js';
import { ausbildungSystem } from './AusbildungSystem.js';
import { dynamicEconomyPulseSystem } from './DynamicEconomyPulseSystem.js';
import { worldMemorySystem } from './WorldMemorySystem.js';
import { socialGraphSystem } from './SocialGraphSystem.js';
import { innerLifeSystem } from './InnerLifeSystem.js';

/* ============================================================================
 * CareerPathSystem.js
 * Phase 3A: Branching Career Spine (Ausbildung -> Specialist / University /
 * Freelance / Own Studio).
 *  - Organic unlocks based on reputation circles, IT XP, German level,
 *    savings, and SCHUFA — qualitative hints for locked paths.
 *  - 2–3 tailored active path contracts/actions logging directly into Sparkasse.
 *  - Records WorldMemory highlights & triggers reactive SocialGraph messages.
 *  - Strictly event-driven; zero per-frame allocations.
 * ============================================================================ */

const CYCLE_DAYS = 7;

export const CAREER_PATHS = {
  ausbildung: {
    id: 'ausbildung',
    icon: '🎓',
    titleAr: 'متدرب — TechNova IT (Ausbildung)',
    titleDe: 'Azubi — TechNova IT',
    badgeAr: 'المسار التأسيسي',
    color: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.16)',
    border: 'rgba(56, 189, 248, 0.4)',
    descAr: 'بناء الأساس التقني، الانضباط، واكتساب ثقة المكتب والحي.',
    salaryBonus: 0,
    actions: [
      {
        id: 'azubi_ticket_sprint',
        icon: '🛠️',
        titleAr: 'دعم فني إضافي (Tickets)',
        descAr: 'مساعدة الفريق بحل تذاكر عاجلة خارج الدوام.',
        basePay: 45,
        xp: 22,
        debt: 6,
        energy: 14,
        workRep: 2,
        marketScaled: false,
        mins: 45
      },
      {
        id: 'azubi_linux_lab',
        icon: '🐧',
        titleAr: 'مختبر شبكات Linux مسائي',
        descAr: 'تعميق مهاراتك في الأنظمة لفتح مسارات أسرع.',
        basePay: 0,
        xp: 35,
        debt: 5,
        energy: 12,
        workRep: 1,
        languageBonus: 0.03,
        marketScaled: false,
        mins: 45
      }
    ]
  },
  specialist: {
    id: 'specialist',
    icon: '🛡️',
    titleAr: 'مختص شبكات وأنظمة',
    titleDe: 'Fachinformatiker Specialist',
    badgeAr: 'تخصص وظيفي مستقر',
    color: '#4ade80',
    bg: 'rgba(74, 222, 128, 0.16)',
    border: 'rgba(74, 222, 128, 0.45)',
    descAr: 'دور متقدم في TechNova IT براتب مستقر ومكانة مهنية عالية ومخاطرة منخفضة.',
    salaryBonus: 650,
    actions: [
      {
        id: 'spec_server_migration',
        icon: '🗄️',
        titleAr: 'ترحيل خوادم TechNova',
        descAr: 'إشراف على نقل قواعد البيانات بدون توقف للخدمة.',
        basePay: 140,
        xp: 45,
        debt: 8,
        energy: 18,
        workRep: 4,
        marketScaled: false,
        mins: 60
      },
      {
        id: 'spec_security_audit',
        icon: '🔒',
        titleAr: 'تدقيق أمان الشبكة',
        descAr: 'مراجعة الصلاحيات والجدار الناري في الشركة.',
        basePay: 110,
        xp: 36,
        debt: 6,
        energy: 14,
        workRep: 3,
        marketScaled: false,
        mins: 50
      },
      {
        id: 'spec_mentor_azubi',
        icon: '🤝',
        titleAr: 'تدريب متدرب جديد',
        descAr: 'نقل خبرتك وبناء سمعة قيادية داخل المكتب.',
        basePay: 80,
        xp: 28,
        debt: 3,
        energy: 10,
        workRep: 4,
        socialRep: 3,
        marketScaled: false,
        mins: 40
      }
    ]
  },
  university: {
    id: 'university',
    icon: '🏛️',
    titleAr: 'دراسة الهندسة المعلوماتية',
    titleDe: 'Informatik Studium / Dual',
    badgeAr: 'مسار أكاديمي نخبوي',
    color: '#60a5fa',
    bg: 'rgba(96, 165, 250, 0.16)',
    border: 'rgba(96, 165, 250, 0.45)',
    descAr: 'ميزانية متواضعة مقابل نمو سريع جداً في الألمانية والمهارة التقنية وأبواب مستقبلية كبرى.',
    salaryBonus: -120,
    actions: [
      {
        id: 'uni_exam_module',
        icon: '📚',
        titleAr: 'اجتياز وحدة دراسية (Modul)',
        descAr: 'تحضير مركز يرفع لغتك الألمانية وخبرتك التقنية بسرعة.',
        basePay: 0,
        xp: 68,
        debt: 11,
        energy: 18,
        workRep: 2,
        languageBonus: 0.06,
        marketScaled: false,
        mins: 60
      },
      {
        id: 'uni_werkstudent',
        icon: '💼',
        titleAr: 'مهمة Werkstudent مدفوعة',
        descAr: 'عمل طلابي مرن لتغطية مصاريف الدراسة بسلاسة.',
        basePay: 105,
        xp: 30,
        debt: 7,
        energy: 16,
        workRep: 2,
        marketRep: 2,
        marketScaled: true,
        mins: 50
      },
      {
        id: 'uni_research_lab',
        icon: '🔬',
        titleAr: 'مختبر أبحاث الجامعة',
        descAr: 'مشاركة في مشروع برمجي أكاديمي مع أساتذة برلين.',
        basePay: 55,
        xp: 52,
        debt: 6,
        energy: 14,
        socialRep: 2,
        languageBonus: 0.04,
        marketScaled: false,
        mins: 45
      }
    ]
  },
  freelance: {
    id: 'freelance',
    icon: '🚀',
    titleAr: 'عمل تقني مستقل (Freelancer)',
    titleDe: 'IT-Freelancer / Kleingewerbe',
    badgeAr: 'استقلالية ومرونة',
    color: '#fbbf24',
    bg: 'rgba(251, 191, 36, 0.16)',
    border: 'rgba(251, 191, 36, 0.45)',
    descAr: 'عقود عملاء مرنة تتأثر مباشرةً بنبض السوق وسمعتك — عائد أعلى مع ضغط مواعيد.',
    salaryBonus: 180,
    actions: [
      {
        id: 'free_client_setup',
        icon: '🌐',
        titleAr: 'إعداد بنية موقع لعميل',
        descAr: 'مشروع سريع لشركة صغيرة في برلين يتأثر بطلب السوق.',
        basePay: 125,
        xp: 34,
        debt: 11,
        energy: 20,
        marketRep: 4,
        marketScaled: true,
        mins: 60
      },
      {
        id: 'free_bugfix_sprint',
        icon: '⚡',
        titleAr: 'إنقاذ نظام عميل (Bugfix)',
        descAr: 'مهمة عاجلة بمكافأة قوية وضغط ذهني أعلى.',
        basePay: 155,
        xp: 38,
        debt: 14,
        energy: 22,
        marketRep: 3,
        marketScaled: true,
        mins: 60
      },
      {
        id: 'free_pitch_network',
        icon: '🤝',
        titleAr: 'لقاء وتوسيع شبكة العملاء',
        descAr: 'تعزيز سمعتك في السوق لفتح عقود أكبر لاحقاً.',
        basePay: -25,
        xp: 18,
        debt: 2,
        energy: 10,
        marketRep: 6,
        socialRep: 3,
        marketScaled: false,
        mins: 35
      }
    ]
  },
  studio: {
    id: 'studio',
    icon: '🏢',
    titleAr: 'مشروعك التقني الخاص (Studio)',
    titleDe: 'Eigenes Tech-Studio',
    badgeAr: 'ريادة أعمال',
    color: '#c084fc',
    bg: 'rgba(192, 132, 252, 0.16)',
    border: 'rgba(192, 132, 252, 0.45)',
    descAr: 'استوديو تقني مستقل يدرّ إيراداً أسبوعياً مقابل تكاليف تشغيلية — يتأثر بنبض السوق وسمعتك.',
    salaryBonus: 0,
    actions: [
      {
        id: 'studio_scale_retainer',
        icon: '📈',
        titleAr: 'توسيع عقود الصيانة الشهرية',
        descAr: 'يرفع عملاء الاستوديو الدائمين والإيراد الأسبوعي.',
        basePay: -120,
        xp: 40,
        debt: 9,
        energy: 16,
        marketRep: 5,
        retainerDelta: 1,
        marketScaled: false,
        mins: 55
      },
      {
        id: 'studio_deliver_milestone',
        icon: '💻',
        titleAr: 'تسليم دفعة مشروع لعميل',
        descAr: 'عائد كبير يتضاعف في فترات الانتعاش التقني.',
        basePay: 290,
        xp: 48,
        debt: 13,
        energy: 22,
        marketRep: 4,
        workRep: 2,
        marketScaled: true,
        mins: 65
      },
      {
        id: 'studio_optimize_ops',
        icon: '🧭',
        titleAr: 'تحسين العمليات وتقليل الضغط',
        descAr: 'تنظيم عمل الفريق وخفض الإرهاق الذهني مع دعم السمعة.',
        basePay: -45,
        xp: 22,
        debt: -8,
        energy: 8,
        workRep: 3,
        marketScaled: false,
        mins: 35
      }
    ]
  }
};

export const BRANCH_ORDER = ['specialist', 'university', 'freelance', 'studio'];

export function createDefaultCareerPath() {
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

class CareerPathSystem {
  constructor() {
    this._bound = false;
    this._bindEvents();
  }

  _bindEvents() {
    if (!isFeatureEnabled('careerPathSystem')) return;
    if (this._bound) return;
    this._bound = true;

    eventBus.on('time:newDay', (payload) => {
      const { day } = payload || {};
      this._handleNewDay(day);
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
    const base = createDefaultCareerPath();
    if (!st.careerPath || typeof st.careerPath !== 'object') {
      st.careerPath = base;
    }

    const cp = st.careerPath;
    if (!CAREER_PATHS[cp.activePath]) cp.activePath = 'ausbildung';
    if (!Array.isArray(cp.unlockedPaths)) cp.unlockedPaths = ['ausbildung'];
    if (!cp.unlockedPaths.includes('ausbildung')) cp.unlockedPaths.unshift('ausbildung');
    if (!cp.unlockedPaths.includes(cp.activePath)) cp.unlockedPaths.push(cp.activePath);
    if (!cp.actionCooldowns || typeof cp.actionCooldowns !== 'object') cp.actionCooldowns = {};
    if (!Number.isFinite(Number(cp.studioRetainers)) || cp.studioRetainers < 1) cp.studioRetainers = 2;
    if (!Number.isFinite(Number(cp.lastStudioPayoutCycle))) cp.lastStudioPayoutCycle = 0;
    if (!Number.isFinite(Number(cp.contractsCompleted))) cp.contractsCompleted = 0;
    if (!Array.isArray(cp.history)) cp.history = [{ pathId: cp.activePath, day: Number(st.time?.day) || 1 }];
    return cp;
  }

  getActivePathId() {
    return this.ensure().activePath;
  }

  getActivePathMeta() {
    const id = this.getActivePathId();
    return CAREER_PATHS[id] || CAREER_PATHS.ausbildung;
  }

  getFoundationStage() {
    const c = ausbildungSystem.ensure();
    const workRep = worldMemorySystem.getCircleScore('work');
    const shifts = Number(c.totalShifts) || 0;
    const xp = Number(c.xp) || 0;

    if (c.ihkPassed || (shifts >= 6 && xp >= 240 && workRep >= 66)) {
      return {
        id: 'abschlussbereit',
        labelAr: 'جاهز للتخرج والتخصص (Abschlussbereit)',
        labelDe: 'Abschlussbereit'
      };
    }
    if (shifts >= 2 || xp >= 80 || workRep >= 60) {
      return {
        id: 'fortgeschritten',
        labelAr: 'متدرب متقدم (Fortgeschrittener Azubi)',
        labelDe: 'Fortgeschrittener Azubi'
      };
    }
    return {
      id: 'probezeit',
      labelAr: 'فترة التجربة (Probezeit)',
      labelDe: 'Probezeit'
    };
  }

  getCareerSalaryModifier() {
    const id = this.getActivePathId();
    return CAREER_PATHS[id]?.salaryBonus || 0;
  }

  getBranchStatuses() {
    const cp = this.ensure();
    const c = ausbildungSystem.ensure();
    const workRep = worldMemorySystem.getCircleScore('work');
    const marketRep = worldMemorySystem.getCircleScore('market');
    const schufa = Math.max(0, Math.min(100, Math.round(Number(gameState.state.economy?.schufa) || 72)));
    const money = Number(gameState.state.player?.money) || 0;
    const xp = Number(c.xp) || 0;
    const shifts = Number(c.totalShifts) || 0;
    const monthCount = Number(c.monthCount) || 1;
    const deliveries = Number(gameState.state.meta?.deliveriesCompleted) || 0;
    const hasThinkpad = ausbildungSystem.hasUpgrade('thinkpad');
    const hasB2 = ausbildungSystem.hasUpgrade('deutsch_b2');
    const germanProf = innerLifeSystem.getGermanProficiency();

    const rules = {
      specialist: {
        unlocked: Boolean(c.ihkPassed) || ((shifts >= 4 || xp >= 120) && workRep >= 64),
        hintAr: 'يُفتح عندما تثبت جدارتك في TechNova IT بثقة مهنية قوية وخبرة متراكمة.'
      },
      university: {
        unlocked: xp >= 100 && (hasB2 || germanProf >= 0.45 || monthCount >= 2),
        hintAr: 'يُفتح بتطوير لغتك الألمانية وجمع خبرة تقنية تأسيسية تؤهلك للدراسة الجامعية.'
      },
      freelance: {
        unlocked: hasThinkpad || marketRep >= 56 || deliveries >= 2 || xp >= 80,
        hintAr: 'يُفتح باكتساب جهاز عمل مناسب أو بناء سمعة نشطة في السوق والعمل الجانبي.'
      },
      studio: {
        unlocked: money >= 1200 && marketRep >= 68 && schufa >= 76,
        hintAr: 'يُفتح مع مدخرات متينة، سمعة قوية في السوق، وتصنيف SCHUFA موثوق.'
      }
    };

    return BRANCH_ORDER.map((id) => {
      const meta = CAREER_PATHS[id];
      const rule = rules[id];
      const unlocked = Boolean(rule?.unlocked || cp.unlockedPaths.includes(id));

      if (unlocked && !cp.unlockedPaths.includes(id)) {
        cp.unlockedPaths.push(id);
      }

      return {
        ...meta,
        unlocked,
        active: cp.activePath === id,
        hintAr: unlocked ? meta.descAr : rule.hintAr
      };
    });
  }

  getAvailableActions() {
    const cp = this.ensure();
    const meta = this.getActivePathMeta();
    const curDay = Math.max(1, Math.floor(Number(gameState.state.time?.day) || 1));
    const ecoMult = dynamicEconomyPulseSystem.getFreelanceRateMultiplier();
    const demand = dynamicEconomyPulseSystem.getCurrentCycleMeta().demandLevel;

    return meta.actions.map((act) => {
      const doneToday = cp.actionCooldowns[act.id] === curDay;
      const computedPay = act.marketScaled && act.basePay > 0
        ? Math.round(act.basePay * ecoMult)
        : act.basePay;

      const tightNote = act.marketScaled && demand === 'tight'
        ? ' (سوق تنافسي)'
        : act.marketScaled && demand === 'high'
          ? ' (طلب مرتفع +15%)'
          : '';

      return {
        ...act,
        computedPay,
        doneToday,
        tightNote
      };
    });
  }

  selectPath(pathId) {
    if (!CAREER_PATHS[pathId]) return { ok: false, msg: 'مسار غير معروف' };
    const cp = this.ensure();
    if (cp.activePath === pathId) {
      return { ok: false, msg: 'أنت بالفعل على هذا المسار.' };
    }

    if (pathId !== 'ausbildung') {
      const statuses = this.getBranchStatuses();
      const target = statuses.find((b) => b.id === pathId);
      if (!target || !target.unlocked) {
        return { ok: false, msg: `🔒 هذا المسار لم يُفتح بعد: ${target?.hintAr || ''}` };
      }
    }

    const prevPathId = cp.activePath;
    const curDay = Math.max(1, Math.floor(Number(gameState.state.time?.day) || 1));
    const meta = CAREER_PATHS[pathId];

    cp.activePath = pathId;
    cp.pathSelectedDay = curDay;
    if (!cp.unlockedPaths.includes(pathId)) cp.unlockedPaths.push(pathId);
    cp.history.push({ pathId, day: curDay });

    // 1. Major highlight in WorldMemorySystem
    worldMemorySystem.recordMemory({
      actorId: pathId === 'specialist' ? 'herr_schneider' : 'world',
      circle: pathId === 'freelance' || pathId === 'studio' ? 'market' : 'work',
      type: 'career_branch',
      day: curDay,
      location: 'Berlin',
      sentiment: 'positive',
      weight: 8,
      summaryAr: `انتقلت في مسارك المهني إلى: ${meta.titleAr} (${meta.titleDe}).`,
      summaryDe: `Karrierewechsel zu: ${meta.titleDe}.`,
      tags: ['career_branch', pathId, 'milestone'],
      dedupeKey: `career_branch_${pathId}_${curDay}`
    });

    if (pathId === 'specialist') worldMemorySystem.shiftCircle('work', 8, 'تخصص مهني في TechNova IT');
    if (pathId === 'university') worldMemorySystem.shiftCircle('social', 5, 'بداية الدراسة الجامعية');
    if (pathId === 'freelance') worldMemorySystem.shiftCircle('market', 7, 'بداية العمل التقني المستقل');
    if (pathId === 'studio') worldMemorySystem.shiftCircle('market', 12, 'تأسيس الاستوديو التقني الخاص');

    // 2. Authentic reactive NPC messages in SocialGraphSystem
    this._sendPathReactionMessages(pathId);

    // 3. Emit events so LifeCompass / HUD / Phone update organically
    eventBus.emit('career:pathChanged', {
      prevPathId,
      pathId,
      meta,
      day: curDay
    });
    eventBus.emit('ui:toast', `🧭 مسارك الجديد: ${meta.icon} ${meta.titleAr}`);
    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');

    return { ok: true, msg: `🎉 تم الانتقال إلى مسار: ${meta.titleAr}!` };
  }

  _sendPathReactionMessages(pathId) {
    if (pathId === 'specialist') {
      socialGraphSystem.pushMessage('herr_schneider', {
        text: 'مبروك الترقية كمختص أنظمة في TechNova IT! من بداية فترة التجربة وأنا واثق بالتزامك. المسؤوليات أكبر الآن، ونحن نعتمد عليك.',
        mood: 'proud'
      });
      socialGraphSystem.pushMessage('lukas', {
        text: 'يا وحش! رسمياً صرت Specialist في الشركة 🔥 لا تنسَ تعزمني على قهوة.',
        mood: 'excited'
      });
    } else if (pathId === 'university') {
      socialGraphSystem.pushMessage('herr_schneider', {
        text: 'قرار محترم بدراسة الهندسة المعلوماتية! سيبقى باب TechNova IT مفتوحاً لك إذا أردت عملاً طلابياً أو عودة لاحقاً.',
        mood: 'warm'
      });
      socialGraphSystem.pushMessage('lukas', {
        text: 'دخول الجامعة في برلين خطوة كبيرة! إذا احتجت ملخصات خوارزميات أو مراجعة، أنا موجود.',
        mood: 'happy'
      });
    } else if (pathId === 'freelance') {
      socialGraphSystem.pushMessage('herr_schneider', {
        text: 'سمعت أنك تتجه للعمل المستقل (Freelance). قرار جريء — احرص على تنظيم وقتك ومراقبة ضغط السوق، وبالتوفيق!',
        mood: 'respectful'
      });
      socialGraphSystem.pushMessage('lukas', {
        text: 'حلو كتير شغل الـ Freelance! أول ما يطلع عندك مشروع كبير وتحتاج مساعدة، خبرني فوراً.',
        mood: 'excited'
      });
    } else if (pathId === 'studio') {
      socialGraphSystem.pushMessage('lukas', {
        text: 'مشروعك التقني الخاص في برلين؟! مو مصدق! فخور فيك جداً، إذا في مكان لمطور إضافي بالفريق أنا أول واحد 🚀',
        mood: 'excited'
      });
      socialGraphSystem.pushMessage('herr_schneider', {
        text: 'من Azubi إلى صاحب Tech-Studio خاص! إنجاز يُرفع له القبعة. إذا احتجت شريكاً تقنياً يوماً ما، تواصل معنا.',
        mood: 'proud'
      });
    }
  }

  performPathAction(actionId) {
    const cp = this.ensure();
    const actions = this.getAvailableActions();
    const act = actions.find((a) => a.id === actionId);
    if (!act) return { ok: false, msg: 'الإجراء غير متاح لهذا المسار.' };

    const curDay = Math.max(1, Math.floor(Number(gameState.state.time?.day) || 1));
    if (act.doneToday) {
      return { ok: false, msg: '⏳ أنجزت هذه المهمة اليوم بالفعل — جرب غداً!' };
    }

    const player = gameState.state.player;
    const money = Number(player?.money) || 0;
    if (act.computedPay < 0 && money < Math.abs(act.computedPay)) {
      return { ok: false, msg: `💸 رصيدك لا يكفي لهذه الخطوة (تحتاج ${Math.abs(act.computedPay)} €).` };
    }

    const needs = player?.needs;
    if (needs && act.energy > 0 && (Number(needs.energy) || 0) < Math.max(12, act.energy)) {
      return { ok: false, msg: '😴 طاقتك منخفضة الآن — ارتح قليلاً قبل بدء هذه المهمة.' };
    }

    cp.actionCooldowns[act.id] = curDay;
    cp.contractsCompleted += 1;

    if (act.computedPay !== 0) {
      player.money = Math.round((money + act.computedPay) * 100) / 100;
      addLedgerTransaction(`${act.icon} ${act.titleAr}`, act.computedPay);
    }

    const c = ausbildungSystem.ensure();
    const vbWorkBoost = Boolean(gameState.state.socialGraph?.vitaminB?.activePerks?.workHurdleEase);
    const awardedXp = act.xp ? Math.round(act.xp * (vbWorkBoost ? 1.15 : 1.0)) : 0;
    if (awardedXp) {
      c.xp += awardedXp;
      if (gameState.state.meta) gameState.state.meta.ausbildungXp = c.xp;
    }

    if (act.retainerDelta) {
      cp.studioRetainers = Math.min(8, Math.max(1, (cp.studioRetainers || 2) + act.retainerDelta));
    }

    if (act.workRep) worldMemorySystem.shiftCircle('work', act.workRep, act.titleAr);
    if (act.marketRep) worldMemorySystem.shiftCircle('market', act.marketRep, act.titleAr);
    if (act.socialRep) worldMemorySystem.shiftCircle('social', act.socialRep, act.titleAr);

    if (act.languageBonus) {
      const il = innerLifeSystem.ensure();
      il.languageProgressBonus = Math.min(0.6, (Number(il.languageProgressBonus) || 0) + act.languageBonus);
    }

    const meta = (gameState.state.meta = gameState.state.meta || {});
    if (act.computedPay > 0 && timeSystem.getDayOfWeek(curDay) === 0) {
      meta.sundayHeavyHustleDay = curDay;
    }

    if (act.debt > 0) {
      const stackExtra = (act.computedPay > 0 && meta.workedDay === curDay) ? 4 : 0;
      innerLifeSystem.addCognitiveDebt(act.debt + stackExtra, `career_${act.id}`);
    } else if (act.debt < 0) {
      innerLifeSystem.relieveCognitiveDebt(Math.abs(act.debt), `career_${act.id}`);
    }

    if (act.computedPay > 0) {
      innerLifeSystem.checkLateNightHustle?.(`career_${act.id}`);
    }

    if (needs) {
      if (act.energy) needs.energy = Math.max(5, (Number(needs.energy) || 80) - act.energy);
      needs.mood = Math.min(100, (Number(needs.mood) || 75) + (act.computedPay >= 0 ? 5 : 2));
    }

    if (act.mins) timeSystem.advanceMinutes(act.mins);

    eventBus.emit('career:pathActionCompleted', {
      pathId: cp.activePath,
      actionId: act.id,
      pay: act.computedPay,
      xp: awardedXp
    });
    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');

    const payText = act.computedPay > 0
      ? `+${act.computedPay} €`
      : act.computedPay < 0
        ? `${act.computedPay} €`
        : 'بدون تكلفة';

    return {
      ok: true,
      msg: `${act.icon} أنجزت: ${act.titleAr} (${payText}${awardedXp ? ` · +${awardedXp} XP${vbWorkBoost ? ' (تزكية +15%)' : ''}` : ''})`
    };
  }

  getMarketFeelSnapshot() {
    const activePath = this.getActivePathId();
    const isFreelance = activePath === 'freelance';
    const isUniversity = activePath === 'university';
    const head = dynamicEconomyPulseSystem.getEconomyHeadline();
    const mult = isFreelance ? Number(head.freelanceMultiplier) || 1.0 : 1.0;
    const pct = Math.round((mult - 1) * 100);
    return {
      activePath,
      isFreelance,
      isUniversity,
      cycleId: head.cycleId,
      icon: head.icon,
      nameAr: head.nameAr,
      color: head.color,
      multiplier: mult,
      multiplierLabel: `×${mult.toFixed(2)}`,
      deltaPct: pct,
      gigMultiplier: mult
    };
  }

  getStudioFinanceSnapshot() {
    const cp = this.ensure();
    const marketRep = worldMemorySystem.getCircleScore('market');
    const ecoMult = dynamicEconomyPulseSystem.getFreelanceRateMultiplier();
    const overheadMult = dynamicEconomyPulseSystem.getPriceMultiplier('studioOverhead');
    const retainers = Math.max(1, Number(cp.studioRetainers) || 2);
    const repBonus = 1 + Math.max(0, marketRep - 50) * 0.008;
    const revenue = Math.round(retainers * 260 * ecoMult * repBonus);
    const overhead = Math.round((280 + retainers * 35) * overheadMult);
    const net = revenue - overhead;

    return {
      retainers,
      revenue,
      overhead,
      net
    };
  }

  _handleNewDay(newDay) {
    const cp = this.ensure();
    // Auto-check unlocks gently so player gets notified when a door opens naturally
    this.getBranchStatuses();

    // Weekly recurring Studio revenue minus overhead on day 1 of each billing cycle
    if (cp.activePath !== 'studio') return;
    const curDay = Math.max(1, Math.floor(Number(newDay) || 1));
    const cycleNum = Math.floor((curDay - 1) / CYCLE_DAYS) + 1;
    const dayInCycle = ((curDay - 1) % CYCLE_DAYS) + 1;

    if (dayInCycle === 1 && cycleNum > 1 && cp.lastStudioPayoutCycle < cycleNum) {
      cp.lastStudioPayoutCycle = cycleNum;
      const snap = this.getStudioFinanceSnapshot();
      const player = gameState.state.player;
      player.money = Math.round(((Number(player.money) || 0) + snap.net) * 100) / 100;
      addLedgerTransaction(`🏢 صافي الاستوديو (${snap.retainers} عملاء)`, snap.net);

      eventBus.emit('career:studioPayout', { cycleNum, ...snap });
      eventBus.emit(
        'ui:toast',
        `🏢 دورة الاستوديو: إيراد +${snap.revenue} € · تكاليف -${snap.overhead} € · الصافي ${snap.net >= 0 ? '+' : ''}${snap.net} €`
      );
      eventBus.emit('hud:refresh');
      eventBus.emit('phone:badge');
    }
  }
}

export const careerPathSystem = new CareerPathSystem();
