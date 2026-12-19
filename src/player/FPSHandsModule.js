import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { TUNING } from '../Tuning.js';
import { inventory } from './InventoryModule.js';
import { createHeldItem } from './HeldItems.js';
import { eventBus } from '../core/EventBus.js';

function makeHand(skinMat, sleeveMat, cuffMat, isRight) {
  const g = new THREE.Group();
  const s = isRight ? 1 : -1;

  const forearm = new THREE.Mesh(
    new RoundedBoxGeometry(0.075, 0.075, 0.34, 2, 0.02),
    sleeveMat
  );
  forearm.position.set(0, 0, 0.12);
  g.add(forearm);

  const cuff = new THREE.Mesh(
    new RoundedBoxGeometry(0.082, 0.082, 0.03, 2, 0.015),
    cuffMat
  );
  cuff.position.set(0, 0, -0.05);
  g.add(cuff);

  const palm = new THREE.Mesh(
    new RoundedBoxGeometry(0.09, 0.055, 0.11, 2, 0.022),
    skinMat
  );
  palm.position.set(0, -0.004, -0.11);
  g.add(palm);

  const fingerGeo = new RoundedBoxGeometry(0.017, 0.022, 0.08, 2, 0.008);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(fingerGeo, skinMat);
    f.position.set(-0.036 + i * 0.024, -0.004, -0.195);
    f.rotation.x = -0.35;
    g.add(f);
  }

  const thumb = new THREE.Mesh(
    new RoundedBoxGeometry(0.022, 0.024, 0.065, 2, 0.008),
    skinMat
  );
  thumb.position.set(-s * 0.048, -0.002, -0.115);
  thumb.rotation.set(-0.4, s * 0.5, 0);
  g.add(thumb);

  const anchor = new THREE.Group();
  const off = TUNING.heldItems.anchorOffset;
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

    this._opts = { ...TUNING.hands, ...options };

    // ensure camera is in scene graph so hands render
    if (camera.parent !== scene) {
      scene.add(camera);
    }

    this.root = new THREE.Group();
    this.root.name = 'fps-hands-root';
    camera.add(this.root);

    inventory.ensureMounted();

    this.skinMat = new THREE.MeshStandardMaterial({
      color: this._opts.skinColor,
      roughness: this._opts.skinRoughness,
      metalness: 0.02,
    });
    this.sleeveMat = new THREE.MeshStandardMaterial({
      color: this._opts.sleeveColor,
      roughness: 0.88,
    });
    this.cuffMat = new THREE.MeshStandardMaterial({
      color: this._opts.sleeveCuff,
      roughness: 0.85,
    });

    this.rightHand = makeHand(this.skinMat, this.sleeveMat, this.cuffMat, true);
    this.rightHand.scale.setScalar(this._opts.scale);
    this.rightHand.position.set(this._opts.rightPos.x, this._opts.rightPos.y, this._opts.rightPos.z);
    this.rightHand.rotation.set(this._opts.rightRot.x, this._opts.rightRot.y, this._opts.rightRot.z);

    this.leftHand = makeHand(this.skinMat, this.sleeveMat, this.cuffMat, false);
    this.leftHand.scale.setScalar(this._opts.scale);
    this.leftHand.position.set(this._opts.leftPos.x, this._opts.leftPos.y, this._opts.leftPos.z);
    this.leftHand.rotation.set(this._opts.leftRot.x, this._opts.leftRot.y, this._opts.leftRot.z);

    if (this._opts.shadow) {
      [this.rightHand, this.leftHand].forEach((h) =>
        h.traverse((x) => { if (x.isMesh) x.castShadow = true; })
      );
    }

    this.root.add(this.rightHand, this.leftHand);
    this.root.visible = this._opts.visible !== false;

    this._rBasePos = this.rightHand.position.clone();
    this._lBasePos = this.leftHand.position.clone();
    this._rBaseRotZ = this.rightHand.rotation.z;
    this._lBaseRotZ = this.leftHand.rotation.z;

    // toggle held item on inventory click
    this._unsubInv = eventBus.on('inventory:itemClicked', ({ id }) => {
      if (this._heldRight && this._heldRight.userData.heldId === id) {
        this.setHeld('right', null);
      } else {
        const mesh = createHeldItem(id);
        if (mesh) this.setHeld('right', mesh);
      }
    });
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

    const o = this._opts;
    const moving = !!state.moving;
    const speed = state.speed || 0;

    let bt = state.bobTime;
    if (typeof bt !== 'number') {
      bt = this._bobTime + dt * (moving ? (o.bobSpeed || 9.5) : 0);
      this._bobTime = bt;
    }

    const bobFactor = moving ? Math.min(1, speed / 1.5) : 0;
    const y = Math.sin(bt) * o.bobAmp * bobFactor;
    const z = Math.abs(Math.cos(bt)) * 0.010 * bobFactor;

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
    if (this._unsubInv) { this._unsubInv(); this._unsubInv = null; }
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
