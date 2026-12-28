import * as THREE from 'three';
import { isFullScreenUIOverlayOpen } from './SmartThermalOptimizer.js';

/* ============================================================================
 * SimulatorCompassHUD.js
 * AAA Open-World Top Compass Ribbon (N/NE/E/SE/S/SW/W/NW) with live 3D
 * landmark markers & real-time distances in meters (m).
 *  - EDEKA ('shop'): Kasse 1, Pfand, Produce, Backshop, Drinks, Exit
 *  - TechNova / Berufsschule ('office'): auto-locks onto active task beacon!
 *  - German Street ('street'): cardinal tape + Pfandautomat + glowing beacons
 * Zero edits to scene files — pure 3D camera & scene-graph tracking.
 * ============================================================================ */

const CARDINALS = [
  { deg: 0,   lbl: 'N',  major: true },
  { deg: 45,  lbl: 'NE', major: false },
  { deg: 90,  lbl: 'E',  major: true },
  { deg: 135, lbl: 'SE', major: false },
  { deg: 180, lbl: 'S',  major: true },
  { deg: 225, lbl: 'SW', major: false },
  { deg: 270, lbl: 'W',  major: true },
  { deg: 315, lbl: 'NW', major: false }
];

const EDEKA_WAYPOINTS = [
  { id: 'kasse',    icon: '💳', label: 'Kasse',   x: 3.45,  z: 2.55,  color: '#4ade80', clamp: false },
  { id: 'pfand',    icon: '♻️', label: 'Pfand',   x: -5.78, z: 3.15,  color: '#38bdf8', clamp: false },
  { id: 'produce',  icon: '🥘', label: 'طبخ',     x: -2.2,  z: -1.1,  color: '#facc15', clamp: false },
  { id: 'backshop', icon: '🥪', label: 'مخبز',    x: 0.0,   z: -6.1,  color: '#fb923c', clamp: false },
  { id: 'drinks',   icon: '🥤', label: 'مشروبات', x: 2.1,   z: -1.1,  color: '#60a5fa', clamp: false },
  { id: 'exit',     icon: '🚪', label: 'خروج',    x: 0.0,   z: 5.75,  color: '#86efac', clamp: false }
];

const STREET_STATIC_WAYPOINTS = [
  { id: 'pfand', icon: '♻️', label: 'Pfand', x: -1.0, z: 5.5, color: '#4ade80', clamp: false }
];

const HALF_FOV_RAD = (76 * Math.PI) / 180;
const _camPos = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _tmpPos = new THREE.Vector3();

function injectCompassStyles() {
  if (document.getElementById('azubi-compass-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-compass-styles';
  s.textContent = `
    .sim-compass {
      position: fixed;
      left: 50%;
      transform: translateX(-50%);
      direction: ltr;
      z-index: 12;
      height: 32px;
      border-radius: 999px;
      background: linear-gradient(180deg, rgba(15, 23, 42, 0.84) 0%, rgba(15, 23, 42, 0.62) 100%);
      border: 1px solid rgba(148, 163, 184, 0.34);
      backdrop-filter: blur(10px);
      overflow: hidden;
      pointer-events: none;
      user-select: none;
      -webkit-user-select: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.34);
    }
    .sim-compass-mask {
      position: relative;
      width: 100%;
      height: 100%;
      -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 13%, #000 87%, transparent 100%);
      mask-image: linear-gradient(90deg, transparent 0%, #000 13%, #000 87%, transparent 100%);
    }
    .sim-compass-center {
      position: absolute;
      top: 0;
      left: 50%;
      transform: translateX(-50%);
      width: 0;
      height: 0;
      border-left: 4px solid transparent;
      border-right: 4px solid transparent;
      border-top: 5px solid #38bdf8;
      z-index: 4;
    }
    .sim-c-card {
      position: absolute;
      top: 5px;
      transform: translateX(-50%);
      font-size: 0.65rem;
      font-weight: 800;
      color: rgba(148, 163, 184, 0.78);
      letter-spacing: 0.5px;
      white-space: nowrap;
      will-change: left;
    }
    .sim-c-card.major {
      color: #e2e8f0;
      font-size: 0.72rem;
    }
    .sim-c-card.north {
      color: #f87171;
    }
    .sim-c-wp {
      position: absolute;
      top: 50%;
      transform: translate(-50%, -50%);
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 2px 6px;
      border-radius: 999px;
      background: rgba(2, 6, 23, 0.78);
      border: 1px solid var(--wp-col, #38bdf8);
      color: #f8fafc;
      font-size: 0.65rem;
      font-weight: 800;
      white-space: nowrap;
      z-index: 3;
      will-change: left;
    }
    .sim-c-wp.primary {
      box-shadow: 0 0 10px var(--wp-col, #38bdf8);
    }
    .sim-c-dist {
      color: var(--wp-col, #7dd3fc);
      font-size: 0.61rem;
      direction: ltr;
    }
  `;
  document.head.appendChild(s);
}

function wrapAngleRad(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export function attachSimulatorCompass(scene, renderer = null, { preset = 'street' } = {}) {
  // Keep bedroom uncluttered; compass shines in Street, EDEKA & Work/School
  if (!scene || preset === 'interior') return { dispose() {} };

  injectCompassStyles();

  let disposed = false;
  let camera = null;
  let rafId = null;
  let beaconMesh = null;
  let lastScanAt = 0;

  const hostParent = renderer?.domElement?.parentElement?.parentElement || document.body;
  const bar = document.createElement('div');
  bar.className = 'sim-compass';

  if (preset === 'office') {
    // Sits neatly right below WorkdayInteriorScene's objective bar with zero overlap
    bar.style.top = 'calc(48px + env(safe-area-inset-top, 0px))';
    bar.style.width = 'min(238px, 42vw)';
    bar.style.height = '28px';
  } else {
    bar.style.top = 'calc(10px + env(safe-area-inset-top, 0px))';
    bar.style.width = 'min(266px, 40vw)';
  }

  const mask = document.createElement('div');
  mask.className = 'sim-compass-mask';
  const caret = document.createElement('div');
  caret.className = 'sim-compass-center';
  bar.append(caret, mask);
  hostParent.appendChild(bar);

  // Pre-create cardinal direction nodes (zero DOM thrashing per frame)
  const cardNodes = CARDINALS.map((c) => {
    const el = document.createElement('span');
    el.className = `sim-c-card${c.major ? ' major' : ''}${c.deg === 0 ? ' north' : ''}`;
    el.textContent = c.lbl;
    mask.appendChild(el);
    return { rad: (c.deg * Math.PI) / 180, el };
  });

  // Dynamic waypoint element pool
  const wpPool = new Map();
  const getWpNode = (id) => {
    let node = wpPool.get(id);
    if (!node) {
      const el = document.createElement('div');
      el.className = 'sim-c-wp';
      const iconSpan = document.createElement('span');
      const distSpan = document.createElement('span');
      distSpan.className = 'sim-c-dist';
      el.append(iconSpan, distSpan);
      mask.appendChild(el);
      node = { el, iconSpan, distSpan };
      wpPool.set(id, node);
    }
    return node;
  };

  const scanDynamicTargets = (now) => {
    if (now - lastScanAt < 500) return;
    lastScanAt = now;

    if (!camera) {
      scene.traverse((o) => {
        if (!camera && o && o.isCamera && o.isPerspectiveCamera) camera = o;
      });
    }

    // Auto-locate glowing RingGeometry target beacon (active task / checkout / destination)
    if (!beaconMesh || !beaconMesh.parent) {
      beaconMesh = null;
      scene.traverse((o) => {
        if (beaconMesh || !o.isMesh || !o.geometry) return;
        if (o.geometry.type === 'RingGeometry') {
          beaconMesh = o;
        }
      });
    }
  };

  const collectWaypoints = () => {
    const list = [];

    if (preset === 'shop') {
      for (const wp of EDEKA_WAYPOINTS) {
        const isCheckoutActive =
          wp.id === 'kasse' &&
          beaconMesh &&
          beaconMesh.parent &&
          beaconMesh.parent.visible;
        list.push({
          ...wp,
          clamp: isCheckoutActive,
          primary: isCheckoutActive
        });
      }
      return list;
    }

    if (preset === 'office') {
      if (beaconMesh && beaconMesh.visible && (!beaconMesh.parent || beaconMesh.parent.visible)) {
        beaconMesh.getWorldPosition(_tmpPos);
        const col = beaconMesh.material?.color;
        const isExitGreen = Boolean(col && col.g > 0.65 && col.b < 0.55);
        list.push({
          id: 'active_beacon',
          icon: isExitGreen ? '🚪' : '🎯',
          label: isExitGreen ? 'خروج' : 'المهمة',
          x: _tmpPos.x,
          z: _tmpPos.z,
          color: isExitGreen ? '#4ade80' : '#38bdf8',
          clamp: true,
          primary: true
        });
      }
      return list;
    }

    // Street mode
    for (const wp of STREET_STATIC_WAYPOINTS) list.push(wp);
    if (beaconMesh && beaconMesh.visible && (!beaconMesh.parent || beaconMesh.parent.visible)) {
      beaconMesh.getWorldPosition(_tmpPos);
      list.push({
        id: 'street_beacon',
        icon: '📍',
        label: 'الهدف',
        x: _tmpPos.x,
        z: _tmpPos.z,
        color: '#38bdf8',
        clamp: true,
        primary: true
      });
    }
    return list;
  };

  const activeIds = new Set();

  const tick = (now) => {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    if ((typeof document !== 'undefined' && document.hidden) || isFullScreenUIOverlayOpen()) return;

    scanDynamicTargets(now);
    if (!camera) return;

    camera.getWorldPosition(_camPos);
    camera.getWorldDirection(_camDir);
    const camYaw = Math.atan2(_camDir.x, -_camDir.z);

    // 1. Update scrolling cardinal letters
    for (let i = 0; i < cardNodes.length; i++) {
      const c = cardNodes[i];
      const delta = wrapAngleRad(c.rad - camYaw);
      if (Math.abs(delta) > HALF_FOV_RAD * 1.15) {
        c.el.style.display = 'none';
      } else {
        const pct = 50 + (delta / HALF_FOV_RAD) * 50;
        c.el.style.display = '';
        c.el.style.left = `${pct.toFixed(2)}%`;
      }
    }

    // 2. Update 3D waypoints with live meter distances
    const wps = collectWaypoints();
    activeIds.clear();

    for (let i = 0; i < wps.length; i++) {
      const wp = wps[i];
      activeIds.add(wp.id);
      const node = getWpNode(wp.id);

      const dx = wp.x - _camPos.x;
      const dz = wp.z - _camPos.z;
      const dist = Math.hypot(dx, dz);

      // Hide non-primary markers once player is standing right on top of them
      if (!wp.primary && dist < 1.1) {
        node.el.style.display = 'none';
        continue;
      }

      const targetYaw = Math.atan2(dx, -dz);
      const delta = wrapAngleRad(targetYaw - camYaw);
      const outOfView = Math.abs(delta) > HALF_FOV_RAD;

      if (outOfView && !wp.clamp) {
        node.el.style.display = 'none';
        continue;
      }

      const clampedDelta = Math.max(-HALF_FOV_RAD * 0.9, Math.min(HALF_FOV_RAD * 0.9, delta));
      const pct = 50 + (clampedDelta / HALF_FOV_RAD) * 50;
      const arrow = outOfView ? (delta > 0 ? '›' : '‹') : '';

      node.el.style.display = 'inline-flex';
      node.el.style.left = `${pct.toFixed(2)}%`;
      node.el.style.setProperty('--wp-col', wp.color || '#38bdf8');
      node.el.classList.toggle('primary', Boolean(wp.primary));
      node.iconSpan.textContent = arrow ? `${arrow}${wp.icon}` : wp.icon;
      node.distSpan.textContent = `${Math.max(1, Math.round(dist))}m`;
    }

    // Hide stale pooled nodes
    for (const [id, node] of wpPool.entries()) {
      if (!activeIds.has(id)) node.el.style.display = 'none';
    }
  };

  scanDynamicTargets(performance.now());
  rafId = requestAnimationFrame(tick);

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      bar.remove();
      wpPool.clear();
    }
  };
}
