import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { germanEconomySystem } from './GermanEconomySystem.js';
import { innerLifeSystem } from './InnerLifeSystem.js';
import { isFeatureEnabled } from '../core/FeatureFlags.js';
import { getSharedAudioContext, resumeSharedAudioContext } from './AudioAndPhone.js';

/* ============================================================================
 * MailboxSystem.js
 * Interactive German Briefkasten (Building Nr. 14 at -16.8, 5.4):
 *  - Official bills: Warmmiete, Stadtwerke Strom/WLAN, ARD ZDF GEZ
 *  - Mahnung late notices: 1. Mahnung, 2. Mahnung, Vermieter Abmahnung
 *  - Sparkasse monthly account statements
 *  - Living world flavor letters: Herr Becker welcome note, EDEKA weekend flyer
 *  - Crisp Arabic RTL Letter Viewer modal with authentic DIN-5008 letterhead
 *  - Direct actions: Pay via SEPA Überweisung, Save to Bills, Archive
 * ============================================================================ */

let activeLetterModal = null;

function getMailAudioCtx() {
  try {
    return resumeSharedAudioContext?.() || getSharedAudioContext?.() || null;
  } catch {
    return null;
  }
}

function playPaperSfx(type) {
  const ctx = getMailAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  try {
    if (type === 'tear') {
      const len = Math.floor(ctx.sampleRate * 0.24);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const flt = ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(2100, now);
      flt.frequency.exponentialRampToValueAtTime(3600, now + 0.22);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.09, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      src.connect(flt).connect(g).connect(ctx.destination);
      src.start(now);
    } else if (type === 'stamp') {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(540, now);
      o.frequency.exponentialRampToValueAtTime(120, now + 0.16);
      g.gain.setValueAtTime(0.12, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      o.connect(g).connect(ctx.destination);
      o.start(now);
      o.stop(now + 0.2);
    }
  } catch {
    // Ignore audio errors
  }
}

function injectMailboxStyles() {
  if (document.getElementById('azubi-mailbox-system-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-mailbox-system-styles';
  s.textContent = `
    @keyframes mb-pulse-glow {
      0%, 100% { box-shadow: 0 0 10px rgba(251, 191, 36, 0.45), 0 0 20px rgba(251, 191, 36, 0.25); }
      50% { box-shadow: 0 0 22px rgba(251, 191, 36, 0.85), 0 0 36px rgba(251, 191, 36, 0.5); }
    }
    .mb-indicator-pulse {
      animation: mb-pulse-glow 1.8s infinite ease-in-out;
      border-color: #fbbf24 !important;
    }

    .mb-modal-backdrop {
      position: fixed; inset: 0; z-index: 9750;
      background: rgba(2, 6, 23, 0.86);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      display: flex; align-items: center; justify-content: center;
      padding: 12px;
      pointer-events: auto !important;
      user-select: none; -webkit-user-select: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .mb-modal-backdrop * { box-sizing: border-box; }

    .mb-shell {
      width: min(580px, 96vw);
      max-height: 92dvh;
      display: flex; flex-direction: column;
      background: linear-gradient(155deg, #0b1324 0%, #15223c 100%);
      border: 1.5px solid rgba(251, 191, 36, 0.55);
      border-radius: 20px;
      overflow: hidden;
      box-shadow: 0 26px 70px rgba(0, 0, 0, 0.85);
    }
    .mb-topbar {
      display: flex; justify-content: space-between; align-items: center;
      padding: 11px 16px;
      background: #060b16;
      border-bottom: 1px solid rgba(148, 163, 184, 0.22);
    }
    .mb-content-list {
      padding: 12px 14px;
      overflow-y: auto;
      flex: 1;
      display: flex; flex-direction: column; gap: 10px;
    }

    /* Deutsche Post Envelope */
    .mb-env-card {
      background: linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%);
      color: #0f172a;
      border: 2px solid #cbd5e1;
      border-radius: 14px;
      padding: 12px 14px;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.3);
      transition: transform 0.15s ease, border-color 0.15s ease;
    }
    .mb-env-card.unread {
      border-color: #f59e0b;
      box-shadow: 0 6px 20px rgba(245, 158, 11, 0.25);
    }
    .mb-env-card.archived {
      opacity: 0.65;
      background: #1e293b;
      color: #94a3b8;
      border-color: #334155;
    }

    .mb-postage-stamp {
      display: inline-flex; flex-direction: column; align-items: center; justify-content: center;
      padding: 3px 7px;
      border: 1.5px dashed rgba(255, 255, 255, 0.88);
      border-radius: 5px;
      color: #ffffff;
      font-size: 0.58rem;
      font-weight: 900;
      line-height: 1.15;
      direction: ltr;
      text-align: center;
    }

    /* Official DIN-5008 German Paper Letter */
    .mb-din-letter {
      background: #fffefb;
      color: #0f172a;
      border: 2px solid #94a3b8;
      border-radius: 12px;
      padding: 16px;
      box-shadow: 0 8px 24px rgba(0,0,0,0.22);
    }
    .mb-din-head {
      border-bottom: 2px solid #1e3a8a;
      padding-bottom: 8px;
      margin-bottom: 10px;
      display: flex; justify-content: space-between; align-items: flex-start;
      direction: ltr;
    }
    .mb-din-sender {
      font-size: 0.76rem;
      font-weight: 900;
      color: #1e3a8a;
    }
    .mb-din-subsender {
      font-size: 0.68rem;
      color: #475569;
    }
    .mb-din-recipient {
      background: #f1f5f9;
      padding: 6px 9px;
      border-radius: 6px;
      font-size: 0.68rem;
      color: #334155;
      margin-bottom: 10px;
      direction: ltr;
    }
    .mb-bill-badge {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 4px 10px;
      border-radius: 8px;
      font-size: 0.74rem;
      font-weight: 800;
    }
    .mb-action-row {
      display: flex; gap: 8px; margin-top: 12px; flex-wrap: wrap;
    }
    .mb-act-btn {
      flex: 1; min-width: 120px;
      padding: 9px 12px;
      border-radius: 9px;
      border: none;
      font-weight: 800;
      font-size: 0.77rem;
      cursor: pointer;
      touch-action: manipulation;
      text-align: center;
      transition: opacity 0.15s ease;
    }
    .mb-act-btn:disabled { opacity: 0.5; cursor: default; }
    .mb-act-sepa {
      background: linear-gradient(135deg, #16a34a, #15803d);
      color: #ffffff;
    }
    .mb-act-save {
      background: linear-gradient(135deg, #0284c7, #0369a1);
      color: #ffffff;
    }
    .mb-act-archive {
      background: #334155;
      color: #cbd5e1;
    }
  `;
  document.head.appendChild(s);
}

class MailboxSystem {
  constructor() {
    this._bound = false;
    this._bindEvents();
  }

  _bindEvents() {
    if (this._bound) return;
    this._bound = true;

    eventBus.on('time:newDay', (payload) => {
      const { day } = payload || {};
      this._onNewDay(day);
    });
  }

  _onNewDay(day) {
    const unread = this.getUnreadCount();
    if (unread > 0) {
      eventBus.emit(
        'ui:toast',
        `📬 بريد جديد في صندوق Lindenstraße 14: لديك ${unread} رسالة/فاتورة بانتظارك!`
      );
    }
  }

  _ensureState() {
    germanEconomySystem.ensure();
    const eco = gameState.state.economy;
    if (!Array.isArray(eco.mailbox)) eco.mailbox = [];
    return eco.mailbox;
  }

  ensure() {
    return this._ensureState();
  }

  getAllLetters() {
    const curDay = Number(gameState.state.time?.day) || 1;
    const playerName = gameState.state.player?.name || 'Azubi';
    const letters = [];

    // 1. Welcome Letter from Herr Becker (Always present from Day 1)
    letters.push({
      id: 'letter_welcome_becker',
      category: 'flavor',
      senderDe: 'Hausgemeinschaft Lindenstraße 14 · Herr Becker',
      subjectDe: 'Willkommen im Haus & Hausordnung (Ruhezeit)',
      subjectAr: 'رسالة ترحيب من الجيران وقواعد السكن (Ruhezeit)',
      stampColor: '#1d4ed8',
      icon: '🏠',
      unlockDay: 1,
      bodyAr: `أهلاً بك في البناية رقم 14 بشارع Lindenstraße! بصفتي ممثل سكان البناية، يسعدنا وجودك معنا في الـ WG.
يرجى الانتباه لنقطتين أساسيتين في الحياة الألمانية:
1. ساعات الهدوء (Ruhezeit): من الساعة 22:00 ليلاً حتى 07:00 صباحاً يُمنع إحداث أي ضجة أو تشغيل أجهزة عالية الصوت حتى نحافظ على راحة الجميع.
2. فرز النفايات (Mülltrennung): نرجو الالتزام بفرز البلاستيك (Gelber Sack) والورق وبقية النفايات بدقة.
نتمنى لك تدريباً مهنياً موفقاً ومسيرة ممتازة!`,
      isBill: false
    });

    // 2. Letters for Active & Historical Bills
    const bills = germanEconomySystem.getBills();
    bills.forEach((bill) => {
      const isPaid = bill.status === 'paid';
      const isOverdue = bill.mahnstufe > 0;
      const totalDue = bill.amount + (bill.lateFee || 0);

      // Main Bill Letter
      let stampColor = '#0f766e';
      if (bill.category === 'rent') stampColor = '#1e3a8a';
      else if (bill.category === 'gez') stampColor = '#dc2626';
      else if (bill.category === 'ticket') stampColor = '#7c3aed';

      letters.push({
        id: `letter_${bill.id}`,
        billId: bill.id,
        category: 'bill',
        senderDe: bill.senderDe,
        subjectDe: bill.titleDe,
        subjectAr: bill.titleAr,
        stampColor,
        icon: bill.category === 'rent' ? '🏠' : bill.category === 'gez' ? '📺' : bill.category === 'ticket' ? '🎫' : bill.category === 'legacy' ? '📌' : '⚡',
        unlockDay: bill.issuedDay,
        amount: bill.amount,
        lateFee: bill.lateFee,
        totalDue,
        dueDay: bill.dueDay,
        isBill: true,
        billStatus: bill.status,
        bodyAr: this._getBillExplanation(bill)
      });

      // Escalation Mahnung Letters
      if (bill.mahnstufe >= 1) {
        letters.push({
          id: `letter_mahnung1_${bill.id}`,
          billId: bill.id,
          category: 'mahnung',
          senderDe: bill.senderDe + ' — Mahnwesen',
          subjectDe: `1. Mahnung: Zahlungserinnerung für ${bill.titleDe}`,
          subjectAr: `إنذار تأخير (1. Mahnung) مع غرامة 5,00 €`,
          stampColor: '#ea580c',
          icon: '⚠️',
          unlockDay: bill.dueDay + 1,
          amount: bill.amount,
          lateFee: bill.lateFee,
          totalDue,
          dueDay: bill.dueDay,
          isBill: true,
          billStatus: bill.status,
          bodyAr: `تنبيه سداد رسمي: فاتورة ${bill.titleAr} تجاوزت موعد الاستحقاق (يوم ${bill.dueDay}).
أُضيفت غرامة تأخير قدرها 5,00 € وتأثر تقييم SCHUFA الخاص بك سلباً (-5 نقاط).
يرجى المبادرة بالسداد الفوري عبر SEPA لتجنب التحويل إلى 2. Mahnung والرسوم الإضافية.`
        });
      }

      if (bill.mahnstufe >= 2) {
        letters.push({
          id: `letter_mahnung2_${bill.id}`,
          billId: bill.id,
          category: 'mahnung',
          senderDe: bill.senderDe + ' — Rechtsabteilung',
          subjectDe: `2. Mahnung: Letzte Zahlungsaufforderung`,
          subjectAr: `إنذار أخير شديد اللهجة (2. Mahnung) مع غرامة 15,00 €`,
          stampColor: '#dc2626',
          icon: '🚨',
          unlockDay: bill.dueDay + 3,
          amount: bill.amount,
          lateFee: bill.lateFee,
          totalDue,
          dueDay: bill.dueDay,
          isBill: true,
          billStatus: bill.status,
          bodyAr: `تحذير نهائي صارم: لم يتم استلام مستحقات ${bill.titleAr}!
تمت مضاعفة الغرامة إلى 15,00 € وتسجيل قيد سلبي شديد لدى وكالة الائتمان SCHUFA (-8 نقاط).
في حال عدم السداد الفوري، سيتم تحويل الملف إلى مكتب تحصيل الديون (Inkasso) مع تحميلك كامل المصاريف القانونية.`
        });
      }

      if (bill.mahnstufe >= 3 && bill.category === 'rent') {
        letters.push({
          id: `letter_abmahnung_${bill.id}`,
          billId: bill.id,
          category: 'abmahnung',
          senderDe: 'Hausverwaltung Lindenstraße 14 — Vermieter',
          subjectDe: `Abmahnung wegen Mietrückstands (Fristlose Kündigung droht)`,
          subjectAr: `إنذار رسمي خطير من المؤجر (Abmahnung vom Vermieter)`,
          stampColor: '#7f1d1d',
          icon: '⛔',
          unlockDay: bill.dueDay + 5,
          amount: bill.amount,
          lateFee: bill.lateFee,
          totalDue,
          dueDay: bill.dueDay,
          isBill: true,
          billStatus: bill.status,
          bodyAr: `إنذار رسمي نهائي (Abmahnung): لم يتم تسديد إيجار الشقة (Warmmiete)!
بموجب القانون الإيجاري الألماني (BGB § 543)، يحق للمؤجر فسخ عقد الإيجار فوراً (Fristlose Kündigung) والإخلاء في حال استمرار التخلف عن دفع الإيجار.
تم فرض عقوبة SCHUFA قاسية (-15 نقطة) وانهيار سمعة السكن. سدّد الإيجار فوراً من تطبيق Sparkasse!`
        });
      }
    });

    // 3. EDEKA Weekend Offers Flyer
    if (curDay >= 3) {
      letters.push({
        id: 'letter_edeka_flyer',
        category: 'flavor',
        senderDe: 'EDEKA Markt Lindenstraße',
        subjectDe: 'Wochenangebote & Frische-Gutschein (-2,00 €)',
        subjectAr: 'عروض EDEKA الأسبوعية وقسيمة خصم 2,00 €',
        stampColor: '#eab308',
        icon: '🛒',
        unlockDay: 3,
        bodyAr: `عروض التوفير الأسبوعية لدى سوبرماركت EDEKA!
استمتع بخصومات على الخضار والفواكه ومستلزمات الطبخ لشقتك.
تذكير مهم: سوبرماركت EDEKA مغلق يوم الأحد تطبيقاً لقانون إغلاق المحلات (Sonntagsruhe)، لذا احرص على التسوق قبل مساء السبت!`,
        isBill: false,
        couponValue: 2.00
      });
    }

    // 4. Sparkasse Welcome & Girokonto Overview
    letters.push({
      id: 'letter_sparkasse_welcome',
      category: 'flavor',
      senderDe: 'Berliner Sparkasse — Filiale Alexanderplatz',
      subjectDe: 'Ihr Girokonto & SCHUFA-Bonitätsauskunft',
      subjectAr: 'كشف الحساب البنكي الأولي ومعلومات تصنيف SCHUFA',
      stampColor: '#dc2626',
      icon: '🏦',
      unlockDay: 1,
      bodyAr: `أهلاً بك لدى Berliner Sparkasse!
تم تفعيل حسابك الجاري (Girokonto) بنجاح برقم آيبان ألماني DE89 1005 0000 1234 5678 00.
نصائح بنكية:
- سداد الفواتير والإيجار في مواعيدها يحافظ على تصنيف SCHUFA مرتفعاً ويمنحك تسهيلات مستقبلية.
- يمكنك استخدام خاصية التحويل الفوري SEPA Überweisung من تطبيق هاتفك لتسديد أي التزام بضغطة واحدة.`,
      isBill: false
    });

    // Filter by unlockDay
    return letters.filter((l) => curDay >= (l.unlockDay || 1));
  }

  _getBillExplanation(bill) {
    if (bill.category === 'rent') {
      return `فاتورة إيجار الشقة الشهري (Warmmiete) متضمنة تكاليف التدفئة والخدمات العامة للبناية.
يجب تحويل الإيجار إلى المؤجر في الأيام الأولى من كل شهر لتجنب إنذارات التأخير (Mahnungen) وحماية عقد السكن.`;
    }
    if (bill.category === 'strom') {
      return `فاتورة الكهرباء والإنترنت السريع المنزلي (DSL / Glasfaser).
الاستهلاك الاقتصادي يمنحك رصيداً مسترجعاً (Guthaben) في نهاية العام، بينما التأخر يترتب عليه غرامات وقطع للخدمة.`;
    }
    if (bill.category === 'gez') {
      return `رسوم البث العام الإذاعي والتلفزيوني الإلزامية في ألمانيا (ARD, ZDF, Deutschlandradio).
الرسم 18,36 € شهرياً لكل شقة ككل، وبما أنك تسكن في سكن مشترك (WG) يمكنك مشاركة الحساب أو دفعه لحماية سجلك الضريبي.`;
    }
    if (bill.category === 'ticket') {
      return `اشتراك تذكرة المواصلات الشهرية في عموم ألمانيا (Deutschlandticket — 49,00 €).
تتيح لك ركوب الباصات وقطارات الـ U-Bahn و S-Bahn و Regionalbahn طوال الفترة بدون تذاكر منفصلة.`;
    }
    if (bill.category === 'legacy') {
      return `فواتير متأخرة تم ترحيلها تلقائياً من حفظ سابق إلى نظام Sparkasse SEPA لمنع فقدانها أو خصمها مرتين.`;
    }
    return `فاتورة دورية مستحقة للسداد عبر التحويل البنكي SEPA.`;
  }

  getUnreadCount() {
    const list = this._ensureState();
    const readSet = new Set(list);
    const available = this.getAllLetters();
    return available.filter((l) => !readSet.has(l.id)).length;
  }

  markAsRead(letterId) {
    const list = this._ensureState();
    if (!list.includes(letterId)) {
      list.push(letterId);
    }
    eventBus.emit('mailbox:changed');
    eventBus.emit('hud:refresh');
  }

  closeModal() {
    if (activeLetterModal) {
      activeLetterModal.remove();
      activeLetterModal = null;
    }
  }

  _bindNavClose() {
    if (this._navCloseBound) return;
    this._navCloseBound = true;
    eventBus.on('ui:navigate', () => this.closeModal());
  }

  openLetterViewerModal() {
    this._bindNavClose();
    this.closeModal();
    injectMailboxStyles();

    const backdrop = document.createElement('div');
    backdrop.className = 'mb-modal-backdrop';
    backdrop.addEventListener('pointerdown', (e) => e.stopPropagation());
    backdrop.addEventListener('pointermove', (e) => e.stopPropagation());
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) this.closeModal();
    });

    const shell = document.createElement('div');
    shell.className = 'mb-shell';
    shell.dir = 'rtl';
    backdrop.appendChild(shell);
    document.body.appendChild(backdrop);
    activeLetterModal = backdrop;

    let selectedLetterId = null;

    const render = () => {
      const readList = this._ensureState();
      const readSet = new Set(readList);
      const allLetters = this.getAllLetters();
      const playerName = gameState.state.player?.name || 'Azubi';
      const pMoney = Number(gameState.state.player?.money || 0);

      if (selectedLetterId) {
        const letter = allLetters.find((l) => l.id === selectedLetterId);
        if (!letter) {
          selectedLetterId = null;
          render();
          return;
        }

        const isRead = readSet.has(letter.id);
        const relatedBill = letter.billId
          ? germanEconomySystem.getBills().find((b) => b.id === letter.billId)
          : null;
        const isPaid = relatedBill ? relatedBill.status === 'paid' : false;
        const totalAmount = relatedBill ? relatedBill.amount + (relatedBill.lateFee || 0) : letter.amount;

        shell.innerHTML = `
          <div class="mb-topbar">
            <div>
              <strong style="color:#fde047; font-size:0.92rem;">✉️ ${letter.subjectAr}</strong>
              <div style="font-size:0.67rem; color:#94a3b8;" dir="ltr">${letter.senderDe}</div>
            </div>
            <button type="button" id="mb-back-btn" style="background:#1e293b; color:#e2e8f0; border:1px solid #475569; border-radius:8px; padding:4px 10px; font-weight:800; cursor:pointer;">← العودة للصندوق</button>
          </div>
          <div class="mb-content-list">
            <div class="mb-din-letter">
              <div class="mb-din-head">
                <div>
                  <div class="mb-din-sender">${letter.senderDe}</div>
                  <div class="mb-din-subsender">${letter.subjectDe}</div>
                </div>
                <span class="mb-postage-stamp" style="background:${letter.stampColor};">
                  DEUTSCHE POST<br>0,85 €
                </span>
              </div>

              <div class="mb-din-recipient">
                <strong>Empfänger:</strong> ${String(playerName ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')} · Lindenstraße 14 · 10115 Berlin (WG 2. OG)
              </div>

              ${(() => {
                const useInnerLife = isFeatureEnabled('innerLifeSystem');
                const escapeLetterHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                const decodedSub = useInnerLife
                  ? innerLifeSystem.applyLanguageFilterWithMeta(letter.subjectAr)
                  : { text: letter.subjectAr, html: escapeLetterHtml(letter.subjectAr), totalFound: 0, decodedTerms: [], proficiency: 1, tier: null };
                const decodedBody = useInnerLife
                  ? innerLifeSystem.applyLanguageFilterWithMeta(letter.bodyAr)
                  : { text: letter.bodyAr, html: escapeLetterHtml(letter.bodyAr), totalFound: 0, decodedTerms: [], proficiency: 1, tier: null };
                const totalTerms = decodedSub.totalFound + decodedBody.totalFound;
                const unlockedTerms = decodedSub.decodedTerms.length + decodedBody.decodedTerms.length;
                const tierInfo = useInnerLife ? (decodedBody.tier || innerLifeSystem.getLanguageTierLabel()) : null;
                const pct = Math.round((Number(decodedBody.proficiency) || 0) * 100);
                const barHtml = tierInfo ? `
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; background:#f1f5f9; border:1px solid #cbd5e1; border-radius:7px; padding:4px 8px; margin-bottom:8px; font-size:0.63rem; color:#334155;">
                    <span>🗣️ فهم الألمانية: <strong style="color:${tierInfo.color === '#f87171' ? '#b91c1c' : tierInfo.color === '#fbbf24' ? '#b45309' : '#15803d'};">${tierInfo.code} (${pct}%)</strong>${tierInfo.isUniversity ? ' · <strong style="color:#1d4ed8;">🏛️ تسريع الجامعة نشط</strong>' : ''}</span>
                    ${totalTerms > 0 ? `<span style="font-weight:800; color:#0f766e;">✓ ${unlockedTerms}/${totalTerms} مصطلحات مفهومة</span>` : ''}
                  </div>
                ` : '';
                return `
                  ${barHtml}
                  <div style="font-size:0.86rem; font-weight:900; margin-bottom:6px; color:#1e293b;">
                    ${letter.icon} ${decodedSub.html}
                  </div>
                  <div style="font-size:0.77rem; color:#334155; line-height:1.68; white-space:pre-line; margin-bottom:12px;">
                    ${decodedBody.html}
                  </div>
                `;
              })()}

              ${
                letter.isBill
                  ? `
                <div style="background:#f8fafc; border:1.5px solid ${isPaid ? '#22c55e' : letter.lateFee > 0 ? '#ef4444' : '#38bdf8'}; border-radius:10px; padding:10px; margin-bottom:12px;">
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                    <div>
                      <div style="font-size:0.68rem; color:#64748b;">المبلغ الإجمالي المستحق:</div>
                      <div style="font-size:1.15rem; font-weight:900; color:${isPaid ? '#16a34a' : '#0f172a'};">${Number(totalAmount || 0).toFixed(2)} €</div>
                      ${letter.lateFee > 0 ? `<div style="font-size:0.66rem; color:#ef4444; font-weight:800;">(يتضمن ${Number(letter.lateFee || 0).toFixed(2)} € غرامة تأخير Mahngebühr)</div>` : ''}
                    </div>
                    <div style="text-align:left;">
                      <div style="font-size:0.68rem; color:#64748b;">تاريخ الاستحقاق:</div>
                      <div style="font-size:0.85rem; font-weight:800; color:#1e293b;">يوم ${letter.dueDay}</div>
                      <span class="mb-bill-badge" style="background:${isPaid ? '#dcfce7; color:#15803d;' : '#fee2e2; color:#b91c1c;'} margin-top:3px;">
                        ${isPaid ? '✓ مسددة بالكامل' : letter.lateFee > 0 ? '⚠️ متأخرة (Mahnung)' : 'بانتظار السداد'}
                      </span>
                    </div>
                  </div>
                </div>
              `
                  : ''
              }

              <div class="mb-action-row">
                ${
                  letter.isBill && !isPaid
                    ? `
                  <button type="button" class="mb-act-btn mb-act-sepa" id="mb-pay-now-btn">
                    💳 دفع الآن عبر SEPA (${Number(totalAmount || 0).toFixed(2)} €)
                  </button>
                  <button type="button" class="mb-act-btn mb-act-save" id="mb-save-bill-btn">
                    📥 حفظ في فواتير Sparkasse
                  </button>
                `
                    : ''
                }
                <button type="button" class="mb-act-btn mb-act-archive" id="mb-archive-btn">
                  ${isRead ? '✓ مؤرشفة' : '📁 أرشفة وقراءة'}
                </button>
              </div>
            </div>
          </div>
        `;

        shell.querySelector('#mb-back-btn')?.addEventListener('click', () => {
          selectedLetterId = null;
          render();
        });

        shell.querySelector('#mb-pay-now-btn')?.addEventListener('click', () => {
          if (!letter.billId) return;
          const res = germanEconomySystem.payBill(letter.billId);
          eventBus.emit('ui:toast', res.msg);
          if (res.ok) {
            playPaperSfx('stamp');
            this.markAsRead(letter.id);
            render();
          }
        });

        shell.querySelector('#mb-save-bill-btn')?.addEventListener('click', () => {
          this.markAsRead(letter.id);
          playPaperSfx('stamp');
          eventBus.emit('ui:toast', '✓ تم تأشير الفاتورة كمقروءة — جاهزة للسداد في Sparkasse');
          selectedLetterId = null;
          render();
        });

        shell.querySelector('#mb-archive-btn')?.addEventListener('click', () => {
          const alreadyRead = readSet.has(letter.id);
          this.markAsRead(letter.id);
          playPaperSfx('stamp');
          if (letter.couponValue > 0 && !alreadyRead) {
            const meta = (gameState.state.meta = gameState.state.meta || {});
            meta.edekaCouponValue = Math.max(Number(meta.edekaCouponValue) || 0, Number(letter.couponValue) || 2);
            eventBus.emit('ui:toast', `🎟️ تم حفظ قسيمة خصم EDEKA (${Number(letter.couponValue).toFixed(2).replace('.', ',')} €) لعملية التسوق القادمة!`);
          } else {
            eventBus.emit('ui:toast', '📁 تم أرشفة الرسالة بنجاح.');
          }
          selectedLetterId = null;
          render();
        });

        return;
      }

      // Mailbox Letters List
      const lettersHtml = allLetters
        .slice()
        .reverse()
        .map((l) => {
          const isRead = readSet.has(l.id);
          const relatedBill = l.billId
            ? germanEconomySystem.getBills().find((b) => b.id === l.billId)
            : null;
          const isPaid = relatedBill ? relatedBill.status === 'paid' : false;

          return `
            <div class="mb-env-card ${!isRead ? 'unread' : 'archived'}" data-open-letter="${l.id}" style="cursor:pointer;">
              <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                <div style="flex:1;">
                  <div style="display:flex; align-items:center; gap:6px;">
                    <span style="font-size:1.1rem;">${l.icon}</span>
                    <strong style="font-size:0.84rem; color:${!isRead ? '#0f172a' : '#cbd5e1'};">${l.subjectAr}</strong>
                    ${!isRead ? '<span style="background:#ef4444; color:#fff; font-size:0.6rem; font-weight:900; padding:1px 6px; border-radius:999px;">جديد</span>' : ''}
                  </div>
                  <div style="font-size:0.68rem; color:#64748b; margin-top:3px;" dir="ltr">${l.senderDe}</div>
                  ${
                    l.isBill
                      ? `<div style="font-size:0.73rem; font-weight:800; color:${isPaid ? '#16a34a' : '#dc2626'}; margin-top:4px;">
                          ${isPaid ? '✓ مسددة' : `المطلوب: ${Number(l?.totalDue ?? l?.amount ?? 0).toFixed(2)} € (استحقاق: يوم ${l.dueDay})`}
                        </div>`
                      : ''
                  }
                </div>
                <span class="mb-postage-stamp" style="background:${l.stampColor};">
                  DEUTSCHE POST<br>0,85 €
                </span>
              </div>
              <div style="margin-top:8px; display:flex; justify-content:flex-end;">
                <button type="button" style="border:none; background:transparent; color:#0284c7; font-weight:800; font-size:0.75rem; cursor:pointer;">
                  ✉️ فتح الظرف وقراءة المستند ←
                </button>
              </div>
            </div>
          `;
        })
        .join('');

      shell.innerHTML = `
        <div class="mb-topbar">
          <div>
            <strong style="font-size:0.92rem; color:#fde047;">📬 صندوق بريد البناية 14 (Briefkasten)</strong>
            <div style="font-size:0.68rem; color:#94a3b8;">Lindenstraße 14 · ${timeSystem.getFormattedDate()}</div>
          </div>
          <button type="button" id="mb-close-btn" style="background:rgba(239,68,68,0.22); color:#fecaca; border:1px solid rgba(239,68,68,0.48); border-radius:8px; padding:4px 10px; font-weight:800; cursor:pointer;">✕ إغلاق</button>
        </div>
        <div class="mb-content-list">
          ${lettersHtml || '<div style="text-align:center; color:#94a3b8; padding:32px;">صندوق البريد فارغ حالياً — لا توجد رسائل جديدة اليوم!</div>'}
        </div>
      `;

      shell.querySelector('#mb-close-btn')?.addEventListener('click', () => this.closeModal());

      shell.querySelectorAll('[data-open-letter]').forEach((el) => {
        el.addEventListener('click', () => {
          selectedLetterId = el.dataset.openLetter;
          playPaperSfx('tear');
          render();
        });
      });
    };

    render();
  }
}

export const mailboxSystem = new MailboxSystem();
