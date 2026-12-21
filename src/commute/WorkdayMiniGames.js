/* ============================================================================
 * WorkdayMiniGames.js
 * Interactive IT Ausbildung mini-games for TechNova IT & Berufsschule IT.
 * Zero external deps — mobile touch-first UI + real IT & German skills.
 * ============================================================================ */

function injectMiniGameStyles() {
  if (document.getElementById('wi-minigame-styles')) return;
  const s = document.createElement('style');
  s.id = 'wi-minigame-styles';
  s.textContent = `
    .mg-head {
      display: flex; justify-content: space-between; align-items: center; gap: 8px;
      margin-bottom: 10px;
    }
    .mg-title { font-size: 0.98rem; font-weight: 800; color: #f8fafc; }
    .mg-badge {
      font-size: 0.72rem; font-weight: 800; padding: 4px 10px; border-radius: 999px;
      background: rgba(56, 189, 248, 0.16); border: 1px solid rgba(56, 189, 248, 0.42);
      color: #7dd3fc; white-space: nowrap;
    }
    .mg-sub {
      font-size: 0.79rem; color: #cbd5e1; margin-bottom: 10px; line-height: 1.45;
    }
    .mg-box {
      background: rgba(2, 6, 23, 0.68);
      border: 1px solid rgba(148, 163, 184, 0.24);
      border-radius: 13px; padding: 11px 12px; margin-bottom: 10px;
    }
    .mg-term {
      background: #050a14;
      border: 1px solid rgba(56, 189, 248, 0.35);
      border-radius: 12px; padding: 10px 12px; margin-bottom: 10px;
      font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
      font-size: 0.76rem; line-height: 1.5; color: #e2e8f0;
      direction: ltr; text-align: left;
      max-height: 145px; overflow-y: auto;
    }
    .mg-term-err { color: #f87171; font-weight: 700; }
    .mg-term-ok { color: #4ade80; font-weight: 700; }
    .mg-term-cmd { color: #38bdf8; font-weight: 700; }
    .mg-term-dim { color: #94a3b8; }

    .mg-row {
      display: flex; justify-content: space-between; align-items: center; gap: 8px;
      padding: 8px 10px; border-radius: 10px;
      background: rgba(15, 23, 42, 0.8); border: 1px solid rgba(148, 163, 184, 0.2);
      margin-bottom: 7px; font-size: 0.8rem;
    }
    .mg-row.ok { border-color: #22c55e; background: rgba(20, 83, 45, 0.28); }
    .mg-row.err { border-color: #ef4444; background: rgba(127, 29, 29, 0.26); }

    .mg-btn-list { display: flex; flex-direction: column; gap: 7px; }
    .mg-btn-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .mg-btn-tri { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }

    .mg-btn {
      width: 100%; border-radius: 11px; padding: 10px 12px;
      background: rgba(30, 41, 59, 0.88);
      border: 1px solid rgba(148, 163, 184, 0.3);
      color: #f8fafc; font-size: 0.82rem; font-weight: 700;
      cursor: pointer; touch-action: manipulation;
      pointer-events: auto !important;
      transition: transform 0.1s ease, background 0.15s ease, border-color 0.15s ease;
    }
    .mg-btn:active { transform: scale(0.98); }
    .mg-btn.mono { font-family: ui-monospace, Consolas, monospace; direction: ltr; text-align: left; font-size: 0.78rem; }
    .mg-btn.primary {
      background: linear-gradient(135deg, #38bdf8, #0284c7);
      border-color: rgba(255, 255, 255, 0.5); color: #020617; font-weight: 800;
    }
    .mg-btn.safe { background: rgba(22, 163, 74, 0.28); border-color: #4ade80; color: #dcfce7; }
    .mg-btn.danger { background: rgba(220, 38, 38, 0.28); border-color: #f87171; color: #fee2e2; }
    .mg-btn.selected { background: rgba(14, 165, 233, 0.35); border-color: #38bdf8; color: #e0f2fe; }
    .mg-btn.matched { background: rgba(22, 163, 74, 0.26); border-color: #22c55e; color: #86efac; opacity: 0.72; }
    .mg-btn.wrong { background: rgba(220, 38, 38, 0.42); border-color: #f87171; }
    .mg-btn:disabled { opacity: 0.6; cursor: default; }

    .mg-code-line {
      display: flex; align-items: center; gap: 10px;
      padding: 7px 10px; border-radius: 8px; margin-bottom: 4px;
      background: rgba(15, 23, 42, 0.82); border: 1px solid transparent;
      font-family: ui-monospace, Consolas, monospace; font-size: 0.78rem;
      color: #e2e8f0; direction: ltr; text-align: left;
      cursor: pointer; pointer-events: auto !important; touch-action: manipulation;
    }
    .mg-code-line:hover { border-color: rgba(56, 189, 248, 0.45); }
    .mg-code-line.hit { background: rgba(22, 163, 74, 0.3); border-color: #4ade80; }
    .mg-code-line.miss { background: rgba(220, 38, 38, 0.32); border-color: #f87171; }
    .mg-ln { color: #64748b; width: 18px; user-select: none; }

    .mg-mail {
      background: #0b1324; border: 1px solid rgba(148, 163, 184, 0.26);
      border-radius: 12px; padding: 11px; margin-bottom: 10px;
    }
    .mg-mail-from {
      font-family: ui-monospace, Consolas, monospace; font-size: 0.75rem;
      color: #7dd3fc; direction: ltr; text-align: left;
      background: rgba(15, 23, 42, 0.9); padding: 4px 8px; border-radius: 6px;
      margin-bottom: 6px; word-break: break-all;
    }
    .mg-mail-subj { font-weight: 800; font-size: 0.86rem; color: #f8fafc; margin-bottom: 4px; }
    .mg-mail-body { font-size: 0.79rem; color: #cbd5e1; line-height: 1.45; }
    .mg-mail-link {
      margin-top: 6px; font-family: ui-monospace, Consolas, monospace; font-size: 0.73rem;
      color: #fbbf24; direction: ltr; text-align: left; word-break: break-all;
    }

    .mg-feedback {
      min-height: 22px; font-size: 0.79rem; font-weight: 700;
      margin-top: 8px; text-align: center; color: #7dd3fc;
    }
    .mg-feedback.ok { color: #4ade80; }
    .mg-feedback.err { color: #fca5a5; }
  `;
  document.head.appendChild(s);
}

const CODE_BUGS = [
  {
    lang: 'C++',
    desc: 'في خطأ بيوقف الـ Compile بحساب مجموع المصفوفة. اضغط عالسطر الغلط:',
    lines: [
      'int sum = 0;',
      'for (int i = 0; i < n; i++) {',
      '  sum + = arr[i];',
      '}',
      'cout << "Sum = " << sum << endl;'
    ],
    bugIdx: 2,
    fixes: [
      { txt: 'sum += arr[i];', ok: true },
      { txt: 'sum == arr[i];', ok: false },
      { txt: 'delete arr[i];', ok: false }
    ],
    note: 'المعامل += لازم يكون بدون مسافة بين + و ='
  },
  {
    lang: 'C++',
    desc: 'البرنامج بيحجز ذاكرة ديناميكية بالـ Heap بس فيها تسريب ذاكرة (Memory Leak). اضغط عالسطر الناقص/الغلط:',
    lines: [
      'int* p = new int(42);',
      'cout << *p << endl;',
      'p = nullptr;',
      'return 0;'
    ],
    bugIdx: 2,
    fixes: [
      { txt: 'delete p; p = nullptr;', ok: true },
      { txt: 'new p;', ok: false },
      { txt: 'cout << p;', ok: false }
    ],
    note: 'أي حجز بـ new لازم يتحرر بـ delete قبل ما نفرّغ المؤشر!'
  },
  {
    lang: 'JavaScript',
    desc: 'شرط التحقق من صلاحية المدير عم يعطي دائماً true! اضغط عالسطر الغلط:',
    lines: [
      'function isAdmin(role) {',
      '  if (role = "admin") {',
      '    return true;',
      '  }',
      '  return false;',
      '}'
    ],
    bugIdx: 1,
    fixes: [
      { txt: 'if (role === "admin") {', ok: true },
      { txt: 'if (role + "admin") {', ok: false },
      { txt: 'if (role != "admin") {', ok: false }
    ],
    note: 'إشارة = إسناد قيمة، أما المقارنة الصح هي ==='
  }
];

const PHISHING_SETS = [
  [
    {
      from: 'it-helpdesk@techn0va-verify.ru',
      subj: 'DRINGEND: Passwort läuft in 10 Min ab!',
      body: 'Bitte logge dich sofort über diesen Link ein, sonst wird dein Firmenkonto gelöscht.',
      link: 'http://techn0va-login.ru/reset-pass',
      isPhishing: true,
      why: 'انتبه للدومين المزوّر techn0va بصفر ولاحقة .ru مع استعجال مشبوه!'
    },
    {
      from: 'h.schneider@technova-it.de',
      subj: 'Team-Standup um 10:30 Uhr',
      body: 'Guten Morgen! Wir treffen uns kurz im Besprechungsraum für den Sprint-Plan.',
      link: '',
      isPhishing: false,
      why: 'دومين الشركة الرسمي technova-it.de ورسالة عمل طبيعية بدون روابط مشبوهة.'
    },
    {
      from: 'dhl-paket@track-express-pay.xyz',
      subj: 'Paket blockiert — 2,99 € Gebühr zahlen',
      body: 'Gib deine IBAN & Kreditkarte ein, damit wir dein Paket zustellen können.',
      link: 'http://track-express-pay.xyz/iban',
      isPhishing: true,
      why: 'طلب بيانات بنكية على رابط .xyz غير رسمي — تصيّد واضح!'
    }
  ],
  [
    {
      from: 'buchhaltung@technova-it.de',
      subj: 'Gehaltsabrechnung September bereit',
      body: 'Hallo! Deine Abrechnung liegt wie immer im internen Mitarbeiter-Portal bereit.',
      link: '',
      isPhishing: false,
      why: 'إيميل داخلي رسمي وما طلب منك كلمة سر أو رابط خارجي.'
    },
    {
      from: 'admin-office365@micros0ft-check.net',
      subj: 'Konto-Verifizierung erforderlich',
      body: 'Klicke hier und bestätige dein Windows-Passwort für das Sicherheitsupdate.',
      link: 'http://micros0ft-check.net/login',
      isPhishing: true,
      why: 'كلمة micros0ft فيها رقم 0 ورابط غير مشفّر HTTP!'
    },
    {
      from: 'chef-privat@gmail-urgent-wire.com',
      subj: 'Kauf bitte sofort 5 Apple-Gutscheine',
      body: 'Ich bin im Meeting, kauf bitte 500 € Gutscheine und schick mir die Codes per Mail!',
      link: '',
      isPhishing: true,
      why: 'احتيال انتحال المدير (CEO Fraud) — المدير ما بيطلب بطاقات هدايا بالإيميل!'
    }
  ]
];

const NETLAB_SETS = [
  [
    { left: 'DNS (Port 53)', right: 'تحويل اسم الموقع إلى IP' },
    { left: 'HTTPS (Port 443)', right: 'تصفّح ويب مشفّر وآمن' },
    { left: 'SSH (Port 22)', right: 'إدارة السيرفر عن بُعد بتشفير' }
  ],
  [
    { left: 'DHCP (Port 67)', right: 'توزيع عناوين IP تلقائياً' },
    { left: 'SMTP (Port 25)', right: 'إرسال رسائل البريد الإلكتروني' },
    { left: 'HTTP 404', right: 'الصفحة غير موجودة (Not Found)' }
  ]
];

const GERMAN_IT_VOCAB_SETS = [
  [
    { left: 'Schnittstelle', right: 'واجهة برمجية / ربط (API)' },
    { left: 'Datensicherung', right: 'نسخ احتياطي للبيانات (Backup)' },
    { left: 'Zugriffsrechte', right: 'صلاحيات الوصول والأمان' }
  ],
  [
    { left: 'Verschlüsselung', right: 'التشفير لحماية البيانات' },
    { left: 'Fehlermeldung', right: 'رسالة خطأ في النظام' },
    { left: 'Wartung', right: 'صيانة وتحديث السيرفرات' }
  ],
  [
    { left: 'Datenbank', right: 'قاعدة البيانات (Database)' },
    { left: 'Benutzerkonto', right: 'حساب مستخدم بالنظام' },
    { left: 'Schleife', right: 'حلقة تكرار بالبرمجة (Loop)' }
  ]
];

export function getStationTaskMeta(destination, stationId, day = 1) {
  if (destination === 'work') {
    if (stationId === 'weber') {
      return {
        titleAr: 'إصلاح شبكة جهاز Frau Weber',
        titleDe: 'Netzwerk-Diagnose: Frau Weber',
        btnAr: '🔌 تشخيص وإصلاح شبكة Frau Weber'
      };
    }
    if (stationId === 'server') {
      return {
        titleAr: 'إنعاش السيرفر عبر Linux Terminal',
        titleDe: 'Server-Notfall (Terminal)',
        btnAr: '🖥️ فتح Terminal غرفة السيرفرات'
      };
    }
    if (stationId === 'azubi') {
      const isPhish = day % 2 === 1;
      return {
        titleAr: isPhish ? 'فلترة إيميلات التصيّد (Phishing)' : 'اكتشاف وإصلاح خطأ برمجي (Bug Fix)',
        titleDe: isPhish ? 'IT-Sicherheit: Phishing-Filter' : 'Code-Debugging am Azubi-PC',
        btnAr: isPhish ? '🛡️ فحص بريد الشركة (Azubi PC)' : '💻 تصحيح الكود على جهازك'
      };
    }
    return {
      titleAr: 'فرز تذاكر IT وتوقيع Herr Schneider',
      titleDe: 'Sprint-Tickets & Berichtsheft',
      btnAr: '📋 مراجعة التذاكر مع Herr Schneider'
    };
  }

  // Berufsschule IT
  if (stationId === 'netLab') {
    return {
      titleAr: 'معمل الشبكات: ربط البروتوكولات والبورتات',
      titleDe: 'Netzwerk-Labor: Protokolle',
      btnAr: '🌐 فتح لوحة معمل الشبكات'
    };
  }
  if (stationId === 'studentDesk') {
    return {
      titleAr: 'مختبر البرمجة: اكتشاف وإصلاح خطأ كود',
      titleDe: 'Programmierung: Bug-Suche',
      btnAr: '💻 فتح تمرين الكود على جهازك'
    };
  }
  return {
    titleAr: 'السبورة الذكية: مصطلحات IT الألمانية',
    titleDe: 'IT-Fachbegriffe (Smartboard)',
    btnAr: '👨‍🏫 حل تمرين السبورة مع الأستاذ'
  };
}

export function openWorkdayMiniGame({
  cardEl,
  destination,
  stationId,
  day = 1,
  stepIndex = 0,
  totalSteps = 3,
  sfx = () => {},
  onStationVisualUpdate = () => {},
  onFinish = () => {}
}) {
  injectMiniGameStyles();
  const badge = `${stepIndex + 1} / ${totalSteps}`;

  if (destination === 'work') {
    if (stationId === 'weber') {
      runWeberNetworkGame(cardEl, badge, sfx, onStationVisualUpdate, onFinish);
      return;
    }
    if (stationId === 'server') {
      runServerTerminalGame(cardEl, badge, sfx, onStationVisualUpdate, onFinish);
      return;
    }
    if (stationId === 'azubi') {
      if (day % 2 === 1) {
        runPhishingGame(cardEl, badge, day, sfx, onFinish);
      } else {
        runCodeBugGame(cardEl, badge, day, sfx, onFinish);
      }
      return;
    }
    runManagerTicketsGame(cardEl, badge, sfx, onFinish);
    return;
  }

  // Berufsschule IT
  if (stationId === 'netLab') {
    const pairs = NETLAB_SETS[(day - 1) % NETLAB_SETS.length];
    runPairMatchingGame({
      cardEl,
      badge,
      title: '🌐 معمل الشبكات — ربط البروتوكولات',
      sub: 'اضغط على البروتوكول أولاً ثم اضغط على وظيفته الصحيحة لربطهم:',
      pairs,
      sfx,
      onFinish
    });
    return;
  }
  if (stationId === 'studentDesk') {
    runCodeBugGame(cardEl, badge, day + 1, sfx, onFinish);
    return;
  }
  const vocabPairs = GERMAN_IT_VOCAB_SETS[(day - 1) % GERMAN_IT_VOCAB_SETS.length];
  runPairMatchingGame({
    cardEl,
    badge,
    title: '👨‍🏫 مصطلحات الـ IT الألمانية (Fachbegriffe)',
    sub: 'اربط كل مصطلح ألماني تسمعه بالشركة والمدرسة بمعناه الصحيح:',
    pairs: vocabPairs,
    sfx,
    onFinish
  });
}

/* ---------------- 1. Frau Weber Network Diagnostics ---------------- */
function runWeberNetworkGame(cardEl, badge, sfx, onVisual, onFinish) {
  let cableFixed = false;
  let dnsFixed = false;
  let pingDone = false;
  let mistakes = 0;

  const render = (fb = '', fbCls = '') => {
    cardEl.innerHTML = `
      <div class="mg-head">
        <span class="mg-title">🔌 تشخيص شبكة Frau Weber</span>
        <span class="mg-badge">${badge}</span>
      </div>
      <div class="mg-sub">الإنترنت فاصل على كمبيوتر المحاسبة. أصلح العطل خطوة بخطوة:</div>

      <div class="mg-row ${cableFixed ? 'ok' : 'err'}">
        <span>1. كبل الشبكة (LAN RJ45)</span>
        <strong>${cableFixed ? '✅ موصول (1 Gbps)' : '❌ مفصول'}</strong>
      </div>
      <div class="mg-row ${dnsFixed ? 'ok' : 'err'}">
        <span>2. خادم DNS</span>
        <strong style="direction:ltr;">${dnsFixed ? '✅ 1.1.1.1' : '❌ 0.0.0.0'}</strong>
      </div>
      <div class="mg-row ${pingDone ? 'ok' : ''}">
        <span>3. فحص الاتصال (Ping)</span>
        <strong>${pingDone ? '✅ 11ms OK' : '⏳ بانتظار الإصلاح'}</strong>
      </div>

      ${
        !cableFixed
          ? `<button type="button" class="mg-btn primary" id="mg-plug">🔌 توصيل كبل الشبكة (RJ45) بالمنفذ</button>`
          : !dnsFixed
            ? `
              <div class="mg-sub" style="margin-top:6px;">اختر عنوان DNS صالح لإعادة تصفح المواقع:</div>
              <div class="mg-btn-tri">
                <button type="button" class="mg-btn mono" data-dns="bad1">999.0.0.1</button>
                <button type="button" class="mg-btn mono" data-dns="ok">1.1.1.1</button>
                <button type="button" class="mg-btn mono" data-dns="bad2">0.0.0.0</button>
              </div>
            `
            : !pingDone
              ? `<button type="button" class="mg-btn primary" id="mg-ping">▶ تشغيل اختبار ping technova-it.de</button>`
              : `<div class="mg-term"><span class="mg-term-ok">✓ Reply from 192.168.10.1: bytes=32 time=11ms TTL=64<br>✓ الشبكة عادت للعمل 100%!</span></div>`
      }
      <div class="mg-feedback ${fbCls}">${fb}</div>
    `;

    cardEl.querySelector('#mg-plug')?.addEventListener('click', () => {
      cableFixed = true;
      sfx('ok');
      render('✅ تمام! الكبل انوصل — الآن اضبط عنوان DNS.', 'ok');
    });

    cardEl.querySelectorAll('[data-dns]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.dns === 'ok') {
          dnsFixed = true;
          sfx('ok');
          render('✅ ممتاز! DNS 1.1.1.1 مضبوط — اعمل اختبار Ping للتأكيد.', 'ok');
        } else {
          mistakes++;
          btn.classList.add('wrong');
          sfx('wrong');
          render('❌ عنوان IP غير صالح (كل خانة لازم تكون بين 0 و255 ومو أصفار).', 'err');
        }
      });
    });

    cardEl.querySelector('#mg-ping')?.addEventListener('click', () => {
      pingDone = true;
      sfx('ok');
      onVisual('weber', 'fixed');
      render('✅ Frau Weber: "Vielen Dank! الإنترنت رجع تمام!"', 'ok');
      setTimeout(() => onFinish({ ok: mistakes <= 1, mistakes }), 900);
    });
  };

  render();
}

/* ---------------- 2. Server Room Linux Terminal ---------------- */
function runServerTerminalGame(cardEl, badge, sfx, onVisual, onFinish) {
  const stages = [
    {
      prompt: 'الخطوة 1: افحص آخر سجل أخطاء (Logs) لتعرف سبب توقف السيرفر:',
      opts: [
        { cmd: 'tail -n 20 /var/log/app.log', ok: true, out: '<span class="mg-term-err">ERROR [v2.4.1]: Unhandled NullPointer at auth.js:84</span>' },
        { cmd: 'rm -rf /var/log/*', ok: false, out: '<span class="mg-term-err">⚠ تحذير: حذف الـ Logs يمسح دليل العطل!</span>' },
        { cmd: 'shutdown -h now', ok: false, out: '<span class="mg-term-err">⚠ إطفاء السيرفر سيقطع الخدمة عن كل العملاء!</span>' }
      ]
    },
    {
      prompt: 'الخطوة 2: العطل من تحديث v2.4.1 — ارجع للنسخة المستقرة v2.4.0:',
      opts: [
        { cmd: 'git checkout v2.4.0', ok: true, out: '<span class="mg-term-ok">HEAD is now at v2.4.0 (Stable Release)</span>' },
        { cmd: 'git reset --hard && rm -rf src', ok: false, out: '<span class="mg-term-err">⚠ خطأ: لا تحذف مجلد الكود!</span>' },
        { cmd: 'ping localhost', ok: false, out: '<span class="mg-term-dim">64 bytes from 127.0.0.1 (ما بيحل عطل النسخة)</span>' }
      ]
    },
    {
      prompt: 'الخطوة 3: أعد تشغيل خدمة الـ API لتعود الخدمة للعمل:',
      opts: [
        { cmd: 'systemctl restart technova-api', ok: true, out: '<span class="mg-term-ok">● technova-api.service — active (running) [HTTP 200 OK]</span>' },
        { cmd: 'chmod 000 /etc/nginx', ok: false, out: '<span class="mg-term-err">⚠ خطأ: هاد بيسحب كل الصلاحيات ويقفل السيرفر!</span>' },
        { cmd: 'exit', ok: false, out: '<span class="mg-term-err">⚠ الخدمة لسا متوقفة! أعد تشغيلها أولاً.</span>' }
      ]
    }
  ];

  let idx = 0;
  let mistakes = 0;
  const logs = [
    '<span class="mg-term-dim">Connected to root@technova-prod01 (Ubuntu 24.04 LTS)</span>',
    '<span class="mg-term-err">ALERT: HTTP 502 Bad Gateway — technova-api.service failed</span>'
  ];

  const render = (fb = '', fbCls = '') => {
    const st = stages[idx];
    const shuffled = st ? [...st.opts].sort((a, b) => a.cmd.length - b.cmd.length) : [];

    cardEl.innerHTML = `
      <div class="mg-head">
        <span class="mg-title">🗄️ إنعاش السيرفر — Linux Terminal</span>
        <span class="mg-badge">${badge}</span>
      </div>
      <div class="mg-term" id="mg-term-box">${logs.join('<br>')}</div>
      ${
        st
          ? `
            <div class="mg-sub">${st.prompt}</div>
            <div class="mg-btn-list">
              ${shuffled.map((o, i) => `<button type="button" class="mg-btn mono" data-i="${i}">$ ${o.cmd}</button>`).join('')}
            </div>
          `
          : ''
      }
      <div class="mg-feedback ${fbCls}">${fb}</div>
    `;

    const termBox = cardEl.querySelector('#mg-term-box');
    if (termBox) termBox.scrollTop = termBox.scrollHeight;

    cardEl.querySelectorAll('[data-i]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const chosen = shuffled[Number(btn.dataset.i)];
        logs.push(`<span class="mg-term-cmd">root@prod01:~# ${chosen.cmd}</span>`);
        logs.push(chosen.out);

        if (chosen.ok) {
          sfx('ok');
          idx++;
          if (idx >= stages.length) {
            onVisual('server', 'fixed');
            render('✅ السيرفر رجع Online والإنذار الأحمر طفى!', 'ok');
            setTimeout(() => onFinish({ ok: mistakes <= 1, mistakes }), 950);
          } else {
            render('✅ أمر صحيح — انتقل للخطوة التالية!', 'ok');
          }
        } else {
          mistakes++;
          sfx('wrong');
          render('❌ أمر خطأ — جرّب الأمر الآمن الصحيح.', 'err');
        }
      });
    });
  };

  render();
}

/* ---------------- 3. Phishing Inbox Filter ---------------- */
function runPhishingGame(cardEl, badge, day, sfx, onFinish) {
  const list = PHISHING_SETS[Math.floor((day - 1) / 2) % PHISHING_SETS.length];
  let idx = 0;
  let mistakes = 0;
  let locked = false;

  const render = (fb = '', fbCls = '') => {
    const m = list[idx];
    cardEl.innerHTML = `
      <div class="mg-head">
        <span class="mg-title">🛡️ فحص البريد (Phishing Filter)</span>
        <span class="mg-badge">${badge}</span>
      </div>
      <div class="mg-sub">رسالة ${idx + 1} من ${list.length}: افحص عنوان المُرسِل والرابط وحدّد إذا كانت آمنة أم تصيّد:</div>

      <div class="mg-mail">
        <div class="mg-mail-from">From: ${m.from}</div>
        <div class="mg-mail-subj">${m.subj}</div>
        <div class="mg-mail-body">${m.body}</div>
        ${m.link ? `<div class="mg-mail-link">🔗 ${m.link}</div>` : ''}
      </div>

      <div class="mg-btn-grid">
        <button type="button" class="mg-btn safe" id="mg-safe">✅ آمن (Sicher)</button>
        <button type="button" class="mg-btn danger" id="mg-phish">🚫 تصيّد (Phishing)</button>
      </div>
      <div class="mg-feedback ${fbCls}">${fb}</div>
    `;

    const handle = (markedPhish) => {
      if (locked) return;
      locked = true;
      const right = markedPhish === m.isPhishing;
      if (right) {
        sfx('ok');
      } else {
        mistakes++;
        sfx('wrong');
      }
      const fbEl = cardEl.querySelector('.mg-feedback');
      if (fbEl) {
        fbEl.className = `mg-feedback ${right ? 'ok' : 'err'}`;
        fbEl.textContent = `${right ? '✅ صح!' : '❌ غلط!'} ${m.why}`;
      }
      setTimeout(() => {
        idx++;
        locked = false;
        if (idx >= list.length) {
          onFinish({ ok: mistakes <= 1, mistakes });
        } else {
          render();
        }
      }, 1250);
    };

    cardEl.querySelector('#mg-safe')?.addEventListener('click', () => handle(false));
    cardEl.querySelector('#mg-phish')?.addEventListener('click', () => handle(true));
  };

  render();
}

/* ---------------- 4. Code Bug Hunter (C++ / JS) ---------------- */
function runCodeBugGame(cardEl, badge, seed, sfx, onFinish) {
  const puzzle = CODE_BUGS[Math.abs(seed) % CODE_BUGS.length];
  let foundLine = false;
  let mistakes = 0;

  const render = (fb = '', fbCls = '') => {
    cardEl.innerHTML = `
      <div class="mg-head">
        <span class="mg-title">💻 مصحّح الكود (${puzzle.lang} Debugger)</span>
        <span class="mg-badge">${badge}</span>
      </div>
      <div class="mg-sub">${foundLine ? 'ممتاز! اختر التصحيح الصحيح للسطر:' : puzzle.desc}</div>

      <div class="mg-box">
        ${puzzle.lines.map((line, i) => `
          <div class="mg-code-line ${foundLine && i === puzzle.bugIdx ? 'hit' : ''}" data-line="${i}">
            <span class="mg-ln">${i + 1}</span>
            <span>${line.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</span>
          </div>
        `).join('')}
      </div>

      ${
        foundLine
          ? `<div class="mg-btn-list">
              ${puzzle.fixes.map((f, i) => `<button type="button" class="mg-btn mono" data-fix="${i}">${f.txt}</button>`).join('')}
            </div>`
          : ''
      }
      <div class="mg-feedback ${fbCls}">${fb}</div>
    `;

    if (!foundLine) {
      cardEl.querySelectorAll('[data-line]').forEach((el) => {
        el.addEventListener('click', () => {
          const i = Number(el.dataset.line);
          if (i === puzzle.bugIdx) {
            foundLine = true;
            sfx('ok');
            render('✅ لقطت السطر الغلط! اختار التصحيح الصح:', 'ok');
          } else {
            mistakes++;
            el.classList.add('miss');
            sfx('wrong');
            render('❌ هاد السطر سليم — ركّز بباقي الأسطر.', 'err');
          }
        });
      });
    } else {
      cardEl.querySelectorAll('[data-fix]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const chosen = puzzle.fixes[Number(btn.dataset.fix)];
          if (chosen.ok) {
            sfx('ok');
            render(`✅ Build OK! ${puzzle.note}`, 'ok');
            setTimeout(() => onFinish({ ok: mistakes <= 1, mistakes }), 1050);
          } else {
            mistakes++;
            btn.classList.add('wrong');
            sfx('wrong');
            render('❌ لسا في خطأ بالكود — جرّب التصحيح الصح.', 'err');
          }
        });
      });
    }
  };

  render();
}

/* ---------------- 5. Herr Schneider Sprint Ticket Triage ---------------- */
function runManagerTicketsGame(cardEl, badge, sfx, onFinish) {
  const tickets = [
    { txt: '🔥 سيرفر الدفع متوقف عن كل العملاء (Production Down)', want: 'P1' },
    { txt: '🖨️ طابعة الطابق الثاني تحتاج حبر جديد', want: 'P2' },
    { txt: '🎨 اقتراح تغيير لون زر الصفحة الداخلية للون أغمق', want: 'P3' }
  ];
  let idx = 0;
  let mistakes = 0;
  let signed = false;

  const render = (fb = '', fbCls = '') => {
    const t = tickets[idx];
    cardEl.innerHTML = `
      <div class="mg-head">
        <span class="mg-title">📋 مراجعة التذاكر — Herr Schneider</span>
        <span class="mg-badge">${badge}</span>
      </div>
      ${
        t
          ? `
            <div class="mg-sub">حدّد أولوية التذكرة (${idx + 1}/${tickets.length}) لترتيب خطة الأسبوع:</div>
            <div class="mg-box" style="font-size:0.86rem; font-weight:700;">${t.txt}</div>
            <div class="mg-btn-tri">
              <button type="button" class="mg-btn danger" data-p="P1">🔴 P1 عاجل</button>
              <button type="button" class="mg-btn" data-p="P2">🟡 P2 عادي</button>
              <button type="button" class="mg-btn safe" data-p="P3">🟢 P3 لاحقاً</button>
            </div>
          `
          : `
            <div class="mg-box" style="text-align:center;">
              <div style="font-size:0.9rem; font-weight:800; color:#4ade80; margin-bottom:6px;">✅ تم ترتيب تذاكر الفريق بنجاح!</div>
              <div style="font-size:0.8rem; color:#cbd5e1;">Herr Schneider جاهز يوقّع لك حضور ومهام اليوم.</div>
            </div>
            <button type="button" class="mg-btn primary" id="mg-sign" ${signed ? 'disabled' : ''}>✍️ توقيع التقرير اليومي (Bestätigen)</button>
          `
      }
      <div class="mg-feedback ${fbCls}">${fb}</div>
    `;

    cardEl.querySelectorAll('[data-p]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.p === t.want) {
          sfx('ok');
          idx++;
          render('✅ ترتيب احترافي!', 'ok');
        } else {
          mistakes++;
          btn.classList.add('wrong');
          sfx('wrong');
          render('❌ فكّر بالأثر على العملاء: الأعطال الحرجة P1 والتجميل P3.', 'err');
        }
      });
    });

    cardEl.querySelector('#mg-sign')?.addEventListener('click', () => {
      signed = true;
      sfx('ok');
      render('✅ Herr Schneider: "Sehr gut gearbeitet!"', 'ok');
      setTimeout(() => onFinish({ ok: mistakes <= 1, mistakes }), 850);
    });
  };

  render();
}

/* ---------------- 6. Pair Matching (Protocols / German IT Terms) ---------------- */
function runPairMatchingGame({ cardEl, badge, title, sub, pairs, sfx, onFinish }) {
  const rightOrder = [...pairs].map((p, i) => ({ txt: p.right, id: i })).reverse();
  if (rightOrder.length === 3) {
    const tmp = rightOrder[0];
    rightOrder[0] = rightOrder[1];
    rightOrder[1] = tmp;
  }

  let selectedLeft = null;
  const matched = new Set();
  let mistakes = 0;

  const render = (fb = '', fbCls = '') => {
    cardEl.innerHTML = `
      <div class="mg-head">
        <span class="mg-title">${title}</span>
        <span class="mg-badge">${badge}</span>
      </div>
      <div class="mg-sub">${sub}</div>

      <div class="mg-btn-grid">
        <div class="mg-btn-list">
          ${pairs.map((p, i) => `
            <button type="button" class="mg-btn mono ${matched.has(i) ? 'matched' : selectedLeft === i ? 'selected' : ''}"
              data-l="${i}" ${matched.has(i) ? 'disabled' : ''}>${p.left}</button>
          `).join('')}
        </div>
        <div class="mg-btn-list">
          ${rightOrder.map((r) => `
            <button type="button" class="mg-btn ${matched.has(r.id) ? 'matched' : ''}"
              data-r="${r.id}" ${matched.has(r.id) ? 'disabled' : ''}>${r.txt}</button>
          `).join('')}
        </div>
      </div>
      <div class="mg-feedback ${fbCls}">${fb}</div>
    `;

    cardEl.querySelectorAll('[data-l]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedLeft = Number(btn.dataset.l);
        render('الآن اختر المعنى المطابق من العمود المقابل ⬅', '');
      });
    });

    cardEl.querySelectorAll('[data-r]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (selectedLeft === null) {
          render('اضغط على عنصر من العمود الأول أولاً!', '');
          return;
        }
        const rid = Number(btn.dataset.r);
        if (rid === selectedLeft) {
          matched.add(rid);
          selectedLeft = null;
          sfx('ok');
          if (matched.size >= pairs.length) {
            render('✅ ممتاز! ربطت الكل بشكل صحيح!', 'ok');
            setTimeout(() => onFinish({ ok: mistakes <= 1, mistakes }), 850);
          } else {
            render('✅ ربط صحيح! كمّل الباقي.', 'ok');
          }
        } else {
          mistakes++;
          selectedLeft = null;
          sfx('wrong');
          render('❌ مش مطابقين — جرّب مرة تانية.', 'err');
        }
      });
    });
  };

  render();
}
