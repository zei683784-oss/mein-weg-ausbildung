import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { gameState } from '../core/GameState.js';
import { ausbildungSystem } from './AusbildungSystem.js';
import { getFridgeMeals } from './LifeEconomyModule.js';

/* ============================================================================
 * 1. First-Person 3D Held Item Rig (Attaches cleanly to any scene camera)
 *    Supports: 'coffee', 'pfand', 'doener', 'edeka_bag', 'phone'
 * ============================================================================ */

export class HeldItemRig {
  constructor(camera) {
    this._camera = camera;
    this._root = new THREE.Group();
    this._root.position.set(0.32, -0.29, -0.52);
    this._camera.add(this._root);

    this._currentType = null;
    this._currentMesh = null;
    this._materials = new Set();
    this._geometries = new Set();
    this._textures = [];
    this._steamPuffs = [];

    this._anim = null; // { kind: 'drink'|'deposit'|'raise', t: 0, dur: 0.7 }
    this._time = 0;
  }

  _m(opts) {
    const mat = new THREE.MeshStandardMaterial(opts);
    this._materials.add(mat);
    return mat;
  }

  _g(geo) {
    this._geometries.add(geo);
    return geo;
  }

  _clearCurrent() {
    if (this._currentMesh) {
      this._root.remove(this._currentMesh);
      this._currentMesh = null;
    }
    this._steamPuffs = [];
    this._currentType = null;
  }

  getItem() {
    return this._currentType;
  }

  clear() {
    this._clearCurrent();
    this._anim = null;
  }

  setItem(type) {
    if (type === this._currentType) return;
    this._clearCurrent();
    if (!type) return;

    this._currentType = type;
    const g = new THREE.Group();

    if (type === 'coffee') {
      const cupMat = this._m({ color: '#f8fafc', roughness: 0.35 });
      const sleeveMat = this._m({ color: '#92400e', roughness: 0.85 });
      const lidMat = this._m({ color: '#1e293b', roughness: 0.45 });
      const cup = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.044, 0.032, 0.13, 16)), cupMat);
      const sleeve = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.041, 0.037, 0.055, 16)), sleeveMat);
      sleeve.position.y = -0.005;
      const lid = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.047, 0.046, 0.018, 16)), lidMat);
      lid.position.y = 0.07;
      g.add(cup, sleeve, lid);

      // Animated rising steam wisps
      const steamMat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.36,
        depthWrite: false
      });
      this._materials.add(steamMat);
      for (let i = 0; i < 3; i++) {
        const puff = new THREE.Mesh(this._g(new THREE.SphereGeometry(0.014, 8, 6)), steamMat);
        puff.position.set((i - 1) * 0.01, 0.095 + i * 0.028, 0);
        g.add(puff);
        this._steamPuffs.push({ mesh: puff, phase: i * 2.1, baseX: (i - 1) * 0.01 });
      }
      g.rotation.set(0.14, 0, -0.1);
    } else if (type === 'pfand') {
      const petMat = this._m({
        color: '#bae6fd',
        transparent: true,
        opacity: 0.58,
        roughness: 0.1,
        metalness: 0.18
      });
      const labelMat = this._m({ color: '#16a34a', roughness: 0.5 });
      const capMat = this._m({ color: '#0284c7', roughness: 0.4 });
      const body = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.036, 0.036, 0.16, 16)), petMat);
      const shoulder = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.015, 0.036, 0.05, 16)), petMat);
      shoulder.position.y = 0.105;
      const cap = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.016, 0.016, 0.018, 12)), capMat);
      cap.position.y = 0.136;
      const label = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.0372, 0.0372, 0.062, 16)), labelMat);
      label.position.y = 0.005;
      g.add(body, shoulder, cap, label);
      g.rotation.set(0.22, 0, -0.14);
    } else if (type === 'doener') {
      const foilMat = this._m({ color: '#cbd5e1', roughness: 0.25, metalness: 0.78 });
      const breadMat = this._m({ color: '#d97706', roughness: 0.86 });
      const saladMat = this._m({ color: '#22c55e', roughness: 0.8 });
      const meatMat = this._m({ color: '#78350f', roughness: 0.85 });
      const foil = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.056, 0.044, 0.11, 14)), foilMat);
      foil.position.y = -0.025;
      const bread = new THREE.Mesh(this._g(new THREE.SphereGeometry(0.058, 12, 10)), breadMat);
      bread.scale.set(1.0, 0.82, 0.72);
      bread.position.y = 0.04;
      const meat = new THREE.Mesh(this._g(new THREE.SphereGeometry(0.036, 10, 8)), meatMat);
      meat.position.set(0.01, 0.068, 0.01);
      const salad = new THREE.Mesh(this._g(new THREE.SphereGeometry(0.032, 10, 8)), saladMat);
      salad.position.set(-0.016, 0.072, 0.014);
      g.add(foil, bread, meat, salad);
      g.rotation.set(0.2, 0, -0.1);
    } else if (type === 'edeka_bag') {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d');
      // Warm matte recycled kraft paper base with subtle fiber grain
      ctx.fillStyle = '#c5a47a';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 650; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(92,64,34,0.08)' : 'rgba(255,244,224,0.07)';
        const fx = (i * 53) % 256;
        const fy = (i * 97) % 256;
        ctx.fillRect(fx, fy, 4 + (i % 5), 2);
      }
      // Subtle folded top cuff seam
      ctx.fillStyle = '#b49064';
      ctx.fillRect(0, 0, 256, 26);
      ctx.fillStyle = 'rgba(70,46,22,0.22)';
      ctx.fillRect(0, 26, 256, 4);
      // Clean German EDEKA badge printed on matte paper
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(58, 92, 140, 56);
      ctx.fillStyle = '#facc15';
      ctx.font = '900 32px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('EDEKA', 128, 121);
      ctx.fillStyle = '#5c4024';
      ctx.font = '600 13px sans-serif';
      ctx.fillText('Wir lieben Lebensmittel', 128, 166);
      const bagTex = new THREE.CanvasTexture(c);
      bagTex.colorSpace = THREE.SRGBColorSpace;
      this._textures.push(bagTex);

      const kraftMat = this._m({ map: bagTex, roughness: 0.94, metalness: 0.0 });
      const kraftSideMat = this._m({ color: '#b79468', roughness: 0.95, metalness: 0.0 });
      const cordMat = this._m({ color: '#9c7a52', roughness: 0.92, metalness: 0.0 });
      const crustMat = this._m({ color: '#c4833e', roughness: 0.9, metalness: 0.0 });
      const vegMat = this._m({ color: '#2e6f3b', roughness: 0.86, metalness: 0.0 });

      // Slimmer, taller grocery tote proportions
      const bag = new THREE.Mesh(
        this._g(new RoundedBoxGeometry(0.155, 0.215, 0.082, 2, 0.008)),
        [kraftSideMat, kraftSideMat, kraftSideMat, kraftSideMat, kraftMat, kraftMat]
      );
      // Subtle folded lip around open top rim
      const cuff = new THREE.Mesh(
        this._g(new RoundedBoxGeometry(0.16, 0.022, 0.087, 1, 0.004)),
        kraftSideMat
      );
      cuff.position.y = 0.098;
      // Twin natural twisted paper/cotton cord handles (front & back)
      const handleGeo = this._g(new THREE.TorusGeometry(0.036, 0.0042, 6, 14, Math.PI));
      const hFront = new THREE.Mesh(handleGeo, cordMat);
      hFront.position.set(0, 0.106, 0.031);
      const hBack = new THREE.Mesh(handleGeo, cordMat);
      hBack.position.set(0, 0.106, -0.031);
      // Subtle bakery baguette & greens peeking naturally out of the bag
      const baguette = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.017, 0.019, 0.11, 10)), crustMat);
      baguette.position.set(-0.032, 0.118, -0.004);
      baguette.rotation.z = 0.18;
      const leek = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.012, 0.010, 0.095, 8)), vegMat);
      leek.position.set(0.028, 0.115, 0.006);
      leek.rotation.z = -0.22;

      g.add(bag, cuff, hFront, hBack, baguette, leek);
      g.position.set(0.05, -0.06, -0.05);
      g.rotation.set(0.08, -0.32, 0.04);
    }

    this._currentMesh = g;
    this._root.add(g);
    this.playAction('raise');
  }

  playAction(kind = 'drink', dur = 0.65) {
    this._anim = { kind, t: 0, dur };
  }

  update(dt, { moving = false, bobTime = 0 } = {}) {
    this._time += dt;
    if (!this._currentMesh) return;

    let bx = 0.32;
    let by = -0.29;
    let bz = -0.52;
    let rx = 0;
    let rz = 0;

    if (moving) {
      bx += Math.cos(bobTime * 0.5) * 0.014;
      by += Math.abs(Math.sin(bobTime)) * 0.016;
    } else {
      by += Math.sin(this._time * 2.1) * 0.005;
    }

    if (this._anim) {
      this._anim.t += dt;
      const p = Math.min(1, this._anim.t / this._anim.dur);
      const bell = Math.sin(p * Math.PI);

      if (this._anim.kind === 'raise') {
        const ease = 1 - Math.pow(1 - p, 3);
        by -= (1 - ease) * 0.22;
      } else if (this._anim.kind === 'drink') {
        bx -= bell * 0.16;
        by += bell * 0.14;
        bz += bell * 0.11;
        rx += bell * 0.55;
        rz += bell * 0.28;
      } else if (this._anim.kind === 'deposit') {
        bz -= bell * 0.26;
        by += bell * 0.07;
        rx -= bell * 0.72;
      }

      if (p >= 1) this._anim = null;
    }

    this._root.position.set(bx, by, bz);
    this._root.rotation.set(rx, 0, rz);

    for (const s of this._steamPuffs) {
      const cycle = (this._time * 0.9 + s.phase) % 1;
      s.mesh.position.y = 0.095 + cycle * 0.11;
      s.mesh.position.x = s.baseX + Math.sin(this._time * 3 + s.phase) * 0.008;
      const sc = 0.65 + cycle * 0.9;
      s.mesh.scale.set(sc, sc, sc);
    }
  }

  dispose() {
    this._clearCurrent();
    if (this._root.parent) this._root.parent.remove(this._root);
    this._geometries.forEach((g) => g.dispose());
    this._materials.forEach((m) => m.dispose());
    this._textures.forEach((t) => t.dispose());
    this._geometries.clear();
    this._materials.clear();
    this._textures = [];
  }
}

/* ============================================================================
 * 2. Apartment 3D Live Upgrades & Fridge Contents Manager
 *    Injects real 3D objects directly into BedroomScene without touching
 *    ApartmentModule.js! Syncs live with purchased upgrades & fridgeMeals.
 * ============================================================================ */

export class ApartmentPropsManager {
  constructor(scene, apartment) {
    this._scene = scene;
    this._apartment = apartment;
    this._group = new THREE.Group();
    this._group.name = 'azubi-3d-upgrades-and-fridge';
    this._scene.add(this._group);

    this._textures = [];
    this._materials = new Set();
    this._geometries = new Set();
    this._steamPuffs = [];
    this._time = 0;

    // Upgrade sub-groups toggled live
    this._espressoGroup = null;
    this._dualMonitorGroup = null;
    this._thinkPadGroup = null;
    this._b2BadgeGroup = null;
    this._licenseGroup = null;
    this._ihkCertGroup = null;

    this._espressoInteractRegistered = false;

    this._buildAllProps();
    this.sync();
  }

  _m(opts) {
    const mat = new THREE.MeshStandardMaterial(opts);
    this._materials.add(mat);
    return mat;
  }

  _bm(opts) {
    const mat = new THREE.MeshBasicMaterial(opts);
    this._materials.add(mat);
    return mat;
  }

  _g(geo) {
    this._geometries.add(geo);
    return geo;
  }

  _canvasTex(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this._textures.push(t);
    return t;
  }

  _put(geo, mat, x, y, z, parent, rot = null) {
    const m = new THREE.Mesh(this._g(geo), mat);
    m.position.set(x, y, z);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(m);
    return m;
  }

  _buildAllProps() {
    this._buildEspressoStation();
    this._buildDeskUpgrades();
  }

  /* ---- 1. 3D Espresso Coffee Bar (sits cleanly in the empty gap x=3.05, z=2.40!) ---- */
  _buildEspressoStation() {
    const g = new THREE.Group();
    g.position.set(3.05, 0, 2.40);
    g.rotation.y = -Math.PI / 2;
    g.visible = false;
    this._group.add(g);
    this._espressoGroup = g;

    const mWhite = this._m({ color: '#f1f5f9', roughness: 0.45 });
    const mOak = this._m({ color: '#b5895a', roughness: 0.56 });
    const mSteel = this._m({ color: '#cbd5e1', roughness: 0.22, metalness: 0.85 });
    const mDark = this._m({ color: '#111827', roughness: 0.4, metalness: 0.4 });
    const mRed = this._m({ color: '#dc2626', roughness: 0.3, metalness: 0.35 });
    const mLed = this._m({ color: '#4ade80', emissive: '#22c55e', emissiveIntensity: 1.5 });
    const mCup = this._m({ color: '#ffffff', roughness: 0.2 });

    // Slim oak & white coffee bar cabinet
    this._put(new RoundedBoxGeometry(0.66, 0.84, 0.46, 2, 0.02), mWhite, 0, 0.42, 0, g);
    this._put(new RoundedBoxGeometry(0.7, 0.045, 0.5, 2, 0.015), mOak, 0, 0.86, 0, g);

    // Brushed Steel & Red Italian Espresso Machine
    this._put(new RoundedBoxGeometry(0.32, 0.36, 0.28, 2, 0.025), mSteel, -0.06, 1.06, -0.02, g);
    this._put(new RoundedBoxGeometry(0.33, 0.11, 0.29, 2, 0.02), mRed, -0.06, 1.21, -0.02, g);
    this._put(new THREE.BoxGeometry(0.24, 0.03, 0.14), mDark, -0.06, 0.9, 0.13, g); // drip tray
    this._put(new THREE.CylinderGeometry(0.025, 0.025, 0.06, 10), mDark, -0.06, 1.09, 0.14, g); // grouphead
    this._put(new THREE.BoxGeometry(0.016, 0.016, 0.11), mDark, -0.02, 1.08, 0.18, g, [0, 0.3, 0]); // portafilter handle
    this._put(new THREE.SphereGeometry(0.01, 8, 6), mLed, 0.06, 1.21, 0.13, g);

    // Porcelain espresso mug + spare mug + coffee tin
    this._put(new THREE.CylinderGeometry(0.036, 0.03, 0.072, 12), mCup, -0.06, 0.952, 0.14, g);
    this._put(new THREE.CylinderGeometry(0.038, 0.034, 0.08, 12), mCup, 0.21, 0.925, 0.04, g);
    this._put(new THREE.CylinderGeometry(0.055, 0.055, 0.13, 14), mDark, 0.21, 0.95, -0.1, g);

    // Subtle rising espresso steam
    const steamMat = this._bm({ color: '#ffffff', transparent: true, opacity: 0.3, depthWrite: false });
    for (let i = 0; i < 3; i++) {
      const p = this._put(new THREE.SphereGeometry(0.014, 8, 6), steamMat, -0.06, 1.01 + i * 0.03, 0.14, g);
      this._steamPuffs.push({ mesh: p, phase: i * 2.1, baseY: 1.01 });
    }
  }

  /* ---- 2. Desk-Local 3D Upgrades (Dual Monitor, ThinkPad, B2, License, IHK Cert) ---- */
  _buildDeskUpgrades() {
    // Matches ApartmentModule desk transform EXACTLY: pos (2.75, 0, -1.15), ry = -PI/2
    const deskSpace = new THREE.Group();
    deskSpace.position.set(2.75, 0, -1.15);
    deskSpace.rotation.y = -Math.PI / 2;
    this._group.add(deskSpace);

    const mBlack = this._m({ color: '#111827', roughness: 0.42, metalness: 0.35 });
    const mMetal = this._m({ color: '#334155', roughness: 0.35, metalness: 0.65 });
    const mGold = this._m({ color: '#d4af37', roughness: 0.28, metalness: 0.78 });

    // A) 27" Dual Monitor (angled next to primary monitor)
    const dm = new THREE.Group();
    dm.position.set(0.68, 0, -0.1);
    dm.rotation.y = -0.36;
    dm.visible = false;
    deskSpace.add(dm);
    this._dualMonitorGroup = dm;

    const termTex = this._canvasTex(256, 160, (ctx, w, h) => {
      ctx.fillStyle = '#070d19';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, 16);
      ctx.fillStyle = '#4ade80';
      ctx.font = 'bold 11px monospace';
      ctx.fillText('azubi@technova:~/dev$', 10, 34);
      ctx.fillStyle = '#38bdf8';
      ctx.fillText('docker ps  [3 UP]', 10, 54);
      ctx.fillText('git push origin main', 10, 74);
      ctx.fillStyle = '#fbbf24';
      ctx.fillText('BUILD PASS · +20% XP', 10, 102);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(10, 120, 160, 6);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(10, 134, 190, 6);
    });
    this._put(new THREE.CylinderGeometry(0.08, 0.09, 0.012, 14), mBlack, 0, 0.766, 0, dm);
    this._put(new THREE.BoxGeometry(0.036, 0.24, 0.022), mBlack, 0, 0.89, -0.02, dm);
    this._put(new RoundedBoxGeometry(0.54, 0.34, 0.026, 2, 0.008), mBlack, 0, 1.09, -0.02, dm);
    this._put(new THREE.PlaneGeometry(0.5, 0.3), this._bm({ map: termTex }), 0, 1.09, -0.005, dm);

    // B) ThinkPad X1 Pro Upgrade (sleek matte-black chassis + iconic red TrackPoint!)
    const tp = new THREE.Group();
    tp.position.set(-0.45, 0.77, 0.08);
    tp.visible = false;
    deskSpace.add(tp);
    this._thinkPadGroup = tp;

    const tpScreenTex = this._canvasTex(256, 160, (ctx, w, h) => {
      ctx.fillStyle = '#060a14';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(0, 0, w, 20);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('ThinkPad X1 · AzubiOS Pro', 10, 14);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '11px monospace';
      ctx.fillText('CPU: 16-Core · +35% XP', 12, 46);
      ctx.fillText('Freelance Hub: UNLOCKED', 12, 68);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(12, 92, 180, 7);
      ctx.fillStyle = '#a78bfa';
      ctx.fillRect(12, 108, 140, 7);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(12, 124, 205, 7);
    });
    const mRedDot = this._m({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 0.9 });
    this._put(new RoundedBoxGeometry(0.34, 0.018, 0.24, 2, 0.004), mBlack, 0, 0.004, 0, tp);
    this._put(new THREE.SphereGeometry(0.009, 8, 6), mRedDot, 0, 0.015, 0.02, tp); // red TrackPoint!
    this._put(new RoundedBoxGeometry(0.34, 0.22, 0.014, 2, 0.004), mBlack, 0, 0.105, -0.112, tp, [-0.2, 0, 0]);
    this._put(new THREE.PlaneGeometry(0.305, 0.19), this._bm({ map: tpScreenTex }), 0, 0.106, -0.103, tp, [-0.2, 0, 0]);

    // C) Goethe B2 Certificate framed on wall above desk
    const b2 = new THREE.Group();
    b2.visible = false;
    deskSpace.add(b2);
    this._b2BadgeGroup = b2;
    const b2Tex = this._canvasTex(256, 192, (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#15803d';
      ctx.fillRect(0, 0, w, 46);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('GOETHE-ZERTIFIKAT', w / 2, 30);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 54px sans-serif';
      ctx.fillText('B2', w / 2, 118);
      ctx.fillStyle = '#475569';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('DEUTSCH · BESTANDEN', w / 2, 162);
    });
    this._put(new THREE.BoxGeometry(0.46, 0.35, 0.022), mMetal, -0.35, 2.02, -0.61, b2);
    this._put(new THREE.PlaneGeometry(0.42, 0.31), this._bm({ map: b2Tex }), -0.35, 2.02, -0.596, b2);

    // D) Golden Framed IHK Abschlussprüfung Certificate on wall above desk
    const ihk = new THREE.Group();
    ihk.visible = false;
    deskSpace.add(ihk);
    this._ihkCertGroup = ihk;
    const ihkTex = this._canvasTex(320, 240, (ctx, w, h) => {
      ctx.fillStyle = '#fffdf5';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#b48a3c';
      ctx.lineWidth = 10;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#1e3a8a';
      ctx.font = 'bold 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('IHK DEUTSCHLAND', w / 2, 46);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 28px Georgia, serif';
      ctx.fillText('PRÜFUNGSZEUGNIS', w / 2, 92);
      ctx.fillStyle = '#0369a1';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('FACHINFORMATIKER', w / 2, 134);
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.arc(w / 2, 185, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#451a03';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText('IHK', w / 2, 191);
    });
    this._put(new THREE.BoxGeometry(0.58, 0.44, 0.026), mGold, 0.28, 2.02, -0.61, ihk);
    this._put(new THREE.PlaneGeometry(0.52, 0.38), this._bm({ map: ihkTex }), 0.28, 2.02, -0.594, ihk);

    // E) German EU Führerschein card + Car Key Fob on desk
    const lic = new THREE.Group();
    lic.position.set(0.36, 0.768, 0.28);
    lic.visible = false;
    deskSpace.add(lic);
    this._licenseGroup = lic;
    const licMat = this._m({ color: '#fbcfe8', roughness: 0.35 });
    const euBlue = this._m({ color: '#1d4ed8', roughness: 0.4 });
    this._put(new THREE.BoxGeometry(0.095, 0.004, 0.062), licMat, 0, 0, 0, lic, [0, 0.25, 0]);
    this._put(new THREE.BoxGeometry(0.024, 0.005, 0.024), euBlue, -0.03, 0.001, -0.012, lic, [0, 0.25, 0]);
    this._put(new RoundedBoxGeometry(0.035, 0.014, 0.065, 2, 0.005), mBlack, 0.09, 0.006, -0.01, lic, [0, -0.4, 0]);
  }

  sync() {
    const c = ausbildungSystem.ensure();
    const has = (id) => ausbildungSystem.hasUpgrade(id);

    const hasEspresso = has('espresso');
    if (this._espressoGroup) this._espressoGroup.visible = hasEspresso;
    if (this._dualMonitorGroup) this._dualMonitorGroup.visible = has('dual_monitor');
    if (this._thinkPadGroup) this._thinkPadGroup.visible = has('thinkpad');
    if (this._b2BadgeGroup) this._b2BadgeGroup.visible = has('deutsch_b2');
    if (this._licenseGroup) this._licenseGroup.visible = has('driver_license') || has('first_car');
    if (this._ihkCertGroup) this._ihkCertGroup.visible = Boolean(c.ihkPassed);

    // Dynamically register direct 3D interaction on the Espresso Machine once bought!
    if (hasEspresso && !this._espressoInteractRegistered && Array.isArray(this._apartment?.interactables)) {
      this._espressoInteractRegistered = true;
      this._apartment.interactables.push({
        id: 'espresso',
        icon: '☕',
        key: 'interact.espresso',
        fallback: '☕ تحضير إسبريسو (ماكينتك)',
        x: 2.75,
        z: 2.40,
        radius: 1.25
      });
    }
  }

  update(dt) {
    this._time += dt;
    if (this._espressoGroup?.visible) {
      for (const s of this._steamPuffs) {
        const cycle = (this._time * 0.8 + s.phase) % 1;
        s.mesh.position.y = s.baseY + cycle * 0.14;
        const sc = 0.6 + cycle * 0.85;
        s.mesh.scale.set(sc, sc, sc);
      }
    }
  }

  dispose() {
    if (this._group.parent) this._group.parent.remove(this._group);
    this._geometries.forEach((g) => g.dispose());
    this._materials.forEach((m) => m.dispose());
    this._textures.forEach((t) => t.dispose());
    this._geometries.clear();
    this._materials.clear();
    this._textures = [];
  }
}
