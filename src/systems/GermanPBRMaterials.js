import * as THREE from 'three';
import { markShared } from '../core/GraphicsCache.js';

const _pbrCache = new Map();

/* ============================================================================
 * GermanPBRMaterials.js
 * Procedural German Architectural PBR Engine (Color + Sobel Normal + Roughness):
 *  - Street: Berliner Gehweg (granite slabs + Kopfsteinpflaster cobbles),
 *            weathered German bitumen asphalt with wheel-track roughness,
 *            Gründerzeit Altbau stucco plaster & Terracotta Dachziegel roofs
 *  - Apartment: Authentic German Raufasertapete wallpaper, Eichenparkett oak
 *               planks with bevel joints, and bevelled kitchen ceramics
 *  - Shop / Office: Architectural terrazzo stone tiles & matte architectural plaster
 * Preserves all custom signage, screens, glass & product labels automatically.
 * ============================================================================ */

const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();

/* ---------------- Fast Seeded Noise & Sobel Normal Map Builder ---------------- */

function makeRng(seed = 4219) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Converts a grayscale Float32Array heightmap (0..1) into a true Tangent-Space
 * Normal Map CanvasTexture using a wrap-around Sobel kernel.
 */
function buildNormalMapFromHeight(height, w, h, strength = 2.4) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const img = g.createImageData(w, h);
  const d = img.data;

  const at = (x, y) => height[((y + h) % h) * w + ((x + w) % w)];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = at(x - 1, y - 1);
      const t  = at(x,     y - 1);
      const tr = at(x + 1, y - 1);
      const l  = at(x - 1, y);
      const r  = at(x + 1, y);
      const bl = at(x - 1, y + 1);
      const b  = at(x,     y + 1);
      const br = at(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      d[idx + 0] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeCanvasTex(canvas, isColor = true, repX = 1, repY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repX, repY);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------------- 1. Authentic German Gründerzeit Altbau Stucco ---------------- */

function createAltbauStuccoPBR(pool, repX = 2.5, repY = 2.5) {
  const S = 256;
  const rng = makeRng(1888);
  const height = new Float32Array(S * S);

  const colC = document.createElement('canvas');
  colC.width = colC.height = S;
  const cg = colC.getContext('2d');

  const roughC = document.createElement('canvas');
  roughC.width = roughC.height = S;
  const rg = roughC.getContext('2d');

  // Neutral white base so each building's existing vertex/material tint shines through!
  const colImg = cg.createImageData(S, S);
  const rImg = rg.createImageData(S, S);

  for (let y = 0; y < S; y++) {
    // Subtle German Bossierung (horizontal stone rustication grooves)
    const bandMod = y % 64;
    const isGroove = bandMod < 3;
    // Slight realistic rain-streak darkening near top/bottom of each repeat band
    const weatherShade = 1.0 - Math.sin((y / S) * Math.PI) * 0.03;

    for (let x = 0; x < S; x++) {
      const grain = (rng() - 0.5) * 0.16;
      const hVal = isGroove ? 0.18 + grain * 0.3 : 0.68 + grain;
      height[y * S + x] = Math.max(0, Math.min(1, hVal));

      const lum = Math.max(175, Math.min(255, Math.round((isGroove ? 208 : 244 + grain * 55) * weatherShade)));
      const roughVal = isGroove ? 242 : Math.round(212 + grain * 45);

      const i = (y * S + x) * 4;
      colImg.data[i] = lum;
      colImg.data[i + 1] = lum;
      colImg.data[i + 2] = Math.max(170, lum - 3);
      colImg.data[i + 3] = 255;

      rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = roughVal;
      rImg.data[i + 3] = 255;
    }
  }
  cg.putImageData(colImg, 0, 0);
  rg.putImageData(rImg, 0, 0);

  const map = makeCanvasTex(colC, true, repX, repY);
  const roughnessMap = makeCanvasTex(roughC, false, repX, repY);
  const normalMap = buildNormalMapFromHeight(height, S, S, 2.2);
  normalMap.repeat.set(repX, repY);
  pool.push(map, roughnessMap, normalMap);

  return { map, roughnessMap, normalMap, normalScale: new THREE.Vector2(0.45, 0.45) };
}

/* ---------------- 2. Berliner Gehweg (Granite Slabs + Kopfsteinpflaster) ---------------- */

function createBerlinerSidewalkPBR(pool, repX = 18, repY = 3.5) {
  const S = 256;
  const rng = makeRng(1904);
  const height = new Float32Array(S * S);

  const colC = document.createElement('canvas');
  colC.width = colC.height = S;
  const cg = colC.getContext('2d');
  const colImg = cg.createImageData(S, S);

  const roughC = document.createElement('canvas');
  roughC.width = roughC.height = S;
  const rg = roughC.getContext('2d');
  const rImg = rg.createImageData(S, S);

  for (let y = 0; y < S; y++) {
    // Classic Berlin pattern: outer mosaic cobblestones (Kopfsteinpflaster) + central big Gehwegplatten slabs!
    const inCenterSlab = y >= 54 && y <= 202;

    for (let x = 0; x < S; x++) {
      let hVal = 0.72;
      let baseR = 166, baseG = 169, baseB = 172;
      let rough = 205;

      const speckle = (rng() - 0.5) * 18;

      if (inCenterSlab) {
        const localY = y - 54;
        const slabSeamX = x % 128 < 4 || x % 128 > 125;
        const slabSeamY = localY < 4 || localY > 144 || Math.abs(localY - 74) < 2;
        if (slabSeamX || slabSeamY) {
          hVal = 0.22;
          baseR = 96; baseG = 100; baseB = 105;
          rough = 245;
        } else {
          // Subtle granite variation per slab
          const slabId = Math.floor(x / 128) + (localY > 74 ? 2 : 0);
          const toneShift = (slabId % 2 === 0 ? 5 : -4);
          hVal = 0.76 + (rng() - 0.5) * 0.08;
          baseR = 178 + toneShift + speckle;
          baseG = 180 + toneShift + speckle;
          baseB = 184 + toneShift + speckle;
          rough = 192 + speckle;
        }
      } else {
        // Mosaic cobblestone strips (Kopfsteinpflaster)
        const row = Math.floor(y / 18);
        const cx = (x + (row % 2) * 9) % 18;
        const cy = y % 18;
        const isMortar = cx < 3 || cy < 3;
        if (isMortar) {
          hVal = 0.16;
          baseR = 84; baseG = 88; baseB = 92;
          rough = 248;
        } else {
          const stoneHash = ((row * 31 + Math.floor((x + (row % 2) * 9) / 18) * 17) % 11) - 5;
          // Slightly domed cobble top
          const dx = (cx - 10.5) / 7.5;
          const dy = (cy - 10.5) / 7.5;
          const dome = Math.max(0, 1 - (dx * dx + dy * dy) * 0.45);
          hVal = 0.56 + dome * 0.32 + (rng() - 0.5) * 0.06;
          baseR = 148 + stoneHash * 4 + speckle * 0.6;
          baseG = 146 + stoneHash * 3 + speckle * 0.6;
          baseB = 144 + stoneHash * 3 + speckle * 0.6;
          rough = 175 + speckle;
        }
      }

      height[y * S + x] = Math.max(0, Math.min(1, hVal));
      const i = (y * S + x) * 4;
      colImg.data[i + 0] = Math.max(40, Math.min(240, Math.round(baseR)));
      colImg.data[i + 1] = Math.max(40, Math.min(240, Math.round(baseG)));
      colImg.data[i + 2] = Math.max(40, Math.min(240, Math.round(baseB)));
      colImg.data[i + 3] = 255;

      const rv = Math.max(120, Math.min(255, Math.round(rough)));
      rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = rv;
      rImg.data[i + 3] = 255;
    }
  }
  cg.putImageData(colImg, 0, 0);
  rg.putImageData(rImg, 0, 0);

  const map = makeCanvasTex(colC, true, repX, repY);
  const roughnessMap = makeCanvasTex(roughC, false, repX, repY);
  const normalMap = buildNormalMapFromHeight(height, S, S, 3.0);
  normalMap.repeat.set(repX, repY);
  pool.push(map, roughnessMap, normalMap);

  return { map, roughnessMap, normalMap, normalScale: new THREE.Vector2(0.58, 0.58) };
}

/* ---------------- 3. Weathered German Asphalt with Wheel-Track Sheen ---------------- */

function createGermanAsphaltPBR(pool, repX = 16, repY = 3) {
  const S = 256;
  const rng = makeRng(2026);
  const height = new Float32Array(S * S);

  const roughC = document.createElement('canvas');
  roughC.width = roughC.height = S;
  const rg = roughC.getContext('2d');
  const rImg = rg.createImageData(S, S);

  for (let y = 0; y < S; y++) {
    // Subtle polished tire wear paths along both lanes
    const vNorm = y / S;
    const trackA = Math.exp(-Math.pow((vNorm - 0.28) / 0.08, 2));
    const trackB = Math.exp(-Math.pow((vNorm - 0.72) / 0.08, 2));
    const wear = Math.max(trackA, trackB);

    for (let x = 0; x < S; x++) {
      const fine = rng();
      const pebble = fine > 0.88 ? 0.92 : fine < 0.12 ? 0.25 : 0.5 + (fine - 0.5) * 0.4;
      height[y * S + x] = pebble;

      // Worn wheel tracks are slightly smoother than outer bitumen
      const rv = Math.max(125, Math.min(248, Math.round(226 - wear * 46 + (fine - 0.5) * 32)));
      const i = (y * S + x) * 4;
      rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = rv;
      rImg.data[i + 3] = 255;
    }
  }
  rg.putImageData(rImg, 0, 0);

  const roughnessMap = makeCanvasTex(roughC, false, repX, repY);
  const normalMap = buildNormalMapFromHeight(height, S, S, 2.0);
  normalMap.repeat.set(repX, repY);
  pool.push(roughnessMap, normalMap);

  return { roughnessMap, normalMap, normalScale: new THREE.Vector2(0.42, 0.42) };
}

/* ---------------- 4. German Terracotta Roof Tiles (Dachziegel) ---------------- */

function createRoofTilesPBR(pool, repX = 6, repY = 4) {
  const S = 256;
  const rng = makeRng(771);
  const height = new Float32Array(S * S);

  const colC = document.createElement('canvas');
  colC.width = colC.height = S;
  const cg = colC.getContext('2d');
  const colImg = cg.createImageData(S, S);

  for (let y = 0; y < S; y++) {
    const row = Math.floor(y / 32);
    const ry = y % 32;
    for (let x = 0; x < S; x++) {
      const rx = (x + (row % 2) * 16) % 32;
      const arch = Math.sin((rx / 32) * Math.PI);
      const stepLip = ry < 4 ? 0.2 : 0.5 + (ry / 32) * 0.25;
      const hVal = Math.max(0, Math.min(1, stepLip * 0.65 + arch * 0.35));
      height[y * S + x] = hVal;

      const shade = 0.72 + hVal * 0.34 + (rng() - 0.5) * 0.06;
      const i = (y * S + x) * 4;
      colImg.data[i + 0] = Math.min(255, Math.round(235 * shade));
      colImg.data[i + 1] = Math.min(255, Math.round(220 * shade));
      colImg.data[i + 2] = Math.min(255, Math.round(212 * shade));
      colImg.data[i + 3] = 255;
    }
  }
  cg.putImageData(colImg, 0, 0);

  const map = makeCanvasTex(colC, true, repX, repY);
  const normalMap = buildNormalMapFromHeight(height, S, S, 3.2);
  normalMap.repeat.set(repX, repY);
  pool.push(map, normalMap);

  return { map, normalMap, normalScale: new THREE.Vector2(0.62, 0.62) };
}

/* ---------------- 5. German Raufasertapete (Iconic WG Woodchip Wallpaper) ---------------- */

function createRaufaserPBR(pool, repX = 4, repY = 2.5) {
  const S = 256;
  const rng = makeRng(309);
  const height = new Float32Array(S * S);

  const roughC = document.createElement('canvas');
  roughC.width = roughC.height = S;
  const rg = roughC.getContext('2d');
  const rImg = rg.createImageData(S, S);

  // Base smooth paper with subtle scattered organic woodchip flecks
  for (let i = 0; i < S * S; i++) {
    height[i] = 0.45 + (rng() - 0.5) * 0.08;
  }
  for (let k = 0; k < 520; k++) {
    const cx = Math.floor(rng() * S);
    const cy = Math.floor(rng() * S);
    const rad = 1 + Math.floor(rng() * 2.4);
    const bump = 0.24 + rng() * 0.22;
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        if (dx * dx + dy * dy <= rad * rad) {
          const px = (cx + dx + S) % S;
          const py = (cy + dy + S) % S;
          height[py * S + px] = Math.min(1, height[py * S + px] + bump);
        }
      }
    }
  }

  for (let i = 0; i < S * S; i++) {
    const rv = Math.round(218 + (height[i] - 0.5) * 32);
    rImg.data[i * 4 + 0] = rImg.data[i * 4 + 1] = rImg.data[i * 4 + 2] = Math.max(190, Math.min(250, rv));
    rImg.data[i * 4 + 3] = 255;
  }
  rg.putImageData(rImg, 0, 0);

  const roughnessMap = makeCanvasTex(roughC, false, repX, repY);
  const normalMap = buildNormalMapFromHeight(height, S, S, 1.55);
  normalMap.repeat.set(repX, repY);
  pool.push(roughnessMap, normalMap);

  return { roughnessMap, normalMap, normalScale: new THREE.Vector2(0.32, 0.32) };
}

/* ---------------- 6. German Eichenparkett (Oak Wood Planks with Satin Sheen) ---------------- */

function createOakParquetPBR(pool, repX = 4.5, repY = 4.5) {
  const S = 256;
  const rng = makeRng(812);
  const height = new Float32Array(S * S);

  const colC = document.createElement('canvas');
  colC.width = colC.height = S;
  const cg = colC.getContext('2d');
  const colImg = cg.createImageData(S, S);

  const roughC = document.createElement('canvas');
  roughC.width = roughC.height = S;
  const rg = roughC.getContext('2d');
  const rImg = rg.createImageData(S, S);

  const plankH = 32;
  const plankOffsets = [0, 96, 174, 48, 132, 210, 72, 160];
  const plankTones = [1.02, 0.94, 0.98, 1.05, 0.91, 1.0, 0.95, 1.03];

  for (let y = 0; y < S; y++) {
    const pRow = Math.floor(y / plankH);
    const py = y % plankH;
    const isHSeam = py === 0 || py === plankH - 1;
    const offX = plankOffsets[pRow % plankOffsets.length];
    const tone = plankTones[pRow % plankTones.length];

    for (let x = 0; x < S; x++) {
      const px = (x + offX) % 128;
      const isVSeam = px === 0 || px === 127;
      const seam = isHSeam || isVSeam;

      const grainWave =
        Math.sin((y * 0.42 + Math.sin(x * 0.04 + pRow) * 2.8)) * 0.5 +
        Math.sin(y * 1.15 + pRow * 3.1) * 0.25;
      const hVal = seam ? 0.14 : 0.72 + grainWave * 0.08 + (rng() - 0.5) * 0.03;
      height[y * S + x] = Math.max(0, Math.min(1, hVal));

      const i = (y * S + x) * 4;
      if (seam) {
        colImg.data[i + 0] = 115;
        colImg.data[i + 1] = 88;
        colImg.data[i + 2] = 62;
        rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = 240;
      } else {
        const gShift = grainWave * 14;
        colImg.data[i + 0] = Math.min(255, Math.round((214 + gShift) * tone));
        colImg.data[i + 1] = Math.min(255, Math.round((176 + gShift * 0.85) * tone));
        colImg.data[i + 2] = Math.min(255, Math.round((132 + gShift * 0.65) * tone));
        const rv = Math.round(118 + grainWave * 22 + (pRow % 2) * 14);
        rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = Math.max(85, Math.min(185, rv));
      }
      colImg.data[i + 3] = 255;
      rImg.data[i + 3] = 255;
    }
  }
  cg.putImageData(colImg, 0, 0);
  rg.putImageData(rImg, 0, 0);

  const map = makeCanvasTex(colC, true, repX, repY);
  const roughnessMap = makeCanvasTex(roughC, false, repX, repY);
  const normalMap = buildNormalMapFromHeight(height, S, S, 2.3);
  normalMap.repeat.set(repX, repY);
  pool.push(map, roughnessMap, normalMap);

  return { map, roughnessMap, normalMap, normalScale: new THREE.Vector2(0.45, 0.45) };
}

/* ---------------- 7. Architectural Stone / Terrazzo Tile (EDEKA / Kitchen) ---------------- */

function createStoneTilePBR(pool, repX = 8, repY = 8) {
  const S = 256;
  const rng = makeRng(519);
  const height = new Float32Array(S * S);

  const roughC = document.createElement('canvas');
  roughC.width = roughC.height = S;
  const rg = roughC.getContext('2d');
  const rImg = rg.createImageData(S, S);

  for (let y = 0; y < S; y++) {
    const ty = y % 64;
    for (let x = 0; x < S; x++) {
      const tx = x % 64;
      const grout = tx < 3 || ty < 3;
      const bevel = !grout && (tx === 3 || ty === 3 || tx === 63 || ty === 63);
      const hVal = grout ? 0.16 : bevel ? 0.58 : 0.84 + (rng() - 0.5) * 0.04;
      height[y * S + x] = hVal;

      const rv = grout ? 242 : Math.round(108 + (rng() - 0.5) * 28);
      const i = (y * S + x) * 4;
      rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = rv;
      rImg.data[i + 3] = 255;
    }
  }
  rg.putImageData(rImg, 0, 0);

  const roughnessMap = makeCanvasTex(roughC, false, repX, repY);
  const normalMap = buildNormalMapFromHeight(height, S, S, 2.6);
  normalMap.repeat.set(repX, repY);
  pool.push(roughnessMap, normalMap);

  return { roughnessMap, normalMap, normalScale: new THREE.Vector2(0.48, 0.48) };
}

/* ---------------- Apply PBR Material Upgrades Safely Per Scene ---------------- */

function applyPbrPatch(mat, pbr, savedList, { applyMap = true, baseRoughness = null } = {}) {
  if (!mat || (!mat.isMeshStandardMaterial && !mat.isMeshPhysicalMaterial)) return;
  if (mat.userData?._germanPbrDone || mat.userData?._realPbr) return;

  savedList.push({
    mat,
    map: mat.map,
    normalMap: mat.normalMap,
    normalScale: mat.normalScale ? mat.normalScale.clone() : null,
    roughnessMap: mat.roughnessMap,
    roughness: mat.roughness,
    bumpMap: mat.bumpMap
  });

  mat.userData = mat.userData || {};
  mat.userData._germanPbrDone = true;

  if (applyMap && pbr.map && !mat.map) {
    mat.map = pbr.map;
  }
  if (pbr.normalMap) {
    mat.normalMap = pbr.normalMap;
    mat.normalScale.copy(pbr.normalScale || new THREE.Vector2(0.45, 0.45));
    // Clear micro-bump so real Sobel normalMap renders cleanly without double-bumping
    mat.bumpMap = null;
  }
  if (pbr.roughnessMap) {
    mat.roughnessMap = pbr.roughnessMap;
    mat.roughness = baseRoughness !== null ? baseRoughness : 1.0;
  } else if (baseRoughness !== null) {
    mat.roughness = baseRoughness;
  }
  mat.needsUpdate = true;
}

function getCachedPBR(preset, key, builder) {
  const fullKey = `${preset}:${key}`;
  const found = _pbrCache.get(fullKey);
  if (found) return found;
  const created = [];
  const pbr = builder(created);
  created.forEach((t) => {
    if (t) {
      t.anisotropy = Math.min(t.anisotropy || 1, 2);
      markShared(t);
    }
  });
  _pbrCache.set(fullKey, pbr);
  return pbr;
}

export function attachGermanPBRMaterials(scene, { preset = 'interior' } = {}) {
  if (!scene) return { dispose() {} };

  const savedMats = [];

  try {
    if (preset === 'street') {
      const stucco = getCachedPBR(preset, 'stucco', (p) => createAltbauStuccoPBR(p, 2.5, 2.5));
      const sidewalk = getCachedPBR(preset, 'sidewalk', (p) => createBerlinerSidewalkPBR(p, 18, 3.2));
      const asphalt = getCachedPBR(preset, 'asphalt', (p) => createGermanAsphaltPBR(p, 16, 3));
      const roofTiles = getCachedPBR(preset, 'roofTiles', (p) => createRoofTilesPBR(p, 6, 3.5));

      const hsl = { h: 0, s: 0, l: 0 };

      scene.traverse((obj) => {
        if (!obj.isMesh || !obj.geometry || !obj.material || Array.isArray(obj.material)) return;
        const m = obj.material;
        if (!m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial) return;
        if (m.transparent || (Number(m.emissiveIntensity) || 0) > 0.35) return;

        obj.updateWorldMatrix(true, false);
        _box.setFromObject(obj);
        _box.getSize(_size);
        _box.getCenter(_center);
        m.color.getHSL(hsl);

        // 1. Wide Road Asphalt
        const isGround = _size.y <= 0.42 && _box.max.y <= 0.36 && _box.min.y >= -0.6 && _size.x * _size.z >= 18;
        if (isGround) {
          if (hsl.l < 0.36) {
            applyPbrPatch(m, asphalt, savedMats, { applyMap: false, baseRoughness: 0.92 });
          } else if (hsl.s < 0.22 && hsl.l >= 0.36) {
            applyPbrPatch(m, sidewalk, savedMats, { applyMap: !m.map, baseRoughness: 0.95 });
          }
          return;
        }

        // 2. Tall German Building Walls (preserve custom signs/maps)
        if (!m.map && _size.y >= 4.0 && (_size.x >= 3.0 || _size.z >= 3.0) && Math.abs(_center.z) >= 4.2) {
          applyPbrPatch(m, stucco, savedMats, { applyMap: true, baseRoughness: 0.96 });
          return;
        }

        // 3. Elevated Roof Slabs / Pitched Roofs
        if (!m.map && _box.min.y >= 4.8 && _size.y <= 3.6 && _size.x * _size.z >= 10) {
          applyPbrPatch(m, roofTiles, savedMats, { applyMap: true, baseRoughness: 0.86 });
        }
      });
    } else if (preset === 'interior') {
      const raufaser = getCachedPBR(preset, 'raufaser', (p) => createRaufaserPBR(p, 4.5, 2.5));
      const oakFloor = getCachedPBR(preset, 'oakFloor', (p) => createOakParquetPBR(p, 4.5, 4.5));
      const tile = getCachedPBR(preset, 'tile', (p) => createStoneTilePBR(p, 6, 6));
      const hsl = { h: 0, s: 0, l: 0 };

      scene.traverse((obj) => {
        if (!obj.isMesh || !obj.geometry || !obj.material || Array.isArray(obj.material)) return;
        const m = obj.material;
        if (!m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial) return;
        if (m.transparent || (Number(m.emissiveIntensity) || 0) > 0.35) return;

        obj.updateWorldMatrix(true, false);
        _box.setFromObject(obj);
        _box.getSize(_size);
        m.color.getHSL(hsl);

        // Floor surfaces near y = 0
        if (_size.y <= 0.18 && Math.abs(_box.max.y) <= 0.16 && _size.x * _size.z >= 2.2) {
          if (hsl.l > 0.72 && hsl.s < 0.22) {
            // Kitchen / Bath ceramic tile zone
            applyPbrPatch(m, tile, savedMats, { applyMap: false, baseRoughness: 0.75 });
          } else {
            // Main WG warm German oak floor
            applyPbrPatch(m, oakFloor, savedMats, { applyMap: !m.map, baseRoughness: 0.85 });
          }
          return;
        }

        // Tall Room Walls -> Iconic German Raufasertapete wallpaper!
        if (!m.map && _size.y >= 2.15 && (_size.x >= 1.6 || _size.z >= 1.6) && Math.min(_size.x, _size.z) <= 0.45) {
          if (hsl.l > 0.55) {
            applyPbrPatch(m, raufaser, savedMats, { applyMap: false, baseRoughness: 0.96 });
          }
        }
      });
    } else {
      // EDEKA Shop & TechNova IT Office: clean stone tile & matte plaster normals
      const tile = getCachedPBR(preset, 'tile', (p) => createStoneTilePBR(p, 10, 10));
      const plaster = getCachedPBR(preset, 'plaster', (p) => createRaufaserPBR(p, 6, 3));

      scene.traverse((obj) => {
        if (!obj.isMesh || !obj.geometry || !obj.material || Array.isArray(obj.material)) return;
        const m = obj.material;
        if (!m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial) return;
        if (m.transparent || (Number(m.emissiveIntensity) || 0) > 0.35) return;

        obj.updateWorldMatrix(true, false);
        _box.setFromObject(obj);
        _box.getSize(_size);

        if (_size.y <= 0.2 && Math.abs(_box.max.y) <= 0.2 && _size.x * _size.z >= 12) {
          applyPbrPatch(m, tile, savedMats, { applyMap: false, baseRoughness: 0.72 });
        } else if (!m.map && _size.y >= 2.5 && (_size.x >= 4.0 || _size.z >= 4.0) && Math.min(_size.x, _size.z) <= 0.55) {
          applyPbrPatch(m, plaster, savedMats, { applyMap: false, baseRoughness: 0.94 });
        }
      });
    }
  } catch {
    // Non-fatal visual enhancement
  }

  return {
    dispose() {
      for (const s of savedMats) {
        if (!s.mat) continue;
        s.mat.map = s.map;
        s.mat.normalMap = s.normalMap;
        if (s.normalScale && s.mat.normalScale) s.mat.normalScale.copy(s.normalScale);
        s.mat.roughnessMap = s.roughnessMap;
        s.mat.roughness = s.roughness;
        s.mat.bumpMap = s.bumpMap;
        if (s.mat.userData) delete s.mat.userData._germanPbrDone;
        s.mat.needsUpdate = true;
      }
    }
  };
}
