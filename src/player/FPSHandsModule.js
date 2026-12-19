import * as THREE from 'three';
import { TUNING } from '../Tuning.js';
import { inventory } from './InventoryModule.js';
import { createHeldItem } from './HeldItems.js';
import { eventBus } from '../core/EventBus.js';
import { buildGermanStreetBuildingsV2 } from '../world/GermanBuildingsV2.js';

function makeHand(skinMat, sleeveMat, cuffMat, isRight) {
  const g = new THREE.Group();
  const s = isRight ? 1 : -1;

  // Forearm (sleeve)
  const forearm = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.038, 0.30, 4, 8),
    sleeveMat
  );
  forearm.rotation.x = Math.PI / 2;
  forearm.position.set(0, 0, 0.14);
  g.add(forearm);

  // Cuff
  const cuff = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.044, 0.04, 12),
    cuffMat
  );
  cuff.rotation.x = Math.PI / 2;
  cuff.position.set(0, 0, -0.025);
  g.add(cuff);

  // Palm
  const palm = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 12, 10),
    skinMat
  );
  palm.scale.set(1.0, 0.72, 1.15);
  palm.position.set(0, -0.004, -0.085);
  g.add(palm);

  // Fingers (capsules)
  for (let i = 0; i < 4; i++) {
    const finger = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.0095, 0.062, 3, 6),
      skinMat
    );
    finger.position.set(-0.028 + i * 0.019, -0.004, -0.17);
    finger.rotation.x = -0.32 - i * 0.025;
    if (i === 3) finger.scale.setScalar(0.85);
    g.add(finger);
  }

  // Thumb
  const thumb = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.011, 0.045, 3, 6),
    skinMat
  );
  thumb.position.set(-s * 0.043, -0.002, -0.10);
  thumb.rotation.set(-0.35, s * 0.55, 0);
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

    if (camera.parent !== scene) {
      scene.add(camera);
    }

    // === AUTO-PATCH German street buildings ===
    if (scene && typeof scene._buildGermanBuildings === 'function') {
      scene._buildGermanBuildings = (litWindows) => {
        buildGermanStreetBuildingsV2(
          scene._streetGroup,
          scene._canvasTex?.bind(scene),
          scene._textures,
          litWindows
        );
      };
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
