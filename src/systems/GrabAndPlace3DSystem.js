import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { ausbildungSystem } from './AusbildungSystem.js';
import { addFridgeMeals } from './LifeEconomyModule.js';

/* ============================================================================
 * GrabAndPlace3DSystem.js
 * True First-Person 3D Grab, Carry & Place Simulator Mechanics (Zero legacy edits):
 *  - Physically pick up 3D props into your hands in front of the camera
 *    (synced in world space so it ALWAYS renders regardless of scene camera tree!)
 *  - Smooth spring sway, walking bob, gripping 3D hands, & procedural foley SFX
 *  - Glowing translucent green 3D Placement Ghosts appear when carrying an item!
 *  - Scene-specific authentic simulator loops:
 *      * Apartment ('interior'):
 *          1. Yellow-labeled DHL Paket at door -> carry to Desk -> unpack (+25€ / Meal)
 *          2. Steaming Espresso Mug in kitchen -> sip on the go OR place on Desk Coaster
 *      * TechNova IT ('office', auto-hidden in Berufsschule):
 *          1. Customer PC Delivery Box -> carry to PC Repair Bench ghost (+35€ · +18 XP)
 *      * EDEKA ('shop'):
 *          1. German Grocery Restock Crate -> carry to shelf ghost (+16€ · +10 XP)
 * ============================================================================ */

const _camPos = new THREE.Vector3();
const _camQuat = new THREE.Quaternion();
const _camDir = new THREE.Vector3();
const _prevCamPos = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();
const _offsetVec = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();

let foleyAudio = null;

function playFoleySfx(type) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!foleyAudio) foleyAudio = new Ctx();
    if (foleyAudio.state === 'suspended') foleyAudio.resume();
    const ctx = foleyAudio;
    const now = ctx.currentTime;

    const tone = (f0, f1, dur, vol = 0.08, wave = 'triangle', delay = 0) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = wave;
      o.frequency.setValueAtTime(f0, now + delay);
      o.frequency.exponentialRampToValueAtTime(f1, now + delay + dur);
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.exponentialRampToValueAtTime(vol, now + delay + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      o.connect(g).connect(ctx.destination);
      o.start(now + delay);
      o.stop(now + delay + dur + 0.02);
    };

    if (type === 'pickup') {
      tone(180, 340, 0.08, 0.08, 'triangle', 0);
      tone(420, 520, 0.06, 0.05, 'sine', 0.04);
    } else if (type === 'place') {
      tone(220, 95, 0.11, 0.11, 'triangle', 0);
      tone(587, 880, 0.12, 0.08, 'triangle', 0.07);
      tone(880, 1174, 0.16, 0.08, 'triangle', 0.16);
    } else if (type === 'drop') {
      tone(170, 82, 0.10, 0.09, 'triangle', 0);
    } else if (type === 'sip') {
      tone(340, 560, 0.12, 0.06, 'sine', 0);
      tone(520, 410, 0.10, 0.05, 'sine', 0.12);
    }
  } catch {
    // Ignore audio errors
  }
}

function injectGrabStyles() {
  if (document.getElementById('azubi-grab3d-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-grab3d-styles';
  s.textContent = `
    .gp-prompt-bar {
      position: fixed;
      left: 50%;
      bottom: calc(66px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%) translateY(10px);
      z-index: 26;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transition: opacity 0.15s ease, transform 0.15s ease, visibility 0.15s ease;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    }
    .gp-prompt-bar.show {
      opacity: 1;
      visibility: visible;
      transform: translateX(-50%) translateY(0);
    }
    .gp-btn {
      border: 1.5px solid rgba(56, 189, 248, 0.8);
      background: rgba(9, 16, 30, 0.92);
      color: #f8fafc;
      padding: 8px 14px;
      border-radius: 12px;
      font-size: 0.80rem;
      font-weight: 900;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      pointer-events: auto !important;
      touch-action: manipulation;
      white-space: nowrap;
      box-shadow: 0 8px 22px rgba(0, 0, 0, 0.52);
    }
    .gp-btn:active { transform: scale(0.94); }
    .gp-btn.place {
      background: linear-gradient(135deg, #22c55e, #15803d);
      border-color: #86efac;
      color: #022c22;
      box-shadow: 0 0 18px rgba(74, 222, 128, 0.55);
    }
    .gp-btn.sip {
      background: rgba(120, 53, 15, 0.9);
      border-color: #fbbf24;
      color: #fef3c7;
    }
    .gp-btn.drop {
      background: rgba(30, 41, 59, 0.9);
      border-color: rgba(148, 163, 184, 0.5);
      color: #cbd5e1;
      padding: 8px 11px;
    }

    .gp-carry-chip {
      position: fixed;
      left: 50%;
      top: calc(82px + env(safe-area-inset-top, 0px));
      transform: translateX(-50%);
      z-index: 20;
      background: rgba(8, 15, 28, 0.84);
      border: 1px solid rgba(74, 222, 128, 0.55);
      color: #dcfce7;
      padding: 5px 12px;
      border-radius: 999px;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      font-size: 0.72rem;
      font-weight: 800;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.18s ease;
      white-space: nowrap;
    }
    .gp-carry-chip.show { opacity: 1; }
  `;
  document.head.appendChild(s);
}

function isBlockingModalOpen(hostParent, ownEls) {
  const vw = window.innerWidth || 360;
  const vh = window.innerHeight || 640;
  const roots = [document.body];
  if (hostParent && hostParent !== document.body) roots.push(hostParent);

  for (const r of roots) {
    if (!r || !r.children) continue;
    for (const child of r.children) {
      if (!child || child.nodeType !== 1 || ownEls.has(child)) continue;
      if (child.dataset.gpOwn === '1' || child.dataset.schOwn === '1' || child.dataset.wsOwn === '1') continue;
      const tag = child.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'CANVAS' || tag === 'LINK') continue;
      if (
        child.classList?.contains('sim-compass') ||
        child.classList?.contains('sfx-layer') ||
        child.classList?.contains('cf-zoom-veil') ||
        (child.id && child.id.startsWith('azubi-cinematic-vig-'))
      ) {
        continue;
      }
      if (child.querySelector && child.querySelector('canvas')) {
        for (const sub of child.children) {
          if (!sub || sub.nodeType !== 1 || sub.querySelector?.('canvas')) continue;
          const scs = window.getComputedStyle(sub);
          if (scs.display === 'none' || scs.visibility === 'hidden' || parseFloat(scs.opacity || '1') <= 0.08) continue;
          if (scs.pointerEvents === 'none') continue;
          const sr = sub.getBoundingClientRect();
          if (sr.width >= vw * 0.4 && sr.height >= vh * 0.44 && (sub.textContent || '').trim().length >= 4) return true;
        }
        continue;
      }
      const cs = window.getComputedStyle(child);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') <= 0.08) continue;
      if (cs.pointerEvents === 'none') continue;
      const rect = child.getBoundingClientRect();
      if (rect.width >= vw * 0.38 && rect.height >= vh * 0.42 && (child.textContent || '').trim().length >= 4) return true;
    }
  }
  return false;
}

/* ---------------- Build Detailed 3D Grabbable Props ---------------- */

function createHoldingHandsRig(width, helpers, singleRightHand = false) {
  const { put, mTrack } = helpers;
  const g = new THREE.Group();
  g.visible = false;

  const mSkin = mTrack({ color: '#e5b896', roughness: 0.72 });
  const mSleeve = mTrack({ color: '#1e293b', roughness: 0.8 });

  const sides = singleRightHand ? [1] : [-1, 1];
  for (const s of sides) {
    const x = s * (width * 0.5 + 0.032);
    put(new RoundedBoxGeometry(0.055, 0.07, 0.11, 2, 0.018), mSkin, x, -0.01, 0.03, g);
    put(new RoundedBoxGeometry(0.068, 0.076, 0.22, 2, 0.02), mSleeve, x + s * 0.015, -0.03, 0.19, g, [0.08, -s * 0.12, 0]);
  }
  return g;
}

function buildDhlParcelMesh(helpers) {
  const { put, mTrack, bTrack, makeTex } = helpers;
  const g = new THREE.Group();

  const mCardboard = mTrack({ color: '#c89b63', roughness: 0.86 });
  const mTape = mTrack({ color: '#b48349', roughness: 0.48 });

  put(new RoundedBoxGeometry(0.36, 0.24, 0.28, 2, 0.012), mCardboard, 0, 0.12, 0, g);
  // Top packing tape seam
  put(new THREE.BoxGeometry(0.365, 0.008, 0.055), mTape, 0, 0.241, 0, g);

  const labelTex = makeTex(256, 160, (c, w, h) => {
    c.fillStyle = '#facc15'; c.fillRect(0, 0, w, 54);
    c.fillStyle = '#dc2626'; c.font = 'italic 900 34px sans-serif'; c.fillText('DHL PAKET', 16, 40);
    c.fillStyle = '#ffffff'; c.fillRect(0, 54, w, h - 54);
    c.fillStyle = '#0f172a'; c.font = 'bold 18px sans-serif';
    c.fillText('Lindenstraße 14 · WG', 14, 84);
    c.font = '14px monospace';
    c.fillText('DE-10115 BERLIN · IT-PARTS', 14, 108);
    // Mini barcode
    for (let x = 14; x < 236; x += 7) {
      c.fillRect(x, 120, x % 14 === 0 ? 4 : 2, 28);
    }
  });
  put(new THREE.PlaneGeometry(0.24, 0.15), bTrack({ map: labelTex }), 0, 0.243, 0.02, g, [-Math.PI / 2, 0, 0]);
  put(new THREE.PlaneGeometry(0.22, 0.13), bTrack({ map: labelTex }), 0, 0.12, 0.142, g);

  const hands = createHoldingHandsRig(0.36, helpers, false);
  hands.position.y = 0.11;
  g.add(hands);

  return { group: g, hands, size: [0.38, 0.26, 0.30] };
}

function buildCoffeeMugMesh(helpers) {
  const { put, mTrack } = helpers;
  const g = new THREE.Group();

  const mCeramic = mTrack({ color: '#f8fafc', roughness: 0.22, metalness: 0.08 });
  const mCoffee = mTrack({ color: '#3b1d0c', roughness: 0.18 });
  const mBand = mTrack({ color: '#0284c7', roughness: 0.35 });
  const mSteam = mTrack({ color: '#ffffff', transparent: true, opacity: 0.38, depthWrite: false });

  // Lathe ceramic mug body
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.044, 0.0),
    new THREE.Vector2(0.048, 0.015),
    new THREE.Vector2(0.050, 0.115),
    new THREE.Vector2(0.046, 0.118),
    new THREE.Vector2(0.042, 0.095)
  ];
  put(new THREE.LatheGeometry(pts, 18), mCeramic, 0, 0, 0, g);
  put(new THREE.CylinderGeometry(0.043, 0.043, 0.008, 16), mCoffee, 0, 0.098, 0, g);
  put(new THREE.CylinderGeometry(0.0505, 0.0505, 0.024, 18, 1, true), mBand, 0, 0.058, 0, g);
  put(new THREE.TorusGeometry(0.026, 0.006, 8, 14, Math.PI), mCeramic, 0.048, 0.06, 0, g, [0, 0, -Math.PI / 2]);

  // Subtle animated steam puffs
  const steamGroup = new THREE.Group();
  const puffs = [];
  for (let i = 0; i < 3; i++) {
    const p = put(new THREE.SphereGeometry(0.014, 7, 6), mSteam, (i - 1) * 0.012, 0.13 + i * 0.035, 0, steamGroup);
    puffs.push(p);
  }
  g.add(steamGroup);

  const hands = createHoldingHandsRig(0.11, helpers, true);
  hands.position.set(0.02, 0.05, 0.02);
  g.add(hands);

  return { group: g, hands, puffs, size: [0.14, 0.14, 0.14] };
}

function buildTechCrateMesh(helpers, { title = 'IT-LIEFERUNG', accent = '#38bdf8', bodyCol = '#1e293b' } = {}) {
  const { put, mTrack, bTrack, makeTex } = helpers;
  const g = new THREE.Group();

  const mCrate = mTrack({ color: bodyCol, roughness: 0.5, metalness: 0.28 });
  const mTrim = mTrack({ color: accent, roughness: 0.4, metalness: 0.3 });

  put(new RoundedBoxGeometry(0.42, 0.28, 0.32, 2, 0.016), mCrate, 0, 0.14, 0, g);
  put(new THREE.BoxGeometry(0.43, 0.028, 0.33), mTrim, 0, 0.26, 0, g);
  put(new THREE.BoxGeometry(0.43, 0.022, 0.33), mTrim, 0, 0.02, 0, g);

  const tex = makeTex(256, 96, (c, w, h) => {
    c.fillStyle = '#0f172a'; c.fillRect(0, 0, w, h);
    c.strokeStyle = accent; c.lineWidth = 6; c.strokeRect(4, 4, w - 8, h - 8);
    c.fillStyle = '#ffffff'; c.font = 'bold 28px sans-serif'; c.textAlign = 'center';
    c.fillText(title, w / 2, 46);
    c.fillStyle = accent; c.font = 'bold 17px monospace';
    c.fillText('FRAGILE · HANDLE 3D', w / 2, 76);
  });
  put(new THREE.PlaneGeometry(0.32, 0.12), bTrack({ map: tex }), 0, 0.14, 0.163, g);
  put(new THREE.PlaneGeometry(0.32, 0.12), bTrack({ map: tex }), 0, 0.14, -0.163, g, [0, Math.PI, 0]);

  const hands = createHoldingHandsRig(0.42, helpers, false);
  hands.position.y = 0.13;
  g.add(hands);

  return { group: g, hands, size: [0.44, 0.30, 0.34] };
}

function createPlacementGhost(sizeArr, pos, helpers) {
  const { gTrack, mTrack, bTrack } = helpers;
  const g = new THREE.Group();
  g.position.copy(pos);
  g.visible = false;

  const boxGeo = gTrack(new RoundedBoxGeometry(sizeArr[0], sizeArr[1], sizeArr[2], 2, 0.015));
  const fillMat = mTrack({
    color: '#4ade80',
    emissive: '#22c55e',
    emissiveIntensity: 0.9,
    transparent: true,
    opacity: 0.26,
    depthWrite: false
  });
  const fill = new THREE.Mesh(boxGeo, fillMat);
  fill.position.y = sizeArr[1] * 0.5;
  g.add(fill);

  const edgesGeo = gTrack(new THREE.EdgesGeometry(new THREE.BoxGeometry(sizeArr[0] * 1.02, sizeArr[1] * 1.02, sizeArr[2] * 1.02)));
  const wireMat = new THREE.LineBasicMaterial({ color: '#86efac', transparent: true, opacity: 0.92 });
  helpers.mats.push(wireMat);
  const wire = new THREE.LineSegments(edgesGeo, wireMat);
  wire.position.y = sizeArr[1] * 0.5;
  g.add(wire);

  // Floating bobbing downward chevron arrow above the placement ghost
  const arrowMat = bTrack({ color: '#4ade80', transparent: true, opacity: 0.9 });
  const cone = new THREE.Mesh(gTrack(new THREE.ConeGeometry(0.08, 0.16, 4)), arrowMat);
  cone.rotation.x = Math.PI;
  cone.position.y = sizeArr[1] + 0.24;
  g.add(cone);

  return { group: g, fillMat, cone, baseY: sizeArr[1] + 0.24 };
}

/* ---------------- Find Kitchen Counter Anchor Dynamically ---------------- */

function findKitchenCounterAnchor(scene) {
  let found = null;
  scene.traverse((obj) => {
    if (found || !obj.isMesh || !obj.geometry || !obj.visible) return;
    obj.updateWorldMatrix(true, false);
    _box.setFromObject(obj);
    _box.getSize(_size);
    _box.getCenter(_center);
    if (_center.x < -0.5 && _box.max.y >= 0.78 && _box.max.y <= 1.05 && _size.x >= 0.55 && _size.z >= 0.35) {
      found = new THREE.Vector3(_center.x + 0.24, _box.max.y + 0.005, _center.z);
    }
  });
  return found || new THREE.Vector3(-1.75, 0.90, -2.55);
}

/* ---------------- Main Entrypoint ---------------- */

export function attachGrabAndPlace3D(scene, renderer = null, { preset = 'interior' } = {}) {
  if (!scene || (preset !== 'interior' && preset !== 'office' && preset !== 'shop')) {
    return { dispose() {} };
  }

  injectGrabStyles();

  let disposed = false;
  let camera = null;
  let rafId = null;
  let lastNow = performance.now();
  let lastModalCheck = 0;
  let modalBlocked = false;
  let isBerufsschule = false;
  let hasPrevCam = false;
  let walkPhase = 0;
  let swayX = 0;
  let swayY = 0;

  const geos = [];
  const mats = [];
  const texs = [];
  const helpers = {
    geos,
    mats,
    texs,
    gTrack: (g) => { geos.push(g); return g; },
    mTrack: (opts) => { const m = new THREE.MeshStandardMaterial(opts); mats.push(m); return m; },
    bTrack: (opts) => { const m = new THREE.MeshBasicMaterial(opts); mats.push(m); return m; },
    makeTex: (w, h, draw) => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      draw(c.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      texs.push(t);
      return t;
    },
    put: (geo, mat, x, y, z, parent, rot = null) => {
      const m = new THREE.Mesh(geo, mat);
      geos.push(geo);
      m.position.set(x, y, z);
      if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
      parent.add(m);
      return m;
    }
  };

  const hostParent = renderer?.domElement?.parentElement?.parentElement || document.body;
  const root = new THREE.Group();
  root.name = `azubi-grab3d-${preset}`;
  scene.add(root);

  const items = [];
  let heldItem = null;
  let lookedItem = null;
  let lookingAtGhost = false;

  const today = Number(gameState.state?.time?.day) || 1;
  const meta = (gameState.state.meta = gameState.state.meta || {});

  /* ---------------- Register Grabbable 3D Props Per Scene ---------------- */

  if (preset === 'interior') {
    // 1. Daily German DHL Parcel by the apartment entrance -> Carry to Work Desk!
    if (meta.dhlDeliveredDay !== today) {
      const dhlBuilt = buildDhlParcelMesh(helpers);
      const startPos = new THREE.Vector3(0.55, 0.01, -2.55);
      const targetPos = new THREE.Vector3(2.48, 0.765, -1.52);

      dhlBuilt.group.position.copy(startPos);
      dhlBuilt.group.rotation.y = 0.25;
      root.add(dhlBuilt.group);

      const ghost = createPlacementGhost(dhlBuilt.size, targetPos, helpers);
      root.add(ghost.group);

      items.push({
        id: 'dhl_paket',
        mesh: dhlBuilt.group,
        hands: dhlBuilt.hands,
        ghost,
        startPos,
        targetPos,
        targetRotY: -Math.PI / 2,
        holdOffset: new THREE.Vector3(0.0, -0.25, -0.62),
        holdRot: new THREE.Euler(0.12, 0.0, 0.0),
        grabLabel: '📦 حمل طرد DHL من المدخل',
        carryHint: '📦 احمل طرد DHL وضعه فوق الشبح الأخضر على مكتبك',
        placeLabel: '📦 وضع وفتح طرد DHL على المكتب',
        range: 2.35,
        placeRange: 2.5,
        placed: false,
        onPlaced() {
          meta.dhlDeliveredDay = today;
          const p = gameState.state.player;
          const c = ausbildungSystem.ensure();
          p.money = Math.round(((p.money || 0) + 25) * 100) / 100;
          c.xp += 15;
          meta.ausbildungXp = c.xp;
          addFridgeMeals(1);
          ausbildungSystem.addTransaction('📦 استلام وفتح طرد DHL ألماني', 25);
          eventBus.emit('hud:refresh');
          eventBus.emit('ui:toast', '📦 فتحت طرد DHL على مكتبك! (+25 € · +15 XP · +1 وجبة ثلاجة)');
        }
      });
    }

    // 2. Steaming German Espresso Mug on Kitchen Counter -> Sip OR place on Desk Coaster!
    const mugBuilt = buildCoffeeMugMesh(helpers);
    const mugStart = findKitchenCounterAnchor(scene);
    const mugTarget = new THREE.Vector3(2.54, 0.765, -0.82);

    mugBuilt.group.position.copy(mugStart);
    root.add(mugBuilt.group);

    const mugGhost = createPlacementGhost(mugBuilt.size, mugTarget, helpers);
    root.add(mugGhost.group);

    let sipsLeft = 2;
    items.push({
      id: 'coffee_mug',
      mesh: mugBuilt.group,
      hands: mugBuilt.hands,
      puffs: mugBuilt.puffs,
      ghost: mugGhost,
      startPos: mugStart,
      targetPos: mugTarget,
      targetRotY: -0.4,
      holdOffset: new THREE.Vector3(0.20, -0.18, -0.46),
      holdRot: new THREE.Euler(0.05, -0.35, 0.0),
      grabLabel: '☕ حمل كوب القهوة الساخن',
      carryHint: '☕ يمكنك شرب القهوة بيدك أو وضعها على مكتبك',
      placeLabel: '☕ وضع الكوب على المكتب',
      range: 2.25,
      placeRange: 2.4,
      placed: false,
      canSip: () => sipsLeft > 0,
      onSip() {
        if (sipsLeft <= 0) return;
        sipsLeft--;
        playFoleySfx('sip');
        const needs = gameState.state.player?.needs;
        if (needs) {
          needs.energy = Math.min(100, (needs.energy ?? 75) + 12);
          needs.focus = Math.min(100, (needs.focus ?? 70) + 14);
          needs.mood = Math.min(100, (needs.mood ?? 75) + 6);
        }
        eventBus.emit('hud:refresh');
        eventBus.emit('ui:toast', sipsLeft > 0 ? '☕ رشفة قهوة ألمانية دافئة! (+12 طاقة · +14 تركيز)' : '☕ أنهيت القهوة — ضع الكوب على مكتبك!');
      },
      onPlaced() {
        eventBus.emit('ui:toast', '☕ وضعت كوب القهوة على مكتبك — جاهز للبرمجة!');
      }
    });
  } else if (preset === 'office') {
    // Customer PC Delivery Crate inside TechNova IT -> Carry to PC Hardware Bench!
    if (meta.officeCrateDay !== today) {
      const crateBuilt = buildTechCrateMesh(helpers, {
        title: 'PC-LIEFERUNG',
        accent: '#4ade80',
        bodyCol: '#1e293b'
      });
      const startPos = new THREE.Vector3(-0.35, 0.01, 4.1);
      // Matches WorldStationsSystem PC bench primary spot (-4.2, 0.83, 3.1)
      const targetPos = new THREE.Vector3(-3.35, 0.01, 3.1);

      crateBuilt.group.position.copy(startPos);
      root.add(crateBuilt.group);

      const ghost = createPlacementGhost(crateBuilt.size, targetPos, helpers);
      root.add(ghost.group);

      items.push({
        id: 'office_pc_crate',
        mesh: crateBuilt.group,
        hands: crateBuilt.hands,
        ghost,
        startPos,
        targetPos,
        targetRotY: Math.PI / 2,
        holdOffset: new THREE.Vector3(0.0, -0.26, -0.66),
        holdRot: new THREE.Euler(0.10, 0.0, 0.0),
        grabLabel: '🖥️ حمل شحنة كمبيوتر العميل',
        carryHint: '🖥️ احمل الشحنة وضعها بجانب طاولة الصيانة (الشبح الأخضر)',
        placeLabel: '🖥️ إنزال الشحنة بمكان الصيانة (+35 €)',
        range: 2.5,
        placeRange: 2.8,
        placed: false,
        onPlaced() {
          meta.officeCrateDay = today;
          const p = gameState.state.player;
          const c = ausbildungSystem.ensure();
          p.money = Math.round(((p.money || 0) + 35) * 100) / 100;
          c.xp += 18;
          c.trust = Math.min(100, c.trust + 3);
          meta.ausbildungXp = c.xp;
          ausbildungSystem.addTransaction('🖥️ استلام ونقل شحنة هاردوير TechNova', 35);
          timeSystem.advanceMinutes(10);
          eventBus.emit('hud:refresh');
          eventBus.emit('ui:toast', '🖥️ سلمت جهاز العميل لطاولة الصيانة! (+35 € · +18 XP · +3% ثقة)');
        }
      });
    }
  } else if (preset === 'shop') {
    // EDEKA Restock Side-Gig Crate (Supermarket Simulator tactile carry!)
    if (meta.edekaRestockDay !== today) {
      const crateBuilt = buildTechCrateMesh(helpers, {
        title: 'EDEKA NACHSCHUB',
        accent: '#facc15',
        bodyCol: '#1d4ed8'
      });
      const startPos = new THREE.Vector3(-0.15, 0.01, -4.6);
      const targetPos = new THREE.Vector3(2.95, 0.01, -1.1);

      crateBuilt.group.position.copy(startPos);
      root.add(crateBuilt.group);

      const ghost = createPlacementGhost(crateBuilt.size, targetPos, helpers);
      root.add(ghost.group);

      items.push({
        id: 'edeka_crate',
        mesh: crateBuilt.group,
        hands: crateBuilt.hands,
        ghost,
        startPos,
        targetPos,
        targetRotY: 0,
        holdOffset: new THREE.Vector3(0.0, -0.26, -0.66),
        holdRot: new THREE.Euler(0.10, 0.0, 0.0),
        grabLabel: '📦 مساعدة تعبئة رفوف EDEKA (+16 €)',
        carryHint: '📦 احمل صندوق البضاعة وضعه عند الرف (الشبح الأخضر)',
        placeLabel: '📦 إنزال البضاعة عند الرف (+16 €)',
        range: 2.5,
        placeRange: 2.8,
        placed: false,
        onPlaced() {
          meta.edekaRestockDay = today;
          const p = gameState.state.player;
          const c = ausbildungSystem.ensure();
          p.money = Math.round(((p.money || 0) + 16) * 100) / 100;
          c.xp += 10;
          meta.ausbildungXp = c.xp;
          ausbildungSystem.addTransaction('📦 مساعدة تعبئة رفوف EDEKA', 16);
          timeSystem.advanceMinutes(10);
          eventBus.emit('hud:refresh');
          eventBus.emit('ui:toast', '📦 يعطيك العافية! عبّيت رفوف EDEKA (+16 € · +10 XP)');
        }
      });
    }
  }

  /* ---------------- Minimal Contextual UI (Zero Permanent Clutter) ---------------- */

  const promptBar = document.createElement('div');
  promptBar.className = 'gp-prompt-bar';
  promptBar.dataset.gpOwn = '1';
  promptBar.dir = 'rtl';

  const actBtn = document.createElement('button');
  actBtn.type = 'button';
  actBtn.className = 'gp-btn';

  const sipBtn = document.createElement('button');
  sipBtn.type = 'button';
  sipBtn.className = 'gp-btn sip';
  sipBtn.textContent = '☕ شرب رشفة';
  sipBtn.style.display = 'none';

  const dropBtn = document.createElement('button');
  dropBtn.type = 'button';
  dropBtn.className = 'gp-btn drop';
  dropBtn.textContent = '⬇ إنزال';
  dropBtn.style.display = 'none';

  promptBar.append(actBtn, sipBtn, dropBtn);
  hostParent.appendChild(promptBar);

  const carryChip = document.createElement('div');
  carryChip.className = 'gp-carry-chip';
  carryChip.dataset.gpOwn = '1';
  carryChip.dir = 'rtl';
  hostParent.appendChild(carryChip);

  const ownEls = new Set([promptBar, carryChip]);

  const stopProp = (e) => e.stopPropagation();
  actBtn.addEventListener('pointerdown', stopProp);
  sipBtn.addEventListener('pointerdown', stopProp);
  dropBtn.addEventListener('pointerdown', stopProp);

  const pickUp = (item) => {
    if (!item || item.placed || heldItem) return;
    heldItem = item;
    if (item.hands) item.hands.visible = true;
    if (item.ghost) item.ghost.group.visible = true;
    carryChip.textContent = item.carryHint;
    carryChip.classList.add('show');
    playFoleySfx('pickup');
  };

  const placeHeld = () => {
    if (!heldItem) return;
    const it = heldItem;
    heldItem = null;
    it.placed = true;
    if (it.hands) it.hands.visible = false;
    if (it.ghost) it.ghost.group.visible = false;
    it.mesh.position.copy(it.targetPos);
    it.mesh.rotation.set(0, it.targetRotY || 0, 0);
    carryChip.classList.remove('show');
    playFoleySfx('place');
    it.onPlaced?.();
  };

  const dropHeld = () => {
    if (!heldItem) return;
    const it = heldItem;
    heldItem = null;
    if (it.hands) it.hands.visible = false;
    if (it.ghost) it.ghost.group.visible = false;
    it.mesh.position.copy(it.startPos);
    it.mesh.rotation.set(0, 0, 0);
    carryChip.classList.remove('show');
    playFoleySfx('drop');
  };

  actBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (modalBlocked) return;
    if (heldItem && lookingAtGhost) {
      placeHeld();
    } else if (!heldItem && lookedItem) {
      pickUp(lookedItem);
    }
  });

  sipBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!modalBlocked && heldItem?.onSip) {
      heldItem.onSip();
    }
  });

  dropBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!modalBlocked && heldItem) dropHeld();
  });

  const onKeyDown = (e) => {
    if (modalBlocked || e.repeat) return;
    if (e.code === 'KeyF') {
      if (heldItem && lookingAtGhost) placeHeld();
      else if (!heldItem && lookedItem) pickUp(lookedItem);
    } else if (e.code === 'KeyQ' && heldItem) {
      dropHeld();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  /* ---------------- Main 3D Carry Physics, Ghost Pulse & Gaze Loop ---------------- */

  let lastUiKey = '';
  let lastReticle = '';

  const setReticle = (m) => {
    if (m !== lastReticle) {
      lastReticle = m;
      eventBus.emit('reticle:mode', m);
    }
  };

  const tick = (now) => {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);

    const dt = Math.min(Math.max((now - lastNow) / 1000, 0.001), 0.05);
    lastNow = now;

    if (now - lastModalCheck >= 200) {
      lastModalCheck = now;
      modalBlocked = isBlockingModalOpen(hostParent, ownEls);
      if (preset === 'office') {
        const hudTxt = (hostParent.querySelector('.wi-hud-top')?.textContent || '').trim();
        isBerufsschule = hudTxt.includes('المدرسة') || hudTxt.includes('Berufsschule');
        root.visible = !isBerufsschule;
      }
    }

    // Animate coffee steam softly
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.puffs) {
        for (let p = 0; p < it.puffs.length; p++) {
          const cycle = ((now * 0.0007 + p * 0.33) % 1);
          it.puffs[p].position.y = 0.12 + cycle * 0.12;
          it.puffs[p].scale.setScalar(0.65 + cycle * 0.85);
        }
      }
      if (it.ghost && it.ghost.group.visible) {
        it.ghost.cone.position.y = it.ghost.baseY + Math.sin(now * 0.006) * 0.055;
        it.ghost.fillMat.opacity = 0.22 + Math.sin(now * 0.005) * 0.08;
      }
    }

    if (modalBlocked || (preset === 'office' && isBerufsschule) || items.length === 0) {
      promptBar.classList.remove('show');
      carryChip.classList.remove('show');
      setReticle('');
      return;
    }

    if (!camera) {
      scene.traverse((o) => {
        if (!camera && o && o.isCamera && o.isPerspectiveCamera) camera = o;
      });
      if (!camera) return;
    }

    camera.updateMatrixWorld(true);
    camera.getWorldPosition(_camPos);
    camera.getWorldQuaternion(_camQuat);
    camera.getWorldDirection(_camDir);

    const fLen = Math.hypot(_camDir.x, _camDir.z) || 1;
    const fx = _camDir.x / fLen;
    const fz = _camDir.z / fLen;

    // 1. Update Held 3D Object smoothly in front of camera with walking bob & inertia
    if (heldItem) {
      let speed = 0;
      if (hasPrevCam) {
        const moveDist = _camPos.distanceTo(_prevCamPos);
        speed = Math.min(6, moveDist / dt);
      }
      walkPhase += dt * (speed > 0.25 ? 7.8 : 1.8);
      const bobAmp = speed > 0.25 ? 0.016 : 0.004;
      const targetSwayX = Math.sin(walkPhase) * bobAmp;
      const targetSwayY = Math.abs(Math.cos(walkPhase)) * bobAmp * 1.1;
      swayX += (targetSwayX - swayX) * Math.min(1, dt * 10);
      swayY += (targetSwayY - swayY) * Math.min(1, dt * 10);

      _offsetVec.copy(heldItem.holdOffset);
      _offsetVec.x += swayX;
      _offsetVec.y += swayY;
      _offsetVec.applyQuaternion(_camQuat);

      _tmpVec.copy(_camPos).add(_offsetVec);
      heldItem.mesh.position.lerp(_tmpVec, Math.min(1, dt * 20));
      heldItem.mesh.quaternion.copy(_camQuat);
      _euler.copy(heldItem.holdRot);
      heldItem.mesh.rotateX(_euler.x);
      heldItem.mesh.rotateY(_euler.y);

      // Check proximity & gaze toward glowing placement ghost
      const dx = heldItem.targetPos.x - _camPos.x;
      const dz = heldItem.targetPos.z - _camPos.z;
      const dist = Math.hypot(dx, dz);
      const dot = dist > 0.01 ? (dx / dist) * fx + (dz / dist) * fz : 1;
      lookingAtGhost = dist <= heldItem.placeRange && (dot >= 0.42 || dist <= 1.25);

      carryChip.classList.add('show');
      setReticle(lookingAtGhost ? 'place' : '');

      const canSipNow = typeof heldItem.canSip === 'function' && heldItem.canSip();
      const uiKey = `HOLD|${heldItem.id}|${lookingAtGhost ? 1 : 0}|${canSipNow ? 1 : 0}`;
      if (uiKey !== lastUiKey) {
        lastUiKey = uiKey;
        if (lookingAtGhost) {
          actBtn.style.display = 'inline-flex';
          actBtn.className = 'gp-btn place';
          actBtn.textContent = heldItem.placeLabel;
        } else {
          actBtn.style.display = 'none';
        }
        sipBtn.style.display = canSipNow ? 'inline-flex' : 'none';
        dropBtn.style.display = 'inline-flex';
      }
      promptBar.classList.add('show');
    } else {
      // 2. Not holding anything -> check if looking at an available grabbable 3D item
      lookingAtGhost = false;
      let best = null;
      let bestScore = Infinity;

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.placed) continue;
        const dx = it.mesh.position.x - _camPos.x;
        const dz = it.mesh.position.z - _camPos.z;
        const dist = Math.hypot(dx, dz);
        const dot = dist > 0.01 ? (dx / dist) * fx + (dz / dist) * fz : 1;
        if (dist <= it.range && (dot >= 0.52 || dist <= 1.15)) {
          const sc = dist - dot * 0.7;
          if (sc < bestScore) {
            bestScore = sc;
            best = it;
          }
        }
      }

      lookedItem = best;
      setReticle(best ? 'grab' : '');

      if (best) {
        const uiKey = `GRAB|${best.id}`;
        if (uiKey !== lastUiKey) {
          lastUiKey = uiKey;
          actBtn.style.display = 'inline-flex';
          actBtn.className = 'gp-btn';
          actBtn.textContent = best.grabLabel;
          sipBtn.style.display = 'none';
          dropBtn.style.display = 'none';
        }
        promptBar.classList.add('show');
      } else {
        promptBar.classList.remove('show');
      }
    }

    _prevCamPos.copy(_camPos);
    hasPrevCam = true;
  };

  rafId = requestAnimationFrame(tick);

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      window.removeEventListener('keydown', onKeyDown);
      eventBus.emit('reticle:mode', '');
      promptBar.remove();
      carryChip.remove();
      root.parent?.remove(root);
      geos.forEach((g) => g?.dispose?.());
      mats.forEach((m) => m?.dispose?.());
      texs.forEach((t) => t?.dispose?.());
    }
  };
}
