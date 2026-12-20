import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { TUNING } from '../Tuning.js';
import { inventory } from './InventoryModule.js';
import { createHeldItem } from './HeldItems.js';
import { eventBus } from '../core/EventBus.js';
import { buildGermanStreetBuildingsV2 } from '../world/GermanBuildingsV2.js';
import { audioModule } from '../world/AudioModule.js';

const UP = new THREE.Vector3(0, 1, 0);

function orientAlong(mesh, dir) {
  const d = dir.clone().normalize();
  mesh.quaternion.setFromUnitVectors(UP, d);
}

function makeHand(skinMat, sleeveMat, cuffMat, isRight) {
  const g = new THREE.Group();
  const s = isRight ? 1 : -1;

  const forearmDir = new THREE.Vector3(s * 0.08, -0.05, 1);
  const forearm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.050, 0.036, 0.24, 16),
    sleeveMat
  );
  orientAlong(forearm, forearmDir);
  forearm.position.set(s * 0.014, -0.014, 0.065);
  g.add(forearm);

  const cuff = new THREE.Mesh(
    new THREE.CylinderGeometry(0.039, 0.041, 0.035, 16),
    cuffMat
  );
  orientAlong(cuff, forearmDir);
  cuff.position.set(s * 0.006, -0.006, -0.045);
  g.add(cuff);

  const wrist = new THREE.Mesh(
    new THREE.SphereGeometry(0.040, 16, 12),
    skinMat
  );
  wrist.scale.set(1.0, 0.58, 1.25);
  wrist.position.set(0, -0.002, -0.105);
  g.add(wrist);

  const palm = new THREE.Mesh(
    new RoundedBoxGeometry(0.078, 0.028, 0.078, 4, 0.012),
    skinMat
  );
  palm.position.set(0, -0.006, -0.158);
  palm.rotation.x = -0.08;
  g.add(palm);

  const fingerX = [-0.028, -0.0095, 0.0095, 0.028].map((x) => x * s);
  const fingerLen = [0.052, 0.058, 0.054, 0.043];
  const fingerCurl = [0.22, 0.25, 0.28, 0.32];

  for (let i = 0; i < 4; i++) {
    const r = 0.0088;
    const len = fingerLen[i];
    const dir = new THREE.Vector3(0, -fingerCurl[i], -1);
    const finger = new THREE.Mesh(
      new THREE.CapsuleGeometry(r, len, 4, 8),
      skinMat
    );
    orientAlong(finger, dir);

    const base = new THREE.Vector3(fingerX[i], -0.010, -0.188);
    finger.position
      .copy(base)
      .addScaledVector(dir.normalize(), len / 2 + r * 0.8);
    g.add(finger);
  }

  const thumbR = 0.0102;
  const thumbLen = 0.036;
  const thumbDir = new THREE.Vector3(-s * 0.62, -0.16, -0.77);
  const thumb = new THREE.Mesh(
    new THREE.CapsuleGeometry(thumbR, thumbLen, 4, 8),
    skinMat
  );
  orientAlong(thumb, thumbDir);
  const thumbBase = new THREE.Vector3(-s * 0.036, -0.008, -0.118);
  thumb.position
    .copy(thumbBase)
    .addScaledVector(thumbDir.normalize(), thumbLen / 2 + thumbR * 0.8);
  g.add(thumb);

  const anchor = new THREE.Group();
  const off = TUNING.heldItems?.anchorOffset || { x: 0, y: -0.005, z: -0.17 };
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

    this._lastFootstepFloor = 0;
    this._wasMoving = false;

    this._opts = {
      ...TUNING.hands,
      ...options,
      rightPos: { x: 0.25, y: -0.24, z: -0.44 },
      leftPos: { x: -0.25, y: -0.24, z: -0.44 },
      rightRot: { x: -0.10, y: -0.15, z: -0.06 },
      leftRot: { x: -0.10, y: 0.15, z: 0.06 },
      scale: 1.0
    };

    if (camera.parent !== scene) {
      scene.add(camera);
    }

    this.root = new THREE.Group();
    this.root.name = 'fps-hands-root';
    camera.add(this.root);

    this._fillLight = new THREE.PointLight('#fff2e0', 0.55, 1.4, 2);
    this._fillLight.position.set(0, 0.12, -0.2);
    this.root.add(this._fillLight);

    inventory.ensureMounted();
    audioModule.init();

    this.skinMat = new THREE.MeshStandardMaterial({
      color: this._opts.skinColor || '#dfb295',
      roughness: this._opts.skinRoughness ?? 0.65,
      metalness: 0.0
    });
    this.sleeveMat = new THREE.MeshStandardMaterial({
      color: this._opts.sleeveColor || '#1e293b',
      roughness: 0.88
    });
    this.cuffMat = new THREE.MeshStandardMaterial({
      color: this._opts.sleeveCuff || '#0f172a',
      roughness: 0.85
    });

    this.rightHand = makeHand(this.skinMat, this.sleeveMat, this.cuffMat, true);
    this.rightHand.scale.setScalar(this._opts.scale);
    this.rightHand.position.set(
      this._opts.rightPos.x,
      this._opts.rightPos.y,
      this._opts.rightPos.z
    );
    this.rightHand.rotation.set(
      this._opts.rightRot.x,
      this._opts.rightRot.y,
      this._opts.rightRot.z
    );

    this.leftHand = makeHand(this.skinMat, this.sleeveMat, this.cuffMat, false);
    this.leftHand.scale.setScalar(this._opts.scale);
    this.leftHand.position.set(
      this._opts.leftPos.x,
      this._opts.leftPos.y,
      this._opts.leftPos.z
    );
    this.leftHand.rotation.set(
      this._opts.leftRot.x,
      this._opts.leftRot.y,
      this._opts.leftRot.z
    );

    this.root.add(this.rightHand, this.leftHand);
    this.root.visible = this._opts.visible !== false;

    this._rBasePos = this.rightHand.position.clone();
    this._lBasePos = this.leftHand.position.clone();
    this._rBaseRotZ = this.rightHand.rotation.z;
    this._lBaseRotZ = this.leftHand.rotation.z;

    this._unsubInv = eventBus.on('inventory:itemClicked', ({ id }) => {
      if (this._heldRight && this._heldRight.userData.heldId === id) {
        this.setHeld('right', null);
        audioModule.sfx('drop');
      } else {
        const mesh = createHeldItem(id);
        if (mesh) {
          this.setHeld('right', mesh);
          audioModule.sfx('pickup');
        }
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

  _triggerFootstep() {
    let scene = 'none';
    if (document.querySelector('.gs-root')) scene = 'street';
    else if (document.querySelector('.st-root')) scene = 'stairwell';
    else if (document.querySelector('#hud-interact-btn')) scene = 'apartment';

    if (scene === 'street') {
      audioModule.footstep('asphalt');
    } else if (scene === 'apartment') {
      audioModule.footstep('wood');
    }
    // stairwell has its own footstep sound from StairwellScene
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
      bt = this._bobTime + dt * (moving ? o.bobSpeed || 9.5 : 0);
      this._bobTime = bt;
    }

    const bobFactor = moving ? Math.min(1, speed / 1.5) : 0;
    const y = Math.sin(bt) * (o.bobAmp || 0.014) * bobFactor;
    const z = Math.abs(Math.cos(bt)) * 0.009 * bobFactor;

    let swayTarget = 0;
    if (typeof state.yawDelta === 'number') {
      swayTarget = THREE.MathUtils.clamp(-state.yawDelta * 0.9, -0.05, 0.05);
    }
    this._sway += (swayTarget - this._sway) * Math.min(1, dt * 8);

    this.rightHand.position.set(
      this._rBasePos.x + this._sway * 0.018,
      this._rBasePos.y + y,
      this._rBasePos.z + z
    );
    this.leftHand.position.set(
      this._lBasePos.x + this._sway * 0.018,
      this._lBasePos.y - y,
      this._lBasePos.z + z
    );

    this.rightHand.rotation.z = this._rBaseRotZ + this._sway * 0.12;
    this.leftHand.rotation.z = this._lBaseRotZ + this._sway * 0.12;

    // Footstep detection
    if (typeof bt === 'number') {
      const floor = Math.floor(bt / Math.PI);
      if (moving) {
        if (!this._wasMoving) {
          this._triggerFootstep();
          this._lastFootstepFloor = floor;
        } else if (floor !== this._lastFootstepFloor) {
          this._triggerFootstep();
          this._lastFootstepFloor = floor;
        }
      } else {
        this._lastFootstepFloor = floor;
      }
    }
    this._wasMoving = moving;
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
