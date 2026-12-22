import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { openPCBenchModal, closePCBenchModal } from './PCBenchMiniGame.js';
import { openServerPatchModal, closeServerPatchModal } from './ServerPatchBench.js';
import { openMeinWegModal, closeMeinWegModal, getUnclaimedMilestoneCount } from './MeinWegJourneySystem.js';
import { openMailboxModal, closeMailboxModal, getUnreadMailCount } from './GermanMailboxSystem.js';
import { openKitchenCookModal, closeKitchenCookModal } from './KitchenCookBench.js';
import { openDaySummaryModal, closeDaySummaryModal } from './SimulatorEffectsSystem.js';

/* ============================================================================
 * WorldStationsSystem.js
 * Pure Diegetic 3D Simulator Stations (ZERO floating buttons, ZERO toolbars!):
 *  - Apartment ('interior'):
 *      1. 3D German Wall Briefkasten beside the front door -> Mailbox
 *      2. 3D Frying Pan on the kitchen stove -> Stove Cooking Bench
 *      3. 3D Wall Career Board beside the desk -> Mein Weg, Payslip & Daily Report
 *      4. 3D Desk Studio Tablet -> 3D Room Decor Upgrade
 *  - TechNova IT ('office', auto-hidden inside Berufsschule):
 *      1. 3D PC Hardware Repair Bench (open glass tower + red DRAM LED)
 *      2. 3D 19" Server & Patch Panel Rack (blinking switch LEDs & patch cables)
 *  - German Street ('street'):
 *      1. 3D Parked E-Scooter on the sidewalk curb -> Scooter Ride
 *      2. 3D Parked German Sedan on the curb -> Car / Autobahn Drive
 *  - Suppresses all scattered floating add-on buttons, fixes top compass overlap,
 *    and hides prompts/compass whenever the Main Menu or any modal is open.
 * ============================================================================ */

const _camPos = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();

function injectStationStyles() {
  if (document.getElementById('azubi-worldstations-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-worldstations-styles';
  s.textContent = `
    /* Suppress ALL legacy floating add-on buttons cleanly (kept off-screen so programmatic .click() still works) */
    .cf-dock,
    .mw-dock,
    .spb-launch-btn,
    .rd-launch-btn,
    .mb-btn,
    .kc-btn,
    .sfx-day-btn,
    .vd-street-btn,
    .sdc-toggle,
    .sdc-drawer-bg {
      position: fixed !important;
      left: -9999px !important;
      top: -9999px !important;
      width: 1px !important;
      height: 1px !important;
      opacity: 0 !important;
      overflow: hidden !important;
      pointer-events: none !important;
    }

    /* Fix Compass Position in Street/Shop so it NEVER overlaps mission bar */
    .sim-compass.ws-compass-shift {
      top: calc(50px + env(safe-area-inset-top, 0px)) !important;
      height: 25px !important;
      width: min(210px, 38vw) !important;
    }
    .sim-compass.ws-hidden {
      opacity: 0 !important;
      visibility: hidden !important;
    }

    /* Single Diegetic Contextual Interaction Prompt (appears ONLY when looking at a 3D station!) */
    .ws-prompt-wrap {
      position: fixed;
      left: 50%;
      bottom: calc(82px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%) translateY(10px);
      z-index: 22;
      display: flex;
      align-items: center;
      gap: 7px;
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transition: opacity 0.16s ease, transform 0.16s ease, visibility 0.16s ease;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    }
    .ws-prompt-wrap.show {
      opacity: 1;
      visibility: visible;
      transform: translateX(-50%) translateY(0);
    }
    .ws-prompt-btn {
      border: 1.5px solid rgba(56, 189, 248, 0.78);
      background: rgba(10, 17, 32, 0.90);
      backdrop-filter: blur(8px);
      color: #f8fafc;
      padding: 9px 16px;
      border-radius: 13px;
      font-size: 0.82rem;
      font-weight: 900;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      cursor: pointer;
      pointer-events: auto !important;
      touch-action: manipulation;
      white-space: nowrap;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55), 0 0 14px rgba(56, 189, 248, 0.25);
    }
    .ws-prompt-btn:active { transform: scale(0.95); }
    .ws-prompt-sec {
      border: 1.5px solid rgba(74, 222, 128, 0.65);
      background: rgba(10, 24, 20, 0.90);
      color: #dcfce7;
      padding: 9px 12px;
      border-radius: 13px;
      font-size: 0.77rem;
      font-weight: 800;
      cursor: pointer;
      pointer-events: auto !important;
      touch-action: manipulation;
      white-space: nowrap;
      box-shadow: 0 8px 22px rgba(0, 0, 0, 0.5);
    }
    .ws-prompt-badge {
      background: #ef4444;
      color: #ffffff;
      font-size: 0.68rem;
      font-weight: 900;
      padding: 1px 6px;
      border-radius: 999px;
    }
  `;
  document.head.appendChild(s);
}

/**
 * Checks whether the Start Menu or any in-game full/center modal (Frau Weber,
 * Phone, Laptop, Pause, or our own Benches) is currently open.
 */
function isBlockingOverlayVisible(hostParent, ownWrap) {
  const vw = window.innerWidth || 360;
  const vh = window.innerHeight || 640;

  const roots = [document.body];
  if (hostParent && hostParent !== document.body) roots.push(hostParent);

  const candidates = [];
  for (const r of roots) {
    if (!r || !r.children) continue;
    for (const child of r.children) {
      candidates.push(child);
      if (child.children && child.children.length > 0 && child.children.length <= 28) {
        if (child.tagName === 'DIV' || child.tagName === 'SECTION' || child.tagName === 'MAIN') {
          for (const grand of child.children) candidates.push(grand);
        }
      }
    }
  }

  for (let i = 0; i < candidates.length; i++) {
    const el = candidates[i];
    if (!el || el.nodeType !== 1 || el === ownWrap) continue;
    if (el.closest?.('[data-ws-own="1"]')) continue;

    const tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'CANVAS' || tag === 'LINK') continue;
    if (
      el.classList?.contains('sim-compass') ||
      el.classList?.contains('sfx-layer') ||
      el.classList?.contains('cf-zoom-veil') ||
      (el.id && el.id.startsWith('azubi-cinematic-vig-'))
    ) {
      continue;
    }
    if (el.querySelector && el.querySelector('canvas')) continue;

    const cs = window.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    if (parseFloat(cs.opacity || '1') <= 0.08) continue;
    if (cs.pointerEvents === 'none') continue;

    const txt = (el.textContent || '').trim();
    if (txt.length < 4) continue;

    const rect = el.getBoundingClientRect();
    if (rect.width >= vw * 0.38 && rect.height >= vh * 0.42) {
      return true;
    }
  }
  return false;
}

/**
 * Finds the first candidate (x, z) spot that doesn't overlap existing furniture.
 */
function findClearFloorSpot(scene, candidates, radius = 0.65) {
  const obstacles = [];
  scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry || !obj.visible) return;
    obj.updateWorldMatrix(true, false);
    _box.setFromObject(obj);
    _box.getSize(_size);
    // Ignore floor, ceiling, and huge perimeter walls
    if (_size.y < 0.25 || _box.min.y > 1.7) return;
    if (_size.x > 5.0 || _size.z > 5.0) return;
    obstacles.push(_box.clone());
  });

  for (const c of candidates) {
    const blocked = obstacles.some(
      (b) =>
        c.x + radius > b.min.x &&
        c.x - radius < b.max.x &&
        c.z + radius > b.min.z &&
        c.z - radius < b.max.z
    );
    if (!blocked) return c;
  }
  return candidates[0];
}

/**
 * Scans the Apartment scene for the actual Fridge/Stove and Front Door
 * so 3D stations snap accurately into real room locations.
 */
function detectApartmentAnchors(scene) {
  let doorPos = null;
  let doorNormalZ = 1;
  let fridgeBox = null;
  let stoveTop = null;

  scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry || !obj.visible) return;
    obj.updateWorldMatrix(true, false);
    _box.setFromObject(obj);
    _box.getSize(_size);
    _box.getCenter(_center);

    // 1. Detect tall white fridge in kitchen (height 1.5..2.2, width/depth 0.45..0.95)
    if (
      !fridgeBox &&
      _size.y >= 1.45 && _size.y <= 2.25 &&
      _size.x >= 0.45 && _size.x <= 0.95 &&
      _size.z >= 0.45 && _size.z <= 0.95 &&
      _box.min.y < 0.15
    ) {
      const col = obj.material?.color;
      if (col && col.r > 0.72 && col.g > 0.72 && col.b > 0.72) {
        fridgeBox = _box.clone();
      }
    }

    // 2. Detect dark flat stove burner or cooktop at counter height (0.76..1.05)
    if (
      !stoveTop &&
      _center.x < -0.4 &&
      _box.max.y >= 0.78 && _box.max.y <= 1.05 &&
      _size.y <= 0.12 &&
      _size.x >= 0.14 && _size.x <= 0.75 &&
      _size.z >= 0.14 && _size.z <= 0.75
    ) {
      const col = obj.material?.color;
      if (col && col.r < 0.25 && col.g < 0.25 && col.b < 0.25) {
        stoveTop = new THREE.Vector3(_center.x, _box.max.y + 0.015, _center.z);
      }
    }

    // 3. Detect wooden front door (tall vertical thin panel near a perimeter wall)
    if (
      !doorPos &&
      _size.y >= 1.85 && _size.y <= 2.35 &&
      _box.min.y < 0.15 &&
      ((_size.x >= 0.72 && _size.x <= 1.15 && _size.z <= 0.16) ||
        (_size.z >= 0.72 && _size.z <= 1.15 && _size.x <= 0.16))
    ) {
      const col = obj.material?.color;
      if (col && col.r > 0.32 && col.r > col.b * 1.15 && Math.abs(_center.z) > 2.4) {
        doorPos = _center.clone();
        doorNormalZ = _center.z < 0 ? 1 : -1;
      }
    }
  });

  // Fallback stove right beside detected fridge or standard kitchen counter spot
  if (!stoveTop) {
    if (fridgeBox) {
      const sx = THREE.MathUtils.clamp(fridgeBox.min.x - 0.65, -3.0, -0.8);
      const sz = THREE.MathUtils.clamp((fridgeBox.min.z + fridgeBox.max.z) * 0.5, -3.0, 2.8);
      stoveTop = new THREE.Vector3(sx, 0.90, sz);
    } else {
      stoveTop = new THREE.Vector3(-2.45, 0.90, -2.55);
    }
  }

  // Fallback Briefkasten right beside entry door or north hallway wall
  let mailPos = new THREE.Vector3(1.55, 1.32, -3.34);
  let mailRotY = 0;
  if (doorPos) {
    mailPos.set(
      THREE.MathUtils.clamp(doorPos.x + 0.72, -3.1, 3.1),
      1.32,
      doorPos.z + doorNormalZ * 0.08
    );
    mailRotY = doorNormalZ > 0 ? 0 : Math.PI;
  }

  return { mailPos, mailRotY, stoveTop };
}

export function attachWorldStations(scene, renderer = null, { preset = 'interior' } = {}) {
  if (!scene) return { dispose() {} };

  injectStationStyles();

  let disposed = false;
  let camera = null;
  let rafId = null;
  let activeStation = null;
  let lastOverlayCheck = 0;
  let overlayBlocked = false;

  const geos = [];
  const mats = [];
  const texs = [];
  const gTrack = (g) => { geos.push(g); return g; };
  const mTrack = (opts) => { const m = new THREE.MeshStandardMaterial(opts); mats.push(m); return m; };
  const bTrack = (opts) => { const m = new THREE.MeshBasicMaterial(opts); mats.push(m); return m; };

  const makeTex = (w, h, draw) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    texs.push(t);
    return t;
  };

  const put = (geo, mat, x, y, z, parent, rot = null) => {
    const m = new THREE.Mesh(gTrack(geo), mat);
    m.position.set(x, y, z);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(m);
    return m;
  };

  const hostParent = renderer?.domElement?.parentElement?.parentElement || document.body;

  /* ---------------- Hide Street Weather/Night Inline Pills & Fix Compass ---------------- */

  const suppressLoosePills = () => {
    const scopes = [hostParent, document.body];
    for (const sc of scopes) {
      if (!sc) continue;
      if (preset === 'street') {
        sc.querySelectorAll('button').forEach((b) => {
          if (b.dataset.wsOwn === '1' || b.closest?.('[data-ws-own="1"]')) return;
          const t = (b.textContent || '').trim();
          if (t.includes('°C') || t.includes('جو تلقائي') || t.includes('غروب ألماني') || t.includes('ليل وإنارة')) {
            b.style.display = 'none';
            b.style.pointerEvents = 'none';
          }
        });
      }
      if (preset === 'street' || preset === 'shop') {
        sc.querySelectorAll('.sim-compass').forEach((c) => c.classList.add('ws-compass-shift'));
      }
    }
  };
  suppressLoosePills();

  /* ---------------- Build 3D World Stations Per Scene ---------------- */

  const root = new THREE.Group();
  root.name = `azubi-world-stations-${preset}`;
  scene.add(root);

  const stations = [];
  const addStation = (st) => {
    // Subtle diegetic ground/focus ring that lights up when player looks at the object
    const ringMat = bTrack({
      color: st.ringColor || '#38bdf8',
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const ring = new THREE.Mesh(gTrack(new THREE.RingGeometry(0.28, 0.36, 24)), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(st.pos.x, 0.022, st.pos.z);
    if (st.ringScale) ring.scale.setScalar(st.ringScale);
    if (st.hideRing) ring.visible = false;
    root.add(ring);

    stations.push({ ...st, ring, ringMat });
  };

  let mailLedMat = null;
  let boardLedMat = null;
  let officeStationsGroup = null;
  let isBerufsschuleDetected = false;

  if (preset === 'interior') {
    const { mailPos, mailRotY, stoveTop } = detectApartmentAnchors(scene);

    /* 1. 3D German Briefkasten (Mailbox) beside Apartment Door */
    const mailGroup = new THREE.Group();
    mailGroup.position.copy(mailPos);
    mailGroup.rotation.y = mailRotY;
    root.add(mailGroup);

    const mMailBody = mTrack({ color: '#1e293b', roughness: 0.42, metalness: 0.55 });
    const mPostYellow = mTrack({ color: '#eab308', roughness: 0.38, metalness: 0.25 });
    const mSlot = mTrack({ color: '#020617', roughness: 0.8 });
    mailLedMat = mTrack({ color: '#f97316', emissive: '#f97316', emissiveIntensity: 0 });

    put(new RoundedBoxGeometry(0.36, 0.44, 0.14, 2, 0.015), mMailBody, 0, 0, 0, mailGroup);
    put(new THREE.BoxGeometry(0.32, 0.09, 0.02), mPostYellow, 0, 0.14, 0.072, mailGroup);
    put(new THREE.BoxGeometry(0.26, 0.028, 0.02), mSlot, 0, 0.05, 0.072, mailGroup);
    put(new THREE.SphereGeometry(0.022, 10, 8), mailLedMat, 0.12, -0.14, 0.078, mailGroup);

    const mailSignTex = makeTex(256, 96, (g, w, h) => {
      g.fillStyle = '#facc15';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#0f172a';
      g.font = 'bold 30px sans-serif';
      g.textAlign = 'center';
      g.fillText('BRIEFKASTEN', w / 2, 42);
      g.font = 'bold 20px sans-serif';
      g.fillText('DEUTSCHE POST', w / 2, 74);
    });
    put(new THREE.PlaneGeometry(0.30, 0.10), bTrack({ map: mailSignTex }), 0, -0.05, 0.074, mailGroup);

    addStation({
      id: 'mailbox',
      pos: mailPos.clone(),
      range: 2.35,
      ringColor: '#facc15',
      label: () => '📬 فتح صندوق البريد الألماني',
      badge: () => getUnreadMailCount(),
      onInteract: () => openMailboxModal()
    });

    /* 2. 3D Cast-Iron Frying Pan on Kitchen Stove */
    const panGroup = new THREE.Group();
    panGroup.position.copy(stoveTop);
    root.add(panGroup);

    const mIron = mTrack({ color: '#18181b', roughness: 0.45, metalness: 0.65 });
    const mCopper = mTrack({ color: '#b45309', roughness: 0.35, metalness: 0.7 });
    put(new THREE.CylinderGeometry(0.17, 0.14, 0.045, 20), mIron, 0, 0.022, 0, panGroup);
    put(new THREE.BoxGeometry(0.032, 0.02, 0.22), mCopper, 0, 0.036, 0.24, panGroup);

    addStation({
      id: 'stove_cook',
      pos: stoveTop.clone(),
      range: 2.35,
      ringColor: '#fb923c',
      label: () => '🍳 الطبخ عالغاز (WG Küche)',
      onInteract: () => openKitchenCookModal()
    });

    /* 3. 3D Mein Weg Career & Payslip Wall Board beside Desk */
    const boardPos = new THREE.Vector3(3.36, 1.48, -0.02);
    const boardGroup = new THREE.Group();
    boardGroup.position.copy(boardPos);
    boardGroup.rotation.y = -Math.PI / 2;
    root.add(boardGroup);

    const boardTex = makeTex(320, 224, (g, w, h) => {
      g.fillStyle = '#0f172a';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#38bdf8';
      g.lineWidth = 8;
      g.strokeRect(8, 8, w - 16, h - 16);
      // German tricolor header bar
      g.fillStyle = '#000000'; g.fillRect(22, 22, 92, 10);
      g.fillStyle = '#dc2626'; g.fillRect(114, 22, 92, 10);
      g.fillStyle = '#facc15'; g.fillRect(206, 22, 92, 10);
      g.fillStyle = '#f8fafc';
      g.font = 'bold 28px sans-serif';
      g.textAlign = 'center';
      g.fillText('MEIN WEG · IHK', w / 2, 78);
      g.fillStyle = '#4ade80';
      g.font = 'bold 21px sans-serif';
      g.fillText('Gehaltsabrechnung', w / 2, 124);
      g.fillStyle = '#94a3b8';
      g.font = 'bold 18px sans-serif';
      g.fillText('Ausbildung & Tagesbericht', w / 2, 166);
    });
    const mFrame = mTrack({ color: '#1e293b', roughness: 0.4, metalness: 0.5 });
    boardLedMat = mTrack({ color: '#4ade80', emissive: '#4ade80', emissiveIntensity: 0 });
    put(new THREE.BoxGeometry(0.76, 0.54, 0.032), mFrame, 0, 0, 0, boardGroup);
    put(new THREE.PlaneGeometry(0.70, 0.48), bTrack({ map: boardTex }), 0, 0, 0.018, boardGroup);
    put(new THREE.SphereGeometry(0.022, 10, 8), boardLedMat, 0.30, 0.20, 0.024, boardGroup);

    addStation({
      id: 'mein_weg_board',
      pos: boardPos.clone(),
      range: 2.35,
      ringColor: '#38bdf8',
      label: () => '🇩🇪 لوحة رحلتي وكشف الراتب',
      badge: () => getUnclaimedMilestoneCount(),
      onInteract: () => openMeinWegModal(),
      secondaryLabel: '📊 ملخص اليوم',
      onSecondary: () => openDaySummaryModal()
    });

    /* 4. 3D Desk Studio Decor Configurator Tablet on Desk Corner */
    const tabPos = new THREE.Vector3(2.60, 0.78, -0.58);
    const tabGroup = new THREE.Group();
    tabGroup.position.copy(tabPos);
    tabGroup.rotation.y = -Math.PI / 2;
    root.add(tabGroup);

    const mTabBody = mTrack({ color: '#0f172a', roughness: 0.3, metalness: 0.65 });
    const mTabScr = mTrack({ color: '#c084fc', emissive: '#9333ea', emissiveIntensity: 1.15 });
    put(new RoundedBoxGeometry(0.24, 0.16, 0.018, 2, 0.005), mTabBody, 0, 0.08, 0, tabGroup, [-0.28, 0, 0]);
    put(new THREE.PlaneGeometry(0.21, 0.13), mTabScr, 0, 0.082, 0.011, tabGroup, [-0.28, 0, 0]);

    addStation({
      id: 'studio_decor',
      pos: tabPos.clone(),
      range: 2.1,
      ringColor: '#c084fc',
      hideRing: true,
      label: () => '🛋️ تعديل ديكور الاستوديو',
      onInteract: () => {
        const hiddenBtn = hostParent.querySelector('.rd-launch-btn') || document.querySelector('.rd-launch-btn');
        hiddenBtn?.click();
      }
    });
  } else if (preset === 'office') {
    officeStationsGroup = new THREE.Group();
    root.add(officeStationsGroup);

    /* 1. 3D PC Hardware Repair Bench inside TechNova IT */
    const pcSpot = findClearFloorSpot(
      scene,
      [
        { x: -4.2, z: 3.1, ry: Math.PI / 2 },
        { x: -4.2, z: 1.2, ry: Math.PI / 2 },
        { x: -2.6, z: 3.8, ry: Math.PI },
        { x: -4.0, z: -0.8, ry: Math.PI / 2 }
      ],
      0.7
    );

    const pcBench = new THREE.Group();
    pcBench.position.set(pcSpot.x, 0, pcSpot.z);
    pcBench.rotation.y = pcSpot.ry;
    officeStationsGroup.add(pcBench);

    const mSteel = mTrack({ color: '#334155', roughness: 0.42, metalness: 0.6 });
    const mTop = mTrack({ color: '#1e293b', roughness: 0.65 });
    const mTower = mTrack({ color: '#0f172a', roughness: 0.35, metalness: 0.5 });
    const mErrLed = mTrack({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 2.0 });
    const mMonScr = mTrack({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 1.0 });

    // Workbench table
    put(new RoundedBoxGeometry(1.32, 0.06, 0.72, 2, 0.012), mTop, 0, 0.80, 0, pcBench);
    [[-0.58, -0.28], [0.58, -0.28], [-0.58, 0.28], [0.58, 0.28]].forEach(([lx, lz]) => {
      put(new THREE.BoxGeometry(0.05, 0.78, 0.05), mSteel, lx, 0.39, lz, pcBench);
    });
    // Open PC Tower + Blinking Red Fault LED + Diagnostic Monitor
    put(new RoundedBoxGeometry(0.24, 0.44, 0.42, 2, 0.01), mTower, -0.34, 1.05, 0, pcBench);
    put(new THREE.SphereGeometry(0.025, 10, 8), mErrLed, -0.21, 1.12, 0.08, pcBench);
    put(new RoundedBoxGeometry(0.46, 0.30, 0.03, 2, 0.006), mTower, 0.25, 1.08, -0.14, pcBench);
    put(new THREE.PlaneGeometry(0.41, 0.25), mMonScr, 0.25, 1.08, -0.123, pcBench);

    const pcSignTex = makeTex(256, 64, (g, w, h) => {
      g.fillStyle = '#0f172a'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#4ade80'; g.lineWidth = 4; g.strokeRect(3, 3, w - 6, h - 6);
      g.fillStyle = '#4ade80'; g.font = 'bold 24px sans-serif'; g.textAlign = 'center';
      g.fillText('PC HARDWARE BENCH', w / 2, 41);
    });
    put(new THREE.PlaneGeometry(0.76, 0.19), bTrack({ map: pcSignTex }), 0, 1.46, -0.32, pcBench);

    addStation({
      id: 'pc_repair_bench',
      pos: new THREE.Vector3(pcSpot.x, 1.0, pcSpot.z),
      range: 2.55,
      ringColor: '#4ade80',
      ringScale: 1.45,
      label: () => '🔧 فتح طاولة صيانة الـ PC',
      onInteract: () => openPCBenchModal()
    });

    /* 2. 3D 19" Server Rack & Patch Panel inside TechNova IT */
    const srvSpot = findClearFloorSpot(
      scene,
      [
        { x: 4.2, z: 3.1, ry: -Math.PI / 2 },
        { x: 4.2, z: 1.2, ry: -Math.PI / 2 },
        { x: 2.6, z: 3.8, ry: Math.PI },
        { x: 4.0, z: -0.8, ry: -Math.PI / 2 }
      ],
      0.7
    );

    const rack = new THREE.Group();
    rack.position.set(srvSpot.x, 0, srvSpot.z);
    rack.rotation.y = srvSpot.ry;
    officeStationsGroup.add(rack);

    const mRack = mTrack({ color: '#090e1a', roughness: 0.38, metalness: 0.65 });
    const mUnit = mTrack({ color: '#1e293b', roughness: 0.45, metalness: 0.55 });
    const mCyanLed = mTrack({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 1.9 });
    const mGrnLed = mTrack({ color: '#4ade80', emissive: '#22c55e', emissiveIntensity: 1.8 });

    put(new RoundedBoxGeometry(0.74, 1.92, 0.66, 2, 0.02), mRack, 0, 0.96, 0, rack);
    [0.52, 0.84, 1.16, 1.48].forEach((uy, idx) => {
      put(new THREE.BoxGeometry(0.64, 0.22, 0.03), mUnit, 0, uy, 0.325, rack);
      put(new THREE.BoxGeometry(0.46, 0.022, 0.02), idx % 2 === 0 ? mCyanLed : mGrnLed, 0, uy + 0.04, 0.34, rack);
    });
    const srvSignTex = makeTex(256, 64, (g, w, h) => {
      g.fillStyle = '#0f172a'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#38bdf8'; g.lineWidth = 4; g.strokeRect(3, 3, w - 6, h - 6);
      g.fillStyle = '#38bdf8'; g.font = 'bold 23px sans-serif'; g.textAlign = 'center';
      g.fillText('SERVER · PATCH PANEL', w / 2, 41);
    });
    put(new THREE.PlaneGeometry(0.68, 0.17), bTrack({ map: srvSignTex }), 0, 1.78, 0.34, rack);

    addStation({
      id: 'server_patch_rack',
      pos: new THREE.Vector3(srvSpot.x, 1.1, srvSpot.z),
      range: 2.55,
      ringColor: '#38bdf8',
      ringScale: 1.45,
      label: () => '🌐 توصيل السيرفر والـ Patch Panel',
      onInteract: () => openServerPatchModal()
    });
  } else if (preset === 'street') {
    const triggerStreetGarage = () => {
      const hiddenBtn = hostParent.querySelector('.vd-street-btn') || document.querySelector('.vd-street-btn');
      hiddenBtn?.click();
    };

    /* 1. 3D Parked E-Scooter on Lindenstraße Sidewalk Curb */
    const scPos = new THREE.Vector3(2.35, 0, 4.95);
    const sc = new THREE.Group();
    sc.position.copy(scPos);
    sc.rotation.y = -Math.PI / 2;
    root.add(sc);

    const mScDark = mTrack({ color: '#111827', roughness: 0.45, metalness: 0.55 });
    const mScTeal = mTrack({ color: '#0d9488', roughness: 0.32, metalness: 0.4 });
    const mScLamp = mTrack({ color: '#fef08a', emissive: '#fde047', emissiveIntensity: 1.8 });

    put(new RoundedBoxGeometry(0.22, 0.06, 0.88, 2, 0.02), mScDark, 0, 0.16, 0, sc);
    put(new THREE.CylinderGeometry(0.024, 0.028, 0.98, 10), mScTeal, 0, 0.66, -0.36, sc, [-0.12, 0, 0]);
    put(new THREE.CylinderGeometry(0.018, 0.018, 0.48, 10), mScDark, 0, 1.14, -0.42, sc, [0, 0, Math.PI / 2]);
    put(new THREE.SphereGeometry(0.032, 8, 6), mScLamp, 0, 1.06, -0.44, sc);
    [-0.38, 0.38].forEach((wz) => {
      put(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 14), mScDark, 0, 0.12, wz, sc, [0, 0, Math.PI / 2]);
    });

    addStation({
      id: 'parked_scooter',
      pos: new THREE.Vector3(scPos.x, 0.85, scPos.z),
      range: 3.1,
      ringColor: '#2dd4bf',
      ringScale: 1.6,
      label: () => '🛴 ركوب الـ E-Scooter',
      onInteract: triggerStreetGarage
    });

    /* 2. 3D Parked German Sedan on the Curb */
    const carPos = new THREE.Vector3(6.8, 0, 3.85);
    const car = new THREE.Group();
    car.position.copy(carPos);
    car.rotation.y = -Math.PI / 2;
    root.add(car);

    const mCarPaint = mTrack({ color: '#1e293b', roughness: 0.22, metalness: 0.72 });
    const mCarGlass = mTrack({ color: '#0f172a', roughness: 0.1, metalness: 0.55 });
    const mCarWheel = mTrack({ color: '#111827', roughness: 0.82 });
    const mRim = mTrack({ color: '#cbd5e1', roughness: 0.25, metalness: 0.85 });
    const mHead = mTrack({ color: '#fef9c3', emissive: '#fef08a', emissiveIntensity: 1.9 });
    const mTail = mTrack({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 1.7 });

    put(new RoundedBoxGeometry(1.86, 0.64, 4.25, 3, 0.09), mCarPaint, 0, 0.54, 0, car);
    put(new RoundedBoxGeometry(1.56, 0.54, 2.08, 3, 0.09), mCarGlass, 0, 1.08, 0.12, car);
    [-0.72, 0.72].forEach((lx) => {
      put(new THREE.BoxGeometry(0.32, 0.12, 0.06), mHead, lx, 0.58, -2.13, car);
      put(new THREE.BoxGeometry(0.34, 0.12, 0.06), mTail, lx, 0.60, 2.13, car);
    });
    [[-0.92, -1.26], [0.92, -1.26], [-0.92, 1.26], [0.92, 1.26]].forEach(([wx, wz]) => {
      put(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 14), mCarWheel, wx, 0.32, wz, car, [0, 0, Math.PI / 2]);
      put(new THREE.CylinderGeometry(0.18, 0.18, 0.23, 12), mRim, wx, 0.32, wz, car, [0, 0, Math.PI / 2]);
    });

    const plateTex = makeTex(192, 48, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#1d4ed8'; g.fillRect(0, 0, 26, h);
      g.fillStyle = '#ffffff'; g.font = 'bold 18px sans-serif'; g.fillText('D', 7, 34);
      g.fillStyle = '#0f172a'; g.font = 'bold 26px sans-serif'; g.fillText('B · IT 2026', 36, 33);
    });
    put(new THREE.PlaneGeometry(0.46, 0.11), bTrack({ map: plateTex }), 0, 0.42, -2.14, car, [0, Math.PI, 0]);
    put(new THREE.PlaneGeometry(0.46, 0.11), bTrack({ map: plateTex }), 0, 0.42, 2.14, car);

    addStation({
      id: 'parked_car',
      pos: new THREE.Vector3(carPos.x, 1.0, carPos.z),
      range: 3.7,
      ringColor: '#facc15',
      ringScale: 3.2,
      label: () => '🚗 قيادة السيارة / الأوتوبان',
      onInteract: triggerStreetGarage
    });
  }

  /* ---------------- Single Clean Contextual Prompt UI ---------------- */

  const promptWrap = document.createElement('div');
  promptWrap.className = 'ws-prompt-wrap';
  promptWrap.dataset.wsOwn = '1';
  promptWrap.dir = 'rtl';

  const mainBtn = document.createElement('button');
  mainBtn.type = 'button';
  mainBtn.className = 'ws-prompt-btn';

  const secBtn = document.createElement('button');
  secBtn.type = 'button';
  secBtn.className = 'ws-prompt-sec';
  secBtn.style.display = 'none';

  promptWrap.append(mainBtn, secBtn);
  hostParent.appendChild(promptWrap);

  const stopProp = (e) => e.stopPropagation();
  mainBtn.addEventListener('pointerdown', stopProp);
  secBtn.addEventListener('pointerdown', stopProp);

  mainBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!overlayBlocked && activeStation) {
      activeStation.onInteract?.();
    }
  });

  secBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!overlayBlocked && activeStation?.onSecondary) {
      activeStation.onSecondary();
    }
  });

  const onKeyDown = (e) => {
    if (e.code === 'KeyE' && !e.repeat && !overlayBlocked && activeStation) {
      activeStation.onInteract?.();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  /* ---------------- Live Proximity + Gaze Detection Loop ---------------- */

  let lastPromptKey = '';

  const tick = (now) => {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);

    // 1. Periodically check modals, Berufsschule vs TechNova, and compass visibility
    if (now - lastOverlayCheck >= 180) {
      lastOverlayCheck = now;
      suppressLoosePills();

      overlayBlocked = isBlockingOverlayVisible(hostParent, promptWrap);
      const compassEl = hostParent.querySelector('.sim-compass') || document.querySelector('.sim-compass');
      if (compassEl) compassEl.classList.toggle('ws-hidden', overlayBlocked);

      // Hide IT workshop benches if we are inside Berufsschule instead of TechNova IT
      if (preset === 'office' && officeStationsGroup) {
        const hudText = (hostParent.querySelector('.wi-hud-top')?.textContent || '').trim();
        isBerufsschuleDetected = hudText.includes('المدرسة') || hudText.includes('Berufsschule');
        officeStationsGroup.visible = !isBerufsschuleDetected;
      }

      // Pulse mailbox & career board status LEDs in the 3D apartment
      if (mailLedMat) {
        const unread = getUnreadMailCount();
        mailLedMat.emissiveIntensity = unread > 0 ? 1.4 + Math.sin(now * 0.008) * 0.6 : 0;
      }
      if (boardLedMat) {
        const unclaimed = getUnclaimedMilestoneCount();
        boardLedMat.emissiveIntensity = unclaimed > 0 ? 1.4 + Math.sin(now * 0.007) * 0.6 : 0;
      }
    }

    if (overlayBlocked || (preset === 'office' && isBerufsschuleDetected) || stations.length === 0) {
      activeStation = null;
      promptWrap.classList.remove('show');
      return;
    }

    if (!camera) {
      scene.traverse((o) => {
        if (!camera && o && o.isCamera && o.isPerspectiveCamera) camera = o;
      });
      if (!camera) return;
    }

    camera.getWorldPosition(_camPos);
    camera.getWorldDirection(_camDir);
    const fLen = Math.hypot(_camDir.x, _camDir.z) || 1;
    const fx = _camDir.x / fLen;
    const fz = _camDir.z / fLen;

    let best = null;
    let bestScore = Infinity;

    for (let i = 0; i < stations.length; i++) {
      const st = stations[i];
      const dx = st.pos.x - _camPos.x;
      const dz = st.pos.z - _camPos.z;
      const dist = Math.hypot(dx, dz);

      const dot = dist > 0.01 ? (dx / dist) * fx + (dz / dist) * fz : 1;
      const looking = dist <= st.range && (dot >= 0.42 || dist <= 1.25);

      // Subtle glow feedback on the 3D ground ring
      if (st.ring && st.ring.visible) {
        st.ringMat.opacity = looking ? 0.65 : 0.18 + Math.sin(now * 0.003 + i) * 0.05;
      }

      if (looking) {
        const score = dist - dot * 0.8;
        if (score < bestScore) {
          bestScore = score;
          best = st;
        }
      }
    }

    activeStation = best;

    if (!best) {
      promptWrap.classList.remove('show');
      return;
    }

    const badgeCount = typeof best.badge === 'function' ? best.badge() : 0;
    const labelText = typeof best.label === 'function' ? best.label() : best.label;
    const key = `${best.id}|${badgeCount}|${labelText}`;

    if (key !== lastPromptKey) {
      lastPromptKey = key;
      mainBtn.innerHTML = badgeCount > 0
        ? `<span>${labelText}</span><span class="ws-prompt-badge">${badgeCount}</span>`
        : `<span>${labelText}</span>`;

      if (best.secondaryLabel) {
        secBtn.textContent = best.secondaryLabel;
        secBtn.style.display = 'inline-flex';
      } else {
        secBtn.style.display = 'none';
      }
    }

    promptWrap.classList.add('show');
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
      closePCBenchModal();
      closeServerPatchModal();
      closeMeinWegModal();
      closeMailboxModal();
      closeKitchenCookModal();
      closeDaySummaryModal();
      promptWrap.remove();
      root.parent?.remove(root);
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    }
  };
}
