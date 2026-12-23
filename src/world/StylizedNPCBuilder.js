import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  markShared,
  createContactShadowMesh
} from '../core/GraphicsCache.js';

/* ============================================================================
 * StylizedNPCBuilder.js
 * Shared cached low-poly proportional human builder for Street, Classroom R204,
 * Office (TechNova IT), and roaming EDEKA/Office NPCs.
 *  - ALL geometries & palette materials are cached ONCE at module level and
 *    tagged `userData._sharedCache = true` for zero-leak scene disposal.
 *  - Tapered torso/jacket/hoodie, trousers, shoes, tapered limbs, distinct
 *    hairstyles/caps, backpack/laptop bag, and clean subtle eyes/brows.
 *  - Grounded soft contact shadow plane directly beneath every NPC.
 * ============================================================================ */

const COAT_PALETTE = [
  '#1e3a5f', '#3b4f6b', '#4a3728', '#334155', '#7f1d1d',
  '#1f4d3a', '#4c3f54', '#57534e', '#0369a1', '#9d174d',
  '#15803d', '#0f766e', '#9a3412', '#1e293b', '#374151'
];
const PANTS_PALETTE = ['#111827', '#1e293b', '#334155', '#292524', '#374151'];
const SKIN_PALETTE = ['#f1c7a6', '#ebc3a1', '#e3b28e', '#d69f78', '#c68b59'];
const HAIR_PALETTE = ['#1f1916', '#3b2416', '#4a3222', '#5c4033', '#78350f', '#8c6239', '#64748b'];
const CAP_PALETTE = ['#1e293b', '#334155', '#1d4ed8', '#7f1d1d', '#1f4d3a'];
const UMBRELLA_PALETTE = ['#dc2626', '#1d4ed8', '#0f172a', '#059669', '#d97706', '#6d28d9'];

function normalizeForMerge(rawGeo) {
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

function mergeNormalized(parts) {
  const normalized = parts.map((p) => {
    const n = normalizeForMerge(p);
    p.dispose();
    return n;
  });
  const merged = mergeGeometries(normalized, false);
  normalized.forEach((n) => n.dispose());
  return markShared(merged);
}

let _sharedGeos = null;
const _stdMatCache = new Map();

function getStdMat(hex, roughness = 0.8, metalness = 0, extra = '') {
  const key = `${hex}|${roughness}|${metalness}|${extra}`;
  const found = _stdMatCache.get(key);
  if (found) return found;
  const opts = { color: hex, roughness, metalness };
  if (extra === 'double') opts.side = THREE.DoubleSide;
  if (extra === 'glass') {
    opts.transparent = true;
    opts.opacity = 0.28;
  }
  const m = markShared(new THREE.MeshStandardMaterial(opts));
  _stdMatCache.set(key, m);
  return m;
}

function getSharedEmissiveMat(hex, emissive, intensity, key) {
  const fullKey = `em:${key}`;
  const found = _stdMatCache.get(fullKey);
  if (found) return found;
  const m = markShared(new THREE.MeshStandardMaterial({
    color: hex,
    emissive,
    emissiveIntensity: intensity,
    roughness: 0.35
  }));
  _stdMatCache.set(fullKey, m);
  return m;
}

export function getSharedNPCGeometries() {
  if (_sharedGeos) return _sharedGeos;

  // Tapered jacket/hoodie torso (broader shoulders, narrower waist, scaled slightly front/back)
  const chest = new THREE.CylinderGeometry(0.185, 0.145, 0.44, 10);
  chest.scale(1.06, 1, 0.62);
  chest.translate(0, 0.04, 0);
  const hip = new THREE.CylinderGeometry(0.146, 0.156, 0.16, 10);
  hip.scale(1.04, 1, 0.64);
  hip.translate(0, -0.22, 0);
  const torso = mergeNormalized([chest, hip]);

  // Collar / hoodie neck trim
  const collar = markShared(new THREE.TorusGeometry(0.088, 0.022, 6, 12));
  collar.rotateX(Math.PI / 2);

  // Neck
  const neck = markShared(new THREE.CylinderGeometry(0.046, 0.056, 0.1, 8));

  // Sculpted head (slightly ovoid)
  const head = markShared(new THREE.SphereGeometry(0.125, 12, 10));
  head.scale(0.95, 1.06, 0.98);

  // Subtle face eyes + brows (merged into two tiny cached geos)
  const eyeL = new THREE.SphereGeometry(0.013, 6, 5);
  eyeL.translate(-0.042, 0.014, 0.114);
  const eyeR = new THREE.SphereGeometry(0.013, 6, 5);
  eyeR.translate(0.042, 0.014, 0.114);
  const browL = new THREE.BoxGeometry(0.036, 0.008, 0.01);
  browL.rotateZ(0.08);
  browL.translate(-0.042, 0.036, 0.116);
  const browR = new THREE.BoxGeometry(0.036, 0.008, 0.01);
  browR.rotateZ(-0.08);
  browR.translate(0.042, 0.036, 0.116);
  const eyesAndBrows = mergeNormalized([eyeL, eyeR, browL, browR]);

  // Hair / Cap variants (all cached & merged)
  const hairCrop = markShared(
    new THREE.SphereGeometry(0.132, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.56)
  );
  hairCrop.scale(0.97, 1.02, 1.01);

  const partedTop = new THREE.SphereGeometry(0.135, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.6);
  partedTop.scale(0.99, 1.03, 1.03);
  const fringe = new THREE.BoxGeometry(0.19, 0.055, 0.08);
  fringe.rotateZ(0.16);
  fringe.translate(0.015, 0.072, 0.082);
  const hairParted = mergeNormalized([partedTop, fringe]);

  const bunBase = new THREE.SphereGeometry(0.132, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const bunKnob = new THREE.SphereGeometry(0.056, 8, 6);
  bunKnob.translate(0, 0.035, -0.135);
  const hairBun = mergeNormalized([bunBase, bunKnob]);

  const capDome = new THREE.SphereGeometry(0.136, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const capBrim = new THREE.BoxGeometry(0.18, 0.018, 0.11);
  capBrim.rotateX(0.14);
  capBrim.translate(0, 0.018, 0.132);
  const cap = mergeNormalized([capDome, capBrim]);

  const beanieTop = new THREE.SphereGeometry(0.137, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const beanieRim = new THREE.TorusGeometry(0.128, 0.022, 6, 14);
  beanieRim.rotateX(Math.PI / 2);
  beanieRim.translate(0, 0.012, 0);
  const beanie = mergeNormalized([beanieTop, beanieRim]);

  // Tapered arm sleeve + hand
  const upperArm = new THREE.CylinderGeometry(0.052, 0.044, 0.25, 8);
  upperArm.translate(0, -0.12, 0);
  const lowerArm = new THREE.CylinderGeometry(0.043, 0.033, 0.23, 8);
  lowerArm.translate(0, -0.34, 0);
  const armSleeve = mergeNormalized([upperArm, lowerArm]);

  const hand = markShared(new THREE.SphereGeometry(0.036, 8, 6));

  // Tapered standing trouser leg (thigh + calf)
  const thigh = new THREE.CylinderGeometry(0.072, 0.06, 0.34, 8);
  thigh.translate(0, -0.17, 0);
  const calf = new THREE.CylinderGeometry(0.058, 0.046, 0.34, 8);
  calf.translate(0, -0.5, 0);
  const legStanding = mergeNormalized([thigh, calf]);

  // Seated thigh & shin
  const seatedThigh = new THREE.CylinderGeometry(0.068, 0.058, 0.38, 8);
  seatedThigh.rotateX(Math.PI / 2);
  const seatedShin = new THREE.CylinderGeometry(0.056, 0.045, 0.38, 8);
  const legSeatedThigh = markShared(seatedThigh);
  const legSeatedShin = markShared(seatedShin);

  // Sculpted shoe
  const shoe = markShared(new RoundedBoxGeometry(0.115, 0.072, 0.21, 1, 0.02));

  // Bags & accessories
  const backpackBody = new RoundedBoxGeometry(0.25, 0.34, 0.12, 2, 0.035);
  const backpackPocket = new RoundedBoxGeometry(0.19, 0.15, 0.04, 1, 0.015);
  backpackPocket.translate(0, -0.06, -0.07);
  const backpack = mergeNormalized([backpackBody, backpackPocket]);

  const laptopBagBody = new RoundedBoxGeometry(0.08, 0.24, 0.31, 1, 0.018);
  const laptopStrap = new THREE.BoxGeometry(0.025, 0.42, 0.025);
  laptopStrap.rotateZ(0.28);
  laptopStrap.translate(0.05, 0.22, 0);
  const laptopBag = mergeNormalized([laptopBagBody, laptopStrap]);

  const shopBag = markShared(new RoundedBoxGeometry(0.22, 0.26, 0.11, 1, 0.018));
  const phone = markShared(new THREE.BoxGeometry(0.075, 0.13, 0.014));
  const tablet = markShared(new RoundedBoxGeometry(0.21, 0.016, 0.27, 1, 0.005));

  // Glasses (merged rim pair + bridge)
  const gL = new THREE.TorusGeometry(0.028, 0.0042, 5, 12);
  gL.translate(-0.042, 0.015, 0.126);
  const gR = new THREE.TorusGeometry(0.028, 0.0042, 5, 12);
  gR.translate(0.042, 0.015, 0.126);
  const gB = new THREE.BoxGeometry(0.03, 0.0045, 0.0045);
  gB.translate(0, 0.016, 0.128);
  const glasses = mergeNormalized([gL, gR, gB]);

  const smile = markShared(new THREE.BoxGeometry(0.044, 0.009, 0.01));

  // Umbrella
  const umbPole = markShared(new THREE.CylinderGeometry(0.013, 0.013, 0.85, 6));
  const umbCanopy = markShared(new THREE.CylinderGeometry(0.03, 0.56, 0.22, 8));

  _sharedGeos = {
    torso,
    collar,
    neck,
    head,
    eyesAndBrows,
    hairVariants: [hairCrop, hairParted, hairBun, cap, beanie],
    armSleeve,
    hand,
    legStanding,
    legSeatedThigh,
    legSeatedShin,
    shoe,
    backpack,
    laptopBag,
    shopBag,
    phone,
    tablet,
    glasses,
    smile,
    umbPole,
    umbCanopy
  };
  return _sharedGeos;
}

/**
 * Builds a proportional stylized human using shared cached geometries and
 * shared palette materials. Always returns pivots suitable for walking/idle animation.
 */
export function buildStylizedNPC(opts = {}) {
  const G = getSharedNPCGeometries();
  const idx = typeof opts.idx === 'number' ? opts.idx : 0;

  const coatHex = opts.shirtCol || opts.coatCol || COAT_PALETTE[idx % COAT_PALETTE.length];
  const pantsHex = opts.pantsCol || PANTS_PALETTE[idx % PANTS_PALETTE.length];
  const skinHex = opts.skinCol || SKIN_PALETTE[idx % SKIN_PALETTE.length];
  const hairHex = opts.hairCol || HAIR_PALETTE[idx % HAIR_PALETTE.length];
  const capHex = opts.capCol || CAP_PALETTE[idx % CAP_PALETTE.length];

  const coatMat = getStdMat(coatHex, 0.78);
  const pantsMat = getStdMat(pantsHex, 0.86);
  const skinMat = getStdMat(skinHex, 0.72);
  const hairMat = getStdMat(hairHex, 0.84);
  const capMat = getStdMat(capHex, 0.68);
  const collarMat = getStdMat(opts.collarCol || '#e2e8f0', 0.82);
  const shoeMat = getStdMat('#0f172a', 0.58);
  const eyeMat = getStdMat('#111827', 0.35);
  const smileMat = getStdMat('#a66454', 0.72);
  const bagDarkMat = getStdMat('#1e293b', 0.82);
  const bagAccentMat = getStdMat('#475569', 0.72);
  const edekaBagMat = getStdMat('#facc15', 0.72);

  const g = new THREE.Group();
  g.userData._newTree = true;

  const seated = Boolean(opts.seated);
  const yOff = seated ? -0.34 : 0;

  // Grounded soft radial contact shadow plane directly beneath feet
  const shadow = createContactShadowMesh(
    seated ? 0.76 : 0.68,
    seated ? 0.76 : 0.68,
    0.46,
    0,
    0.012,
    0
  );
  if (opts.includeShadow !== false) {
    g.add(shadow);
  }

  // Torso (jacket/hoodie) + collar + neck
  const baseTorsoY = 1.07 + yOff;
  const torso = new THREE.Mesh(G.torso, coatMat);
  torso.position.y = baseTorsoY;
  torso.castShadow = false;
  g.add(torso);

  const collar = new THREE.Mesh(G.collar, collarMat);
  collar.position.y = 1.335 + yOff;
  const neck = new THREE.Mesh(G.neck, skinMat);
  neck.position.y = 1.375 + yOff;
  g.add(collar, neck);

  // Head pivot (face features + distinct hairstyle or cap)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.505 + yOff, 0);

  const head = new THREE.Mesh(G.head, skinMat);
  const face = new THREE.Mesh(G.eyesAndBrows, eyeMat);
  const mouth = new THREE.Mesh(G.smile, smileMat);
  mouth.position.set(0, -0.044, 0.114);
  headPivot.add(head, face, mouth);

  const hairStyleIdx =
    typeof opts.hairStyle === 'number'
      ? Math.abs(opts.hairStyle) % G.hairVariants.length
      : idx % G.hairVariants.length;
  const isCapStyle = hairStyleIdx >= 3;
  const hairMesh = new THREE.Mesh(
    G.hairVariants[hairStyleIdx],
    isCapStyle ? capMat : hairMat
  );
  hairMesh.position.set(0, isCapStyle ? 0.028 : 0.022, -0.008);
  headPivot.add(hairMesh);

  if (opts.glasses) {
    const glassesMesh = new THREE.Mesh(G.glasses, getStdMat('#334155', 0.3, 0.65));
    headPivot.add(glassesMesh);
  }
  g.add(headPivot);

  // Optional commuter / student bags
  if (opts.hasBackpack) {
    const bp = new THREE.Mesh(G.backpack, bagDarkMat);
    bp.position.set(0, 1.1 + yOff, -0.145);
    g.add(bp);
  } else if (opts.hasLaptopBag) {
    const lb = new THREE.Mesh(G.laptopBag, bagAccentMat);
    lb.position.set(-0.22, 0.86 + yOff, -0.02);
    g.add(lb);
  }

  // Tapered articulated arms
  const armL = new THREE.Group();
  armL.position.set(-0.228, 1.285 + yOff, 0);
  const armLMesh = new THREE.Mesh(G.armSleeve, coatMat);
  const handL = new THREE.Mesh(G.hand, skinMat);
  handL.position.y = -0.455;
  armL.add(armLMesh, handL);

  const armR = new THREE.Group();
  armR.position.set(0.228, 1.285 + yOff, 0);
  const armRMesh = new THREE.Mesh(G.armSleeve, coatMat);
  const handR = new THREE.Mesh(G.hand, skinMat);
  handR.position.y = -0.455;
  armR.add(armRMesh, handR);

  if (seated) {
    armL.rotation.x = -0.58;
    armR.rotation.x = -0.58;
  }

  if (opts.hasBag) {
    const bag = new THREE.Mesh(G.shopBag, edekaBagMat);
    bag.position.set(0, -0.56, 0.02);
    armL.add(bag);
  }

  if (opts.hasPhone) {
    const phoneMat = getSharedEmissiveMat('#bae6fd', '#38bdf8', 1.1, 'phoneScreen');
    const phone = new THREE.Mesh(G.phone, phoneMat);
    phone.position.set(-0.05, -0.42, 0.09);
    phone.rotation.x = -0.65;
    armR.add(phone);
    armR.rotation.x = -0.92;
  }

  if (opts.hasTablet) {
    const tabMat = getSharedEmissiveMat('#38bdf8', '#0284c7', 0.72, 'tabletScreen');
    const tab = new THREE.Mesh(G.tablet, tabMat);
    tab.position.set(0, -0.44, 0.14);
    armR.add(tab);
    armR.rotation.x = -0.55;
  }

  // Tapered legs + shoes
  const legL = new THREE.Group();
  const legR = new THREE.Group();

  if (seated) {
    legL.position.set(-0.092, 0.46, 0);
    legR.position.set(0.092, 0.46, 0);
    [-1, 1].forEach((s) => {
      const leg = s < 0 ? legL : legR;
      const th = new THREE.Mesh(G.legSeatedThigh, pantsMat);
      th.position.set(0, 0, 0.14);
      const sh = new THREE.Mesh(G.legSeatedShin, pantsMat);
      sh.position.set(0, -0.22, 0.30);
      const shoe = new THREE.Mesh(G.shoe, shoeMat);
      shoe.position.set(0, -0.422, 0.34);
      leg.add(th, sh, shoe);
    });
  } else {
    legL.position.set(-0.092, 0.74, 0);
    legR.position.set(0.092, 0.74, 0);
    const legLMesh = new THREE.Mesh(G.legStanding, pantsMat);
    const shoeL = new THREE.Mesh(G.shoe, shoeMat);
    shoeL.position.set(0, -0.695, 0.045);
    legL.add(legLMesh, shoeL);

    const legRMesh = new THREE.Mesh(G.legStanding, pantsMat);
    const shoeR = new THREE.Mesh(G.shoe, shoeMat);
    shoeR.position.set(0, -0.695, 0.045);
    legR.add(legRMesh, shoeR);
  }

  // Optional rain-reactive umbrella (street only)
  let umbrella = null;
  if (opts.withUmbrella) {
    const umbMat = getStdMat(
      UMBRELLA_PALETTE[idx % UMBRELLA_PALETTE.length],
      0.55,
      0,
      'double'
    );
    umbrella = new THREE.Group();
    umbrella.position.set(0.24, 1.26, 0.14);
    const pole = new THREE.Mesh(G.umbPole, getStdMat('#334155', 0.4, 0.4));
    pole.position.y = 0.4;
    const canopy = new THREE.Mesh(G.umbCanopy, umbMat);
    canopy.position.y = 0.82;
    umbrella.add(pole, canopy);
    umbrella.scale.setScalar(0.001);
    umbrella.visible = false;
    g.add(umbrella);
  }

  g.add(armL, armR, legL, legR);

  return {
    group: g,
    torso,
    head: headPivot,
    headPivot,
    armL,
    armR,
    legL,
    legR,
    umbrella,
    shadow,
    baseY: baseTorsoY
  };
}
