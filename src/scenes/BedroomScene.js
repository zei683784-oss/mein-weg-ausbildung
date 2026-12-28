import * as THREE from 'three';
import { LightingRig } from './LightingRig.js';
import { ApartmentModule } from '../apartment/ApartmentModule.js';
import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { i18n } from '../systems/I18nSystem.js';
import { eventBus } from '../core/EventBus.js';
import { audioAndPhone } from '../systems/AudioAndPhone.js';
import { launchDoorCommute, destroyDoorCommute } from '../commute/WorkdayModule.js';
import { launchStairwell, destroyStairwell } from '../commute/StairwellScene.js';
import { FPSHandsModule } from '../player/FPSHandsModule.js';
import { addFridgeMeals, addPfandBottles, getFridgeMeals, closeLifeEconomyModals } from '../systems/LifeEconomyModule.js';
import { germanEconomySystem } from '../systems/GermanEconomySystem.js';
import { ausbildungSystem } from '../systems/AusbildungSystem.js';
import { openLaptopHubModal, closeLaptopHubModal } from '../systems/LaptopHubModule.js';
import { HeldItemRig, ApartmentPropsManager } from '../systems/HeldItemAndPropsModule.js';
import { Fridge3DController } from '../apartment/Fridge3DController.js';
import { openKitchenCook3D, closeKitchenCook3D } from '../systems/KitchenCook3DMode.js';
import { applyVisualUpgrade } from '../systems/VisualUpgradePipeline.js';
import { pickCrosshairTarget, createCrosshairHUD } from '../systems/CrosshairAimSystem.js';
import { innerLifeSystem } from '../systems/InnerLifeSystem.js';
import { worldMemorySystem } from '../systems/WorldMemorySystem.js';
import { npcLifeLoopSystem, UNMARKED_CRISES } from '../systems/NPCLifeLoopSystem.js';
import { opportunityWindowSystem } from '../systems/OpportunityWindowSystem.js';
import { seasonAndCalendarSystem } from '../systems/SeasonAndCalendarSystem.js';
import { dynamicEconomyPulseSystem } from '../systems/DynamicEconomyPulseSystem.js';
import { careerPathSystem, CAREER_PATHS } from '../systems/CareerPathSystem.js';
import { lifeCompassSystem } from '../systems/LifeCompassSystem.js';
import { mailboxSystem } from '../systems/MailboxSystem.js';
import { isFeatureEnabled } from '../core/FeatureFlags.js';
import { isFullScreenUIOverlayOpen } from '../systems/SmartThermalOptimizer.js';

function _safeEscapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function _roundEur(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

function _fmtEur(val, showPlus = false) {
  const n = _roundEur(val);
  const abs = Math.abs(n).toFixed(2).replace(/\.00$/, '');
  if (n > 0) return `${showPlus ? '+' : ''}${abs} €`;
  if (n < 0) return `-${abs} €`;
  return `0 €`;
}

/**
 * Pure, testable itemized Euro breakdown for the End-of-Day card.
 * Categorizes recorded transactions for `day` strictly in Euros (€)
 * and calculates progress toward unpaid weekly/cycle rent & bills.
 */
export function buildDailyBreakdown(day = 1) {
  const safeDay = Math.max(1, Math.floor(Number(day) || 1));
  const txs = Array.isArray(gameState.state?.career?.transactions)
    ? gameState.state.career.transactions
    : [];

  let ausbildung = 0;
  let repairs = 0;
  let deliveries = 0;
  let bonus = 0;
  let expenses = 0;

  for (let i = 0; i < txs.length; i++) {
    const tx = txs[i];
    if (!tx || Number(tx.day) !== safeDay) continue;
    const amt = Number(tx.amount) || 0;
    const title = String(tx.title || '').toLowerCase();
    if (amt < 0) {
      expenses += amt;
      continue;
    }
    if (amt === 0) continue;

    if (title.includes('liefer') || title.includes('delivery') || title.includes('توصيل') || title.includes('trinkgeld')) {
      deliveries += amt;
    } else if (title.includes('reparatur') || title.includes('مهمة it') || title.includes('إصلاح') || title.includes('pc') || title.includes('patch') || title.includes('server')) {
      repairs += amt;
    } else if (title.includes('مكافأة') || title.includes('bonus') || title.includes('علاوة') || title.includes('freelance') || title.includes('مشروع')) {
      bonus += amt;
    } else {
      ausbildung += amt;
    }
  }

  const totalEarned = _roundEur(ausbildung + repairs + deliveries + bonus);
  expenses = _roundEur(expenses);
  const net = _roundEur(totalEarned + expenses);
  const balance = _roundEur(gameState.state?.player?.money || 0);

  let activeBills = [];
  try {
    activeBills = germanEconomySystem.getActiveBills?.() || [];
  } catch {
    activeBills = [];
  }

  const unpaidBillsTotal = activeBills.length > 0
    ? _roundEur(activeBills.reduce((sum, b) => sum + (Number(b?.amount) || 0) + (Number(b?.lateFee) || 0), 0))
    : 493.36; // Base Warmmiete 420 + Strom 55 + GEZ 18.36 fallback

  const earliestDueDay = activeBills.length > 0
    ? Math.min(...activeBills.map((b) => Number(b?.dueDay) || safeDay + 3))
    : safeDay + 4;
  const daysLeft = Math.max(0, earliestDueDay - safeDay);
  const rentPct = unpaidBillsTotal > 0 ? Math.max(0, Math.min(100, Math.round((balance / unpaidBillsTotal) * 100))) : 100;

  return {
    day: safeDay,
    ausbildung: _roundEur(ausbildung),
    repairs: _roundEur(repairs),
    deliveries: _roundEur(deliveries),
    bonus: _roundEur(bonus),
    totalEarned,
    expenses,
    net,
    balance,
    unpaidBillsTotal,
    rentPct,
    daysLeft
  };
}

/**
 * Computes the End-of-Day Reflection summary & single highest-priority Tomorrow Cliffhanger.
 * Strictly defensive so missing/default state never throws on Android WebView or Node tests.
 */
export function buildSleepReflectionData({
  prevDay = 1,
  nextDay = 1,
  prevMoney = 0,
  afterMoney = 0,
  prevDebt = 0,
  afterDebt = 0
} = {}) {
  const safePrevDay = Math.max(1, Math.floor(Number(prevDay) || 1));
  const safeNextDay = Math.max(1, Math.floor(Number(nextDay) || safePrevDay));
  const safeAfterMoney = Number(afterMoney || 0);
  const safePrevMoney = Number(prevMoney || 0);
  const safePrevDebt = Number(prevDebt || 0);
  const safeAfterDebt = Number(afterDebt || 0);
  const debtDelta = Math.round(safeAfterDebt - safePrevDebt);

  const breakdown = buildDailyBreakdown(safePrevDay);
  const balanceDelta = _roundEur(safeAfterMoney - safePrevMoney);
  const displayNet = (breakdown.totalEarned !== 0 || breakdown.expenses !== 0) ? breakdown.net : balanceDelta;

  // Pick 1 recent highlight from WorldMemorySystem (if enabled)
  let highlightAr = '';
  if (isFeatureEnabled('worldMemorySystem')) {
    try {
      const highlights = worldMemorySystem.getHighlightMemories?.(1) || [];
      if (highlights[0]?.summaryAr) {
        highlightAr = String(highlights[0].summaryAr);
      }
    } catch {
      highlightAr = '';
    }
  }

  let mentalDesc = { labelAr: 'صفاء ذهني متوازن', color: '#4ade80' };
  if (isFeatureEnabled('innerLifeSystem')) {
    try {
      mentalDesc = innerLifeSystem.getMentalStateDescriptor?.() || mentalDesc;
    } catch {
      // keep fallback
    }
  }

  let calInfo = { icon: '📅', nameAr: 'برلين', year: 1 };
  if (isFeatureEnabled('seasonAndCalendarSystem')) {
    try {
      calInfo = seasonAndCalendarSystem.getCalendarInfo?.(safeNextDay) || calInfo;
    } catch {
      // keep fallback
    }
  }

  // Tomorrow Cliffhanger (strict priority order 1 -> 5)
  let hook = null;

  // 1. Active ephemeral opportunity expiring today or tomorrow
  if (isFeatureEnabled('opportunityWindowSystem')) {
    try {
    const opps = opportunityWindowSystem.getActiveOpportunities?.() || [];
    const expiring = opps
      .filter((o) => o && (Number(o.expiresDay) || safeNextDay) <= safeNextDay + 1)
      .sort((a, b) => (Number(a.expiresDay) || 999) - (Number(b.expiresDay) || 999));
    if (expiring.length > 0) {
      const top = expiring[0];
      const remLabel = Number(top.expiresDay) <= safeNextDay ? 'تنتهي اليوم!' : 'تنتهي غداً!';
      hook = {
        priority: 1,
        kind: 'opportunity',
        icon: top.icon || '⏳',
        badgeAr: `فرصة عابرة · ${remLabel}`,
        titleAr: String(top.titleAr || 'فرصة محدودة في انتظارك'),
        hintAr: String(top.descAr || 'افتح البوصلة من هاتفك قبل فوات الموعد.'),
        accent: '#fbbf24'
      };
    }
    } catch {
      // ignore and fall through
    }
  }

  // 2. Active/unresolved NPC crisis
  if (!hook && isFeatureEnabled('npcLifeLoopSystem')) {
    try {
      const crises = npcLifeLoopSystem.getActiveCrisesList?.() || [];
      if (crises.length > 0) {
        const c = crises[0];
        const def = UNMARKED_CRISES?.[c?.actorId];
        if (def) {
          const daysLeft = Math.max(0, (Number(c.startedDay) + Number(def.expireDays || 4)) - safeNextDay);
          hook = {
            priority: 2,
            kind: 'crisis',
            icon: '💬',
            badgeAr: daysLeft <= 1 ? 'أزمة قريبة من الإغلاق' : `تحتاج موقفك · باقي ${daysLeft} أيام`,
            titleAr: String(def.titleAr || 'أحد جيرانك يمر بظرف صعب'),
            hintAr: 'تفقّد رسائل هاتفك أو مرّ بالشارع — قرارك يغيّر علاقتك به.',
            accent: '#f87171'
          };
        }
      }
    } catch {
      // ignore and fall through
    }
  }

  // 3. German seasonal festival arriving within 2 days (0 = today, 1 = tomorrow, 2 = day after)
  if (!hook && isFeatureEnabled('seasonAndCalendarSystem')) {
    try {
      for (let d = 0; d <= 2; d++) {
        const info = seasonAndCalendarSystem.getCalendarInfo?.(safeNextDay + d);
        if (info?.activeFestival) {
          const fest = info.activeFestival;
          const whenAr = d === 0 ? 'اليوم!' : d === 1 ? 'غداً!' : 'خلال يومين!';
          hook = {
            priority: 3,
            kind: 'festival',
            icon: fest.icon || '🎉',
            badgeAr: `مهرجان ألماني · ${whenAr}`,
            titleAr: String(fest.titleAr || 'احتفال موسمي في برلين'),
            hintAr: String(fest.descAr || 'أجواء مميزة بانتظارك في شارع Lindenstraße.'),
            accent: '#c084fc'
          };
          break;
        }
      }
    } catch {
      // ignore and fall through
    }
  }

  // 4. Upcoming/overdue bill or unread official letter
  if (!hook) {
    try {
      const overdue = germanEconomySystem.getOverdueBills?.() || [];
      const activeBills = germanEconomySystem.getActiveBills?.() || [];
      const dueSoon = activeBills
        .filter((b) => b && (Number(b.dueDay) || 999) <= safeNextDay + 2)
        .sort((a, b) => (Number(a.dueDay) || 999) - (Number(b.dueDay) || 999));
      const unreadMail = Number(mailboxSystem.getUnreadCount?.() || 0);

      if (overdue.length > 0) {
        const bill = overdue[0];
        const amt = Number(bill?.amount || 0) + Number(bill?.lateFee || 0);
        hook = {
          priority: 4,
          kind: 'bill_overdue',
          icon: '⚠️',
          badgeAr: 'فاتورة متأخرة (Mahnung)',
          titleAr: `${bill?.titleAr || 'فاتورة مستحقة'} (${amt.toFixed(2)} €)`,
          hintAr: 'سددها عبر Sparkasse لحماية تصنيف SCHUFA الخاص بك.',
          accent: '#f87171'
        };
      } else if (dueSoon.length > 0) {
        const bill = dueSoon[0];
        const diff = (Number(bill?.dueDay) || safeNextDay) - safeNextDay;
        const whenAr = diff <= 0 ? 'تستحق اليوم' : diff === 1 ? 'تستحق غداً' : 'خلال يومين';
        hook = {
          priority: 4,
          kind: 'bill_due',
          icon: '🏦',
          badgeAr: `موعد سداد · ${whenAr}`,
          titleAr: `${bill?.titleAr || 'فاتورة قريبة'} (${Number(bill?.amount || 0).toFixed(2)} €)`,
          hintAr: 'جهّز التحويل البنكي (SEPA) من تطبيق Sparkasse.',
          accent: '#38bdf8'
        };
      } else if (unreadMail > 0) {
        hook = {
          priority: 4,
          kind: 'mail',
          icon: '📬',
          badgeAr: `بريد رسمي · ${unreadMail} غير مقروءة`,
          titleAr: 'ظروف جديدة في صندوق بريد Haus Nr. 14',
          hintAr: 'تفقّد الصندوق عند باب البناية لمعرفة التفاصيل.',
          accent: '#fbbf24'
        };
      }
    } catch {
      // ignore and fall through
    }
  }

  // 5. Upcoming economic cycle shift or newly close LifeCompass door (when enabled)
  if (!hook && (isFeatureEnabled('dynamicEconomyPulseSystem') || isFeatureEnabled('lifeCompassSystem'))) {
    try {
      const econ = isFeatureEnabled('dynamicEconomyPulseSystem')
        ? dynamicEconomyPulseSystem.getEconomyHeadline?.()
        : null;
      if (econ && Number(econ.daysUntilNextShift) <= 2) {
        hook = {
          priority: 5,
          kind: 'economy_shift',
          icon: '📊',
          badgeAr: `تحوّل اقتصادي قريب · خلال ${econ.daysUntilNextShift} يوم`,
          titleAr: `موجة السوق "${econ.nameAr}" تقترب من التغيّر`,
          hintAr: 'راقب الأسعار وعوائد المشاريع التقنية خلال الأيام القادمة.',
          accent: '#38bdf8'
        };
      } else if (isFeatureEnabled('lifeCompassSystem')) {
        const doors = lifeCompassSystem.getOpenDoors?.() || [];
        const nextDoor = doors.find((d) => d && !d.open);
        if (nextDoor) {
          hook = {
            priority: 5,
            kind: 'compass_door',
            icon: nextDoor.icon || '🧭',
            badgeAr: 'باب قريب في بوصلة حياتك',
            titleAr: String(nextDoor.titleAr || 'خطوة جديدة تنتظرك'),
            hintAr: String(nextDoor.descAr || 'استمر بتوازنك اليومي لتفتح هذا المسار.'),
            accent: '#4ade80'
          };
        }
      }
    } catch {
      // ignore and fall through
    }
  }

  // Safe default fallback
  if (!hook) {
    hook = {
      priority: 9,
      kind: 'default',
      icon: '☀️',
      badgeAr: `${calInfo.icon || '📅'} ${calInfo.nameAr || 'برلين'}`,
      titleAr: 'يوم جديد هادئ في شارع Lindenstraße',
      hintAr: 'راجع بريدك أو فطور المخبز وانطلق بخطوة واثقة.',
      accent: '#38bdf8'
    };
  }

  const sleepBonus = gameState.state?.meta?.lastSleepBonus && typeof gameState.state.meta.lastSleepBonus === 'object'
    ? gameState.state.meta.lastSleepBonus
    : null;

  return {
    prevDay: safePrevDay,
    nextDay: safeNextDay,
    balanceStr: safeAfterMoney.toFixed(2).replace('.00', ''),
    dayNet: displayNet,
    dayNetStr: _fmtEur(displayNet, true),
    breakdown,
    prevDebt: Math.round(safePrevDebt),
    afterDebt: Math.round(safeAfterDebt),
    debtDelta,
    mentalLabelAr: String(mentalDesc.labelAr || 'متوازن'),
    mentalColor: String(mentalDesc.color || '#4ade80'),
    highlightAr,
    seasonLabelAr: isFeatureEnabled('seasonAndCalendarSystem')
      ? `${calInfo.icon || '🌱'} ${calInfo.nameAr || ''} · السنة ${calInfo.year || 1}`
      : `اليوم ${safeNextDay} · برلين`,
    ruhetagBonus: Boolean(sleepBonus?.ruhetagGranted),
    earlySleepBonus: Boolean(sleepBonus?.earlySleepGranted),
    lateSleepPenalty: Math.max(0, Number(sleepBonus?.lateSleepPenalty) || 0),
    hook
  };
}

const ROOM_AIM_PROFILE = {
  bed:      { y: 0.56, hitRadius: 1.05, minDot: 0.85, accent: '#a78bfa' },
  laptop:   { y: 0.94, hitRadius: 0.72, minDot: 0.88, accent: '#38bdf8' },
  fridge:   { y: 1.18, hitRadius: 0.78, minDot: 0.87, accent: '#4ade80' },
  espresso: { y: 1.08, hitRadius: 0.64, minDot: 0.88, accent: '#facc15' },
  shower:   { y: 1.35, hitRadius: 0.85, minDot: 0.85, accent: '#38bdf8' },
  toilet:   { y: 0.58, hitRadius: 0.65, minDot: 0.86, accent: '#94a3b8' },
  sink:     { y: 0.94, hitRadius: 0.65, minDot: 0.87, accent: '#38bdf8' },
  window:   { y: 1.82, hitRadius: 0.55, minDot: 0.91, accent: '#7dd3fc' },
  wardrobe: { y: 1.28, hitRadius: 0.88, minDot: 0.85, accent: '#f59e0b' },
  trash:    { y: 0.45, hitRadius: 0.55, minDot: 0.88, accent: '#4ade80' },
  door:     { y: 1.25, hitRadius: 0.88, minDot: 0.84, accent: '#4ade80' }
};

export class BedroomScene {
  constructor(renderer = null) {
    this._renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#cfd8e3');

    this.camera = new THREE.PerspectiveCamera(
      65,
      window.innerWidth / window.innerHeight,
      0.1,
      60
    );

    this._playerRoot = new THREE.Group();
    this._playerRoot.position.set(0.0, 0, 1.15);
    this._playerRoot.visible = true;
    this.scene.add(this._playerRoot);

    this._moveInput = { x: 0, y: 0 };
    this._velocity = new THREE.Vector2(0, 0);
    this._baseMoveSpeed = 3.6;
    this._playerRadius = 0.32;
    this._objEmitAccum = 0;

    this._eyeHeight = 1.56;
    this._camYaw = -0.25;
    this._camPitch = -0.12;
    this._bobTime = 0;
    this._isDragging = false;
    this._dragPointerId = null;
    this._lastPointer = { x: 0, y: 0 };

    this._activeInteractId = null;
    this._lastInteractLabel = '';
    this._modalOpen = false;
    this._doorTransition = false;
    this._roomTemp = 20;
    this._needsDecayAccum = 0;
    this._lowEnergyWarned = false;
    this._sleeping = false;
    this._heldClearTimer = null;

    this._fridgeMode = 'closed'; // 'closed' | 'opening' | 'inspecting' | 'closing'
    this._fridgeAnimElapsed = 0;
    this._savedCamPos = new THREE.Vector3();
    this._savedCamQuat = new THREE.Quaternion();
    this._fridgeCamPos = new THREE.Vector3(1.98, 1.37, 1.66);
    const _lookM = new THREE.Matrix4().lookAt(
      this._fridgeCamPos,
      new THREE.Vector3(3.02, 1.31, 1.54),
      new THREE.Vector3(0, 1, 0)
    );
    this._fridgeCamQuat = new THREE.Quaternion().setFromRotationMatrix(_lookM);
    this._fridgeRaycaster = new THREE.Raycaster();
    this._fridgeNdc = new THREE.Vector2();
    this._fridgeUI = null;
    this._fridgeCloseBtn = null;
    this._fridgeActionBtn = null;
    this._fridgeHintEl = null;
    this._fridgeTime = 0;

    this._active = false;
    this._extrasMounted = false;
    this._routineBox = null;
    this._crosshairHud = null;

    this._dailyTasks = {
      wake: true,
      shower: false,
      breakfast: false,
      work: false,
      dinner: false,
      sleep: false
    };

    this._textures = [];
    this._keepsakeGeos = [];
    this._keepsakeMats = [];
    this._keepsakeTexs = [];
    this._keepsakes = null;
    this._sleepCardEl = null;
    this._sleepAutoTimer = null;
    this._sleepFinishTimer = null;
    this._sleepSwapTimer = null;
    this._coolDebtTint = new THREE.Color('#b6cce8');
    this._warmAltbauTint = new THREE.Color('#ffdfb0');
    this._lighting = new LightingRig(this.scene);

    this._setupLighting();
    this._apartment = new ApartmentModule(this.scene, this._textures);
    this._props = new ApartmentPropsManager(this.scene, this._apartment);
    this._visualUpgrade = applyVisualUpgrade(this.scene, this._renderer, { preset: 'interior' });
    this._fridgeCtrl = new Fridge3DController(this._apartment);
    this._hands = new FPSHandsModule(this.camera, this.scene);
    this._heldItem = new HeldItemRig(this.camera);
    this._buildLifeKeepsakes();

    this._ensureNeedsState();
    this._updateCamera();
    this._lighting.updateByTime(timeSystem.getNormalizedDayTime());
    this._updateAtmosphere();
    this._syncLifeKeepsakes();

    this._bindEvents();
  }

  _setCrosshairVisible(v) {
    if (!this._crosshairHud) return;
    if (!v) this._crosshairHud.setTarget('');
    this._crosshairHud.setVisible(v);
  }

  _activate() {
    this._active = true;

    const p = gameState.state.player;
    const pos = p.pos;
    if (pos && typeof pos.x === 'number' && typeof pos.z === 'number') {
      if (pos.z < 3.4 && this._apartment.canMoveTo(pos.x, pos.z, this._playerRadius)) {
        this._playerRoot.position.set(pos.x, 0, pos.z);
      }
      if (typeof pos.yaw === 'number') this._camYaw = pos.yaw;
      if (typeof pos.pitch === 'number') this._camPitch = pos.pitch;
    }

    const meta = (gameState.state.meta = gameState.state.meta || {});
    if (meta.dailyTasks && typeof meta.dailyTasks === 'object') {
      this._dailyTasks = { ...this._dailyTasks, ...meta.dailyTasks };
    }
    meta.dailyTasks = this._dailyTasks;

    this._crosshairHud?.destroy();
    this._crosshairHud = createCrosshairHUD({ parent: document.body, zIndex: 48 });
    const legacyDot = document.getElementById('fp-crosshair');
    if (legacyDot) legacyDot.style.display = 'none';
    this._setCrosshairVisible(true);

    this._props?.sync();
    this._visualUpgrade?.refreshMaterials?.();
    this._mountRoutineWidget();
    audioAndPhone.mount();
    this._extrasMounted = true;
    this._lighting.updateByTime(timeSystem.getNormalizedDayTime());
    this._updateAtmosphere();
    this._syncLifeKeepsakes();
  }

  _savePosition() {
    const p = gameState.state.player;
    if (!p) return;
    p.pos = {
      x: this._playerRoot.position.x,
      z: Math.min(3.15, this._playerRoot.position.z),
      yaw: this._camYaw,
      pitch: this._camPitch
    };
    if (gameState.state.meta) gameState.state.meta.dailyTasks = this._dailyTasks;
  }

  _ensureNeedsState() {
    const p = gameState.state.player;
    if (!p.needs) {
      p.needs = {
        hunger: 80,
        energy: 90,
        hygiene: 85,
        stress: 15,
        focus: 75,
        mood: 80,
        bladder: 85
      };
    } else {
      p.needs.mood = p.needs.mood ?? 80;
      p.needs.bladder = p.needs.bladder ?? 85;
    }
    if (typeof p.money !== 'number') {
      p.money = 850;
    }
  }

  _setupLighting() {
    // Reuse LightingRig's single window DirectionalLight & cool HemisphereLight
    // so mobile GPUs never render two shadow maps or wash out white cabinets.
    this._sunLight = this._lighting.sunLight;
    this._sunLight.target.position.set(0, 0.2, 0.8);
    if (!this._sunLight.target.parent) {
      this.scene.add(this._sunLight.target);
    }
  }

  _holdTempCoffee() {
    if (!this._heldItem) return;
    clearTimeout(this._heldClearTimer);
    this._heldItem.setItem('coffee');
    this._heldItem.playAction('drink', 0.78);
    this._heldClearTimer = setTimeout(() => {
      if (this._heldItem?.getItem() === 'coffee') this._heldItem.clear();
    }, 6500);
  }

  _isCoffeeBuffActive() {
    const meta = gameState.state.meta || {};
    return Number(meta.coffeeBuffUntilMs || 0) > Date.now();
  }

  _isFreshBuffActive() {
    const meta = gameState.state.meta || {};
    return Number(meta.freshBuffUntilMs || 0) > Date.now();
  }

  _mountRoutineWidget() {
    document.getElementById('azubi-routine-box')?.remove();
    const box = document.createElement('div');
    box.id = 'azubi-routine-box';
    box.className = 'hud-routine-box';
    box.style.cssText = `
      position: fixed;
      top: calc(56px + env(safe-area-inset-top, 0px));
      left: calc(12px + env(safe-area-inset-left, 0px));
      z-index: 36;
      display: flex;
      align-items: center;
      gap: 5px;
      background: rgba(15, 23, 42, 0.84);
      border: 1px solid rgba(148, 163, 184, 0.32);
      border-radius: 999px;
      padding: 3px 6px;
      color: #f8fafc;
      font-size: 0.7rem;
      pointer-events: auto;
      white-space: nowrap;
      direction: ltr;
    `;
    document.body.appendChild(box);
    this._routineBox = box;
    this._renderRoutineWidget();
  }

  _renderRoutineWidget() {
    if (!this._routineBox) return;
    const speed = gameState.state.meta?.timeSpeed || 1;
    const coffeeOn = this._isCoffeeBuffActive();
    const freshOn = this._isFreshBuffActive();

    const buffHtml = [
      coffeeOn ? `<span style="padding:2px 7px; border-radius:999px; background:rgba(245,158,11,0.22); border:1px solid rgba(251,191,36,0.5); color:#fde68a; font-weight:800; font-size:0.66rem;">☕ +12%</span>` : '',
      freshOn ? `<span style="padding:2px 7px; border-radius:999px; background:rgba(56,189,248,0.2); border:1px solid rgba(56,189,248,0.5); color:#bae6fd; font-weight:800; font-size:0.66rem;">🚿 منعش</span>` : ''
    ].filter(Boolean).join('');

    this._routineBox.innerHTML = `
      <div style="display:flex; gap:3px; align-items:center;">
        ${[1, 2, 5].map((s) => `
          <button type="button" data-speed="${s}" style="
            min-width: 30px; min-height: 26px; padding: 2px 6px; border-radius: 999px; border: none; cursor: pointer;
            font-weight: 800; font-size: 0.68rem; touch-action: manipulation;
            background:${speed === s ? '#0284c7' : 'rgba(30,41,59,0.9)'}; color:#fff;
          ">${s}x</button>
        `).join('')}
      </div>
      ${buffHtml}
    `;

    this._routineBox.querySelectorAll('[data-speed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextSpeed = Number(btn.dataset.speed);
        const speed = nextSpeed === 2 || nextSpeed === 5 ? nextSpeed : 1;
        gameState.state.meta = gameState.state.meta || {};
        gameState.state.meta.timeSpeed = speed;
        this._renderRoutineWidget();
        eventBus.emit('time:speedChanged', { speed });
        eventBus.emit('ui:toast', `⏱️ سرعة الوقت ${speed}x`);
      });
    });
  }

  _updateAtmosphere() {
    const t = timeSystem.getNormalizedDayTime();
    const hour = t * 24;
    const lampActive = this._apartment?.lampOn ?? true;

    if (hour >= 6 && hour < 10) {
      this._sunLight.color.set('#ffe7c0');
      this._sunLight.intensity = 1.16;
      if (this._lighting?.hemiLight) {
        this._lighting.hemiLight.color.set('#dbeafe');
        this._lighting.hemiLight.groundColor.set('#d6c9b8');
        this._lighting.hemiLight.intensity = 0.88;
      }
      if (this._lighting?.ambientLight) this._lighting.ambientLight.intensity = 0.3;
      if (this._lighting?.lampLight) this._lighting.lampLight.color.set('#ffe3bd');
    } else if (hour >= 10 && hour < 17) {
      this._sunLight.color.set('#fffaf0');
      this._sunLight.intensity = 1.2;
      if (this._lighting?.hemiLight) {
        this._lighting.hemiLight.color.set('#e6f0ff');
        this._lighting.hemiLight.groundColor.set('#d8cfc4');
        this._lighting.hemiLight.intensity = 0.86;
      }
      if (this._lighting?.ambientLight) this._lighting.ambientLight.intensity = 0.28;
      if (this._lighting?.lampLight) this._lighting.lampLight.color.set('#fff1db');
    } else if (hour >= 17 && hour < 20.5) {
      this._sunLight.color.set('#ffb878');
      this._sunLight.intensity = 0.96;
      if (this._lighting?.hemiLight) {
        this._lighting.hemiLight.color.set('#fde6cf');
        this._lighting.hemiLight.groundColor.set('#b8a89a');
        this._lighting.hemiLight.intensity = 0.68;
      }
      if (this._lighting?.ambientLight) this._lighting.ambientLight.intensity = 0.24;
      if (this._lighting?.lampLight) this._lighting.lampLight.color.set('#ffd49e');
    } else {
      this._sunLight.color.set('#7ea7e8');
      this._sunLight.intensity = lampActive ? 0.3 : 0.2;
      if (this._lighting?.hemiLight) {
        this._lighting.hemiLight.color.set('#9ab3db');
        this._lighting.hemiLight.groundColor.set('#5a6270');
        this._lighting.hemiLight.intensity = lampActive ? 0.46 : 0.32;
      }
      if (this._lighting?.ambientLight) this._lighting.ambientLight.intensity = lampActive ? 0.2 : 0.14;
      if (this._lighting?.lampLight) this._lighting.lampLight.color.set('#ffd093');
    }
    if (this._lighting?.lampLight) {
      this._lighting.lampLight.intensity = lampActive
        ? (hour >= 6 && hour < 17.5 ? 0.32 : 1.25)
        : 0.12;
    }

    // Subtly shift room light warmth/intensity based on cognitiveDebt & housingTier when enabled
    let debt = 10;
    let isAltbau = false;
    try {
      if (isFeatureEnabled('innerLifeSystem')) {
        debt = Math.max(0, Math.min(100, Number(innerLifeSystem.getCognitiveDebt?.() ?? 10)));
      }
      if (isFeatureEnabled('dynamicEconomyPulseSystem')) {
        isAltbau = dynamicEconomyPulseSystem.getHousingTier?.() === 'modern_studio';
      }
    } catch {
      debt = 10;
      isAltbau = false;
    }

    const debtFactor = debt <= 30 ? 0 : Math.min(1, (debt - 30) / 70);
    const restedBoost = debt <= 25 ? 0.04 : 0;
    const altbauBoost = isAltbau ? 0.07 : 0;
    const intensityMul = Math.max(0.84, 1 - debtFactor * 0.14 + restedBoost + altbauBoost);

    if (this._sunLight) {
      this._sunLight.intensity *= intensityMul;
      if (isAltbau && this._warmAltbauTint) {
        this._sunLight.color.lerp(this._warmAltbauTint, 0.24);
      }
      if (debtFactor > 0.05 && this._coolDebtTint) {
        this._sunLight.color.lerp(this._coolDebtTint, debtFactor * 0.32);
      }
    }
    if (this._lighting?.hemiLight) {
      this._lighting.hemiLight.intensity *= Math.max(0.88, 1 - debtFactor * 0.09 + altbauBoost * 0.9);
      if (isAltbau && this._warmAltbauTint) {
        this._lighting.hemiLight.color.lerp(this._warmAltbauTint, 0.22);
      }
      if (debtFactor > 0.05 && this._coolDebtTint) {
        this._lighting.hemiLight.color.lerp(this._coolDebtTint, debtFactor * 0.28);
      }
    }
    if (this._lighting?.ambientLight) {
      this._lighting.ambientLight.intensity *= Math.max(0.88, 1 - debtFactor * 0.1 + altbauBoost * 0.6);
    }
    if (this._lighting?.lampLight) {
      this._lighting.lampLight.intensity *= (1 + (isAltbau ? 0.22 : 0) - debtFactor * 0.12);
      if (isAltbau && this._warmAltbauTint) {
        this._lighting.lampLight.color.lerp(this._warmAltbauTint, 0.35);
      }
    }
  }

  _buildLifeKeepsakes() {
    if (this._keepsakesGroup) return;
    const root = new THREE.Group();
    root.name = 'azubi-life-keepsakes';
    this.scene.add(root);
    this._keepsakesGroup = root;

    const gTrack = (g) => { this._keepsakeGeos.push(g); return g; };
    const mTrack = (m) => { this._keepsakeMats.push(m); return m; };
    const makeTex = (w, h, draw) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      draw(c.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      this._keepsakeTexs.push(t);
      return t;
    };

    // Match ApartmentModule desk transform: pos (2.75, 0, -1.15), ry = -PI/2
    const deskSpace = new THREE.Group();
    deskSpace.position.set(2.75, 0, -1.15);
    deskSpace.rotation.y = -Math.PI / 2;
    root.add(deskSpace);

    // 1. Bakery thank-you paper bag & mini note (earned via bakery_stammgast)
    const bakeryBag = new THREE.Group();
    bakeryBag.position.set(-0.62, 0.76, 0.22);
    const bagMat = mTrack(new THREE.MeshStandardMaterial({ color: '#d4a373', roughness: 0.92 }));
    const bagBody = new THREE.Mesh(gTrack(new THREE.BoxGeometry(0.11, 0.14, 0.065)), bagMat);
    bagBody.position.y = 0.07;
    const bagFold = new THREE.Mesh(gTrack(new THREE.BoxGeometry(0.112, 0.025, 0.045)), mTrack(new THREE.MeshStandardMaterial({ color: '#bc8a5f', roughness: 0.95 })));
    bagFold.position.set(0, 0.148, 0.008);
    const cardTex = makeTex(192, 128, (ctx, w, h) => {
      ctx.fillStyle = '#fffbeb';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 6;
      ctx.strokeRect(5, 5, w - 10, h - 10);
      ctx.fillStyle = '#78350f';
      ctx.font = 'bold 26px serif';
      ctx.textAlign = 'center';
      ctx.fillText('DANKE! 🥨', w / 2, 54);
      ctx.font = 'bold 18px sans-serif';
      ctx.fillStyle = '#92400e';
      ctx.fillText('Bäckerei Müller', w / 2, 88);
    });
    const cardMesh = new THREE.Mesh(
      gTrack(new THREE.PlaneGeometry(0.105, 0.07)),
      mTrack(new THREE.MeshBasicMaterial({ map: cardTex }))
    );
    cardMesh.position.set(0.0, 0.058, 0.036);
    cardMesh.rotation.x = -0.14;
    bakeryBag.add(bagBody, bagFold, cardMesh);
    bakeryBag.visible = false;
    deskSpace.add(bakeryBag);

    // 2. Framed Career Milestone Plaque on North wall above bed (-1.85, 1.72, -3.38)
    const careerFrame = new THREE.Group();
    careerFrame.position.set(-1.85, 1.72, -3.38);
    const plaqueCanvas = document.createElement('canvas');
    plaqueCanvas.width = 320;
    plaqueCanvas.height = 192;
    const plaqueTex = new THREE.CanvasTexture(plaqueCanvas);
    plaqueTex.colorSpace = THREE.SRGBColorSpace;
    this._keepsakeTexs.push(plaqueTex);
    this._plaqueCanvas = plaqueCanvas;
    this._plaqueTex = plaqueTex;
    this._plaquePathKey = '';

    const frameOuter = new THREE.Mesh(
      gTrack(new THREE.BoxGeometry(0.76, 0.48, 0.032)),
      mTrack(new THREE.MeshStandardMaterial({ color: '#b48a3c', metalness: 0.65, roughness: 0.3 }))
    );
    const frameFace = new THREE.Mesh(
      gTrack(new THREE.PlaneGeometry(0.68, 0.4)),
      mTrack(new THREE.MeshBasicMaterial({ map: plaqueTex }))
    );
    frameFace.position.z = 0.018;
    careerFrame.add(frameOuter, frameFace);
    careerFrame.visible = false;
    root.add(careerFrame);

    // 3. Altbau Upgrade Cozy Accent (terracotta potted plant + warm woven mat cue)
    const altbauCue = new THREE.Group();
    const potGroup = new THREE.Group();
    potGroup.position.set(1.05, 0, -2.92);
    const potMat = mTrack(new THREE.MeshStandardMaterial({ color: '#c26d4a', roughness: 0.78 }));
    const soilMat = mTrack(new THREE.MeshStandardMaterial({ color: '#3b2b1e', roughness: 0.95 }));
    const leafMat = mTrack(new THREE.MeshStandardMaterial({ color: '#2f7a47', roughness: 0.7 }));
    const pot = new THREE.Mesh(gTrack(new THREE.CylinderGeometry(0.15, 0.11, 0.28, 14)), potMat);
    pot.position.y = 0.14;
    const soil = new THREE.Mesh(gTrack(new THREE.CircleGeometry(0.14, 14)), soilMat);
    soil.rotation.x = -Math.PI / 2;
    soil.position.y = 0.275;
    potGroup.add(pot, soil);
    const leafGeo = gTrack(new THREE.SphereGeometry(0.11, 8, 6));
    [
      [0, 0.48, 0, 1.15, 1.5, 0.55, 0],
      [-0.1, 0.44, 0.08, 0.95, 1.35, 0.5, 0.45],
      [0.11, 0.45, -0.05, 0.95, 1.4, 0.5, -0.4],
      [0.03, 0.58, 0.05, 0.85, 1.2, 0.48, 0.15]
    ].forEach(([lx, ly, lz, sx, sy, sz, rz]) => {
      const lf = new THREE.Mesh(leafGeo, leafMat);
      lf.position.set(lx, ly, lz);
      lf.scale.set(sx, sy, sz);
      lf.rotation.z = rz;
      potGroup.add(lf);
    });
    const warmRugTex = makeTex(256, 192, (ctx, w, h) => {
      ctx.fillStyle = '#4f3a2c';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#e6b87a';
      ctx.lineWidth = 10;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.strokeStyle = 'rgba(255,243,214,0.28)';
      ctx.lineWidth = 4;
      ctx.strokeRect(28, 28, w - 56, h - 56);
    });
    const warmRug = new THREE.Mesh(
      gTrack(new THREE.PlaneGeometry(2.35, 1.72)),
      mTrack(new THREE.MeshStandardMaterial({ map: warmRugTex, roughness: 0.96 }))
    );
    warmRug.rotation.x = -Math.PI / 2;
    warmRug.position.set(-0.25, 0.029, -0.75);
    altbauCue.add(potGroup, warmRug);
    altbauCue.visible = false;
    root.add(altbauCue);

    // 4. Community / VIP Keepsake Note on West wall (-3.38, 1.56, -1.55)
    const communityFrame = new THREE.Group();
    communityFrame.position.set(-3.38, 1.56, -1.55);
    communityFrame.rotation.y = Math.PI / 2;
    const commTex = makeTex(256, 192, (ctx, w, h) => {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#fef3c7';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('LINDENSTR. 14', w / 2, 68);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('Stammgast & Kiez', w / 2, 114);
      ctx.fillStyle = '#4ade80';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('★ BERLIN ★', w / 2, 152);
    });
    const commBack = new THREE.Mesh(
      gTrack(new THREE.BoxGeometry(0.48, 0.36, 0.026)),
      mTrack(new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45 }))
    );
    const commFace = new THREE.Mesh(
      gTrack(new THREE.PlaneGeometry(0.42, 0.3)),
      mTrack(new THREE.MeshBasicMaterial({ map: commTex }))
    );
    commFace.position.z = 0.015;
    communityFrame.add(commBack, commFace);
    communityFrame.visible = false;
    root.add(communityFrame);

    this._keepsakes = { bakeryBag, careerFrame, altbauCue, communityFrame };
  }

  _drawCareerPlaque(pathId) {
    if (!this._plaqueCanvas || !this._plaqueTex || this._plaquePathKey === pathId) return;
    this._plaquePathKey = pathId;
    const meta = CAREER_PATHS?.[pathId] || { titleDe: 'IT Specialist', icon: '★' };
    const ctx = this._plaqueCanvas.getContext('2d');
    if (!ctx) return;
    const w = this._plaqueCanvas.width;
    const h = this._plaqueCanvas.height;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BERLIN · MEILENSTEIN', w / 2, 50);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 26px serif';
    ctx.fillText(String(meta.titleDe || 'Career Milestone').slice(0, 22), w / 2, 104);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 18px monospace';
    ctx.fillText(`PATH: ${String(pathId || 'PRO').toUpperCase()}`, w / 2, 148);
    this._plaqueTex.needsUpdate = true;
  }

  _syncLifeKeepsakes() {
    if (!this._keepsakes) return;
    try {
      const hasBakery = Boolean(
        (isFeatureEnabled('npcLifeLoopSystem') && npcLifeLoopSystem.hasPerk?.('bakeryStammgast')) ||
        (isFeatureEnabled('worldMemorySystem') && worldMemorySystem.hasMemoryTag?.('bakery_stammgast'))
      );
      this._keepsakes.bakeryBag.visible = hasBakery;

      const activePath = isFeatureEnabled('careerPathSystem')
        ? (careerPathSystem.getActivePathId?.() || 'ausbildung')
        : 'ausbildung';
      const advancedCareer = activePath !== 'ausbildung';
      this._keepsakes.careerFrame.visible = advancedCareer;
      if (advancedCareer) {
        this._drawCareerPlaque(activePath);
      }

      const isAltbau = isFeatureEnabled('dynamicEconomyPulseSystem')
        && dynamicEconomyPulseSystem.getHousingTier?.() === 'modern_studio';
      this._keepsakes.altbauCue.visible = isAltbau;

      const nbRep = isFeatureEnabled('worldMemorySystem')
        ? Number(worldMemorySystem.getCircleScore?.('neighborhood') ?? 56)
        : 56;
      const hasCommunityBond = Boolean(
        (isFeatureEnabled('npcLifeLoopSystem') && (npcLifeLoopSystem.hasPerk?.('doenerVip') || npcLifeLoopSystem.hasPerk?.('beckerAlly'))) ||
        nbRep >= 70
      );
      this._keepsakes.communityFrame.visible = hasCommunityBond;
    } catch {
      // keep safe without interrupting scene render
    }
  }

  _updateNeedsLive(dt) {
    const needs = gameState.state.player?.needs;
    if (!needs) return;

    this._needsDecayAccum += dt * (gameState.state.meta?.timeSpeed || 1);
    if (this._needsDecayAccum < 12) return;
    this._needsDecayAccum = 0;

    const coffeeMul = this._isCoffeeBuffActive() ? 0.7 : 1;
    const freshMul = this._isFreshBuffActive() ? 0.65 : 1;

    needs.hunger = Math.max(0, (needs.hunger ?? 80) - 0.8);
    needs.energy = Math.max(0, (needs.energy ?? 90) - 0.7 * coffeeMul);
    needs.hygiene = Math.max(0, (needs.hygiene ?? 85) - 0.5);
    needs.bladder = Math.max(0, (needs.bladder ?? 85) - 0.6);

    if (this._apartment?.windowOpen) {
      this._roomTemp = Math.max(12, this._roomTemp - 0.6);
      needs.stress = Math.min(100, (needs.stress ?? 15) + 0.4 * freshMul);
    } else {
      this._roomTemp = Math.min(20, this._roomTemp + 0.4);
    }

    if ((needs.hunger ?? 80) < 20 || (needs.hygiene ?? 85) < 20) {
      needs.mood = Math.max(0, (needs.mood ?? 80) - 1);
    }

    if (needs.energy < 20) {
      if (!this._lowEnergyWarned) {
        this._lowEnergyWarned = true;
        eventBus.emit('ui:toast', '😴 طاقتك منخفضة جداً! المشي أبطأ والرؤية مشوشة');
      }
    } else if (needs.energy >= 30) {
      this._lowEnergyWarned = false;
    }

    if (needs.stress > 80) {
      needs.focus = Math.max(0, (needs.focus ?? 75) - 1.5);
    }
  }

  _crossfadeSwap(fn) {
    if (this._disposed) return;
    clearTimeout(this._crossfadeTimer1);
    clearTimeout(this._crossfadeTimer2);
    this._crossfadeVeil?.remove();
    const veil = document.createElement('div');
    veil.style.cssText = `
      position: fixed; inset: 0; z-index: 9999;
      background: #0b0e13; opacity: 0; pointer-events: none;
      transition: opacity 0.28s ease;
    `;
    document.body.appendChild(veil);
    this._crossfadeVeil = veil;
    requestAnimationFrame(() => {
      if (this._crossfadeVeil === veil) veil.style.opacity = '1';
    });
    this._crossfadeTimer1 = setTimeout(() => {
      if (this._disposed) {
        veil.remove();
        return;
      }
      try { fn(); } finally {
        veil.style.opacity = '0';
        this._crossfadeTimer2 = setTimeout(() => {
          veil.remove();
          if (this._crossfadeVeil === veil) this._crossfadeVeil = null;
        }, 300);
      }
    }, 280);
  }

  _updateMovement(dt) {
    const needs = gameState.state.player?.needs;
    const lowEnergyFactor = (needs?.energy ?? 90) < 20 ? 0.58 : 1;
    const coffeeBoost = this._isCoffeeBuffActive() ? 1.12 : 1;
    const speed = this._baseMoveSpeed * lowEnergyFactor * coffeeBoost;

    const smooth = 1 - Math.exp(-12 * dt);
    this._velocity.x = THREE.MathUtils.lerp(this._velocity.x, this._moveInput.x, smooth);
    this._velocity.y = THREE.MathUtils.lerp(this._velocity.y, this._moveInput.y, smooth);

    const speedMag = Math.hypot(this._velocity.x, this._velocity.y);
    if (speedMag > 0.04) {
      const sinY = Math.sin(this._camYaw);
      const cosY = Math.cos(this._camYaw);

      const forwardX = -sinY;
      const forwardZ = -cosY;
      const rightX = cosY;
      const rightZ = -sinY;

      const moveX = (rightX * this._velocity.x + forwardX * -this._velocity.y) * speed * dt;
      const moveZ = (rightZ * this._velocity.x + forwardZ * -this._velocity.y) * speed * dt;

      const nextX = this._playerRoot.position.x + moveX;
      const nextZ = this._playerRoot.position.z + moveZ;

      if (this._apartment.canMoveTo(nextX, this._playerRoot.position.z, this._playerRadius)) {
        this._playerRoot.position.x = nextX;
      }
      if (this._apartment.canMoveTo(this._playerRoot.position.x, nextZ, this._playerRadius)) {
        this._playerRoot.position.z = nextZ;
      }

      this._bobTime += dt * 9.5 * Math.min(speedMag, 1);
    } else {
      this._bobTime = 0;
    }

    if (
      this._apartment?.frontDoorOpen &&
      !this._doorTransition &&
      this._playerRoot.position.z > 4.05
    ) {
      this._doorTransition = true;
      this._modalOpen = true;
      this._setCrosshairVisible(false);
      this._moveInput.x = 0;
      this._moveInput.y = 0;
      const handedYaw = this._camYaw - Math.PI;
      const handedPitch = this._camPitch;
      this._crossfadeSwap(() => {
        this._openStairwell('top', null, handedYaw, handedPitch);
      });
    }
  }

  _updateCamera() {
    const cx = THREE.MathUtils.clamp(this._playerRoot.position.x, -3.1, 3.1);
    const maxZ = this._apartment?.frontDoorOpen ? 4.85 : 3.25;
    const cz = THREE.MathUtils.clamp(this._playerRoot.position.z, -3.0, maxZ);
    const bobOffset = this._bobTime > 0 ? Math.sin(this._bobTime) * 0.032 : 0;

    const needs = gameState.state.player?.needs;
    const blurPx = this._active && (needs?.energy ?? 90) < 20 ? 1.8 : 0;
    if (this._lastCanvasBlurPx !== blurPx) {
      this._lastCanvasBlurPx = blurPx;
      const canvasEl = this._getCanvasEl();
      if (canvasEl) {
        canvasEl.style.filter = blurPx ? `blur(${blurPx}px)` : 'none';
      }
    }

    this.camera.position.set(cx, this._eyeHeight + bobOffset, cz);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this._camYaw;
    this.camera.rotation.x = this._camPitch;
    this.camera.updateMatrixWorld();
  }

  _checkInteractions() {
    if (this._modalOpen || this._sleeping) {
      if (this._activeInteractId !== null) {
        this._activeInteractId = null;
        this._lastInteractLabel = '';
        eventBus.emit('interaction:available', null);
      }
      this._crosshairHud?.setTarget('');
      return;
    }

    const px = this._playerRoot.position.x;
    const pz = this._playerRoot.position.z;
    const inKitchen = px > 0.75 && pz > 0.25;
    const inBathroom = px < -0.90 && pz > 0.65;

    const candidates = [];
    for (const item of this._apartment.interactables) {
      if (!item || item.id === 'radiator') continue;

      if ((item.id === 'trash' || item.id === 'fridge' || item.id === 'espresso') && !inKitchen) continue;
      if ((item.id === 'shower' || item.id === 'toilet' || item.id === 'sink') && !inBathroom) continue;
      if (item.id === 'door' && (inKitchen || inBathroom)) continue;

      const prof = ROOM_AIM_PROFILE[item.id] || { y: 1.05, hitRadius: 0.78, minDot: 0.86, accent: '#38bdf8' };

      let label = i18n.t(item.key) !== item.key ? i18n.t(item.key) : item.fallback;
      if (item.id === 'door') {
        label = this._apartment.frontDoorOpen
          ? '🚪 إغلاق باب الشقة'
          : '🚪 فتح باب الشقة (للدرج)';
      }

      candidates.push({
        ...item,
        y: prof.y,
        maxDist: Math.max(Number(item.radius) || 1.6, 2.1),
        hitRadius: prof.hitRadius,
        minDot: prof.minDot,
        accent: prof.accent,
        label
      });
    }

    const best = pickCrosshairTarget(this.camera, candidates);

    const nextId = best ? best.id : null;
    const nextLabel = best ? best.label : '';
    if (nextId !== this._activeInteractId || nextLabel !== this._lastInteractLabel) {
      this._activeInteractId = nextId;
      this._lastInteractLabel = nextLabel;
      eventBus.emit('interaction:available', best);
    }

    this._crosshairHud?.setTarget('');
  }

  _clearSleepUI() {
    clearTimeout(this._sleepSwapTimer);
    clearTimeout(this._sleepAutoTimer);
    clearTimeout(this._sleepFinishTimer);
    this._sleepSwapTimer = null;
    this._sleepAutoTimer = null;
    this._sleepFinishTimer = null;
    if (this._sleepFadeEl) {
      this._sleepFadeEl.remove();
      this._sleepFadeEl = null;
    }
    if (this._sleepCardEl) {
      this._sleepCardEl.remove();
      this._sleepCardEl = null;
    }
  }

  _showSleepReflectionCard(data, onDone) {
    this._clearSleepUI();
    const el = document.createElement('div');
    el.id = 'azubi-sleep-card-backdrop';
    el.dir = 'rtl';
    el.style.cssText = `
      position: fixed;
      inset: 0;
      z-index: 9800;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 12px;
      background: rgba(2, 6, 23, 0.86);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      opacity: 0;
      transition: opacity 0.32s ease;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
      pointer-events: auto;
    `;

    const netColor = data.dayNet > 0 ? '#4ade80' : data.dayNet < 0 ? '#f87171' : '#cbd5e1';
    const debtBadge = data.debtDelta < 0
      ? `استعادة ${Math.abs(data.debtDelta)}−`
      : data.debtDelta > 0
        ? `تراكم +${data.debtDelta}`
        : `مستقر (${data.afterDebt})`;

    const highlightHtml = data.highlightAr
      ? `<div style="margin-top:8px; padding:7px 9px; border-radius:10px; background:rgba(15,23,42,0.72); border:1px solid rgba(148,163,184,0.22); font-size:0.72rem; color:#e2e8f0; line-height:1.45;">
           ✨ <strong style="color:#fde68a;">أبرز لحظة:</strong> ${_safeEscapeHtml(data.highlightAr)}
         </div>`
      : '';

    const bonusChips = [];
    if (data.ruhetagBonus) {
      bonusChips.push('<span style="display:inline-block; padding:3px 8px; border-radius:999px; background:rgba(34,197,94,0.18); border:1px solid rgba(74,222,128,0.48); color:#86efac; font-size:0.65rem; font-weight:800;">🌿 مكافأة راحة الأحد (Ruhetag · 2× استعادة)</span>');
    }
    if (data.earlySleepBonus) {
      bonusChips.push('<span style="display:inline-block; padding:3px 8px; border-radius:999px; background:rgba(56,189,248,0.18); border:1px solid rgba(56,189,248,0.48); color:#7dd3fc; font-size:0.65rem; font-weight:800;">🌙 نوم مبكر (−3 إرهاق + تركيز)</span>');
    } else if (data.lateSleepPenalty > 0) {
      bonusChips.push(`<span style="display:inline-block; padding:3px 8px; border-radius:999px; background:rgba(248,113,113,0.18); border:1px solid rgba(248,113,113,0.45); color:#fecaca; font-size:0.65rem; font-weight:800;">🌃 سهر بعد 23:30 (+${data.lateSleepPenalty} إرهاق)</span>`);
    }
    const bonusChipsHtml = bonusChips.length
      ? `<div style="display:flex; flex-wrap:wrap; gap:5px; margin-top:7px;">${bonusChips.join('')}</div>`
      : '';

    const h = data.hook || {};
    const accent = h.accent || '#38bdf8';

    const bd = data.breakdown || buildDailyBreakdown(data.prevDay);
    const ledgerRows = [
      ['🏢 دوام Ausbildung', _fmtEur(bd.ausbildung, true), '#38bdf8'],
      ['🔧 إصلاحات IT / PC', _fmtEur(bd.repairs, true), '#a78bfa'],
      ['🛵 توصيل (Deliveries)', _fmtEur(bd.deliveries, true), '#4ade80'],
      ['🎁 مكافآت / إضافي', _fmtEur(bd.bonus, true), '#fbbf24'],
      bd.expenses < 0 ? ['💸 مصاريف اليوم', _fmtEur(bd.expenses), '#f87171'] : null
    ].filter(Boolean);

    const ledgerHtml = ledgerRows.map(([lbl, val, col]) => `
      <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.74rem; padding:4px 0; border-bottom:1px solid rgba(148,163,184,0.12);">
        <span style="color:#cbd5e1; font-weight:700;">${lbl}</span>
        <span dir="ltr" style="color:${col}; font-weight:900; font-variant-numeric:tabular-nums;">${val}</span>
      </div>
    `).join('');

    const rentColor = bd.rentPct >= 100 ? '#4ade80' : bd.rentPct >= 60 ? '#fbbf24' : '#f87171';
    const showMental = isFeatureEnabled('innerLifeSystem');

    el.innerHTML = `
      <div style="
        width: min(450px, 94vw);
        max-height: 88dvh;
        overflow-y: auto;
        box-sizing: border-box;
        background: linear-gradient(155deg, rgba(11,18,32,0.97) 0%, rgba(23,35,63,0.96) 100%);
        border: 1.5px solid rgba(148,163,184,0.38);
        border-radius: 18px;
        padding: 14px 16px;
        box-shadow: 0 24px 64px rgba(0,0,0,0.82);
      ">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding-bottom:8px; border-bottom:1px solid rgba(148,163,184,0.2);">
          <div>
            <div style="font-size:0.98rem; font-weight:900; color:#f8fafc;">🌅 ملخص اليوم ${data.prevDay} → صباح اليوم ${data.nextDay}</div>
            <div style="font-size:0.71rem; color:#94a3b8; margin-top:1px;">${_safeEscapeHtml(data.seasonLabelAr)} · الطاقة 100%</div>
          </div>
          ${showMental ? `<span style="font-size:0.68rem; font-weight:800; padding:3px 8px; border-radius:999px; background:rgba(56,189,248,0.16); color:${data.mentalColor}; border:1px solid rgba(148,163,184,0.28);">
            ${_safeEscapeHtml(data.mentalLabelAr)}
          </span>` : ''}
        </div>

        <div style="margin-top:10px; background:rgba(2,6,23,0.58); border:1px solid rgba(148,163,184,0.2); border-radius:12px; padding:9px 11px;">
          <div style="font-size:0.74rem; font-weight:800; color:#f8fafc; margin-bottom:4px;">💶 تفصيل أرباح ومصاريف اليوم (€)</div>
          ${ledgerHtml}
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.8rem; padding-top:6px; margin-top:2px;">
            <span style="color:#f8fafc; font-weight:900;">صافي اليوم</span>
            <span dir="ltr" style="color:${netColor}; font-weight:900;">${_safeEscapeHtml(data.dayNetStr)}</span>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.74rem; padding-top:3px;">
            <span style="color:#94a3b8; font-weight:700;">الرصيد الحالي</span>
            <span dir="ltr" style="color:#4ade80; font-weight:900;">${_safeEscapeHtml(data.balanceStr)} €</span>
          </div>
        </div>

        <div style="margin-top:9px; background:rgba(15,23,42,0.78); border:1px solid rgba(148,163,184,0.22); border-radius:12px; padding:8px 11px;">
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.72rem; margin-bottom:5px;">
            <strong style="color:#e2e8f0;">🏠 التقدم نحو الإيجار والفواتير</strong>
            <span dir="ltr" style="color:${rentColor}; font-weight:900;">${bd.rentPct}% (${_fmtEur(bd.unpaidBillsTotal)})</span>
          </div>
          <div style="height:8px; border-radius:999px; background:rgba(30,41,59,0.95); overflow:hidden;">
            <div style="height:100%; width:${bd.rentPct}%; background:${rentColor}; border-radius:999px; transition:width 0.3s ease;"></div>
          </div>
          <div style="font-size:0.65rem; color:#94a3b8; margin-top:4px;">
            ${bd.rentPct >= 100
              ? '✅ رصيدك يغطي الإيجار والفواتير المستحقة!'
              : `⏳ باقي ${bd.daysLeft} يوم لموعد السداد — تحتاج ${_fmtEur(bd.unpaidBillsTotal - bd.balance)} إضافية`}
          </div>
        </div>

        ${bonusChipsHtml}
        ${highlightHtml}
        ${showMental ? `<div style="margin-top:6px; font-size:0.68rem; color:#94a3b8;">الذهن: ${_safeEscapeHtml(debtBadge)}</div>` : ''}

        <div style="margin-top:9px; padding:8px 11px; border-radius:12px; background:rgba(15,23,42,0.84); border:1.5px solid ${accent}66;">
          <div style="display:flex; align-items:center; gap:6px; font-size:0.68rem; font-weight:800; color:${accent};">
            <span>📌 غداً</span>
            <span style="opacity:0.6;">·</span>
            <span>${_safeEscapeHtml(h.badgeAr || '')}</span>
          </div>
          <div style="font-size:0.82rem; font-weight:900; color:#f8fafc; margin-top:3px; line-height:1.35;">
            ${_safeEscapeHtml(h.icon || '✨')} ${_safeEscapeHtml(h.titleAr || '')}
          </div>
          <div style="font-size:0.7rem; color:#cbd5e1; margin-top:2px; line-height:1.35;">
            ${_safeEscapeHtml(h.hintAr || '')}
          </div>
        </div>

        <button type="button" id="azubi-sleep-continue-btn" style="
          margin-top: 11px;
          width: 100%;
          min-height: 46px;
          border: none;
          border-radius: 12px;
          padding: 10px 14px;
          background: linear-gradient(135deg, #38bdf8 0%, #0284c7 100%);
          color: #020617;
          font-size: 0.9rem;
          font-weight: 900;
          cursor: pointer;
          touch-action: manipulation;
        ">ابدأ اليوم الجديد ☀️</button>
      </div>
    `;

    let closed = false;
    const finish = () => {
      if (closed) return;
      closed = true;
      clearTimeout(this._sleepAutoTimer);
      this._sleepAutoTimer = null;
      el.style.opacity = '0';
      this._sleepFinishTimer = setTimeout(() => {
        el.remove();
        if (this._sleepCardEl === el) this._sleepCardEl = null;
        this._sleepFinishTimer = null;
        onDone?.();
      }, 300);
    };

    el.querySelector('#azubi-sleep-continue-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      finish();
    });

    document.body.appendChild(el);
    this._sleepCardEl = el;
    requestAnimationFrame(() => {
      el.style.opacity = '1';
    });
  }

  _sleep() {
    if (this._sleeping) return;
    const needs = gameState.state.player?.needs;
    if (!needs) return;
    const hour = timeSystem.getNormalizedDayTime() * 24;
    const isDaytime = hour >= 7 && hour < 21;

    const today = Math.max(1, Math.floor(Number(gameState.state.time?.day) || 1));
    const workedToday = Number(gameState.state.meta?.workedDay) === today || this._dailyTasks?.work;

    if ((needs.energy ?? 90) > 85 && isDaytime && !workedToday) {
      eventBus.emit('ui:toast', '😌 لست متعباً الآن — أنجز دوامك أو استرح مساءً');
      return;
    }

    this._sleeping = true;
    this._setCrosshairVisible(false);
    this._moveInput.x = 0;
    this._moveInput.y = 0;

    // Snapshot pre-sleep metrics for reflection summary
    const prevDay = Math.max(1, Math.floor(Number(gameState.state.time?.day) || 1));
    const prevMoney = Number(gameState.state.player?.money || 0);
    let prevDebt = 0;
    if (isFeatureEnabled('innerLifeSystem')) {
      try {
        prevDebt = Number(innerLifeSystem.getCognitiveDebt?.() ?? 0);
      } catch {
        prevDebt = 0;
      }
    }

    const fade = document.createElement('div');
    fade.style.cssText = `
      position: fixed; inset: 0; background: #000; opacity: 0;
      z-index: 90; pointer-events: none; transition: opacity 0.32s ease;
    `;
    document.body.appendChild(fade);
    this._sleepFadeEl = fade;
    requestAnimationFrame(() => {
      if (this._sleepFadeEl === fade) fade.style.opacity = '1';
    });

    this._sleepSwapTimer = setTimeout(() => {
      if (this._disposed) {
        fade.remove();
        if (this._sleepFadeEl === fade) this._sleepFadeEl = null;
        return;
      }
      if (typeof timeSystem.advanceHours === 'function') {
        timeSystem.advanceHours(8);
      }

      needs.energy = 100;
      needs.stress = Math.max(0, (needs.stress ?? 15) - 20);
      needs.hunger = Math.max(0, (needs.hunger ?? 80) - 15);
      needs.bladder = Math.max(0, (needs.bladder ?? 85) - 20);
      needs.mood = Math.min(100, (needs.mood ?? 80) + 5);

      if (isFeatureEnabled('innerLifeSystem')) {
        innerLifeSystem.applyEarlyRestBonus?.(hour);
      }

      this._dailyTasks.sleep = true;
      this._lowEnergyWarned = false;
      this._renderRoutineWidget();
      this._lighting.updateByTime(timeSystem.getNormalizedDayTime());
      this._updateAtmosphere();
      this._syncLifeKeepsakes();
      eventBus.emit('hud:refresh');

      const nextDay = Math.max(1, Math.floor(Number(gameState.state.time?.day) || prevDay));
      const afterMoney = Number(gameState.state.player?.money || 0);
      let afterDebt = prevDebt;
      if (isFeatureEnabled('innerLifeSystem')) {
        try {
          afterDebt = Number(innerLifeSystem.getCognitiveDebt?.() ?? prevDebt);
        } catch {
          afterDebt = prevDebt;
        }
      }

      const summary = buildSleepReflectionData({
        prevDay,
        nextDay,
        prevMoney,
        afterMoney,
        prevDebt,
        afterDebt
      });

      eventBus.emit('sleep:completed', summary);

      fade.remove();
      if (this._sleepFadeEl === fade) this._sleepFadeEl = null;
      this._showSleepReflectionCard(summary, () => {
        this._sleeping = false;
        this._setCrosshairVisible(true);
      });
    }, 340);
  }

  _openStairwell(startAt, onBackToApartmentCb, initialYaw = null, initialPitch = null) {
    this._setCrosshairVisible(false);
    launchStairwell({
      startAt,
      initialYaw,
      initialPitch,
      onBackToApartment: (ret = {}) => {
        this._modalOpen = false;
        this._doorTransition = false;
        this._playerRoot.position.set(-0.15, 0, 3.02);
        this._camYaw = typeof ret.yaw === 'number' ? ret.yaw : 0;
        this._camPitch = typeof ret.pitch === 'number' ? ret.pitch : -0.05;
        this._apartment?.setFrontDoorOpen?.(true, true);
        clearTimeout(this._frontDoorCloseTimer);
        this._frontDoorCloseTimer = setTimeout(() => {
          if (!this._disposed) this._apartment?.setFrontDoorOpen?.(false);
        }, 180);
        this._props?.sync();
        this._updateCamera();
        this._setCrosshairVisible(true);
        eventBus.emit('hud:refresh');
        if (typeof onBackToApartmentCb === 'function') onBackToApartmentCb();
      },
      onReachStreet: (exitInfo = {}) => {
        this._apartment?.setFrontDoorOpen?.(false, true);
        launchDoorCommute({
          initialYaw: exitInfo.yaw,
          initialPitch: exitInfo.pitch,
          onClose: (result = {}) => {
            if (result.worked) {
              this._dailyTasks.work = true;
            }
            this._props?.sync();
            this._renderRoutineWidget();
            this._lighting.updateByTime(timeSystem.getNormalizedDayTime());
            this._updateAtmosphere();
            eventBus.emit('hud:refresh');

            if (result.returnedHome) {
              this._modalOpen = true;
              this._openStairwell('bottom');
            } else {
              this._modalOpen = false;
              this._doorTransition = false;
              if (this._playerRoot.position.z > 3.02) {
                this._playerRoot.position.z = 3.02;
                this._updateCamera();
              }
              this._setCrosshairVisible(true);
            }
          }
        });
      }
    });
  }

  _handleRoomAction(targetId) {
    const player = gameState.state.player;
    const needs = player.needs;

    if (targetId === 'bed') {
      this._sleep();
      return;
    }

    if (targetId === 'espresso') {
      if (!ausbildungSystem.hasUpgrade('espresso')) {
        eventBus.emit('ui:toast', '🔒 ماكينة الإسبريسو غير مشتراة بعد — اشترِها من متجر الهاتف (140 €)!');
        return;
      }
      if (germanEconomySystem.isRuhezeit()) {
        germanEconomySystem.triggerRuhezeitNoise('espresso');
      }
      const today = Number(gameState.state.time?.day) || 1;
      const meta = (gameState.state.meta = gameState.state.meta || {});
      if (meta.lastEspressoDay === today && this._isCoffeeBuffActive()) {
        this._holdTempCoffee();
        eventBus.emit('ui:toast', '☕ تأثير الإسبريسو نشط الآن (+12% سرعة وتركيز)!');
        return;
      }
      meta.lastEspressoDay = today;
      meta.coffeeBuffUntilMs = Date.now() + 3 * 60 * 1000;
      needs.energy = Math.min(100, (needs.energy ?? 75) + 24);
      needs.focus = Math.min(100, (needs.focus ?? 70) + 15);
      needs.mood = Math.min(100, (needs.mood ?? 75) + 6);
      timeSystem.advanceMinutes(5);
      this._holdTempCoffee();
      this._renderRoutineWidget();
      audioAndPhone.playTone('cash');
      eventBus.emit('hud:refresh');
      eventBus.emit('ui:toast', '☕ إسبريسو طازج! (+24 طاقة · +15 تركيز · +12% سرعة · 5 د)');
      return;
    }

    if (targetId === 'laptop') {
      this._modalOpen = true;
      this._setCrosshairVisible(false);
      this._moveInput.x = 0;
      this._moveInput.y = 0;
      audioAndPhone.playTone('typing');

      openLaptopHubModal({
        onTaskCompleted: () => {
          this._dailyTasks.work = true;
          this._renderRoutineWidget();
        },
        onOpenShop: () => {
          this._modalOpen = false;
          this._setCrosshairVisible(true);
          audioAndPhone.openModal('shop');
        },
        onClose: () => {
          this._modalOpen = false;
          this._setCrosshairVisible(true);
          this._props?.sync();
          this._renderRoutineWidget();
          eventBus.emit('hud:refresh');
        }
      });
      return;
    }

    if (targetId === 'fridge') {
      this._openFridgeInspection();
      return;
    }

    if (targetId === 'shower') {
      const meta = (gameState.state.meta = gameState.state.meta || {});
      meta.freshBuffUntilMs = Date.now() + 4 * 60 * 1000;
      needs.hygiene = 100;
      needs.energy = Math.min(100, (needs.energy ?? 80) + 15);
      needs.stress = Math.max(0, (needs.stress ?? 15) - 15);
      needs.mood = Math.min(100, (needs.mood ?? 75) + 10);
      timeSystem.advanceMinutes(10);
      this._dailyTasks.shower = true;
      this._renderRoutineWidget();
      eventBus.emit('hud:refresh');
      eventBus.emit('ui:toast', '🚿 استحمام منعش! (+15 طاقة · +10 مزاج · -15 توتر · 10 د)');
      return;
    }

    if (targetId === 'toilet') {
      needs.bladder = 100;
      eventBus.emit('hud:refresh');
      eventBus.emit('ui:toast', '🚽 تم');
      return;
    }

    if (targetId === 'sink') {
      const today = Number(gameState.state.time?.day) || 1;
      const meta = (gameState.state.meta = gameState.state.meta || {});
      if (meta.lastSinkBonusDay !== today) {
        meta.lastSinkBonusDay = today;
        needs.hygiene = Math.min(100, (needs.hygiene ?? 85) + 12);
        timeSystem.advanceMinutes(3);
        eventBus.emit('hud:refresh');
        eventBus.emit('ui:toast', '🪥 تم تفريش الأسنان (+12 نظافة)');
      } else {
        eventBus.emit('ui:toast', '🪥 أسنانك نظيفة بالفعل اليوم!');
      }
      return;
    }

    if (targetId === 'window') {
      const open = this._apartment.toggleWindow();
      eventBus.emit('ui:toast', open ? '🪟 فتحت النافذة (هواء نقي)' : '🪟 أغلقت النافذة');
      return;
    }

    if (targetId === 'wardrobe') {
      this._apartment.toggleLamp();
      const today = Number(gameState.state.time?.day) || 1;
      const meta = (gameState.state.meta = gameState.state.meta || {});
      if (meta.lastWardrobeBonusDay !== today) {
        meta.lastWardrobeBonusDay = today;
        needs.mood = Math.min(100, (needs.mood ?? 80) + 5);
        eventBus.emit('hud:refresh');
        eventBus.emit('ui:toast', '👔 غيّرت ملابسك وضبطت الإضاءة (+5 مزاج)');
      } else {
        eventBus.emit('ui:toast', '💡 بدّلت إضاءة الغرفة');
      }
      this._updateAtmosphere();
      return;
    }

    if (targetId === 'trash') {
      // MuellTrennungModule listens on interaction:trigger and awards XP/mood/hygiene + emits world:trashSorted on finish
      return;
    }

    if (targetId === 'door') {
      if (this._doorTransition) return;
      const isOpen = this._apartment.toggleFrontDoor();
      if (isOpen) {
        eventBus.emit('ui:toast', '🚪 الباب مفتوح — امشِ للخارج نحو الدرج');
      } else {
        eventBus.emit('ui:toast', '🚪 أغلقت باب الشقة');
      }
    }
  }

  _getCanvasEl() {
    return this._renderer?.domElement || document.getElementById('game-canvas');
  }

  _setFridgeHudSuppressed(suppressed) {
    const joy = document.getElementById('joy-base');
    const dot = document.getElementById('fp-crosshair');
    const btn = document.getElementById('hud-interact-btn');
    if (suppressed) {
      if (joy) {
        joy.style.display = 'none';
        joy.style.pointerEvents = 'none';
      }
      if (dot) dot.style.display = 'none';
      if (btn) {
        btn.style.opacity = '0';
        btn.style.pointerEvents = 'none';
      }
      return;
    }
    if (!this._active || this._modalOpen || this._sleeping || isFullScreenUIOverlayOpen()) return;
    if (joy) {
      joy.style.display = 'flex';
      joy.style.pointerEvents = 'auto';
    }
    if (dot) dot.style.display = this._crosshairHud ? 'none' : 'block';
  }

  _removeFridgeUI() {
    if (this._fridgeUI) {
      this._fridgeUI.remove();
      this._fridgeUI = null;
    }
    this._fridgeCloseBtn = null;
    this._fridgeActionBtn = null;
    this._fridgeChipsEl = null;
    this._fridgeHintEl = null;
  }

  _renderFridgeItemChips(selectedItem) {
    if (!this._fridgeChipsEl) return;
    const items = this._fridgeCtrl?.getVisibleItems?.() || [];
    if (items.length === 0) {
      this._fridgeChipsEl.innerHTML = '';
      this._fridgeChipsEl.style.display = 'none';
      return;
    }
    const shortLabels = {
      pasta_box: '🍝 باستا',
      egg_carton: '🥚 بيض',
      milk_carton: '🥛 حليب',
      chicken_box: '🍗 دجاج',
      apfelschorle: '🧃 عصير',
      yogurt_cup: '🥄 زبادي',
      gouda_cheese: '🧀 جبنة'
    };
    this._fridgeChipsEl.style.display = 'flex';
    this._fridgeChipsEl.innerHTML = items.map((it) => {
      const active = selectedItem && selectedItem.id === it.id;
      const lbl = shortLabels[it.id] || it.titleAr || it.id;
      return `<button type="button" data-fridge-chip="${it.id}" style="
        pointer-events: auto;
        border: 1.5px solid ${active ? '#38bdf8' : 'rgba(148,163,184,0.45)'};
        background: ${active ? 'rgba(2,132,199,0.92)' : 'rgba(15,23,42,0.86)'};
        color: #f8fafc;
        border-radius: 999px;
        padding: 6px 12px;
        font-size: 0.76rem;
        font-weight: 800;
        cursor: pointer;
        white-space: nowrap;
        flex: 0 0 auto;
        touch-action: manipulation;
        box-shadow: ${active ? '0 0 12px rgba(56,189,248,0.55)' : '0 4px 12px rgba(0,0,0,0.3)'};
      ">${lbl}</button>`;
    }).join('');

    this._fridgeChipsEl.querySelectorAll('[data-fridge-chip]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const key = btn.dataset.fridgeChip;
        const found = items.find((it) => it.id === key);
        if (!found) return;
        audioAndPhone.playTone('click');
        this._fridgeCtrl?.selectItem?.(found);
        this._updateFridgeUIState(getFridgeMeals(), found);
      });
    });
  }

  _mountFridgeUI(meals) {
    this._removeFridgeUI();
    const wrap = document.createElement('div');
    wrap.id = 'fridge-inspect-ui';
    wrap.dir = 'rtl';
    wrap.style.cssText = `
      position: fixed;
      inset: 0;
      z-index: 62;
      pointer-events: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    `;
    wrap.innerHTML = `
      <button type="button" id="fridge-close-btn" style="
        position: fixed;
        top: calc(76px + env(safe-area-inset-top, 0px));
        left: 50%;
        transform: translateX(-50%);
        pointer-events: auto;
        border: 1.5px solid rgba(148, 163, 184, 0.55);
        background: rgba(15, 23, 42, 0.9);
        color: #f8fafc;
        border-radius: 999px;
        padding: 8px 18px;
        font-size: 0.82rem;
        font-weight: 800;
        cursor: pointer;
        backdrop-filter: blur(8px);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
        touch-action: manipulation;
      ">✕ إغلاق الثلاجة</button>

      <div id="fridge-bottom-bar" style="
        position: fixed;
        left: 50%;
        bottom: calc(86px + env(safe-area-inset-bottom, 0px));
        transform: translateX(-50%);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        max-width: 96vw;
        pointer-events: none;
      ">
        <button type="button" id="fridge-action-btn" style="
          display: none;
          pointer-events: auto;
          border: 1.5px solid rgba(74, 222, 128, 0.72);
          background: linear-gradient(135deg, #22c55e, #15803d);
          color: #022c22;
          border-radius: 999px;
          padding: 10px 20px;
          font-size: 0.86rem;
          font-weight: 900;
          cursor: pointer;
          box-shadow: 0 10px 28px rgba(22, 163, 74, 0.42);
          touch-action: manipulation;
          white-space: nowrap;
        "></button>
        <div id="fridge-item-chips" style="
          display: none;
          flex-wrap: nowrap;
          gap: 6px;
          max-width: 94vw;
          overflow-x: auto;
          padding: 2px 4px;
          pointer-events: auto;
          -webkit-overflow-scrolling: touch;
        "></div>
        <div id="fridge-hint-pill" style="
          background: rgba(15, 23, 42, 0.84);
          border: 1px solid rgba(148, 163, 184, 0.35);
          color: #e2e8f0;
          border-radius: 999px;
          padding: 6px 14px;
          font-size: 0.76rem;
          font-weight: 700;
          white-space: nowrap;
          backdrop-filter: blur(6px);
          pointer-events: none;
        "></div>
      </div>
    `;
    document.body.appendChild(wrap);
    this._fridgeUI = wrap;
    this._fridgeCloseBtn = wrap.querySelector('#fridge-close-btn');
    this._fridgeActionBtn = wrap.querySelector('#fridge-action-btn');
    this._fridgeChipsEl = wrap.querySelector('#fridge-item-chips');
    this._fridgeHintEl = wrap.querySelector('#fridge-hint-pill');

    this._fridgeCloseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this._closeFridgeInspection();
    });
    this._fridgeActionBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const sel = this._fridgeCtrl?.getSelectedItem?.();
      if (sel) this._confirmFridgeItem(sel);
    });

    this._updateFridgeUIState(meals, null);
  }

  _updateFridgeUIState(meals, selectedItem) {
    if (this._fridgeActionBtn) {
      if (selectedItem) {
        this._fridgeActionBtn.textContent = selectedItem.actionLabel;
        this._fridgeActionBtn.style.display = 'inline-flex';
      } else {
        this._fridgeActionBtn.style.display = 'none';
      }
    }
    this._renderFridgeItemChips(selectedItem);
    if (this._fridgeHintEl) {
      if (selectedItem) {
        this._fridgeHintEl.textContent =
          selectedItem.kind === 'meal'
            ? `${selectedItem.titleAr} · يستهلك وجبة واحدة على الموقد`
            : `${selectedItem.titleAr} · وجبة سريعة من الثلاجة`;
      } else if (meals > 0) {
        this._fridgeHintEl.textContent = `🧊 اضغط على أي وجبة بالثلاجة (${meals} متوفرة)`;
      } else {
        this._fridgeHintEl.textContent = '🛒 الثلاجة فاضية — اشترِ أغراض من EDEKA أو اطلب بالهاتف';
      }
    }
  }

  _openFridgeInspection() {
    if (this._fridgeMode !== 'closed' || this._sleeping || this._doorTransition) return;
    const meals = this._fridgeCtrl ? this._fridgeCtrl.sync() : getFridgeMeals();

    this._savedCamPos.copy(this.camera.position);
    this._savedCamQuat.copy(this.camera.quaternion);
    this._fridgeMode = 'opening';
    this._fridgeAnimElapsed = 0;
    this._modalOpen = true;
    this._moveInput.x = 0;
    this._moveInput.y = 0;
    this._velocity.set(0, 0);
    this._isDragging = false;
    this._dragPointerId = null;
    this._fridgeTapStart = null;
    this._lastFridgeTapAt = 0;
    this._activeInteractId = null;
    this._lastInteractLabel = '';
    eventBus.emit('interaction:available', null);

    this._setCrosshairVisible(false);
    this._setFridgeHudSuppressed(true);
    this._apartment?.setFridgeOpen?.(true);
    audioAndPhone.playTone('fridgeOpen');
    this._mountFridgeUI(meals);
  }

  _closeFridgeInspection(instant = false) {
    if (this._fridgeMode === 'closed') return;
    this._fridgeCtrl?.clearSelection?.();
    this._removeFridgeUI();
    this._apartment?.setFridgeOpen?.(false, instant);
    if (!instant) audioAndPhone.playTone('fridgeClose');

    if (instant) {
      this._fridgeMode = 'closed';
      this._fridgeAnimElapsed = 0;
      this.camera.position.copy(this._savedCamPos);
      this.camera.quaternion.copy(this._savedCamQuat);
      this.camera.updateMatrixWorld();
      this._modalOpen = false;
      this._setFridgeHudSuppressed(false);
      this._setCrosshairVisible(true);
      this._renderRoutineWidget();
      return;
    }

    this._fridgeMode = 'closing';
    this._fridgeAnimElapsed = 0;
  }

  _confirmFridgeItem(item) {
    if (!item) return;
    const meals = getFridgeMeals();
    if (meals <= 0) {
      this._fridgeCtrl?.sync?.();
      this._updateFridgeUIState(0, null);
      eventBus.emit('ui:toast', '🛒 الثلاجة فاضية! انزل للشارع وادخل سوبرماركت EDEKA');
      return;
    }

    if (item.kind === 'meal') {
      if (germanEconomySystem.isRuhezeit()) {
        germanEconomySystem.triggerRuhezeitNoise('cooking');
      }
      const recipeIdx = typeof item.recipeIdx === 'number' ? item.recipeIdx : 0;
      audioAndPhone.playTone('fridgeClose');
      this._closeFridgeInspection(true);
      this._modalOpen = true;
      this._setCrosshairVisible(false);
      this._setFridgeHudSuppressed(true);

      openKitchenCook3D({
        recipeIdx,
        onClose: () => {
          this._fridgeCtrl?.sync?.();
          if (timeSystem.getNormalizedDayTime() * 24 < 12) this._dailyTasks.breakfast = true;
          else this._dailyTasks.dinner = true;
          this._modalOpen = false;
          this._setFridgeHudSuppressed(false);
          this._setCrosshairVisible(true);
          this._renderRoutineWidget();
          eventBus.emit('hud:refresh');
        }
      });
      return;
    }

    // Quick snack / chilled drink directly from shelf
    const p = gameState.state.player;
    const needs = p?.needs || {};
    if ((needs.hunger ?? 80) > 94 && (needs.energy ?? 85) > 94) {
      eventBus.emit('ui:toast', '😌 لست جائعاً أو متعباً الآن');
      return;
    }

    addFridgeMeals(-1);
    if (p?.needs) {
      if (item.hunger) p.needs.hunger = Math.min(100, (p.needs.hunger ?? 70) + item.hunger);
      if (item.energy) p.needs.energy = Math.min(100, (p.needs.energy ?? 80) + item.energy);
      if (item.mood) p.needs.mood = Math.min(100, (p.needs.mood ?? 75) + item.mood);
    }
    if (item.addPfand) addPfandBottles(item.addPfand);
    if (timeSystem.getNormalizedDayTime() * 24 < 12) this._dailyTasks.breakfast = true;
    else this._dailyTasks.dinner = true;
    this._renderRoutineWidget();
    audioAndPhone.playTone('cash');

    const left = this._fridgeCtrl ? this._fridgeCtrl.sync() : getFridgeMeals();
    this._fridgeCtrl?.clearSelection?.();
    this._updateFridgeUIState(left, null);
    eventBus.emit('hud:refresh');
    if (this._fridgeMode !== 'closed') this._setFridgeHudSuppressed(true);
    eventBus.emit('ui:toast', item.toastMsg || '🍽️ بالهنا والشفا!');
  }

  _handleFridgeTap(e) {
    if (this._fridgeMode !== 'opening' && this._fridgeMode !== 'inspecting') return;
    if (e.target?.closest?.('button, #azubi-gta-phone, #azubi-routine-box, #fridge-item-chips, #fridge-close-btn, #fridge-action-btn')) return;
    const now = performance.now();
    if (this._lastFridgeTapAt && now - this._lastFridgeTapAt < 220) return;
    const canvasEl = this._getCanvasEl();
    if (!canvasEl || !this._fridgeCtrl) return;

    const rect = canvasEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const clientX = e.clientX ?? e.changedTouches?.[0]?.clientX;
    const clientY = e.clientY ?? e.changedTouches?.[0]?.clientY;
    if (typeof clientX !== 'number' || typeof clientY !== 'number') return;

    this._lastFridgeTapAt = now;
    this._fridgeNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this._fridgeNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    const hit = this._fridgeCtrl.pick(this._fridgeRaycaster, this._fridgeNdc, this.camera);
    if (!hit) return;

    if (hit.kind === 'door') {
      this._closeFridgeInspection();
    } else if (hit.kind === 'sticky') {
      audioAndPhone.playTone('click');
      eventBus.emit('ui:toast', '🛒 الثلاجة فاضية! انزل لـ EDEKA أو اطلب من Lieferando بالهاتف');
    } else if (hit.kind === 'water') {
      audioAndPhone.playTone('click');
      const needs = gameState.state.player?.needs;
      if (needs) needs.mood = Math.min(100, (needs.mood ?? 75) + 2);
      eventBus.emit('ui:toast', '💧 آخر قنينة مي بالثلاجة — انزل لـ EDEKA لتعبّي الثلاجة!');
    } else if (hit.kind === 'item' && hit.item) {
      audioAndPhone.playTone('click');
      this._fridgeCtrl.selectItem(hit.item);
      this._updateFridgeUIState(getFridgeMeals(), hit.item);
    }
  }

  _updateFridgeInspection(dt) {
    if (this._fridgeMode === 'closed') return;
    this._fridgeTime += dt;
    this._fridgeAnimElapsed += dt;
    this._fridgeCtrl?.update?.(this._fridgeTime);

    const k = 1 - Math.exp(-8.5 * dt);
    if (this._fridgeMode === 'opening' || this._fridgeMode === 'inspecting') {
      this.camera.position.lerp(this._fridgeCamPos, k);
      this.camera.quaternion.slerp(this._fridgeCamQuat, k);
      this.camera.updateMatrixWorld();
      if (
        this._fridgeMode === 'opening' &&
        (this._fridgeAnimElapsed > 0.45 || this.camera.position.distanceTo(this._fridgeCamPos) < 0.015)
      ) {
        this._fridgeMode = 'inspecting';
      }
    } else if (this._fridgeMode === 'closing') {
      this.camera.position.lerp(this._savedCamPos, k);
      this.camera.quaternion.slerp(this._savedCamQuat, k);
      this.camera.updateMatrixWorld();
      const dist = this.camera.position.distanceTo(this._savedCamPos);
      const ang = this.camera.quaternion.angleTo(this._savedCamQuat);
      if ((dist < 0.015 && ang < 0.025) || this._fridgeAnimElapsed > 0.65) {
        this.camera.position.copy(this._savedCamPos);
        this.camera.quaternion.copy(this._savedCamQuat);
        this.camera.updateMatrixWorld();
        this._fridgeMode = 'closed';
        this._fridgeAnimElapsed = 0;
        this._modalOpen = false;
        this._setFridgeHudSuppressed(false);
        this._setCrosshairVisible(true);
        this._renderRoutineWidget();
      }
    }
  }

  _bindEvents() {
    this._unsubTime = eventBus.on('time:tick', () => {
      this._lighting.updateByTime(timeSystem.getNormalizedDayTime());
      this._updateAtmosphere();
    });

    this._unsubNewDay = eventBus.on('time:newDay', () => {
      this._dailyTasks = {
        wake: true,
        shower: false,
        breakfast: false,
        work: false,
        dinner: false,
        sleep: false
      };
      if (gameState.state.meta) gameState.state.meta.dailyTasks = this._dailyTasks;
      this._renderRoutineWidget();
      if (isFeatureEnabled('innerLifeSystem')) {
        eventBus.emit('innerLife:calmBreak', { relief: 8, reason: 'bedroom_rest' });
      }
      this._updateAtmosphere();
      this._syncLifeKeepsakes();
    });

    this._unsubUpgrades = eventBus.on('upgrades:changed', () => {
      this._props?.sync();
      this._visualUpgrade?.refreshMaterials?.();
      this._updateAtmosphere();
      this._syncLifeKeepsakes();
    });

    this._unsubDebtChanged = isFeatureEnabled('innerLifeSystem')
      ? eventBus.on('innerLife:debtChanged', () => this._updateAtmosphere())
      : null;

    this._unsubHousingUpgraded = isFeatureEnabled('dynamicEconomyPulseSystem')
      ? eventBus.on('economy:housingUpgraded', () => {
          this._updateAtmosphere();
          this._syncLifeKeepsakes();
        })
      : null;

    this._unsubCareerPathChanged = isFeatureEnabled('careerPathSystem')
      ? eventBus.on('career:pathChanged', () => this._syncLifeKeepsakes())
      : null;

    this._unsubCrisisResolved = isFeatureEnabled('npcLifeLoopSystem')
      ? eventBus.on('npcCrisis:resolved', () => this._syncLifeKeepsakes())
      : null;

    this._unsubMemoryRecorded = isFeatureEnabled('worldMemorySystem')
      ? eventBus.on('memory:recorded', () => this._syncLifeKeepsakes())
      : null;

    this._unsubHudRefresh = eventBus.on('hud:refresh', () => {
      if (!this._active) return;
      this._props?.sync();
      this._syncLifeKeepsakes();
      const meals = this._fridgeCtrl?.sync?.();
      if (this._fridgeMode !== 'closed') {
        this._setFridgeHudSuppressed(true);
        this._updateFridgeUIState(typeof meals === 'number' ? meals : getFridgeMeals(), this._fridgeCtrl?.getSelectedItem?.() || null);
      }
    });

    this._unsubMove = eventBus.on('input:move', ({ x, y }) => {
      if (!this._active || this._modalOpen || this._sleeping || this._fridgeMode !== 'closed' || isFullScreenUIOverlayOpen()) return;
      this._moveInput.x = x || 0;
      this._moveInput.y = y || 0;
    });

    this._unsubTrigger = eventBus.on('interaction:trigger', (target) => {
      if (!this._active || !target || this._modalOpen || this._sleeping || this._fridgeMode !== 'closed' || isFullScreenUIOverlayOpen()) return;
      if (target.id === 'radiator') return;
      this._handleRoomAction(target.id);
    });

    this._unsubLaptopClose = eventBus.on('laptop:close', () => {
      if (!this._active || this._fridgeMode !== 'closed') return;
      if (document.querySelector('.gs-root, .st-root, .wi-root, .ed-root, .kc3d-root')) return;
      this._modalOpen = false;
      if (!isFullScreenUIOverlayOpen()) {
        this._setCrosshairVisible(true);
      }
      this._renderRoutineWidget();
    });

    this._onPointerDown = (e) => {
      if (!this._active) return;
      if (this._fridgeMode === 'opening' || this._fridgeMode === 'inspecting') {
        this._fridgeTapStart = { x: e.clientX, y: e.clientY };
        return;
      }
      if (this._modalOpen || isFullScreenUIOverlayOpen()) return;
      if (e.target.closest('button, #joy-base, .hud-pill, #azubi-routine-box, #azubi-gta-phone')) return;
      if (this._isDragging) return;
      this._isDragging = true;
      this._dragPointerId = e.pointerId;
      this._lastPointer = { x: e.clientX, y: e.clientY };
    };

    this._onPointerMove = (e) => {
      if (!this._active || this._modalOpen || isFullScreenUIOverlayOpen()) return;
      if (!this._isDragging || e.pointerId !== this._dragPointerId) return;
      const dx = e.clientX - this._lastPointer.x;
      const dy = e.clientY - this._lastPointer.y;
      this._lastPointer = { x: e.clientX, y: e.clientY };

      this._camYaw -= dx * 0.0055;
      this._camPitch = THREE.MathUtils.clamp(this._camPitch - dy * 0.0045, -1.05, 1.05);
    };

    this._onPointerUp = (e) => {
      if (this._fridgeMode === 'opening' || this._fridgeMode === 'inspecting') {
        const st = this._fridgeTapStart;
        this._fridgeTapStart = null;
        if (!st || Math.hypot(e.clientX - st.x, e.clientY - st.y) < 28) {
          this._handleFridgeTap(e);
        }
        return;
      }
      if (e.pointerId !== this._dragPointerId) return;
      this._isDragging = false;
      this._dragPointerId = null;
    };

    this._onCanvasClick = (e) => {
      if (this._fridgeMode === 'opening' || this._fridgeMode === 'inspecting') {
        this._handleFridgeTap(e);
      }
    };

    window.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
    window.addEventListener('click', this._onCanvasClick);
  }

  update(dt = 0.016) {
    const safeDt = Math.min(dt, 0.05);
    this._apartment?.update?.(safeDt);
    this._props?.update?.(safeDt);

    if (!this._active && document.getElementById('hud-interact-btn')) {
      this._activate();
    }

    if (this._fridgeMode !== 'closed') {
      this._updateFridgeInspection(safeDt);
      return;
    }

    if (this._modalOpen) return;

    if (!this._active) {
      this._updateCamera();
      return;
    }

    this._updateMovement(safeDt);
    this._updateCamera();

    const spd = Math.hypot(this._velocity.x, this._velocity.y);
    const moving = spd > 0.05;
    this._hands?.update(safeDt, {
      moving,
      speed: spd * this._baseMoveSpeed,
      bobTime: this._bobTime
    });
    this._heldItem?.update(safeDt, { moving, bobTime: this._bobTime });

    this._checkInteractions();
    this._updateNeedsLive(safeDt);
    this._savePosition();

    this._objEmitAccum += safeDt;
    if (this._objEmitAccum >= 0.2) {
      this._objEmitAccum = 0;
      if (!this._objPosePayload) {
        this._objPosePayload = { scene: 'apartment', x: 0, z: 0, yaw: 0 };
      }
      this._objPosePayload.x = this._playerRoot.position.x;
      this._objPosePayload.z = this._playerRoot.position.z;
      this._objPosePayload.yaw = this._camYaw;
      eventBus.emit('hud:objectivePose', this._objPosePayload);
    }
  }

  resize(width, height) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  onResize(width, height) {
    this.resize(width, height);
  }

  destroy() {
    this._disposed = true;
    this._active = false;
    clearTimeout(this._heldClearTimer);
    clearTimeout(this._frontDoorCloseTimer);
    clearTimeout(this._crossfadeTimer1);
    clearTimeout(this._crossfadeTimer2);
    this._crossfadeVeil?.remove();
    this._crossfadeVeil = null;
    this._clearSleepUI();
    this._sleeping = false;
    this._removeFridgeUI();
    this._fridgeMode = 'closed';
    this._fridgeCtrl?.dispose?.();
    this._fridgeCtrl = null;
    closeKitchenCook3D();
    this._crosshairHud?.destroy();
    this._crosshairHud = null;
    const legacyDot = document.getElementById('fp-crosshair');
    if (legacyDot) legacyDot.style.display = 'block';
    closeLaptopHubModal();
    closeLifeEconomyModals();
    destroyStairwell();
    destroyDoorCommute();
    this._heldItem?.dispose();
    this._hands?.dispose();
    this._props?.dispose();
    this._visualUpgrade?.dispose();
    if (this._active) this._savePosition();
    if (this._extrasMounted) audioAndPhone.unmount();
    if (this._unsubTime) this._unsubTime();
    if (this._unsubNewDay) this._unsubNewDay();
    if (this._unsubUpgrades) this._unsubUpgrades();
    if (this._unsubDebtChanged) this._unsubDebtChanged();
    if (this._unsubHousingUpgraded) this._unsubHousingUpgraded();
    if (this._unsubCareerPathChanged) this._unsubCareerPathChanged();
    if (this._unsubCrisisResolved) this._unsubCrisisResolved();
    if (this._unsubMemoryRecorded) this._unsubMemoryRecorded();
    if (this._unsubHudRefresh) this._unsubHudRefresh();
    if (this._unsubMove) this._unsubMove();
    if (this._unsubTrigger) this._unsubTrigger();
    if (this._unsubLaptopClose) this._unsubLaptopClose();
    window.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    window.removeEventListener('click', this._onCanvasClick);
    const canvasEl = this._getCanvasEl();
    if (canvasEl) canvasEl.style.filter = 'none';
    this._routineBox?.remove();
    if (this._keepsakesGroup) {
      this._keepsakesGroup.parent?.remove(this._keepsakesGroup);
      this._keepsakesGroup = null;
    }
    this._keepsakes = null;
    this._keepsakeGeos.forEach((g) => {
      if (g && !g.userData?._sharedCache && typeof g.dispose === 'function') g.dispose();
    });
    this._keepsakeGeos = [];
    this._keepsakeMats.forEach((m) => {
      if (m && !m.userData?._sharedCache && typeof m.dispose === 'function') m.dispose();
    });
    this._keepsakeMats = [];
    this._keepsakeTexs.forEach((t) => {
      if (t && !t.userData?._sharedCache && typeof t.dispose === 'function') t.dispose();
    });
    this._keepsakeTexs = [];
    this._plaqueCanvas = null;
    this._plaqueTex = null;
    this._apartment?.dispose();
    this._lighting?.dispose?.();
    this._textures.forEach((t) => {
      if (t && !t.userData?._sharedCache && typeof t.dispose === 'function') t.dispose();
    });
    this._textures = [];
  }

  dispose() {
    this.destroy();
  }
}
