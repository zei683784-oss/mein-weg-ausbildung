/* ============================================================================
 * DailyEventsSystem.js
 * Dynamic, context-aware German life & IT Ausbildung events engine.
 * Zero circular imports — receives current state snapshot and returns events.
 * ============================================================================ */

const EVENT_POOL = [
  /* -------------------- 1. Health & Survival (Contextual) -------------------- */
  {
    id: 'krankmeldung',
    priority: 100,
    condition: ({ sched, needs }) =>
      !sched.isWeekend && ((needs.energy ?? 80) <= 45 || (needs.stress ?? 15) >= 65),
    build: ({ sched }) => ({
      from: '🏥 نصيحة صحية (Krankmeldung)',
      text: `طاقتك منخفضة أو توترك عالي صباح ${sched.dayNameAr}. بألمانيا فيك تروح للطبيب (Hausarzt) وتبعت إجازة مرضية رسمية (AU) للشركة وترتاح اليوم بدون خسارة ثقة.`,
      choices: [
        {
          label: '🏥 إجازة مرضية رسمية اليوم (إعفاء دوام · +35 طاقة · -22 توتر)',
          excuseToday: true,
          energy: 35,
          stress: -22,
          mood: 10,
          advanceMins: 45,
          resultText: '🏥 تم إرسال الـ AU للشركة — يومك معفى رسمياً، ارتح واستعد طاقتك!'
        },
        {
          label: '💪 رح أتحمّل وأداوم اليوم (+4 ثقة · -8 طاقة)',
          trust: 4,
          energy: -8,
          stress: 5,
          resultText: '💪 عزيمة قوية! Herr Schneider لاحظ التزامك (+4 ثقة).'
        }
      ]
    })
  },

  /* -------------------- 2. Haus Nr. 14 & Nachbarn -------------------- */
  {
    id: 'dhl_neighbor_parcel',
    priority: 10,
    condition: ({ day }) => day >= 2,
    build: () => ({
      from: '📦 الجارة Frau Müller (3. OG)',
      text: 'مرحباً يا جار! عامل DHL وصل وطردي ثقيل وأنا بالشغل — ممكن تستلمه عندك لالمسا؟',
      choices: [
        {
          label: '📦 أكيد، بستلمه بكل سرور (+10 مزاج · +15 شبع هدية كيك)',
          mood: 10,
          hunger: 15,
          stress: -4,
          resultText: '🍰 استلمت الطرد وFrau Müller جابتلك قطعة كيك ألماني شكراً لك!'
        },
        {
          label: '🚪 آسف، طالع مستعجل هلق (-3 مزاج)',
          mood: -3,
          resultText: '📦 الجارة رح تضطر تجيب الطرد بكرا من Paketshop.'
        }
      ]
    })
  },
  {
    id: 'kehrwoche_stairs',
    priority: 15,
    condition: ({ day }) => day >= 3,
    build: () => ({
      from: '🧹 لوحة العمارة (Kehrwoche)',
      text: 'دور شقة رقم 14 هالأسبوع بتنظيف بيت الدرج (Treppenhaus putzen)! شو بتعمل؟',
      choices: [
        {
          label: '🧹 بنضّفه بنفسي (-14 طاقة · 40 د · +8 مزاج · +3 ثقة)',
          energy: -14,
          hygiene: -6,
          mood: 8,
          trust: 3,
          advanceMins: 40,
          resultText: '✨ بيت الدرج صار يلمع! الجيران وصاحب البيت مبسوطين منك.'
        },
        {
          label: '💶 أدفع لجار يعملها عني (-12 € · بدون تعب)',
          money: -12,
          mood: 2,
          resultText: '🧹 اتفقت مع جارك وخلصت موضوع الـ Kehrwoche بهدوء (-12 €).'
        },
        {
          label: '🙈 بتجاهل الورقة (مخالفة من صاحب البيت -20 € · -8 مزاج)',
          money: -20,
          allowDebt: true,
          mood: -8,
          stress: 8,
          resultText: '⚠️ صاحب البيت حطّ غرامة خدمة تنظيف (-20 €) على الشقة!'
        }
      ]
    })
  },
  {
    id: 'muelltrennung_notice',
    priority: 8,
    condition: ({ day }) => day >= 2,
    build: () => ({
      from: '♻️ إدارة العمارة (Mülltrennung)',
      text: 'تنبيه جديد على الـ Schwarzes Brett: البلدية شدّدت على فرز البلاستيك (Gelber Sack) والورق (Altpapier) قبل الثلاثاء.',
      choices: [
        {
          label: '♻️ أفرز نفايات الشقة صح (-6 طاقة · +10 XP · +6 مزاج)',
          energy: -6,
          xp: 10,
          mood: 6,
          hygiene: 5,
          resultText: '♻️ فرزت الكل صح — اندماج ألماني 100%!'
        },
        {
          label: '⏳ بأجّلها لبعدين (-4 مزاج · +4 توتر)',
          mood: -4,
          stress: 4,
          resultText: '♻️ أجّلت الفرز بس الورقة لسا عالباب.'
        }
      ]
    })
  },
  {
    id: 'heizung_check',
    priority: 7,
    condition: ({ day }) => day >= 5,
    build: () => ({
      from: '🔧 فني التدفئة (Heizungsablesung)',
      text: 'موعد فحص عدّاد التدفئة السنوي بالشقة — الفني محتاج 20 دقيقة بس.',
      choices: [
        {
          label: '🔑 أستقبله وأرتّب الأمور (20 د · +28 € توفير تدفئة)',
          money: 28,
          advanceMins: 20,
          mood: 7,
          resultText: '🔥 استهلاكك للتدفئة كان اقتصادي ورجعلك فرق (+28 €)!'
        },
        {
          label: '📅 أطلب موعد تاني برسوم بسيطة (-10 €)',
          money: -10,
          stress: 3,
          resultText: '📅 تم تأجيل فحص العداد مقابل رسوم موعد بديل (-10 €).'
        }
      ]
    })
  },

  /* -------------------- 3. TechNova IT & Berufsschule -------------------- */
  {
    id: 'overtime_migration',
    priority: 22,
    condition: ({ sched, day }) => sched.type === 'work' && day >= 2,
    build: () => ({
      from: '🏢 Herr Schneider (TechNova IT)',
      text: 'عندنا نقل قاعدة بيانات عاجل لعميل كبير اليوم — تقدر تشتغل ساعتين إضافيتين (Überstunden) بمكافأة فورية؟',
      choices: [
        {
          label: '⚡ موافق! (+55 € · +24 XP · +7 ثقة · -22 طاقة · +10 توتر)',
          money: 55,
          xp: 24,
          trust: 7,
          energy: -22,
          stress: 10,
          advanceMins: 60,
          resultText: '🔥 نقلت القاعدة بدون ولا خطأ! المدير مبسوط وحوّل المكافأة (+55 €).'
        },
        {
          label: '🕒 آسف، عندي دراسة ألماني المساء (+5 تركيز · -2 ثقة)',
          focus: 5,
          trust: -2,
          mood: 3,
          resultText: '📚 حافظت على وقت دراستك وتوازن يومك.'
        }
      ]
    })
  },
  {
    id: 'team_lunch_doener',
    priority: 12,
    condition: ({ sched }) => !sched.isWeekend,
    build: () => ({
      from: '🥙 Lukas & فريق TechNova',
      text: 'الشباب طالعين استراحة غداء على محل الدونر الجديد — بتيجي معنا؟',
      choices: [
        {
          label: '🥙 أكيد! (-9 € · +32 شبع · +12 مزاج · +4 ثقة فريق)',
          money: -9,
          hunger: 32,
          mood: 12,
          stress: -8,
          trust: 4,
          resultText: '🥙 أحلى غداء مع الفريق وتعرّفت عليهم أكتر!'
        },
        {
          label: '🥪 بوفر المصاري وبآكل أكل البيت (+4 تركيز)',
          focus: 4,
          mood: 1,
          resultText: '💶 وفّرت 9 € لهدفك الشهري.'
        }
      ]
    })
  },
  {
    id: 'weekend_hotfix',
    priority: 25,
    condition: ({ sched, career }) => sched.isWeekend && (career.trust ?? 60) >= 55,
    build: () => ({
      from: '🚨 طوارئ TechNova (Wochenende)',
      text: 'سيرفر عميل وقف بالعطلة! تقدر تعمل إصلاح سريع (Remote Hotfix) من البيت مقابل مكافأة عطلة؟',
      choices: [
        {
          label: '💻 أدخل SSH وأصلّحه (+65 € · +30 XP · +8 ثقة · -18 طاقة)',
          money: 65,
          xp: 30,
          trust: 8,
          energy: -18,
          stress: 9,
          advanceMins: 50,
          resultText: '🚀 أنقذت السيرفر خلال نص ساعة — مكافأة العطلة (+65 €) نزلت بحسابك!'
        },
        {
          label: '🌿 العطلة للراحة (Feierabend ist heilig) (+10 مزاج · -8 توتر)',
          mood: 10,
          stress: -8,
          resultText: '🌿 بألمانيا حقك بالراحة بالعطلة محفوظ — المدير تفهّم!'
        }
      ]
    })
  },
  {
    id: 'berufsschule_study_group',
    priority: 16,
    condition: ({ sched }) => sched.type === 'school' || sched.isWeekend,
    build: () => ({
      from: '📚 Mia & Youssef (Berufsschule)',
      text: 'عملنا جلسة مراجعة شبكات وC++ قبل الاختبار القادم (Klassenarbeit)، بتفوت معنا؟',
      choices: [
        {
          label: '💻 يلا نراجع سوا (+28 XP · +12 تركيز · -12 طاقة · 45 د)',
          xp: 28,
          focus: 12,
          energy: -12,
          mood: 6,
          advanceMins: 45,
          resultText: '📘 راجعتوا الـ Subnetting والمؤشرات وصرت جاهز للاختبار (+28 XP)!'
        },
        {
          label: '☕ براجع لحالي بعدين (+5 طاقة)',
          energy: 5,
          resultText: '☕ أخدت نفس وقررت تراجع على مهلك.'
        }
      ]
    })
  },
  {
    id: 'github_open_source',
    priority: 11,
    condition: ({ hasUpgrade }) => hasUpgrade('dual_monitor') || hasUpgrade('thinkpad'),
    build: () => ({
      from: '🐙 GitHub Notification',
      text: 'مطور ألماني شاف كودك وعرض عليك تصلّح Bug صغير بمكتبة مفتوحة المصدر مقابل رعاية (Sponsor)!',
      choices: [
        {
          label: '⚡ أصلّح الـ Bug وأرفع PR (+45 € · +32 XP · -14 طاقة)',
          money: 45,
          xp: 32,
          energy: -14,
          mood: 10,
          advanceMins: 45,
          resultText: '🎉 الـ Pull Request انقبل ونزلك دعم (+45 € · +32 XP)!'
        },
        {
          label: '⏳ ما في وقت هالأسبوع',
          mood: 0,
          resultText: '📌 حفظت المشروع للمستقبل.'
        }
      ]
    })
  },

  /* -------------------- 4. German Bureaucracy & Money -------------------- */
  {
    id: 'rundfunkbeitrag_gez',
    priority: 24,
    condition: ({ day }) => day >= 4 && day % 5 === 0,
    build: () => ({
      from: '🏛️ Rundfunkbeitrag (ARD/ZDF)',
      text: 'وصلت الرسالة الألمانية الشهيرة بالبريد! مساهمة البث (GEZ) بقيمة 18,36 € للشقة.',
      choices: [
        {
          label: '🤝 أقسمها مع شركاء السكن (WG) (-9 € · +5 مزاج)',
          money: -9,
          mood: 5,
          resultText: '✅ دفعت نصيبك فقط (-9 €) وسجّلت رقم الـ Beitragsnummer!'
        },
        {
          label: '💶 أدفعها كاملة فوراً (-18,36 €)',
          money: -18.36,
          stress: -3,
          resultText: '✅ تم تسديد الـ Rundfunkbeitrag بدون أي وجع راس.'
        },
        {
          label: '📥 أؤجلها مع فواتير الشهر (+18,36 € متأخرات)',
          addOverdue: 18.36,
          overdueCategory: 'gez',
          stress: 6,
          resultText: '⚠️ تم التحويل لمتابعة فاتورة GEZ داخل تطبيق Sparkasse.'
        }
      ]
    })
  },
  {
    id: 'edeka_weekly_deal',
    priority: 18,
    condition: ({ day }) => day >= 2,
    build: () => ({
      from: '🛒 عروض EDEKA الأسبوعية',
      text: 'تخفيض 40% اليوم على سلة طبخ أسبوعية + قنينتين عصير بـ Pfand بسعر 13 € فقط!',
      choices: [
        {
          label: '🛒 اشتري سلة التوفير (-13 € · +3 وجبات بالثلاجة · +2 قنينة Pfand)',
          money: -13,
          addMeals: 3,
          addPfand: 2,
          mood: 7,
          resultText: '🧊 ثلاجتك اتعبّت (+3 وجبات بيتية) ومعك +2 قنينة للـ Pfand!'
        },
        {
          label: '❌ ما بحتاج مشتريات هلق',
          mood: 0,
          resultText: '🛒 تخطّيت عرض اليوم.'
        }
      ]
    })
  },
  {
    id: 'bus42_delay',
    priority: 12,
    condition: ({ sched }) => !sched.isWeekend,
    build: () => ({
      from: '🚌 تطبيق المواصلات (VVS / Bus 42)',
      text: 'تنبيه: خط الباص 42 متأخر 12 دقيقة بسبب أعمال صيانة بوسط المدينة!',
      choices: [
        {
          label: '🥨 أستغل الوقت بفطور سريع بـ Bäckerei (-3,50 € · +18 شبع · +10 طاقة)',
          money: -3.5,
          hunger: 18,
          energy: 10,
          mood: 7,
          resultText: '🥨 قهوة وبريتزل سخن خففوا عليك ضغط التأخير!'
        },
        {
          label: '🎧 أسمع بودكاست ألماني أثناء الانتظار (+12 XP · +5 تركيز)',
          xp: 12,
          focus: 5,
          mood: 4,
          resultText: '🇩🇪 استغليت وقت الانتظار وحسّنت ألمانيتك (+12 XP)!'
        }
      ]
    })
  },
  {
    id: 'strom_refund',
    priority: 10,
    condition: ({ day }) => day >= 6,
    build: () => ({
      from: '⚡ شركة الكهرباء (Stadtwerke)',
      text: 'خبر حلو! مراجعة عدادك أظهرت توفير ممتاز بالكهرباء وإلك رصيد مسترد (Guthaben).',
      choices: [
        {
          label: '💶 تحويل المبلغ لحسابي (+34 € · +10 مزاج)',
          money: 34,
          mood: 10,
          stress: -6,
          resultText: '🎉 نزل +34 € بحسابك البنكي!'
        }
      ]
    })
  },
  {
    id: 'flohmarkt_book',
    priority: 9,
    condition: ({ sched }) => sched.isWeekend,
    build: () => ({
      from: '📚 سوق المستعمل (Flohmarkt)',
      text: 'لقيت كتاب تحضير لامتحان IHK Fachinformatiker بحالة ممتازة بـ 14 € بس!',
      choices: [
        {
          label: '📘 أشتريه فوراً (-14 € · +30 XP · +10 تركيز)',
          money: -14,
          xp: 30,
          focus: 10,
          mood: 8,
          resultText: '📘 صفقة ممتازة! رح يفيدك كتير بامتحان الـ IHK (+30 XP).'
        },
        {
          label: '🚶 بتفرّج بس وبكمّل مشي (+6 مزاج)',
          mood: 6,
          stress: -5,
          resultText: '☀️ جولة حلوة بالسوق بدون مصاريف.'
        }
      ]
    })
  },

  /* -------------------- 5. Family & Social -------------------- */
  {
    id: 'mama_video_call',
    priority: 13,
    condition: ({ day }) => day >= 3,
    build: () => ({
      from: '❤️ Mama (مكالمة فيديو)',
      text: 'يا روحي صارلك يومين ما اتصلت! طمّني عنك وعن شغلك وأكلك بألمانيا.',
      choices: [
        {
          label: '📞 نحكي نص ساعة رواق (30 د · +18 مزاج · -15 توتر)',
          mood: 18,
          stress: -15,
          advanceMins: 30,
          resultText: '❤️ مكالمة الأهل رجّعتلك روحك ومعنوياتك فوق!'
        },
        {
          label: '🎁 أبعتلها حوالة هدية صغيرة (-30 € · +24 مزاج · -18 توتر)',
          money: -30,
          mood: 24,
          stress: -18,
          resultText: '❤️ فرحت أمك كتير ودعتلك بالتوفيق بألمانيا!'
        }
      ]
    })
  },
  {
    id: 'wg_cooking_night',
    priority: 11,
    condition: ({ day }) => day >= 2,
    build: () => ({
      from: '🍝 زملاء السكن (WG-Küche)',
      text: 'عم نعمل طبخة معكرونة وسلطة جماعية بالمطبخ — تشاركنا بالتكلفة ونأكل سوا؟',
      choices: [
        {
          label: '🍝 أكيد! (-7 € · +35 شبع · +14 مزاج · -10 توتر)',
          money: -7,
          hunger: 35,
          mood: 14,
          stress: -10,
          addPfand: 1,
          resultText: '🍝 سهرة طبخ وضحك مع زملاء الـ WG (+قنينة Pfand)!'
        },
        {
          label: '💻 عندي شغل عاللابتوب اليوم (+8 تركيز)',
          focus: 8,
          resultText: '💻 استغليت المساء بهدوء بغرفتك.'
        }
      ]
    })
  },
  {
    id: 'rain_umbrella',
    priority: 9,
    condition: ({ day }) => day >= 3,
    build: () => ({
      from: '🌧️ نشرة الطقس (Wetterwarnung)',
      text: 'الجو الألماني قلب فجأة ومطر قوي نازل اليوم! ما معك شمسية بالشنطة.',
      choices: [
        {
          label: '☂️ أشتري شمسية جيب من المحطة (-9 € · +5 مزاج)',
          money: -9,
          mood: 5,
          hygiene: 4,
          resultText: '☂️ شمسية خفيفة أنقذتك من المطر!'
        },
        {
          label: '🏃 أركض تحت المطر (-8 طاقة · -6 نظافة · +4 مزاج مغامرة)',
          energy: -8,
          hygiene: -6,
          mood: 4,
          resultText: '🌧️ وصلت مبلول شوي بس وفّرت 9 €!'
        }
      ]
    })
  }
];

class DailyEventsSystem {
  /**
   * Generates 1–2 fresh, non-repeating contextual events for a newly started day.
   * Mutates career.seenEvents to prevent repeating recent events.
   */
  generateForDay({ day, sched, state, career, hasUpgrade }) {
    const needs = state?.player?.needs || {};
    const money = Number(state?.player?.money) || 0;
    const seen = Array.isArray(career.seenEvents) ? career.seenEvents : (career.seenEvents = []);

    const ctx = { day, sched, state, career, needs, money, hasUpgrade };
    const results = [];

    // 1. Always check high-priority contextual health event (Krankmeldung)
    const krank = EVENT_POOL.find((e) => e.id === 'krankmeldung');
    if (krank && krank.condition(ctx) && !seen.slice(-2).includes('krankmeldung')) {
      results.push({ eventId: krank.id, ...krank.build(ctx) });
      seen.push(krank.id);
    }

    // 2. Pick 1 fresh general German life / career event avoiding recent 6 events
    const recent = new Set(seen.slice(-6));
    let candidates = EVENT_POOL.filter(
      (e) => e.id !== 'krankmeldung' && !recent.has(e.id) && e.condition(ctx)
    );

    if (candidates.length === 0) {
      // Fallback if player played many days: allow older events
      candidates = EVENT_POOL.filter((e) => e.id !== 'krankmeldung' && e.condition(ctx));
    }

    if (candidates.length > 0) {
      // Weighted pick using priority + subtle randomness
      const totalW = candidates.reduce((acc, e) => acc + (e.priority || 10), 0);
      let roll = Math.random() * totalW;
      let picked = candidates[0];
      for (const c of candidates) {
        roll -= c.priority || 10;
        if (roll <= 0) {
          picked = c;
          break;
        }
      }
      results.push({ eventId: picked.id, ...picked.build(ctx) });
      seen.push(picked.id);
    }

    // Keep history compact
    if (seen.length > 24) {
      career.seenEvents = seen.slice(-16);
    }

    return results;
  }
}

export const dailyEventsSystem = new DailyEventsSystem();
