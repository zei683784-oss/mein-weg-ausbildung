import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AtmosphereModule } from './AtmosphereModule.js';
import { loadPBRSet, loadCachedTexture } from '../core/PBRTextureLoader.js';
import { markShared, createCachedCanvasTex } from '../core/GraphicsCache.js';
import {
  createShopSignTexture,
  createStorefrontWindowTexture
} from './GermanWorldTextures.js';

/* ============================================================================
 * GermanBuildingsV2.js
 * Authentic medium-sized German city street architecture (Altbau / Gründerzeit
 * + Fachwerk accent houses):
 *  - Real CC0 1K Poly Haven PBR textures (`public/textures/arch/`):
 *      * Neutral bright stucco (`arch/plaster`) tinted into muted Altbau colors
 *      * Sandstone ashlar blocks (`arch/plinth`) for Sockel & corner quoins
 *      * Clay terracotta roof tiles (`arch/roof`) + dark slate variant sharing
 *        the same normal/roughness maps (`arch/roof_slate_diff.jpg`)
 *  - Varied 3–4 story skylines, pitched gable (`Satteldach`) & Mansard roofs
 *    (`Mansarddach`), dormers (`Gauben`), eaves, gutters, downspouts, chimneys
 *  - Recessed 3D `Sprossenfenster` with stone sills, pediments, balconies, and
 *    flower boxes (`Blumenkästen`)
 *  - 2 classic half-timbered (`Fachwerk`) accent buildings with oak beams and
 *    diagonal braces
 *  - Building Nr. 14 entrance canopy/pilasters/brass Klingelschild & projecting
 *    red German `Apotheken-A` pharmacy blade sign
 *  - Batched via `mergeGeometries` (~1 draw call per shared material across all
 *    buildings) for locked 60 FPS on mobile. All dark trims stay >= #2a2624.
 * ============================================================================ */

// Authentic muted German Altbau facade palette (multiplied over bright neutral plaster_diff.jpg)
const FACADE_COLORS = [
  '#ebe1cc', // Warm cream
  '#dfc795', // Soft ochre
  '#d9b098', // Pale terracotta
  '#bac4b2', // Muted sage
  '#cdc8bf', // Warm grey
  '#d6c4a8', // Gründerzeit sand
  '#e4d8c3', // Ivory lime
  '#c7beb4'  // Taupe stone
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
    this._pos = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this._euler = new THREE.Euler();
    this._scale = new THREE.Vector3(1, 1, 1);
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
    this._pos.set(x, y, z);
    this._euler.set(rx, ry, rz);
    this._quat.setFromEuler(this._euler);
    const m = new THREE.Matrix4().compose(this._pos, this._quat, this._scale);
    this.add(material, geo, m);
  }

  addCyl(material, rt, rb, h, segs, x, y, z, rx = 0, ry = 0, rz = 0) {
    const geo = new THREE.CylinderGeometry(rt, rb, h, segs);
    this._pos.set(x, y, z);
    this._euler.set(rx, ry, rz);
    this._quat.setFromEuler(this._euler);
    const m = new THREE.Matrix4().compose(this._pos, this._quat, this._scale);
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
    const uv = geo.attributes.uv;
    if (uv) {
      const spanX = Math.max(0.001, halfW * 2);
      const spanY = Math.max(0.001, h);
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (uv.getX(i) + halfW) / spanX, uv.getY(i) / spanY);
      }
      uv.needsUpdate = true;
    }
    this._pos.set(x, y, z);
    this._euler.set(0, ry, 0);
    this._quat.setFromEuler(this._euler);
    const m = new THREE.Matrix4().compose(this._pos, this._quat, this._scale);
    this.add(material, geo, m);
  }

  addMansardSide(material, halfBot, halfTop, h, thickness, x, y, z, ry = 0) {
    const shape = new THREE.Shape();
    shape.moveTo(-halfBot, 0);
    shape.lineTo(halfBot, 0);
    shape.lineTo(halfTop, h);
    shape.lineTo(-halfTop, h);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
    geo.translate(0, 0, -thickness / 2);
    const uv = geo.attributes.uv;
    if (uv) {
      const spanX = Math.max(0.001, halfBot * 2);
      const spanY = Math.max(0.001, h);
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (uv.getX(i) + halfBot) / spanX, uv.getY(i) / spanY);
      }
      uv.needsUpdate = true;
    }
    this._pos.set(x, y, z);
    this._euler.set(0, ry, 0);
    this._quat.setFromEuler(this._euler);
    const m = new THREE.Matrix4().compose(this._pos, this._quat, this._scale);
    this.add(material, geo, m);
  }

  flushInto(parent) {
    for (const [mat, geos] of this._buckets.entries()) {
      if (!geos.length) continue;
      let merged = null;
      try {
        merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      } catch {
        merged = null;
      }
      if (merged) {
        if (merged !== geos[0]) geos.forEach((g) => g.dispose());
        const mesh = new THREE.Mesh(merged, mat);
        mesh.frustumCulled = true;
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        parent.add(mesh);
      } else {
        geos.forEach((g) => {
          const mesh = new THREE.Mesh(g, mat);
          mesh.frustumCulled = true;
          mesh.receiveShadow = true;
          parent.add(mesh);
        });
      }
    }
    this._buckets.clear();
  }
}

let _sharedArchMats = null;

function getSharedArchMaterials() {
  if (_sharedArchMats) return _sharedArchMats;

  // Real CC0 1K Poly Haven PBR sets via cached PBRTextureLoader (SRGB diff, linear nor/rough, _sharedCache = true)
  const plasterSet = loadPBRSet('arch/plaster', { repeatX: 2.2, repeatY: 2.2, anisotropy: 4 });
  const plinthSet = loadPBRSet('arch/plinth', { repeatX: 3.5, repeatY: 0.9, anisotropy: 4 });
  const roofClaySet = loadPBRSet('arch/roof', { repeatX: 4.0, repeatY: 2.2, anisotropy: 4 });
  const slateDiff = loadCachedTexture('arch/roof_slate_diff.webp', { srgb: true, repeatX: 4.0, repeatY: 2.2, anisotropy: 4 });

  const mkMat = (opts) => markShared(new THREE.MeshStandardMaterial(opts));

  const putzMats = FACADE_COLORS.map((hex) => mkMat({
    color: hex,
    map: plasterSet.map,
    normalMap: plasterSet.normalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughnessMap: plasterSet.roughnessMap,
    roughness: 0.96,
    metalness: 0.02,
    envMapIntensity: 0.38
  }));

  // Striped awning CanvasTexture helper (cached shared)
  const mkAwning = (key, c1, c2) => {
    const tex = createCachedCanvasTex(key, 128, 64, (ctx, w, h) => {
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 === 0 ? c1 : c2;
        ctx.fillRect(i * (w / 8), 0, w / 8, h);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.fillRect(0, h - 8, w, 8);
    }, { isColor: true, anisotropy: 2 });
    return mkMat({ map: tex, roughness: 0.86, metalness: 0.02, envMapIntensity: 0.25 });
  };

  // Classic German Apotheken-A blade sign texture
  const apothekeATex = createCachedCanvasTex('apotheke-red-a', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = '#dc2626';
    ctx.font = 'bold 92px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('A', w / 2, h / 2 + 6);
    // Subtle white cross inside the A arch
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(w / 2 - 4, 62, 8, 22);
    ctx.fillRect(w / 2 - 11, 69, 22, 8);
  }, { isColor: true, anisotropy: 2 });

  // Brass Klingelschild / Intercom panel for Building Nr. 14
  const klingelTex = createCachedCanvasTex('klingelschild-nr14', 96, 192, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#c8a85e');
    grad.addColorStop(0.5, '#e2c97e');
    grad.addColorStop(1, '#a88743');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#6b5324';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    // Speaker grille dots
    ctx.fillStyle = '#4a3a18';
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 6; c++) {
        ctx.fillRect(18 + c * 10, 18 + r * 8, 4, 4);
      }
    }
    // 6 apartment bell buttons + white nameplates
    for (let i = 0; i < 6; i++) {
      const y = 70 + i * 19;
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(12, y, 52, 13);
      ctx.fillStyle = '#334155';
      ctx.fillRect(16, y + 5, 34, 3);
      ctx.fillStyle = '#3b3324';
      ctx.beginPath();
      ctx.arc(74, y + 6.5, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }, { isColor: true, anisotropy: 2 });

  _sharedArchMats = {
    putzMats,
    base: mkMat({
      color: '#e5ddd0',
      map: plinthSet.map,
      normalMap: plinthSet.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: plinthSet.roughnessMap,
      roughness: 0.96,
      metalness: 0.02,
      envMapIntensity: 0.32
    }),
    roofClay: mkMat({
      map: roofClaySet.map,
      normalMap: roofClaySet.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: roofClaySet.roughnessMap,
      roughness: 0.92,
      metalness: 0.03,
      envMapIntensity: 0.40
    }),
    roofSlate: mkMat({
      map: slateDiff,
      normalMap: roofClaySet.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: roofClaySet.roughnessMap,
      roughness: 0.86,
      metalness: 0.08,
      envMapIntensity: 0.52
    }),
    // Dark trims kept strictly >= #2a2624 so nothing crushes pure black
    timber: mkMat({ color: '#4c382a', roughness: 0.86, metalness: 0.03 }),
    trim: mkMat({ color: '#f1ece2', roughness: 0.68, metalness: 0.02 }),
    frame: mkMat({ color: '#f8f6f2', roughness: 0.46, metalness: 0.02 }),
    sill: mkMat({ color: '#dfd8ca', roughness: 0.72, metalness: 0.02 }),
    recess: mkMat({ color: '#33302d', roughness: 0.95, metalness: 0.0 }),
    gutter: mkMat({ color: '#4c525c', roughness: 0.48, metalness: 0.42, envMapIntensity: 0.60 }),
    railing: mkMat({ color: '#343840', roughness: 0.46, metalness: 0.40, envMapIntensity: 0.55 }),
    chimney: mkMat({ color: '#8f523a', roughness: 0.92, metalness: 0.02 }),
    cap: mkMat({ color: '#555b66', roughness: 0.56, metalness: 0.30 }),
    balcFloor: mkMat({ color: '#cfc7b9', roughness: 0.80 }),
    flowerBox: mkMat({ color: '#5b4232', roughness: 0.86 }),
    foliage: mkMat({ color: '#3c6e37', roughness: 0.88 }),
    geraniumRed: mkMat({ color: '#c8323c', roughness: 0.78 }),
    geraniumPink: mkMat({ color: '#d96b82', roughness: 0.78 }),
    darkGlass: mkMat({
      color: '#283c52',
      roughness: 0.14,
      metalness: 0.35,
      envMapIntensity: 0.85
    }),
    litGlass: mkMat({
      color: '#fff1cc',
      emissive: '#f59e0b',
      emissiveIntensity: 0.85,
      roughness: 0.16,
      metalness: 0.18,
      envMapIntensity: 0.65
    }),
    canopyGlass: mkMat({
      color: '#b8d8e8',
      roughness: 0.12,
      metalness: 0.25,
      transparent: true,
      opacity: 0.62,
      envMapIntensity: 0.82
    }),
    shopFrame: mkMat({ color: '#30343c', roughness: 0.48, metalness: 0.28 }),
    apothekeA: mkMat({
      map: apothekeATex,
      emissive: '#fff5f5',
      emissiveMap: apothekeATex,
      emissiveIntensity: 0.42,
      roughness: 0.3
    }),
    klingel: mkMat({ map: klingelTex, roughness: 0.35, metalness: 0.55, envMapIntensity: 0.70 }),
    awnRed: mkAwning('awn-red-stripe', '#a32020', '#f7efe1'),
    awnGreen: mkAwning('awn-green-stripe', '#1d6f3d', '#f5f2e9'),
    awnBlue: mkAwning('awn-blue-stripe', '#1f4488', '#f2f5fa'),
    awnAmber: mkAwning('awn-amber-stripe', '#9a4d12', '#f9eed9')
  };
  return _sharedArchMats;
}

function addSprossenWindow(batcher, mats, { wx, wy, winZ, winW, winH, facingSign, isLit, hasFlowerBox, hasPediment }) {
  const gMat = isLit ? mats.litGlass : mats.darkGlass;

  // Recessed shadow reveal opening
  batcher.addBox(mats.recess, winW + 0.12, winH + 0.12, 0.10, wx, wy, winZ + facingSign * 0.005);
  // Reflective glass pane set back inside the reveal
  batcher.addBox(gMat, winW - 0.04, winH - 0.04, 0.06, wx, wy, winZ + facingSign * 0.025);

  // Crisp white exterior outer frame (`Sprossenfenster` surround)
  const ft = 0.07;
  batcher.addBox(mats.frame, winW + 0.18, ft, 0.14, wx, wy + winH / 2 + ft / 2 - 0.02, winZ + facingSign * 0.045);
  batcher.addBox(mats.frame, winW + 0.18, ft, 0.14, wx, wy - winH / 2 - ft / 2 + 0.02, winZ + facingSign * 0.045);
  batcher.addBox(mats.frame, ft, winH + 0.04, 0.14, wx - winW / 2 - ft / 2 + 0.02, wy, winZ + facingSign * 0.045);
  batcher.addBox(mats.frame, ft, winH + 0.04, 0.14, wx + winW / 2 + ft / 2 - 0.02, wy, winZ + facingSign * 0.045);

  // Divided German window mullions (central post + upper transom Kämpfer + delicate crossbars)
  batcher.addBox(mats.frame, 0.055, winH, 0.05, wx, wy, winZ + facingSign * 0.055);
  batcher.addBox(mats.frame, winW, 0.055, 0.05, wx, wy + winH * 0.16, winZ + facingSign * 0.055);
  batcher.addBox(mats.frame, winW, 0.028, 0.04, wx, wy - winH * 0.18, winZ + facingSign * 0.052);

  // Exterior sandstone window sill (`Fensterbank`)
  batcher.addBox(mats.sill, winW + 0.34, 0.11, 0.22, wx, wy - winH / 2 - 0.06, winZ + facingSign * 0.075);

  // Subtle Gründerzeit upper lintel/pediment (`Verdachung`)
  if (hasPediment) {
    batcher.addBox(mats.trim, winW + 0.30, 0.12, 0.14, wx, wy + winH / 2 + 0.11, winZ + facingSign * 0.065);
    batcher.addBox(mats.sill, winW + 0.38, 0.07, 0.18, wx, wy + winH / 2 + 0.18, winZ + facingSign * 0.08);
  }

  // Optional window flower box (`Blumenkasten`) with lush geranium accents
  if (hasFlowerBox) {
    const by = wy - winH / 2 + 0.06;
    const bz = winZ + facingSign * 0.16;
    batcher.addBox(mats.flowerBox, winW * 0.88, 0.14, 0.16, wx, by, bz);
    batcher.addBox(mats.foliage, winW * 0.82, 0.11, 0.14, wx, by + 0.10, bz);
    const flMat = ((Math.round(wx * 3 + wy)) % 2 === 0) ? mats.geraniumRed : mats.geraniumPink;
    batcher.addBox(flMat, 0.12, 0.09, 0.12, wx - 0.22, by + 0.16, bz + facingSign * 0.02);
    batcher.addBox(flMat, 0.13, 0.08, 0.12, wx + 0.02, by + 0.17, bz + facingSign * 0.01);
    batcher.addBox(flMat, 0.11, 0.09, 0.11, wx + 0.24, by + 0.15, bz + facingSign * 0.02);
  }
}

function addFachwerkTimber(batcher, mats, { cx, cz, width, depth, facingSign, startY, endY, cols, baseH, floorH, floorCount, winW, winH }) {
  const faceZ = cz + facingSign * (depth / 2 + 0.085);
  const beamT = 0.13;
  const beamD = 0.085;
  const h = endY - startY;
  const bayW = width / (cols + 1);
  const firstUpperFloor = 1;

  // Horizontal oak wall-plate & floor-level sill beams (`Rähm` / `Schwelle`)
  for (let r = firstUpperFloor; r < floorCount; r++) {
    const floorBeamY = baseH + r * floorH;
    if (floorBeamY >= startY - 0.12 && floorBeamY <= endY + 0.05) {
      batcher.addBox(mats.timber, width + 0.16, beamT, beamD, cx, floorBeamY, faceZ);
    }
    // Lower breast beam (`Brüstungsriegel`) placed cleanly BELOW the window sill
    const winBottom = baseH + 0.56 + r * floorH;
    const riegelY = winBottom - 0.14;
    if (riegelY > startY + 0.10 && riegelY < endY - 0.10) {
      batcher.addBox(mats.timber, width + 0.10, beamT * 0.72, beamD * 0.92, cx, riegelY, faceZ);
    }
    // Upper lintel beam (`Sturzriegel`) cleanly ABOVE window top
    const winTop = winBottom + winH;
    const topRiegelY = winTop + 0.12;
    if (topRiegelY > startY + 0.2 && topRiegelY < endY - 0.12) {
      batcher.addBox(mats.timber, width + 0.10, beamT * 0.68, beamD * 0.9, cx, topRiegelY, faceZ);
    }
  }
  // Top eaves beam (`Traufbalken`)
  batcher.addBox(mats.timber, width + 0.16, beamT, beamD, cx, endY, faceZ);

  // Outer corner posts
  [-1, 1].forEach((side) => {
    const px = cx + side * (width / 2 - 0.02);
    batcher.addBox(mats.timber, beamT * 1.15, h + 0.12, beamD, px, startY + h / 2, faceZ);
  });

  // Inner vertical posts placed at exact midpoints BETWEEN windows (never intersecting glazing!)
  for (let c = 0; c < cols - 1; c++) {
    const wLeft = cx - width / 2 + bayW * (c + 1);
    const wRight = cx - width / 2 + bayW * (c + 2);
    const midX = (wLeft + wRight) / 2;
    batcher.addBox(mats.timber, beamT * 0.92, h + 0.08, beamD * 0.96, midX, startY + h / 2, faceZ);
  }

  // Flanking window framing posts (`Fensterständer`) on outer sides of outer windows
  const leftOuterEdge = cx - width / 2 + bayW - winW / 2 - 0.16;
  const rightOuterEdge = cx - width / 2 + bayW * cols + winW / 2 + 0.16;
  if (leftOuterEdge > cx - width / 2 + 0.25) {
    batcher.addBox(mats.timber, beamT * 0.72, h + 0.06, beamD * 0.9, leftOuterEdge, startY + h / 2, faceZ);
  }
  if (rightOuterEdge < cx + width / 2 - 0.25) {
    batcher.addBox(mats.timber, beamT * 0.72, h + 0.06, beamD * 0.9, rightOuterEdge, startY + h / 2, faceZ);
  }

  // Classic German diagonal braces (`Streben`) in outer corner piers + `Andreaskreuz` under window sills
  for (let r = firstUpperFloor; r < floorCount; r++) {
    const floorBeamY = Math.max(startY, baseH + r * floorH);
    const winBottom = baseH + 0.56 + r * floorH;
    const winTop = winBottom + winH;
    const topY = Math.min(endY, baseH + (r + 1) * floorH);
    const bandH = topY - floorBeamY;
    if (bandH < 0.8) continue;

    // Outer pier diagonal corner braces (clear of outer windows!)
    const pierLeftW = leftOuterEdge - (cx - width / 2 + 0.04);
    if (pierLeftW > 0.32) {
      const lx = (cx - width / 2 + 0.04 + leftOuterEdge) / 2;
      batcher.addBox(mats.timber, beamT * 0.65, Math.hypot(pierLeftW, bandH * 0.82), beamD * 0.82, lx, floorBeamY + bandH * 0.5, faceZ, 0, 0, -Math.atan2(pierLeftW, bandH * 0.82));
      const rx = (cx + width / 2 - 0.04 + rightOuterEdge) / 2;
      batcher.addBox(mats.timber, beamT * 0.65, Math.hypot(pierLeftW, bandH * 0.82), beamD * 0.82, rx, floorBeamY + bandH * 0.5, faceZ, 0, 0, Math.atan2(pierLeftW, bandH * 0.82));
    }

    // Parapet `Andreaskreuz` (X-braces) beneath each upper window
    const riegelY = winBottom - 0.14;
    const paraH = riegelY - floorBeamY;
    if (paraH > 0.24 && winTop < endY) {
      const paraCenterY = floorBeamY + paraH / 2;
      const diagLen = Math.hypot(winW * 0.88, paraH * 0.92);
      const diagAng = Math.atan2(winW * 0.88, paraH * 0.92);
      for (let c = 0; c < cols; c++) {
        const wx = cx - width / 2 + bayW * (c + 1);
        batcher.addBox(mats.timber, beamT * 0.52, diagLen, beamD * 0.78, wx, paraCenterY, faceZ, 0, 0, diagAng);
        batcher.addBox(mats.timber, beamT * 0.52, diagLen, beamD * 0.78, wx, paraCenterY, faceZ, 0, 0, -diagAng);
      }
    }
  }
}

function addAltbauToBatcher(batcher, mats, {
  cx, cz,
  width, height, depth,
  facingSign,
  litWindows,
  seed,
  colorIndex,
  roofStyle = 'gable', // 'gable' | 'mansard'
  roofType = 'clay',   // 'clay' | 'slate'
  isFachwerk = false,
  hasBalcony = false,
  hasDormer = true,
  hasQuoins = false,
  shop = null,
  skipGroundRange = null
}) {
  const rng = makeRandom(seed);
  const facadeMat = mats.putzMats[colorIndex % mats.putzMats.length];
  const roofMat = roofType === 'slate' ? mats.roofSlate : mats.roofClay;
  const baseH = 1.45;
  const bodyH = height - baseH;
  const floorH = 2.85;
  const floorCount = Math.max(2, Math.floor((bodyH - 0.35) / floorH));

  // Ground-floor sandstone plinth (`Sockel`)
  batcher.addBox(mats.base, width + 0.08, baseH, depth + 0.08, cx, baseH / 2, cz);

  if (isFachwerk) {
    // Classic German Fachwerk: solid sandstone/stucco ground floor + slightly overhanging timbered upper stories!
    const gfH = Math.min(floorH, bodyH * 0.42);
    const upperH = bodyH - gfH;
    batcher.addBox(facadeMat, width, gfH, depth, cx, baseH + gfH / 2, cz);
    batcher.addBox(facadeMat, width + 0.10, upperH, depth + 0.16, cx, baseH + gfH + upperH / 2, cz + facingSign * 0.08);
    // Carved timber corbel moulding strip at overhang (`Vorkragung`)
    batcher.addBox(mats.timber, width + 0.24, 0.20, depth + 0.28, cx, baseH + gfH, cz + facingSign * 0.08);
  } else {
    batcher.addBox(facadeMat, width, bodyH, depth, cx, baseH + bodyH / 2, cz);
  }

  // Moulded plaster floor belt courses (`Gesimse`) & cornice (`Traufgesims`)
  for (let i = 1; i < floorCount; i++) {
    if (!isFachwerk) {
      batcher.addBox(mats.trim, width + 0.16, 0.11, depth + 0.16, cx, baseH + i * floorH - 0.02, cz);
    }
  }
  batcher.addBox(mats.trim, width + 0.28, 0.18, depth + 0.28, cx, height, cz);

  // Subtle Gründerzeit corner sandstone quoins (`Eckquaderung`)
  if (hasQuoins && !isFachwerk) {
    const quoinCount = Math.floor(bodyH / 0.62);
    const qz = cz + facingSign * (depth / 2 + 0.03);
    [-1, 1].forEach((side) => {
      const qx = cx + side * (width / 2 - 0.18);
      for (let q = 0; q < quoinCount; q++) {
        const qw = q % 2 === 0 ? 0.38 : 0.26;
        batcher.addBox(mats.base, qw, 0.42, 0.10, qx + (side * (0.18 - qw / 2)), baseH + 0.30 + q * 0.62, qz);
      }
    });
  }

  // Recessed 3D German `Sprossenfenster`
  const winW = 1.02;
  const winH = 1.56;
  const cols = Math.max(2, Math.floor(width / 2.35));
  const fwDepthOffset = isFachwerk ? 0.16 : 0;
  const winZ = cz + facingSign * (depth / 2 + fwDepthOffset + 0.015);

  if (isFachwerk) {
    addFachwerkTimber(batcher, mats, {
      cx, cz: cz + facingSign * 0.08,
      width, depth: depth + 0.08, facingSign,
      startY: baseH + Math.min(floorH, bodyH * 0.42) + 0.08,
      endY: height - 0.08,
      cols, baseH, floorH, floorCount, winW, winH
    });
  }

  for (let r = 0; r < floorCount; r++) {
    for (let c = 0; c < cols; c++) {
      const localX = -width / 2 + (width / (cols + 1)) * (c + 1);
      const wx = cx + localX;
      const wy = baseH + 0.56 + r * floorH + winH / 2;
      if (wy + winH / 2 > height - 0.26) continue;

      if (r === 0) {
        if (shop) {
          const shopCenterX = shop.x ?? cx;
          if (Math.abs(wx - shopCenterX) < shop.w / 2 + 0.85) continue;
        }
        if (skipGroundRange && wx >= skipGroundRange[0] && wx <= skipGroundRange[1]) {
          continue;
        }
      }

      const isLit = litWindows && rng() > 0.40;
      const hasFlowerBox = (r === 1 || r === 2) && (rng() > 0.58);
      addSprossenWindow(batcher, mats, {
        wx, wy,
        winZ: r === 0 ? cz + facingSign * (depth / 2 + 0.015) : winZ,
        winW, winH, facingSign, isLit,
        hasFlowerBox,
        hasPediment: !isFachwerk && r > 0
      });
    }
  }

  // Authentic German pitched roofs (`Satteldach` / `Mansarddach`) with eaves overhang
  const roofBaseY = height + 0.08;
  const wallHalfD = depth / 2 + (isFachwerk ? 0.08 : 0.01);
  const halfDepth = depth / 2 + 0.44;
  const roofW = width + 0.62;
  let roofPeakH = 3.0;

  if (roofStyle === 'mansard') {
    roofPeakH = 3.2;
    const lowerH = 2.05;
    const upperHalfD = halfDepth * 0.56;
    const lowerSlopeLen = Math.hypot(lowerH, halfDepth - upperHalfD);
    const lowerAng = Math.atan2(halfDepth - upperHalfD, lowerH);
    const midZ = (halfDepth + upperHalfD) / 2;

    [-1, 1].forEach((side) => {
      // Steep lower Mansard tile/slate face
      batcher.addBox(
        roofMat,
        roofW, 0.16, lowerSlopeLen,
        cx, roofBaseY + lowerH / 2, cz + side * midZ,
        side * (Math.PI / 2 - lowerAng), 0, 0
      );
      // Gable end fill flush with building masonry
      batcher.addMansardSide(
        facadeMat,
        wallHalfD, upperHalfD, lowerH, 0.12,
        cx + side * (width / 2 - 0.04), roofBaseY, cz,
        Math.PI / 2
      );
    });
    // Shallow upper cap
    batcher.addBox(roofMat, roofW - 0.06, 0.22, upperHalfD * 2 + 0.12, cx, roofBaseY + lowerH + 0.10, cz);
    batcher.addBox(mats.cap, roofW + 0.04, 0.10, upperHalfD * 2 + 0.16, cx, roofBaseY + lowerH + 0.22, cz);
  } else {
    roofPeakH = 2.85 + (rng() * 0.45);
    const slopeAngle = Math.atan2(roofPeakH, halfDepth);
    const slopeLen = Math.hypot(roofPeakH, halfDepth);

    [-1, 1].forEach((side) => {
      batcher.addBox(
        roofMat,
        roofW, 0.15, slopeLen,
        cx, roofBaseY + roofPeakH / 2, cz + side * (halfDepth / 2),
        side * slopeAngle, 0, 0
      );
      batcher.addGable(
        facadeMat,
        wallHalfD, roofPeakH, 0.12,
        cx + side * (width / 2 - 0.04), roofBaseY, cz,
        Math.PI / 2
      );
    });
    // Ridge cap tile (`Firstziegel`)
    batcher.addBox(mats.cap, roofW + 0.12, 0.18, 0.28, cx, roofBaseY + roofPeakH + 0.04, cz);
  }

  // Horizontal eave gutter (`Dachrinne`), collector box (`Wasserfangkasten`) & downspout (`Fallrohr`)
  const eaveZ = cz + facingSign * halfDepth;
  const pipeX = cx + width / 2 - 0.16;
  const pipeZ = cz + facingSign * (depth / 2 + fwDepthOffset + 0.11);
  batcher.addCyl(mats.gutter, 0.065, 0.065, roofW, 6, cx, roofBaseY - 0.02, eaveZ, 0, 0, Math.PI / 2);
  batcher.addBox(mats.gutter, 0.16, 0.18, 0.18, pipeX, roofBaseY - 0.12, eaveZ - facingSign * 0.04);
  batcher.addCyl(mats.gutter, 0.055, 0.055, height + 0.04, 8, pipeX, height / 2, pipeZ);
  // Subtle zinc wall collar clamps (`Rohrschellen`) along the vertical downspout
  for (let cy = 2.0; cy < height - 0.5; cy += 2.6) {
    batcher.addBox(mats.gutter, 0.14, 0.05, 0.14, pipeX, cy, pipeZ);
  }

  // Pitched-roof dormers (`Satteldach-Gauben`)
  if (hasDormer) {
    const dormerCount = width > 9.4 ? 2 : 1;
    for (let d = 0; d < dormerCount; d++) {
      const dx = cx + (dormerCount === 1 ? 0 : d === 0 ? -width * 0.23 : width * 0.23);
      const dW = 1.16;
      const dH = 1.12;
      const dD = 0.96;
      const dormerY = roofBaseY + (roofStyle === 'mansard' ? 1.05 : roofPeakH * 0.36);
      const dormerZ = cz + facingSign * (roofStyle === 'mansard' ? halfDepth * 0.72 : halfDepth * 0.50);
      const dLit = litWindows && rng() > 0.45;

      batcher.addBox(facadeMat, dW, dH, dD, dx, dormerY, dormerZ);
      batcher.addBox(mats.frame, 0.88, 0.88, 0.08, dx, dormerY, dormerZ + facingSign * (dD / 2 + 0.01));
      batcher.addBox(dLit ? mats.litGlass : mats.darkGlass, 0.72, 0.72, 0.09, dx, dormerY, dormerZ + facingSign * (dD / 2 + 0.02));
      batcher.addBox(mats.frame, 0.04, 0.72, 0.06, dx, dormerY, dormerZ + facingSign * (dD / 2 + 0.05));
      batcher.addBox(mats.sill, 1.00, 0.07, 0.16, dx, dormerY - 0.46, dormerZ + facingSign * (dD / 2 + 0.05));

      // Plaster gable triangle + two thin overhanging pitched roof slopes
      const dRoofH = 0.52;
      const dSlopeW = Math.hypot(dW / 2 + 0.18, dRoofH);
      const dSlopeAng = Math.atan2(dRoofH, dW / 2 + 0.18);
      batcher.addGable(facadeMat, dW / 2, dRoofH, dD, dx, dormerY + dH / 2, dormerZ, 0);
      [-1, 1].forEach((side) => {
        batcher.addBox(
          roofMat,
          dSlopeW, 0.08, dD + 0.24,
          dx + side * (dW / 4 + 0.09), dormerY + dH / 2 + dRoofH / 2 + 0.02, dormerZ,
          0, 0, -side * dSlopeAng
        );
      });
      batcher.addBox(mats.cap, 0.14, 0.08, dD + 0.26, dx, dormerY + dH / 2 + dRoofH + 0.05, dormerZ);
    }
  }

  // Brick chimney (`Schornstein`) with stone cap
  const chimX = cx + (colorIndex % 2 === 0 ? 1 : -1) * width * 0.26;
  const chimY = height + (roofStyle === 'mansard' ? 2.45 : roofPeakH * 0.82);
  batcher.addBox(mats.chimney, 0.58, 1.55, 0.58, chimX, chimY, cz - facingSign * 0.35);
  batcher.addBox(mats.cap, 0.70, 0.12, 0.70, chimX, chimY + 0.80, cz - facingSign * 0.35);

  // Subtle wrought-iron balcony + geranium flower box on selected Altbau floors
  if (hasBalcony) {
    const balcY = baseH + floorH + 0.28;
    const balcW = 2.35;
    const balcD = 0.96;
    const balcX = cx - width / 2 + 2.75;
    const balcZ = cz + facingSign * (depth / 2 + balcD / 2 + (isFachwerk ? 0.12 : 0));
    const balcRailZ = cz + facingSign * (depth / 2 + balcD - 0.04 + (isFachwerk ? 0.12 : 0));

    batcher.addBox(mats.balcFloor, balcW, 0.12, balcD, balcX, balcY, balcZ);
    batcher.addBox(mats.railing, balcW, 0.055, 0.055, balcX, balcY + 0.94, balcRailZ);
    for (let i = 0; i <= 8; i++) {
      batcher.addBox(mats.railing, 0.032, 0.94, 0.032, balcX - balcW / 2 + i * (balcW / 8), balcY + 0.47, balcRailZ);
    }
    [-1, 1].forEach((side) => {
      batcher.addBox(mats.railing, 0.055, 0.055, balcD, balcX + side * balcW / 2, balcY + 0.94, balcZ);
    });
    // Geranium planter hanging along balcony rail
    batcher.addBox(mats.flowerBox, 1.15, 0.15, 0.18, balcX, balcY + 0.86, balcRailZ + facingSign * 0.08);
    batcher.addBox(mats.foliage, 1.08, 0.12, 0.16, balcX, balcY + 0.98, balcRailZ + facingSign * 0.08);
    batcher.addBox(mats.geraniumRed, 0.22, 0.10, 0.14, balcX - 0.30, balcY + 1.05, balcRailZ + facingSign * 0.09);
    batcher.addBox(mats.geraniumPink, 0.20, 0.10, 0.14, balcX + 0.18, balcY + 1.06, balcRailZ + facingSign * 0.09);
  }
}

function addBuilding14EntranceDetails(parent, batcher, mats) {
  // Architectural surround strictly framing Building Nr. 14 (-15.5, 0.14, 6.35) with ZERO overlap on door, mailbox, or Nr. 14 plaque!
  const ex = -15.5;
  const frontZ = 6.36;

  // Right sandstone pilaster (`-14.73..-14.55`, clear of door frame `-14.74` and Nr.14 plaque `-14.54`)
  batcher.addBox(mats.base, 0.18, 2.82, 0.22, ex + 0.86, 1.55, frontZ);
  // Left slender sandstone reveal (`-16.32..-16.26`, clear of mailbox `-16.325`) + framing blocks above/below mailbox
  batcher.addBox(mats.base, 0.06, 2.82, 0.20, ex - 0.79, 1.55, frontZ);
  batcher.addBox(mats.base, 0.22, 0.90, 0.22, ex - 0.90, 2.49, frontZ);
  batcher.addBox(mats.base, 0.22, 0.82, 0.22, ex - 0.90, 0.55, frontZ);
  // Sandstone & stucco lintel (`Türgewände`)
  batcher.addBox(mats.trim, 2.22, 0.22, 0.28, ex, 2.98, frontZ - 0.02);

  // Small steel & glass German entrance canopy (`Vordach`) sloping outward DOWNWARD to shed rain
  batcher.addBox(mats.gutter, 2.34, 0.07, 1.04, ex, 3.04, frontZ - 0.52, -0.10, 0, 0);
  batcher.addBox(mats.canopyGlass, 2.22, 0.04, 0.96, ex, 3.08, frontZ - 0.52, -0.10, 0, 0);
  // Angled steel tension struts running from pilasters up to outer canopy corners
  batcher.addBox(mats.gutter, 0.055, 0.055, 1.02, ex - 0.88, 2.84, frontZ - 0.50, 0.36, 0, 0);
  batcher.addBox(mats.gutter, 0.055, 0.055, 1.02, ex + 0.88, 2.84, frontZ - 0.50, 0.36, 0, 0);

  // Brass intercom / bell panel (`Klingelschild`) mounted neatly below the blue/white `14` plaque
  const kMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.48), mats.klingel);
  kMesh.rotation.y = Math.PI;
  kMesh.position.set(ex + 1.15, 1.52, frontZ - 0.13);
  kMesh.frustumCulled = true;
  parent.add(kMesh);

  // Classic small Haustürleuchte wall sconce centered beneath canopy
  batcher.addBox(mats.gutter, 0.18, 0.10, 0.12, ex, 2.82, frontZ - 0.14);
  batcher.addBox(mats.litGlass, 0.14, 0.06, 0.10, ex, 2.75, frontZ - 0.16);
}

function buildStorefrontSignage(parent, batcher, mats, texturesSink, shop) {
  const { x, z, w, facingSign, title, subtitle, bg, fg, accent, awning, type } = shop;
  const frontZ = z + facingSign * 0.08;

  // Recessed shop surround framed cleanly by sandstone/dark trim
  batcher.addBox(mats.shopFrame, w + 0.30, 2.42, 0.26, x, 1.35, frontZ);

  const winTex = createStorefrontWindowTexture(type || 'bakery');
  if (Array.isArray(texturesSink)) texturesSink.push(winTex);
  const winMat = new THREE.MeshStandardMaterial({
    map: winTex,
    emissive: '#ffedd5',
    emissiveMap: winTex,
    emissiveIntensity: 0.36,
    roughness: 0.18,
    metalness: 0.10,
    envMapIntensity: 0.65
  });
  const winMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.12), winMat);
  winMesh.position.set(x, 1.33, frontZ + facingSign * 0.14);
  winMesh.rotation.y = facingSign < 0 ? Math.PI : 0;
  winMesh.frustumCulled = true;
  parent.add(winMesh);

  // Striped angled fabric German awning (`Markise`) sloping realistically DOWN toward the street
  const awnMat =
    awning === 'red' ? mats.awnRed
      : awning === 'green' ? mats.awnGreen
        : awning === 'blue' ? mats.awnBlue
          : mats.awnAmber;
  batcher.addBox(
    awnMat,
    w + 0.28, 0.11, 1.02,
    x, 2.58, frontZ + facingSign * 0.48,
    facingSign < 0 ? -0.26 : 0.26, 0, 0
  );

  // Overhead German shop fascia sign
  const signTex = createShopSignTexture(title, subtitle, bg, fg, accent);
  if (Array.isArray(texturesSink)) texturesSink.push(signTex);
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w + 0.22, 0.66),
    new THREE.MeshBasicMaterial({ map: signTex })
  );
  signMesh.position.set(x, 3.08, frontZ + facingSign * 0.16);
  signMesh.rotation.y = facingSign < 0 ? Math.PI : 0;
  signMesh.frustumCulled = true;
  parent.add(signMesh);

  // Projecting German red `Apotheken-A` blade sign high on the facade
  if (type === 'apotheke') {
    const bracketX = x - w / 2 - 0.18;
    const bracketY = 3.85;
    batcher.addBox(mats.railing, 0.06, 0.06, 0.85, bracketX, bracketY + 0.22, frontZ + facingSign * 0.42);
    batcher.addBox(mats.railing, 0.06, 0.06, 0.85, bracketX, bracketY - 0.22, frontZ + facingSign * 0.42);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.56, 0.56), mats.apothekeA);
    blade.position.set(bracketX, bracketY, frontZ + facingSign * 0.58);
    blade.frustumCulled = true;
    parent.add(blade);
  }
}

export function createAltbauBuilding(opts) {
  const g = new THREE.Group();
  const mats = getSharedArchMaterials();
  const batcher = new GeometryBatcher();
  addAltbauToBatcher(batcher, mats, { ...opts, cx: 0, cz: 0 });
  batcher.flushInto(g);
  return g;
}

export function buildGermanBoulevardBuildingsV2(parentGroup, litWindows = true) {
  if (!parentGroup) return;
  const mats = getSharedArchMaterials();
  const batcher = new GeometryBatcher();
  const heights = [10.4, 12.0, 9.8, 11.4, 12.2, 10.0, 11.6, 10.6];

  for (let i = 0; i < 8; i++) {
    const bx = 60 + i * 10.6;
    const hNear = heights[i % heights.length];
    const hFar = heights[(i + 3) % heights.length];

    addAltbauToBatcher(batcher, mats, {
      cx: bx, cz: 9.5,
      width: 10.65, height: hNear, depth: 6.2,
      facingSign: -1, litWindows,
      seed: 400 + i * 41, colorIndex: (i + 2) % FACADE_COLORS.length,
      roofStyle: i % 3 === 0 ? 'mansard' : 'gable',
      roofType: i % 2 === 0 ? 'clay' : 'slate',
      isFachwerk: i === 2,
      hasBalcony: i % 2 === 1,
      hasDormer: i % 2 === 0,
      hasQuoins: i % 3 === 0
    });

    addAltbauToBatcher(batcher, mats, {
      cx: bx, cz: -13.8,
      width: 10.65, height: hFar, depth: 6.2,
      facingSign: 1, litWindows,
      seed: 520 + i * 47, colorIndex: (i + 5) % FACADE_COLORS.length,
      roofStyle: i % 3 === 1 ? 'mansard' : 'gable',
      roofType: i % 2 === 1 ? 'clay' : 'slate',
      isFachwerk: false,
      hasBalcony: i % 2 === 0,
      hasDormer: i % 2 === 1,
      hasQuoins: i % 3 === 1
    });
  }

  batcher.flushInto(parentGroup);
}

export function buildGermanStreetBuildingsV2(
  streetGroup,
  litWindows = true,
  texturesSink = null,
  { autoAttachAtmosphere = true } = {}
) {
  if (!streetGroup) return;

  // Guard: prevent any legacy auto-injector from spawning a second copy of the street!
  let rootScene = streetGroup;
  while (rootScene && !rootScene.isScene && rootScene.parent) {
    rootScene = rootScene.parent;
  }
  if (rootScene && rootScene.isScene) {
    if (rootScene.userData._buildingsV2Built) return;
    rootScene.userData._buildingsV2Built = true;
  }

  const mats = getSharedArchMaterials();
  const batcher = new GeometryBatcher();
  const buildingsGroup = new THREE.Group();
  buildingsGroup.name = 'german-buildings-v2';
  streetGroup.add(buildingsGroup);

  // Seamless varied 3 to 4 story Altbau skyline, pitched gable & Mansard roofs, clay & slate tiles, Fachwerk accent houses!
  const nearSpecs = [
    { x: -56.8, z: 9.5, w: 10.7, h: 12.2, balcony: false, roofStyle: 'mansard', roofType: 'slate', hasQuoins: true },
    { x: -46.4, z: 9.5, w: 10.5, h: 9.8,  balcony: true,  roofStyle: 'gable',   roofType: 'clay' },
    { x: -35.8, z: 9.5, w: 10.9, h: 10.6, balcony: false, roofStyle: 'gable',   roofType: 'clay',  isFachwerk: true },
    { x: -26.0, z: 9.5, w: 10.1, h: 11.8, balcony: false, roofStyle: 'mansard', roofType: 'slate', hasQuoins: true, shop: { x: -25.5, w: 4.6, type: 'spaeti',   title: 'SPÄTI & KIOSK', subtitle: 'Getränke • Snacks • 24h', bg: '#1e3a8a', fg: '#ffffff', accent: '#facc15', awning: 'blue' } },
    { x: -15.5, z: 9.5, w: 11.0, h: 12.0, balcony: true,  roofStyle: 'gable',   roofType: 'clay',  hasQuoins: true, skipGroundRange: [-17.8, -13.6] },
    { x: -5.2,  z: 9.5, w: 10.4, h: 9.8,  balcony: true,  roofStyle: 'gable',   roofType: 'clay',  skipGroundRange: [-8.0, -2.2] },
    { x: 6.5,   z: 9.5, w: 11.2, h: 11.6, balcony: false, roofStyle: 'mansard', roofType: 'slate', hasQuoins: true, shop: { x: 7.5,   w: 3.4, type: 'apotheke', title: 'APOTHEKE',      subtitle: 'Gesundheit & Pflege',    bg: '#f8fafc', fg: '#dc2626', accent: '#16a34a', awning: 'green' } },
    { x: 17.5,  z: 9.5, w: 10.9, h: 10.0, balcony: true,  roofStyle: 'gable',   roofType: 'clay',  shop: { x: 19.2,  w: 4.0, type: 'doener',   title: 'DÖNER & IMBISS', subtitle: 'Frisch & Halal',        bg: '#7f1d1d', fg: '#fef08a', accent: '#f97316', awning: 'red' } },
    { x: 28.5,  z: 9.5, w: 11.2, h: 10.8, balcony: false, roofStyle: 'gable',   roofType: 'clay',  isFachwerk: true },
    { x: 39.0,  z: 9.5, w: 10.5, h: 12.2, balcony: true,  roofStyle: 'mansard', roofType: 'slate', hasQuoins: true },
    { x: 49.6,  z: 9.5, w: 11.0, h: 11.4, balcony: false, roofStyle: 'gable',   roofType: 'clay',  hasQuoins: true }
  ];

  nearSpecs.forEach((spec, i) => {
    const shopCfg = spec.shop ? { ...spec.shop, z: spec.z - 3.1, facingSign: -1 } : null;
    addAltbauToBatcher(batcher, mats, {
      cx: spec.x, cz: spec.z,
      width: spec.w, height: spec.h, depth: 6.2,
      facingSign: -1, litWindows,
      seed: 100 + i * 37, colorIndex: i,
      roofStyle: spec.roofStyle || 'gable',
      roofType: spec.roofType || 'clay',
      isFachwerk: Boolean(spec.isFachwerk),
      hasBalcony: spec.balcony, hasDormer: true,
      hasQuoins: Boolean(spec.hasQuoins),
      shop: shopCfg,
      skipGroundRange: spec.skipGroundRange || null
    });
    if (shopCfg) {
      buildStorefrontSignage(buildingsGroup, batcher, mats, texturesSink, shopCfg);
    }
  });

  // Architectural entrance surround & brass Klingelschild for Building Nr. 14
  addBuilding14EntranceDetails(buildingsGroup, batcher, mats);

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
    const isFachwerkFar = (key === '-9.6');
    const hVar = [12.0, 9.8, 10.8, 12.2, 10.0][Math.abs(i + 2) % 5];

    addAltbauToBatcher(batcher, mats, {
      cx: x, cz: -13.8,
      width: 10.25, height: isFachwerkFar ? 10.4 : hVar, depth: 6.2,
      facingSign: 1, litWindows,
      seed: 200 + (i + 3) * 53, colorIndex: Math.abs(i + 4),
      roofStyle: (!isFachwerkFar && Math.abs(i) % 3 === 0) ? 'mansard' : 'gable',
      roofType: (Math.abs(i) % 2 === 0) ? 'clay' : 'slate',
      isFachwerk: isFachwerkFar,
      hasBalcony: Math.abs(i) % 2 === 0,
      hasDormer: true,
      hasQuoins: !isFachwerkFar && Math.abs(i) % 2 === 1,
      shop: shopCfg
    });
    if (shopCfg) {
      buildStorefrontSignage(buildingsGroup, batcher, mats, texturesSink, shopCfg);
    }
  }

  batcher.flushInto(buildingsGroup);

  if (autoAttachAtmosphere && rootScene && rootScene.isScene) {
    try {
      AtmosphereModule.tryAttach(rootScene);
    } catch {
      // ignore
    }
  }
}
