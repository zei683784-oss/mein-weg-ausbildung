import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { isUIBlocking } from '../core/SceneRegistry.js';
import { openPCBench3D, closePCBench3D } from './PCBench3DMode.js';
import { openServerPatch3D, closeServerPatch3D } from './ServerPatch3DMode.js';
import { openKitchenCook3D, closeKitchenCook3D } from './KitchenCook3DMode.js';
import { openMailbox3D, closeMailbox3D, getUnreadMailCount } from './GermanMailbox3DMode.js';
import { openMeinWegModal, closeMeinWegModal, getUnclaimedMilestoneCount } from './MeinWegJourneySystem.js';
import { openDaySummaryModal, closeDaySummaryModal } from './SimulatorEffectsSystem.js';
import { launchDirectVehicleDrive, ownsPersonalScooter, buyPersonalScooter } from './VehicleDriveSystem.js';

const _camPos = new THREE.Vector3();
const _camDir = new THREE.Vector3();

function injectStationStyles() {
  if (document.getElementById('azubi-worldstations-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-worldstations-styles';
  s.textContent = `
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

    .sim-compass.ws-compass-shift {
      top: calc(50px + env(safe-area-inset-top, 0px)) !important;
      height: 25px !important;
      width: min(210px, 38vw) !important;
    }
    .sim-compass.ws-hidden {
      opacity: 0 !important;
      visibility: hidden !important;
    }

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

export function attachWorldStations(scene, renderer = null, { preset = 'interior' } = {}) {
  if (!scene) return { dispose() {} };

  injectStationStyles();

  let disposed = false;
  let camera = null;
  let rafId = null;
  let activeStation = null;
  let lastOverlayCheck = 0;
  let overlayBlocked = true;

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

  const root = new THREE.Group();
  root.name = `azubi-world-stations-${preset}`;
  scene.add(root);

  const stations = [];
  const addStation = (st) => {
    const ringMat = bTrack({
      color: st.ringColor || '#38bdf8',
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const ring = new THREE.Mesh(gTrack(new THREE.RingGeometry(0.28, 0.36, 24)), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(st.ringX ?? st.pos.x, st.ringY ?? 0.022, st.ringZ ?? st.pos.z);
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
    /* 1. 3D Briefkasten on solid hallway wall (x=-0.97, z=1.55) */
    const mailPos = new THREE.Vector3(-0.97, 1.34, 1.55);
    const mailGroup = new THREE.Group();
    mailGroup.position.copy(mailPos);
    mailGroup.rotation.y = Math.PI / 2;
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
      range: 2.2,
      ringColor: '#facc15',
      ringX: -0.55,
      ringZ: 1.55,
      label: () => '📬 فتح صندوق البريد الألماني (3D)',
      badge: () => getUnreadMailCount(),
      onInteract: () => openMailbox3D()
    });

    /* 2. 3D Cast-Iron Frying Pan on the real rear-right stove burner (3.12, 0.915, 3.31) */
    const stoveTop = new THREE.Vector3(3.12, 0.915, 3.31);
    const panGroup = new THREE.Group();
    panGroup.position.copy(stoveTop);
    panGroup.rotation.y = Math.PI;
    root.add(panGroup);

    const mIron = mTrack({ color: '#18181b', roughness: 0.45, metalness: 0.65 });
    const mCopper = mTrack({ color: '#b45309', roughness: 0.35, metalness: 0.7 });
    put(new THREE.CylinderGeometry(0.14, 0.12, 0.04, 20), mIron, 0, 0.02, 0, panGroup);
    put(new THREE.BoxGeometry(0.028, 0.018, 0.20), mCopper, 0, 0.032, 0.21, panGroup);

    addStation({
      id: 'stove_cook',
      pos: stoveTop.clone(),
      range: 2.25,
      ringColor: '#fb923c',
      hideRing: true,
      label: () => '🍳 الطبخ عالغاز (تفاعل 3D)',
      onInteract: () => openKitchenCook3D()
    });

    /* 3. 3D Mein Weg Career & Payslip Wall Board on clear east wall (3.36, 1.54, 0.35) */
    const boardPos = new THREE.Vector3(3.36, 1.54, 0.35);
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
      ringX: 2.8,
      ringZ: 0.35,
      label: () => '🇩🇪 لوحة رحلتي وكشف الراتب',
      badge: () => getUnclaimedMilestoneCount(),
      onInteract: () => openMeinWegModal(),
      secondaryLabel: '📊 ملخص اليوم',
      onSecondary: () => openDaySummaryModal()
    });

    /* 4. 3D Studio Decor Configurator Tablet on clear back-right of Desk */
    const tabPos = new THREE.Vector3(2.98, 0.762, -0.72);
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
      range: 2.0,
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

    /* 1. 3D PC Hardware Repair Bench flush near South Wall (clear of AZUBI PC, windows, exit & coffee) */
    const pcBench = new THREE.Group();
    pcBench.position.set(3.25, 0, 5.25);
    pcBench.rotation.y = Math.PI;
    officeStationsGroup.add(pcBench);

    const mSteel = mTrack({ color: '#334155', roughness: 0.42, metalness: 0.6 });
    const mTop = mTrack({ color: '#1e293b', roughness: 0.65 });
    const mTower = mTrack({ color: '#0f172a', roughness: 0.35, metalness: 0.5 });
    const mErrLed = mTrack({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 2.0 });
    const mMonScr = mTrack({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 1.0 });

    put(new RoundedBoxGeometry(1.32, 0.06, 0.72, 2, 0.012), mTop, 0, 0.80, 0, pcBench);
    [[-0.58, -0.28], [0.58, -0.28], [-0.58, 0.28], [0.58, 0.28]].forEach(([lx, lz]) => {
      put(new THREE.BoxGeometry(0.05, 0.78, 0.05), mSteel, lx, 0.39, lz, pcBench);
    });
    put(new RoundedBoxGeometry(0.24, 0.44, 0.42, 2, 0.01), mTower, -0.34, 1.05, 0, pcBench);
    put(new THREE.SphereGeometry(0.025, 10, 8), mErrLed, -0.21, 1.12, 0.08, pcBench);
    put(new RoundedBoxGeometry(0.46, 0.30, 0.03, 2, 0.006), mTower, 0.25, 1.08, -0.14, pcBench);
    put(new THREE.PlaneGeometry(0.41, 0.25), mMonScr, 0.25, 1.08, -0.123, pcBench);

    const pcSignTex = makeTex(256, 64, (g, w, h) => {
      g.fillStyle = '#0f172a'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#4ade80'; g.lineWidth = 4; g.strokeRect(3, 3, w - 6, h - 6);
      g.fillStyle = '#4ade80'; g.font = 'bold 24px sans-serif'; g.textAlign = 'center';
      g.fillText('PC 3D REPAIR BENCH', w / 2, 41);
    });
    put(new THREE.PlaneGeometry(0.76, 0.19), bTrack({ map: pcSignTex }), 0, 1.46, -0.32, pcBench);

    addStation({
      id: 'pc_repair_bench',
      pos: new THREE.Vector3(3.25, 1.0, 5.25),
      ringX: 3.25,
      ringZ: 4.35,
      range: 2.65,
      ringColor: '#4ade80',
      ringScale: 1.35,
      label: () => '🔧 صيانة الـ PC (تفاعل 3D)',
      onInteract: () => openPCBench3D()
    });

    /* 2. 3D 19" Server Patch Rack aligned neatly inside SERVERRAUM */
    const rack = new THREE.Group();
    rack.position.set(-1.96, 0, -6.70);
    rack.rotation.y = 0;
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
      g.fillText('SERVER 3D · PATCH', w / 2, 41);
    });
    put(new THREE.PlaneGeometry(0.68, 0.17), bTrack({ map: srvSignTex }), 0, 1.78, 0.34, rack);

    addStation({
      id: 'server_patch_rack',
      pos: new THREE.Vector3(-1.96, 1.1, -6.70),
      ringX: -1.96,
      ringZ: -5.85,
      range: 2.65,
      ringColor: '#38bdf8',
      ringScale: 1.35,
      label: () => '🌐 توصيل السيرفر والـ Patch Panel (3D)',
      onInteract: () => openServerPatch3D()
    });
  } else if (preset === 'street') {
    /* 1. 3D Parked E-Scooter cleanly on open South Sidewalk (between Haus 14 & Bäckerei, off red Radweg!) */
    const scPos = new THREE.Vector3(-11.2, 0.14, 4.95);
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
      ringY: 0.162,
      range: 3.1,
      ringColor: '#2dd4bf',
      ringScale: 1.5,
      label: () => (ownsPersonalScooter() ? '🛴 ركوب الـ E-Scooter (مجاناً)' : '🛴 ركوب الـ E-Scooter (2 €)'),
      onInteract: () => launchDirectVehicleDrive('scooter'),
      secondaryLabel: () => (ownsPersonalScooter() ? '' : '🛒 شراء دائم (180 €)'),
      onSecondary: () => buyPersonalScooter()
    });

    /* 2. 3D Parked German Sedan cleanly in the North Curb Parking Bay (z=-5.25, off sidewalk & crosswalk!) */
    const carPos = new THREE.Vector3(-5.5, 0.0, -5.25);
    const car = new THREE.Group();
    car.position.copy(carPos);
    car.rotation.y = Math.PI / 2;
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
      ringY: 0.025,
      range: 3.9,
      ringColor: '#facc15',
      ringScale: 3.0,
      label: () => '🚗 ركوب وقيادة السيارة (3D مباشر)',
      onInteract: () => launchDirectVehicleDrive('car')
    });
  }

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

  const ownEls = new Set([promptWrap]);

  const stopProp = (e) => e.stopPropagation();
  mainBtn.addEventListener('pointerdown', stopProp);
  secBtn.addEventListener('pointerdown', stopProp);

  mainBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!overlayBlocked && activeStation) activeStation.onInteract?.();
  });

  secBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!overlayBlocked && activeStation?.onSecondary) activeStation.onSecondary();
  });

  const onKeyDown = (e) => {
    if (e.code === 'KeyE' && !e.repeat && !overlayBlocked && activeStation) {
      activeStation.onInteract?.();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  let lastPromptKey = '';

  const tick = (now) => {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);

    if (now - lastOverlayCheck >= 160) {
      lastOverlayCheck = now;
      suppressLoosePills();

      overlayBlocked = isUIBlocking(preset, hostParent, ownEls);
      const compassEl = hostParent.querySelector('.sim-compass') || document.querySelector('.sim-compass');
      if (compassEl) compassEl.classList.toggle('ws-hidden', overlayBlocked);

      if (preset === 'office' && officeStationsGroup) {
        const hudText = (hostParent.querySelector('.wi-hud-top')?.textContent || '').trim();
        isBerufsschuleDetected = hudText.includes('المدرسة') || hudText.includes('Berufsschule') || hudText.includes('R204');
        officeStationsGroup.visible = !isBerufsschuleDetected;
      }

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
    const secText = typeof best.secondaryLabel === 'function' ? best.secondaryLabel() : (best.secondaryLabel || '');
    const key = `${best.id}|${badgeCount}|${labelText}|${secText}`;

    if (key !== lastPromptKey) {
      lastPromptKey = key;
      mainBtn.innerHTML = badgeCount > 0
        ? `<span>${labelText}</span><span class="ws-prompt-badge">${badgeCount}</span>`
        : `<span>${labelText}</span>`;

      if (secText) {
        secBtn.textContent = secText;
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
      closePCBench3D();
      closeServerPatch3D();
      closeKitchenCook3D();
      closeMailbox3D();
      closeMeinWegModal();
      closeDaySummaryModal();
      promptWrap.remove();
      root.parent?.remove(root);
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    }
  };
}
