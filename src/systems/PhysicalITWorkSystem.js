import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { germanEconomySystem } from './GermanEconomySystem.js';

/**
 * PhysicalITWorkSystem.js
 * Hands-on, in-world 3D IT fault repair tasks inside TechNova IT (WorkdayInteriorScene.js).
 * - ZERO blocking 2D multiple-choice ticket modals.
 * - 3 randomized physical faults per workday out of 4 distinct 3D interactions:
 *    1. lan_cable     — Reconnect loose glowing Ethernet cable at Frau Weber's desk
 *    2. server_blade  — Pull faulty blinking rack blade, grab spare from shelf, slot it in
 *    3. usb_recovery  — Grab glowing IT-Recovery USB from Azubi desk, plug into frozen BSOD PC (live 3.5s bar)
 *    4. switch_patch  — Reset & patch blinking amber office network switch until all 6 LEDs turn green
 * - Tracks persisted Probezeit career stats: workReputation, probezeitWarnings, shiftsCompleted, salaryRaiseUnlocked.
 */

const ALL_FAULTS = ['lan_cable', 'server_blade', 'usb_recovery', 'switch_patch'];

let _shared = null;

function _markShared(obj) {
  if (obj && obj.userData) obj.userData._sharedCache = true;
  return obj;
}

function getSharedITAssets() {
  if (_shared) return _shared;

  const bladeGeo = _markShared(new RoundedBoxGeometry(0.46, 0.14, 0.34, 2, 0.015));
  const bladeFaceGeo = _markShared(new THREE.BoxGeometry(0.42, 0.08, 0.02));
  const handleGeo = _markShared(new THREE.BoxGeometry(0.18, 0.022, 0.04));
  const usbBodyGeo = _markShared(new RoundedBoxGeometry(0.06, 0.026, 0.14, 2, 0.008));
  const usbTipGeo = _markShared(new THREE.BoxGeometry(0.04, 0.018, 0.045));
  const cableCoilGeo = _markShared(new THREE.TorusGeometry(0.09, 0.016, 8, 18));
  const portBoxGeo = _markShared(new RoundedBoxGeometry(0.14, 0.11, 0.08, 2, 0.01));
  const ledGeo = _markShared(new THREE.SphereGeometry(0.022, 8, 6));
  const smallLedGeo = _markShared(new THREE.BoxGeometry(0.032, 0.022, 0.018));
  const switchGeo = _markShared(new RoundedBoxGeometry(0.68, 0.12, 0.28, 2, 0.015));
  const portSlotGeo = _markShared(new THREE.BoxGeometry(0.055, 0.038, 0.02));
  const ringGeo = _markShared(new THREE.RingGeometry(0.48, 0.68, 28));
  const pillarGeo = _markShared(new THREE.CylinderGeometry(0.28, 0.38, 2.2, 14, 1, true));
  const standGeo = _markShared(new RoundedBoxGeometry(0.76, 0.82, 0.56, 2, 0.02));
  const screenBackGeo = _markShared(new THREE.BoxGeometry(0.58, 0.36, 0.03));
  const screenPlaneGeo = _markShared(new THREE.PlaneGeometry(0.54, 0.31));

  const mDark = _markShared(new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.45, metalness: 0.55 }));
  const mMetal = _markShared(new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.3, metalness: 0.72 }));
  const mShelf = _markShared(new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6, metalness: 0.25 }));
  const mChrome = _markShared(new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.2, metalness: 0.85 }));
  const mCyanGlow = _markShared(new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0ea5e9', emissiveIntensity: 1.5, roughness: 0.25 }));
  const mCableBlue = _markShared(new THREE.MeshStandardMaterial({ color: '#2563eb', emissive: '#1d4ed8', emissiveIntensity: 0.35, roughness: 0.5 }));
  const mCableRed = _markShared(new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 0.9, roughness: 0.4 }));
  const mGreen = _markShared(new THREE.MeshStandardMaterial({ color: '#22c55e', emissive: '#16a34a', emissiveIntensity: 1.4, roughness: 0.3 }));
  const mAmber = _markShared(new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#d97706', emissiveIntensity: 1.4, roughness: 0.3 }));
  const mRed = _markShared(new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 1.6, roughness: 0.3 }));
  const mBeaconRing = _markShared(new THREE.MeshBasicMaterial({ color: '#f97316', transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false }));
  const mBeaconPillar = _markShared(new THREE.MeshBasicMaterial({ color: '#fb923c', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));

  _shared = {
    geo: {
      bladeGeo, bladeFaceGeo, handleGeo, usbBodyGeo, usbTipGeo, cableCoilGeo,
      portBoxGeo, ledGeo, smallLedGeo, switchGeo, portSlotGeo, ringGeo,
      pillarGeo, standGeo, screenBackGeo, screenPlaneGeo
    },
    mat: {
      mDark, mMetal, mShelf, mChrome, mCyanGlow, mCableBlue, mCableRed,
      mGreen, mAmber, mRed, mBeaconRing, mBeaconPillar
    }
  };
  return _shared;
}

export function getProbezeitStats() {
  const c = (gameState.state.career = gameState.state.career || {});
  return {
    workReputation: Number.isFinite(Number(c.workReputation)) ? Number(c.workReputation) : 55,
    probezeitWarnings: Math.max(0, Number(c.probezeitWarnings) || 0),
    shiftsCompleted: Math.max(0, Number(c.shiftsCompleted) || 0),
    salaryRaiseUnlocked: Boolean(c.salaryRaiseUnlocked)
  };
}

function pickDailyFaults(day = 1) {
  // Rotate deterministically by day then shuffle slightly so every shift feels fresh
  const pool = [...ALL_FAULTS];
  const shift = ((Number(day) || 1) - 1) % pool.length;
  const rotated = [...pool.slice(shift), ...pool.slice(0, shift)];
  const picks = rotated.slice(0, 3);
  if (Math.random() > 0.5 && picks.length >= 2) {
    const tmp = picks[1];
    picks[1] = picks[2];
    picks[2] = tmp;
  }
  return picks;
}

function drawMonitorCanvas(ctx, w, h, mode, progress = 0) {
  ctx.clearRect(0, 0, w, h);
  if (mode === 'error_net') {
    ctx.fillStyle = '#450a0a';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#fecaca';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⚠ KEIN NETZWERK', w / 2, h * 0.44);
    ctx.fillStyle = '#f87171';
    ctx.font = '20px monospace';
    ctx.fillText('ETH0: DISCONNECTED', w / 2, h * 0.64);
  } else if (mode === 'bsod') {
    ctx.fillStyle = '#0c1f4a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 32px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('KERNEL PANIC!', w / 2, h * 0.36);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '18px monospace';
    ctx.fillText('Insert IT-Recovery USB', w / 2, h * 0.58);
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 17px monospace';
    ctx.fillText('WAIT FOR MEDIA...', w / 2, h * 0.74);
  } else if (mode === 'recovering') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 26px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('LINUX RECOVERY...', w / 2, h * 0.35);
    const barW = w * 0.72;
    const bx = (w - barW) / 2;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(bx, h * 0.5, barW, 28);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(bx + 2, h * 0.5 + 2, Math.max(4, (barW - 4) * progress), 24);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(`${Math.round(progress * 100)}%`, w / 2, h * 0.76);
  } else {
    ctx.fillStyle = '#052e16';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#86efac';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✓ SYSTEM OK', w / 2, h * 0.44);
    ctx.fillStyle = '#4ade80';
    ctx.font = '20px monospace';
    ctx.fillText('LAN: 1000 Mbps · ONLINE', w / 2, h * 0.66);
  }
}

export class PhysicalITWorkSystem {
  constructor(opts = {}) {
    this._world = opts.world;
    this._camera = opts.camera;
    this._rootEl = opts.rootEl;
    this._tr = opts.tr || ((ar) => ar);
    this._toast = opts.toast || ((m) => eventBus.emit('ui:toast', m));
    this._weberScreenMesh = opts.weberScreenMesh || null;
    this._serverAlarmMat = opts.serverAlarmMat || null;
    this._serverAlarmLight = opts.serverAlarmLight || null;
    this._onServerFixed = opts.onServerFixed || (() => {});
    this._onAllDone = opts.onAllDone || (() => {});

    this._assets = getSharedITAssets();
    this._day = Number(gameState.state.time?.day) || 1;
    this._activeFaults = pickDailyFaults(this._day);
    this._completed = new Set();
    this._heldItem = null; // null | 'spare_blade' | 'recovery_usb'
    this._bladeState = 'faulty'; // 'faulty' | 'removed' | 'fixed'
    this._usbState = 'idle'; // 'idle' | 'recovering' | 'fixed'
    this._usbProgress = 0;
    this._switchClicks = 0; // 0 -> 1 (reset) -> 2 (patched/fixed)
    this._lanFixed = false;
    this._allDoneFired = false;
    this._beepCooldown = 0;
    this._audioCtx = null;

    this._createdTextures = [];
    this._createdMaterials = [];

    // Check which faults are active today
    this._hasLan = this._activeFaults.includes('lan_cable');
    this._hasBlade = this._activeFaults.includes('server_blade');
    this._hasUsb = this._activeFaults.includes('usb_recovery');
    this._hasSwitch = this._activeFaults.includes('switch_patch');

    this._buildInWorldProps();
    this._buildHeldPropRig();
    this._buildBeacon();
    this._buildHudPill();
    this._updateHudPill();
    this._updateBeaconTarget();

    // Non-blocking quick morning toast from Herr Schneider
    setTimeout(() => {
      if (!this._rootEl?.isConnected) return;
      this._toast(this._tr(
        `👔 Herr Schneider: "صباح الخير! عندنا ${this._activeFaults.length} أعطال IT اليوم — اتبع الإشارة المضيئة!"`,
        `👔 Herr Schneider: "Guten Morgen! Heute ${this._activeFaults.length} IT-Störungen — folge dem Signal!"`,
        `👔 Herr Schneider: "Morning! ${this._activeFaults.length} IT faults today — follow the beacon!"`
      ));
    }, 600);
  }

  _makeDynamicScreenTex(initialMode) {
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 224;
    const ctx = canvas.getContext('2d');
    drawMonitorCanvas(ctx, canvas.width, canvas.height, initialMode, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this._createdTextures.push(tex);
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    this._createdMaterials.push(mat);
    return { canvas, ctx, tex, mat };
  }

  _buildInWorldProps() {
    const { geo, mat } = this._assets;

    // 1. Disconnected LAN Cable & Glowing Port at Frau Weber's desk (x: 3.32, z: -0.22)
    this._lanGroup = new THREE.Group();
    this._lanGroup.position.set(3.26, 0.78, -0.22);
    const portBox = new THREE.Mesh(geo.portBoxGeo, mat.mDark);
    this._lanGroup.add(portBox);
    this._lanLed = new THREE.Mesh(geo.ledGeo, this._hasLan ? mat.mRed : mat.mGreen);
    this._lanLed.position.set(0, 0.06, 0.03);
    this._lanGroup.add(this._lanLed);
    this._lanCable = new THREE.Mesh(geo.cableCoilGeo, this._hasLan ? mat.mCableRed : mat.mCableBlue);
    this._lanCable.rotation.x = Math.PI / 2;
    this._lanCable.position.set(this._hasLan ? -0.14 : 0, -0.02, this._hasLan ? 0.14 : 0.02);
    this._lanGroup.add(this._lanCable);
    this._world.add(this._lanGroup);

    if (this._weberScreenMesh) {
      this._weberNetScr = this._makeDynamicScreenTex(this._hasLan ? 'error_net' : 'ok');
      this._weberScreenMesh.material = this._weberNetScr.mat;
    }

    // 2. Server Blade Swap: Rack bay slot (x: -4.15, z: -6.18) + Spare Blade shelf beside Azubi desk (x: -5.45, z: -0.55)
    this._rackBladeMesh = new THREE.Mesh(geo.bladeGeo, this._hasBlade ? mat.mRed : mat.mMetal);
    this._rackBladeMesh.position.set(-4.15, 1.32, -6.16);
    const rHandle = new THREE.Mesh(geo.handleGeo, mat.mChrome);
    rHandle.position.set(0, 0, 0.18);
    this._rackBladeMesh.add(rHandle);
    this._world.add(this._rackBladeMesh);

    this._spareShelf = new THREE.Group();
    this._spareShelf.position.set(-5.65, 0.41, -0.55);
    const stand = new THREE.Mesh(geo.standGeo, mat.mShelf);
    this._spareShelf.add(stand);
    this._spareBladePickup = new THREE.Mesh(geo.bladeGeo, mat.mCyanGlow);
    this._spareBladePickup.position.set(0, 0.49, 0.04);
    const sHandle = new THREE.Mesh(geo.handleGeo, mat.mChrome);
    sHandle.position.set(0, 0, 0.18);
    this._spareBladePickup.add(sHandle);
    this._spareBladePickup.visible = this._hasBlade;
    this._spareShelf.add(this._spareBladePickup);
    this._world.add(this._spareShelf);

    // 3. USB Linux Recovery Fix: Glowing USB stick on Azubi desk (x: -4.68, z: -0.35) + Frozen BSOD PC monitor on Azubi desk (x: -3.35, z: -0.80)
    this._usbPickup = new THREE.Group();
    this._usbPickup.position.set(-4.68, 0.80, -0.35);
    const uBody = new THREE.Mesh(geo.usbBodyGeo, mat.mCyanGlow);
    const uTip = new THREE.Mesh(geo.usbTipGeo, mat.mChrome);
    uTip.position.z = -0.09;
    this._usbPickup.add(uBody, uTip);
    this._usbPickup.visible = this._hasUsb;
    this._world.add(this._usbPickup);

    this._bsodScreenScr = this._makeDynamicScreenTex(this._hasUsb ? 'bsod' : 'ok');
    this._bsodMonitor = new THREE.Group();
    this._bsodMonitor.position.set(-3.35, 1.05, -0.80);
    this._bsodMonitor.rotation.y = -0.26;
    const bBack = new THREE.Mesh(geo.screenBackGeo, mat.mDark);
    const bPlane = new THREE.Mesh(geo.screenPlaneGeo, this._bsodScreenScr.mat);
    bPlane.position.z = 0.018;
    this._bsodMonitor.add(bBack, bPlane);
    this._world.add(this._bsodMonitor);

    // 4. Office Network Switch / Patch Unit (x: -2.15, y: 1.15, z: -3.22)
    this._switchGroup = new THREE.Group();
    this._switchGroup.position.set(-2.15, 1.15, -3.22);
    const swBox = new THREE.Mesh(geo.switchGeo, mat.mDark);
    this._switchGroup.add(swBox);
    this._switchLeds = [];
    for (let i = 0; i < 6; i++) {
      const px = -0.22 + i * 0.088;
      const slot = new THREE.Mesh(geo.portSlotGeo, mat.mChrome);
      slot.position.set(px, -0.015, 0.142);
      this._switchGroup.add(slot);

      const led = new THREE.Mesh(geo.smallLedGeo, this._hasSwitch ? mat.mAmber : mat.mGreen);
      led.position.set(px, 0.025, 0.144);
      this._switchGroup.add(led);
      this._switchLeds.push(led);
    }
    this._world.add(this._switchGroup);
  }

  _buildHeldPropRig() {
    const { geo, mat } = this._assets;
    this._heldRig = new THREE.Group();
    this._heldRig.position.set(0.27, -0.28, -0.48);

    // Held spare server blade
    this._heldBlade = new THREE.Mesh(geo.bladeGeo, mat.mMetal);
    this._heldBlade.scale.set(0.58, 0.58, 0.58);
    this._heldBlade.rotation.set(0.15, -0.35, 0.05);
    const hLed = new THREE.Mesh(geo.ledGeo, mat.mGreen);
    hLed.position.set(-0.15, 0.01, 0.175);
    this._heldBlade.add(hLed);
    this._heldBlade.visible = false;
    this._heldRig.add(this._heldBlade);

    // Held IT-Recovery USB stick
    this._heldUsb = new THREE.Group();
    const huBody = new THREE.Mesh(geo.usbBodyGeo, mat.mCyanGlow);
    const huTip = new THREE.Mesh(geo.usbTipGeo, mat.mChrome);
    huTip.position.z = -0.09;
    this._heldUsb.add(huBody, huTip);
    this._heldUsb.scale.set(1.45, 1.45, 1.45);
    this._heldUsb.rotation.set(0.3, -0.4, 0.1);
    this._heldUsb.visible = false;
    this._heldRig.add(this._heldUsb);

    this._camera.add(this._heldRig);
  }

  _buildBeacon() {
    const { geo, mat } = this._assets;
    this._beacon = new THREE.Group();
    const ring = new THREE.Mesh(geo.ringGeo, mat.mBeaconRing);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    const pillar = new THREE.Mesh(geo.pillarGeo, mat.mBeaconPillar);
    pillar.position.y = 1.1;
    this._beacon.add(ring, pillar);
    this._beaconRing = ring;
    this._beacon.visible = false;
    this._world.add(this._beacon);
  }

  _buildHudPill() {
    if (!document.getElementById('wi-it-styles')) {
      const st = document.createElement('style');
      st.id = 'wi-it-styles';
      st.textContent = `
        .wi-it-pill {
          position: absolute;
          top: 50px;
          left: 50%;
          transform: translateX(-50%);
          z-index: 9;
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 5px 12px;
          border-radius: 999px;
          background: rgba(15, 23, 42, 0.88);
          border: 1px solid rgba(56, 189, 248, 0.55);
          color: #f8fafc;
          font-size: 0.74rem;
          font-weight: 800;
          white-space: nowrap;
          pointer-events: none;
          box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
        }
        .wi-it-pill.done {
          border-color: rgba(34, 197, 94, 0.75);
          color: #86efac;
        }
      `;
      document.head.appendChild(st);
    }

    const pill = document.createElement('div');
    pill.className = 'wi-it-pill';
    pill.id = 'wi-it-pill';
    this._rootEl.appendChild(pill);
    this._pillEl = pill;
  }

  _updateHudPill() {
    if (!this._pillEl) return;
    const total = this._activeFaults.length;
    const done = this._completed.size;
    const stats = getProbezeitStats();
    const isDone = done >= total;
    this._pillEl.classList.toggle('done', isDone);
    if (isDone) {
      this._pillEl.textContent = this._tr(
        `✅ مهام IT اليوم: ${done}/${total} · سمعة: ${stats.workReputation}% — الباب مفتوح!`,
        `✅ IT-Aufgaben: ${done}/${total} · Ruf: ${stats.workReputation}% — Feierabend!`,
        `✅ IT Tasks: ${done}/${total} · Rep: ${stats.workReputation}% — Exit open!`
      );
    } else {
      this._pillEl.textContent = this._tr(
        `🔧 مهام IT اليوم: ${done}/${total} · سمعة: ${stats.workReputation}%`,
        `🔧 IT-Aufgaben: ${done}/${total} · Ruf: ${stats.workReputation}%`,
        `🔧 IT Tasks: ${done}/${total} · Rep: ${stats.workReputation}%`
      );
    }
  }

  _ensureAudio() {
    if (this._audioCtx) return this._audioCtx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this._audioCtx = new AC();
    } catch {}
    return this._audioCtx;
  }

  _sfx(type) {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.connect(g);
    g.connect(ctx.destination);

    if (type === 'click') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.05);
      g.gain.setValueAtTime(0.06, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
      osc.start(now);
      osc.stop(now + 0.08);
    } else if (type === 'fan') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(380, now + 0.55);
      g.gain.setValueAtTime(0.035, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
      osc.start(now);
      osc.stop(now + 0.68);
    } else if (type === 'beep') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      g.gain.setValueAtTime(0.03, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      osc.start(now);
      osc.stop(now + 0.16);
    } else {
      // 'ok' / 'done'
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523, now);
      osc.frequency.setValueAtTime(659, now + 0.08);
      osc.frequency.setValueAtTime(784, now + 0.16);
      g.gain.setValueAtTime(0.07, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      osc.start(now);
      osc.stop(now + 0.36);
    }
  }

  getDoneCount() {
    return this._completed.size;
  }

  getTotalCount() {
    return this._activeFaults.length;
  }

  isAllDone() {
    return this._completed.size >= this._activeFaults.length;
  }

  _setHeldItem(item) {
    this._heldItem = item;
    this._heldBlade.visible = item === 'spare_blade';
    this._heldUsb.visible = item === 'recovery_usb';
  }

  _nextBeaconPos() {
    for (let i = 0; i < this._activeFaults.length; i++) {
      const f = this._activeFaults[i];
      if (this._completed.has(f)) continue;
      if (f === 'lan_cable') return { x: 3.3, z: 0.45 };
      if (f === 'server_blade') {
        if (this._bladeState === 'removed' && this._heldItem !== 'spare_blade') {
          return { x: -5.25, z: -0.55 };
        }
        return { x: -4.15, z: -5.55 };
      }
      if (f === 'usb_recovery') {
        if (this._usbState === 'idle' && this._heldItem !== 'recovery_usb') {
          return { x: -4.68, z: 0.48 };
        }
        return { x: -3.35, z: 0.48 };
      }
      if (f === 'switch_patch') return { x: -2.15, z: -2.55 };
    }
    return null;
  }

  _updateBeaconTarget() {
    const pos = this._nextBeaconPos();
    if (!pos) {
      this._beacon.visible = false;
      return;
    }
    this._beacon.position.set(pos.x, 0, pos.z);
    this._beacon.visible = true;
  }

  getInteractCandidate(playerPos) {
    if (!playerPos) return null;

    // 1. Disconnected LAN cable at Frau Weber's desk
    if (this._hasLan && !this._completed.has('lan_cable')) {
      if (Math.hypot(playerPos.x - 3.3, playerPos.z - 0.55) < 2.2) {
        return {
          id: 'it_lan_fix',
          style: 'success',
          label: this._tr('🔌 توصيل كبل الشبكة (LAN)', '🔌 LAN-Kabel einstecken', '🔌 Plug In LAN Cable')
        };
      }
    }

    // 2. Server Blade Swap
    if (this._hasBlade && !this._completed.has('server_blade')) {
      if (this._bladeState === 'faulty' && Math.hypot(playerPos.x + 4.15, playerPos.z + 5.55) < 2.2) {
        return {
          id: 'it_blade_pull',
          style: 'danger',
          label: this._tr('📤 سحب الـ Blade المعطّل', '📤 Defektes Blade ziehen', '📤 Pull Faulty Blade')
        };
      }
      if (this._bladeState === 'removed' && this._heldItem !== 'spare_blade' && Math.hypot(playerPos.x + 5.25, playerPos.z + 0.55) < 2.2) {
        return {
          id: 'it_blade_grab',
          style: 'success',
          label: this._tr('📦 حمل قطعة سيرفر احتياطية', '📦 Ersatz-Blade nehmen', '📦 Grab Spare Blade')
        };
      }
      if (this._bladeState === 'removed' && this._heldItem === 'spare_blade' && Math.hypot(playerPos.x + 4.15, playerPos.z + 5.55) < 2.3) {
        return {
          id: 'it_blade_insert',
          style: 'success',
          label: this._tr('📥 تركيب الـ Blade الجديد', '📥 Neues Blade einsetzen', '📥 Slot New Blade')
        };
      }
    }

    // 3. USB Linux Recovery Fix
    if (this._hasUsb && !this._completed.has('usb_recovery')) {
      if (this._usbState === 'idle' && this._heldItem !== 'recovery_usb' && Math.hypot(playerPos.x + 4.68, playerPos.z - 0.5) < 2.0) {
        return {
          id: 'it_usb_grab',
          style: 'success',
          label: this._tr('💾 حمل فلاشة IT-Recovery USB', '💾 Recovery-USB nehmen', '💾 Grab Recovery USB')
        };
      }
      if (this._usbState === 'idle' && this._heldItem === 'recovery_usb' && Math.hypot(playerPos.x + 3.35, playerPos.z - 0.5) < 2.2) {
        return {
          id: 'it_usb_plug',
          style: 'success',
          label: this._tr('🔌 تركيب الفلاشة وتشغيل الإصلاح', '🔌 USB einstecken & starten', '🔌 Plug USB & Recover')
        };
      }
    }

    // 4. Office Network Switch Reset & Patch
    if (this._hasSwitch && !this._completed.has('switch_patch')) {
      if (Math.hypot(playerPos.x + 2.15, playerPos.z + 2.55) < 2.2) {
        if (this._switchClicks === 0) {
          return {
            id: 'it_switch_reset',
            label: this._tr('🔄 إعادة تشغيل السويتش (Reset)', '🔄 Switch neu starten', '🔄 Reset Switch')
          };
        }
        return {
          id: 'it_switch_patch',
          style: 'success',
          label: this._tr('🔌 تثبيت Patch الكابلات (6/6)', '🔌 Patchkabel prüfen', '🔌 Patch Switch Ports')
        };
      }
    }

    return null;
  }

  _markFaultComplete(id, toastMsg) {
    if (this._completed.has(id)) return;
    this._completed.add(id);
    this._sfx('ok');
    this._updateHudPill();
    this._updateBeaconTarget();
    this._toast(toastMsg);

    if (this.isAllDone() && !this._allDoneFired) {
      this._allDoneFired = true;
      this._onAllDone();
    }
  }

  handleInteract(actionId) {
    if (actionId === 'it_lan_fix') {
      this._lanFixed = true;
      this._lanLed.material = this._assets.mat.mGreen;
      this._lanCable.material = this._assets.mat.mCableBlue;
      this._lanCable.position.set(0, -0.02, 0.02);
      if (this._weberNetScr) {
        drawMonitorCanvas(this._weberNetScr.ctx, 384, 224, 'ok');
        this._weberNetScr.tex.needsUpdate = true;
      }
      this._sfx('click');
      this._markFaultComplete('lan_cable', this._tr(
        '✅ Frau Weber: "Danke! الإنترنت رجع فوراً!"',
        '✅ Frau Weber: "Danke! Das Netz läuft wieder!"',
        '✅ Frau Weber: "Thanks! Network is back!"'
      ));
      return true;
    }

    if (actionId === 'it_blade_pull') {
      this._bladeState = 'removed';
      this._rackBladeMesh.visible = false;
      this._sfx('click');
      this._updateBeaconTarget();
      this._toast(this._tr(
        '📤 تم سحب القطعة المعطّلة — روح الرف جنب مكتبك وجيب وحدة جديدة!',
        '📤 Defektes Blade draußen — hol Ersatz am Regal!',
        '📤 Faulty blade removed — grab spare blade from supply shelf!'
      ));
      return true;
    }

    if (actionId === 'it_blade_grab') {
      this._spareBladePickup.visible = false;
      this._setHeldItem('spare_blade');
      this._sfx('click');
      this._updateBeaconTarget();
      this._toast(this._tr(
        '📦 حملت قطعة السيرفر الجديدة — ارجع غرفة السيرفرات وركّبها!',
        '📦 Ersatz-Blade dabei — ab in den Serverraum!',
        '📦 Holding spare blade — return to server rack!'
      ));
      return true;
    }

    if (actionId === 'it_blade_insert') {
      this._bladeState = 'fixed';
      this._setHeldItem(null);
      this._rackBladeMesh.material = this._assets.mat.mGreen;
      this._rackBladeMesh.visible = true;
      if (this._serverAlarmMat) {
        this._serverAlarmMat.color.set('#22c55e');
        this._serverAlarmMat.emissive.set('#22c55e');
      }
      if (this._serverAlarmLight) this._serverAlarmLight.color.set('#22c55e');
      this._onServerFixed();
      this._sfx('fan');
      this._markFaultComplete('server_blade', this._tr(
        '✅ تم تركيب الـ Blade الجديد — المراوح والـ LED خضراء تمام!',
        '✅ Neues Server-Blade läuft — alle LEDs grün!',
        '✅ New server blade running — green LEDs!'
      ));
      return true;
    }

    if (actionId === 'it_usb_grab') {
      this._usbPickup.visible = false;
      this._setHeldItem('recovery_usb');
      this._sfx('click');
      this._updateBeaconTarget();
      this._toast(this._tr(
        '💾 حملت فلاشة Recovery USB — ركّبها بالكمبيوتر المعطّل!',
        '💾 Recovery-USB bereit — in den abgestürzten PC stecken!',
        '💾 Holding Recovery USB — plug into the frozen PC!'
      ));
      return true;
    }

    if (actionId === 'it_usb_plug') {
      this._usbState = 'recovering';
      this._usbProgress = 0;
      this._setHeldItem(null);
      this._sfx('click');
      this._toast(this._tr(
        '⏳ جاري إصلاح النظام عبر Linux Recovery...',
        '⏳ Linux Recovery läuft...',
        '⏳ Running Linux Recovery...'
      ));
      return true;
    }

    if (actionId === 'it_switch_reset') {
      this._switchClicks = 1;
      for (let i = 0; i < 3; i++) {
        this._switchLeds[i].material = this._assets.mat.mGreen;
      }
      this._sfx('click');
      this._toast(this._tr(
        '🔄 تمت إعادة التشغيل (3/6 LED خضراء) — ثبّت Patch الكابلات!',
        '🔄 Neustart OK (3/6 LEDs grün) — jetzt patchen!',
        '🔄 Switch reset OK (3/6 LEDs green) — patch remaining ports!'
      ));
      return true;
    }

    if (actionId === 'it_switch_patch') {
      this._switchClicks = 2;
      for (let i = 0; i < this._switchLeds.length; i++) {
        this._switchLeds[i].material = this._assets.mat.mGreen;
      }
      this._sfx('click');
      this._markFaultComplete('switch_patch', this._tr(
        '✅ السويتش يعمل بكفاءة — جميع المؤشرات خضراء (6/6)!',
        '✅ Switch gepatcht — alle 6 LEDs grün!',
        '✅ Switch patched — all 6 LEDs green!'
      ));
      return true;
    }

    return false;
  }

  /**
   * Apply Probezeit career result when leaving TechNova IT.
   * Returns { reputationDelta, bonusMoney, warningIssued, raiseUnlocked, msg }
   */
  applyShiftOutcome() {
    const c = (gameState.state.career = gameState.state.career || {});
    const n = gameState.state.player?.needs;
    let rep = Number.isFinite(Number(c.workReputation)) ? Number(c.workReputation) : 55;
    let warnings = Math.max(0, Number(c.probezeitWarnings) || 0);
    let shifts = Math.max(0, Number(c.shiftsCompleted) || 0);
    let raiseUnlocked = Boolean(c.salaryRaiseUnlocked);

    if (this.isAllDone()) {
      const bonus = 15 + Math.floor(Math.random() * 11); // €15–€25
      rep = Math.min(100, rep + 6);
      shifts += 1;
      gameState.state.player.money = Math.round(((gameState.state.player.money || 0) + bonus) * 100) / 100;
      germanEconomySystem.addTransaction('💼 مكافأة أداء TechNova IT', bonus);

      let raiseMsg = '';
      if (!raiseUnlocked && rep >= 85 && shifts >= 3) {
        raiseUnlocked = true;
        gameState.state.player.money = Math.round(((gameState.state.player.money || 0) + 80) * 100) / 100;
        germanEconomySystem.addTransaction('🎉 علاوة اجتياز Probezeit (+80 €)', 80);
        raiseMsg = ' · 🎉 اجتزت Probezeit (+80 € علاوة)!';
      }

      c.workReputation = rep;
      c.probezeitWarnings = warnings;
      c.shiftsCompleted = shifts;
      c.salaryRaiseUnlocked = raiseUnlocked;
      eventBus.emit('hud:refresh');

      return {
        allDone: true,
        bonusMoney: bonus,
        reputationDelta: 6,
        warningIssued: false,
        raiseUnlocked,
        msg: this._tr(
          `👔 Herr Schneider: "شغل ممتاز! (+${bonus} € · سمعة ${rep}%)${raiseMsg}"`,
          `👔 Herr Schneider: "Top Arbeit! (+${bonus} € · Ruf ${rep}%)${raiseMsg}"`,
          `👔 Herr Schneider: "Great work! (+${bonus} € · Rep ${rep}%)${raiseMsg}"`
        )
      };
    }

    // Left early with unfinished critical faults
    rep = Math.max(0, rep - 10);
    warnings = Math.min(3, warnings + 1);
    if (n) n.stress = Math.min(100, (n.stress || 20) + 15);
    c.workReputation = rep;
    c.probezeitWarnings = warnings;
    eventBus.emit('hud:refresh');

    return {
      allDone: false,
      bonusMoney: 0,
      reputationDelta: -10,
      warningIssued: true,
      raiseUnlocked,
      msg: this._tr(
        `⚠️ Herr Schneider: "خرجت قبل إصلاح الأعطال! تحذير Abmahnung (${warnings}/3 · سمعة ${rep}%)"`,
        `⚠️ Herr Schneider: "Abmahnung! (${warnings}/3 · Ruf ${rep}%)"`,
        `⚠️ Herr Schneider: "Early exit warning! Abmahnung (${warnings}/3 · Rep ${rep}%)"`
      )
    };
  }

  update(dt, t) {
    // Animate pulsing 3D beacon
    if (this._beacon.visible) {
      const s = 1 + Math.sin(t * 4.5) * 0.09;
      this._beaconRing.scale.set(s, s, 1);
      this._beacon.rotation.y = t * 0.7;
    }

    // Subtle warning beep while server blade is faulty
    if (this._hasBlade && this._bladeState === 'faulty') {
      this._beepCooldown -= dt;
      if (this._beepCooldown <= 0) {
        this._beepCooldown = 3.2;
        this._sfx('beep');
      }
    }

    // Live 3.5s USB Linux Recovery progress bar on 3D monitor
    if (this._usbState === 'recovering') {
      this._usbProgress = Math.min(1, this._usbProgress + dt / 3.5);
      drawMonitorCanvas(this._bsodScreenScr.ctx, 384, 224, 'recovering', this._usbProgress);
      this._bsodScreenScr.tex.needsUpdate = true;
      if (this._usbProgress >= 1) {
        this._usbState = 'fixed';
        drawMonitorCanvas(this._bsodScreenScr.ctx, 384, 224, 'ok', 1);
        this._bsodScreenScr.tex.needsUpdate = true;
        this._markFaultComplete('usb_recovery', this._tr(
          '✅ تم إصلاح النظام بنجاح! (Linux Recovery 100%)',
          '✅ System wiederhergestellt (100%)!',
          '✅ System recovered (100%)!'
        ));
      }
    }

    // Blink faulty pickup glow gently
    if (this._usbPickup?.visible) {
      this._usbPickup.position.y = 0.80 + Math.sin(t * 3.8) * 0.015;
    }
    if (this._spareBladePickup?.visible) {
      this._spareBladePickup.position.y = 0.49 + Math.sin(t * 3.4) * 0.012;
    }
  }

  dispose() {
    if (this._audioCtx) {
      this._audioCtx.close().catch(() => {});
      this._audioCtx = null;
    }
    this._pillEl?.remove();
    this._pillEl = null;
    this._camera?.remove(this._heldRig);
    this._world?.remove(this._lanGroup, this._rackBladeMesh, this._spareShelf, this._usbPickup, this._bsodMonitor, this._switchGroup, this._beacon);
    this._createdTextures.forEach((tex) => tex.dispose());
    this._createdTextures = [];
    this._createdMaterials.forEach((m) => m.dispose());
    this._createdMaterials = [];
    document.getElementById('wi-it-styles')?.remove();
  }
}
