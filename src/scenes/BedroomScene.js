import * as THREE from 'three';
import { LightingRig } from './LightingRig.js';
import { buildCharacter } from './CharacterBuilder.js';
import {
  createWoodTexture,
  createPlasterTexture,
  createFabricTexture
} from '../assets/ProceduralTextures.js';
import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { eventBus } from '../core/EventBus.js';

export class BedroomScene {
  constructor() {
    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(
      50,
      window.innerWidth / window.innerHeight,
      0.1,
      100
    );

    // Orbit camera state (touch & mouse drag)
    this._camTarget = new THREE.Vector3(0, 1.1, 0);
    this._camAngle = Math.PI * 0.25;
    this._camPitch = 0.32;
    this._camDistance = 5.4;
    this._isDragging = false;
    this._lastPointer = { x: 0, y: 0 };

    this._textures = [];
    this._lighting = new LightingRig(this.scene);
    this._character = null;

    this._buildRoom();
    this._spawnCharacter();
    this._updateCamera();
    this._lighting.updateByTime(timeSystem.getNormalizedDayTime());

    this._bindEvents();
  }

  _buildRoom() {
    const woodFloorTex = createWoodTexture('#8c6239', '#5a3a1e', 3, 3);
    const deskWoodTex = createWoodTexture('#6b4423', '#3e2510', 1, 1);
    const wallTex = createPlasterTexture('#e8e4da', 2, 2);
    const beddingTex = createFabricTexture('#2b4c7e', '#3b649f', 3, 3);
    const rugTex = createFabricTexture('#334155', '#475569', 4, 4);
    this._textures.push(woodFloorTex, deskWoodTex, wallTex, beddingTex, rugTex);

    const floorMat = new THREE.MeshStandardMaterial({ map: woodFloorTex, roughness: 0.75 });
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9 });
    const deskMat = new THREE.MeshStandardMaterial({ map: deskWoodTex, roughness: 0.65 });
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.5 });
    const beddingMat = new THREE.MeshStandardMaterial({ map: beddingTex, roughness: 0.85 });
    const pillowMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.9 });
    const rugMat = new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95 });

    // Floor (5m x 5m)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Back Wall & Left Wall (cutaway style for clear view)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(5, 2.8, 0.12), wallMat);
    backWall.position.set(0, 1.4, -2.5);
    backWall.receiveShadow = true;
    this.scene.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.8, 5), wallMat);
    leftWall.position.set(-2.5, 1.4, 0);
    leftWall.receiveShadow = true;
    this.scene.add(leftWall);

    // Window on back wall
    const windowFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 1.2, 0.16),
      new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.5 })
    );
    windowFrame.position.set(0.6, 1.55, -2.46);
    this.scene.add(windowFrame);

    const windowGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(1.32, 1.02),
      new THREE.MeshStandardMaterial({
        color: '#bae6fd',
        emissive: '#38bdf8',
        emissiveIntensity: 0.25,
        roughness: 0.1
      })
    );
    windowGlass.position.set(0.6, 1.55, -2.37);
    this.scene.add(windowGlass);

    // Rug in center
    const rug = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.02, 1.6), rugMat);
    rug.position.set(0.2, 0.01, 0.3);
    rug.receiveShadow = true;
    this.scene.add(rug);

    // Bed (left-back corner)
    const bedGroup = new THREE.Group();
    bedGroup.position.set(-1.45, 0, -1.25);

    const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.32, 2.1), deskMat);
    bedFrame.position.y = 0.16;
    bedFrame.castShadow = true;
    bedFrame.receiveShadow = true;
    bedGroup.add(bedFrame);

    const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.22, 2.0), beddingMat);
    mattress.position.y = 0.42;
    mattress.castShadow = true;
    mattress.receiveShadow = true;
    bedGroup.add(mattress);

    const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, 0.42), pillowMat);
    pillow.position.set(0, 0.58, -0.72);
    pillow.castShadow = true;
    bedGroup.add(pillow);

    this.scene.add(bedGroup);

    // Study / IT Desk (back-right)
    const deskGroup = new THREE.Group();
    deskGroup.position.set(1.15, 0, -1.95);

    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.72), deskMat);
    deskTop.position.y = 0.76;
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    deskGroup.add(deskTop);

    const legGeo = new THREE.BoxGeometry(0.05, 0.74, 0.05);
    [[-0.68, -0.3], [0.68, -0.3], [-0.68, 0.3], [0.68, 0.3]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, darkMetalMat);
      leg.position.set(lx, 0.37, lz);
      leg.castShadow = true;
      deskGroup.add(leg);
    });

    // Monitor on desk
    const monitorScreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.36, 0.03),
      new THREE.MeshStandardMaterial({
        color: '#0f172a',
        emissive: '#0ea5e9',
        emissiveIntensity: 0.35,
        roughness: 0.2
      })
    );
    monitorScreen.position.set(0, 1.05, -0.18);
    monitorScreen.castShadow = true;
    deskGroup.add(monitorScreen);

    const monitorStand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.08), darkMetalMat);
    monitorStand.position.set(0, 0.85, -0.18);
    deskGroup.add(monitorStand);

    this.scene.add(deskGroup);

    // Wardrobe (left-front)
    const wardrobe = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.0, 1.1), deskMat);
    wardrobe.position.set(-2.1, 1.0, 1.2);
    wardrobe.castShadow = true;
    wardrobe.receiveShadow = true;
    this.scene.add(wardrobe);
  }

  _spawnCharacter() {
    if (this._character) {
      this.scene.remove(this._character);
    }
    const appearance = gameState.state.player?.appearance || {};
    this._character = buildCharacter(appearance);
    this._character.position.set(0.25, 0, 0.25);
    this._character.rotation.y = Math.PI * 0.15;
    this.scene.add(this._character);
  }

  _bindEvents() {
    this._onPointerDown = (e) => {
      if (e.target.id !== 'game-canvas') return;
      this._isDragging = true;
      this._lastPointer.x = e.clientX;
      this._lastPointer.y = e.clientY;
    };

    this._onPointerMove = (e) => {
      if (!this._isDragging) return;
      const dx = e.clientX - this._lastPointer.x;
      const dy = e.clientY - this._lastPointer.y;
      this._lastPointer.x = e.clientX;
      this._lastPointer.y = e.clientY;

      this._camAngle -= dx * 0.007;
      this._camPitch = Math.max(0.12, Math.min(0.85, this._camPitch + dy * 0.005));
      this._updateCamera();
    };

    this._onPointerUp = () => {
      this._isDragging = false;
    };

    this._onTimeTick = ({ normalized }) => {
      this._lighting.updateByTime(normalized);
    };

    window.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    this._unsubTime = eventBus.on('time:tick', this._onTimeTick);
  }

  _updateCamera() {
    const x = this._camTarget.x + Math.sin(this._camAngle) * Math.cos(this._camPitch) * this._camDistance;
    const y = this._camTarget.y + Math.sin(this._camPitch) * this._camDistance;
    const z = this._camTarget.z + Math.cos(this._camAngle) * Math.cos(this._camPitch) * this._camDistance;

    this.camera.position.set(x, y, z);
    this.camera.lookAt(this._camTarget);
  }

  onResize(width, height) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  update(dt) {
    timeSystem.update(dt);
    // Subtle idle breathing animation
    if (this._character) {
      this._character.position.y = Math.sin(performance.now() * 0.0025) * 0.012;
    }
  }

  dispose() {
    window.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    if (this._unsubTime) this._unsubTime();
    this._lighting.dispose();
    this._textures.forEach((t) => t.dispose());
  }
}
