import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { germanEconomySystem } from './GermanEconomySystem.js';
import { getSharedAudioContext, resumeSharedAudioContext } from './AudioAndPhone.js';
import { settingsSystem } from './SettingsSystem.js';

/**
 * ScooterRideSystem.js
 * Seamless in-world 3D first-person E-Scooter riding inside GermanStreetScene.js.
 * - Zero scene switching, zero per-frame allocations, shared cached geometries/materials.
 * - Sleek handlebar + stem + mini glowing LED speed bar + mountable Liefer-Blitz thermal bag.
 * - Smooth acceleration up to ~22 km/h, steering bank/tilt, road vibration, dynamic FOV widen.
 * - Procedural Web Audio electric motor hum + crisp bike-bell chime.
 */

export const SCOOTER_RENT_FEE = 1.0;
export const SCOOTER_BUY_PRICE = 180;
export const SCOOTER_BASE_FOV = 62;
export const SCOOTER_MAX_FOV = 70;
export const SCOOTER_MAX_SPEED_MPS = 6.2; // ~22.3 km/h in street scale

// Shared module-level asset cache (skipped during per-scene dispose)
let _sharedCache = null;

function _markShared(obj) {
  if (obj && obj.userData) obj.userData._sharedCache = true;
  return obj;
}

function getSharedScooterAssets() {
  if (_sharedCache) return _sharedCache;

  const deckGeo = _markShared(new RoundedBoxGeometry(0.24, 0.055, 0.92, 2, 0.02));
  const gripGeo = _markShared(new THREE.BoxGeometry(0.18, 0.008, 0.68));
  const stemGeo = _markShared(new THREE.CylinderGeometry(0.022, 0.027, 1.0, 10));
  const barGeo = _markShared(new THREE.CylinderGeometry(0.017, 0.017, 0.52, 10));
  const handGripGeo = _markShared(new THREE.CylinderGeometry(0.023, 0.023, 0.125, 10));
  const lampGeo = _markShared(new THREE.SphereGeometry(0.032, 8, 6));
  const wheelGeo = _markShared(new THREE.CylinderGeometry(0.118, 0.118, 0.058, 14));
  const rimGeo = _markShared(new THREE.CylinderGeometry(0.068, 0.068, 0.064, 10));
  const dashGeo = _markShared(new RoundedBoxGeometry(0.13, 0.032, 0.072, 2, 0.008));
  const bellCapGeo = _markShared(new THREE.CylinderGeometry(0.02, 0.022, 0.018, 12));
  const leverGeo = _markShared(new THREE.BoxGeometry(0.095, 0.012, 0.022));
  const ringGeo = _markShared(new THREE.RingGeometry(0.46, 0.58, 28));
  const bagBodyGeo = _markShared(new RoundedBoxGeometry(0.32, 0.28, 0.24, 2, 0.03));
  const bagLidGeo = _markShared(new RoundedBoxGeometry(0.335, 0.06, 0.255, 2, 0.02));
  const bagStripeGeo = _markShared(new THREE.BoxGeometry(0.326, 0.04, 0.014));
  const ledBarGeo = _markShared(new THREE.PlaneGeometry(0.096, 0.012));
  const fpStemGeo = _markShared(new THREE.CylinderGeometry(0.022, 0.028, 0.62, 10));
  const fpBarGeo = _markShared(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 12));
  const fpGripGeo = _markShared(new THREE.CylinderGeometry(0.026, 0.026, 0.135, 10));
  const fpDashGeo = _markShared(new RoundedBoxGeometry(0.145, 0.034, 0.085, 2, 0.01));

  const mDark = _markShared(new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.42, metalness: 0.58 }));
  const mGrip = _markShared(new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.9, metalness: 0.08 }));
  const mTeal = _markShared(new THREE.MeshStandardMaterial({ color: '#0d9488', roughness: 0.3, metalness: 0.48 }));
  const mOwned = _markShared(new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.26, metalness: 0.55 }));
  const mChrome = _markShared(new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.22, metalness: 0.85 }));
  const mLamp = _markShared(new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#fde047', emissiveIntensity: 1.7 }));
  const mTail = _markShared(new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 1.4 }));
  const mRing = _markShared(new THREE.MeshBasicMaterial({ color: '#2dd4bf', transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
  const mBagOrange = _markShared(new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.58, metalness: 0.06 }));
  const mBagLid = _markShared(new THREE.MeshStandardMaterial({ color: '#c2410c', roughness: 0.52, metalness: 0.08 }));
  const mBagStripe = _markShared(new THREE.MeshStandardMaterial({ color: '#e2e8f0', emissive: '#fef9c3', emissiveIntensity: 0.35, roughness: 0.35 }));
  const mLedBg = _markShared(new THREE.MeshBasicMaterial({ color: '#020617' }));
  const mLedGreen = _markShared(new THREE.MeshBasicMaterial({ color: '#22c55e' }));

  _sharedCache = {
    geo: {
      deckGeo, gripGeo, stemGeo, barGeo, handGripGeo, lampGeo, wheelGeo, rimGeo,
      dashGeo, bellCapGeo, leverGeo, ringGeo, bagBodyGeo, bagLidGeo, bagStripeGeo,
      ledBarGeo, fpStemGeo, fpBarGeo, fpGripGeo, fpDashGeo
    },
    mat: {
      mDark, mGrip, mTeal, mOwned, mChrome, mLamp, mTail, mRing,
      mBagOrange, mBagLid, mBagStripe, mLedBg, mLedGreen
    }
  };
  return _sharedCache;
}

export function ownsPersonalScooter() {
  const meta = (gameState.state.meta = gameState.state.meta || {});
  return Boolean(meta.ownsScooter);
}

export function buyPersonalScooter() {
  const meta = (gameState.state.meta = gameState.state.meta || {});
  if (meta.ownsScooter) {
    eventBus.emit('ui:toast', '🛴 أنت تمتلك السكوتر الخاص بالفعل — ركوب مجاني دائماً!');
    return { ok: true, alreadyOwned: true };
  }
  const p = gameState.state.player;
  if ((p.money || 0) < SCOOTER_BUY_PRICE) {
    eventBus.emit('ui:toast', `💸 تحتاج ${SCOOTER_BUY_PRICE} € لشراء سكوتر خاص`);
    return { ok: false };
  }
  p.money = Math.round(((p.money || 0) - SCOOTER_BUY_PRICE) * 100) / 100;
  meta.ownsScooter = true;
  germanEconomySystem.addTransaction('🛴 شراء E-Scooter خاص', -SCOOTER_BUY_PRICE);
  eventBus.emit('hud:refresh');
  eventBus.emit('ui:toast', '🎉 مبروك! اشتريت E-Scooter خاص (180 €) — اركبه مجاناً دائماً!');
  return { ok: true };
}

function buildParkedScooterMesh(assets, accentMat) {
  const g = new THREE.Group();
  const { geo, mat } = assets;

  const deck = new THREE.Mesh(geo.deckGeo, mat.mDark);
  deck.position.set(0, 0.145, 0);
  g.add(deck);

  const grip = new THREE.Mesh(geo.gripGeo, mat.mGrip);
  grip.position.set(0, 0.174, 0.02);
  g.add(grip);

  const stem = new THREE.Mesh(geo.stemGeo, accentMat);
  stem.position.set(0, 0.65, -0.35);
  stem.rotation.x = -0.14;
  stem.userData._accent = true;
  g.add(stem);

  const bar = new THREE.Mesh(geo.barGeo, mat.mDark);
  bar.position.set(0, 1.13, -0.42);
  bar.rotation.z = Math.PI / 2;
  g.add(bar);

  const gripL = new THREE.Mesh(geo.handGripGeo, mat.mGrip);
  gripL.position.set(-0.22, 1.13, -0.42);
  gripL.rotation.z = Math.PI / 2;
  g.add(gripL);

  const gripR = new THREE.Mesh(geo.handGripGeo, mat.mGrip);
  gripR.position.set(0.22, 1.13, -0.42);
  gripR.rotation.z = Math.PI / 2;
  g.add(gripR);

  const dash = new THREE.Mesh(geo.dashGeo, mat.mDark);
  dash.position.set(0, 1.155, -0.415);
  dash.rotation.x = -0.35;
  g.add(dash);

  const lamp = new THREE.Mesh(geo.lampGeo, mat.mLamp);
  lamp.position.set(0, 1.05, -0.45);
  g.add(lamp);

  const tail = new THREE.Mesh(geo.lampGeo, mat.mTail);
  tail.scale.set(0.6, 0.45, 0.5);
  tail.position.set(0, 0.17, 0.45);
  g.add(tail);

  for (let i = 0; i < 2; i++) {
    const wz = i === 0 ? -0.37 : 0.37;
    const wheel = new THREE.Mesh(geo.wheelGeo, mat.mDark);
    wheel.position.set(0, 0.118, wz);
    wheel.rotation.z = Math.PI / 2;
    g.add(wheel);

    const rim = new THREE.Mesh(geo.rimGeo, mat.mChrome);
    rim.position.set(0, 0.118, wz);
    rim.rotation.z = Math.PI / 2;
    g.add(rim);
  }

  const ring = new THREE.Mesh(geo.ringGeo, mat.mRing);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.015, 0);
  g.add(ring);

  g.userData._ring = ring;
  g.userData._stem = stem;
  return g;
}

function buildThermalBagMesh(assets) {
  const bag = new THREE.Group();
  const { geo, mat } = assets;
  const body = new THREE.Mesh(geo.bagBodyGeo, mat.mBagOrange);
  bag.add(body);
  const lid = new THREE.Mesh(geo.bagLidGeo, mat.mBagLid);
  lid.position.y = 0.135;
  bag.add(lid);
  const stripeF = new THREE.Mesh(geo.bagStripeGeo, mat.mBagStripe);
  stripeF.position.set(0, 0.01, -0.122);
  bag.add(stripeF);
  const stripeB = new THREE.Mesh(geo.bagStripeGeo, mat.mBagStripe);
  stripeB.position.set(0, 0.01, 0.122);
  bag.add(stripeB);
  return bag;
}

export class ScooterRideSystem {
  constructor(opts = {}) {
    this._scene = opts.scene;
    this._streetGroup = opts.streetGroup || opts.scene;
    this._camera = opts.camera;
    this._rootEl = opts.rootEl;
    this._tr = opts.tr || ((ar) => ar);
    this._toast = opts.toast || ((m) => eventBus.emit('ui:toast', m));
    this._onHudRefresh = opts.onHudRefresh || (() => {});
    this._setHandsVisible = opts.setHandsVisible || (() => {});
    this._canMoveTo = opts.canMoveTo || (() => true);
    this._getTraffic = opts.getTraffic || (() => null);
    this._getPedestrians = opts.getPedestrians || (() => null);
    this._onSfx = opts.onSfx || (() => {});

    this._assets = getSharedScooterAssets();
    this._riding = false;
    this._activeScooterIndex = -1;
    this._speed = 0; // m/s signed (+ forward, - reverse)
    this._steer = 0; // smoothed -1..1
    this._roll = 0; // camera roll rad
    this._vibTime = 0;
    this._hornCooldown = 0;
    this._bellCooldown = 0;
    this._hasBag = false;
    this._lastKmhShown = -1;

    // Audio nodes for electric motor hum
    this._audioCtx = null;
    this._motorOsc = null;
    this._motorGain = null;

    // Color reuse for LED speed bar (zero per-frame allocations)
    this._colGreen = new THREE.Color('#22c55e');
    this._colAmber = new THREE.Color('#f59e0b');
    this._colRed = new THREE.Color('#ef4444');
    this._ledMat = new THREE.MeshBasicMaterial({ color: '#22c55e' });
    this._tmpScooterPos = new THREE.Vector3();

    // Two street scooters: Nr. 14 home & Bus Stop 42 / EDEKA area
    const initialSpots = [
      { id: 'scooter_home', x: -11.2, y: 0.14, z: 4.95, yaw: -Math.PI * 0.5 },
      { id: 'scooter_edeka', x: 13.8, y: 0.14, z: -6.95, yaw: Math.PI * 0.5 }
    ];
    this._scooters = initialSpots.map((sp) => {
      const mesh = buildParkedScooterMesh(
        this._assets,
        ownsPersonalScooter() ? this._assets.mat.mOwned : this._assets.mat.mTeal
      );
      mesh.position.set(sp.x, sp.y, sp.z);
      mesh.rotation.y = sp.yaw;
      this._streetGroup.add(mesh);
      return { ...sp, mesh, parked: true };
    });

    // First-person camera-attached handlebar rig
    this._fpRig = this._buildFirstPersonRig();
    this._fpRig.visible = false;
    this._camera.add(this._fpRig);

    // Compact riding overlay UI (speedometer pill + Dismount + Bell)
    this._buildUI();
  }

  _buildFirstPersonRig() {
    const rig = new THREE.Group();
    const { geo, mat } = this._assets;

    // Positioned cleanly in lower view
    rig.position.set(0, -0.44, -0.58);

    // Stem descending from dashboard
    const stem = new THREE.Mesh(geo.fpStemGeo, ownsPersonalScooter() ? mat.mOwned : mat.mTeal);
    stem.position.set(0, -0.25, -0.02);
    stem.rotation.x = 0.24;
    rig.add(stem);
    this._fpStem = stem;

    // Handlebar pivot (rotates slightly with steering)
    const pivot = new THREE.Group();
    rig.add(pivot);
    this._fpBarPivot = pivot;

    const bar = new THREE.Mesh(geo.fpBarGeo, mat.mDark);
    bar.rotation.z = Math.PI / 2;
    pivot.add(bar);

    const gripL = new THREE.Mesh(geo.fpGripGeo, mat.mGrip);
    gripL.position.set(-0.23, 0, 0);
    gripL.rotation.z = Math.PI / 2;
    pivot.add(gripL);

    const gripR = new THREE.Mesh(geo.fpGripGeo, mat.mGrip);
    gripR.position.set(0.23, 0, 0);
    gripR.rotation.z = Math.PI / 2;
    pivot.add(gripR);

    // Brake lever (left) & throttle lever (right)
    const leverL = new THREE.Mesh(geo.leverGeo, mat.mChrome);
    leverL.position.set(-0.15, -0.008, -0.036);
    leverL.rotation.y = 0.14;
    pivot.add(leverL);

    const bell = new THREE.Mesh(geo.bellCapGeo, mat.mChrome);
    bell.position.set(-0.125, 0.026, -0.005);
    pivot.add(bell);
    this._fpBell = bell;

    const dash = new THREE.Mesh(geo.fpDashGeo, mat.mDark);
    dash.position.set(0, 0.024, 0.008);
    dash.rotation.x = -0.52;
    pivot.add(dash);

    // Mini LED speed bar background + dynamic fill bar
    const ledBg = new THREE.Mesh(geo.ledBarGeo, mat.mLedBg);
    ledBg.position.set(0, 0.041, 0.022);
    ledBg.rotation.x = -0.52;
    pivot.add(ledBg);

    const ledFill = new THREE.Mesh(geo.ledBarGeo, this._ledMat);
    ledFill.position.set(-0.048, 0.042, 0.023);
    ledFill.rotation.x = -0.52;
    ledFill.scale.set(0.05, 1, 1);
    pivot.add(ledFill);
    this._fpLedFill = ledFill;

    // Mountable Liefer-Blitz thermal bag on front of stem
    this._fpBag = buildThermalBagMesh(this._assets);
    this._fpBag.scale.set(0.76, 0.72, 0.72);
    this._fpBag.position.set(0.14, -0.19, -0.09);
    this._fpBag.rotation.set(0.08, -0.25, -0.04);
    this._fpBag.visible = false;
    pivot.add(this._fpBag);

    return rig;
  }

  _buildUI() {
    if (!document.getElementById('gs-scooter-styles')) {
      const st = document.createElement('style');
      st.id = 'gs-scooter-styles';
      st.textContent = `
        .sc-ride-hud {
          position: absolute;
          left: 50%;
          bottom: calc(18px + env(safe-area-inset-bottom, 0px));
          transform: translateX(-50%);
          z-index: 9;
          display: none;
          align-items: center;
          gap: 8px;
          padding: 6px 12px;
          border-radius: 999px;
          background: rgba(15, 23, 42, 0.86);
          border: 1px solid rgba(45, 212, 191, 0.55);
          box-shadow: 0 8px 22px rgba(0, 0, 0, 0.45);
          pointer-events: none;
          white-space: nowrap;
        }
        .sc-ride-hud.visible { display: inline-flex; }
        .sc-speed-num {
          font-size: 0.96rem;
          font-weight: 900;
          color: #2dd4bf;
          font-variant-numeric: tabular-nums;
          min-width: 34px;
          text-align: center;
        }
        .sc-speed-unit {
          font-size: 0.66rem;
          color: #94a3b8;
          font-weight: 700;
        }
        .sc-ride-btns {
          position: absolute;
          right: 16px;
          bottom: calc(82px + env(safe-area-inset-bottom, 0px));
          z-index: 9;
          display: none;
          flex-direction: column;
          align-items: flex-end;
          gap: 8px;
          pointer-events: none;
        }
        .sc-ride-btns.visible { display: flex; }
        .sc-btn {
          pointer-events: auto !important;
          border: 1.5px solid rgba(255, 255, 255, 0.45);
          border-radius: 13px;
          padding: 9px 14px;
          font-size: 0.8rem;
          font-weight: 800;
          cursor: pointer;
          box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }
        .sc-btn-bell {
          background: linear-gradient(135deg, #facc15, #eab308);
          color: #1e293b;
        }
        .sc-btn-exit {
          background: rgba(15, 23, 42, 0.9);
          color: #f8fafc;
          border-color: rgba(248, 113, 113, 0.6);
        }
        .sc-buy-btn {
          display: none;
          background: linear-gradient(135deg, #0ea5e9, #0369a1);
          color: #f8fafc;
          border: 1.5px solid rgba(255, 255, 255, 0.55);
          padding: 8px 14px;
          border-radius: 12px;
          font-size: 0.78rem;
          font-weight: 800;
          cursor: pointer;
          pointer-events: auto !important;
          box-shadow: 0 6px 18px rgba(2, 132, 199, 0.4);
        }
        .sc-buy-btn.visible { display: inline-flex; align-items: center; gap: 6px; }
      `;
      document.head.appendChild(st);
    }

    const hud = document.createElement('div');
    hud.className = 'sc-ride-hud';
    hud.id = 'sc-ride-hud';
    hud.innerHTML = `<span>🛴</span><span class="sc-speed-num" id="sc-speed-num">0</span><span class="sc-speed-unit">km/h</span>`;
    this._rootEl.appendChild(hud);
    this._hudEl = hud;
    this._speedEl = hud.querySelector('#sc-speed-num');

    const btns = document.createElement('div');
    btns.className = 'sc-ride-btns';
    btns.id = 'sc-ride-btns';
    btns.innerHTML = `
      <button type="button" class="sc-btn sc-btn-bell" id="sc-btn-bell">🔔 ${this._tr('جرس', 'Klingel', 'Bell')}</button>
      <button type="button" class="sc-btn sc-btn-exit" id="sc-btn-exit">↙ ${this._tr('نزول', 'Absteigen', 'Dismount')}</button>
    `;
    this._rootEl.appendChild(btns);
    this._btnsEl = btns;

    this._onBellClick = () => this.ringBell();
    this._onExitClick = () => this.dismount({ silent: false });
    btns.querySelector('#sc-btn-bell').addEventListener('click', this._onBellClick);
    btns.querySelector('#sc-btn-exit').addEventListener('click', this._onExitClick);

    const actionWrap = this._rootEl.querySelector('.gs-action-wrap');
    if (actionWrap) {
      const buyBtn = document.createElement('button');
      buyBtn.type = 'button';
      buyBtn.className = 'sc-buy-btn';
      buyBtn.id = 'sc-buy-btn';
      buyBtn.textContent = this._tr('🛒 شراء سكوتر خاص — €180', '🛒 E-Scooter kaufen — €180', '🛒 Buy E-Scooter — €180');
      this._onBuyClick = () => this.tryBuyFromPrompt();
      buyBtn.addEventListener('click', this._onBuyClick);
      actionWrap.appendChild(buyBtn);
      this._buyBtn = buyBtn;
    }
  }

  isRiding() {
    return this._riding;
  }

  getSpeedKmh() {
    return Math.round(Math.abs(this._speed) * 3.6);
  }

  setThermalBagVisible(visible) {
    this._hasBag = Boolean(visible);
    if (this._fpBag) this._fpBag.visible = this._riding && this._hasBag;
  }

  refreshOwnedAppearance() {
    const targetMat = ownsPersonalScooter() ? this._assets.mat.mOwned : this._assets.mat.mTeal;
    for (let i = 0; i < this._scooters.length; i++) {
      const stem = this._scooters[i].mesh?.userData?._stem;
      if (stem) stem.material = targetMat;
    }
    if (this._fpStem) this._fpStem.material = targetMat;
  }

  getNearbyScooterSpot(playerPos) {
    if (this._riding || !playerPos) return null;
    for (let i = 0; i < this._scooters.length; i++) {
      const sc = this._scooters[i];
      if (!sc || !sc.parked || !sc.mesh || !sc.mesh.visible) continue;
      sc.mesh.getWorldPosition(this._tmpScooterPos);
      if (Math.hypot(playerPos.x - this._tmpScooterPos.x, playerPos.z - this._tmpScooterPos.z) <= 1.65) {
        const owned = ownsPersonalScooter();
        return {
          id: 'mountScooter',
          scooterIndex: i,
          style: 'success',
          label: owned
            ? this._tr('🛴 ركوب السكوتر (خاص — مجاني)', '🛴 E-Scooter fahren (Eigen — frei)', '🛴 Ride E-Scooter (Owned — Free)')
            : this._tr('🛴 ركوب السكوتر (€1.00)', '🛴 E-Scooter mieten (€1,00)', '🛴 Rent E-Scooter (€1.00)')
        };
      }
    }
    return null;
  }

  setBuyPromptVisible(visible) {
    if (!this._buyBtn) return;
    const show = Boolean(visible) && !this._riding && !ownsPersonalScooter();
    this._buyBtn.classList.toggle('visible', show);
    if (show) {
      const canAfford = (gameState.state.player.money || 0) >= SCOOTER_BUY_PRICE;
      this._buyBtn.style.opacity = canAfford ? '1' : '0.72';
    }
  }

  tryBuyFromPrompt() {
    const res = buyPersonalScooter();
    if (res.ok) {
      this._onSfx('buy');
      this.refreshOwnedAppearance();
      this.setBuyPromptVisible(false);
      this._onHudRefresh();
    } else {
      this._onSfx('warn');
    }
  }

  _getAudioGainScale() {
    const s = settingsSystem?.settings || {};
    const master = Number.isFinite(Number(s.masterVolume)) ? Number(s.masterVolume) : 0.8;
    const sfx = Number.isFinite(Number(s.sfxVolume)) ? Number(s.sfxVolume) : 0.8;
    return Math.max(0, Math.min(1, master * sfx));
  }

  _ensureAudio() {
    if (this._audioCtx && this._audioCtx.state !== 'closed') return this._audioCtx;
    try {
      const ctx = resumeSharedAudioContext?.() || getSharedAudioContext?.();
      if (!ctx) return null;
      this._audioCtx = ctx;
    } catch {
      return null;
    }
    return this._audioCtx;
  }

  _setMotorSound(active, speedRatio) {
    const scale = this._getAudioGainScale();
    if (!active || scale <= 0.001 || (typeof document !== 'undefined' && document.hidden)) {
      if (this._motorGain && this._audioCtx) {
        this._motorGain.gain.setTargetAtTime(0.0, this._audioCtx.currentTime, 0.08);
      }
      return;
    }
    const ctx = this._ensureAudio();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (!this._motorOsc) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = 110;
      gain.gain.value = 0.0;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      this._motorOsc = osc;
      this._motorGain = gain;
    }
    const r = Math.min(1, Math.max(0, speedRatio));
    this._motorOsc.frequency.setTargetAtTime(95 + r * 240, ctx.currentTime, 0.06);
    this._motorGain.gain.setTargetAtTime(
      r > 0.04 ? (0.014 + r * 0.022) * scale : 0.0,
      ctx.currentTime,
      0.06
    );
  }

  ringBell(playerPos = null) {
    if (this._bellCooldown > 0) return;
    this._bellCooldown = 0.55;

    const scale = this._getAudioGainScale();
    const ctx = scale > 0.001 ? this._ensureAudio() : null;
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      const ping = (offset, freq, dur, vol) => {
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        overtone.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + offset);
        overtone.frequency.setValueAtTime(freq * 2.02, now + offset);
        g.gain.setValueAtTime(0.0001, now + offset);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * scale), now + offset + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
        osc.connect(g);
        overtone.connect(g);
        g.connect(ctx.destination);
        osc.start(now + offset);
        overtone.start(now + offset);
        osc.stop(now + offset + dur + 0.02);
        overtone.stop(now + offset + dur + 0.02);
      };
      ping(0, 1568, 0.28, 0.09);
      ping(0.11, 2093, 0.34, 0.08);
    }

    // Small visual bell bounce on handlebar
    if (this._fpBell) this._fpBell.position.y = 0.036;

    // Nudge nearby pedestrians aside gently
    const peds = this._getPedestrians();
    const pos = playerPos || this._camera.position;
    if (peds && Array.isArray(peds._npcs)) {
      let reacted = null;
      for (let i = 0; i < peds._npcs.length; i++) {
        const npc = peds._npcs[i];
        if (!npc || npc.boarded) continue;
        const dx = npc.x - pos.x;
        const dz = npc.z - pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 5.5) {
          const pushDir = dz >= 0 ? 1 : -1;
          const newZ = THREE.MathUtils.clamp(npc.z + pushDir * 0.65, -9.2, 5.15);
          npc.z = newZ;
          if (npc.group) npc.group.position.z = newZ;
          if (!reacted) reacted = npc;
        }
      }
      if (reacted) {
        this._toast(this._tr(
          `🔔 ترن ترن! ${reacted.name} أفسح لك الطريق`,
          `🔔 Klingeling! ${reacted.name} macht Platz!`,
          `🔔 Ding-ding! ${reacted.name} stepped aside!`
        ));
        return;
      }
    }
    this._toast(this._tr('🔔 ترن ترن!', '🔔 Klingeling!', '🔔 Ding-ding!'));
  }

  mount(scooterIndex, playerPos) {
    if (this._riding) return true;
    const sc = this._scooters[scooterIndex];
    if (!sc) return false;

    const owned = ownsPersonalScooter();
    if (!owned) {
      const p = gameState.state.player;
      if ((p.money || 0) < SCOOTER_RENT_FEE) {
        this._onSfx('warn');
        this._toast(this._tr('💸 تحتاج €1.00 لاستئجار السكوتر', '💸 Du brauchst €1,00 zum Mieten', '💸 Need €1.00 to unlock scooter'));
        return false;
      }
      p.money = Math.round(((p.money || 0) - SCOOTER_RENT_FEE) * 100) / 100;
      germanEconomySystem.addTransaction('🛴 فتح واستئجار E-Scooter', -SCOOTER_RENT_FEE);
      this._onHudRefresh();
    }

    this._riding = true;
    this._activeScooterIndex = scooterIndex;
    this._speed = 0;
    this._steer = 0;
    this._roll = 0;
    this._lastKmhShown = -1;

    sc.parked = false;
    sc.mesh.visible = false;

    this._fpRig.visible = true;
    if (this._fpBag) this._fpBag.visible = this._hasBag;
    this._setHandsVisible(false);
    this._hudEl?.classList.add('visible');
    this._btnsEl?.classList.add('visible');
    this.setBuyPromptVisible(false);

    this.ringBell(playerPos);
    this._toast(owned
      ? this._tr('🛴 انطلق بسكوتك الخاص! (جرس لتنبيه المشاة)', '🛴 Los geht\'s mit deinem E-Scooter!', '🛴 Riding your E-Scooter!')
      : this._tr('🛴 تم فتح السكوتر (-€1.00) — انطلق!', '🛴 E-Scooter entsperrt (-€1,00)!', '🛴 Scooter unlocked (-€1.00)!')
    );
    return true;
  }

  dismount(opts = {}) {
    if (!this._riding) return;
    const { playerPos, yaw = 0, silent = false } = opts;

    this._riding = false;
    this._speed = 0;
    this._steer = 0;
    this._roll = 0;
    this._setMotorSound(false, 0);

    // Park the scooter cleanly right beside the player
    const sc = this._scooters[this._activeScooterIndex];
    if (sc) {
      let px = playerPos ? playerPos.x : this._camera.position.x;
      let pz = playerPos ? playerPos.z : this._camera.position.z;
      px = THREE.MathUtils.clamp(px - Math.sin(yaw) * 0.9, -27.2, 23.2);
      pz = THREE.MathUtils.clamp(pz - Math.cos(yaw) * 0.9, -9.1, 5.1);
      const onWalk = pz > 2.02 || pz < -6.22;
      sc.x = px;
      sc.z = pz;
      sc.y = onWalk ? 0.14 : 0.0;
      sc.yaw = yaw;
      sc.parked = true;
      sc.mesh.position.set(sc.x, sc.y, sc.z);
      sc.mesh.rotation.y = sc.yaw;
      sc.mesh.visible = true;
    }
    this._activeScooterIndex = -1;

    // Restore camera, FOV, hands, HUD
    this._fpRig.visible = false;
    this._camera.rotation.z = 0;
    if (this._camera.fov !== SCOOTER_BASE_FOV) {
      this._camera.fov = SCOOTER_BASE_FOV;
      this._camera.updateProjectionMatrix();
    }
    this._setHandsVisible(true);
    this._hudEl?.classList.remove('visible');
    this._btnsEl?.classList.remove('visible');

    if (!silent) {
      this._toast(this._tr('🛴 تم ركن السكوتر والنزول', '🛴 E-Scooter abgestellt', '🛴 Scooter parked'));
    }
  }

  /**
   * Per-frame riding physics & camera feel (zero object allocations).
   * Returns { yaw, vibY, roll, moving, speed }
   */
  update(dt, { moveZ, moveX, yaw, playerPos, onGroundY }) {
    if (this._bellCooldown > 0) this._bellCooldown = Math.max(0, this._bellCooldown - dt);
    if (this._hornCooldown > 0) this._hornCooldown = Math.max(0, this._hornCooldown - dt);

    // Gentle pulse on parked scooter ground rings
    const t = performance.now() * 0.003;
    for (let i = 0; i < this._scooters.length; i++) {
      const sc = this._scooters[i];
      if (!sc.parked) continue;
      const ring = sc.mesh?.userData?._ring;
      if (ring) {
        const s = 1 + Math.sin(t + i * 1.7) * 0.06;
        ring.scale.set(s, s, 1);
      }
    }

    if (!this._riding) return { yaw, vibY: 0, roll: 0, moving: false, speed: 0 };

    // Smooth bell cap return
    if (this._fpBell && this._fpBell.position.y > 0.0265) {
      this._fpBell.position.y += (0.026 - this._fpBell.position.y) * Math.min(1, dt * 16);
    }

    // Throttle: forward is negative moveZ (joystick up / W)
    const throttle = -moveZ;
    let targetSpeed = 0;
    if (throttle > 0.08) {
      targetSpeed = Math.min(1, throttle) * SCOOTER_MAX_SPEED_MPS;
    } else if (throttle < -0.08) {
      // Brake strongly when moving forward, else gentle reverse
      targetSpeed = this._speed > 0.6 ? 0 : Math.max(-1, throttle) * 2.0;
    }

    const accelRate = targetSpeed > this._speed ? 4.2 : (Math.abs(targetSpeed) < 0.05 ? 3.2 : 6.4);
    this._speed += (targetSpeed - this._speed) * Math.min(1, dt * accelRate);
    if (Math.abs(this._speed) < 0.03 && Math.abs(throttle) < 0.05) this._speed = 0;

    // Smooth steering (turn rate scales subtly with speed so it's nimble yet stable)
    const steerInput = Math.abs(moveX) > 0.06 ? -moveX : 0;
    this._steer += (steerInput - this._steer) * Math.min(1, dt * 10);
    const speedFactor = Math.min(1, 0.45 + Math.abs(this._speed) / SCOOTER_MAX_SPEED_MPS);
    const nextYaw = yaw + this._steer * 2.15 * speedFactor * dt;

    // Move along forward vector (-sin(yaw), -cos(yaw))
    const dx = -Math.sin(nextYaw) * this._speed * dt;
    const dz = -Math.cos(nextYaw) * this._speed * dt;
    const tryX = playerPos.x + dx;
    const tryZ = playerPos.z + dz;

    let hitObstacle = false;
    if (this._canMoveTo(tryX, playerPos.z, 0.34)) {
      playerPos.x = tryX;
    } else if (Math.abs(dx) > 0.002) {
      hitObstacle = true;
    }
    if (this._canMoveTo(playerPos.x, tryZ, 0.34)) {
      playerPos.z = tryZ;
    } else if (Math.abs(dz) > 0.002) {
      hitObstacle = true;
    }

    if (hitObstacle) {
      const traffic = this._getTraffic();
      const clippedCar = traffic?.isBlocked?.(tryX, tryZ, 0.72);
      if (clippedCar && this._hornCooldown <= 0) {
        this._hornCooldown = 1.8;
        this._onSfx('horn');
        this._toast(this._tr('🚗 بيب! انتبه من السيارات على الشارع!', '🚗 Hup! Vorsicht im Verkehr!', '🚗 Honk! Watch out for cars!'));
      }
      // Gentle bounce back to prevent sticking or clipping
      this._speed *= -0.28;
    }

    const absRatio = Math.min(1, Math.abs(this._speed) / SCOOTER_MAX_SPEED_MPS);

    // Subtle camera roll/bank on turns
    const targetRoll = this._steer * 0.055 * (0.25 + absRatio * 0.75);
    this._roll += (targetRoll - this._roll) * Math.min(1, dt * 10);

    // Subtle road vibration while moving
    this._vibTime += dt * (12 + absRatio * 20);
    const vibY = absRatio > 0.05 ? Math.sin(this._vibTime) * 0.011 * absRatio : 0;

    // Dynamic FOV widen at speed
    const targetFov = SCOOTER_BASE_FOV + absRatio * (SCOOTER_MAX_FOV - SCOOTER_BASE_FOV);
    if (Math.abs(this._camera.fov - targetFov) > 0.08) {
      this._camera.fov += (targetFov - this._camera.fov) * Math.min(1, dt * 6.5);
      this._camera.updateProjectionMatrix();
    }

    // Handlebar steering animation & mini LED speed bar
    if (this._fpBarPivot) {
      this._fpBarPivot.rotation.y = this._steer * 0.14;
      this._fpBarPivot.rotation.z = -this._roll * 0.55;
      this._fpBarPivot.position.y = vibY * 0.55;
    }
    if (this._fpLedFill) {
      const fill = Math.max(0.06, absRatio);
      this._fpLedFill.scale.x = fill;
      this._fpLedFill.position.x = -0.048 + 0.048 * fill;
      if (absRatio > 0.78) this._ledMat.color.copy(this._colRed);
      else if (absRatio > 0.45) this._ledMat.color.copy(this._colAmber);
      else this._ledMat.color.copy(this._colGreen);
    }

    // Update numeric km/h display only when changed
    const kmh = Math.round(Math.abs(this._speed) * 3.6);
    if (kmh !== this._lastKmhShown && this._speedEl) {
      this._lastKmhShown = kmh;
      this._speedEl.textContent = String(kmh);
    }

    // Update ground height target callback (slightly taller stance on scooter deck)
    if (onGroundY) onGroundY(absRatio);

    this._setMotorSound(true, absRatio);

    return { yaw: nextYaw, vibY, roll: this._roll, moving: absRatio > 0.05, speed: Math.abs(this._speed) };
  }

  dispose() {
    this._riding = false;
    this._setMotorSound(false, 0);
    if (this._motorOsc) {
      try { this._motorOsc.stop(); } catch {}
      try { this._motorOsc.disconnect(); } catch {}
      this._motorOsc = null;
    }
    if (this._motorGain) {
      try { this._motorGain.disconnect(); } catch {}
      this._motorGain = null;
    }
    // Shared AudioContext singleton must stay open for other scenes/SFX
    this._audioCtx = null;
    if (this._btnsEl) {
      this._btnsEl.querySelector('#sc-btn-bell')?.removeEventListener('click', this._onBellClick);
      this._btnsEl.querySelector('#sc-btn-exit')?.removeEventListener('click', this._onExitClick);
      this._btnsEl.remove();
      this._btnsEl = null;
    }
    if (this._buyBtn) {
      this._buyBtn.removeEventListener('click', this._onBuyClick);
      this._buyBtn.remove();
      this._buyBtn = null;
    }
    this._hudEl?.remove();
    this._hudEl = null;
    if (this._fpRig) {
      this._camera?.remove(this._fpRig);
      this._fpRig = null;
    }
    for (let i = 0; i < this._scooters.length; i++) {
      this._streetGroup?.remove(this._scooters[i].mesh);
    }
    this._scooters = [];
    this._ledMat?.dispose();
    this._ledMat = null;
    document.getElementById('gs-scooter-styles')?.remove();
  }
}
