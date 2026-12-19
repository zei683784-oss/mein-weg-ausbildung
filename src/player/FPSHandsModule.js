import * as THREE from 'three';
import { TUNING } from '../Tuning.js';
import { inventory } from './InventoryModule.js';
import { createHeldItem } from './HeldItems.js';
import { eventBus } from '../core/EventBus.js';
import { buildGermanStreetBuildingsV2 } from '../world/GermanBuildingsV2.js';

function makeHand(skinMat, sleeveMat, cuffMat, isRight) {
  const g = new THREE.Group();
  const s = isRight ? 1 : -1;

  // Forearm (sleeve) extending back towards bottom corner
  const forearm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.052, 0.34, 12),
    sleeveMat
  );
  forearm.rotation.x = Math.PI / 2;
  forearm.position.set(s * 0.015, -0.015, 0.14);
  g.add(forearm);

  // Cuff
  const cuff = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 0.035, 12),
    cuffMat
  );
  cuff.rotation.x = Math.PI / 2;
  cuff.position.set(s * 0.01, -0.01, -0.02);
  g.add(cuff);

  // Wrist
  const wrist = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.032, 0.04, 3, 8),
    skinMat
  );
  wrist.rotation.x = Math.PI / 2;
  wrist.position.set(0, -0.004, -0.055);
  g.add(wrist);

  // Back of hand / Palm (flattened rounded box, pointing forward -Z)
  const palm = new THREE.Mesh(
    new THREE.BoxGeometry(0.075, 0.028, 0.095),
    skinMat
  );
  palm.position.set(0, -0.004, -0.115);
  palm.rotation.x = -0.12;
  g.add(palm);

  // 4 Fingers pointing forward (-Z) and slightly curled down
  for (let i = 0; i < 4; i++) {
    const fx = -0.027 + i * 0.018;
    const len = i === 3 ? 0.05 : 0.058 + (1 - Math.abs(i - 1.5) / 2) * 0.012;
    const finger = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.0088, len, 3, 6),
      skinMat
    );
    // Capsule default along Y -> rotate -PI/2 to point along -Z, extra -0.35 to curl down
    finger.rotation.x = -Math.PI / 2 - 0.35 - i * 0.02;
    finger.position.set(fx, -0.016, -0.165 - i * 0.002);
    g.add(finger);
  }

  // Thumb on inner side
  const thumb = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.01, 0.042, 3, 6),
    skinMat
  );
  thumb.rotation.set(-Math.PI / 2 - 0.25, 0, -s * 0.55);
  thumb.position.set(-s * 0.045, -0.012, -0.105);
  g.add(thumb);

  const anchor = new THREE.Group();
  const off = TUNING.heldItems.anchorOffset || { x: 0, y: -0.02, z: -0.16 };
  anchor.position.set(off.x, off.y, off.z);
  g.add(anchor);
  g.userData.holdAnchor = anchor;

  return g;
}

export class FPSHandsModule {
  constructor(camera, scene, options = {}) {
    this.camera = camera;
    this.scene = scene;
    this._disposed = false;
    this._bobTime = 0;
    this._sway = 0;
    this._heldRight = null;
    this._heldLeft = null;
    this._buildingsPatched = false;

    this._opts = {
      ...TUNING.hands,
      ...options,
      // pose أفضل افتراضياً
      rightPos: { x: 0.22, y: -0.24, z: -0.34 },
      leftPos:  { x: -0.22, y: -0.24, z: -0.34 },
      rightRot: { x: 0.06, y: -0.18, z: -0.10 },
      leftRot:  { x: 0.06, y: 0.18, z: 0.10 }
    };

    if (camera.parent !== scene) {
      scene.add(camera);
    }

    this.root = new THREE.Group();
    this.root.name = 'fps-hands-root';
    camera.add(this.root);

    inventory.ensureMounted();

    this.skinMat = new THREE.MeshStandardMaterial({
      color: this._opts.skinColor || '#e5b899',
      roughness: this._opts.skinRoughness ?? 0.62,
      metalness: 0.02
    });
    this.sleeveMat = new THREE.MeshStandardMaterial({
      color: this._opts.sleeveColor || '#1f2937',
      roughness: 0.88
    });
    this.cuffMat = new THREE.MeshStandardMaterial({
      color: this._opts.sleeveCuff || '#0f172a',
      roughness: 0.85
    });

    this.rightHand = makeHand(this.skinMat, this.sleeveMat, this.cuffMat, true);
    this.rightHand.scale.setScalar(this._opts.scale || 1);
    this.rightHand.position.set(this._opts.rightPos.x, this._opts.rightPos.y, this._opts.rightPos.z);
    this.rightHand.rotation.set(this._opts.rightRot.x, this._opts.rightRot.y, this._opts.rightRot.z);

    this.leftHand = makeHand(this.skinMat, this.sleeveMat, this.cuffMat, false);
    this.leftHand.scale.setScalar(this._opts.scale || 1);
    this.leftHand.position.set(this._opts.leftPos.x, this._opts.leftPos.y, this._opts.leftPos.z);
    this.leftHand.rotation.set(this._opts.leftRot.x, this._opts.leftRot.y, this._opts.leftRot.z);

    this.root.add(this.rightHand, this.leftHand);
    this.root.visible = this._opts.visible !== false;

    this._rBasePos = this.rightHand.position.clone();
    this._lBasePos = this.leftHand.position.clone();
    this._rBaseRotZ = this.rightHand.rotation.z;
    this._lBaseRotZ = this.leftHand.rotation.z;

    this._unsubInv = eventBus.on('inventory:itemClicked', ({ id }) => {
      if (this._heldRight && this._heldRight.userData.heldId === id) {
        this.setHeld('right', null);
      } else {
        const mesh = createHeldItem(id);
        if (mesh) this.setHeld('right', mesh);
      }
    });
  }

  _tryPatchBuildings() {
    if (this._buildingsPatched || !this.scene) return;

    const oldBuildings = [];
    this.scene.traverse((obj) => {
      if (
        obj.isGroup &&
        obj.children.some(
          (c) => c.isMesh && c.geometry && c.geometry.type === 'ConeGeometry'
        )
      ) {
        oldBuildings.push(obj);
      }
    });

    if (oldBuildings.length === 0) return;
    this._buildingsPatched = true;

    const parent = oldBuildings[0].parent || this.scene;
    oldBuildings.forEach((g) => {
      g.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
      });
      parent.remove(g);
    });

    buildGermanStreetBuildingsV2(parent, true);
  }

  setHeld(hand, mesh) {
    const h = hand === 'left' ? this.leftHand : this.rightHand;
    const anchor = h.userData.holdAnchor;
    if (!anchor) return;

    const prev = hand === 'left' ? this._heldLeft : this._heldRight;
    if (prev && prev.parent === anchor) anchor.remove(prev);
    if (prev) {
      prev.traverse((x) => {
        if (x.geometry) x.geometry.dispose();
        if (x.material && !Array.isArray(x.material)) x.material.dispose();
      });
    }

    if (mesh) anchor.add(mesh);
    if (hand === 'left') this._heldLeft = mesh;
    else this._heldRight = mesh;
  }

  clearHeld(hand) {
    this.setHeld(hand, null);
  }

  update(dt, state = {}) {
    if (this._disposed) return;

    if (!this._buildingsPatched) {
      this._tryPatchBuildings();
    }

    const o = this._opts;
    const moving = !!state.moving;
    const speed = state.speed || 0;

    let bt = state.bobTime;
    if (typeof bt !== 'number') {
      bt = this._bobTime + dt * (moving ? (o.bobSpeed || 9.5) : 0);
      this._bobTime = bt;
    }

    const bobFactor = moving ? Math.min(1, speed / 1.5) : 0;
    const y = Math.sin(bt) * (o.bobAmp || 0.014) * bobFactor;
    const z = Math.abs(Math.cos(bt)) * 0.01 * bobFactor;

    let swayTarget = 0;
    if (typeof state.yawDelta === 'number') {
      swayTarget = THREE.MathUtils.clamp(-state.yawDelta * 0.9, -0.05, 0.05);
    }
    this._sway += (swayTarget - this._sway) * Math.min(1, dt * 8);

    this.rightHand.position.set(
      this._rBasePos.x + this._sway * 0.02,
      this._rBasePos.y + y,
      this._rBasePos.z + z
    );
    this.leftHand.position.set(
      this._lBasePos.x + this._sway * 0.02,
      this._lBasePos.y - y,
      this._lBasePos.z + z
    );

    this.rightHand.rotation.z = this._rBaseRotZ + this._sway * 0.15;
    this.leftHand.rotation.z = this._lBaseRotZ + this._sway * 0.15;
  }

  dispose() {
    this._disposed = true;
    if (this._unsubInv) {
      this._unsubInv();
      this._unsubInv = null;
    }
    if (this.root && this.root.parent) this.root.parent.remove(this.root);

    const disposeTree = (obj) => {
      obj.traverse((x) => {
        if (x.geometry) x.geometry.dispose();
      });
    };
    if (this.rightHand) disposeTree(this.rightHand);
    if (this.leftHand) disposeTree(this.leftHand);

    this.skinMat?.dispose();
    this.sleeveMat?.dispose();
    this.cuffMat?.dispose();
  }
}
