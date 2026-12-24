import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { worldMemorySystem } from './WorldMemorySystem.js';
import { socialGraphSystem } from './SocialGraphSystem.js';

/* ============================================================================
 * LifeCompassSystem.js
 * Self-Directed Aspirations ("طموحاتي"), Organic Open Doors ("الأبواب المفتوحة"),
 * and Living Timeline ("محطات حياتي").
 *  - No rigid linear checklist; player picks up to 3 personal aspirations.
 *  - Evaluates memories, circle reputations, social trust, and economy state
 *    organically on-demand (zero per-frame overhead).
 * ============================================================================ */

export const MAX_ACTIVE_ASPIRATIONS = 3;

export const ASPIRATIONS_CATALOG = [
  {
    id: 'stable_finances',
    icon: '🏦',
    titleAr: 'الاستقرار المالي وبناء SCHUFA قوية',
    titleDe: 'Finanzielle Stabilität & SCHUFA',
    hintAr: 'سداد الإيجار والفواتير في وقتها وبناء أمان مالي هادئ.'
  },
  {
    id: 'ausbildung_mastery',
    icon: '🎓',
    titleAr: 'إثبات الجدارة في الـ Ausbildung',
    titleDe: 'Ausbildung meistern',
    hintAr: 'الالتزام بالدوام وتقارير Berichtsheft وكسب ثقة TechNova IT.'
  },
  {
    id: 'neighborhood_trust',
    icon: '🏠',
    titleAr: 'بناء شبكة ثقة وصداقات في الحي',
    titleDe: 'Vertrauen in Nachbarschaft & Kreis',
    hintAr: 'احترام هدوء البناية والتواصل الدافئ مع الجيران والأصدقاء.'
  },
  {
    id: 'independent_income',
    icon: '🛵',
    titleAr: 'تطوير دخل جانبي مستقل',
    titleDe: 'Nebeneinkommen aufbauen',
    hintAr: 'الجمع بين توصيلات Liefer-Blitz ومشاريع Freelance التقنية.'
  },
  {
    id: 'better_apartment',
    icon: '🔑',
    titleAr: 'الاستعداد للانتقال لشقة أفضل',
    titleDe: 'Eigene bessere Wohnung',
    hintAr: 'تصنيف SCHUFA ممتاز + سمعة سكن نظيفة + مدخرات مريحة.'
  }
];

const VALID_IDS = new Set(ASPIRATIONS_CATALOG.map((a) => a.id));

export function createDefaultLifeCompass() {
  return {
    activeAspirations: ['stable_finances', 'ausbildung_mastery']
  };
}

class LifeCompassSystem {
  ensure() {
    const st = gameState.state;
    if (!st.lifeCompass || typeof st.lifeCompass !== 'object') {
      st.lifeCompass = createDefaultLifeCompass();
    }
    const lc = st.lifeCompass;
    if (!Array.isArray(lc.activeAspirations)) {
      lc.activeAspirations = [...createDefaultLifeCompass().activeAspirations];
    }
    lc.activeAspirations = lc.activeAspirations
      .filter((id, idx, arr) => VALID_IDS.has(id) && arr.indexOf(id) === idx)
      .slice(0, MAX_ACTIVE_ASPIRATIONS);
    return lc;
  }

  getCatalog() {
    return ASPIRATIONS_CATALOG;
  }

  getActiveIds() {
    return [...this.ensure().activeAspirations];
  }

  getActiveAspirations() {
    const active = new Set(this.getActiveIds());
    return ASPIRATIONS_CATALOG.filter((a) => active.has(a.id));
  }

  toggleAspiration(id) {
    if (!VALID_IDS.has(id)) return { ok: false, msg: 'طموح غير معروف' };
    const lc = this.ensure();
    const idx = lc.activeAspirations.indexOf(id);

    if (idx >= 0) {
      lc.activeAspirations.splice(idx, 1);
      eventBus.emit('lifeCompass:changed', { activeAspirations: [...lc.activeAspirations] });
      return { ok: true, added: false, msg: 'تمت إزالة الطموح من بوصلتك' };
    }

    if (lc.activeAspirations.length >= MAX_ACTIVE_ASPIRATIONS) {
      return { ok: false, msg: `يمكنك تفعيل ${MAX_ACTIVE_ASPIRATIONS} طموحات كحد أقصى — أزل واحداً أولاً` };
    }

    lc.activeAspirations.push(id);
    eventBus.emit('lifeCompass:changed', { activeAspirations: [...lc.activeAspirations] });
    return { ok: true, added: true, msg: '✨ أُضيف الطموح إلى بوصلة حياتك' };
  }

  /**
   * Evaluates real world state organically and returns unlocked life doors
   * using qualitative storytelling labels (no raw numeric progress bars).
   */
  getOpenDoors() {
    const st = gameState.state;
    const work = worldMemorySystem.getCircleScore('work');
    const neighborhood = worldMemorySystem.getCircleScore('neighborhood');
    const market = worldMemorySystem.getCircleScore('market');
    const social = worldMemorySystem.getCircleScore('social');

    const schufa = Number(st.economy?.schufa) || 72;
    const money = Number(st.player?.money) || 0;
    const deliveries = Number(st.meta?.deliveriesCompleted) || 0;
    const schneiderTrust = socialGraphSystem.getContactState('herr_schneider')?.trust || 60;
    const beckerTrust = socialGraphSystem.getContactState('herr_becker')?.trust || 50;
    const hasTrashMem = worldMemorySystem.hasMemoryTag('muelltrennung');
    const hasFreelanceMem = worldMemorySystem.hasMemoryTag('freelance');
    const hasRentOnTime = worldMemorySystem.hasMemoryTag('on_time', 'herr_becker');

    const hasAltbau = st.dynamicEconomy?.housingTier === 'modern_studio';
    const activeCareerPath = st.careerPath?.activePath || 'ausbildung';
    const unlockedBranches = Array.isArray(st.careerPath?.unlockedPaths) ? st.careerPath.unlockedPaths : [];

    const doors = [
      {
        id: 'door_neighborhood_face',
        icon: '🏘️',
        titleAr: 'أصبحت وجهاً مألوفاً في الحي',
        descAr: 'أهل شارع Lindenstraße صاروا يعرفونك ويتعاملون معك بودّ أكثر.',
        open: neighborhood >= 60 || (hasTrashMem && beckerTrust >= 58)
      },
      {
        id: 'door_work_trust',
        icon: '💼',
        titleAr: 'ثقة المكتب بك تقرّبك من مسؤوليات أكبر',
        descAr: 'التزامك في TechNova IT لفت نظر Herr Schneider وزملائك.',
        open: work >= 66 || schneiderTrust >= 72
      },
      {
        id: 'door_market_rep',
        icon: '🚀',
        titleAr: 'سمعتك بالسوق تفتح لك فرص عمل حر',
        descAr: 'نشاطك في التوصيل والعمل الجانبي يعزز استقلاليتك المالية.',
        open: market >= 58 || deliveries >= 2 || hasFreelanceMem
      },
      {
        id: 'door_social_circle',
        icon: '☕',
        titleAr: 'دائرة صداقاتك تمنحك دعماً حقيقياً في الغربة',
        descAr: 'لديك الآن أشخاص يطمئنون عليك ويشاركونك تفاصيل الحياة في برلين.',
        open: social >= 60
      },
      {
        id: 'door_trusted_tenant',
        icon: '🧾',
        titleAr: 'سجل سكن نظيف يبني ثقة المؤجرين',
        descAr: 'التزامك بالإيجار والهدوء يرفع فرصك في الحصول على شقق أفضل مستقبلاً.',
        open: hasRentOnTime && schufa >= 75 && beckerTrust >= 60
      },
      {
        id: 'door_better_flat',
        icon: '🔑',
        titleAr: hasAltbau ? 'تسكن الآن في شقتك 2-Zimmer Altbau' : 'الانتقال لشقة مستقلة أصبح قريباً',
        descAr: hasAltbau
          ? 'حققت استقلاليتك السكنية وتستمتع براحة ذهنية يومية.'
          : 'توازنك بين SCHUFA القوية والمدخرات يضعك على عتبة شقتك الخاصة.',
        open: hasAltbau || (schufa >= 78 && money >= 650)
      },
      {
        id: 'door_career_branch',
        icon: '🧭',
        titleAr: 'انفتاح مسارات تخصصك المهني',
        descAr: activeCareerPath !== 'ausbildung'
          ? 'خطوتك الجريئة نحو مسار مهني مستقل بدأت ترسم مستقبلك في برلين.'
          : 'أصبح بإمكانك التخصص وظيفياً، الدراسة الجامعية، أو العمل الحر.',
        open: activeCareerPath !== 'ausbildung' || unlockedBranches.length > 1
      },
      {
        id: 'door_studio_founder',
        icon: '🏢',
        titleAr: 'تأسيس مشروعك التقني الخاص',
        descAr: 'الجمع بين رأس المال، SCHUFA القوية، وسمعة السوق يفتح باب ريادة الأعمال.',
        open: activeCareerPath === 'studio' || unlockedBranches.includes('studio')
      }
    ];

    return doors;
  }

  getTimelineHighlights(limit = 10) {
    return worldMemorySystem.getHighlightMemories(limit);
  }
}

export const lifeCompassSystem = new LifeCompassSystem();
