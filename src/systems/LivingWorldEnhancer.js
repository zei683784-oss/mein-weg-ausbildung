import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { buildStylizedNPC } from '../world/StylizedNPCBuilder.js';
import {
  getSharedContactShadowTexture,
  safeDisposeGeo,
  safeDisposeMat,
  safeDisposeTex
} from '../core/GraphicsCache.js';
import { isFullScreenUIOverlayOpen } from './SmartThermalOptimizer.js';

/* ============================================================================
 * LivingWorldEnhancer.js
 * Brings every 3D scene to life with ZERO edits to existing scene files:
 *  - EDEKA ('shop'): Roaming German shoppers carrying yellow baskets,
 *    pausing to inspect shelves, animated walking limbs & moving shadows
 *  - TechNova / Berufsschule ('office'): Roaming colleague carrying a tablet
 *    along the collision-free central walkway + delicate light dust motes
 *  - Apartment ('interior'): Warm sunlit drifting dust motes in the room
 *  - Street ('street'): Circling animated sky birds + slow drifting clouds
 * ============================================================================ */

function makeGlowMoteTex() {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(16, 16, 1, 16, 16, 15);
  r.addColorStop(0, 'rgba(255, 252, 235, 0.95)');
  r.addColorStop(0.5, 'rgba(255, 248, 220, 0.42)');
  r.addColorStop(1, 'rgba(255, 248, 220, 0.0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

function createRoamingNPC(
  { jacketCol, pantsCol, hairCol, skinCol = '#ebc3a1', prop = 'basket' },
  pool
) {
  const rig = buildStylizedNPC({
    shirtCol: jacketCol,
    pantsCol,
    hairCol,
    skinCol,
    hasTablet: prop === 'tablet',
    hasLaptopBag: prop === 'tablet',
    hairStyle: prop === 'tablet' ? 1 : 2,
    includeShadow: true
  });

  if (prop === 'basket') {
    const mYel = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.48 });
    const mBlue = new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.5 });
    const mVeg = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.72 });
    const gTub = new RoundedBoxGeometry(0.22, 0.18, 0.32, 2, 0.02);
    const gHandle = new THREE.BoxGeometry(0.24, 0.025, 0.03);
    const gItem = new THREE.BoxGeometry(0.12, 0.14, 0.14);
    pool.mats.push(mYel, mBlue, mVeg);
    pool.geos.push(gTub, gHandle, gItem);
    const basket = new THREE.Group();
    basket.position.set(0, -0.56, 0.06);
    const tub = new THREE.Mesh(gTub, mYel);
    const handle = new THREE.Mesh(gHandle, mBlue);
    handle.position.y = 0.11;
    const item = new THREE.Mesh(gItem, mVeg);
    item.position.set(0, 0.05, -0.04);
    basket.add(tub, handle, item);
    rig.armR.add(basket);
  }

  return {
    root: rig.group,
    body: rig.torso,
    legL: rig.legL,
    legR: rig.legR,
    armL: rig.armL,
    armR: rig.armR,
    headPivot: rig.headPivot,
    baseTorsoY: rig.baseY,
    hasProp: prop
  };
}

/* ---------------- Floating Sunbeam / Ambient Dust Motes ---------------- */

function createAmbientMotes(scene, bounds, count, colorHex, opacity, pool) {
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    positions[i * 3 + 0] = bounds.minX + Math.random() * (bounds.maxX - bounds.minX);
    positions[i * 3 + 1] = bounds.minY + Math.random() * (bounds.maxY - bounds.minY);
    positions[i * 3 + 2] = bounds.minZ + Math.random() * (bounds.maxZ - bounds.minZ);
    phases[i] = Math.random() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  pool.geos.push(geo);

  const tex = makeGlowMoteTex();
  pool.texs.push(tex);
  const mat = new THREE.PointsMaterial({
    map: tex,
    color: colorHex,
    size: 0.055,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  pool.mats.push(mat);

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  return {
    points,
    update(dt, t) {
      const attr = geo.attributes.position;
      const arr = attr.array;
      for (let i = 0; i < count; i++) {
        const idx = i * 3;
        const ph = phases[i];
        arr[idx + 0] += Math.sin(t * 0.45 + ph) * 0.045 * dt;
        arr[idx + 1] += Math.cos(t * 0.38 + ph * 1.3) * 0.03 * dt;
        arr[idx + 2] += Math.sin(t * 0.32 + ph * 0.7) * 0.045 * dt;
      }
      attr.needsUpdate = true;
    }
  };
}

/* ---------------- Street Sky Birds & Drifting Clouds ---------------- */

function createStreetSkyLife(scene, pool) {
  const group = new THREE.Group();
  scene.add(group);

  // 1. Soft low-poly drifting German daytime clouds
  const cloudMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.58,
    depthWrite: false
  });
  pool.mats.push(cloudMat);
  const puffGeo = new THREE.SphereGeometry(1, 10, 8);
  pool.geos.push(puffGeo);

  const clouds = [];
  for (let i = 0; i < 6; i++) {
    const cg = new THREE.Group();
    const cx = -34 + i * 13.5;
    const cy = 23 + (i % 3) * 2.8;
    const cz = -22 + (i % 2) * 32;
    cg.position.set(cx, cy, cz);

    const offsets = [
      [-1.8, 0, 0, 2.2, 0.9, 1.5],
      [0, 0.4, 0.2, 2.9, 1.25, 1.9],
      [2.0, -0.05, -0.1, 2.1, 0.85, 1.4]
    ];
    for (const [ox, oy, oz, sx, sy, sz] of offsets) {
      const m = new THREE.Mesh(puffGeo, cloudMat);
      m.position.set(ox, oy, oz);
      m.scale.set(sx, sy, sz);
      cg.add(m);
    }
    group.add(cg);
    clouds.push({ mesh: cg, speed: 0.45 + (i % 3) * 0.16 });
  }

  // 2. Circling animated birds high above Lindenstraße
  const birdMat = new THREE.MeshBasicMaterial({ color: '#1e293b', side: THREE.DoubleSide });
  pool.mats.push(birdMat);
  const wingGeo = new THREE.PlaneGeometry(0.42, 0.14);
  wingGeo.translate(0.21, 0, 0);
  pool.geos.push(wingGeo);

  const birds = [];
  for (let i = 0; i < 5; i++) {
    const bg = new THREE.Group();
    const wR = new THREE.Mesh(wingGeo, birdMat);
    wR.rotation.x = -Math.PI / 2;
    const wL = new THREE.Mesh(wingGeo, birdMat);
    wL.rotation.x = -Math.PI / 2;
    wL.scale.x = -1;
    bg.add(wL, wR);
    group.add(bg);

    birds.push({
      mesh: bg,
      wL,
      wR,
      angle: i * 1.25,
      radius: 13 + (i % 3) * 4.5,
      height: 14.5 + (i % 3) * 1.8,
      speed: 0.26 + (i % 2) * 0.08,
      flapPhase: i * 1.4
    });
  }

  return {
    group,
    update(dt, t) {
      for (const c of clouds) {
        c.mesh.position.x += c.speed * dt;
        if (c.mesh.position.x > 42) c.mesh.position.x = -42;
      }
      for (const b of birds) {
        b.angle += b.speed * dt;
        const nx = Math.cos(b.angle) * b.radius;
        const nz = Math.sin(b.angle) * b.radius * 0.72 + 2;
        const heading = Math.atan2(-Math.sin(b.angle) * b.radius, Math.cos(b.angle) * b.radius * 0.72);
        b.mesh.position.set(nx, b.height + Math.sin(t * 1.3 + b.flapPhase) * 0.35, nz);
        b.mesh.rotation.y = heading;

        const flap = Math.sin(t * 7.5 + b.flapPhase) * 0.58;
        b.wR.rotation.z = flap;
        b.wL.rotation.z = -flap;
      }
    }
  };
}

/* ---------------- Main Entrypoint ---------------- */

export function attachLivingWorld(scene, { preset = 'interior' } = {}) {
  if (!scene) return { dispose() {} };

  let disposed = false;
  let rafId = null;
  let lastNow = performance.now();
  let elapsed = 0;

  const pool = {
    geos: [],
    mats: [],
    texs: [],
    shadowTex: getSharedContactShadowTexture()
  };

  const rootGroup = new THREE.Group();
  rootGroup.name = `azubi-living-world-${preset}`;
  scene.add(rootGroup);

  const walkers = [];
  let motes = null;
  let skyLife = null;

  const addWalker = (appearance, waypoints, speed = 1.05) => {
    const npc = createRoamingNPC(appearance, pool);
    const start = waypoints[0];
    npc.root.position.set(start.x, 0, start.z);
    rootGroup.add(npc.root);
    walkers.push({
      npc,
      waypoints,
      wpIdx: 1 % waypoints.length,
      speed,
      waitTimer: Math.random() * 1.8,
      stride: Math.random() * Math.PI * 2,
      curYaw: 0
    });
  };

  if (preset === 'shop') {
    // 2 Collision-free German EDEKA Shoppers patrolling aisles & inspecting shelves!
    addWalker(
      { jacketCol: '#0f766e', pantsCol: '#1e293b', hairCol: '#5c3a21', prop: 'basket' },
      [
        { x: -0.1, z: 1.5, pause: 1.2, lookYaw: -1.5 },
        { x: -0.1, z: -3.7, pause: 3.4, lookYaw: 0.0 },    // inspects Backshop
        { x: -4.15, z: -3.7, pause: 2.2, lookYaw: -1.57 },
        { x: -4.15, z: -1.5, pause: 3.6, lookYaw: -1.57 }, // inspects Chilled Wall
        { x: -4.15, z: 1.45, pause: 2.6, lookYaw: 1.4 }    // inspects Produce
      ],
      1.02
    );

    addWalker(
      { jacketCol: '#9a3412', pantsCol: '#334155', hairCol: '#1f2937', prop: 'basket' },
      [
        { x: 4.05, z: -3.85, pause: 2.4, lookYaw: 1.57 },
        { x: 4.05, z: -2.2, pause: 3.8, lookYaw: 1.57 },   // inspects Kaffee & Schoko
        { x: 4.05, z: -0.15, pause: 2.8, lookYaw: -1.57 }, // inspects Drinks Aisle
        { x: 0.35, z: 0.95, pause: 2.2, lookYaw: -1.57 },
        { x: 0.35, z: -3.85, pause: 3.2, lookYaw: 0.0 }    // inspects Backshop
      ],
      0.96
    );
  } else if (preset === 'office') {
    // Collision-free central aisle colleague (works cleanly in BOTH TechNova IT & Berufsschule!)
    addWalker(
      { jacketCol: '#334155', pantsCol: '#0f172a', hairCol: '#451a03', prop: 'tablet' },
      [
        { x: 0.25, z: 2.85, pause: 3.2, lookYaw: Math.PI },
        { x: 0.25, z: -0.4, pause: 2.8, lookYaw: 1.57 },
        { x: 0.25, z: -2.45, pause: 3.6, lookYaw: 0.0 },
        { x: -0.75, z: -2.45, pause: 2.4, lookYaw: -1.57 },
        { x: -0.75, z: 1.55, pause: 3.0, lookYaw: 1.57 }
      ],
      0.95
    );
  } else if (preset === 'interior') {
    // Floating additive dust dots intentionally disabled for clean mobile indoor lighting
  } else if (preset === 'street') {
    skyLife = createStreetSkyLife(rootGroup, pool);
  }

  const updateWalkers = (dt, t) => {
    for (let i = 0; i < walkers.length; i++) {
      const w = walkers[i];
      const n = w.npc;

      if (w.waitTimer > 0) {
        w.waitTimer -= dt;
        const prevWp = w.waypoints[(w.wpIdx - 1 + w.waypoints.length) % w.waypoints.length];
        if (typeof prevWp.lookYaw === 'number') {
          const dAng = Math.atan2(Math.sin(prevWp.lookYaw - w.curYaw), Math.cos(prevWp.lookYaw - w.curYaw));
          w.curYaw += dAng * Math.min(1, dt * 3.5);
          n.root.rotation.y = w.curYaw;
        }
        // Smooth return to standing pose + gentle curious head look
        const relax = Math.min(1, dt * 7);
        n.legL.rotation.x *= 1 - relax;
        n.legR.rotation.x *= 1 - relax;
        n.armL.rotation.x *= 1 - relax;
        n.armR.rotation.x += ((n.hasProp === 'tablet' ? -0.55 : 0) - n.armR.rotation.x) * relax;
        n.body.position.y = n.baseTorsoY + Math.sin(t * 1.9 + i) * 0.008;
        n.headPivot.rotation.y = Math.sin(t * 1.1 + i * 2.0) * 0.28;
        continue;
      }

      const target = w.waypoints[w.wpIdx];
      const dx = target.x - n.root.position.x;
      const dz = target.z - n.root.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.14) {
        w.waitTimer = target.pause || 2.5;
        w.wpIdx = (w.wpIdx + 1) % w.waypoints.length;
        continue;
      }

      const step = Math.min(dist, w.speed * dt);
      n.root.position.x += (dx / dist) * step;
      n.root.position.z += (dz / dist) * step;

      const targetYaw = Math.atan2(dx, dz);
      const dAng = Math.atan2(Math.sin(targetYaw - w.curYaw), Math.cos(targetYaw - w.curYaw));
      w.curYaw += dAng * Math.min(1, dt * 6.5);
      n.root.rotation.y = w.curYaw;

      // Walking limb swing & stride bounce
      w.stride += dt * w.speed * 5.6;
      const swing = Math.sin(w.stride);
      const bob = Math.abs(Math.cos(w.stride)) * 0.024;
      n.legL.rotation.x = swing * 0.44;
      n.legR.rotation.x = -swing * 0.44;
      n.armL.rotation.x = -swing * 0.34;
      n.armR.rotation.x = n.hasProp === 'tablet' ? -0.55 + swing * 0.06 : swing * 0.22;
      n.body.position.y = n.baseTorsoY + bob;
      n.headPivot.rotation.y *= Math.max(0, 1 - dt * 5);
    }
  };

  const tick = (now) => {
    if (disposed) return;
    if (document.hidden) {
      rafId = null;
      lastNow = now;
      return;
    }
    rafId = requestAnimationFrame(tick);
    if (isFullScreenUIOverlayOpen() || (preset === 'street' && document.querySelector('.ed-root'))) {
      lastNow = now;
      return;
    }
    const dt = Math.min(Math.max((now - lastNow) / 1000, 0.001), 0.05);
    lastNow = now;
    elapsed += dt;

    if (walkers.length) updateWalkers(dt, elapsed);
    if (motes) motes.update(dt, elapsed);
    if (skyLife) skyLife.update(dt, elapsed);
  };

  const onVisibilityChange = () => {
    if (disposed) return;
    if (document.hidden) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    } else if (!rafId) {
      lastNow = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  if (!document.hidden) rafId = requestAnimationFrame(tick);

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      rootGroup.parent?.remove(rootGroup);
      pool.geos.forEach((g) => safeDisposeGeo(g));
      pool.mats.forEach((m) => safeDisposeMat(m));
      pool.texs.forEach((t) => safeDisposeTex(t));
    }
  };
}
