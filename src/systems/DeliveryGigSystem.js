import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { germanEconomySystem } from './GermanEconomySystem.js';
import { dynamicEconomyPulseSystem } from './DynamicEconomyPulseSystem.js';
import { isFeatureEnabled } from '../core/FeatureFlags.js';

/**
 * DeliveryGigSystem.js
 * Real-time in-world 3D delivery gig ("Liefer-Blitz") inside GermanStreetScene.js.
 * - Zero blocking modals, zero per-frame allocations, shared cached beacon geometry/materials.
 * - Pickups: Döner (open daily incl. Sundays!), Bäckerei, Café.
 * - Drop-offs: real street doorways with glowing 3D ring + vertical light beacon.
 * - Payouts logged cleanly into germanEconomySystem / Sparkasse transaction ledger.
 */

const PICKUP_SHOPS = [
  { id: 'doener', nameAr: 'Döner & Imbiss', nameDe: 'Döner & Imbiss', icon: '🥙', x: 19.2, z: 4.5, openSunday: true },
  { id: 'bakery', nameAr: 'Bäckerei Müller', nameDe: 'Bäckerei Müller', icon: '🥨', x: -5.2, z: 4.5, openSunday: false },
  { id: 'cafe', nameAr: 'Café am Markt', nameDe: 'Café am Markt', icon: '☕', x: 0.6, z: -8.6, openSunday: true }
];

const DROPOFF_DOORS = [
  { id: 'nr14', nameAr: 'بناية Nr. 14', nameDe: 'Haus Nr. 14', x: -15.5, z: 4.7 },
  { id: 'spaeti', nameAr: 'جانب Späti (West)', nameDe: 'Lindenstraße West', x: -24.8, z: 4.7 },
  { id: 'apotheke', nameAr: 'مدخل Apotheke', nameDe: 'Apotheke Eingang', x: 7.5, z: 4.7 },
  { id: 'sparkasse', nameAr: 'مدخل Sparkasse', nameDe: 'Sparkasse Eingang', x: -19.8, z: -8.8 },
  { id: 'edeka', nameAr: 'ساحة EDEKA', nameDe: 'EDEKA Vorplatz', x: 10.8, z: -8.8 },
  { id: 'busstop', nameAr: 'موقف الباص 42', nameDe: 'Haltestelle Bus 42', x: 10.6, z: 2.8 },
  { id: 'east_apt', nameAr: 'بناية الشرق (Ost)', nameDe: 'Ost-Eingang', x: 22.8, z: -8.6 },
  { id: 'west_apt', nameAr: 'الشارع الغربي (Nr. 2)', nameDe: 'Lindenstraße Nr. 2', x: -24.0, z: -8.6 }
];

let _beaconCache = null;

function _markShared(obj) {
  if (obj && obj.userData) obj.userData._sharedCache = true;
  return obj;
}

function getSharedBeaconAssets() {
  if (_beaconCache) return _beaconCache;

  const ringGeo = _markShared(new THREE.RingGeometry(0.68, 0.96, 32));
  const innerGeo = _markShared(new THREE.RingGeometry(0.18, 0.56, 24));
  const pillarGeo = _markShared(new THREE.CylinderGeometry(0.46, 0.62, 5.2, 16, 1, true));
  const handBagGeo = _markShared(new RoundedBoxGeometry(0.24, 0.22, 0.18, 2, 0.025));

  const mPickupRing = _markShared(new THREE.MeshBasicMaterial({ color: '#f97316', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
  const mPickupPillar = _markShared(new THREE.MeshBasicMaterial({ color: '#fb923c', transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }));
  const mDropRing = _markShared(new THREE.MeshBasicMaterial({ color: '#22c55e', transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false }));
  const mDropPillar = _markShared(new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0.20, side: THREE.DoubleSide, depthWrite: false }));
  const mHandBag = _markShared(new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.55, metalness: 0.06 }));

  _beaconCache = {
    geo: { ringGeo, innerGeo, pillarGeo, handBagGeo },
    mat: { mPickupRing, mPickupPillar, mDropRing, mDropPillar, mHandBag }
  };
  return _beaconCache;
}

export function getDeliveryStats() {
  const meta = (gameState.state.meta = gameState.state.meta || {});
  return {
    completed: Number(meta.deliveriesCompleted) || 0,
    streak: Number(meta.deliveryStreak) || 0
  };
}

export class DeliveryGigSystem {
  constructor(opts = {}) {
    this._streetGroup = opts.streetGroup || opts.scene;
    this._camera = opts.camera;
    this._rootEl = opts.rootEl;
    this._tr = opts.tr || ((ar) => ar);
    this._toast = opts.toast || ((m) => eventBus.emit('ui:toast', m));
    this._onHudRefresh = opts.onHudRefresh || (() => {});
    this._onSfx = opts.onSfx || (() => {});
    this._onBagChange = opts.onBagChange || (() => {});
    this._isScooterRiding = opts.isScooterRiding || (() => false);

    this._assets = getSharedBeaconAssets();
    this._active = false;
    this._stage = 'idle'; // 'idle' | 'toPickup' | 'toDropoff'
    this._currentOrder = null;
    this._timeLeft = 0;
    this._totalTime = 60;
    this._lastUiSec = -1;
    this._lastUiDist = -1;
    this._lastUiArrow = '';
    this._lastPickupId = '';
    this._lastDropId = '';

    // 3D Beacon Group (reused across every order — zero per-frame allocations)
    this._beacon = new THREE.Group();
    const { geo, mat } = this._assets;
    this._ringMesh = new THREE.Mesh(geo.ringGeo, mat.mPickupRing);
    this._ringMesh.rotation.x = -Math.PI / 2;
    this._ringMesh.position.y = 0.04;
    this._beacon.add(this._ringMesh);

    this._innerMesh = new THREE.Mesh(geo.innerGeo, mat.mPickupRing);
    this._innerMesh.rotation.x = -Math.PI / 2;
    this._innerMesh.position.y = 0.05;
    this._beacon.add(this._innerMesh);

    this._pillarMesh = new THREE.Mesh(geo.pillarGeo, mat.mPickupPillar);
    this._pillarMesh.position.y = 2.6;
    this._beacon.add(this._pillarMesh);

    this._beacon.visible = false;
    this._streetGroup.add(this._beacon);

    // Optional on-foot carried thermal bag attached to lower-right camera view
    this._handBag = new THREE.Mesh(geo.handBagGeo, mat.mHandBag);
    this._handBag.position.set(0.28, -0.34, -0.52);
    this._handBag.rotation.set(0.18, -0.32, 0.08);
    this._handBag.visible = false;
    this._camera?.add(this._handBag);

    this._buildUI();

    // Listen to Phone UI quick-toggle event
    this._unsubToggle = eventBus.on('delivery:toggleShift', (preferredShopId) => {
      if (this._active) this.stopShift();
      else this.startShift(preferredShopId || null);
    });
  }

  _buildUI() {
    if (!document.getElementById('gs-delivery-styles')) {
      const st = document.createElement('style');
      st.id = 'gs-delivery-styles';
      st.textContent = `
        .lb-pill {
          position: relative;
          top: auto;
          left: auto;
          transform: none;
          z-index: 11;
          display: none;
          align-items: center;
          gap: 7px;
          padding: 5px 11px;
          border-radius: 999px;
          background: rgba(15, 23, 42, 0.88);
          border: 1px solid rgba(249, 115, 22, 0.65);
          box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4);
          color: #f8fafc;
          font-size: 0.74rem;
          font-weight: 800;
          white-space: nowrap;
          pointer-events: auto !important;
          max-width: 92vw;
        }
        .gs-root > .lb-pill {
          position: absolute;
          top: calc(74px + env(safe-area-inset-top, 0px));
          left: 50%;
          transform: translateX(-50%);
        }
        .lb-pill.visible { display: inline-flex; }
        .lb-pill.dropoff { border-color: rgba(34, 197, 94, 0.7); }
        .lb-pill.late { border-color: rgba(239, 68, 68, 0.75); }
        .lb-heat {
          width: 40px;
          height: 5px;
          border-radius: 99px;
          background: rgba(255, 255, 255, 0.16);
          overflow: hidden;
        }
        .lb-heat-fill {
          height: 100%;
          width: 100%;
          background: #22c55e;
          transition: width 0.25s linear;
        }
        .lb-end-btn {
          background: rgba(239, 68, 68, 0.22);
          border: 1px solid rgba(248, 113, 113, 0.55);
          color: #fecaca;
          border-radius: 999px;
          padding: 2px 7px;
          font-size: 0.66rem;
          font-weight: 800;
          cursor: pointer;
        }
        .lb-shift-btn {
          display: none;
          background: linear-gradient(135deg, #f97316, #ea580c);
          color: #fff;
          border: 1.5px solid rgba(255, 255, 255, 0.55);
          padding: 8px 14px;
          border-radius: 12px;
          font-size: 0.78rem;
          font-weight: 800;
          cursor: pointer;
          pointer-events: auto !important;
          box-shadow: 0 6px 18px rgba(234, 88, 12, 0.42);
        }
        .lb-shift-btn.visible { display: inline-flex; align-items: center; gap: 6px; }
      `;
      document.head.appendChild(st);
    }

    const pill = document.createElement('div');
    pill.className = 'lb-pill';
    pill.id = 'lb-pill';
    pill.innerHTML = `
      <span id="lb-icon">🛵</span>
      <span id="lb-arrow">↑</span>
      <span id="lb-target">--</span>
      <span id="lb-dist" style="color:#38bdf8;">0m</span>
      <span id="lb-timer" style="color:#fbbf24; font-variant-numeric:tabular-nums;">60s</span>
      <span class="lb-heat"><span class="lb-heat-fill" id="lb-heat-fill"></span></span>
      <span id="lb-streak" style="color:#4ade80; display:none;">🔥×0</span>
      <button type="button" class="lb-end-btn" id="lb-end-btn">${this._tr('إنهاء', 'Ende', 'End')}</button>
    `;
    const topStack = this._rootEl.querySelector('#gs-top-stack');
    (topStack || this._rootEl).appendChild(pill);
    this._pillEl = pill;
    this._elIcon = pill.querySelector('#lb-icon');
    this._elArrow = pill.querySelector('#lb-arrow');
    this._elTarget = pill.querySelector('#lb-target');
    this._elDist = pill.querySelector('#lb-dist');
    this._elTimer = pill.querySelector('#lb-timer');
    this._elHeatFill = pill.querySelector('#lb-heat-fill');
    this._elStreak = pill.querySelector('#lb-streak');

    this._onEndClick = () => this.stopShift();
    pill.querySelector('#lb-end-btn').addEventListener('click', this._onEndClick);

    const actionWrap = this._rootEl.querySelector('.gs-action-wrap');
    if (actionWrap) {
      const shiftBtn = document.createElement('button');
      shiftBtn.type = 'button';
      shiftBtn.className = 'lb-shift-btn';
      shiftBtn.id = 'lb-shift-btn';
      shiftBtn.textContent = this._tr('🛵 بدء توصيل الطلبات (Liefer-Blitz)', '🛵 Liefer-Blitz starten', '🛵 Start Delivery (Liefer-Blitz)');
      this._onShiftBtnClick = () => this.startShift(this._nearbyShopIdForBtn);
      shiftBtn.addEventListener('click', this._onShiftBtnClick);
      actionWrap.appendChild(shiftBtn);
      this._shiftBtn = shiftBtn;
    }
    this._nearbyShopIdForBtn = null;
  }

  isActive() {
    return this._active;
  }

  _isShopOpen(shopId) {
    if (!shopId) return false;
    if (typeof germanEconomySystem.isShopOpen === 'function') {
      return germanEconomySystem.isShopOpen(shopId);
    }
    const isSunday = germanEconomySystem.isSunday();
    if (shopId === 'bakery') return germanEconomySystem.isBakeryOpen();
    const shop = PICKUP_SHOPS.find((s) => s.id === shopId);
    return shop ? (!isSunday || shop.openSunday) : false;
  }

  _availableShops() {
    return PICKUP_SHOPS.filter((s) => this._isShopOpen(s.id));
  }

  startShift(preferredShopId = null) {
    const shops = this._availableShops();
    if (!shops.length) {
      this._onSfx('warn');
      this._toast(this._tr('🔒 المحلات مغلقة الآن — لا توجد طلبات توصيل متاحة', '🔒 Alle Läden sind geschlossen', '🔒 All shops are closed right now'));
      return;
    }
    if (preferredShopId && !this._isShopOpen(preferredShopId)) {
      this._onSfx('warn');
      this._toast(this._tr('🔒 هذا المحل مغلق الآن', '🔒 Dieser Laden ist geschlossen', '🔒 This shop is closed right now'));
      return;
    }
    this._active = true;
    this._queueNextOrder(preferredShopId);
    this._onSfx('scan');
  }

  stopShift() {
    if (!this._active) return;
    this._active = false;
    this._stage = 'idle';
    this._currentOrder = null;
    this._beacon.visible = false;
    this._handBag.visible = false;
    this._onBagChange(false);
    this._pillEl?.classList.remove('visible', 'dropoff', 'late');
    this._toast(this._tr('🛵 تم إنهاء شفت Liefer-Blitz', '🛵 Liefer-Blitz Schicht beendet', '🛵 Liefer-Blitz shift ended'));
  }

  _queueNextOrder(preferredShopId = null) {
    const pool = this._availableShops();
    if (!pool.length) {
      this._toast(this._tr('🔒 أغلقت المحلات — تم إنهاء شفت التوصيل', '🔒 Läden geschlossen — Schicht beendet', '🔒 Shops closed — delivery shift ended'));
      this.stopShift();
      return;
    }
    let shop = null;
    if (preferredShopId) {
      shop = pool.find((s) => s.id === preferredShopId) || null;
    }
    if (!shop) {
      const candidates = pool.filter((s) => s.id !== this._lastPickupId);
      const pickFrom = candidates.length ? candidates : pool;
      shop = pickFrom[Math.floor(Math.random() * pickFrom.length)];
    }

    const isShopOpen = (id) => {
      if (id !== 'edeka' && id !== 'apotheke') return true;
      return typeof germanEconomySystem.isShopOpen === 'function' ? Boolean(germanEconomySystem.isShopOpen(id)) : true;
    };
    const dropCandidates = DROPOFF_DOORS.filter(
      (d) => d.id !== this._lastDropId && isShopOpen(d.id) && Math.hypot(d.x - shop.x, d.z - shop.z) > 10
    );
    const drop = dropCandidates[Math.floor(Math.random() * dropCandidates.length)] || DROPOFF_DOORS[0];

    const dist = Math.hypot(drop.x - shop.x, drop.z - shop.z);
    const rawBasePay = Math.round(Math.min(13, Math.max(6, 5 + dist * 0.2)));
    const isFreelance =
      isFeatureEnabled('careerPathSystem') &&
      gameState.state?.careerPath?.activePath === 'freelance';
    const marketMult = isFreelance && isFeatureEnabled('dynamicEconomyPulseSystem')
      ? Number(dynamicEconomyPulseSystem.getFreelanceRateMultiplier?.() || 1.0)
      : 1.0;
    const basePay = Math.max(4, Math.round(rawBasePay * marketMult));
    const marketNoteAr = isFreelance && Math.abs(marketMult - 1) >= 0.01
      ? ` · سوق ×${marketMult.toFixed(2)}`
      : '';
    const totalTime = Math.round(Math.min(75, Math.max(45, 36 + dist * 0.85)));

    this._lastPickupId = shop.id;
    this._lastDropId = drop.id;
    this._currentOrder = { shop, drop, basePay, totalTime, marketMult };
    this._stage = 'toPickup';
    this._timeLeft = totalTime;
    this._totalTime = totalTime;
    this._lastUiSec = -1;
    this._lastUiDist = -1;
    this._lastUiArrow = '';

    this._onBagChange(false);
    this._handBag.visible = false;
    this._placeBeacon(shop.x, shop.z, 'pickup');
    this._pillEl?.classList.add('visible');
    this._pillEl?.classList.remove('dropoff', 'late');

    this._toast(this._tr(
      `🛵 طلب جديد! استلم من ${shop.icon} ${shop.nameAr} → ${drop.nameAr} (${basePay} €+${marketNoteAr})`,
      `🛵 Neuer Auftrag: ${shop.icon} ${shop.nameDe} → ${drop.nameDe} (${basePay} €+)`,
      `🛵 New Order: ${shop.icon} ${shop.nameDe} → ${drop.nameDe} (${basePay} €+)`
    ));
  }

  _placeBeacon(x, z, type) {
    const { mat } = this._assets;
    const isDrop = type === 'dropoff';
    this._ringMesh.material = isDrop ? mat.mDropRing : mat.mPickupRing;
    this._innerMesh.material = isDrop ? mat.mDropRing : mat.mPickupRing;
    this._pillarMesh.material = isDrop ? mat.mDropPillar : mat.mPickupPillar;
    const onWalk = z > 2.02 || z < -6.22;
    this._beacon.position.set(x, onWalk ? 0.14 : 0.0, z);
    this._beacon.visible = true;
  }

  setStartPromptForShop(shopId) {
    if (!this._shiftBtn) return;
    const valid =
      !this._active &&
      (shopId === 'doener' || shopId === 'bakery' || shopId === 'cafe') &&
      this._isShopOpen(shopId);
    this._nearbyShopIdForBtn = valid ? shopId : null;
    this._shiftBtn.classList.toggle('visible', valid);
  }

  getActiveInteractSpot(playerPos) {
    if (!this._active || !this._currentOrder || !playerPos) return null;

    if (this._stage === 'toPickup') {
      const s = this._currentOrder.shop;
      if (!this._isShopOpen(s.id)) return null;
      if (Math.hypot(playerPos.x - s.x, playerPos.z - s.z) <= 3.1) {
        return {
          id: 'deliveryPickup',
          style: 'success',
          label: this._tr(`📦 استلام الطلب من ${s.icon} ${s.nameAr}`, `📦 Bestellung abholen (${s.nameDe})`, `📦 Pick Up Order (${s.nameDe})`)
        };
      }
    } else if (this._stage === 'toDropoff') {
      const d = this._currentOrder.drop;
      if (Math.hypot(playerPos.x - d.x, playerPos.z - d.z) <= 3.1) {
        return {
          id: 'deliveryDropoff',
          style: 'success',
          label: this._tr(`✅ تسليم الطلب عند ${d.nameAr}`, `✅ Bestellung liefern (${d.nameDe})`, `✅ Deliver Order (${d.nameDe})`)
        };
      }
    }
    return null;
  }

  handlePickup() {
    if (!this._active || this._stage !== 'toPickup' || !this._currentOrder) return;
    this._stage = 'toDropoff';
    const d = this._currentOrder.drop;
    this._placeBeacon(d.x, d.z, 'dropoff');
    this._pillEl?.classList.add('dropoff');
    this._onBagChange(true);
    this._handBag.visible = !this._isScooterRiding();
    this._onSfx('scan');
    this._toast(this._tr(
      `📦 استلمت الطلب! وصّله إلى ${d.nameAr} وهو ساخن!`,
      `📦 Abgeholt! Schnell zu ${d.nameDe}!`,
      `📦 Picked up! Deliver hot to ${d.nameDe}!`
    ));
  }

  handleDropoff() {
    if (!this._active || this._stage !== 'toDropoff' || !this._currentOrder) return;
    const meta = (gameState.state.meta = gameState.state.meta || {});
    const isLate = this._timeLeft <= 0;
    const ratio = this._totalTime > 0 ? Math.max(0, this._timeLeft / this._totalTime) : 0;

    let base = this._currentOrder.basePay;
    let tip = 0;
    let streakBonus = 0;
    let streak = Number(meta.deliveryStreak) || 0;

    if (isLate) {
      base = 3;
      tip = 0;
      streak = 0;
    } else {
      tip = Math.round(ratio * 4);
      if (ratio >= 0.35) {
        streak += 1;
        if (streak >= 2) streakBonus = Math.min(4, streak - 1);
      } else {
        streak = 0;
      }
    }

    const curDay = Math.max(1, Math.floor(Number(gameState.state.time?.day) || 1));
    if (Number(meta.deliveriesTodayDay) !== curDay) {
      meta.deliveriesTodayDay = curDay;
      meta.deliveriesTodayCount = 0;
    }
    const todayCount = (Number(meta.deliveriesTodayCount) || 0) + 1;
    meta.deliveriesTodayCount = todayCount;
    const isDimReturn = todayCount > 3;

    const rawTotal = base + tip + streakBonus;
    const total = isDimReturn ? Math.max(2, Math.round(rawTotal * 0.75)) : rawTotal;
    gameState.state.player.money = Math.round(((gameState.state.player.money || 0) + total) * 100) / 100;
    meta.deliveriesCompleted = (Number(meta.deliveriesCompleted) || 0) + 1;
    meta.deliveryStreak = streak;

    if (isDimReturn) {
      if (germanEconomySystem.isSunday?.(curDay)) {
        meta.sundayHeavyHustleDay = curDay;
      }
      eventBus.emit('delivery:extraGrindDebt', { count: todayCount, debt: 4, day: curDay });
    }

    const label = isLate
      ? `🛵 توصيل متأخر Liefer-Blitz (${this._currentOrder.shop.nameDe})`
      : `🛵 Liefer-Blitz +${tip}€ Trinkgeld${streakBonus ? ` (Streak ×${streak})` : ''}${isDimReturn ? ' · إرهاق 75%' : ''}`;
    germanEconomySystem.addTransaction(label, total);

    this._onBagChange(false);
    this._handBag.visible = false;
    this._onSfx('buy');
    this._onHudRefresh();

    const dimNoteAr = isDimReturn ? ` · إرهاق يومي (75% - توصيلة #${todayCount})` : '';
    const msg = isLate
      ? this._tr(`✅ تم التسليم (+${total} € — تأخرت عن الوقت، بدون إكرامية${dimNoteAr})`, `✅ Geliefert (+${total} € — verspätet)`, `✅ Delivered (+${total} € — late)`)
      : this._tr(
          `💶 تسليم ممتاز! +${total} € (${base}€ + ${tip}€ Trinkgeld${streakBonus ? ` + ${streakBonus}€ Streak 🔥×${streak}` : ''}${dimNoteAr})`,
          `💶 Super! +${total} € (${base}€ + ${tip}€ Trinkgeld${streakBonus ? ` + ${streakBonus}€ Streak` : ''}${isDimReturn ? ' · 75%' : ''})`,
          `💶 Delivered! +${total} € (${base}€ + ${tip}€ tip${streakBonus ? ` + ${streakBonus}€ streak` : ''}${isDimReturn ? ' · 75%' : ''})`
        );
    this._toast(msg);

    this._queueNextOrder();
  }

  update(dt, { playerPos, yaw }) {
    // Sync handheld vs scooter-mounted thermal bag visibility
    if (this._stage === 'toDropoff') {
      const riding = this._isScooterRiding();
      if (this._handBag.visible === riding) {
        this._handBag.visible = !riding;
      }
    } else if (this._handBag.visible) {
      this._handBag.visible = false;
    }

    if (!this._active || !this._currentOrder) return;

    // Pulse 3D beacon cleanly
    if (this._beacon.visible) {
      const t = performance.now() * 0.0045;
      const pulse = 1 + Math.sin(t) * 0.09;
      this._ringMesh.scale.set(pulse, pulse, 1);
      this._innerMesh.scale.set(1.05 - Math.sin(t) * 0.08, 1.05 - Math.sin(t) * 0.08, 1);
      this._pillarMesh.rotation.y += dt * 0.65;
    }

    // Countdown timer
    if (this._timeLeft > 0) {
      this._timeLeft = Math.max(0, this._timeLeft - dt);
    }

    const sec = Math.ceil(this._timeLeft);
    const target = this._stage === 'toPickup' ? this._currentOrder.shop : this._currentOrder.drop;
    const dx = target.x - playerPos.x;
    const dz = target.z - playerPos.z;
    const dist = Math.round(Math.hypot(dx, dz));

    // Relative bearing arrow (no allocations)
    const targetAngle = Math.atan2(-dx, -dz);
    let diff = targetAngle - yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const arrow = Math.abs(diff) < 0.42 ? '↑' : diff > 0 ? '←' : '→';

    if (sec !== this._lastUiSec || dist !== this._lastUiDist || arrow !== this._lastUiArrow) {
      this._lastUiSec = sec;
      this._lastUiDist = dist;
      this._lastUiArrow = arrow;

      const ratio = this._totalTime > 0 ? Math.max(0, this._timeLeft / this._totalTime) : 0;
      if (this._elIcon) this._elIcon.textContent = this._stage === 'toPickup' ? target.icon : '🏠';
      if (this._elArrow) this._elArrow.textContent = arrow;
      if (this._elTarget) this._elTarget.textContent = this._stage === 'toPickup' ? this._tr('استلام', 'Abholen', 'Pickup') : this._tr('تسليم', 'Liefern', 'Drop');
      if (this._elDist) this._elDist.textContent = `${dist}m`;
      if (this._elTimer) this._elTimer.textContent = sec > 0 ? `${sec}s` : this._tr('متأخر', 'Spät', 'Late');

      if (this._elHeatFill) {
        this._elHeatFill.style.width = `${Math.round(ratio * 100)}%`;
        this._elHeatFill.style.background = ratio > 0.5 ? '#22c55e' : ratio > 0.2 ? '#f59e0b' : '#ef4444';
      }
      this._pillEl?.classList.toggle('late', sec <= 0);

      const streak = Number(gameState.state.meta?.deliveryStreak) || 0;
      if (this._elStreak) {
        this._elStreak.style.display = streak >= 1 ? 'inline' : 'none';
        if (streak >= 1) this._elStreak.textContent = `🔥×${streak}`;
      }
    }
  }

  dispose() {
    if (this._unsubToggle) {
      this._unsubToggle();
      this._unsubToggle = null;
    }
    if (this._pillEl) {
      this._pillEl.querySelector('#lb-end-btn')?.removeEventListener('click', this._onEndClick);
      this._pillEl.remove();
      this._pillEl = null;
    }
    if (this._shiftBtn) {
      this._shiftBtn.removeEventListener('click', this._onShiftBtnClick);
      this._shiftBtn.remove();
      this._shiftBtn = null;
    }
    this._streetGroup?.remove(this._beacon);
    this._camera?.remove(this._handBag);
    document.getElementById('gs-delivery-styles')?.remove();
  }
}
