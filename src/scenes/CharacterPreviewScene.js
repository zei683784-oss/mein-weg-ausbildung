import * as THREE from 'three';
import { buildCharacter } from './CharacterBuilder.js';

export class CharacterPreviewScene {
  constructor(initialAppearance = {}) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0f172a');

    this.camera = new THREE.PerspectiveCamera(
      40,
      window.innerWidth / window.innerHeight,
      0.1,
      50
    );
    this.camera.position.set(0, 1.35, 3.2);
    this.camera.lookAt(0, 1.0, 0);

    // Studio lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.55);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff5e6, 1.35);
    keyLight.position.set(2.5, 4, 3);
    keyLight.castShadow = true;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.7);
    rimLight.position.set(-2.5, 2.5, -2.5);
    this.scene.add(rimLight);

    // Pedestal
    this._pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.75, 0.12, 32),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.3 })
    );
    this._pedestal.position.y = -0.06;
    this._pedestal.receiveShadow = true;
    this.scene.add(this._pedestal);

    this._character = null;
    this._rotationY = 0;
    this._autoRotate = true;

    this.updateAppearance(initialAppearance);
  }

  _disposeObject3D(obj) {
    if (!obj) return;
    obj.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((m) => {
          if (m.map) m.map.dispose();
          m.dispose();
        });
      }
    });
  }

  updateAppearance(appearance) {
    if (this._character) {
      this._rotationY = this._character.rotation.y;
      this.scene.remove(this._character);
      this._disposeObject3D(this._character);
    }
    this._character = buildCharacter(appearance);
    this._character.rotation.y = this._rotationY;
    this.scene.add(this._character);
  }

  onResize(width, height) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  update(dt) {
    if (this._character && this._autoRotate) {
      this._character.rotation.y += dt * 0.45;
    }
  }

  dispose() {
    if (this._character) {
      this.scene.remove(this._character);
      this._disposeObject3D(this._character);
      this._character = null;
    }
    if (this._pedestal) {
      this.scene.remove(this._pedestal);
      this._disposeObject3D(this._pedestal);
      this._pedestal = null;
    }
  }
}
