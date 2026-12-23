import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  markShared,
  safeDisposeGeo,
  safeDisposeMat,
  createContactShadowMesh,
  getSharedPlateTexture,
  createCachedCanvasTex
} from '../core/GraphicsCache.js';
import { loadNormalizedClone } from '../core/ModelAssetManager.js';

const CAR_GLB_SPECS = {
  sedan: 'car_sedan.glb',
  hatchback: 'car_hatchback.glb',
  dhl: 'car_delivery.glb',
  polizei: 'car_police.glb'
};
const GLB_WHEEL_NAMES = [
  'wheel-front-left',
  'wheel-front-right',
  'wheel-back-left',
  'wheel-back-right'
];

/* ============================================================================
 * StreetLivingTraffic.js
 * Sleek low-poly European vehicles (hatchback, sedan, DHL van, Polizei) with:
 *  - Sculpted ExtrudeGeometry side silhouettes + tapered cabins + side mirrors
 *  - Angled dark-tinted glossy glass (roughness 0.12, metalness 0.65)
 *  - Merged & cached per-archetype sub-part geometries for minimal draw calls
 *  - ONE shared cached German-style EU license plate CanvasTexture
 *  - Realistic European paint palette (roughness 0.25, metalness 0.35)
 *  - Soft radial contact shadow decal under every vehicle & cyclist
 *  - Exact collision bounds (halfL / width) preserved
 * ============================================================================ */

export const EUROPEAN_PAINT_PALETTE = {
  silver: '#c5cdd6',
  anthracite: '#2f3640',
  pearl: '#eef2f6',
  navy: '#1e3557',
  burgundy: '#6e1e2e',
  steel: '#4b6b8a',
  dhl: '#f2c21a',
  polizei: '#d4dce6'
};

function makeCanvasTex(key, w, h, draw) {
  return createCachedCanvasTex(key, w, h, draw, { isColor: true, anisotropy: 2 });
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

function mergeParts(parts) {
  const norm = parts.map((p) => {
    const n = normalizeGeo(p);
    p.dispose();
    return n;
  });
  const merged = mergeGeometries(norm, false);
  norm.forEach((n) => n.dispose());
  return markShared(merged);
}

/* ---------------- Module-Level Cached Materials & Archetype Geos ---------------- */

let _carMats = null;
const _paintMatCache = new Map();
const _archetypeGeoCache = new Map();

function getSharedCarMaterials() {
  if (_carMats) return _carMats;

  const beamTex = createCachedCanvasTex('car-headbeam', 128, 64, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, h / 2, w, h / 2);
    g.addColorStop(0, 'rgba(255, 248, 210, 0.55)');
    g.addColorStop(0.6, 'rgba(255, 240, 190, 0.18)');
    g.addColorStop(1, 'rgba(255, 240, 190, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.28);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h * 0.72);
    ctx.closePath();
    ctx.fill();
  });

  const dhlTex = makeCanvasTex('dhl-logo-v3', 256, 96, (ctx, w, h) => {
    ctx.fillStyle = EUROPEAN_PAINT_PALETTE.dhl;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#dc2626';
    ctx.font = 'italic 900 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DHL', w / 2, h / 2 - 4);
    ctx.fillRect(24, h - 18, w - 48, 6);
  });

  const polizeiTex = makeCanvasTex('polizei-stripe-v3', 256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, h - 8, w, 8);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('POLIZEI', w / 2, h / 2 - 2);
  });

  const busLedTex = (destLabel) => makeCanvasTex(`bus42-led-${destLabel}`, 512, 96, (ctx, w, h) => {
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 42px monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText('42', 18, 48);
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(destLabel, 96, 50);
  });

  _carMats = {
    tire: markShared(new THREE.MeshStandardMaterial({ color: '#14171c', roughness: 0.9, metalness: 0.04 })),
    rim: markShared(new THREE.MeshStandardMaterial({ color: '#d1d8e0', roughness: 0.24, metalness: 0.72, envMapIntensity: 0.8 })),
    glass: markShared(new THREE.MeshStandardMaterial({
      color: '#0e1726',
      roughness: 0.12,
      metalness: 0.65,
      envMapIntensity: 0.85
    })),
    darkTrim: markShared(new THREE.MeshStandardMaterial({ color: '#1b2029', roughness: 0.56, metalness: 0.22 })),
    chrome: markShared(new THREE.MeshStandardMaterial({ color: '#cfd6df', roughness: 0.22, metalness: 0.78, envMapIntensity: 0.82 })),
    plate: markShared(new THREE.MeshBasicMaterial({ map: getSharedPlateTexture() })),
    dhlLogo: markShared(new THREE.MeshBasicMaterial({ map: dhlTex })),
    polizeiLogo: markShared(new THREE.MeshBasicMaterial({ map: polizeiTex })),
    headBeam: markShared(new THREE.MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })),
    staticHead: markShared(new THREE.MeshStandardMaterial({
      color: '#fffbeb',
      emissive: '#fef3c7',
      emissiveIntensity: 0.65,
      roughness: 0.2
    })),
    staticTail: markShared(new THREE.MeshStandardMaterial({
      color: '#dc2626',
      emissive: '#dc2626',
      emissiveIntensity: 0.55,
      roughness: 0.25
    })),
    busLedTex
  };
  return _carMats;
}

function getPaintMaterial(colorHex, isVan = false) {
  const key = `${colorHex}|${isVan ? 'v' : 'c'}`;
  const found = _paintMatCache.get(key);
  if (found) return found;
  const mat = markShared(new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: isVan ? 0.36 : 0.25,
    metalness: isVan ? 0.16 : 0.35,
    envMapIntensity: isVan ? 0.58 : 0.78
  }));
  _paintMatCache.set(key, mat);
  return mat;
}

let _sharedWheelGeos = null;
function getSharedWheelGeos() {
  if (_sharedWheelGeos) return _sharedWheelGeos;
  // Properly seated tire (r = 0.315) + spoked alloy silver rim
  const tire = markShared(new THREE.CylinderGeometry(0.315, 0.315, 0.22, 16));
  tire.rotateX(Math.PI / 2);

  const hub = new THREE.CylinderGeometry(0.19, 0.19, 0.23, 12);
  hub.rotateX(Math.PI / 2);
  const spokeParts = [hub];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const sp = new THREE.BoxGeometry(0.04, 0.32, 0.242);
    sp.rotateZ(a);
    spokeParts.push(sp);
  }
  const rim = mergeParts(spokeParts);
  const bikeWheel = markShared(new THREE.TorusGeometry(0.32, 0.032, 6, 16));
  const beam = markShared(new THREE.PlaneGeometry(4.2, 1.55));
  _sharedWheelGeos = { tire, rim, bikeWheel, beam };
  return _sharedWheelGeos;
}

function createExtrudedProfile(points, width, bevelSize = 0.055) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const depth = Math.max(0.2, width - bevelSize * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize: bevelSize * 0.85,
    bevelSegments: 2,
    curveSegments: 2
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

/**
 * Builds & caches merged static sub-part geometries for a European vehicle archetype.
 * Returns { body, glass, trim, lightsFront, lightsRear, plates, length, width, halfL, wheelX, wheelZ, mirrors }
 */
function getCarArchetypeGeos(archetype) {
  const key = archetype === 'dhl' ? 'van' : archetype === 'polizei' ? 'sedan' : archetype;
  const cached = _archetypeGeoCache.get(key);
  if (cached) return cached;

  const isVan = key === 'van';
  const isSedan = key === 'sedan';
  const length = isVan ? 4.9 : isSedan ? 4.35 : 3.85;
  const width = isVan ? 1.88 : 1.72;
  const halfL = length / 2;
  const wheelX = isVan ? 1.55 : length * 0.31;
  const wheelZ = width / 2 - 0.04;

  const bodyParts = [];
  const glassParts = [];
  const trimParts = [];
  const frontLightParts = [];
  const rearLightParts = [];
  const plateParts = [];

  if (isVan) {
    // Sleek European delivery van (Sprinter / Crafter silhouette)
    const vanProfile = createExtrudedProfile([
      [-2.38, 0.34],
      [-2.40, 2.08],
      [-2.24, 2.24],
      [0.98, 2.24],
      [1.26, 2.02],
      [1.72, 1.38],
      [2.28, 1.15],
      [2.38, 0.72],
      [2.36, 0.34]
    ], width - 0.06, 0.065);
    bodyParts.push(vanProfile);

    // Angled windshield + cab side windows
    const ws = new THREE.BoxGeometry(0.14, 0.72, width - 0.24);
    ws.rotateZ(0.62);
    ws.translate(1.48, 1.66, 0);
    glassParts.push(ws);

    [-1, 1].forEach((side) => {
      const sw = new THREE.BoxGeometry(0.92, 0.56, 0.06);
      sw.translate(1.06, 1.64, side * (width / 2 - 0.045));
      glassParts.push(sw);
    });

    // Side mirrors
    [-1, 1].forEach((side) => {
      const arm = new THREE.BoxGeometry(0.08, 0.06, 0.16);
      arm.translate(1.54, 1.34, side * (width / 2 + 0.06));
      const mBody = new RoundedBoxGeometry(0.14, 0.24, 0.1, 1, 0.025);
      mBody.translate(1.52, 1.36, side * (width / 2 + 0.15));
      trimParts.push(arm, mBody);
    });

    // Front & rear dark bumpers + grille slats
    const fBumper = new RoundedBoxGeometry(0.24, 0.26, width + 0.04, 1, 0.04);
    fBumper.translate(2.36, 0.42, 0);
    const rBumper = new RoundedBoxGeometry(0.22, 0.24, width + 0.04, 1, 0.04);
    rBumper.translate(-2.36, 0.42, 0);
    const grille = new THREE.BoxGeometry(0.08, 0.32, width * 0.58);
    grille.translate(2.41, 0.78, 0);
    const skirtL = new THREE.BoxGeometry(3.2, 0.12, width + 0.02);
    skirtL.translate(0, 0.34, 0);
    trimParts.push(fBumper, rBumper, grille, skirtL);

    [-0.64, 0.64].forEach((lz) => {
      const hl = new THREE.BoxGeometry(0.1, 0.18, 0.32);
      hl.translate(2.38, 0.86, lz);
      frontLightParts.push(hl);
      const tl = new THREE.BoxGeometry(0.08, 0.38, 0.18);
      tl.translate(-2.41, 0.96, lz * 1.18);
      rearLightParts.push(tl);
    });
  } else if (isSedan) {
    // Sleek European compact sedan (VW Passat / BMW 3er proportions)
    const lowerProfile = createExtrudedProfile([
      [-2.12, 0.30],
      [-2.14, 0.86],
      [-1.92, 0.98],
      [-1.18, 1.00],
      [1.02, 0.98],
      [1.96, 0.84],
      [2.13, 0.64],
      [2.11, 0.30]
    ], width - 0.04, 0.06);
    bodyParts.push(lowerProfile);

    // Tapered cabin greenhouse (narrower than lower shoulders)
    const cabinProfile = createExtrudedProfile([
      [-1.42, 0.92],
      [-0.78, 1.44],
      [0.34, 1.44],
      [0.98, 0.92]
    ], width - 0.28, 0.05);
    bodyParts.push(cabinProfile);

    // Angled glossy dark-tinted windshield + rear window + side windows
    const ws = new THREE.BoxGeometry(0.08, 0.62, width - 0.36);
    ws.rotateZ(0.84);
    ws.translate(0.66, 1.19, 0);
    const rw = new THREE.BoxGeometry(0.08, 0.62, width - 0.36);
    rw.rotateZ(-0.82);
    rw.translate(-1.08, 1.19, 0);
    const sideGlass = new THREE.BoxGeometry(1.52, 0.42, width - 0.22);
    sideGlass.translate(-0.22, 1.17, 0);
    glassParts.push(ws, rw, sideGlass);

    // Side mirrors (stalk + aerodynamic cap)
    [-1, 1].forEach((side) => {
      const stalk = new THREE.BoxGeometry(0.08, 0.05, 0.14);
      stalk.translate(0.68, 0.99, side * (width / 2 - 0.02));
      const mCap = new RoundedBoxGeometry(0.18, 0.11, 0.13, 1, 0.03);
      mCap.translate(0.64, 1.02, side * (width / 2 + 0.09));
      bodyParts.push(mCap);
      trimParts.push(stalk);
    });

    // Bumpers, front grille, horizontal chrome bar & wheel arch skirts
    const fBumper = new RoundedBoxGeometry(0.24, 0.22, width + 0.02, 1, 0.04);
    fBumper.translate(2.08, 0.38, 0);
    const rBumper = new RoundedBoxGeometry(0.24, 0.22, width + 0.02, 1, 0.04);
    rBumper.translate(-2.08, 0.38, 0);
    const grille = new THREE.BoxGeometry(0.08, 0.22, width * 0.46);
    grille.translate(2.14, 0.56, 0);
    const skirt = new THREE.BoxGeometry(2.6, 0.09, width + 0.01);
    skirt.translate(0, 0.28, 0);
    // Subtle dark wheel arch cutouts (gives crisp wheel-well grounding!)
    [-wheelX, wheelX].forEach((wx) => {
      [-1, 1].forEach((side) => {
        const well = new THREE.CylinderGeometry(0.36, 0.36, 0.16, 12);
        well.rotateX(Math.PI / 2);
        well.translate(wx, 0.33, side * (width / 2 - 0.06));
        trimParts.push(well);
      });
    });
    trimParts.push(fBumper, rBumper, grille, skirt);

    [-0.58, 0.58].forEach((lz) => {
      const hl = new THREE.BoxGeometry(0.12, 0.12, 0.34);
      hl.translate(2.1, 0.66, lz);
      frontLightParts.push(hl);
      const tl = new THREE.BoxGeometry(0.1, 0.12, 0.38);
      tl.translate(-2.12, 0.72, lz);
      rearLightParts.push(tl);
    });
  } else {
    // Sleek European compact hatchback (VW Golf / Polo proportions)
    const lowerProfile = createExtrudedProfile([
      [-1.86, 0.30],
      [-1.90, 0.90],
      [-1.72, 1.00],
      [0.92, 0.98],
      [1.72, 0.84],
      [1.89, 0.64],
      [1.87, 0.30]
    ], width - 0.04, 0.06);
    bodyParts.push(lowerProfile);

    const cabinProfile = createExtrudedProfile([
      [-1.74, 0.92],
      [-1.42, 1.44],
      [0.26, 1.44],
      [0.86, 0.92]
    ], width - 0.26, 0.05);
    bodyParts.push(cabinProfile);

    // Angled windshield + steep hatchback rear glass + side window band
    const ws = new THREE.BoxGeometry(0.08, 0.64, width - 0.34);
    ws.rotateZ(0.79);
    ws.translate(0.56, 1.2, 0);
    const rw = new THREE.BoxGeometry(0.08, 0.56, width - 0.36);
    rw.rotateZ(-0.54);
    rw.translate(-1.58, 1.19, 0);
    const sideGlass = new THREE.BoxGeometry(1.66, 0.42, width - 0.2);
    sideGlass.translate(-0.5, 1.17, 0);
    glassParts.push(ws, rw, sideGlass);

    // Side mirrors
    [-1, 1].forEach((side) => {
      const stalk = new THREE.BoxGeometry(0.08, 0.05, 0.14);
      stalk.translate(0.58, 0.98, side * (width / 2 - 0.02));
      const mCap = new RoundedBoxGeometry(0.16, 0.11, 0.12, 1, 0.03);
      mCap.translate(0.54, 1.01, side * (width / 2 + 0.085));
      bodyParts.push(mCap);
      trimParts.push(stalk);
    });

    // Bumpers, grille, skirts & wheel arches
    const fBumper = new RoundedBoxGeometry(0.22, 0.22, width + 0.02, 1, 0.04);
    fBumper.translate(1.84, 0.38, 0);
    const rBumper = new RoundedBoxGeometry(0.22, 0.22, width + 0.02, 1, 0.04);
    rBumper.translate(-1.84, 0.38, 0);
    const grille = new THREE.BoxGeometry(0.08, 0.2, width * 0.46);
    grille.translate(1.9, 0.56, 0);
    const skirt = new THREE.BoxGeometry(2.3, 0.09, width + 0.01);
    skirt.translate(0, 0.28, 0);
    [-wheelX, wheelX].forEach((wx) => {
      [-1, 1].forEach((side) => {
        const well = new THREE.CylinderGeometry(0.35, 0.35, 0.16, 12);
        well.rotateX(Math.PI / 2);
        well.translate(wx, 0.33, side * (width / 2 - 0.06));
        trimParts.push(well);
      });
    });
    trimParts.push(fBumper, rBumper, grille, skirt);

    [-0.56, 0.56].forEach((lz) => {
      const hl = new THREE.BoxGeometry(0.12, 0.12, 0.32);
      hl.translate(1.86, 0.66, lz);
      frontLightParts.push(hl);
      const tl = new THREE.BoxGeometry(0.1, 0.14, 0.34);
      tl.translate(-1.88, 0.72, lz);
      rearLightParts.push(tl);
    });
  }

  // Front & rear German EU license plates (merged into 1 draw call!)
  const fPlate = new THREE.PlaneGeometry(0.48, 0.12);
  fPlate.rotateY(Math.PI / 2);
  fPlate.translate(halfL + 0.06, 0.42, 0);
  const rPlate = new THREE.PlaneGeometry(0.48, 0.12);
  rPlate.rotateY(-Math.PI / 2);
  rPlate.translate(-halfL - 0.06, isVan ? 0.48 : 0.46, 0);
  plateParts.push(fPlate, rPlate);

  const built = {
    body: mergeParts(bodyParts),
    glass: mergeParts(glassParts),
    trim: mergeParts(trimParts),
    lightsFront: mergeParts(frontLightParts),
    lightsRear: mergeParts(rearLightParts),
    plates: mergeParts(plateParts),
    length,
    width,
    halfL,
    wheelX,
    wheelZ
  };
  _archetypeGeoCache.set(key, built);
  return built;
}

/**
 * Creates a sleek, batched, cached European vehicle rig with grounded contact shadow.
 * Can be reused for live traffic, parked street cars, and distant boulevard traffic.
 */
export function createEuropeanCarRig(
  type = 'hatchback',
  color = EUROPEAN_PAINT_PALETTE.silver,
  { dynamicLights = false, includeBeam = false } = {}
) {
  const M = getSharedCarMaterials();
  const WG = getSharedWheelGeos();
  const arch = getCarArchetypeGeos(type);
  const isVan = type === 'dhl';
  const bodyHex =
    type === 'dhl' ? EUROPEAN_PAINT_PALETTE.dhl
      : type === 'polizei' ? EUROPEAN_PAINT_PALETTE.polizei
        : color;

  const g = new THREE.Group();
  g.userData._newTree = true;
  g.userData._hasContactShadow = true;

  // Grounded soft radial contact shadow decal beneath car
  g.add(createContactShadowMesh(arch.length * 1.12, arch.width * 1.16, 0.58, 0, 0.018, 0));

  // Procedural fallback group hidden seamlessly once the cached GLB attaches
  const proceduralGroup = new THREE.Group();
  g.add(proceduralGroup);

  // Core merged meshes (6 lean draw calls total for fallback chassis)
  const bodyMesh = new THREE.Mesh(arch.body, getPaintMaterial(bodyHex, isVan));
  const glassMesh = new THREE.Mesh(arch.glass, M.glass);
  const trimMesh = new THREE.Mesh(arch.trim, M.darkTrim);
  const plateMesh = new THREE.Mesh(arch.plates, M.plate);

  const headMat = dynamicLights
    ? new THREE.MeshStandardMaterial({ color: '#fffbeb', emissive: '#fef9c3', emissiveIntensity: 0.65, roughness: 0.2 })
    : M.staticHead;
  const brakeMat = dynamicLights
    ? new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#ef4444', emissiveIntensity: 0.48, roughness: 0.25 })
    : M.staticTail;

  const hlMesh = new THREE.Mesh(arch.lightsFront, headMat);
  const tlMesh = new THREE.Mesh(arch.lightsRear, brakeMat);
  proceduralGroup.add(bodyMesh, glassMesh, trimMesh, plateMesh, hlMesh, tlMesh);

  // Special German liveries (DHL & Polizei fallback)
  let policeLamps = null;
  if (type === 'dhl') {
    const logoGeo = getDhlLogoGeo(arch.width);
    const logo = new THREE.Mesh(logoGeo, M.dhlLogo);
    proceduralGroup.add(logo);
  } else if (type === 'polizei') {
    const polGeo = getPolizeiSideGeo(arch.width);
    const strip = new THREE.Mesh(polGeo, M.polizeiLogo);
    const barBase = new THREE.Mesh(getPolizeiBarGeo(), M.darkTrim);
    barBase.position.set(-0.12, 1.50, 0);
    const blueL = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#2563eb', emissiveIntensity: 1.8 });
    const blueR = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#2563eb', emissiveIntensity: 0.4 });
    const lampGeo = getPolizeiLampGeo();
    const lampL = new THREE.Mesh(lampGeo, blueL);
    lampL.position.set(-0.12, 1.57, -0.28);
    const lampR = new THREE.Mesh(lampGeo, blueR);
    lampR.position.set(-0.12, 1.57, 0.28);
    proceduralGroup.add(strip, barBase, lampL, lampR);
    policeLamps = [blueL, blueR];
  }

  // Optional ground headlight beam (night/rain)
  if (includeBeam) {
    const beam = new THREE.Mesh(WG.beam, M.headBeam);
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(arch.halfL + 2.05, 0.026, 0);
    g.add(beam);
  }

  // Properly seated spinning fallback wheels
  const wheels = [];
  const wheelCoords = [
    [-arch.wheelX, arch.wheelZ],
    [-arch.wheelX, -arch.wheelZ],
    [arch.wheelX, arch.wheelZ],
    [arch.wheelX, -arch.wheelZ]
  ];
  for (let i = 0; i < wheelCoords.length; i++) {
    const [wx, wz] = wheelCoords[i];
    const wg = new THREE.Group();
    wg.position.set(wx, 0.315, wz);
    const t = new THREE.Mesh(WG.tire, M.tire);
    const r = new THREE.Mesh(WG.rim, M.rim);
    wg.add(t, r);
    wheels.push(wg);
    proceduralGroup.add(wg);
  }

  const rig = {
    group: g,
    wheels,
    wheelAxis: 'z',
    headMat,
    brakeMat,
    halfL: arch.halfL,
    width: arch.width,
    policeLamps
  };

  // Swap in real cached CC0 GLB vehicle (rotated +PI/2 so GLB +Z front faces +X lane travel)
  const glbFile = CAR_GLB_SPECS[type] || CAR_GLB_SPECS.sedan;
  if (glbFile) {
    loadNormalizedClone(glbFile, {
      targetLength: arch.length,
      rotationY: Math.PI / 2,
      alignBottom: true,
      maxEnvIntensity: 0.45,
      castShadow: false,
      receiveShadow: true
    }).then((glbWrap) => {
      if (!glbWrap || g.userData._disposed) return;
      proceduralGroup.visible = false;
      g.add(glbWrap);
      const glbWheels = [];
      for (let i = 0; i < GLB_WHEEL_NAMES.length; i++) {
        const w = glbWrap.getObjectByName(GLB_WHEEL_NAMES[i]);
        if (w) glbWheels.push(w);
      }
      if (glbWheels.length > 0) {
        rig.wheels = glbWheels;
        rig.wheelAxis = 'x';
      }
    });
  }

  return rig;
}

let _dhlLogoGeo = null;
function getDhlLogoGeo(width) {
  if (_dhlLogoGeo) return _dhlLogoGeo;
  const pL = new THREE.PlaneGeometry(1.85, 0.68);
  pL.translate(-0.62, 1.48, width / 2 + 0.02);
  const pR = new THREE.PlaneGeometry(1.85, 0.68);
  pR.rotateY(Math.PI);
  pR.translate(-0.62, 1.48, -(width / 2 + 0.02));
  _dhlLogoGeo = mergeParts([pL, pR]);
  return _dhlLogoGeo;
}

let _polSideGeo = null;
let _polBarGeo = null;
let _polLampGeo = null;
function getPolizeiSideGeo(width) {
  if (_polSideGeo) return _polSideGeo;
  const pL = new THREE.PlaneGeometry(1.85, 0.3);
  pL.translate(0, 0.66, width / 2 + 0.015);
  const pR = new THREE.PlaneGeometry(1.85, 0.3);
  pR.rotateY(Math.PI);
  pR.translate(0, 0.66, -(width / 2 + 0.015));
  _polSideGeo = mergeParts([pL, pR]);
  return _polSideGeo;
}
function getPolizeiBarGeo() {
  if (!_polBarGeo) _polBarGeo = markShared(new THREE.BoxGeometry(0.24, 0.08, 0.96));
  return _polBarGeo;
}
function getPolizeiLampGeo() {
  if (!_polLampGeo) _polLampGeo = markShared(new THREE.BoxGeometry(0.2, 0.12, 0.34));
  return _polLampGeo;
}

/* ==================================================================== */
/*  Upgraded German City Bus 42 Rig (Driver + Blinkers + Brake Lights)  */
/* ==================================================================== */

export function createUpgradedBus42({ destination = 'school', texturesSink = [] } = {}) {
  const M = getSharedCarMaterials();
  const group = new THREE.Group();
  group.userData._newTree = true;
  group.userData._hasContactShadow = true;

  // Grounded contact shadow decal beneath bus
  group.add(createContactShadowMesh(10.6, 2.75, 0.62, 0, 0.018, 0));

  const yellowMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.32, metalness: 0.18, envMapIntensity: 0.65 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.42, metalness: 0.08, envMapIntensity: 0.4 });
  const darkMat = M.darkTrim;
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.12,
    metalness: 0.62,
    transparent: true,
    opacity: 0.84,
    envMapIntensity: 0.82
  });
  const frontGlassMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.1,
    metalness: 0.45,
    transparent: true,
    opacity: 0.56,
    envMapIntensity: 0.78
  });
  const rimMat = M.rim;

  const headMat = new THREE.MeshStandardMaterial({ color: '#fffbeb', emissive: '#fef9c3', emissiveIntensity: 1.5 });
  const tailMat = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 1.1 });
  const blinkMat = new THREE.MeshStandardMaterial({ color: '#fb923c', emissive: '#f97316', emissiveIntensity: 0.15 });

  // Lower skirt & yellow body
  const skirt = new THREE.Mesh(new RoundedBoxGeometry(9.8, 0.46, 2.38, 2, 0.06), darkMat);
  skirt.position.set(0, 0.56, 0);
  const lower = new THREE.Mesh(new RoundedBoxGeometry(9.9, 1.08, 2.42, 3, 0.12), yellowMat);
  lower.position.set(0, 1.26, 0);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(9.94, 0.14, 2.45), whiteMat);
  stripe.position.set(0, 1.5, 0);
  const roof = new THREE.Mesh(new RoundedBoxGeometry(9.35, 0.62, 2.34, 3, 0.14), whiteMat);
  roof.position.set(-0.22, 2.68, 0);
  const visor = new THREE.Mesh(new RoundedBoxGeometry(1.15, 0.54, 2.28, 3, 0.12), yellowMat);
  visor.position.set(4.32, 2.6, 0);
  visor.rotation.z = -0.22;
  group.add(skirt, lower, stripe, roof, visor);

  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.88, 2.46), glassMat);
  sideGlass.position.set(-0.9, 2.04, 0);
  group.add(sideGlass);
  [-4.1, -2.55, -1.0, 0.55, 2.05].forEach((px) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.92, 2.5), yellowMat);
    pillar.position.set(px, 2.04, 0);
    group.add(pillar);
  });

  const windshield = new THREE.Mesh(new RoundedBoxGeometry(0.12, 1.32, 2.18, 2, 0.05), frontGlassMat);
  windshield.position.set(4.92, 1.98, 0);
  windshield.rotation.z = 0.06;
  group.add(windshield);

  const driver = new THREE.Group();
  driver.position.set(4.15, 1.25, -0.52);
  const drvTorso = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.52, 0.42),
    new THREE.MeshStandardMaterial({ color: '#1e3a8a', roughness: 0.8 })
  );
  drvTorso.position.y = 0.28;
  const drvHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 10, 8),
    new THREE.MeshStandardMaterial({ color: '#e6b89c', roughness: 0.75 })
  );
  drvHead.position.y = 0.68;
  const drvCap = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.26), darkMat);
  drvCap.position.set(0.03, 0.8, 0);
  const wheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 6, 14), darkMat);
  wheelRing.position.set(0.36, 0.36, 0);
  wheelRing.rotation.y = Math.PI / 2;
  wheelRing.rotation.x = 0.45;
  driver.add(drvTorso, drvHead, drvCap, wheelRing);
  group.add(driver);

  const destLabel = destination === 'work' ? 'TECHNOVA IT' : 'BERUFSSCHULE';
  const ledTex = M.busLedTex(destLabel);
  const ledPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.88, 0.36), new THREE.MeshBasicMaterial({ map: ledTex }));
  ledPlane.rotation.y = Math.PI / 2;
  ledPlane.position.set(4.97, 2.74, 0);
  group.add(ledPlane);

  const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.14), M.plate);
  frontPlate.rotation.y = Math.PI / 2;
  frontPlate.position.set(4.97, 0.66, 0);
  group.add(frontPlate);

  [-1.34, 1.34].forEach((mz) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.24), darkMat);
    arm.position.set(4.45, 2.15, mz * 0.92);
    const mirror = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.52, 0.12, 2, 0.03), darkMat);
    mirror.position.set(4.45, 2.06, mz);
    group.add(arm, mirror);
  });

  [-0.84, 0.84].forEach((lz) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.42), headMat);
    hl.position.set(4.96, 0.96, lz);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.24), tailMat);
    tl.position.set(-4.96, 1.12, lz);
    const fBlink = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.18), blinkMat);
    fBlink.position.set(4.97, 1.14, lz * 1.15);
    const rBlink = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.18), blinkMat);
    rBlink.position.set(-4.97, 1.38, lz * 1.15);
    group.add(hl, tl, fBlink, rBlink);
  });

  const doorLeft = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.98, 0.08), glassMat);
  doorLeft.position.set(3.25, 1.48, 1.22);
  const doorRight = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.98, 0.08), glassMat);
  doorRight.position.set(3.85, 1.48, 1.22);
  group.add(doorLeft, doorRight);

  const wheels = [];
  const tireGeo = new THREE.CylinderGeometry(0.49, 0.49, 0.3, 18);
  const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.32, 12);
  [[-3.15, 1.18], [-3.15, -1.18], [3.1, 1.18], [3.1, -1.18]].forEach(([wx, wz]) => {
    const wg = new THREE.Group();
    wg.position.set(wx, 0.49, wz);
    const tire = new THREE.Mesh(tireGeo, M.tire);
    tire.rotation.x = Math.PI / 2;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.x = Math.PI / 2;
    wg.add(tire, rim);
    wheels.push(wg);
    group.add(wg);
  });

  let doorOpen = 0;
  let targetDoor = 0;
  let blinkAccum = 0;

  return {
    group,
    wheels,
    doors: [doorLeft, doorRight],
    setDoorsOpen(open) {
      targetDoor = open ? 1 : 0;
    },
    update(deltaX, dt, { braking = false, hazards = false, night = 0 } = {}) {
      if (Math.abs(deltaX) > 0.0001) {
        const ang = deltaX / 0.49;
        wheels.forEach((w) => { w.rotation.z -= ang; });
      }
      doorOpen += (targetDoor - doorOpen) * Math.min(1, dt * 7);
      doorLeft.position.x = 3.25 - doorOpen * 0.48;
      doorRight.position.x = 3.85 + doorOpen * 0.48;

      headMat.emissiveIntensity = 0.8 + night * 1.4;
      tailMat.emissiveIntensity = braking ? 2.5 : 0.7 + night * 0.9;

      if (hazards) {
        blinkAccum += dt;
        const on = Math.floor(blinkAccum * 2.6) % 2 === 0;
        blinkMat.emissiveIntensity = on ? 2.6 : 0.1;
      } else {
        blinkMat.emissiveIntensity = 0.1;
      }
    }
  };
}

/* ==================================================================== */
/*  Living German Street Traffic + Cyclists                             */
/* ==================================================================== */

export class StreetLivingTraffic {
  constructor(parentGroup, texturesSink = []) {
    this._parent = parentGroup;
    this._textures = texturesSink;
    this._root = new THREE.Group();
    this._root.name = 'living-traffic';
    this._root.userData._newTree = true;
    parentGroup.add(this._root);

    this._cars = [];
    this._cyclists = [];
    this._policeTimer = 0;
    this._hornCooldown = 0;
    this._bellCooldown = 0;

    this._sharedMats = getSharedCarMaterials();
    this._sharedGeos = getSharedWheelGeos();

    this._spawnVehicles();
    this._spawnCyclists();
  }

  _spawnVehicles() {
    // Eastbound (+1, z = -0.35) and Westbound (-1, z = -3.15)
    // Authentic European paint palette
    const specs = [
      { dir: 1,  z: -0.35, x: -34, type: 'sedan',     color: EUROPEAN_PAINT_PALETTE.anthracite, maxSpeed: 8.2 },
      { dir: 1,  z: -0.35, x: -58, type: 'dhl',       color: EUROPEAN_PAINT_PALETTE.dhl,        maxSpeed: 7.4 },
      { dir: 1,  z: -0.35, x: 34,  type: 'hatchback', color: EUROPEAN_PAINT_PALETTE.burgundy,   maxSpeed: 8.6 },
      { dir: -1, z: -3.15, x: 26,  type: 'hatchback', color: EUROPEAN_PAINT_PALETTE.pearl,      maxSpeed: 8.4 },
      { dir: -1, z: -3.15, x: 52,  type: 'polizei',   color: EUROPEAN_PAINT_PALETTE.polizei,    maxSpeed: 8.8 },
      { dir: -1, z: -3.15, x: -24, type: 'sedan',     color: EUROPEAN_PAINT_PALETTE.navy,       maxSpeed: 8.0 }
    ];

    specs.forEach((sp) => {
      const meshRig = createEuropeanCarRig(sp.type, sp.color, {
        dynamicLights: true,
        includeBeam: true
      });
      meshRig.group.position.set(sp.x, 0, sp.z);
      meshRig.group.rotation.y = sp.dir > 0 ? 0 : Math.PI;
      this._root.add(meshRig.group);

      this._cars.push({
        ...meshRig,
        rig: meshRig,
        dir: sp.dir,
        z: sp.z,
        x: sp.x,
        speed: sp.maxSpeed * 0.65,
        maxSpeed: sp.maxSpeed,
        braking: false
      });
    });
  }

  _buildCyclist(jacketColor, bikeColor) {
    const g = new THREE.Group();
    g.userData._newTree = true;
    g.userData._hasContactShadow = true;

    g.add(createContactShadowMesh(1.55, 0.56, 0.44, 0, 0.012, 0));

    const frameMat = new THREE.MeshStandardMaterial({ color: bikeColor, roughness: 0.3, metalness: 0.48, envMapIntensity: 0.7 });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#e5b899', roughness: 0.78 });
    const jacketMat = new THREE.MeshStandardMaterial({ color: jacketColor, roughness: 0.8 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35, envMapIntensity: 0.45 });
    const lampMat = new THREE.MeshStandardMaterial({ color: '#fffbeb', emissive: '#fef9c3', emissiveIntensity: 1.4 });

    const frontW = new THREE.Mesh(this._sharedGeos.bikeWheel, this._sharedMats.tire);
    frontW.position.set(0.55, 0.34, 0);
    const rearW = new THREE.Mesh(this._sharedGeos.bikeWheel, this._sharedMats.tire);
    rearW.position.set(-0.55, 0.34, 0);

    const topTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.88, 6), frameMat);
    topTube.rotation.z = Math.PI / 2;
    topTube.position.set(0.02, 0.76, 0);
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.68, 6), frameMat);
    fork.position.set(0.46, 0.65, 0);
    fork.rotation.z = 0.28;
    const seatPost = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.62, 6), frameMat);
    seatPost.position.set(-0.24, 0.64, 0);
    seatPost.rotation.z = 0.2;
    const handleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 6), this._sharedMats.darkTrim);
    handleBar.rotation.x = Math.PI / 2;
    handleBar.position.set(0.38, 0.98, 0);
    const frontLamp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.06), lampMat);
    frontLamp.position.set(0.52, 0.92, 0);

    const torso = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.5, 0.34, 2, 0.06), jacketMat);
    torso.position.set(-0.08, 1.24, 0);
    torso.rotation.z = -0.28;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), skinMat);
    head.position.set(0.04, 1.58, 0);
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      helmetMat
    );
    helmet.position.set(0.04, 1.6, 0);

    const legGeo = new THREE.CylinderGeometry(0.056, 0.046, 0.52, 7);
    const legL = new THREE.Group();
    legL.position.set(-0.18, 0.96, 0.12);
    const legLMesh = new THREE.Mesh(legGeo, pantsMat);
    legLMesh.position.y = -0.26;
    legL.add(legLMesh);

    const legR = new THREE.Group();
    legR.position.set(-0.18, 0.96, -0.12);
    const legRMesh = new THREE.Mesh(legGeo, pantsMat);
    legRMesh.position.y = -0.26;
    legR.add(legRMesh);

    g.add(frontW, rearW, topTube, fork, seatPost, handleBar, frontLamp, torso, head, helmet, legL, legR);
    return { group: g, frontW, rearW, legL, legR, phase: Math.random() * 6 };
  }

  _spawnCyclists() {
    const specs = [
      { x: -38, speed: 4.5, jacket: '#0284c7', bike: '#dc2626' },
      { x: 18,  speed: 4.1, jacket: '#15803d', bike: '#1e293b' }
    ];
    specs.forEach((sp) => {
      const rig = this._buildCyclist(sp.jacket, sp.bike);
      rig.group.position.set(sp.x, 0.146, 2.58);
      this._root.add(rig.group);
      this._cyclists.push({
        ...rig,
        x: sp.x,
        speed: sp.speed,
        maxSpeed: sp.speed
      });
    });
  }

  isBlocked(x, z, r = 0.34) {
    for (const car of this._cars) {
      if (
        x + r > car.x - car.halfL &&
        x - r < car.x + car.halfL &&
        z + r > car.z - car.width / 2 - 0.1 &&
        z - r < car.z + car.width / 2 + 0.1
      ) {
        return true;
      }
    }
    return false;
  }

  update(dt, {
    carLight = 'green',
    playerPos = null,
    busX = -46,
    busVisible = false,
    rain = 0,
    night = 0,
    onHorn = null,
    onBell = null
  } = {}) {
    this._hornCooldown = Math.max(0, this._hornCooldown - dt);
    this._bellCooldown = Math.max(0, this._bellCooldown - dt);
    this._policeTimer += dt;

    const beamOp = Math.min(0.65, night * 0.55 + rain * 0.2);
    this._sharedMats.headBeam.opacity = beamOp;

    const mustStopAtLight = carLight === 'red' || carLight === 'redYellow' || carLight === 'yellow';

    for (let i = 0; i < this._cars.length; i++) {
      const car = this._cars[i];
      let targetSpeed = car.maxSpeed * (1 - rain * 0.18);
      let triggeredHorn = false;

      if (mustStopAtLight) {
        if (car.dir > 0) {
          const distToLine = -0.6 - (car.x + car.halfL);
          if (distToLine > -0.35 && distToLine < 11.5) {
            if (distToLine < 0.8) targetSpeed = 0;
            else targetSpeed = Math.min(targetSpeed, distToLine * 0.85);
          }
        } else {
          const distToLine = (car.x - car.halfL) - 4.6;
          if (distToLine > -0.35 && distToLine < 11.5) {
            if (distToLine < 0.8) targetSpeed = 0;
            else targetSpeed = Math.min(targetSpeed, distToLine * 0.85);
          }
        }
      }

      for (let j = 0; j < this._cars.length; j++) {
        const other = this._cars[j];
        if (other === car || other.dir !== car.dir) continue;
        const gap = car.dir > 0
          ? (other.x - other.halfL) - (car.x + car.halfL)
          : (car.x - car.halfL) - (other.x + other.halfL);
        if (gap > -1.0 && gap < 10.0) {
          if (gap < 2.2) targetSpeed = 0;
          else targetSpeed = Math.min(targetSpeed, (gap - 1.8) * 1.15);
        }
      }

      if (car.dir > 0 && busVisible) {
        const busRear = busX - 5.1;
        const gapToBus = busRear - (car.x + car.halfL);
        if (gapToBus > -1.5 && gapToBus < 12.5) {
          if (gapToBus < 2.4) targetSpeed = 0;
          else targetSpeed = Math.min(targetSpeed, (gapToBus - 2.0) * 1.0);
        }
      }

      if (playerPos && Math.abs(playerPos.z - car.z) < 1.35) {
        const distToPlayer = car.dir > 0
          ? playerPos.x - (car.x + car.halfL)
          : (car.x - car.halfL) - playerPos.x;
        if (distToPlayer > -0.4 && distToPlayer < 7.5) {
          targetSpeed = 0;
          if (car.speed > 1.8 && distToPlayer < 6.0 && this._hornCooldown <= 0) {
            triggeredHorn = true;
          }
        }
      }

      if (triggeredHorn) {
        this._hornCooldown = 4.2;
        onHorn?.();
      }

      const accel = targetSpeed < car.speed ? 10.5 : 4.2;
      car.speed += (targetSpeed - car.speed) * Math.min(1, dt * accel);
      if (car.speed < 0.05 && targetSpeed === 0) car.speed = 0;
      car.braking = targetSpeed < car.speed - 0.35 || car.speed < 0.15;

      const dx = car.dir * car.speed * dt;
      car.x += dx;

      if (car.dir > 0 && car.x > 64) car.x = -64;
      else if (car.dir < 0 && car.x < -64) car.x = 64;

      car.group.position.x = car.x;

      const rot = Math.abs(dx) / 0.315;
      const rig = car.rig || car;
      if (rig.wheelAxis === 'x') {
        for (let w = 0; w < rig.wheels.length; w++) rig.wheels[w].rotation.x += rot;
      } else {
        for (let w = 0; w < rig.wheels.length; w++) rig.wheels[w].rotation.z -= rot;
      }

      car.headMat.emissiveIntensity = 0.35 + night * 1.7 + rain * 0.5;
      car.brakeMat.emissiveIntensity = car.braking ? 2.4 : 0.35 + night * 0.9;

      if (car.policeLamps) {
        const flash = Math.floor(this._policeTimer * 5) % 2 === 0;
        car.policeLamps[0].emissiveIntensity = flash ? 2.2 : 0.35;
        car.policeLamps[1].emissiveIntensity = flash ? 0.35 : 2.2;
      }
    }

    for (let i = 0; i < this._cyclists.length; i++) {
      const cyc = this._cyclists[i];
      let targetSpd = cyc.maxSpeed * (1 - rain * 0.2);

      if (playerPos && Math.abs(playerPos.z - 2.58) < 0.88) {
        const ahead = playerPos.x - cyc.x;
        if (ahead > 0 && ahead < 6.5) {
          targetSpd = ahead < 2.2 ? 0 : 1.3;
          if (this._bellCooldown <= 0 && ahead < 5.5) {
            this._bellCooldown = 4.5;
            onBell?.();
          }
        }
      }

      cyc.speed += (targetSpd - cyc.speed) * Math.min(1, dt * 7);
      const dx = cyc.speed * dt;
      cyc.x += dx;
      if (cyc.x > 58) cyc.x = -58;
      cyc.group.position.x = cyc.x;

      if (cyc.speed > 0.1) {
        const wRot = dx / 0.32;
        cyc.frontW.rotation.z -= wRot;
        cyc.rearW.rotation.z -= wRot;
        cyc.phase += dx * 2.8;
        cyc.legL.rotation.z = Math.sin(cyc.phase) * 0.45;
        cyc.legR.rotation.z = -Math.sin(cyc.phase) * 0.45;
      }
    }
  }

  dispose() {
    for (let i = 0; i < this._cars.length; i++) {
      if (this._cars[i]?.group?.userData) this._cars[i].group.userData._disposed = true;
    }
    this._root.traverse((o) => {
      safeDisposeGeo(o.geometry);
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach((m) => safeDisposeMat(m));
        else safeDisposeMat(o.material);
      }
    });
    this._parent?.remove(this._root);
    this._cars = [];
    this._cyclists = [];
  }
}
