import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AtmosphereModule } from './AtmosphereModule.js';
import {
  createPutzTexture,
  createRoofTileTexture,
  createStoneBaseTexture,
  createShopSignTexture,
  createStorefrontWindowTexture
} from './GermanWorldTextures.js';

const FACADE_COLORS = [
  '#d9c39b', '#c8b898', '#a8b5a2', '#d4a585',
  '#e0d3b8', '#b5a394', '#c9b896', '#d1a67a'
];

function makeRandom(seed) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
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

class GeometryBatcher {
  constructor() {
    this._buckets = new Map();
  }

  add(material, rawGeo, matrix) {
    const g = normalizeGeo(rawGeo);
    rawGeo.dispose();
    if (matrix) g.applyMatrix4(matrix);
    let list = this._buckets.get(material);
    if (!list) {
      list = [];
      this._buckets.set(material, list);
    }
    list.push(g);
  }

  addBox(material, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1)
    );
    this.add(material, geo, m);
  }

  addCyl(material, rt, rb, h, segs, x, y, z) {
    const geo = new THREE.CylinderGeometry(rt, rb, h, segs);
    const m = new THREE.Matrix4().makeTranslation(x, y, z);
    this.add(material, geo, m);
  }

  addGable(material, halfW, h, thickness, x, y, z, ry = 0) {
    const shape = new THREE.Shape();
    shape.moveTo(-halfW, 0);
    shape.lineTo(halfW, 0);
    shape.lineTo(0, h);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
    geo.translate(0, 0, -thickness / 2);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)),
      new THREE.Vector3(1, 1, 1)
    );
    this.add(material, geo, m);
  }

  flushInto(parent) {
    const merge =
      BufferGeometryUtils.mergeGeometries ||
      BufferGeometryUtils.mergeBufferGeometries;

    for (const [mat, geos] of this._buckets.entries()) {
      if (!geos.length) continue;
      let merged = null;
      try {
        merged = merge(geos, false);
      } catch {
        merged = null;
      }
      if (merged) {
        geos.forEach((g) => g.dispose());
        parent.add(new THREE.Mesh(merged, mat));
      } else {
        geos.forEach((g) => parent.add(new THREE.Mesh(g, mat)));
      }
    }
    this._buckets.clear();
  }
}

function createSharedMaterials(texturesSink) {
  const track = (t) => {
    if (t && Array.isArray(texturesSink)) texturesSink.push(t);
    return t;
  };

  const roofTex = track(createRoofTileTexture(6, 3));
  const baseTex = track(createStoneBaseTexture(4, 1));

  const putzMats = FACADE_COLORS.map((hex) => {
    const tex = track(createPutzTexture(hex, 3, 3));
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.9,
      metalness: 0.02
    });
  });

  return {
    putzMats,
    base: new THREE.MeshStandardMaterial({ map: baseTex, roughness: 0.9, metalness: 0.03 }),
    roof: new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.84, metalness: 0.04 }),
    trim: new THREE.MeshStandardMaterial({ color: '#f0ece4', roughness: 0.65 }),
    frame: new THREE.MeshStandardMaterial({ color: '#fafafa', roughness: 0.45 }),
    sill: new THREE.MeshStandardMaterial({ color: '#e5e0d6', roughness: 0.68 }),
    railing: new THREE.MeshStandardMaterial({ color: '#2c3140', roughness: 0.45, metalness: 0.35 }),
    chimney: new THREE.MeshStandardMaterial({ color: '#7c4a32', roughness: 0.92 }),
    cap: new THREE.MeshStandardMaterial({ color: '#4b5563', roughness: 0.55, metalness: 0.3 }),
    balcFloor: new THREE.MeshStandardMaterial({ color: '#cfc9be', roughness: 0.78 }),
    darkGlass: new THREE.MeshStandardMaterial({ color: '#1b2838', roughness: 0.14, metalness: 0.22 }),
    litGlass: new THREE.MeshStandardMaterial({
      color: '#fef3c7',
      emissive: '#f59e0b',
      emissiveIntensity: 0.85,
      roughness: 0.15
    }),
    shopFrame: new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.3 }),
    awnRed: new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.82 }),
    awnGreen: new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.82 }),
    awnBlue: new THREE.MeshStandardMaterial({ color: '#1e40af', roughness: 0.82 }),
    awnAmber: new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.82 })
  };
}

function addAltbauToBatcher(batcher, mats, {
  cx, cz,
  width, height, depth,
  facingSign,
  litWindows,
  seed,
  colorIndex,
  hasBalcony = false,
  hasDormer = true,
  shop = null,
  skipGroundRange = null
}) {
  const rng = makeRandom(seed);
  const facadeMat = mats.putzMats[colorIndex % mats.putzMats.length];
  const baseH = 1.3;
  const bodyH = height - baseH;

  batcher.addBox(mats.base, width + 0.08, baseH, depth + 0.08, cx, baseH / 2, cz);
  batcher.addBox(facadeMat, width, bodyH, depth, cx, baseH + bodyH / 2, cz);

  const floorH = 2.85;
  const floorCount = Math.max(2, Math.floor((bodyH - 0.4) / floorH));
  for (let i = 1; i < floorCount; i++) {
    batcher.addBox(mats.trim, width + 0.14, 0.09, depth + 0.14, cx, baseH + i * floorH - 0.02, cz);
  }
  batcher.addBox(mats.trim, width + 0.24, 0.16, depth + 0.24, cx, height, cz);

  const winW = 1.0;
  const winH = 1.55;
  const cols = Math.max(2, Math.floor(width / 2.3));
  const winZ = cz + facingSign * (depth / 2 + 0.015);

  for (let r = 0; r < floorCount; r++) {
    for (let c = 0; c < cols; c++) {
      const localX = -width / 2 + (width / (cols + 1)) * (c + 1);
      const wx = cx + localX;
      const wy = baseH + 0.6 + r * floorH + winH / 2;
      if (wy + winH / 2 > height - 0.3) continue;

      // Skip ground-floor windows where a storefront, Bäckerei, or Building 14 entrance sits
      if (r === 0) {
        if (shop) {
          const shopCenterX = shop.x ?? cx;
          if (Math.abs(wx - shopCenterX) < shop.w / 2 + 0.8) continue;
        }
        if (skipGroundRange && wx >= skipGroundRange[0] && wx <= skipGroundRange[1]) {
          continue;
        }
      }

      const isLit = litWindows && rng() > 0.38;
      const gMat = isLit ? mats.litGlass : mats.darkGlass;

      batcher.addBox(mats.frame, winW + 0.16, winH + 0.16, 0.12, wx, wy, winZ);
      batcher.addBox(gMat, winW, winH, 0.14, wx, wy, winZ + facingSign * 0.025);
      batcher.addBox(mats.frame, 0.06, winH, 0.06, wx, wy, winZ + facingSign * 0.04);
      batcher.addBox(mats.frame, winW, 0.06, 0.06, wx, wy + winH * 0.15, winZ + facingSign * 0.04);
      batcher.addBox(mats.sill, winW + 0.32, 0.1, 0.18, wx, wy - winH / 2 - 0.06, winZ + facingSign * 0.045);
      batcher.addBox(mats.trim, winW + 0.28, 0.14, 0.1, wx, wy + winH / 2 + 0.1, winZ + facingSign * 0.05);
    }
  }

  const roofH = 2.8;
  const roofBaseY = height + 0.08;
  const halfDepth = depth / 2 + 0.35;
  const slopeAngle = Math.atan2(roofH, halfDepth);
  const slopeLen = Math.hypot(roofH, halfDepth);
  const roofW = width + 0.6;

  [-1, 1].forEach((side) => {
    batcher.addBox(
      mats.roof,
      roofW, 0.14, slopeLen,
      cx, roofBaseY + roofH / 2, cz + side * (halfDepth / 2),
      side * slopeAngle, 0, 0
    );
  });
  batcher.addBox(mats.roof, roofW + 0.1, 0.18, 0.26, cx, roofBaseY + roofH + 0.02, cz);

  [-1, 1].forEach((side) => {
    batcher.addGable(
      facadeMat,
      halfDepth, roofH, 0.1,
      cx + side * (width / 2 - 0.02), roofBaseY, cz,
      Math.PI / 2
    );
  });

  if (hasDormer) {
    const dormerCount = width > 9 ? 2 : 1;
    for (let d = 0; d < dormerCount; d++) {
      const dx = cx + (dormerCount === 1 ? 0 : d === 0 ? -width * 0.22 : width * 0.22);
      const dW = 1.0, dH = 1.0, dD = 0.78;
      const dormerY = roofBaseY + roofH * 0.34;
      const dormerZ = cz + facingSign * (halfDepth * 0.5);
      const dLit = litWindows && rng() > 0.5;

      batcher.addBox(facadeMat, dW, dH, dD, dx, dormerY, dormerZ);
      batcher.addBox(mats.frame, 0.82, 0.86, 0.06, dx, dormerY, dormerZ + facingSign * (dD / 2 + 0.008));
      batcher.addBox(dLit ? mats.litGlass : mats.darkGlass, 0.68, 0.72, 0.08, dx, dormerY, dormerZ + facingSign * (dD / 2 + 0.02));
      batcher.addGable(mats.roof, dW / 2 + 0.12, 0.55, dD + 0.14, dx, dormerY + dH / 2, dormerZ, 0);
    }
  }

  const chimX = cx + width * 0.26;
  const chimY = height + roofH * 0.82;
  batcher.addBox(mats.chimney, 0.55, 1.5, 0.55, chimX, chimY, cz);
  batcher.addBox(mats.cap, 0.66, 0.1, 0.66, chimX, chimY + 0.78, cz);
  batcher.addCyl(mats.cap, 0.055, 0.055, height, 8, cx + width / 2 - 0.14, height / 2, cz + facingSign * (depth / 2 + 0.09));

  if (hasBalcony) {
    const balcY = baseH + floorH + 0.35;
    const balcW = 2.2, balcD = 0.95;
    const balcX = cx - width / 2 + 2.6;
    const balcZ = cz + facingSign * (depth / 2 + balcD / 2);
    const balcRailZ = cz + facingSign * (depth / 2 + balcD - 0.04);

    batcher.addBox(mats.balcFloor, balcW, 0.1, balcD, balcX, balcY, balcZ);
    batcher.addBox(mats.railing, balcW, 0.05, 0.05, balcX, balcY + 0.92, balcRailZ);
    for (let i = 0; i <= 8; i++) {
      batcher.addBox(mats.railing, 0.03, 0.92, 0.03, balcX - balcW / 2 + i * (balcW / 8), balcY + 0.46, balcRailZ);
    }
    [-1, 1].forEach((side) => {
      batcher.addBox(mats.railing, 0.05, 0.05, balcD, balcX + side * balcW / 2, balcY + 0.92, balcZ);
    });
  }
}

function buildStorefrontSignage(parent, batcher, mats, texturesSink, shop) {
  const { x, z, w, facingSign, title, subtitle, bg, fg, accent, awning, type } = shop;
  const frontZ = z + facingSign * 0.08;

  // Batched dark steel surround
  batcher.addBox(mats.shopFrame, w + 0.26, 2.38, 0.24, x, 1.33, frontZ);

  // Detailed procedural storefront interior display + entrance door
  const winTex = createStorefrontWindowTexture(type || 'bakery');
  if (Array.isArray(texturesSink)) texturesSink.push(winTex);
  const winMat = new THREE.MeshStandardMaterial({
    map: winTex,
    emissive: '#ffedd5',
    emissiveMap: winTex,
    emissiveIntensity: 0.35,
    roughness: 0.2
  });
  const winMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.12), winMat);
  winMesh.position.set(x, 1.33, frontZ + facingSign * 0.13);
  winMesh.rotation.y = facingSign < 0 ? Math.PI : 0;
  parent.add(winMesh);

  // Sloped fabric awning
  const awnMat =
    awning === 'red' ? mats.awnRed
      : awning === 'green' ? mats.awnGreen
        : awning === 'blue' ? mats.awnBlue
          : mats.awnAmber;
  batcher.addBox(
    awnMat,
    w + 0.22, 0.1, 0.92,
    x, 2.54, frontZ + facingSign * 0.44,
    facingSign < 0 ? 0.26 : -0.26, 0, 0
  );

  // Crisp fascia shop sign
  const signTex = createShopSignTexture(title, subtitle, bg, fg, accent);
  if (Array.isArray(texturesSink)) texturesSink.push(signTex);
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w + 0.18, 0.66),
    new THREE.MeshBasicMaterial({ map: signTex })
  );
  signMesh.position.set(x, 3.06, frontZ + facingSign * 0.16);
  signMesh.rotation.y = facingSign < 0 ? Math.PI : 0;
  parent.add(signMesh);
}

export function createAltbauBuilding(opts) {
  const g = new THREE.Group();
  const mats = createSharedMaterials(null);
  const batcher = new GeometryBatcher();
  addAltbauToBatcher(batcher, mats, { ...opts, cx: 0, cz: 0 });
  batcher.flushInto(g);
  return g;
}

export function buildGermanStreetBuildingsV2(
  streetGroup,
  litWindows = true,
  texturesSink = null,
  { autoAttachAtmosphere = true } = {}
) {
  if (!streetGroup) return;

  const mats = createSharedMaterials(texturesSink);
  const batcher = new GeometryBatcher();
  const buildingsGroup = new THREE.Group();
  buildingsGroup.name = 'german-buildings-v2';
  streetGroup.add(buildingsGroup);

  // Extended near-side row (-56.8 to +49.6) so street never ends abruptly
  const nearSpecs = [
    { x: -56.8, z: 9.5, w: 10.6, h: 10.8, balcony: false },
    { x: -46.4, z: 9.5, w: 10.6, h: 10.2, balcony: true  },
    { x: -35.8, z: 9.5, w: 10.6, h: 11.0, balcony: false },
    { x: -26.0, z: 9.5, w: 9.0,  h: 10.5, balcony: false, shop: { x: -25.5, w: 4.6, type: 'spaeti',   title: 'SPÄTI & KIOSK', subtitle: 'Getränke • Snacks • 24h', bg: '#1e3a8a', fg: '#ffffff', accent: '#facc15', awning: 'blue' } },
    { x: -15.5, z: 9.5, w: 10.5, h: 11.2, balcony: true,  skipGroundRange: [-17.8, -13.6] }, // Haus Nr. 14 door + mailboxes
    { x: -5.2,  z: 9.5, w: 9.6,  h: 10.2, balcony: true,  skipGroundRange: [-8.0, -2.2] },   // Bäckerei Müller (built in street scene)
    { x: 6.5,   z: 9.5, w: 10.5, h: 11.0, balcony: false, shop: { x: 7.5,   w: 3.4, type: 'apotheke', title: 'APOTHEKE',      subtitle: 'Gesundheit & Pflege',    bg: '#f8fafc', fg: '#dc2626', accent: '#16a34a', awning: 'green' } },
    { x: 17.5,  z: 9.5, w: 10.2, h: 10.4, balcony: true,  shop: { x: 19.2,  w: 4.0, type: 'doener',   title: 'DÖNER & IMBISS', subtitle: 'Frisch & Halal',        bg: '#7f1d1d', fg: '#fef08a', accent: '#f97316', awning: 'red' } },
    { x: 28.5,  z: 9.5, w: 10.5, h: 11.2, balcony: false },
    { x: 39.0,  z: 9.5, w: 10.6, h: 10.6, balcony: true  },
    { x: 49.6,  z: 9.5, w: 10.8, h: 11.0, balcony: false }
  ];

  nearSpecs.forEach((spec, i) => {
    const shopCfg = spec.shop ? { ...spec.shop, z: spec.z - 3.1, facingSign: -1 } : null;
    addAltbauToBatcher(batcher, mats, {
      cx: spec.x, cz: spec.z,
      width: spec.w, height: spec.h, depth: 6.2,
      facingSign: -1, litWindows,
      seed: 100 + i * 37, colorIndex: i,
      hasBalcony: spec.balcony, hasDormer: true,
      shop: shopCfg,
      skipGroundRange: spec.skipGroundRange || null
    });
    if (shopCfg) {
      buildStorefrontSignage(buildingsGroup, batcher, mats, texturesSink, shopCfg);
    }
  });

  // Extended far-side row (-50.4 to +51.6, front facade at z = -10.7)
  const farShopsByX = {
    '-19.8': { w: 5.2, type: 'sparkasse', title: 'SPARKASSE',     subtitle: 'Geldautomat • Finanzgruppe', bg: '#dc2626', fg: '#ffffff', accent: '#f8fafc', awning: 'red' },
    '0.6':   { w: 4.8, type: 'cafe',      title: 'CAFÉ AM MARKT', subtitle: 'Espresso • Kuchen',          bg: '#451a03', fg: '#fef3c7', accent: '#f59e0b', awning: 'amber' },
    '10.8':  { w: 5.4, type: 'edeka',     title: 'EDEKA MARKT',   subtitle: 'Wir lieben Lebensmittel',    bg: '#1e3a8a', fg: '#facc15', accent: '#fde047', awning: 'blue' }
  };

  for (let i = -2; i <= 8; i++) {
    const x = Math.round((-30 + i * 10.2) * 10) / 10;
    const key = String(x);
    const shopDef = farShopsByX[key] || null;
    const shopCfg = shopDef ? { ...shopDef, x, z: -13.8 + 3.1, facingSign: 1 } : null;

    addAltbauToBatcher(batcher, mats, {
      cx: x, cz: -13.8,
      width: 9.8, height: 9.8 + (Math.abs(i + 2) % 3) * 1.4, depth: 6.2,
      facingSign: 1, litWindows,
      seed: 200 + (i + 3) * 53, colorIndex: Math.abs(i + 4),
      hasBalcony: Math.abs(i) % 2 === 0, hasDormer: true,
      shop: shopCfg
    });
    if (shopCfg) {
      buildStorefrontSignage(buildingsGroup, batcher, mats, texturesSink, shopCfg);
    }
  }

  batcher.flushInto(buildingsGroup);

  if (autoAttachAtmosphere) {
    const scene = streetGroup.parent;
    if (scene && scene.isScene) {
      try {
        AtmosphereModule.tryAttach(scene);
      } catch {
        // ignore
      }
    }
  }
}
