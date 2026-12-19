import * as THREE from 'three';
import { GermanArchitectureBuilder } from './GermanArchitecture.js';
import {
  createAsphaltTexture,
  createSidewalkTexture,
  createBikeLaneTexture,
  createCurbTexture,
  createCanvasTexture
} from './GermanWorldTextures.js';
import {
  createStreetLamp,
  createTrafficLight,
  createGermanBus42,
  createParkedCar,
  createTree,
  createGermanWasteBins
} from './StreetProps.js';

const PI = Math.PI;

/**
 * Full German Street Zone in local coordinates (y=0 is EG street level).
 * Street runs along Z from -65 to +55.
 * Cross-section X:
 *   Left buildings facade: x = -9.5
 *   Left sidewalk: [-9.5, -6.5]
 *   Asphalt road: [-6.5, 3.0]
 *   Red bike lane (Radweg): [3.0, 4.4]
 *   Right sidewalk (Gehweg): [4.4, 9.5]
 *   Right buildings facade (incl. Home Nr. 14): x = 9.5
 */
export class GermanStreetModule {
  constructor(scene, texturesSink = []) {
    this.scene = scene;
    this._textures = texturesSink;
    this.group = new THREE.Group();
    this.group.position.set(0, -2.8, 100); // so street is separate from apartment coords
    this.group.visible = false;
    this.scene.add(this.group);

    this.obstacles = [];
    this.interactables = [];
    this._lampMats = [];
    this._trafficLights = [];
    this._bus = null;
    this._busBaseZ = -8;

    this._buildGround();
    this._buildBuildings();
    this._buildProps();
    this._buildBusStopAndBus();
    this._registerInteractables();
  }

  _obs(minX, maxX, minZ, maxZ) {
    this.obstacles.push({ minX, maxX, minZ, maxZ });
  }

  _buildGround() {
    const asphaltTex = createAsphaltTexture(2, 26);
    const sidewalkTex = createSidewalkTexture(2, 22);
    const bikeTex = createBikeLaneTexture(1, 26);
    const curbTex = createCurbTexture(1, 22);
    this._textures.push(asphaltTex, sidewalkTex, bikeTex, curbTex);

    const matAsphalt = new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.88 });
    const matSidewalk = new THREE.MeshStandardMaterial({ map: sidewalkTex, roughness: 0.84 });
    const matBike = new THREE.MeshStandardMaterial({ map: bikeTex, roughness: 0.78 });
    const matCurb = new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.8 });

    const length = 130;
    const midZ = -5;

    // Road [-6.5, 3.0] => width 9.5
    const road = new THREE.Mesh(new THREE.PlaneGeometry(9.5, length), matAsphalt);
    road.rotation.x = -PI / 2;
    road.position.set(-1.75, 0.002, midZ);
    road.receiveShadow = true;
    this.group.add(road);

    // Center dashed lane marking
    const dashMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.65 });
    for (let z = -66; z <= 56; z += 6) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 2.6), dashMat);
      dash.rotation.x = -PI / 2;
      dash.position.set(-1.75, 0.008, z);
      this.group.add(dash);
    }

    // Red bike lane [3.0, 4.4] => width 1.4
    const bike = new THREE.Mesh(new THREE.PlaneGeometry(1.4, length), matBike);
    bike.rotation.x = -PI / 2;
    bike.position.set(3.7, 0.012, midZ);
    bike.receiveShadow = true;
    this.group.add(bike);

    // Right sidewalk [4.4, 9.5] => width 5.1, height 0.14
    const rSidewalk = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.14, length), matSidewalk);
    rSidewalk.position.set(6.95, 0.07, midZ);
    rSidewalk.receiveShadow = true;
    this.group.add(rSidewalk);

    const rCurb = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, length), matCurb);
    rCurb.position.set(4.45, 0.08, midZ);
    this.group.add(rCurb);

    // Left sidewalk [-9.5, -6.5] => width 3.0, height 0.14
    const lSidewalk = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.14, length), matSidewalk);
    lSidewalk.position.set(-8.0, 0.07, midZ);
    lSidewalk.receiveShadow = true;
    this.group.add(lSidewalk);

    const lCurb = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, length), matCurb);
    lCurb.position.set(-6.55, 0.08, midZ);
    this.group.add(lCurb);

    // Zebrastreifen (crosswalk) at z = -12
    for (let i = 0; i < 7; i++) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 3.6), dashMat);
      stripe.rotation.x = -PI / 2;
      stripe.position.set(-5.6 + i * 1.25, 0.014, -12);
      this.group.add(stripe);
    }
  }

  _buildBuildings() {
    const arch = new GermanArchitectureBuilder(this._textures);

    // RIGHT SIDE (facade at x = 9.5, side='right')
    // Home Building Nr. 14 at z = 20
    arch.buildBuilding(this.group, {
      x: 9.5, z: 20, width: 18, depth: 9, floors: 4, side: 'right',
      wallColor: '#d8c8a8', hasHomeDoor: true, doorLabel: 'Nr. 14', seed: 14
    });
    // Bäckerei Müller at z = 3
    arch.buildBuilding(this.group, {
      x: 9.5, z: 3, width: 15, depth: 9, floors: 3, side: 'right',
      wallColor: '#e2d6bd', seed: 21,
      shop: { title: 'BÄCKEREI MÜLLER', subtitle: 'Frisches Brot & Brötchen', bg: '#78350f', fg: '#fef3c7', accent: '#f59e0b', awning: 'red' }
    });
    // Apotheke at z = -13
    arch.buildBuilding(this.group, {
      x: 9.5, z: -13, width: 15, depth: 9, floors: 4, side: 'right',
      wallColor: '#cfc5b4', seed: 33,
      shop: { title: 'APOTHEKE', subtitle: 'Gesundheit & Pflege', bg: '#f8fafc', fg: '#dc2626', accent: '#16a34a', awning: 'green' }
    });
    // Döner & Imbiss at z = -29
    arch.buildBuilding(this.group, {
      x: 9.5, z: -29, width: 16, depth: 9, floors: 3, side: 'right',
      wallColor: '#c9b99a', seed: 47,
      shop: { title: 'DÖNER & PIZZA', subtitle: 'Imbiss • Halal', bg: '#7f1d1d', fg: '#fef08a', accent: '#f97316', awning: 'red' }
    });
    // Kiosk / Lotto at z = -47
    arch.buildBuilding(this.group, {
      x: 9.5, z: -47, width: 17, depth: 9, floors: 3, side: 'right',
      wallColor: '#c4a484', seed: 59,
      shop: { title: 'KIOSK & LOTTO', subtitle: 'Zeitschriften • Getränke', bg: '#1e3a8a', fg: '#ffffff', accent: '#facc15', awning: 'yellow' }
    });

    // LEFT SIDE (facade at x = -9.5, side='left')
    // Sparkasse at z = 14
    arch.buildBuilding(this.group, {
      x: -9.5, z: 14, width: 18, depth: 9, floors: 3, side: 'left',
      wallColor: '#d1c7b7', seed: 71,
      shop: { title: 'SPARKASSE', subtitle: 'Finanzgruppe', bg: '#dc2626', fg: '#ffffff', accent: '#f8fafc', awning: 'red' }
    });
    // Berufsschule at z = -5
    arch.buildBuilding(this.group, {
      x: -9.5, z: -5, width: 18, depth: 9, floors: 4, side: 'left',
      wallColor: '#cbd5e1', style: 'modern', seed: 83,
      shop: { title: 'BERUFSSCHULE', subtitle: 'Technik & Informatik', bg: '#1e3a8a', fg: '#ffffff', accent: '#38bdf8', awning: 'green' }
    });
    // TechNova IT at z = -25
    arch.buildBuilding(this.group, {
      x: -9.5, z: -25, width: 18, depth: 9, floors: 5, side: 'left',
      wallColor: '#94a3b8', style: 'modern', seed: 97,
      shop: { title: 'TECHNOVA IT', subtitle: 'Software & Netzwerke', bg: '#0f172a', fg: '#38bdf8', accent: '#22d3ee', awning: 'green' }
    });
    // Altbau Cafe at z = -45
    arch.buildBuilding(this.group, {
      x: -9.5, z: -45, width: 17, depth: 9, floors: 3, side: 'left',
      wallColor: '#b8a58a', seed: 109,
      shop: { title: 'CAFÉ AM MARKT', subtitle: 'Kaffee & Kuchen', bg: '#451a03', fg: '#fef3c7', accent: '#d97706', awning: 'yellow' }
    });

    // Street name sign at z = 16
    const streetTex = createCanvasTexture(256, 128, (g, w, h) => {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#1d4ed8';
      g.fillRect(6, 6, w - 12, h - 12);
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'bold 32px sans-serif';
      g.fillText('Hauptstraße', w / 2, h / 2);
    });
    this._textures.push(streetTex);
    const signPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 2.8, 8),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.6, roughness: 0.4 })
    );
    signPole.position.set(4.7, 1.4, 17);
    this.group.add(signPole);
    const signBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 0.45),
      new THREE.MeshBasicMaterial({ map: streetTex })
    );
    signBoard.position.set(4.7, 2.85, 17);
    signBoard.rotation.y = PI / 2;
    this.group.add(signBoard);

    // Collisions for building rows
    this._obs(9.35, 20, -70, 60);
    this._obs(-20, -9.35, -70, 60);
  }

  _buildProps() {
    // Streetlamps along right sidewalk (x=4.95) and left (x=-6.9)
    for (let z = 34; z >= -58; z -= 18) {
      const rLamp = createStreetLamp();
      rLamp.group.position.set(4.95, 0.14, z);
      rLamp.group.rotation.y = PI / 2;
      this.group.add(rLamp.group);
      this._lampMats.push(rLamp.lampMat);

      const lLamp = createStreetLamp();
      lLamp.group.position.set(-6.9, 0.14, z - 9);
      lLamp.group.rotation.y = -PI / 2;
      this.group.add(lLamp.group);
      this._lampMats.push(lLamp.lampMat);
    }

    // Traffic lights near crosswalk z = -12
    const tlR = createTrafficLight();
    tlR.group.position.set(4.75, 0.14, -10.2);
    this.group.add(tlR.group);
    this._trafficLights.push(tlR);

    const tlL = createTrafficLight();
    tlL.group.position.set(-6.85, 0.14, -13.8);
    tlL.group.rotation.y = PI;
    this.group.add(tlL.group);
    this._trafficLights.push(tlL);

    // Parked cars on left road edge (x = -5.2)
    const carColors = ['#334155', '#b91c1c', '#e2e8f0', '#1e3a8a', '#475569'];
    [-2, -22, -38, 8, 26].forEach((z, i) => {
      const car = createParkedCar(carColors[i % carColors.length]);
      car.position.set(-5.25, 0, z);
      car.rotation.y = i % 2 === 0 ? 0 : PI;
      this.group.add(car);
      this._obs(-6.2, -4.3, z - 2.3, z + 2.3);
    });

    // Trees along right sidewalk
    [30, 11, -22, -40].forEach((z, i) => {
      const tree = createTree(i + 1);
      tree.position.set(8.6, 0.14, z);
      this.group.add(tree);
    });

    // German waste separation bins near Building 14
    const bins = createGermanWasteBins();
    bins.position.set(8.75, 0.14, 13.5);
    bins.rotation.y = -PI / 2;
    this.group.add(bins);
    this._obs(8.1, 9.4, 12.6, 14.4);
  }

  _buildBusStopAndBus() {
    const zStop = -8;
    const xStop = 5.45;

    // Shelter roof + posts + timetable + H 42 sign
    const matMetal = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.65 });
    const matGlass = new THREE.MeshStandardMaterial({ color: '#bae6fd', transparent: true, opacity: 0.25, roughness: 0.1 });
    const matBench = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.7 });

    [-1.4, 1.4].forEach((dz) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.5, 8), matMetal);
      post.position.set(xStop + 0.8, 1.39, zStop + dz);
      this.group.add(post);
    });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 3.4), matMetal);
    roof.position.set(xStop + 0.45, 2.68, zStop);
    this.group.add(roof);

    const backGlass = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.0, 3.0), matGlass);
    backGlass.position.set(xStop + 0.82, 1.35, zStop);
    this.group.add(backGlass);

    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 2.1), matBench);
    bench.position.set(xStop + 0.55, 0.62, zStop);
    this.group.add(bench);

    // H 42 sign
    const hTex = createCanvasTexture(256, 256, (g, w, h) => {
      g.fillStyle = '#facc15';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#15803d';
      g.lineWidth = 18;
      g.beginPath();
      g.arc(w / 2, h / 2, w / 2 - 14, 0, PI * 2);
      g.stroke();
      g.fillStyle = '#0f172a';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'bold 68px sans-serif';
      g.fillText('H', w / 2, h * 0.4);
      g.font = 'bold 78px sans-serif';
      g.fillText('42', w / 2, h * 0.66);
    });
    this._textures.push(hTex);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3.1, 8), matMetal);
    pole.position.set(xStop + 0.9, 1.69, zStop + 2.0);
    this.group.add(pole);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.52, 0.52),
      new THREE.MeshBasicMaterial({ map: hTex, side: THREE.DoubleSide })
    );
    sign.position.set(xStop + 0.9, 3.1, zStop + 2.0);
    sign.rotation.y = -PI / 2;
    this.group.add(sign);

    // Yellow Bus 42 pulled up on road next to stop (x = 1.55)
    this._bus = createGermanBus42(this._textures);
    this._bus.position.set(1.55, 0, this._busBaseZ);
    this.group.add(this._bus);
  }

  _registerInteractables() {
    this.interactables = [
      {
        id: 'street_home_door',
        icon: '🏠',
        key: 'interact.home14',
        fallback: 'ادخل مدخل بنايتك (رقم 14)',
        x: 7.8, z: 20, radius: 1.9
      },
      {
        id: 'street_bus_42',
        icon: '🚌',
        key: 'interact.bus42',
        fallback: 'ركوب الباص 42 (Berufsschule / TechNova)',
        x: 3.2, z: -8, radius: 2.6
      },
      {
        id: 'street_school_door',
        icon: '🏫',
        key: 'interact.school',
        fallback: 'مدخل المدرسة المهنية (Berufsschule)',
        x: -8.1, z: -5, radius: 2.1
      },
      {
        id: 'street_technova_door',
        icon: '🏢',
        key: 'interact.technova',
        fallback: 'مدخل شركة TechNova IT',
        x: -8.1, z: -25, radius: 2.1
      }
    ];
  }

  getHeight(x, z) {
    // Sidewalks are raised by 0.14m
    if (x >= 4.45 || x <= -6.55) return 0.14;
    return 0;
  }

  canMoveTo(x, z, radius = 0.32) {
    // Street outer bounds
    if (z - radius < -64 || z + radius > 54) return false;
    if (x - radius < -9.3 || x + radius > 9.3) return false;

    // Obstacles (parked cars, bins, etc.)
    for (const o of this.obstacles) {
      if (x + radius > o.minX && x - radius < o.maxX && z + radius > o.minZ && z - radius < o.maxZ) {
        return false;
      }
    }

    // Bus collision
    if (this._bus) {
      const bx = this._bus.position.x;
      const bz = this._bus.position.z;
      if (Math.abs(x - bx) < 1.55 && Math.abs(z - bz) < 5.5) return false;
    }
    return true;
  }

  /**
   * Sync lighting with normalized day time (0..1)
   */
  updateTime(t) {
    const hour = t * 24;
    const isNight = hour < 6.2 || hour > 19.8;
    const isDusk = hour >= 17.5 && hour <= 20.2;

    for (const m of this._lampMats) {
      m.emissiveIntensity = isNight || isDusk ? 1.7 : 0.25;
    }

    // Traffic light cycle
    const phase = Math.floor((t * 60) / 4) % 3;
    for (const tl of this._trafficLights) {
      tl.red.emissiveIntensity = phase === 0 ? 1.7 : 0.08;
      tl.yellow.emissiveIntensity = phase === 1 ? 1.7 : 0.08;
      tl.green.emissiveIntensity = phase === 2 ? 1.7 : 0.08;
    }
  }

  setVisible(v) {
    this.group.visible = v;
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    this.scene.remove(this.group);
  }
}
