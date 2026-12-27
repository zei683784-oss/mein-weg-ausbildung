import * as THREE from 'three';

/* ============================================================================
 * RoomDepthAOSystem.js
 * 1. Architectural Corner Ambient Occlusion (soft shadow gradient strips along
 *    every floor-wall & ceiling-wall seam — kills the "flat plastic room" look!)
 * 2. Automatic German Grocery Packaging Upgrader for EDEKA shelves
 *    (turns plain colored shelf cubes into printed Milch, Pasta, Kaffee,
 *    Schoko, Bio-Salat & Soda packages with ZERO edits to EdekaShopScene.js!)
 * ============================================================================ */

const ROOM_BOUNDS_PRESETS = {
  shop:   { minX: -6.2, maxX: 6.2, minZ: -6.8, maxZ: 5.8, height: 3.35 },
  office: { minX: -6.5, maxX: 6.5, minZ: -7.5, maxZ: 6.0, height: 3.25 }
};

const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _pos = new THREE.Vector3();

/* ---------------- Corner AO Gradient Texture ---------------- */

function createCornerAOTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');

  // Subtle soft contact shadow right at the wall seam (y=0), fading smoothly to transparent
  const grad = g.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0.0,  'rgba(20, 24, 34, 0.24)');
  grad.addColorStop(0.32, 'rgba(20, 24, 34, 0.11)');
  grad.addColorStop(0.7,  'rgba(20, 24, 34, 0.03)');
  grad.addColorStop(1.0,  'rgba(20, 24, 34, 0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Auto-detects floor plane bounds for scenes like the apartment without hardcoding.
 */
function detectInteriorBounds(scene) {
  let bestArea = 0;
  let found = null;

  scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    obj.updateWorldMatrix(true, false);
    _box.setFromObject(obj);
    _box.getSize(_size);
    // Horizontal floor surface near y=0
    if (_size.y < 0.16 && Math.abs(_box.max.y) < 0.18 && _size.x > 3.5 && _size.z > 3.5) {
      const area = _size.x * _size.z;
      if (area > bestArea && area < 90) {
        bestArea = area;
        found = {
          minX: _box.min.x,
          maxX: _box.max.x,
          minZ: _box.min.z,
          maxZ: _box.max.z,
          height: 2.75
        };
      }
    }
  });

  return found || { minX: -3.45, maxX: 3.45, minZ: -3.45, maxZ: 3.55, height: 2.75 };
}

function buildPerimeterAO(scene, bounds) {
  const group = new THREE.Group();
  group.name = 'azubi-corner-ao-group';

  const tex = createCornerAOTexture();
  const floorMat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.38,
    depthWrite: false
  });
  const ceilMat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.26,
    depthWrite: false
  });

  const geos = [];
  const W = bounds.maxX - bounds.minX;
  const D = bounds.maxZ - bounds.minZ;
  const cx = (bounds.minX + bounds.maxX) * 0.5;
  const cz = (bounds.minZ + bounds.maxZ) * 0.5;
  const stripDepth = 0.30;

  const addFloorStrip = (len, x, z, rotY) => {
    const geo = new THREE.PlaneGeometry(len, stripDepth);
    geos.push(geo);
    const m = new THREE.Mesh(geo, floorMat);
    m.rotation.order = 'YXZ';
    m.rotation.y = rotY;
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.006, z);
    m.renderOrder = 1;
    group.add(m);
  };

  const addCeilStrip = (len, x, z, rotY) => {
    const geo = new THREE.PlaneGeometry(len, stripDepth * 0.82);
    geos.push(geo);
    const m = new THREE.Mesh(geo, ceilMat);
    m.rotation.order = 'YXZ';
    m.rotation.y = rotY;
    m.rotation.x = Math.PI / 2;
    m.position.set(x, bounds.height - 0.008, z);
    m.renderOrder = 1;
    group.add(m);
  };

  // North wall (minZ), South wall (maxZ), West wall (minX), East wall (maxX)
  addFloorStrip(W, cx, bounds.minZ + stripDepth * 0.5, 0);
  addFloorStrip(W, cx, bounds.maxZ - stripDepth * 0.5, Math.PI);
  addFloorStrip(D, bounds.minX + stripDepth * 0.5, cz, Math.PI / 2);
  addFloorStrip(D, bounds.maxX - stripDepth * 0.5, cz, -Math.PI / 2);

  addCeilStrip(W, cx, bounds.minZ + stripDepth * 0.41, Math.PI);
  addCeilStrip(W, cx, bounds.maxZ - stripDepth * 0.41, 0);
  addCeilStrip(D, bounds.minX + stripDepth * 0.41, cz, -Math.PI / 2);
  addCeilStrip(D, bounds.maxX - stripDepth * 0.41, cz, Math.PI / 2);

  scene.add(group);

  return () => {
    group.parent?.remove(group);
    geos.forEach((g) => g.dispose());
    floorMat.dispose();
    ceilMat.dispose();
    tex.dispose();
  };
}

/* ---------------- Procedural German Supermarket Packaging Labels ---------------- */

function makePackageTex({ bg, band, accent, title, sub, badge }) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');

  // Base cardboard/carton tone
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 256);

  // Subtle paper highlight & seam shading
  const shade = g.createLinearGradient(0, 0, 256, 0);
  shade.addColorStop(0, 'rgba(0,0,0,0.14)');
  shade.addColorStop(0.15, 'rgba(255,255,255,0.08)');
  shade.addColorStop(0.85, 'rgba(255,255,255,0.04)');
  shade.addColorStop(1, 'rgba(0,0,0,0.16)');
  g.fillStyle = shade;
  g.fillRect(0, 0, 256, 256);

  // Top brand band
  g.fillStyle = band;
  g.fillRect(0, 16, 256, 62);

  // Accent stripe
  g.fillStyle = accent;
  g.fillRect(0, 78, 256, 12);

  // Brand title
  g.fillStyle = '#ffffff';
  g.font = 'bold 34px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(title, 128, 48);

  // Subtitle
  g.fillStyle = '#0f172a';
  g.fillRect(28, 114, 200, 48);
  g.fillStyle = '#f8fafc';
  g.font = 'bold 21px sans-serif';
  g.fillText(sub, 128, 139);

  // German weight / Nutri-Score style badge + mini barcode
  g.fillStyle = accent;
  g.fillRect(26, 184, 86, 40);
  g.fillStyle = '#0f172a';
  g.font = 'bold 20px sans-serif';
  g.fillText(badge, 69, 205);

  g.fillStyle = '#ffffff';
  g.fillRect(132, 184, 98, 40);
  g.fillStyle = '#0f172a';
  for (let bx = 140; bx < 222; bx += 6) {
    g.fillRect(bx, 190, bx % 12 === 0 ? 3 : 1.5, 28);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBottleWrapTex({ bg, band, title, badge }) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');

  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = band;
  g.fillRect(0, 30, 256, 68);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 26, 256, 4);
  g.fillRect(0, 98, 256, 4);

  g.fillStyle = '#ffffff';
  g.font = 'bold 28px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(title, 128, 56);
  g.fillStyle = '#fef08a';
  g.font = 'bold 16px sans-serif';
  g.fillText(badge, 128, 82);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function upgradeEdekaPackages(scene) {
  const createdTextures = [];
  const createdMaterials = [];
  const originalMats = [];

  const mkBoxMat = (spec, rough = 0.5) => {
    const tex = makePackageTex(spec);
    createdTextures.push(tex);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: rough, metalness: 0.04 });
    createdMaterials.push(mat);
    return mat;
  };

  const mkBottleMat = (spec) => {
    const tex = makeBottleWrapTex(spec);
    createdTextures.push(tex);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.22, metalness: 0.1 });
    createdMaterials.push(mat);
    return mat;
  };

  const mats = {
    milk:   mkBoxMat({ bg: '#f1f5f9', band: '#0284c7', accent: '#38bdf8', title: 'MILCH',   sub: 'FRISCH 3,5%',  badge: '1 L' }),
    bio:    mkBoxMat({ bg: '#dcfce7', band: '#15803d', accent: '#4ade80', title: 'EDEKA',   sub: 'BIO SALAT',    badge: 'BIO' }),
    pasta:  mkBoxMat({ bg: '#fef3c7', band: '#1d4ed8', accent: '#facc15', title: 'PASTA',   sub: 'SPAGHETTI',    badge: '500g' }),
    tomato: mkBoxMat({ bg: '#fee2e2', band: '#b91c1c', accent: '#f97316', title: 'SUGO',    sub: 'TOMATEN',      badge: '400g' }),
    coffee: mkBoxMat({ bg: '#451a03', band: '#78350f', accent: '#f59e0b', title: 'KAFFEE',  sub: 'CREMA GOLD',   badge: '500g' }, 0.42),
    schoko: mkBoxMat({ bg: '#4c1d95', band: '#6d28d9', accent: '#fde047', title: 'SCHOKO',  sub: 'ALPENMILCH',   badge: '100g' }, 0.36),
    water:  mkBottleMat({ bg: '#0369a1', band: '#0284c7', title: 'WASSER',  badge: 'PFAND 0,25€' }),
    cola:   mkBottleMat({ bg: '#7f1d1d', band: '#b91c1c', title: 'COLA',    badge: 'CLASSIC' }),
    limo:   mkBottleMat({ bg: '#c2410c', band: '#ea580c', title: 'ORANGE',  badge: 'VITAMIN C' }),
    sprite: mkBottleMat({ bg: '#14532d', band: '#16a34a', title: 'ZITRONE', badge: 'FRISCH' })
  };

  const colorHSL = { h: 0, s: 0, l: 0 };

  scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry || !obj.material || Array.isArray(obj.material)) return;
    if (obj.material.map || !obj.material.isMeshStandardMaterial) return;

    obj.updateWorldMatrix(true, false);
    obj.getWorldPosition(_pos);
    // Only consider items resting on supermarket shelves & produce crates
    if (_pos.y < 0.55 || _pos.y > 1.96) return;

    obj.geometry.computeBoundingBox();
    if (!obj.geometry.boundingBox) return;
    obj.geometry.boundingBox.getSize(_size);

    const gType = obj.geometry.type || '';
    obj.material.color.getHSL(colorHSL);

    // 1. Boxed grocery packages (pasta, coffee, chocolate, chilled meals, milk)
    const isSmallBox =
      (gType.includes('Box') || gType.includes('BufferGeometry')) &&
      _size.x >= 0.13 && _size.x <= 0.32 &&
      _size.y >= 0.14 && _size.y <= 0.32 &&
      _size.z >= 0.11 && _size.z <= 0.34;

    if (isSmallBox && !gType.includes('Sphere') && !gType.includes('Cylinder')) {
      let chosen = mats.pasta;
      if (colorHSL.l > 0.85) chosen = mats.milk;
      else if (colorHSL.h > 0.66 && colorHSL.h < 0.85) chosen = mats.schoko;
      else if (colorHSL.h > 0.22 && colorHSL.h < 0.45) chosen = mats.bio;
      else if (colorHSL.h < 0.05 || colorHSL.h > 0.94) chosen = mats.tomato;
      else if (colorHSL.l < 0.35) chosen = mats.coffee;

      originalMats.push({ obj, mat: obj.material });
      obj.material = chosen;
      return;
    }

    // 2. Drink bottles on the drinks gondola
    const isDrinkBottle =
      gType === 'CylinderGeometry' &&
      _size.y >= 0.2 && _size.y <= 0.3 &&
      _size.x >= 0.09 && _size.x <= 0.14;

    if (isDrinkBottle) {
      let chosen = mats.water;
      if (colorHSL.h < 0.04 || colorHSL.h > 0.94) chosen = mats.cola;
      else if (colorHSL.h >= 0.04 && colorHSL.h < 0.14) chosen = mats.limo;
      else if (colorHSL.h >= 0.25 && colorHSL.h < 0.45) chosen = mats.sprite;

      originalMats.push({ obj, mat: obj.material });
      obj.material = chosen;
    }
  });

  return () => {
    originalMats.forEach(({ obj, mat }) => {
      if (obj) obj.material = mat;
    });
    createdMaterials.forEach((m) => m.dispose());
    createdTextures.forEach((t) => t.dispose());
  };
}

/* ---------------- Main Entrypoint ---------------- */

export function attachRoomDepthAndDetails(scene, { preset = 'interior' } = {}) {
  if (!scene || preset === 'street') return { dispose() {} };

  const cleanups = [];
  try {
    const bounds = ROOM_BOUNDS_PRESETS[preset] || detectInteriorBounds(scene);
    cleanups.push(buildPerimeterAO(scene, bounds));

    if (preset === 'shop') {
      cleanups.push(upgradeEdekaPackages(scene));
    }
  } catch {
    // Non-fatal visual enhancement
  }

  return {
    dispose() {
      cleanups.forEach((fn) => {
        try { fn(); } catch { /* ignore */ }
      });
    }
  };
}
