import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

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

function makeSoftShadowTex() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 4, 32, 32, 30);
  r.addColorStop(0, 'rgba(10, 15, 28, 0.62)');
  r.addColorStop(0.6, 'rgba(10, 15, 28, 0.24)');
  r.addColorStop(1, 'rgba(10, 15, 28, 0.0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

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
  const mat = (opts) => {
    const m = new THREE.MeshStandardMaterial(opts);
    pool.mats.push(m);
    return m;
  };
  const geo = (g) => {
    pool.geos.push(g);
    return g;
  };

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const mSkin = mat({ color: skinCol, roughness: 0.72 });
  const mJacket = mat({ color: jacketCol, roughness: 0.76 });
  const mPants = mat({ color: pantsCol, roughness: 0.84 });
  const mHair = mat({ color: hairCol, roughness: 0.82 });
  const mShoe = mat({ color: '#111827', roughness: 0.58 });
  const mEye = mat({ color: '#0f172a', roughness: 0.35 });

  // Grounded moving shadow disc
  const shMat = new THREE.MeshBasicMaterial({
    map: pool.shadowTex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false
  });
  pool.mats.push(shMat);
  const sh = new THREE.Mesh(geo(new THREE.PlaneGeometry(0.76, 0.76)), shMat);
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.012;
  sh.renderOrder = 2;
  root.add(sh);

  // Legs with hip pivots for natural walking stride
  const makeLeg = (x) => {
    const piv = new THREE.Group();
    piv.position.set(x, 0.78, 0);
    const leg = new THREE.Mesh(geo(new RoundedBoxGeometry(0.135, 0.72, 0.145, 2, 0.04)), mPants);
    leg.position.y = -0.36;
    leg.castShadow = true;
    const shoe = new THREE.Mesh(geo(new RoundedBoxGeometry(0.14, 0.075, 0.23, 2, 0.02)), mShoe);
    shoe.position.set(0, -0.74, 0.04);
    piv.add(leg, shoe);
    body.add(piv);
    return piv;
  };
  const legL = makeLeg(-0.095);
  const legR = makeLeg(0.095);

  // Torso
  const torso = new THREE.Mesh(geo(new RoundedBoxGeometry(0.38, 0.56, 0.21, 2, 0.07)), mJacket);
  torso.position.y = 1.09;
  torso.castShadow = true;
  body.add(torso);

  // Neck + Head pivot
  const neck = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.05, 0.056, 0.09, 10)), mSkin);
  neck.position.y = 1.4;
  body.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.53, 0);
  const skull = new THREE.Mesh(geo(new THREE.SphereGeometry(0.138, 14, 12)), mSkin);
  skull.castShadow = true;
  const hair = new THREE.Mesh(
    geo(new THREE.SphereGeometry(0.145, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58)),
    mHair
  );
  hair.position.set(0, 0.02, -0.014);
  headPivot.add(skull, hair);
  [-0.046, 0.046].forEach((ex) => {
    const eye = new THREE.Mesh(geo(new THREE.SphereGeometry(0.014, 8, 6)), mEye);
    eye.position.set(ex, 0.012, 0.128);
    headPivot.add(eye);
  });
  body.add(headPivot);

  // Arms with shoulder pivots
  const makeArm = (x) => {
    const piv = new THREE.Group();
    piv.position.set(x, 1.32, 0);
    const arm = new THREE.Mesh(geo(new RoundedBoxGeometry(0.1, 0.46, 0.11, 2, 0.04)), mJacket);
    arm.position.y = -0.22;
    arm.castShadow = true;
    const hand = new THREE.Mesh(geo(new THREE.SphereGeometry(0.045, 8, 6)), mSkin);
    hand.position.y = -0.46;
    piv.add(arm, hand);
    body.add(piv);
    return piv;
  };
  const armL = makeArm(-0.245);
  const armR = makeArm(0.245);

  // Hand-held realistic prop
  if (prop === 'basket') {
    const mYel = mat({ color: '#facc15', roughness: 0.48 });
    const mBlue = mat({ color: '#1d4ed8', roughness: 0.5 });
    const mVeg = mat({ color: '#16a34a', roughness: 0.72 });
    const basket = new THREE.Group();
    basket.position.set(0, -0.56, 0.06);
    const tub = new THREE.Mesh(geo(new RoundedBoxGeometry(0.22, 0.18, 0.32, 2, 0.02)), mYel);
    const handle = new THREE.Mesh(geo(new THREE.BoxGeometry(0.24, 0.025, 0.03)), mBlue);
    handle.position.y = 0.11;
    const item = new THREE.Mesh(geo(new THREE.BoxGeometry(0.12, 0.14, 0.14)), mVeg);
    item.position.set(0, 0.05, -0.04);
    basket.add(tub, handle, item);
    armR.add(basket);
  } else if (prop === 'tablet') {
    const mSlate = mat({ color: '#1e293b', roughness: 0.35, metalness: 0.45 });
    const mScr = mat({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.75 });
    const tab = new THREE.Group();
    tab.position.set(0, -0.44, 0.12);
    tab.rotation.x = -0.7;
    tab.add(new THREE.Mesh(geo(new RoundedBoxGeometry(0.22, 0.018, 0.28, 2, 0.005)), mSlate));
    const scr = new THREE.Mesh(geo(new THREE.PlaneGeometry(0.18, 0.23)), mScr);
    scr.rotation.x = -Math.PI / 2;
    scr.position.y = 0.011;
    tab.add(scr);
    armR.add(tab);
  }

  return { root, body, legL, legR, armL, armR, headPivot, hasProp: prop };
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
    shadowTex: makeSoftShadowTex()
  };
  pool.texs.push(pool.shadowTex);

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
    motes = createAmbientMotes(
      rootGroup,
      { minX: -5.5, maxX: 5.5, minY: 0.5, maxY: 2.8, minZ: -6.0, maxZ: 4.8 },
      36,
      '#e0f2fe',
      0.26,
      pool
    );
  } else if (preset === 'interior') {
    // Cozy warm sunlit dust motes floating in the apartment
    motes = createAmbientMotes(
      rootGroup,
      { minX: -2.8, maxX: 2.8, minY: 0.45, maxY: 2.45, minZ: -2.8, maxZ: 2.8 },
      44,
      '#fff4cc',
      0.42,
      pool
    );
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
        n.body.position.y *= 1 - relax;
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
      n.legL.rotation.x = swing * 0.44;
      n.legR.rotation.x = -swing * 0.44;
      n.armL.rotation.x = -swing * 0.34;
      n.armR.rotation.x = n.hasProp === 'tablet' ? -0.55 + swing * 0.06 : swing * 0.22;
      n.body.position.y = Math.abs(Math.cos(w.stride)) * 0.026;
      n.headPivot.rotation.y *= Math.max(0, 1 - dt * 5);
    }
  };

  const tick = (now) => {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    const dt = Math.min(Math.max((now - lastNow) / 1000, 0.001), 0.05);
    lastNow = now;
    elapsed += dt;

    if (walkers.length) updateWalkers(dt, elapsed);
    if (motes) motes.update(dt, elapsed);
    if (skyLife) skyLife.update(dt, elapsed);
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
      rootGroup.parent?.remove(rootGroup);
      pool.geos.forEach((g) => g?.dispose?.());
      pool.mats.forEach((m) => m?.dispose?.());
      pool.texs.forEach((t) => t?.dispose?.());
    }
  };
}
