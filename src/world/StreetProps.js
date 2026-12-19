import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createCanvasTexture } from './GermanWorldTextures.js';

const PI = Math.PI;

export function createStreetLamp() {
  const g = new THREE.Group();
  const matMetal = new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.4, metalness: 0.7 });
  const matLamp = new THREE.MeshStandardMaterial({
    color: '#fef9c3',
    emissive: '#fde047',
    emissiveIntensity: 0.35
  });

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 5.4, 10), matMetal);
  pole.position.y = 2.7;
  pole.castShadow = true;
  g.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.9), matMetal);
  arm.position.set(0, 5.35, 0.4);
  g.add(arm);

  const head = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.14, 0.55, 2, 0.04), matMetal);
  head.position.set(0, 5.3, 0.78);
  g.add(head);

  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.44), matLamp);
  bulb.position.set(0, 5.22, 0.78);
  g.add(bulb);

  return { group: g, lampMat: matLamp };
}

export function createTrafficLight() {
  const g = new THREE.Group();
  const matMetal = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.45, metalness: 0.5 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.8, 10), matMetal);
  pole.position.y = 1.9;
  g.add(pole);

  const box = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.92, 0.26, 2, 0.03), matMetal);
  box.position.set(0, 3.55, 0);
  g.add(box);

  const mk = (color, emissive, y, active) => {
    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive,
      emissiveIntensity: active ? 1.6 : 0.08,
      roughness: 0.25
    });
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.095, 16), mat);
    m.position.set(0, y, 0.135);
    g.add(m);
    return mat;
  };
  const red = mk('#ef4444', '#ef4444', 3.82, true);
  const yellow = mk('#eab308', '#eab308', 3.55, false);
  const green = mk('#22c55e', '#22c55e', 3.28, false);

  return { group: g, red, yellow, green };
}

export function createGermanBus42(texturesSink = []) {
  const g = new THREE.Group();
  const matYellow = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.38, metalness: 0.15 });
  const matBlack = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.45 });
  const matGlass = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.12, metalness: 0.35 });
  const matInterior = new THREE.MeshStandardMaterial({
    color: '#fef3c7',
    emissive: '#fbbf24',
    emissiveIntensity: 0.45,
    roughness: 0.5
  });
  const matTire = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.9 });
  const matHead = new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fef08a', emissiveIntensity: 1.5 });
  const matTail = new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#ef4444', emissiveIntensity: 1.4 });

  // Dimensions: length 10.5m (along Z), width 2.5m (X), height 3.0m (Y)
  const body = new THREE.Mesh(new RoundedBoxGeometry(2.5, 2.65, 10.4, 3, 0.16), matYellow);
  body.position.y = 1.75;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Black window band
  const band = new THREE.Mesh(new THREE.BoxGeometry(2.54, 1.15, 9.6), matBlack);
  band.position.y = 2.05;
  g.add(band);

  // Lit interior windows on sides
  [-1.275, 1.275].forEach((sx) => {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.95, 8.8), matInterior);
    win.position.set(sx, 2.05, 0);
    g.add(win);
  });
  // Windshield + rear window
  const frontWin = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.15, 0.08), matGlass);
  frontWin.position.set(0, 2.02, -5.19);
  g.add(frontWin);
  const rearWin = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.95, 0.08), matGlass);
  rearWin.position.set(0, 2.08, 5.19);
  g.add(rearWin);

  // Destination LED sign "42 Berufsschule"
  const destTex = createCanvasTexture(512, 96, (ctx, w, h) => {
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fbbf24';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 44px monospace';
    ctx.fillText('42  BERUFSSCHULE', w / 2, h / 2);
  }, 1, 1, texturesSink);
  const destSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 0.34),
    new THREE.MeshBasicMaterial({ map: destTex })
  );
  destSign.position.set(0, 2.68, -5.215);
  destSign.rotation.y = PI;
  g.add(destSign);

  // Side route sign
  const sideTex = createCanvasTexture(256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#facc15';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('LINIE 42', w / 2, h / 2);
  }, 1, 1, texturesSink);
  [-1.28, 1.28].forEach((sx, i) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.26), new THREE.MeshBasicMaterial({ map: sideTex }));
    p.position.set(sx, 2.65, i === 0 ? -3.2 : 3.2);
    p.rotation.y = i === 0 ? -PI / 2 : PI / 2;
    g.add(p);
  });

  // Headlights & taillights
  [-0.82, 0.82].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.CircleGeometry(0.14, 14), matHead);
    hl.position.set(hx, 0.95, -5.21);
    hl.rotation.y = PI;
    g.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.06), matTail);
    tl.position.set(hx, 1.15, 5.21);
    g.add(tl);
  });

  // Wheels
  [[-1.22, -3.3], [1.22, -3.3], [-1.22, 3.2], [1.22, 3.2]].forEach(([wx, wz]) => {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.32, 16), matTire);
    wheel.rotation.z = PI / 2;
    wheel.position.set(wx, 0.52, wz);
    wheel.castShadow = true;
    g.add(wheel);
  });

  return g;
}

export function createParkedCar(color = '#334155') {
  const g = new THREE.Group();
  const matBody = new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.55 });
  const matGlass = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.1, metalness: 0.4 });
  const matTire = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.9 });

  const lower = new THREE.Mesh(new RoundedBoxGeometry(1.85, 0.68, 4.3, 3, 0.14), matBody);
  lower.position.y = 0.68;
  lower.castShadow = true;
  lower.receiveShadow = true;
  g.add(lower);

  const cabin = new THREE.Mesh(new RoundedBoxGeometry(1.62, 0.58, 2.25, 2, 0.12), matGlass);
  cabin.position.set(0, 1.24, -0.1);
  g.add(cabin);

  [[-0.88, -1.35], [0.88, -1.35], [-0.88, 1.35], [0.88, 1.35]].forEach(([x, z]) => {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 14), matTire);
    w.rotation.z = PI / 2;
    w.position.set(x, 0.34, z);
    g.add(w);
  });
  return g;
}

export function createTree(seed = 1) {
  const g = new THREE.Group();
  const matTrunk = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.92 });
  const matLeaf = new THREE.MeshStandardMaterial({ color: seed % 2 ? '#15803d' : '#166534', roughness: 0.85 });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 2.4, 10), matTrunk);
  trunk.position.y = 1.2;
  trunk.castShadow = true;
  g.add(trunk);

  const c1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25, 1), matLeaf);
  c1.position.set(0, 3.1, 0);
  c1.scale.set(1.1, 0.95, 1.1);
  c1.castShadow = true;
  g.add(c1);

  const c2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 1), matLeaf);
  c2.position.set(0.45, 3.75, 0.25);
  c2.castShadow = true;
  g.add(c2);
  return g;
}

export function createGermanWasteBins() {
  const g = new THREE.Group();
  const mk = (x, color, label) => {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.55 });
    const matDark = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.6 });
    const bin = new THREE.Mesh(new RoundedBoxGeometry(0.58, 0.95, 0.62, 2, 0.04), mat);
    bin.position.set(x, 0.48, 0);
    bin.castShadow = true;
    g.add(bin);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.66), matDark);
    lid.position.set(x, 0.98, 0);
    g.add(lid);
  };
  mk(-0.68, '#eab308', 'Gelber Sack');
  mk(0, '#16a34a', 'Altglas');
  mk(0.68, '#334155', 'Restmüll');
  return g;
}
