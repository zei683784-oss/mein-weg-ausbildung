import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  createWoodTexture,
  createPlasterTexture,
  createFabricTexture
} from '../assets/ProceduralTextures.js';

export class ApartmentModule {
  constructor(scene, texturesSink = []) {
    this.scene = scene;
    this._textures = texturesSink;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.obstacles = [];
    this.interactables = [];
    this.windowOpen = false;
    this.lampOn = true;
    this.fridgeOpen = false;

    this._mats = {};
    this._buildMaterials();
    this._buildLayout();
    this._buildRoomsAndFurniture();
    this._buildLifeDetails();
    this._registerInteractables();
  }

  _trackTex(tex) {
    if (tex && Array.isArray(this._textures)) {
      this._textures.push(tex);
    }
    return tex;
  }

  _buildMaterials() {
    const woodFloor = this._trackTex(createWoodTexture('#c49a6c', '#9c7248', 5, 5));
    const oakTex = this._trackTex(createWoodTexture('#b08354', '#875f36', 2, 2));
    const plaster = this._trackTex(createPlasterTexture('#ebe6dc', 3, 3));
    const rugTex = this._trackTex(createFabricTexture('#d6d3d1', '#a8a29e', 4, 4));
    const beddingTex = this._trackTex(createFabricTexture('#cbd5e1', '#94a3b8', 3, 3));
    const fabricGreyTex = this._trackTex(createFabricTexture('#64748b', '#475569', 2, 2));

    this._mats = {
      floor: new THREE.MeshStandardMaterial({ map: woodFloor, roughness: 0.68, metalness: 0.02 }),
      tile: new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.35, metalness: 0.05 }),
      wall: new THREE.MeshStandardMaterial({ map: plaster, roughness: 0.92 }),
      ceiling: new THREE.MeshStandardMaterial({ color: '#f5f2eb', roughness: 0.95 }),
      trim: new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5 }),
      oak: new THREE.MeshStandardMaterial({ map: oakTex, roughness: 0.62 }),
      darkMetal: new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.4, metalness: 0.55 }),
      chrome: new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.22, metalness: 0.8 }),
      rugLight: new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95 }),
      bedding: new THREE.MeshStandardMaterial({ map: beddingTex, roughness: 0.9 }),
      sheet: new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.88 }),
      chairFabric: new THREE.MeshStandardMaterial({ map: fabricGreyTex, roughness: 0.86 }),
      ceramic: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.18 }),
      glass: new THREE.MeshStandardMaterial({
        color: '#bae6fd',
        transparent: true,
        opacity: 0.22,
        roughness: 0.05
      }),
      plant: new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.72 }),
      binGreen: new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.6 }),
      binYellow: new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.6 }),
      binBlack: new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.65 })
    };
  }

  _addBox(geo, mat, pos, rot = null, cast = true, receive = true, parent = this.group) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    parent.add(mesh);
    return mesh;
  }

  _addObstacle(minX, maxX, minZ, maxZ) {
    this.obstacles.push({ minX, maxX, minZ, maxZ });
  }

  _buildLayout() {
    // Apartment bounds: X in [-3.4, 3.4] (6.8m), Z in [-3.4, 3.6] (7.0m), H = 2.8m
    const H = 2.8;

    // Main wood floor
    this._addBox(new THREE.PlaneGeometry(7.2, 7.4), this._mats.floor, [0, 0, 0.1], [-Math.PI / 2, 0, 0], false, true);

    // Kitchen & Bathroom tile overlays
    this._addBox(new THREE.PlaneGeometry(2.8, 3.2), this._mats.tile, [2.0, 0.004, 1.9], [-Math.PI / 2, 0, 0], false, true);
    this._addBox(new THREE.PlaneGeometry(2.4, 2.8), this._mats.tile, [-2.2, 0.004, 2.1], [-Math.PI / 2, 0, 0], false, true);

    // Ceiling
    this._addBox(new THREE.PlaneGeometry(7.2, 7.4), this._mats.ceiling, [0, H, 0.1], [Math.PI / 2, 0, 0], false, false);

    // Outer walls
    this._addBox(new THREE.BoxGeometry(0.14, H, 7.2), this._mats.wall, [-3.45, H / 2, 0.1]);
    this._addBox(new THREE.BoxGeometry(0.14, H, 7.2), this._mats.wall, [3.45, H / 2, 0.1]);
    this._addBox(new THREE.BoxGeometry(7.04, H, 0.14), this._mats.wall, [0, H / 2, 3.65]);

    // Back wall with window opening (Main Room)
    this._addBox(new THREE.BoxGeometry(2.65, H, 0.16), this._mats.wall, [-2.12, H / 2, -3.45]);
    this._addBox(new THREE.BoxGeometry(2.65, H, 0.16), this._mats.wall, [2.12, H / 2, -3.45]);
    this._addBox(new THREE.BoxGeometry(1.6, 1.05, 0.16), this._mats.wall, [0, 0.525, -3.45]);
    this._addBox(new THREE.BoxGeometry(1.6, 0.45, 0.16), this._mats.wall, [0, 2.575, -3.45]);

    // Inner partition: Kitchen (right-front) & Flur doorway
    this._addBox(new THREE.BoxGeometry(0.14, H, 1.6), this._mats.wall, [0.8, H / 2, 0.7]);
    this._addBox(new THREE.BoxGeometry(0.14, H, 0.8), this._mats.wall, [0.8, H / 2, 3.2]);
    this._addBox(new THREE.BoxGeometry(0.14, 0.65, 1.3), this._mats.wall, [0.8, 2.475, 2.15]);

    // Inner partition: Badezimmer (left-front) with doorway
    this._addBox(new THREE.BoxGeometry(2.4, H, 0.14), this._mats.wall, [-2.2, H / 2, 0.65]);
    this._addBox(new THREE.BoxGeometry(0.14, H, 1.4), this._mats.wall, [-1.05, H / 2, 1.35]);
    this._addBox(new THREE.BoxGeometry(0.14, H, 0.5), this._mats.wall, [-1.05, H / 2, 3.35]);
    this._addBox(new THREE.BoxGeometry(0.14, 0.65, 1.2), this._mats.wall, [-1.05, 2.475, 2.5]);

    // Wall collision boxes (with doorway gaps)
    this._addObstacle(-3.6, -3.28, -3.6, 3.8);
    this._addObstacle(3.28, 3.6, -3.6, 3.8);
    this._addObstacle(-3.6, 3.6, -3.6, -3.28);
    this._addObstacle(-3.6, 3.6, 3.48, 3.8);
    this._addObstacle(0.7, 0.9, -0.1, 1.5);
    this._addObstacle(0.7, 0.9, 2.8, 3.6);
    this._addObstacle(-3.5, -1.0, 0.55, 0.75);
    this._addObstacle(-1.15, -0.95, 0.65, 2.05);
    this._addObstacle(-1.15, -0.95, 3.1, 3.6);

    // Front Door (Flur)
    this._addBox(new THREE.BoxGeometry(0.95, 2.12, 0.08), this._mats.oak, [0, 1.06, 3.55]);
    this._addBox(new THREE.BoxGeometry(0.14, 0.03, 0.08), this._mats.chrome, [-0.36, 1.02, 3.49]);

    // Window frame & hinged sash
    const winGroup = new THREE.Group();
    winGroup.position.set(0, 1.7, -3.45);
    this._addBox(new THREE.BoxGeometry(1.64, 0.07, 0.2), this._mats.trim, [0, 0.65, 0], null, true, true, winGroup);
    this._addBox(new THREE.BoxGeometry(1.72, 0.06, 0.28), this._mats.trim, [0, -0.65, 0.05], null, true, true, winGroup);
    this._addBox(new THREE.BoxGeometry(0.07, 1.32, 0.2), this._mats.trim, [-0.79, 0, 0], null, true, true, winGroup);
    this._addBox(new THREE.BoxGeometry(0.07, 1.32, 0.2), this._mats.trim, [0.79, 0, 0], null, true, true, winGroup);
    this._windowSash = new THREE.Group();
    this._windowSash.position.set(-0.74, 0, 0);
    this._addBox(new THREE.BoxGeometry(1.48, 1.22, 0.04), this._mats.glass, [0.74, 0, 0], null, false, false, this._windowSash);
    winGroup.add(this._windowSash);
    this.group.add(winGroup);
  }

  _buildRoomsAndFurniture() {
    // Light grey/beige rug in main room
    this._addBox(new RoundedBoxGeometry(2.4, 0.025, 1.8, 2, 0.01), this._mats.rugLight, [-0.3, 0.012, -0.75], null, false, true);

    // Bed
    const bed = new THREE.Group();
    bed.position.set(-2.15, 0, -1.75);
    this._addBox(new RoundedBoxGeometry(1.3, 0.26, 2.1, 3, 0.03), this._mats.oak, [0, 0.22, 0], null, true, true, bed);
    this._addBox(new RoundedBoxGeometry(1.3, 0.9, 0.09, 3, 0.025), this._mats.oak, [0, 0.56, -1.0], null, true, true, bed);
    this._addBox(new RoundedBoxGeometry(1.2, 0.2, 1.98, 4, 0.05), this._mats.sheet, [0, 0.42, 0.02], null, true, true, bed);
    this._addBox(new RoundedBoxGeometry(1.24, 0.14, 1.35, 4, 0.06), this._mats.bedding, [0, 0.49, 0.34], null, true, true, bed);
    this._addBox(new RoundedBoxGeometry(0.72, 0.14, 0.42, 4, 0.06), this._mats.sheet, [0, 0.56, -0.72], [0.14, 0, 0], true, true, bed);
    this.group.add(bed);
    this._addObstacle(-2.85, -1.45, -2.85, -0.65);

    // Wardrobe
    this._addBox(new RoundedBoxGeometry(1.2, 2.1, 0.62, 3, 0.02), this._mats.oak, [2.45, 1.05, -2.9]);
    this._addObstacle(1.8, 3.1, -3.25, -2.55);

    // Desk + Monitor + Laptop + Lamp
    const desk = new THREE.Group();
    desk.position.set(2.75, 0, -1.15);
    desk.rotation.y = -Math.PI / 2;
    this._addBox(new RoundedBoxGeometry(1.65, 0.06, 0.76, 3, 0.02), this._mats.oak, [0, 0.75, 0], null, true, true, desk);
    this._addBox(new RoundedBoxGeometry(0.44, 0.72, 0.68, 2, 0.02), this._mats.oak, [0.56, 0.36, 0], null, true, true, desk);
    this._addBox(new RoundedBoxGeometry(0.66, 0.38, 0.035, 2, 0.01), this._mats.darkMetal, [0.16, 1.08, -0.18], null, true, true, desk);
    this._addBox(new RoundedBoxGeometry(0.36, 0.018, 0.25, 2, 0.006), this._mats.chrome, [-0.36, 0.79, -0.02], [0, 0.25, 0], true, true, desk);
    this._lampBulb = this._addBox(new THREE.SphereGeometry(0.05, 12, 12), new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#facc15', emissiveIntensity: 1.2 }), [-0.62, 1.08, -0.2], null, false, false, desk);
    this.group.add(desk);
    this._addObstacle(2.3, 3.2, -2.0, -0.3);

    // Grey fabric office chair (padded seat, curved backrest, armrests, 5-star base + wheels)
    const chair = new THREE.Group();
    chair.position.set(1.85, 0, -1.15);
    chair.rotation.y = Math.PI * 0.65;
    const wheelGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.025, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      this._addBox(new RoundedBoxGeometry(0.035, 0.025, 0.26, 2, 0.008), this._mats.chrome, [Math.sin(a) * 0.12, 0.085, Math.cos(a) * 0.12], [0, a, 0], true, true, chair);
      this._addBox(wheelGeo, this._mats.darkMetal, [Math.sin(a) * 0.24, 0.03, Math.cos(a) * 0.24], [0, a, 0], true, true, chair);
    }
    this._addBox(new THREE.CylinderGeometry(0.026, 0.026, 0.34, 12), this._mats.chrome, [0, 0.28, 0], null, true, true, chair);
    this._addBox(new RoundedBoxGeometry(0.5, 0.09, 0.48, 4, 0.04), this._mats.chairFabric, [0, 0.47, 0], null, true, true, chair);
    this._addBox(new RoundedBoxGeometry(0.46, 0.54, 0.07, 4, 0.035), this._mats.chairFabric, [0, 0.78, -0.21], [-0.12, 0, 0], true, true, chair);
    [-0.25, 0.25].forEach((ax) => {
      this._addBox(new THREE.CylinderGeometry(0.018, 0.018, 0.2, 8), this._mats.chrome, [ax, 0.58, 0.02], null, true, true, chair);
      this._addBox(new RoundedBoxGeometry(0.05, 0.03, 0.28, 2, 0.01), this._mats.chairFabric, [ax, 0.69, 0.02], null, true, true, chair);
    });
    this.group.add(chair);

    // Radiator
    const rad = new THREE.Group();
    rad.position.set(0, 0.45, -3.32);
    for (let i = -5; i <= 5; i++) {
      this._addBox(new RoundedBoxGeometry(0.06, 0.56, 0.1, 2, 0.015), this._mats.trim, [i * 0.085, 0, 0], null, true, true, rad);
    }
    this.group.add(rad);

    // Küche (Kitchenette + Fridge + Dining table + Mülltrennung)
    this._addBox(new RoundedBoxGeometry(2.1, 0.88, 0.62, 2, 0.02), this._mats.oak, [2.25, 0.44, 3.2]);
    this._addBox(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 10), this._mats.chrome, [1.85, 0.99, 3.2]);
    this._addBox(new RoundedBoxGeometry(0.55, 0.02, 0.5, 2, 0.005), this._mats.darkMetal, [2.65, 0.89, 3.2]);
    this._addObstacle(1.15, 3.3, 2.85, 3.55);

    // Fridge (hinged door)
    this._addBox(new RoundedBoxGeometry(0.68, 1.85, 0.65, 3, 0.02), this._mats.ceramic, [3.02, 0.925, 1.6]);
    this._fridgeDoor = new THREE.Group();
    this._fridgeDoor.position.set(2.7, 0.925, 1.28);
    this._addBox(new RoundedBoxGeometry(0.06, 1.8, 0.64, 2, 0.015), this._mats.ceramic, [0, 0, 0.32], null, true, true, this._fridgeDoor);
    this.group.add(this._fridgeDoor);
    this._addObstacle(2.65, 3.4, 1.25, 2.0);

    // Dining table & 2 chairs
    this._addBox(new RoundedBoxGeometry(0.95, 0.05, 0.72, 2, 0.015), this._mats.oak, [1.65, 0.74, 1.8]);
    this._addBox(new RoundedBoxGeometry(0.42, 0.44, 0.42, 2, 0.02), this._mats.oak, [1.3, 0.22, 1.45]);
    this._addBox(new RoundedBoxGeometry(0.42, 0.44, 0.42, 2, 0.02), this._mats.oak, [2.0, 0.22, 1.45]);

    // German Mülltrennung bins
    this._addBox(new THREE.CylinderGeometry(0.14, 0.12, 0.42, 14), this._mats.binGreen, [1.1, 0.21, 3.25]);
    this._addBox(new THREE.CylinderGeometry(0.14, 0.12, 0.42, 14), this._mats.binYellow, [1.4, 0.21, 3.25]);
    this._addBox(new THREE.CylinderGeometry(0.14, 0.12, 0.42, 14), this._mats.binBlack, [1.7, 0.21, 3.25]);

    // Badezimmer (Shower, Toilet, Sink + Mirror, Washing machine)
    this._addBox(new RoundedBoxGeometry(0.95, 2.05, 0.95, 2, 0.02), this._mats.glass, [-2.85, 1.025, 1.25], null, false, false);
    this._addBox(new THREE.CylinderGeometry(0.22, 0.18, 0.42, 14), this._mats.ceramic, [-3.05, 0.21, 2.35]);
    this._addBox(new RoundedBoxGeometry(0.62, 0.84, 0.58, 2, 0.02), this._mats.ceramic, [-3.05, 0.42, 3.1]);
    this._addBox(new RoundedBoxGeometry(0.56, 0.8, 0.55, 2, 0.02), this._mats.ceramic, [-1.55, 0.4, 3.2]);
    this._addBox(new THREE.BoxGeometry(0.65, 0.72, 0.04), this._mats.chrome, [-1.55, 1.45, 3.46]);
    this._addObstacle(-3.4, -2.35, 0.75, 3.5);
    this._addObstacle(-1.9, -1.2, 2.85, 3.5);

    // Flur shoe rack & mirror
    this._addBox(new RoundedBoxGeometry(0.85, 0.46, 0.34, 2, 0.02), this._mats.oak, [0.45, 0.23, 3.35]);
    this._addBox(new THREE.BoxGeometry(0.52, 1.05, 0.04), this._mats.chrome, [-0.55, 1.45, 3.46]);
  }

  _buildLifeDetails() {
    // Doormat at front door
    this._addBox(new RoundedBoxGeometry(0.75, 0.02, 0.45, 2, 0.008), this._mats.chairFabric, [0, 0.01, 3.05], null, false, true);
    // Mug & plate
    this._addBox(new THREE.CylinderGeometry(0.04, 0.036, 0.09, 12), this._mats.ceramic, [2.72, 0.825, -0.95]);
    this._addBox(new THREE.CylinderGeometry(0.11, 0.09, 0.02, 16), this._mats.ceramic, [1.65, 0.775, 1.8]);
    // Books on desk
    this._addBox(new THREE.BoxGeometry(0.18, 0.04, 0.24), this._mats.binYellow, [2.75, 0.8, -1.55]);
    // Clothes on chair
    this._addBox(new RoundedBoxGeometry(0.38, 0.06, 0.32, 2, 0.02), this._mats.bedding, [1.85, 0.54, -1.15]);
    // Towel in bathroom
    this._addBox(new RoundedBoxGeometry(0.32, 0.08, 0.14, 2, 0.02), this._mats.rugLight, [-2.35, 0.86, 3.35]);
    // Small plant in kitchen
    this._addBox(new THREE.CylinderGeometry(0.09, 0.07, 0.16, 12), this._mats.oak, [1.3, 0.96, 3.2]);
    this._addBox(new THREE.SphereGeometry(0.14, 12, 12), this._mats.plant, [1.3, 1.12, 3.2]);
    // Wall clock & poster
    this._addBox(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 18), this._mats.trim, [-0.95, 2.15, -3.36], [Math.PI / 2, 0, 0]);
    this._addBox(new THREE.BoxGeometry(0.68, 0.9, 0.03), this._mats.oak, [-3.36, 1.65, -0.9], [0, Math.PI / 2, 0]);
  }

  _registerInteractables() {
    this.interactables = [
      { id: 'laptop', icon: '💻', key: 'interact.laptop', fallback: 'استخدام اللابتوب', x: 2.35, z: -1.15, radius: 1.35 },
      { id: 'bed', icon: '🛏️', key: 'interact.bed', fallback: 'النوم', x: -1.35, z: -1.75, radius: 1.35 },
      { id: 'radiator', icon: '🔥', key: 'interact.radiator', fallback: 'التدفئة', x: 0, z: -3.15, radius: 1.3 },
      { id: 'window', icon: '🪟', key: 'interact.window', fallback: 'النافذة', x: 0, z: -3.15, radius: 1.3 },
      { id: 'wardrobe', icon: '👔', key: 'interact.wardrobe', fallback: 'الخزانة', x: 2.2, z: -2.5, radius: 1.3 },
      { id: 'fridge', icon: '🧊', key: 'interact.fridge', fallback: 'الثلاجة / الطبخ', x: 2.6, z: 1.6, radius: 1.3 },
      { id: 'trash', icon: '♻️', key: 'interact.trash', fallback: 'فرز النفايات', x: 1.4, z: 3.05, radius: 1.2 },
      { id: 'shower', icon: '🚿', key: 'interact.shower', fallback: 'الاستحمام', x: -2.4, z: 1.3, radius: 1.25 },
      { id: 'toilet', icon: '🚽', key: 'interact.toilet', fallback: 'المرحاض', x: -2.75, z: 2.35, radius: 1.2 },
      { id: 'sink', icon: '🪥', key: 'interact.sink', fallback: 'تفريش الأسنان', x: -1.55, z: 2.8, radius: 1.2 },
      { id: 'door', icon: '🚪', key: 'interact.door', fallback: 'الخروج (Berufsschule)', x: 0, z: 3.15, radius: 1.25 }
    ];
  }

  toggleWindow() {
    this.windowOpen = !this.windowOpen;
    if (this._windowSash) {
      this._windowSash.rotation.y = this.windowOpen ? 0.65 : 0;
    }
    return this.windowOpen;
  }

  toggleLamp() {
    this.lampOn = !this.lampOn;
    if (this._lampBulb && this._lampBulb.material) {
      this._lampBulb.material.emissiveIntensity = this.lampOn ? 1.2 : 0;
    }
    return this.lampOn;
  }

  toggleFridge() {
    this.fridgeOpen = !this.fridgeOpen;
    if (this._fridgeDoor) {
      this._fridgeDoor.rotation.y = this.fridgeOpen ? -1.1 : 0;
    }
    return this.fridgeOpen;
  }

  canMoveTo(x, z, radius = 0.34) {
    for (const o of this.obstacles) {
      if (x + radius > o.minX && x - radius < o.maxX && z + radius > o.minZ && z - radius < o.maxZ) {
        return false;
      }
    }
    return true;
  }

  dispose() {
    this.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
    });
    Object.values(this._mats).forEach((m) => m.dispose());
    this.scene.remove(this.group);
  }
}
