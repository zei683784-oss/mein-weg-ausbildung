import * as THREE from 'three';

const FACADE_COLORS = [
  '#d9c39b', '#c8b898', '#a8b5a2', '#d4a585',
  '#e0d3b8', '#b5a394', '#c9b896', '#d1a67a'
];

const BASE_COLORS = ['#7a6b58', '#5f5547', '#6e5f4a', '#6b5a45'];

const ROOF_COLORS = ['#8c4a2b', '#7a3d22', '#9a5a3a', '#5c4a3d'];

function makeRandom(seed) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

export function createAltbauBuilding({
  width, height, depth,
  facingSign,
  litWindows,
  seed,
  colorIndex,
  hasBalcony = false,
  hasDormer = true,
  canvasTexFn,
}) {
  const rng = makeRandom(seed);
  const group = new THREE.Group();

  const facadeColor = FACADE_COLORS[colorIndex % FACADE_COLORS.length];
  const baseColor = BASE_COLORS[colorIndex % BASE_COLORS.length];
  const roofColor = ROOF_COLORS[colorIndex % ROOF_COLORS.length];

  const facadeMat = new THREE.MeshStandardMaterial({ color: facadeColor, roughness: 0.88 });
  const baseMat = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.92 });
  const roofMat = new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.85 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#f0ece4', roughness: 0.65 });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#fafafa', roughness: 0.45 });
  const sillMat = new THREE.MeshStandardMaterial({ color: '#e8e4dc', roughness: 0.65 });
  const railingMat = new THREE.MeshStandardMaterial({ color: '#2c3140', roughness: 0.4, metalness: 0.6 });

  // === Stone Base (Sockel) ===
  const baseH = 1.3;
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.08, baseH, depth + 0.08),
    baseMat
  );
  base.position.y = baseH / 2;
  group.add(base);

  // === Main Body (Putz) ===
  const bodyH = height - baseH;
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(width, bodyH, depth),
    facadeMat
  );
  body.position.y = baseH + bodyH / 2;
  group.add(body);

  // === Floors ===
  const floorH = 2.85;
  const floorCount = Math.max(2, Math.floor((bodyH - 0.4) / floorH));

  // === Cornices between floors ===
  for (let i = 1; i < floorCount; i++) {
    const y = baseH + i * floorH;
    const cornice = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.14, 0.09, depth + 0.14),
      trimMat
    );
    cornice.position.y = y - 0.02;
    group.add(cornice);
  }

  // Top cornice
  const topCornice = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.22, 0.16, depth + 0.22),
    trimMat
  );
  topCornice.position.y = height;
  group.add(topCornice);

  // === Windows ===
  const winW = 1.0;
  const winH = 1.55;
  const cols = Math.max(2, Math.floor(width / 2.3));
  const winZ = facingSign * (depth / 2 + 0.015);

  for (let r = 0; r < floorCount; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = -width / 2 + (width / (cols + 1)) * (c + 1);
      const wy = baseH + 0.6 + r * floorH + winH / 2;
      if (wy + winH / 2 > height - 0.3) continue;

      // Outer frame
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(winW + 0.16, winH + 0.16, 0.12),
        frameMat
      );
      frame.position.set(wx, wy, winZ);
      group.add(frame);

      // Glass
      const isLit = litWindows && rng() > 0.3;
      const glassMat = new THREE.MeshStandardMaterial({
        color: isLit ? '#fef3c7' : '#1a2634',
        emissive: isLit ? '#f59e0b' : '#000000',
        emissiveIntensity: isLit ? 0.9 : 0,
        roughness: 0.12,
        metalness: 0.15,
      });
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(winW, winH, 0.14),
        glassMat
      );
      glass.position.set(wx, wy, winZ + facingSign * 0.025);
      group.add(glass);

      // Vertical mullion
      const vBar = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, winH, 0.06),
        frameMat
      );
      vBar.position.set(wx, wy, winZ + facingSign * 0.04);
      group.add(vBar);

      // Horizontal transom (upper third, Altbau style)
      const hBar = new THREE.Mesh(
        new THREE.BoxGeometry(winW, 0.06, 0.06),
        frameMat
      );
      hBar.position.set(wx, wy + winH * 0.15, winZ + facingSign * 0.04);
      group.add(hBar);

      // Sill
      const sill = new THREE.Mesh(
        new THREE.BoxGeometry(winW + 0.32, 0.1, 0.18),
        sillMat
      );
      sill.position.set(wx, wy - winH / 2 - 0.06, winZ + facingSign * 0.045);
      group.add(sill);

      // Lintel (top decoration)
      const lintel = new THREE.Mesh(
        new THREE.BoxGeometry(winW + 0.28, 0.14, 0.1),
        trimMat
      );
      lintel.position.set(wx, wy + winH / 2 + 0.1, winZ + facingSign * 0.05);
      group.add(lintel);
    }
  }

  // === Pitched Roof ===
  const roofH = 2.8;
  const roofGroup = new THREE.Group();
  roofGroup.position.y = height + 0.1;

  const halfDepth = depth / 2 + 0.3;
  const slopeAngle = Math.atan2(roofH, halfDepth);
  const slopeLen = Math.hypot(roofH, halfDepth);
  const roofW = width + 0.6;

  [-1, 1].forEach((side) => {
    const roofPlane = new THREE.Mesh(
      new THREE.BoxGeometry(roofW, 0.1, slopeLen),
      roofMat
    );
    roofPlane.position.set(0, roofH / 2, side * halfDepth / 2);
    roofPlane.rotation.x = -side * slopeAngle;
    roofGroup.add(roofPlane);
  });

  const ridge = new THREE.Mesh(
    new THREE.BoxGeometry(roofW + 0.1, 0.14, 0.22),
    roofMat
  );
  ridge.position.y = roofH + 0.03;
  roofGroup.add(ridge);

  // Gable triangles
  [-1, 1].forEach((side) => {
    const shape = new THREE.Shape();
    shape.moveTo(-halfDepth, 0);
    shape.lineTo(halfDepth, 0);
    shape.lineTo(0, roofH);
    shape.lineTo(-halfDepth, 0);
    const gable = new THREE.Mesh(
      new THREE.ShapeGeometry(shape),
      new THREE.MeshStandardMaterial({
        color: facadeColor,
        roughness: 0.88,
        side: THREE.DoubleSide,
      })
    );
    gable.rotation.y = side * Math.PI / 2;
    gable.position.set(side * (width / 2 + 0.02), 0, 0);
    roofGroup.add(gable);
  });

  // === Dormer (Dachgaube) - very German! ===
  if (hasDormer) {
    const dormerCount = width > 9 ? 2 : 1;
    for (let d = 0; d < dormerCount; d++) {
      const dx = dormerCount === 1
        ? 0
        : (d === 0 ? -width * 0.22 : width * 0.22);
      const dW = 1.0;
      const dH = 1.1;
      const dD = 0.8;
      const dormerY = height + roofH * 0.35;
      const dormerZ = facingSign * (halfDepth * 0.55);

      // Dormer body
      const dormerBody = new THREE.Mesh(
        new THREE.BoxGeometry(dW, dH, dD),
        facadeMat
      );
      dormerBody.position.set(dx, dormerY, dormerZ);
      roofGroup.add(dormerBody);

      // Dormer window
      const dormerWin = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.8, 0.06),
        glassMat
      );
      dormerWin.position.set(dx, dormerY, dormerZ + facingSign * (dD / 2 + 0.01));
      roofGroup.add(dormerWin);

      // Dormer frame
      const dormerFrame = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.95, 0.05),
        frameMat
      );
      dormerFrame.position.set(dx, dormerY, dormerZ + facingSign * (dD / 2 + 0.02));
      roofGroup.add(dormerFrame);

      // Dormer mini-roof (triangular)
      const droofShape = new THREE.Shape();
      droofShape.moveTo(-dW / 2 - 0.15, 0);
      droofShape.lineTo(dW / 2 + 0.15, 0);
      droofShape.lineTo(0, 0.6);
      droofShape.lineTo(-dW / 2 - 0.15, 0);
      const droof = new THREE.Mesh(
        new THREE.ShapeGeometry(droofShape),
        roofMat
      );
      droof.rotation.y = facingSign > 0 ? 0 : Math.PI;
      droof.position.set(dx, dormerY + dH / 2 + 0.02, dormerZ + facingSign * (dD / 2));
      roofGroup.add(droof);
    }
  }

  group.add(roofGroup);

  // === Chimney ===
  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 1.6, 0.55),
    new THREE.MeshStandardMaterial({ color: '#8b4513', roughness: 0.92 })
  );
  chimney.position.set(width * 0.28, height + roofH * 0.75, -depth * 0.12);
  group.add(chimney);

  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 0.1, 0.65),
    new THREE.MeshStandardMaterial({ color: '#4b5563', roughness: 0.6 })
  );
  cap.position.set(width * 0.28, height + roofH * 0.75 + 0.85, -depth * 0.12);
  group.add(cap);

  // === Rainpipe ===
  const rainPipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, height, 10),
    new THREE.MeshStandardMaterial({
      color: '#4b5563',
      roughness: 0.35,
      metalness: 0.7,
    })
  );
  rainPipe.position.set(
    width / 2 - 0.12,
    height / 2,
    facingSign * (depth / 2 + 0.09)
  );
  group.add(rainPipe);

  // === Balcony (optional) ===
  if (hasBalcony) {
    const balcY = baseH + floorH + 0.5;
    const balcW = 2.2;
    const balcD = 1.0;
    const balcX = -width / 2 + 2.6;

    const balcFloor = new THREE.Mesh(
      new THREE.BoxGeometry(balcW, 0.1, balcD),
      new THREE.MeshStandardMaterial({ color: '#d4d4d4', roughness: 0.7 })
    );
    balcFloor.position.set(balcX, balcY, facingSign * (depth / 2 + balcD / 2));
    group.add(balcFloor);

    const balcRailZ = facingSign * (depth / 2 + balcD);
    const topRail = new THREE.Mesh(
      new THREE.BoxGeometry(balcW, 0.05, 0.05),
      railingMat
    );
    topRail.position.set(balcX, balcY + 0.95, balcRailZ);
    group.add(topRail);

    for (let i = 0; i <= 10; i++) {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.03, 0.95, 0.03),
        railingMat
      );
      bar.position.set(
        balcX - balcW / 2 + i * (balcW / 10),
        balcY + 0.475,
        balcRailZ
      );
      group.add(bar);
    }

    [-1, 1].forEach((side) => {
      const sideTop = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.05, balcD),
        railingMat
      );
      sideTop.position.set(
        balcX + side * balcW / 2,
        balcY + 0.95,
        facingSign * (depth / 2 + balcD / 2)
      );
      group.add(sideTop);
    });
  }

  return group;
}

export function buildGermanStreetBuildingsV2(streetGroup, canvasTexFn, texturesArr, litWindows) {
  if (!streetGroup) return;

  // Near side (z = 9.5, facing -Z)
  const nearSpecs = [
    { x: -26,    z: 9.5, w: 9.0,  h: 10.5, balcony: false },
    { x: -15.5,  z: 9.5, w: 10.5, h: 11.2, balcony: true  },
    { x: -5.2,   z: 9.5, w: 9.6,  h: 10.2, balcony: true  },
    { x: 6.5,    z: 9.5, w: 10.5, h: 11.0, balcony: false },
    { x: 17.5,   z: 9.5, w: 10.2, h: 10.4, balcony: true  },
    { x: 28.5,   z: 9.5, w: 10.5, h: 11.2, balcony: false },
  ];

  nearSpecs.forEach((spec, i) => {
    const b = createAltbauBuilding({
      width: spec.w,
      height: spec.h,
      depth: 6.2,
      facingSign: -1,
      litWindows,
      seed: 100 + i * 37,
      colorIndex: i,
      hasBalcony: spec.balcony,
      hasDormer: true,
      canvasTexFn,
    });
    b.position.set(spec.x, 0, spec.z);
    streetGroup.add(b);
  });

  // Far side (z = -13.8, facing +Z)
  for (let i = 0; i < 7; i++) {
    const x = -30 + i * 10.2;
    const b = createAltbauBuilding({
      width: 9.6,
      height: 9.8 + (i % 3) * 1.4,
      depth: 6.2,
      facingSign: 1,
      litWindows,
      seed: 200 + i * 53,
      colorIndex: (i + 2),
      hasBalcony: i % 2 === 0,
      hasDormer: true,
      canvasTexFn,
    });
    b.position.set(x, 0, -13.8);
    streetGroup.add(b);
  }
}
