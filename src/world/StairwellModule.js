import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  createPutzTexture,
  createStoneBaseTexture,
  createFloorPlaqueTexture,
  createCanvasTexture
} from './GermanWorldTextures.js';

const PI = Math.PI;

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const rbox = (w, h, d, r = 0.02) => new RoundedBoxGeometry(w, h, d, 2, r);
const cyl = (rt, rb, h, s = 16) => new THREE.CylinderGeometry(rt, rb, h, s);

/**
 * German Altbau Treppenhaus:
 * 1. OG landing (y=0) outside Apartment 14 -> Flight 1 down (+Z) -> Podest (y=-1.4)
 * -> Flight 2 down (-Z) -> EG Lobby (y=-2.8) -> Building exit door.
 */
export class StairwellModule {
  constructor(scene, texturesSink = []) {
    this.scene = scene;
    this._textures = texturesSink;
    this.group = new THREE.Group();
    this.group.visible = false;
    this.scene.add(this.group);

    this.obstacles = [];
    this.interactables = [];
    this._lights = [];
    this._motionLightsOn = false;

    this._mats = {};
    this._buildMaterials();
    this._buildStructure();
    this._buildStairsAndRailings();
    this._buildDetails();
    this._buildLights();
    this._registerInteractables();
  }

  _track(t) {
    if (t && Array.isArray(this._textures)) this._textures.push(t);
    return t;
  }

  _buildMaterials() {
    const S = (o) => new THREE.MeshStandardMaterial(o);
    const putz = this._track(createPutzTexture('#d5cfc2', 3, 4));
    const base = this._track(createStoneBaseTexture(3, 1));
    const pla14 = this._track(createFloorPlaqueTexture('Nr. 14'));
    const pla15 = this._track(createFloorPlaqueTexture('Nr. 15'));
    const pla1OG = this._track(createFloorPlaqueTexture('1. OG'));
    const plaEG = this._track(createFloorPlaqueTexture('EG'));

    const exitSignTex = this._track(createCanvasTexture(256, 96, (g, w, h) => {
      g.fillStyle = '#15803d';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'bold 34px sans-serif';
      g.fillText('NOTAUSGANG →', w / 2, h / 2);
    }));

    const mailboxTex = this._track(createCanvasTexture(256, 256, (g, w, h) => {
      g.fillStyle = '#94a3b8';
      g.fillRect(0, 0, w, h);
      const cols = 2, rows = 4;
      const cw = w / cols, rh = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          g.fillStyle = '#cbd5e1';
          g.fillRect(c * cw + 4, r * rh + 4, cw - 8, rh - 8);
          g.fillStyle = '#1e293b';
          g.fillRect(c * cw + 12, r * rh + 18, cw - 24, 8);
          g.fillStyle = '#f59e0b';
          g.fillRect(c * cw + 14, r * rh + 30, 14, 6);
        }
      }
    }));

    this._mats = {
      wall: S({ map: putz, roughness: 0.92 }),
      base: S({ map: base, roughness: 0.88 }),
      concrete: S({ color: '#9ca3af', roughness: 0.85 }),
      stepTop: S({ color: '#b8b2a6', roughness: 0.72 }),
      ceiling: S({ color: '#e7e3da', roughness: 0.95 }),
      woodDoor: S({ color: '#8b5a2b', roughness: 0.62 }),
      woodDark: S({ color: '#5c3a1e', roughness: 0.7 }),
      frame: S({ color: '#f1f5f9', roughness: 0.55 }),
      metal: S({ color: '#334155', roughness: 0.35, metalness: 0.75 }),
      chrome: S({ color: '#cbd5e1', roughness: 0.22, metalness: 0.85 }),
      glass: S({ color: '#bae6fd', transparent: true, opacity: 0.28, roughness: 0.08 }),
      lampOff: S({ color: '#fef9c3', emissive: '#facc15', emissiveIntensity: 0.15 }),
      lampOn: S({ color: '#fef9c3', emissive: '#fde047', emissiveIntensity: 1.4 }),
      exitSign: new THREE.MeshBasicMaterial({ map: exitSignTex }),
      mailbox: S({ map: mailboxTex, roughness: 0.45, metalness: 0.35 }),
      pla14: new THREE.MeshBasicMaterial({ map: pla14 }),
      pla15: new THREE.MeshBasicMaterial({ map: pla15 }),
      pla1OG: new THREE.MeshBasicMaterial({ map: pla1OG }),
      plaEG: new THREE.MeshBasicMaterial({ map: plaEG })
    };
  }

  _put(geo, mat, x, y, z, rot = null, cast = true, receive = true, parent = this.group) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    m.castShadow = cast;
    m.receiveShadow = receive;
    parent.add(m);
    return m;
  }

  _obs(minX, maxX, minZ, maxZ) {
    this.obstacles.push({ minX, maxX, minZ, maxZ });
  }

  _buildStructure() {
    const M = this._mats;
    // Bounds: x in [-1.45, 1.15] (width 2.6), z in [3.65, 8.65]
    // Top ceiling height: y=2.8 (at 1.OG), lower extends to y=-5.6? EG floor -2.8 + 2.8 = 0.0 (under 1.OG!)
    // Actually each floor H=2.8: 1.OG floor 0, ceiling 2.8; Podest floor -1.4, ceiling 1.4; EG floor -2.8, ceiling 0.

    // Side walls (full height from -2.8 to +2.8)
    this._put(box(0.14, 5.6, 5.0), M.wall, -1.52, 0, 6.15);
    this._put(box(0.14, 5.6, 5.0), M.wall, 1.22, 0, 6.15);
    // Stone base strips
    this._put(box(0.16, 1.1, 5.0), M.base, -1.52, -2.25, 6.15);
    this._put(box(0.16, 1.1, 5.0), M.base, 1.22, -2.25, 6.15);

    // Front wall (z=3.65, separating from apartment/outside)
    this._put(box(2.8, 2.8, 0.16), M.wall, -0.15, 1.4, 3.58);
    this._put(box(2.8, 2.8, 0.16), M.wall, -0.15, -1.4, 3.58);
    this._put(box(2.8, 0.8, 0.16), M.wall, -0.15, 2.4, 3.58);
    this._put(box(2.8, 0.4, 0.16), M.wall, -0.15, -0.2, 3.58);

    // Back wall (z=8.65) with tall stairwell window on Podest
    this._put(box(1.0, 5.6, 0.18), M.wall, -0.95, 0, 8.65);
    this._put(box(1.0, 5.6, 0.18), M.wall, 0.65, 0, 8.65);
    this._put(box(0.6, 2.2, 0.18), M.wall, -0.15, -2.3, 8.65);
    this._put(box(0.6, 1.2, 0.18), M.wall, -0.15, 1.1, 8.65);

    // Window on Podest back wall
    this._put(box(0.75, 1.35, 0.12), M.frame, -0.15, -0.5, 8.65);
    this._put(box(0.62, 1.22, 0.04), M.glass, -0.15, -0.5, 8.65, null, false, false);
    this._put(box(0.04, 1.22, 0.06), M.frame, -0.15, -0.5, 8.64);
    this._put(box(0.62, 0.04, 0.06), M.frame, -0.15, -0.5, 8.64);

    // Ceilings
    this._put(box(2.8, 0.12, 5.0), M.ceiling, -0.15, 2.8, 6.15, null, false, true);
    this._put(box(2.8, 0.12, 5.0), M.ceiling, -0.15, 0.0, 6.15, null, false, true);
    this._put(box(2.8, 0.12, 5.0), M.ceiling, -0.15, -2.8, 6.15, null, false, true);

    // Floor slabs
    // 1. OG landing (z 3.65 -> 5.35, y=0)
    this._put(box(2.76, 0.12, 1.7), M.concrete, -0.15, -0.06, 4.5);
    // Podest (z 7.45 -> 8.65, y=-1.4)
    this._put(box(2.76, 0.12, 1.2), M.concrete, -0.15, -1.46, 8.05);
    // EG Lobby (z 3.65 -> 5.35, y=-2.8)
    this._put(box(2.76, 0.12, 1.7), M.concrete, -0.15, -2.86, 4.5);

    // Collision outer bounds (within stairwell)
    this._obs(-1.8, -1.38, 3.3, 8.9);
    this._obs(1.08, 1.5, 3.3, 8.9);
    this._obs(-1.8, 1.5, 8.55, 9.0);

    // Apartment 14 door on 1. OG (z=3.66)
    this._put(box(0.98, 0.06, 0.1), M.frame, -0.15, 2.13, 3.67);
    [-0.62, 0.32].forEach((x) => this._put(box(0.06, 2.1, 0.1), M.frame, x, 1.05, 3.67));
    this._put(rbox(0.88, 2.06, 0.06), M.woodDoor, -0.15, 1.03, 3.67);
    this._put(box(0.14, 0.2, 0.02), M.chrome, -0.15, 1.72, 3.64);
    this._put(new THREE.PlaneGeometry(0.22, 0.12), M.pla14, -0.15, 1.72, 3.629, [0, PI, 0], false, false);
    this._put(cyl(0.02, 0.02, 0.12, 10), M.chrome, 0.18, 1.0, 3.63, [PI / 2, 0, 0]);

    // Neighbor door Nr. 15 on right wall (x=1.15)
    this._put(rbox(0.06, 2.05, 0.9), M.woodDark, 1.14, 1.02, 4.6);
    this._put(new THREE.PlaneGeometry(0.22, 0.12), M.pla15, 1.105, 1.7, 4.6, [0, -PI / 2, 0], false, false);

    // Building exit door on EG (z=3.66, x=-0.15)
    this._put(box(1.1, 0.08, 0.12), M.metal, -0.15, -1.74, 3.67);
    [-0.65, 0.35].forEach((x) => this._put(box(0.07, 2.08, 0.12), M.metal, x, -0.75, 3.67));
    this._put(rbox(0.96, 2.0, 0.06), M.woodDark, -0.15, -0.75, 3.67);
    this._put(box(0.55, 0.9, 0.03), M.glass, -0.15, -0.55, 3.64, null, false, false);
    this._put(box(0.03, 0.32, 0.08), M.chrome, 0.22, -0.8, 3.62);
  }

  _buildStairsAndRailings() {
    const M = this._mats;
    // Flight 1: from y=0 at z=5.35 down to y=-1.4 at z=7.45, width x in [-1.38, -0.02]
    // 7 steps, rise=0.2, run=0.3
    for (let i = 0; i < 7; i++) {
      const stepY = -i * 0.2 - 0.1;
      const stepZ = 5.35 + (i + 0.5) * 0.3;
      this._put(box(1.36, 0.2, 0.32), M.concrete, -0.7, stepY, stepZ);
      this._put(box(1.36, 0.04, 0.32), M.stepTop, -0.7, stepY + 0.1, stepZ, null, false, true);
    }

    // Flight 2: from Podest y=-1.4 at z=7.45 down to EG y=-2.8 at z=5.35, width x in [0.02, 1.08]
    for (let i = 0; i < 7; i++) {
      const stepY = -1.4 - i * 0.2 - 0.1;
      const stepZ = 7.45 - (i + 0.5) * 0.3;
      this._put(box(1.06, 0.2, 0.32), M.concrete, 0.55, stepY, stepZ);
      this._put(box(1.06, 0.04, 0.32), M.stepTop, 0.55, stepY + 0.1, stepZ, null, false, true);
    }

    // Center divider / stringer wall between flights
    this._put(box(0.12, 1.5, 2.1), M.wall, -0.15, -0.75, 6.4);

    // Handrails (Geländer) - metallic posts + top rail
    const addRail = (x, z1, y1, z2, y2) => {
      const len = Math.hypot(z2 - z1, y2 - y1);
      const midZ = (z1 + z2) / 2;
      const midY = (y1 + y2) / 2;
      const angle = Math.atan2(y2 - y1, z2 - z1);
      // top rail at +0.95m above steps
      this._put(cyl(0.025, 0.025, len, 10), M.metal, x, midY + 0.98, midZ, [PI / 2 - angle, 0, 0]);
      for (let k = 0; k <= 4; k++) {
        const t = k / 4;
        const pz = z1 + (z2 - z1) * t;
        const py = y1 + (y2 - y1) * t;
        this._put(cyl(0.015, 0.015, 0.95, 8), M.metal, x, py + 0.475, pz);
      }
    };
    addRail(-1.34, 5.35, 0, 7.45, -1.4);
    addRail(1.04, 7.45, -1.4, 5.35, -2.8);
    // Podest guard rail
    this._put(cyl(0.025, 0.025, 2.3, 10), M.metal, -0.15, -0.45, 7.45, [0, 0, PI / 2]);
    for (let k = 0; k <= 6; k++) {
      this._put(cyl(0.014, 0.014, 0.95, 8), M.metal, -1.3 + k * 0.38, -0.925, 7.45);
    }
  }

  _buildDetails() {
    const M = this._mats;
    // Mailboxes (Briefkästen) on 1. OG left wall
    this._put(box(0.08, 0.85, 0.68), M.mailbox, -1.41, 1.35, 4.45);
    // Intercom panel
    this._put(box(0.03, 0.34, 0.22), M.metal, -1.41, 1.38, 5.05);
    // 1. OG plaque
    this._put(new THREE.PlaneGeometry(0.32, 0.16), M.pla1OG, -1.43, 2.25, 4.55, [0, PI / 2, 0], false, false);
    // EG plaque
    this._put(new THREE.PlaneGeometry(0.32, 0.16), M.plaEG, -1.43, -0.55, 4.55, [0, PI / 2, 0], false, false);
    // Notausgang sign above EG exit
    this._put(new THREE.PlaneGeometry(0.55, 0.2), M.exitSign, -0.15, -0.12, 3.72, [0, 0, 0], false, false);
    // Doormat at EG
    this._put(rbox(0.85, 0.018, 0.5, 0.006), M.metal, -0.15, -2.78, 4.15, null, false, true);
  }

  _buildLights() {
    const positions = [
      [-0.15, 2.72, 4.6, 0],      // 1. OG landing
      [-0.15, 1.32, 8.0, -1.4],   // Podest
      [-0.15, -0.08, 4.6, -2.8]   // EG
    ];
    positions.forEach(([x, y, z, floorY]) => {
      this._put(cyl(0.16, 0.16, 0.04, 18), this._mats.lampOff, x, y, z, null, false, false);
      const pl = new THREE.PointLight('#fef08a', 0.85, 5.5, 2);
      pl.position.set(x, y - 0.15, z);
      this.group.add(pl);
      this._lights.push({ light: pl, meshY: y, z, floorY });
    });
  }

  _registerInteractables() {
    this.interactables = [
      { id: 'enter_apartment_14', icon: '🚪', key: 'interact.apt14', fallback: 'دخول شقة رقم 14', x: -0.15, z: 4.25, radius: 1.3 },
      { id: 'building_exit', icon: '🏙️', key: 'interact.bldg_exit', fallback: 'الخروج إلى الشارع', x: -0.15, z: 4.25, radius: 1.4, yMax: -1.8, yMin: -3.2 }
    ];
  }

  /**
   * Smooth floor height & zone collision.
   * Returns height for player position (x,z), and blocks moving off flights.
   */
  getHeight(x, z) {
    // 1. OG landing
    if (z <= 5.35) {
      return x >= -1.38 && x <= 1.08 ? 0 : 0;
    }
    // Flight 1: z 5.35 -> 7.45, x in [-1.38, -0.02]
    if (z > 5.35 && z <= 7.45) {
      if (x <= -0.02) {
        const t = (z - 5.35) / 2.1;
        return -t * 1.4;
      }
      // Flight 2: z 7.45 -> 5.35, x in [0.02, 1.08]
      if (x >= 0.02) {
        const t = (7.45 - z) / 2.1;
        return -1.4 - t * 1.4;
      }
      // Divider wall in middle: keep nearest flight height to avoid glitch
      return z > 6.4 ? -1.4 : -2.8;
    }
    // Podest: z > 7.45
    return -1.4;
  }

  canMoveTo(x, z, radius = 0.3, currentY = 0) {
    // Stairwell outer walls
    if (x - radius < -1.38 || x + radius > 1.08) return false;
    if (z + radius > 8.52) return false;

    // Block crossing between Flight 1 and Flight 2 (divider x in [-0.12, 0.12] for z in 5.35..7.45)
    if (z > 5.35 && z < 7.45) {
      if (x + radius > -0.12 && x - radius < 0.12) return false;
    }

    // At z near 5.35, prevent falling off edge between flights unless on matching height
    if (z < 5.45) {
      const expectedY = x < 0 ? 0 : -2.8;
      if (Math.abs(currentY - expectedY) > 0.9) return false;
    }

    // At Podest (z > 7.35), allow U-turn between flights
    return true;
  }

  updateMotionLight(playerX, playerZ, playerY) {
    let anyNear = false;
    for (const item of this._lights) {
      const d = Math.hypot(playerZ - item.z, playerY - item.floorY);
      if (d < 3.4) {
        anyNear = true;
        break;
      }
    }
    if (anyNear !== this._motionLightsOn) {
      this._motionLightsOn = anyNear;
      const mat = anyNear ? this._mats.lampOn : this._mats.lampOff;
      this.group.traverse((o) => {
        if (o.isMesh && o.geometry?.type === 'CylinderGeometry' && o.material === this._mats.lampOff) {
          o.material = mat;
        } else if (o.isMesh && o.geometry?.type === 'CylinderGeometry' && o.material === this._mats.lampOn) {
          o.material = mat;
        }
      });
      for (const item of this._lights) {
        item.light.intensity = anyNear ? 1.15 : 0.22;
      }
    }
  }

  setVisible(v) {
    this.group.visible = v;
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    Object.values(this._mats).forEach((m) => m.dispose());
    this.scene.remove(this.group);
  }
}
