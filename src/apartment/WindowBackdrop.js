import * as THREE from 'three';
import { createAltbauBuilding } from '../world/GermanBuildingsV2.js';
import { safeDisposeGeo, safeDisposeMat, safeDisposeTex } from '../core/GraphicsCache.js';

export class WindowBackdrop {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'window-backdrop';
    this.scene.add(this.group);
    this._textures = [];
    this._build();
  }

  _build() {
    this._buildSky();
    this._buildGround();
    this._buildBuildings();
    this._buildTrees();
  }

  _buildSky() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#5a8ac9');
    g.addColorStop(0.55, '#a8c5e0');
    g.addColorStop(1, '#e5d4bc');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    for (let i = 0; i < 8; i++) {
      const cx = Math.random() * 512;
      const cy = Math.random() * 250 + 30;
      const w = 60 + Math.random() * 80;
      const h = 18 + Math.random() * 16;
      ctx.beginPath();
      ctx.ellipse(cx, cy, w, h, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(2, 1);
    this._textures.push(tex);

    const sky = new THREE.Mesh(
      new THREE.PlaneGeometry(100, 80),
      new THREE.MeshBasicMaterial({ map: tex, fog: false, depthWrite: false })
    );
    sky.position.set(0, 15, -35);
    sky.renderOrder = -10;
    this.group.add(sky);
  }

  _buildGround() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#9ca3af';
    ctx.fillRect(0, 0, 512, 96);

    ctx.fillStyle = '#272c35';
    ctx.fillRect(0, 96, 512, 90);

    ctx.fillStyle = '#e2e8f0';
    for (let i = 0; i < 8; i++) {
      ctx.fillRect(i * 64 + 12, 140, 40, 4);
    }

    ctx.fillStyle = '#9ca3af';
    ctx.fillRect(0, 186, 512, 70);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(4, 1);
    this._textures.push(tex);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 25),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -2.85, -14);
    this.group.add(ground);
  }

  _buildBuildings() {
    const specs = [
      { x: -20, h: 11.5, c: 5 },
      { x: -11, h: 12.0, c: 0 },
      { x: -2,  h: 11.5, c: 2 },
      { x: 7,   h: 12.5, c: 4 },
      { x: 16,  h: 11.0, c: 1 }
    ];

    specs.forEach((sp, i) => {
      const b = createAltbauBuilding({
        width: 8,
        height: sp.h,
        depth: 5.5,
        facingSign: 1,
        litWindows: false,
        seed: 700 + i * 41,
        colorIndex: sp.c,
        hasBalcony: false,
        hasDormer: true
      });
      b.position.set(sp.x, -2.85, -18);
      this.group.add(b);
    });
  }

  _buildTrees() {
    const leafTex = this._makeLeafTexture();
    const treeMat = new THREE.MeshStandardMaterial({
      map: leafTex,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      roughness: 0.85
    });
    const trunkMat = new THREE.MeshStandardMaterial({
      color: '#4a3520',
      roughness: 0.95
    });

    [
      { x: -2.5, z: -5.5, s: 0.9 },
      { x: 2.2, z: -6.5, s: 1.1 }
    ].forEach(({ x, z, s }) => {
      const g = new THREE.Group();
      g.position.set(x, -2.85, z);

      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12 * s, 0.18 * s, 2.4 * s, 8),
        trunkMat
      );
      trunk.position.y = 1.2 * s;
      g.add(trunk);

      for (let i = 0; i < 3; i++) {
        const plane = new THREE.Mesh(
          new THREE.PlaneGeometry(2.3 * s, 2.3 * s),
          treeMat
        );
        plane.position.y = 3.3 * s;
        plane.rotation.y = (i / 3) * Math.PI;
        g.add(plane);
      }

      this.group.add(g);
    });
  }

  _makeLeafTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 512, 512);

    const cx = 256, cy = 256, maxR = 235;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR);
    grad.addColorStop(0, 'rgba(50, 80, 35, 0.35)');
    grad.addColorStop(1, 'rgba(50, 80, 35, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 200; i++) {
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
    this._textures.push(t);
    return t;
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) safeDisposeGeo(o.geometry);
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => {
          if (m.map && !this._textures.includes(m.map)) safeDisposeTex(m.map);
          safeDisposeMat(m);
        });
      }
    });
    this._textures.forEach((t) => safeDisposeTex(t));
    this._textures = [];
    this.scene.remove(this.group);
  }
}
