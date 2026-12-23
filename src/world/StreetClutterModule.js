import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { markShared } from '../core/GraphicsCache.js';

/* ==================================================================== */
/*  Helpers                                                              */
/* ==================================================================== */

function canvasTex(w, h, draw, repeat = false) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function makeRng(seed) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function fixDarkMaterials(scene) {
  scene.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((m) => {
      if (!m.isMeshStandardMaterial) return;
      if (m.metalness > 0.5) {
        m.metalness = Math.min(m.metalness, 0.35);
        m.roughness = Math.max(m.roughness || 0.5, 0.5);
        if (m.color) {
          const hsl = {};
          m.color.getHSL(hsl);
          if (hsl.l < 0.25) {
            m.color.setHSL(hsl.h, hsl.s, Math.min(0.35, hsl.l + 0.12));
          }
        }
        m.needsUpdate = true;
      }
    });
  });
}

/* ==================================================================== */
/*  Shared leaf + bark textures                                          */
/* ==================================================================== */

let _sharedLeafMat = null;
let _sharedTrunkMat = null;

function createLeafTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);

  const cx = 256;
  const cy = 256;
  const maxR = 235;

  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR);
  grad.addColorStop(0, 'rgba(50, 80, 35, 0.35)');
  grad.addColorStop(0.7, 'rgba(50, 80, 35, 0.15)');
  grad.addColorStop(1, 'rgba(50, 80, 35, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 220; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.pow(Math.random(), 0.65) * maxR;
    const lx = cx + Math.cos(angle) * dist;
    const ly = cy + Math.sin(angle) * dist;

    const leafSize = 10 + Math.random() * 14;
    const leafAngle = Math.random() * Math.PI * 2;

    const hue = 85 + Math.random() * 40;
    const sat = 45 + Math.random() * 40;
    const lig = 22 + Math.random() * 32;
    ctx.fillStyle = `hsl(${hue}, ${sat}%, ${lig}%)`;

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(leafAngle);
    ctx.beginPath();
    ctx.ellipse(0, 0, leafSize * 0.55, leafSize * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function createBarkTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4a3520';
  ctx.fillRect(0, 0, 128, 256);

  for (let i = 0; i < 45; i++) {
    const x = Math.random() * 128;
    ctx.strokeStyle = Math.random() > 0.5 ? '#2e1e10' : '#5f4630';
    ctx.lineWidth = 1 + Math.random() * 2;
    ctx.beginPath();
    ctx.moveTo(x, Math.random() * 256);
    ctx.lineTo(x + (Math.random() - 0.5) * 5, Math.random() * 256);
    ctx.stroke();
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function normalizeGeo(rawGeo) {
  const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

function mergeNormalizedParts(parts) {
  if (!parts.length) return null;
  const normalized = parts.map((p) => {
    const n = normalizeGeo(p);
    p.dispose();
    return n;
  });
  let merged = null;
  try {
    merged = normalized.length === 1 ? normalized[0] : mergeGeometries(normalized, false);
  } catch {
    merged = null;
  }
  if (merged) {
    if (merged !== normalized[0]) normalized.forEach((n) => n.dispose());
    return merged;
  }
  normalized.forEach((n) => n.dispose());
  return null;
}

function getSharedLeafMat() {
  if (!_sharedLeafMat) {
    const tex = markShared(createLeafTexture());
    _sharedLeafMat = markShared(new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      roughness: 0.85,
      color: '#ffffff'
    }));
  }
  return _sharedLeafMat;
}

function getSharedTrunkMat() {
  if (!_sharedTrunkMat) {
    const tex = markShared(createBarkTexture());
    _sharedTrunkMat = markShared(new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.95
    }));
  }
  return _sharedTrunkMat;
}

/* ==================================================================== */
/*  Proper Linden Tree (cross-plane foliage + merged geometry)           */
/* ==================================================================== */

function createProperTree(seed = 1) {
  const g = new THREE.Group();
  const rng = makeRng(seed);

  /* ---------- Trunk + branches (merged) ---------- */
  const trunkParts = [];

  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.24, 2.6, 10, 2);
  trunkGeo.translate(0, 1.3, 0);
  trunkParts.push(trunkGeo);

  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + rng() * 0.4;
    const branch = new THREE.CylinderGeometry(0.045, 0.09, 1.1, 7);
    branch.translate(0, 0.55, 0);

    const tilt = 0.6;
    const rotX = Math.cos(angle) * tilt;
    const rotZ = Math.sin(angle) * tilt;

    branch.applyMatrix4(new THREE.Matrix4().makeRotationX(rotX));
    branch.applyMatrix4(new THREE.Matrix4().makeRotationZ(rotZ));
    branch.translate(0, 2.35, 0);

    trunkParts.push(branch);
  }

  const mergedTrunk = mergeNormalizedParts(trunkParts);
  if (mergedTrunk) {
    const trunkMesh = new THREE.Mesh(mergedTrunk, getSharedTrunkMat());
    trunkMesh.castShadow = false;
    trunkMesh.receiveShadow = false;
    g.add(trunkMesh);
  }

  /* ---------- Foliage (merged cross-planes) ---------- */
  const clusters = [
    { x: 0,    y: 3.4, z: 0,     s: 2.0 },
    { x: 0.8,  y: 3.0, z: 0.4,   s: 1.5 },
    { x: -0.7, y: 3.1, z: -0.5,  s: 1.5 },
    { x: 0.5,  y: 4.0, z: -0.5,  s: 1.4 },
    { x: -0.5, y: 3.9, z: 0.6,   s: 1.3 },
    { x: 0.9,  y: 3.5, z: -0.6,  s: 1.2 },
    { x: -0.8, y: 3.3, z: 0.5,   s: 1.2 },
    { x: 0.3,  y: 4.6, z: 0.3,   s: 1.3 }
  ];

  const leafPlanes = [];

  clusters.forEach(({ x, y, z, s }) => {
    // 3 cross-planes rotated around Y
    for (let p = 0; p < 3; p++) {
      const size = s * 1.5;
      const geo = new THREE.PlaneGeometry(size, size);

      const rotY = (p / 3) * Math.PI + rng() * 0.35;
      const tiltX = (rng() - 0.5) * 0.35;

      const m = new THREE.Matrix4();
      const rotM = new THREE.Matrix4()
        .makeRotationY(rotY)
        .multiply(new THREE.Matrix4().makeRotationX(tiltX));
      m.copy(rotM);
      m.setPosition(x, y, z);

      geo.applyMatrix4(m);
      leafPlanes.push(geo);
    }

    // horizontal plane
    const hSize = s * 1.5;
    const hGeo = new THREE.PlaneGeometry(hSize, hSize);
    const hM = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
    hM.setPosition(x, y + 0.15, z);
    hGeo.applyMatrix4(hM);
    leafPlanes.push(hGeo);
  });

  const mergedLeaves = mergeNormalizedParts(leafPlanes);
  if (mergedLeaves) {
    const leafMesh = new THREE.Mesh(mergedLeaves, getSharedLeafMat());
    leafMesh.castShadow = false;
    leafMesh.receiveShadow = false;
    g.add(leafMesh);
  }

  return g;
}

/* ==================================================================== */
/*  Replace old trees (spheres or my previous blobs)                     */
/* ==================================================================== */

function replaceTrees(scene) {
  const oldTrees = [];

  scene.traverse((obj) => {
    if (!obj.isGroup) return;
    if (obj.userData._newTree) return;
    if (Math.abs(obj.position.y - 0.14) > 0.5) return;
    if (obj.position.z > -5) return;

    let hasSphere = false;
    let hasCylinder = false;

    obj.traverse((child) => {
      if (child.isMesh && child.geometry) {
        const t = child.geometry.type;
        if (t === 'SphereGeometry') hasSphere = true;
        if (t === 'CylinderGeometry') hasCylinder = true;
      }
    });

    if (hasSphere && hasCylinder) {
      oldTrees.push(obj);
    }
  });

  let seed = 1;
  oldTrees.forEach((oldTree) => {
    const pos = oldTree.position.clone();
    const parent = oldTree.parent;
    if (!parent) return;

    oldTree.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    parent.remove(oldTree);

    const newTree = createProperTree(seed++);
    newTree.position.copy(pos);
    newTree.userData._newTree = true;
    parent.add(newTree);
  });

  return oldTrees.length;
}

/* ==================================================================== */
/*  Clutter items (same as before)                                       */
/* ==================================================================== */

function createLitfasssaeule() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.5, 0.3, 16),
    new THREE.MeshStandardMaterial({ color: '#3a3f4a', roughness: 0.7, metalness: 0.3 })
  );
  base.position.y = 0.15;
  g.add(base);

  const posterTex = canvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, w, h);
    const posters = [
      { x: 10, y: 10, w: 240, h: 340, bg: '#fef3c7', title: 'KONZERT', sub: 'Stadthalle · Samstag', color: '#dc2626' },
      { x: 262, y: 10, w: 240, h: 340, bg: '#1e3a8a', title: 'KINO', sub: 'Neue Filme', color: '#ffffff' },
      { x: 10, y: 362, w: 240, h: 140, bg: '#dcfce7', title: 'FLOHMARKT', sub: 'Sonntag 10-16 Uhr', color: '#166534' },
      { x: 262, y: 362, w: 240, h: 140, bg: '#fef9c3', title: 'BAUARBEITEN', sub: 'Achtung!', color: '#a16207' }
    ];
    posters.forEach((p) => {
      ctx.fillStyle = p.bg;
      ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.fillStyle = p.color;
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(p.title, p.x + p.w / 2, p.y + 60);
      ctx.font = '14px sans-serif';
      ctx.fillText(p.sub, p.x + p.w / 2, p.y + p.h - 20);
    });
  }, true);
  posterTex.repeat.set(2, 1);

  const column = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 0.5, 2.4, 20),
    new THREE.MeshStandardMaterial({ map: posterTex, roughness: 0.75 })
  );
  column.position.y = 1.5;
  g.add(column);

  const cap = new THREE.Mesh(
    new THREE.ConeGeometry(0.62, 0.4, 20),
    new THREE.MeshStandardMaterial({ color: '#2c3140', roughness: 0.6, metalness: 0.3 })
  );
  cap.position.y = 2.9;
  g.add(cap);
  return g;
}

function createStreetSign(text) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 2.6, 10),
    new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.5, metalness: 0.3 })
  );
  pole.position.y = 1.3;
  g.add(pole);

  const signTex = canvasTex(512, 96, (ctx, w, h) => {
    ctx.fillStyle = '#1e40af';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 56px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 4);
  });

  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.18, 0.02),
    [
      new THREE.MeshStandardMaterial({ color: '#6b7280' }),
      new THREE.MeshStandardMaterial({ color: '#6b7280' }),
      new THREE.MeshStandardMaterial({ color: '#6b7280' }),
      new THREE.MeshStandardMaterial({ color: '#6b7280' }),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 }),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 })
    ]
  );
  sign.position.y = 2.4;
  g.add(sign);
  return g;
}

function createZone30Sign() {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 2.4, 10),
    new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.5, metalness: 0.3 })
  );
  pole.position.y = 1.2;
  g.add(pole);

  const signTex = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 130px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('30', w / 2, h / 2 + 10);
  });

  const sign = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.35, 0.03, 20),
    [
      new THREE.MeshStandardMaterial({ color: '#6b7280' }),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 }),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 })
    ]
  );
  sign.rotation.x = Math.PI / 2;
  sign.position.y = 2.2;
  g.add(sign);
  return g;
}

function createParkenVerbotenSign() {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 2.2, 10),
    new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.5, metalness: 0.3 })
  );
  pole.position.y = 1.1;
  g.add(pole);

  const signTex = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1e40af';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 28;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(40, 40);
    ctx.lineTo(w - 40, h - 40);
    ctx.stroke();
  });

  const sign = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.32, 0.03, 20),
    [
      new THREE.MeshStandardMaterial({ color: '#6b7280' }),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 }),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 })
    ]
  );
  sign.rotation.x = Math.PI / 2;
  sign.position.y = 2.0;
  g.add(sign);
  return g;
}

function createDeutschePostBriefkasten() {
  const g = new THREE.Group();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 0.9, 0.4),
    new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.55, metalness: 0.15 })
  );
  box.position.y = 1.1;
  g.add(box);

  const slot = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.06, 0.06),
    new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.6 })
  );
  slot.position.set(0, 1.35, 0.22);
  g.add(slot);

  const postTex = canvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#dc2626';
    ctx.font = 'bold 56px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('POST', w / 2, h / 2);
  });
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(0.45, 0.22),
    new THREE.MeshBasicMaterial({ map: postTex })
  );
  label.position.set(0, 1.1, 0.21);
  g.add(label);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.07, 0.65, 12),
    new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.5, metalness: 0.3 })
  );
  pole.position.y = 0.325;
  g.add(pole);

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.36, 0.1, 20),
    new THREE.MeshStandardMaterial({ color: '#4b5563', roughness: 0.55, metalness: 0.3 })
  );
  base.position.y = 0.05;
  g.add(base);
  return g;
}

function createKundenstopper(text = 'FRISCH', bgColor = '#451a03', fg = '#fef3c7') {
  const g = new THREE.Group();
  const boardTex = canvasTex(512, 640, (ctx, w, h) => {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 12;
    ctx.strokeRect(16, 16, w - 32, h - 32);
    ctx.fillStyle = fg;
    ctx.font = 'bold 96px serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, w / 2, h * 0.35);
    ctx.font = 'bold 48px serif';
    ctx.fillText('TÄGLICH', w / 2, h * 0.6);
    ctx.font = '36px serif';
    ctx.fillText('FRISCH GEBACKEN', w / 2, h * 0.75);
  });

  const boardMat = new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.65 });
  const board1 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.75, 0.04), boardMat);
  board1.position.set(0, 0.42, 0.15);
  board1.rotation.x = 0.35;
  g.add(board1);

  const board2 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.75, 0.04), boardMat);
  board2.position.set(0, 0.42, -0.15);
  board2.rotation.x = -0.35;
  g.add(board2);
  return g;
}

function createMuellereimer() {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 1.1, 10),
    new THREE.MeshStandardMaterial({ color: '#52525b', roughness: 0.5, metalness: 0.3 })
  );
  pole.position.y = 0.55;
  g.add(pole);

  const bin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.14, 0.36, 16),
    new THREE.MeshStandardMaterial({ color: '#374151', roughness: 0.7, metalness: 0.2 })
  );
  bin.position.y = 0.9;
  g.add(bin);

  const lid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.17, 0.04, 16),
    new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.6, metalness: 0.3 })
  );
  lid.position.y = 1.1;
  g.add(lid);
  return g;
}

function createPoller() {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 1.0, 12),
    new THREE.MeshStandardMaterial({ color: '#374151', roughness: 0.55, metalness: 0.3 })
  );
  pole.position.y = 0.5;
  g.add(pole);

  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.052, 0.14, 12),
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.6 })
  );
  stripe.position.y = 0.8;
  g.add(stripe);

  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 10, 8),
    new THREE.MeshStandardMaterial({ color: '#374151', roughness: 0.5, metalness: 0.3 })
  );
  cap.position.y = 1.0;
  g.add(cap);
  return g;
}

function createFahrradbuegel() {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.5, metalness: 0.35 });
  const v1 = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.9, 8), metalMat);
  v1.position.set(-0.32, 0.45, 0);
  g.add(v1);
  const v2 = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.9, 8), metalMat);
  v2.position.set(0.32, 0.45, 0);
  g.add(v2);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.65, 8), metalMat);
  top.rotation.z = Math.PI / 2;
  top.position.set(0, 0.9, 0);
  g.add(top);
  return g;
}

function createZeitungskasten() {
  const g = new THREE.Group();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.5, 0.3),
    new THREE.MeshStandardMaterial({ color: '#1e3a8a', roughness: 0.6 })
  );
  box.position.y = 0.85;
  g.add(box);

  const win = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.3, 0.02),
    new THREE.MeshStandardMaterial({
      color: '#fef3c7',
      emissive: '#fef3c7',
      emissiveIntensity: 0.2,
      roughness: 0.4
    })
  );
  win.position.set(0, 0.9, 0.16);
  g.add(win);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 0.6, 10),
    new THREE.MeshStandardMaterial({ color: '#374151', roughness: 0.5, metalness: 0.3 })
  );
  pole.position.y = 0.3;
  g.add(pole);
  return g;
}

function createBlumenkasten() {
  const g = new THREE.Group();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 0.16, 0.22),
    new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.85 })
  );
  box.position.y = 0.08;
  g.add(box);

  const leafCluster = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 10, 6),
    new THREE.MeshStandardMaterial({ color: '#3f7a3f', roughness: 0.85 })
  );
  leafCluster.scale.set(4, 0.7, 0.9);
  leafCluster.position.y = 0.22;
  g.add(leafCluster);

  const flowerMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.75 });
  [-0.32, 0, 0.32].forEach((x) => {
    const flower = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), flowerMat);
    flower.position.set(x, 0.28, 0);
    g.add(flower);
  });
  return g;
}

/* ==================================================================== */
/*  Main attach                                                          */
/* ==================================================================== */

export class StreetClutterModule {
  static attach(scene) {
    if (!scene) return false;
    if (scene.userData._streetClutter) return true;
    scene.userData._streetClutter = true;

    fixDarkMaterials(scene);
    const replaced = replaceTrees(scene);
    console.log(`[StreetClutter] Replaced ${replaced} trees`);

    const clutterGroup = new THREE.Group();
    clutterGroup.name = 'german-clutter';
    scene.add(clutterGroup);

    const Y = 0.14;

    const litfass1 = createLitfasssaeule();
    litfass1.position.set(-18.5, Y, 5.7);
    clutterGroup.add(litfass1);

    const litfass2 = createLitfasssaeule();
    litfass2.position.set(22, Y, 5.7);
    clutterGroup.add(litfass2);

    const sign1 = createStreetSign('Lindenstraße');
    sign1.position.set(-10.5, Y, 3.2);
    clutterGroup.add(sign1);

    const sign2 = createStreetSign('Bahnhofstraße');
    sign2.position.set(15.5, Y, 3.2);
    clutterGroup.add(sign2);

    const zone30 = createZone30Sign();
    zone30.position.set(-22, Y, 3.2);
    clutterGroup.add(zone30);

    const parken = createParkenVerbotenSign();
    parken.position.set(8, Y, 3.2);
    clutterGroup.add(parken);

    const briefkasten = createDeutschePostBriefkasten();
    briefkasten.position.set(-14.2, Y, 5.9);
    clutterGroup.add(briefkasten);

    const stopper1 = createKundenstopper('BROT', '#451a03', '#fef3c7');
    stopper1.position.set(-4.5, Y, 5.5);
    stopper1.rotation.y = Math.PI / 2;
    clutterGroup.add(stopper1);

    const stopper2 = createKundenstopper('KUCHEN', '#7c2d12', '#fef3c7');
    stopper2.position.set(-6.0, Y, 5.5);
    stopper2.rotation.y = -Math.PI / 2;
    clutterGroup.add(stopper2);

    const zk1 = createZeitungskasten();
    zk1.position.set(-7.5, Y, 5.8);
    clutterGroup.add(zk1);

    const zk2 = createZeitungskasten();
    zk2.position.set(-7.0, Y, 5.8);
    clutterGroup.add(zk2);

    [-14, 0, 18].forEach((x) => {
      const bin = createMuellereimer();
      bin.position.set(x, Y, 2.05);
      clutterGroup.add(bin);
    });

    [-18, -12, -6, 0, 6, 12, 18].forEach((x) => {
      const poller = createPoller();
      poller.position.set(x, Y, 2.05);
      clutterGroup.add(poller);
    });

    [-1.5, 0, 1.5].forEach((dx) => {
      const rack = createFahrradbuegel();
      rack.position.set(5 + dx, Y, 5.6);
      clutterGroup.add(rack);
    });

    const blumenPositions = [
      { x: -16.55, y: 1.89 },
      { x: -14.45, y: 4.74 },
      { x: -8.08,  y: 1.89 },
      { x: -6.16,  y: 4.74 },
      { x: 3.5,    y: 1.89 },
      { x: 5.6,    y: 4.74 },
      { x: 16.48,  y: 1.89 },
      { x: 18.52,  y: 4.74 }
    ];

    blumenPositions.forEach(({ x, y }) => {
      const fbox = createBlumenkasten();
      fbox.position.set(x, y, 6.3);
      clutterGroup.add(fbox);
    });

    return true;
  }
}
