/* ============================================================================
 * RecurringDialogues.js
 * Phase 2B — Contextual, Non-Repetitive Short Dialogues for the 5 Recurring NPCs
 *  - Pure data + deterministic selection (zero WebGL, zero timers, zero loops).
 *  - Natural Arabic woven with authentic everyday German expressions (default),
 *    plus German (`de`) and English (`en`) matching existing scene `_lang()`.
 *  - Aware of: first meeting vs returning encounter, count/day, time-of-day,
 *    weekday vs weekend/Sunday, scene/location, light rain, and lastOpeningId
 *    so the exact same opening line is never repeated consecutively.
 *  - Currency strictly in Euros (€). No romance trees, no artificial rewards.
 * ============================================================================ */

import { RECURRING_CHARACTERS } from './RecurringCharacters.js';

function loc(lang, ar, de, en) {
  if (lang === 'de') return de;
  if (lang === 'en') return en;
  return ar;
}

function getTimeBucket(hour) {
  if (hour < 11.5) return 'morning';
  if (hour < 14.5) return 'midday';
  if (hour < 18.0) return 'afternoon';
  return 'evening';
}

function getReturnHint(lang, memory, currentDay) {
  if (!memory?.met) return '';
  if (memory.lastMetDay > 0 && memory.lastMetDay === currentDay) {
    return loc(
      lang,
      'نلتقي مجدداً اليوم!',
      'Wir sehen uns heute ja wieder!',
      'Running into each other again today!'
    );
  }
  if (memory.lastMetDay > 0 && currentDay - memory.lastMetDay === 1) {
    return loc(
      lang,
      'شفتك أمس أيضاً — Alles klar?',
      'Gestern haben wir uns schon gesehen — alles klar?',
      'Saw you yesterday too — all good?'
    );
  }
  return loc(
    lang,
    'أهلاً بعودتك، أعرف وجهك جيداً!',
    'Schön, dich wiederzusehen!',
    'Good to see you again!'
  );
}

function pickNonRepeating(candidates, lastOpeningId, seed) {
  if (!candidates.length) return null;
  if (candidates.length === 1) return candidates[0];
  const filtered = candidates.filter((c) => c.id !== lastOpeningId);
  const pool = filtered.length ? filtered : candidates;
  const idx = Math.abs(Math.floor(seed)) % pool.length;
  return pool[idx];
}

function buildHerrBecker({ sceneId, dow, hour, rain, day, lang, memory }) {
  const isSunday = dow === 0;
  const tb = getTimeBucket(hour);
  const isFirst = !memory?.met;
  const ret = getReturnHint(lang, memory, day);

  const openings = [];
  if (isFirst) {
    openings.push({
      id: 'becker_first',
      text: loc(
        lang,
        'Guten Morgen يا جار جديد! أنا Herr Becker من الطابق الأرضي في Nr. 14. النظام والهدوء (Ruhezeit) أساس راحة الجميع هنا.',
        'Guten Tag, neuer Nachbar! Ich bin Herr Becker aus dem EG in Nr. 14. Ruhezeit und Ordnung liegen mir am Herzen.',
        'Good day, new neighbor! I’m Herr Becker from the ground floor in Nr. 14. Quiet hours (Ruhezeit) keep everyone happy.'
      )
    });
  } else {
    if (sceneId === 'stairwell') {
      openings.push({
        id: 'becker_stair_1',
        text: loc(
          lang,
          `${ret} الدرج نظيف اليوم، لكن تذكّر الهدوء بعد 22:00 في Hausflur.`,
          `${ret} Das Treppenhaus ist ordentlich — ab 22:00 gilt wie immer Ruhezeit.`,
          `${ret} Stairwell looks clean today — just remember quiet hours after 22:00.`
        )
      });
      openings.push({
        id: 'becker_stair_2',
        text: loc(
          lang,
          `${ret} فرز النفايات (Mülltrennung) في الفناء واضح؛ إذا احترت أسألني ولا تتردد.`,
          `${ret} Denken Sie an die Mülltrennung im Hof — Papier, Gelber Sack und Restmüll.`,
          `${ret} Don’t forget waste sorting (Mülltrennung) in the courtyard if you’re unsure.`
        )
      });
    } else if (isSunday) {
      openings.push({
        id: 'becker_sun_1',
        text: loc(
          lang,
          `${ret} Sonntag ist Ruhetag! يوم أحد هادئ تماماً أمام Nr. 14، بلا ضجيج أو مثقاب.`,
          `${ret} Sonntag ist Ruhetag! Schön ruhig heute vor Haus Nr. 14.`,
          `${ret} Sonntag ist Ruhetag! Nice and peaceful outside Nr. 14 today.`
        )
      });
      openings.push({
        id: 'becker_sun_2',
        text: loc(
          lang,
          `${ret} الأحد أفضل وقت لمراجعة بريدك في Briefkasten بهدوء على مهل.`,
          `${ret} Sonntags hat man endlich Ruhe für Post und Papierkram.`,
          `${ret} Sunday is the calmest time to sort out mail and plans.`
        )
      });
    } else {
      openings.push({
        id: 'becker_street_1',
        text: loc(
          lang,
          rain > 0.3
            ? `${ret} المطر اليوم شديد — امسح حذاءك جيداً عند مدخل Nr. 14 حتى لا تنزلق.`
            : `${ret} Alles klar أمام البناية اليوم؟ ${tb === 'morning' ? 'صباح لطيف للانطلاق.' : 'طقس مناسب قبل الظهر.'}`,
          rain > 0.3
            ? `${ret} Bei dem Regen bitte im Hausflur gut abtreten.`
            : `${ret} Alles klar vor Nr. 14? Angenehmer Tag heute.`,
          rain > 0.3
            ? `${ret} Heavy rain today — please wipe your shoes inside Nr. 14.`
            : `${ret} Everything in order outside Nr. 14? Nice day today.`
        )
      });
      openings.push({
        id: 'becker_street_2',
        text: loc(
          lang,
          `${ret} هل تفقّدت صندوق البريد (Briefkasten)؟ الأوراق الرسمية في ألمانيا لا تحب التأخير.`,
          `${ret} Schon in den Briefkasten geschaut? Behördenpost duldet keinen Aufschub.`,
          `${ret} Checked your mailbox (Briefkasten) yet? Official letters don’t like waiting.`
        )
      });
    }
  }

  const chosen = pickNonRepeating(openings, memory?.lastOpeningId, (memory?.encounterCount || 0) + day + (sceneId === 'stairwell' ? 1 : 0));

  const choices = [
    {
      topicKey: 'ruhezeit',
      label: loc(lang, 'أكيد، ملتزم بـ Ruhezeit', 'Klar, ich achte auf die Ruhezeit', 'Sure, I respect quiet hours'),
      reply: loc(
        lang,
        'Sehr gut! هكذا نعيش جميعاً بارتياح في Lindenstraße 14. Schönen Tag noch!',
        'Sehr gut! So klappt das Nachbarschaftsleben in Nr. 14. Schönen Tag!',
        'Very good! That makes Building 14 pleasant for everyone. Have a good day!'
      )
    },
    {
      topicKey: 'mail_sorting',
      label: loc(lang, 'شكراً، سأتفقد البريد وفرز النفايات', 'Danke, ich prüfe Post & Mülltrennung', 'Thanks, I’ll check mail & sorting'),
      reply: loc(
        lang,
        'ممتاز! النظام يوفر عليك وجع رأس كبير هنا. Alles Gute في الأوسبيلدونغ!',
        'Ausgezeichnet! Ordnung spart viel Ärger. Viel Erfolg in der Ausbildung!',
        'Excellent! Staying organized saves a lot of trouble. Best of luck with your Ausbildung!'
      )
    },
    {
      topicKey: 'quick_greet',
      label: loc(lang, 'يومك سعيد Herr Becker!', 'Schönen Tag, Herr Becker!', 'Have a nice day, Herr Becker!'),
      reply: loc(
        lang,
        'Gleichfalls! نراك قريباً في البناية.',
        'Gleichfalls! Bis bald im Hausflur.',
        'Likewise! See you around the building.'
      )
    }
  ];

  return { openingId: chosen.id, text: chosen.text, choices };
}

function buildTobias({ hour, day, lang, memory }) {
  const tb = getTimeBucket(hour);
  const isFirst = !memory?.met;
  const ret = getReturnHint(lang, memory, day);

  const openings = [];
  if (isFirst) {
    openings.push({
      id: 'tobias_first',
      text: loc(
        lang,
        'Hallo! أنا Tobias على Kasse 1. خذ راحتك بالتسوق، وعندما تكون جاهزاً تعال هنا — لا تنسَ ماكينة Pfand!',
        'Hallo! Ich bin Tobias an Kasse 1. Schau dich in Ruhe um — und denk an die Pfandflaschen!',
        'Hi! I’m Tobias at Checkout 1. Take your time shopping — and don’t forget Pfand bottles!'
      )
    });
  } else {
    if (tb === 'morning') {
      openings.push({
        id: 'tobias_morn',
        text: loc(
          lang,
          `${ret} Guten Morgen! الرفوف ممتلئة الآن وطازجة، والمخبز داخل المحل للتو أخرج خبز الصباح.`,
          `${ret} Guten Morgen! Frisch eingeräumt, und der Backshop ist noch warm.`,
          `${ret} Guten Morgen! Shelves are freshly stocked and the bakery corner is warm.`
        )
      });
    }
    if (tb === 'evening') {
      openings.push({
        id: 'tobias_eve',
        text: loc(
          lang,
          `${ret} اقترب وقت الإغلاق (22:00) — Feierabend قريب! هل تحتاج شيئاً سريعاً قبل الدفع؟`,
          `${ret} Bald ist Feierabend um 22:00! Brauchst du noch was Schnelles?`,
          `${ret} Almost closing time (22:00) — Feierabend is near! Need anything quick?`
        )
      });
    }
    openings.push({
      id: 'tobias_pfand',
      text: loc(
        lang,
        `${ret} Alles klar؟ تذكّر أن كل قنينة بلاستيك أو علبة هنا ترجع لك 0,25 € في ماكينة Pfand.`,
        `${ret} Alles klar? Jede Pfandflasche bringt dir 0,25 € am Automaten.`,
        `${ret} All good? Every returnable bottle gives you €0.25 back at the Pfand machine.`
      )
    });
    openings.push({
      id: 'tobias_sunday',
      text: loc(
        lang,
        `${ret} نصيحة سريعة: الأحد عطلة Sonntagsruhe وEDEKA مغلق، فاشترِ حاجتك قبل المساء.`,
        `${ret} Kleiner Tipp: Sonntags ist wegen Sonntagsruhe zu — lieber vorher eindecken.`,
        `${ret} Quick tip: EDEKA is closed Sundays (Sonntagsruhe), so stock up beforehand.`
      )
    });
  }

  const chosen = pickNonRepeating(openings, memory?.lastOpeningId, (memory?.encounterCount || 0) + day);

  const choices = [
    {
      topicKey: 'pfand_tip',
      label: loc(lang, 'كيف أسترجع قناني Pfand؟', 'Wie funktioniert das Pfand?', 'How does Pfand return work?'),
      reply: loc(
        lang,
        'سهلة! خذ القناني الفارغة إلى Pfandautomat الأخضر باليسار؛ كل وحدة تضيف 0,25 € مباشرة لرصيدك.',
        'Ganz einfach: Leere Flaschen links in den Automaten — 0,25 € pro Stück!',
        'Easy! Put empty bottles into the green machine on the left — €0.25 each!'
      )
    },
    {
      topicKey: 'checkout_rush',
      label: loc(lang, 'أنهي تسوقي وأدفع عندك الآن', 'Ich zahle gleich hier an Kasse 1', 'I’ll pay at Checkout 1 right away'),
      reply: loc(
        lang,
        'تمام! Kasse 1 مفتوحة دائماً — فقط اضغط زر الدفع عندما تنتهي من السلة.',
        'Super! Kasse 1 ist frei — einfach bezahlen, sobald dein Korb voll ist.',
        'Great! Checkout 1 is open — just hit pay whenever your basket is ready.'
      )
    },
    {
      topicKey: 'shift_chat',
      label: loc(lang, 'كيف الشفت اليوم؟', 'Wie läuft die Schicht heute?', 'How’s the shift going?'),
      reply: loc(
        lang,
        'ماشي حاله، الزبائن هادئين اليوم! بالتوفيق في الأوسبيلدونغ يا بطل.',
        'Läuft entspannt heute! Dir noch viel Erfolg bei der Ausbildung.',
        'Pretty smooth today! Good luck with your Ausbildung.'
      )
    }
  ];

  return { openingId: chosen.id, text: chosen.text, choices };
}

function buildLukas({ sceneId, dow, hour, day, lang, memory }) {
  const isWeekend = dow === 0 || dow === 6;
  const isFirst = !memory?.met;
  const ret = getReturnHint(lang, memory, day);

  const openings = [];
  if (isFirst) {
    openings.push({
      id: 'lukas_first',
      text: loc(
        lang,
        'هلا! أنا Lukas، زميلك في الـ Ausbildung بشركة TechNova IT وRaum 204. إذا ضغطتك التذاكر أو الباص 42، نكمّلها سوى!',
        'Hey! Ich bin Lukas, dein Azubi-Kollege bei TechNova und in Raum 204. Wir rocken das zusammen!',
        'Hey! I’m Lukas, your fellow IT apprentice at TechNova and Room 204. We’ve got this!'
      )
    });
  } else if (sceneId === 'work') {
    openings.push({
      id: 'lukas_work_1',
      text: loc(
        lang,
        `${ret} تذاكر السيرفر اليوم تحتاج تركيز! أخذت فنجان قهوة قبل ما ندخل بالمعمعة؟`,
        `${ret} Die Server-Tickets heute haben’s in sich — erst mal einen Kaffee?`,
        `${ret} Today’s server tickets need focus! Grabbed a coffee yet?`
      )
    });
    openings.push({
      id: 'lukas_work_2',
      text: loc(
        lang,
        `${ret} Herr Schneider يقدّر لما نصلّح الأعطال بهدوء وبدون استعجال. بعدين Feierabend مريح!`,
        `${ret} Herr Schneider mag saubere Arbeit ohne Hektik. Danach wartet der Feierabend!`,
        `${ret} Herr Schneider appreciates clean troubleshooting without rushing. Then Feierabend!`
      )
    });
  } else if (sceneId === 'school') {
    openings.push({
      id: 'lukas_school_1',
      text: loc(
        lang,
        `${ret} في Raum 204 اليوم تركيز Herr Bergmann على الأساسيات: DNS وLinux وGit.`,
        `${ret} In Raum 204 stehen heute wieder Grundlagen an: DNS, Linux und Git.`,
        `${ret} In Room 204 today it’s fundamentals again: DNS, Linux, and Git.`
      )
    });
    openings.push({
      id: 'lukas_school_2',
      text: loc(
        lang,
        `${ret} كل ما تحل تمريناً بهدوء يصير اختبار IHK أسهل بكتير. بالتوفيق!`,
        `${ret} Jede gelöste Übung macht die IHK-Prüfung später entspannter.`,
        `${ret} Every lab task we finish makes the IHK exam feel way easier.`
      )
    });
  } else if (isWeekend) {
    openings.push({
      id: 'lukas_wknd_1',
      text: loc(
        lang,
        `${ret} أخيراً Wochenende! بدون تذاكر وبدون شاشات أخطاء حمراء أمام Café am Markt.`,
        `${ret} Endlich Wochenende — keine Tickets, keine roten Fehlermeldungen!`,
        `${ret} Weekend at last — no tickets, no red error logs outside the café!`
      )
    });
    openings.push({
      id: 'lukas_wknd_2',
      text: loc(
        lang,
        `${ret} القهوة هنا مريحة جداً! نسترجع طاقتنا قبل دوام الاثنين.`,
        `${ret} Ein ruhiger Kaffee hier tut gut, bevor Montag wieder losgeht.`,
        `${ret} Relaxing coffee here before Monday kicks off again.`
      )
    });
  } else {
    openings.push({
      id: 'lukas_bus_1',
      text: loc(
        lang,
        hour < 12
          ? `${ret} Guten Morgen! الباص 42 قرب يوصل — لا تنسَ مسح بطاقة Deutschlandticket عند الصعود.`
          : `${ret} Feierabend أخيراً! طريق الرجعة بالباص 42 أروق من الصبح.`,
        hour < 12
          ? `${ret} Guten Morgen! Linie 42 kommt gleich — Ticket nicht vergessen.`
          : `${ret} Endlich Feierabend! Die Rückfahrt mit Bus 42 ist viel entspannter.`,
        hour < 12
          ? `${ret} Guten Morgen! Bus 42 is almost here — don’t forget to scan your ticket.`
          : `${ret} Feierabend at last! The ride back on Bus 42 is much calmer.`
      )
    });
    openings.push({
      id: 'lukas_bus_2',
      text: loc(
        lang,
        `${ret} Alles klar؟ كيف ماشية معك أمور التدريب والأوسبيلدونغ هذا الأسبوع؟`,
        `${ret} Alles klar? Wie läuft die Ausbildung diese Woche so bei dir?`,
        `${ret} Everything good? How’s your Ausbildung going this week?`
      )
    });
  }

  const chosen = pickNonRepeating(openings, memory?.lastOpeningId, (memory?.encounterCount || 0) + day + (sceneId === 'school' ? 2 : 0));

  const choices = [
    {
      topicKey: 'it_progress',
      label: loc(lang, 'الأمور تمام وأتعلّم كل يوم', 'Läuft gut, ich lerne jeden Tag dazu', 'Going well, learning every day'),
      reply: loc(
        lang,
        'كفو! الأهم الاستمرارية — خطوة بخطوة نخلّص الأوسبيلدونغ بثقة.',
        'Stark! Dranbleiben ist alles — Schritt für Schritt klappt das.',
        'Nice! Consistency is everything — step by step we’ll nail it.'
      )
    },
    {
      topicKey: 'tired_break',
      label: loc(lang, 'اليوم متعب شوي، محتاج قهوة', 'Etwas müde, ein Kaffee hilft', 'A bit tired, need coffee'),
      reply: loc(
        lang,
        'فاهمك تماماً! استراحة قصيرة ومشروب دافئ تعيد التركيز بسرعة. Mach langsam!',
        'Versteh ich total! Kurze Pause, tief durchatmen und weiter geht’s.',
        'Totally get it! A short break and warm drink reset your focus fast.'
      )
    },
    {
      topicKey: 'bus_timing',
      label: loc(lang, 'شو وضع الباص 42؟', 'Kommt Bus 42 pünktlich?', 'Is Bus 42 on time?'),
      reply: loc(
        lang,
        'كالعادة متأخر دقيقة أو دقيقتين — لكنه أحسن من المشي وقت المطر! Bis gleich!',
        'Wie immer 1–2 Minuten zu spät — Hauptsache er kommt! Bis gleich!',
        'Usually 1–2 minutes late — still beats walking in the rain!'
      )
    }
  ];

  return { openingId: chosen.id, text: chosen.text, choices };
}

function buildAnna({ dow, hour, rain, day, lang, memory }) {
  const isSunday = dow === 0;
  const isCafe = (hour >= 14.5 && hour < 17.0) || (isSunday && hour >= 11.0);
  const isFirst = !memory?.met;
  const ret = getReturnHint(lang, memory, day);

  const openings = [];
  if (isFirst) {
    openings.push({
      id: 'anna_first',
      text: loc(
        lang,
        'Hallo! أنا Anna، أسكن قريباً من هنا وأدرس التصميم. أراك دائماً بين موقف الباص 42 وCafé am Markt.',
        'Hallo! Ich bin Anna, ich studiere Design hier im Viertel. Man sieht sich sicher öfter an Haltestelle 42.',
        'Hi! I’m Anna, a design student living nearby. I’m often at Bus Stop 42 or the café.'
      )
    });
  } else if (rain > 0.3) {
    openings.push({
      id: 'anna_rain_1',
      text: loc(
        lang,
        `${ret} هذا الطقس الألماني الكلاسيكي! صوت المطر هادئ، لكن الباص 42 أكيد يتأخر دقيقتين.`,
        `${ret} Typischer Regen heute — der Bus 42 hat bestimmt zwei Minuten Verspätung.`,
        `${ret} Classic rain today — Bus 42 is definitely two minutes late.`
      )
    });
  }

  if (!isFirst) {
    if (isCafe) {
      openings.push({
        id: 'anna_cafe_1',
        text: loc(
          lang,
          `${ret} أجواء Café am Markt هادئة اليوم. أرسم ملاحظات بسيطة مع فنجان قهوة.`,
          `${ret} Schön ruhig hier beim Café am Markt — perfekt für eine kleine Pause.`,
          `${ret} Calm atmosphere by Café am Markt today — nice for a quiet break.`
        )
      });
      openings.push({
        id: 'anna_cafe_2',
        text: loc(
          lang,
          `${ret} ${isSunday ? 'أحد هادئ ومثالي لشرب قهوة بلا استعجال.' : 'بعد الظهر هو أحسن وقت تبتعد فيه قليلاً عن ضغط اليوم.'}`,
          `${ret} ${isSunday ? 'Sonntags schmeckt der Kaffee irgendwie am besten.' : 'Nachmittags durchzuatmen tut richtig gut.'}`,
          `${ret} ${isSunday ? 'Coffee somehow always tastes better on Sundays.' : 'Stepping back for a breather in the afternoon feels great.'}`
        )
      });
    } else {
      openings.push({
        id: 'anna_bus_1',
        text: loc(
          lang,
          `${ret} ${hour < 12 ? 'Guten Morgen!' : 'مساء الخير!'} أنتظر الباص 42 — إن شاء الله يومك خفيف ومنظّم.`,
          `${ret} ${hour < 12 ? 'Guten Morgen!' : 'Guten Abend!'} Ich warte auf Linie 42 — dir einen ruhigen Tag.`,
          `${ret} ${hour < 12 ? 'Guten Morgen!' : 'Good evening!'} Waiting for Bus 42 — hope your day stays calm.`
        )
      });
      openings.push({
        id: 'anna_bus_2',
        text: loc(
          lang,
          `${ret} أحب هذا الشارع في هذه الساعة قبل ما يزدحم. Alles klar معك؟`,
          `${ret} Ich mag die Straße um diese Uhrzeit, wenn es noch ruhiger ist. Alles klar?`,
          `${ret} I like this street at this hour before it gets busy. All good?`
        )
      });
    }
  }

  const chosen = pickNonRepeating(openings, memory?.lastOpeningId, (memory?.encounterCount || 0) + day);

  const choices = [
    {
      topicKey: 'weather_mood',
      label: loc(lang, 'الأجواء فعلاً لطيفة هنا اليوم', 'Ja, die Stimmung ist heute angenehm', 'Yes, nice atmosphere today'),
      reply: loc(
        lang,
        'صحيح! تفاصيل صغيرة مثل قهوة دافئة أو تحية سريعة تغيّر مزاج اليوم كله.',
        'Stimmt! Kleine Dinge wie ein Kaffee oder ein kurzes Hallo machen den Tag besser.',
        'True! Little moments like warm coffee or a quick hello make the whole day better.'
      )
    },
    {
      topicKey: 'cafe_note',
      label: loc(lang, 'تنصحينني بأخذ استراحة في المقهى؟', 'Lohnt sich eine Pause beim Café?', 'Worth a break at the café?'),
      reply: loc(
        lang,
        'أكيد، إسبريسو وكيك هنا بـ 4,50 € فقط — يستحق الاستراحة بعد الدوام!',
        'Auf jeden Fall — Espresso & Kuchen für 4,50 € lohnen sich echt.',
        'Definitely — espresso and cake are €4.50, well worth it after work!'
      )
    },
    {
      topicKey: 'polite_bye',
      label: loc(lang, 'يوم موفق Anna!', 'Schönen Tag noch, Anna!', 'Have a good day, Anna!'),
      reply: loc(
        lang,
        'شكراً، وأنت أيضاً! نلتقي عند الموقف أو المقهى.',
        'Danke, dir auch! Bis demnächst an der Haltestelle.',
        'Thanks, you too! See you around the stop or the café.'
      )
    }
  ];

  return { openingId: chosen.id, text: chosen.text, choices };
}

function buildFrauMueller({ dow, hour, day, lang, memory }) {
  const isSunday = dow === 0;
  const tb = getTimeBucket(hour);
  const isFirst = !memory?.met;
  const ret = getReturnHint(lang, memory, day);

  const openings = [];
  if (isFirst) {
    openings.push({
      id: 'mueller_first',
      text: loc(
        lang,
        'Guten Morgen يا عزيزي! أنا Frau Müller، أسكن في 3. OG بالبناية 14 وأفتح المخبز باكراً. البريتزل والقهوة عندي بـ 4 € فقط!',
        'Guten Morgen! Ich bin Frau Müller aus dem 3. OG von Nr. 14. Frische Brezel und Kaffee gibt’s bei mir für 4 €!',
        'Guten Morgen! I’m Frau Müller from the 3rd floor of Nr. 14. Fresh pretzel and coffee are just €4!'
      )
    });
  } else if (isSunday) {
    openings.push({
      id: 'mueller_sun_1',
      text: loc(
        lang,
        `${ret} يوم أحد مبارك! نفتح اليوم فقط من 07:00 إلى 12:00 — لحّق على الخبز الطازج قبل ما يخلص.`,
        `${ret} Schönen Sonntag! Heute nur von 07:00 bis 12:00 geöffnet — die Brötchen sind noch warm!`,
        `${ret} Happy Sunday! Open 07:00–12:00 only today — rolls are still warm!`
      )
    });
    openings.push({
      id: 'mueller_sun_2',
      text: loc(
        lang,
        `${ret} ريحة المخبز صباح الأحد أحلى شيء بالحي. Alles klar معك اليوم؟`,
        `${ret} Der Duft am Sonntagmorgen macht das ganze Viertel gemütlich. Alles klar?`,
        `${ret} The Sunday morning bakery smell warms up the whole block. All good?`
      )
    });
  } else {
    openings.push({
      id: 'mueller_wk_1',
      text: loc(
        lang,
        `${ret} ${tb === 'morning' ? 'Guten Morgen يا جار!' : 'أهلاً يا جار!'} الفرن طالع منه بريتزل طازج وقهوة دافية بـ 4 € عند الشباك.`,
        `${ret} ${tb === 'morning' ? 'Guten Morgen!' : 'Hallo!'} Frische Brezel und Kaffee für 4 € direkt am Schalter.`,
        `${ret} ${tb === 'morning' ? 'Guten Morgen!' : 'Hello!'} Fresh pretzel and warm coffee for €4 right at the counter.`
      )
    });
    openings.push({
      id: 'mueller_wk_2',
      text: loc(
        lang,
        `${ret} الجو برّا يخليك تحتاج فطور سريع! أنا آخذ استراحة قصيرة بين 13:00 و14:00 ثم نكمّل حتى 18:30.`,
        `${ret} Zwischen 13:00 und 14:00 mache ich kurz Pause, danach sind wir bis 18:30 wieder da.`,
        `${ret} I take a short break 13:00–14:00, then we’re open again until 18:30.`
      )
    });
  }

  const chosen = pickNonRepeating(openings, memory?.lastOpeningId, (memory?.encounterCount || 0) + day);

  const choices = [
    {
      topicKey: 'bakery_hours',
      label: loc(lang, 'شكراً على المعلومة حول المواعيد', 'Danke für die Öffnungszeiten!', 'Thanks for the hours!'),
      reply: loc(
        lang,
        'أهلاً وسهلاً بأي وقت! لا تنسَ إننا نفتح الأحد صباحاً فقط 07:00–12:00.',
        'Immer gerne! Denken Sie dran: Sonntags nur 07:00–12:00.',
        'Anytime! Just remember Sundays are 07:00–12:00 only.'
      )
    },
    {
      topicKey: 'warm_pretzel',
      label: loc(lang, 'ريحة البريتزل تفتح النفس (4 €)!', 'Die Brezeln riechen super (4 €)!', 'The pretzels smell great (€4)!'),
      reply: loc(
        lang,
        'بالعافية مقدماً! اضغط على شباك المخبز متى ما حبيت تطلب فطورك.',
        'Lass es dir schmecken! Einfach am Schalter zugreifen.',
        'Enjoy! Just step up to the bakery counter whenever you want breakfast.'
      )
    },
    {
      topicKey: 'neighbor_wish',
      label: loc(lang, 'يومك سعيد Frau Müller!', 'Schönen Tag, Frau Müller!', 'Have a lovely day, Frau Müller!'),
      reply: loc(
        lang,
        'تسلم يا جارنا العزيز! بالتوفيق في يومك وSchönen Tag!',
        'Danke sehr, lieber Nachbar! Einen wunderschönen Tag!',
        'Thank you, dear neighbor! Wishing you a wonderful day!'
      )
    }
  ];

  return { openingId: chosen.id, text: chosen.text, choices };
}

/**
 * Builds a contextual short dialogue payload for any of the 5 recurring characters.
 */
export function buildCharacterDialogue(charId, context = {}) {
  const def = RECURRING_CHARACTERS[charId];
  if (!def) return null;

  const lang = context.lang === 'de' ? 'de' : context.lang === 'en' ? 'en' : 'ar';
  const dow = Number.isFinite(context.dow) ? context.dow : 1;
  const hour = Number.isFinite(context.hour) ? context.hour : 9;
  const rain = Number.isFinite(context.rain) ? context.rain : 0;
  const day = Number.isFinite(context.day) && context.day >= 1 ? Math.floor(context.day) : 1;
  const sceneId = context.sceneId || 'street';
  const memory = context.memory || { met: false, encounterCount: 0, lastMetDay: 0, lastTopic: '', lastOpeningId: '' };

  const args = { sceneId, dow, hour, rain, day, lang, memory };
  let payload = null;
  if (charId === 'herr_becker') payload = buildHerrBecker(args);
  else if (charId === 'tobias') payload = buildTobias(args);
  else if (charId === 'lukas') payload = buildLukas(args);
  else if (charId === 'anna') payload = buildAnna(args);
  else if (charId === 'frau_mueller') payload = buildFrauMueller(args);
  if (!payload) return null;

  const role = lang === 'de' ? def.roleDe : lang === 'en' ? def.roleEn : def.roleAr;
  const badge = memory.met
    ? loc(lang, `لقاء #${memory.encounterCount + 1}`, `Begegnung #${memory.encounterCount + 1}`, `Meet #${memory.encounterCount + 1}`)
    : loc(lang, 'أول لقاء', 'Erstes Treffen', 'First meeting');

  return {
    charId,
    name: def.name,
    role,
    badge,
    lang,
    isRtl: lang === 'ar',
    openingId: payload.openingId,
    text: payload.text,
    choices: payload.choices,
    closeLabel: loc(lang, 'إغلاق', 'Schließen', 'Close')
  };
}
