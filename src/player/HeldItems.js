import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

function stdMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.6,
    metalness: opts.metalness ?? 0.05,
  });
}

export function createCup() {
  const g = new THREE.Group();
  const cup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.026, 0.085, 16),
    stdMat('#f8fafc', { roughness: 0.35 })
  );
  cup.position.y = 0.042;
  const lid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.034, 0.034, 0.012, 16),
    stdMat('#1f2937', { roughness: 0.4 })
  );
  lid.position.y = 0.09;
  const sleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, 0.032, 16),
    stdMat('#92400e', { roughness: 0.85 })
  );
  sleeve.position.y = 0.042;
  g.add(cup, lid, sleeve);
  return g;
}

export function createPhone() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new RoundedBoxGeometry(0.068, 0.14, 0.008, 2, 0.004),
    stdMat('#0f172a', { roughness: 0.3, metalness: 0.5 })
  );
  body.rotation.x = -0.55;
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.06, 0.13),
    new THREE.MeshBasicMaterial({ color: '#38bdf8' })
  );
  screen.position.set(0, 0, 0.005);
  body.add(screen);
  g.add(body);
  return g;
}

export function createKeys() {
  const g = new THREE.Group();
  const mat = stdMat('#cbd5e1', { metalness: 0.85, roughness: 0.35 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0028, 8, 14), mat);
  ring.position.y = 0.008;
  g.add(ring);
  for (let i = 0; i < 3; i++) {
    const key = new THREE.Mesh(new RoundedBoxGeometry(0.007, 0.055, 0.002, 2, 0.0005), mat);
    key.position.set(-0.006 + i * 0.006, -0.02, 0);
    key.rotation.z = 0.25 - i * 0.25;
    g.add(key);
  }
  return g;
}

export function createWallet() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new RoundedBoxGeometry(0.09, 0.06, 0.02, 2, 0.006),
    stdMat('#78350f', { roughness: 0.85 })
  );
  g.add(body);
  return g;
}

export function createTicket() {
  const g = new THREE.Group();
  const c = document.createElement('canvas');
  c.width = 256; c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('DEUTSCHLAND', 18, 42);
  ctx.fillText('TICKET', 18, 68);
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('AZUBI · 2026', 18, 100);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 130, 256, 30);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const card = new THREE.Mesh(
    new THREE.PlaneGeometry(0.085, 0.053),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
  );
  card.rotation.x = -0.55;
  g.add(card);
  return g;
}

export function createBottle() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.026, 0.15, 16),
    stdMat('#38bdf8', { roughness: 0.25, metalness: 0.2 })
  );
  body.position.y = 0.075;
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.013, 0.013, 0.018, 12),
    stdMat('#0f172a', { roughness: 0.4 })
  );
  cap.position.y = 0.16;
  g.add(body, cap);
  return g;
}

export function createBag() {
  const g = new THREE.Group();
  const bag = new THREE.Mesh(
    new RoundedBoxGeometry(0.13, 0.17, 0.06, 2, 0.014),
    stdMat('#e5e7eb', { roughness: 0.88 })
  );
  bag.position.y = 0.085;
  g.add(bag);
  [-0.045, 0.045].forEach((x) => {
    const h = new THREE.Mesh(
      new THREE.TorusGeometry(0.032, 0.003, 6, 12, Math.PI),
      stdMat('#e5e7eb', { roughness: 0.9 })
    );
    h.position.set(x, 0.175, 0);
    g.add(h);
  });
  return g;
}

export function createBerichtsheft() {
  const g = new THREE.Group();
  const book = new THREE.Mesh(
    new RoundedBoxGeometry(0.09, 0.13, 0.018, 2, 0.004),
    stdMat('#b91c1c', { roughness: 0.7 })
  );
  book.rotation.x = -0.55;
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(0.06, 0.02),
    new THREE.MeshBasicMaterial({ color: '#f8fafc' })
  );
  label.position.set(0, 0.03, 0.01);
  book.add(label);
  g.add(book);
  return g;
}

export const HELD_ITEMS = {
  cup: createCup,
  phone: createPhone,
  keys: createKeys,
  wallet: createWallet,
  ticket: createTicket,
  bottle: createBottle,
  bag: createBag,
  bericht: createBerichtsheft,
};

export function createHeldItem(id) {
  const factory = HELD_ITEMS[id];
  if (!factory) return null;
  const mesh = factory();
  mesh.userData.heldId = id;
  return mesh;
}
