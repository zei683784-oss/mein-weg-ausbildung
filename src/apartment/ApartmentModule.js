import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createWoodTexture,
  createPlasterTexture,
  createFabricTexture
} from '../assets/ProceduralTextures.js';
import { WindowBackdrop } from './WindowBackdrop.js';
import { audioModule } from '../world/AudioModule.js';
import { timeSystem } from '../systems/TimeSystem.js';
import {
  createContactShadowMesh,
  safeDisposeGeo,
  safeDisposeMat,
  safeDisposeTex
} from '../core/GraphicsCache.js';
import { loadNormalizedClone } from '../core/ModelAssetManager.js';
import { applyPBRToMaterial } from '../core/PBRTextureLoader.js';

const PI = Math.PI;
const H = 2.8;

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const rbox = (w, h, d, r = 0.012) => new RoundedBoxGeometry(w, h, d, 2, r);
const cyl = (rt, rb, h, s = 16) => new THREE.CylinderGeometry(rt, rb, h, s);
const sph = (r, ws = 12, hs = 10) => new THREE.SphereGeometry(r, ws, hs);

function makeRng(seed) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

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
    this.frontDoorOpen = false;

    this._frontDoorPivot = null;
    this._frontDoorAngle = 0;
    this._frontDoorTarget = 0;
    this._stairPreviewGroup = null;
    this._stairWinMat = null;

    this._windowTargetAngle = 0;
    this._windowAngle = 0;

    this._fridgeDoorAngle = 0;
    this._fridgeDoorTarget = 0;
    this._fridgeDoorMeshes = [];
    this._fridgeLight = null;
    this._fridgeLedMat = null;
    this._fridgeLinerMat = null;

    this._mats = {};
    this._buildMaterials();
    this._buildLayout();
    this._buildMainRoom();
    this._buildKitchen();
    this._buildBathroom();
    this._buildFlur();
    this._buildLifeDetails();
    this._buildLights();
    this._buildStairwellPreview();
    this._buildContactShadows();
    this._mergeStatics();

    // Backdrop خارجي وراء النافذة (منظر الشارع)
    this._windowBackdrop = new WindowBackdrop(this.scene);

    this._registerInteractables();
  }

  _trackTex(tex) {
    if (tex && Array.isArray(this._textures)) this._textures.push(tex);
    return tex;
  }

  _canvasTex(w, h, draw, repeat = false) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return this._trackTex(t);
  }

  _drawCode(g, seed) {
    const rnd = makeRng(seed);
    g.fillStyle = '#0b1220';
    g.fillRect(0, 0, 256, 160);
    g.fillStyle = '#111c33';
    g.fillRect(0, 0, 256, 14);
    ['#ef4444', '#eab308', '#22c55e'].forEach((c, i) => {
      g.fillStyle = c;
      g.beginPath();
      g.arc(9 + i * 11, 7, 3, 0, PI * 2);
      g.fill();
    });
    g.fillStyle = '#0f1a2e';
    g.fillRect(0, 14, 22, 146);
    const cols = ['#60a5fa', '#a78bfa', '#34d399', '#fbbf24', '#e5e7eb', '#f472b6'];
    for (let i = 0; i < 11; i++) {
      g.fillStyle = '#334155';
      g.fillRect(6, 24 + i * 12, 9, 4);
      let x = 30 + Math.floor(rnd() * 3) * 12;
      const parts = 1 + Math.floor(rnd() * 3);
      for (let k = 0; k < parts; k++) {
        const w = 16 + Math.floor(rnd() * 56);
        g.fillStyle = cols[Math.floor(rnd() * cols.length)];
        g.fillRect(x, 24 + i * 12, w, 5);
        x += w + 6;
      }
    }
  }

  _group(x, y, z, ry = 0, dynamic = false) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    if (dynamic) g.userData.dynamic = true;
    this.group.add(g);
    return g;
  }

  _addBox(geo, mat, pos, rot = null, cast = true, receive = true, parent = this.group) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    geo.computeBoundingSphere();
    mesh.castShadow = cast && geo.boundingSphere.radius > 0.12;
    mesh.receiveShadow = receive;
    parent.add(mesh);
    return mesh;
  }

  _put(geo, mat, x, y, z, parent = this.group, rot = null, cast = true, receive = true) {
    return this._addBox(geo, mat, [x, y, z], rot, cast, receive, parent);
  }

  _addObstacle(minX, maxX, minZ, maxZ) {
    this.obstacles.push({ minX, maxX, minZ, maxZ });
  }

  _scaleUV(geo, su, sv) {
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    uv.needsUpdate = true;
  }

  _tileFloor(w, d, x, z) {
    const geo = new THREE.PlaneGeometry(w, d);
    this._scaleUV(geo, w / 0.45, d / 0.45);
    this._addBox(geo, this._mats.tile, [x, 0.006, z], [-PI / 2, 0, 0], false, true);
  }

  _tilePanel(w, h, x, y, z, ry) {
    const geo = new THREE.PlaneGeometry(w, h);
    this._scaleUV(geo, w / 0.3, h / 0.3);
    this._addBox(geo, this._mats.wallTile, [x, y, z], [0, ry, 0], false, true);
  }

  _buildMaterials() {
    const S = (o) => new THREE.MeshStandardMaterial(o);

    const woodFloor = this._trackTex(createWoodTexture('#c8a073', '#a07a4e', 5, 5));
    const oakTex = this._trackTex(createWoodTexture('#c7b299', '#ab967e', 2, 2));
    const plaster = this._trackTex(createPlasterTexture('#f3f1ec', 3, 3));
    const rugTex = this._trackTex(createFabricTexture('#d6d3d1', '#a8a29e', 4, 4));
    const beddingTex = this._trackTex(createFabricTexture('#94a3b8', '#64748b', 3, 3));
    const chairTex = this._trackTex(createFabricTexture('#2d3138', '#20242b', 2, 2));
    const curtainTex = this._trackTex(createFabricTexture('#efede8', '#dedbd3', 2, 3));

    const tileTex = this._canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#cfd5db';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#f2f4f6';
      g.fillRect(3, 3, w - 6, h - 6);
      g.fillStyle = 'rgba(255,255,255,0.65)';
      g.fillRect(3, 3, w - 6, 8);
    }, true);

    const codeTex = this._canvasTex(256, 160, (g) => this._drawCode(g, 3));
    const codeTex2 = this._canvasTex(256, 160, (g) => this._drawCode(g, 11));

    const posterTex = this._canvasTex(256, 340, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, w, h);
      gr.addColorStop(0, '#1e3a8a');
      gr.addColorStop(1, '#7c3aed');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#f8fafc';
      g.textAlign = 'center';
      g.font = 'bold 70px monospace';
      g.fillText('</>', w / 2, h * 0.46);
      g.font = 'bold 20px sans-serif';
      g.fillText('FACHINFORMATIKER', w / 2, h * 0.62);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      for (let i = 0; i < 4; i++) g.fillRect(40, h * 0.72 + i * 14, 120 + (i % 2) * 50, 5);
    });

    const calendarTex = this._canvasTex(200, 240, (g, w, h) => {
      g.fillStyle = '#f8fafc';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#dc2626';
      g.fillRect(0, 0, w, 44);
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';
      g.font = 'bold 22px sans-serif';
      g.fillText('SEP 2026', w / 2, 30);
      g.fillStyle = '#334155';
      g.font = '14px sans-serif';
      const cw = w / 7;
      for (let d = 1; d <= 30; d++) {
        const pos = d;
        const col = pos % 7;
        const row = Math.floor(pos / 7);
        g.fillText(String(d), (col + 0.5) * cw, 74 + row * 32);
      }
      g.strokeStyle = '#dc2626';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(1.5 * cw, 69, 12, 0, PI * 2);
      g.stroke();
    });

    this._mats = {
      floor: applyPBRToMaterial(S({ color: 0xffffff, roughness: 0.82, metalness: 0.02 }), 'floor_wood', {
        repeatX: 4,
        repeatY: 4,
        normalScale: 0.42,
        roughness: 0.82
      }),
      tile: applyPBRToMaterial(S({ color: 0xffffff, roughness: 0.62, metalness: 0.03 }), 'tile_ceramic', {
        repeatX: 1,
        repeatY: 1,
        normalScale: 0.35,
        roughness: 0.62
      }),
      wallTile: applyPBRToMaterial(S({ color: 0xffffff, roughness: 0.65, metalness: 0.03 }), 'tile_ceramic', {
        repeatX: 1,
        repeatY: 1,
        normalScale: 0.32,
        roughness: 0.65
      }),
      wall: applyPBRToMaterial(S({ color: 0xffffff, roughness: 0.92 }), 'wall_plaster', {
        repeatX: 3,
        repeatY: 2,
        normalScale: 0.25,
        roughness: 0.92
      }),
      ceiling: S({ color: '#f1f0ec', roughness: 0.92, side: THREE.DoubleSide }),
      trim: S({ color: '#f2f1ed', roughness: 0.58 }),
      oak: S({ map: oakTex, color: 0xffffff, roughness: 0.72 }),
      oakDark: S({ color: '#6b4c35', roughness: 0.76 }),
      darkMetal: S({ color: '#334155', roughness: 0.42, metalness: 0.48 }),
      chrome: S({ color: '#cbd5e1', roughness: 0.22, metalness: 0.8 }),
      black: S({ color: '#262d38', roughness: 0.54 }),
      plastic: S({ color: '#2f3a4a', roughness: 0.58 }),
      rugLight: S({ map: rugTex, roughness: 0.95 }),
      rugInner: S({ color: '#e7e2d9', roughness: 0.95 }),
      rugBorder: S({ color: '#94a3b8', roughness: 0.95 }),
      bedding: S({ map: beddingTex, roughness: 0.9 }),
      sheet: S({ color: '#f1f5f9', roughness: 0.88 }),
      pillow: S({ color: '#f2f1ed', roughness: 0.9 }),
      blanket: S({ color: '#d97706', roughness: 0.92 }),
      chairFabric: S({ map: chairTex, roughness: 0.86 }),
      hoodie: S({ color: '#475569', roughness: 0.9 }),
      curtain: S({ map: curtainTex, roughness: 0.95 }),
      ceramic: S({ color: '#ebeae6', roughness: 0.22 }),
      glass: S({ color: '#bae6fd', transparent: true, opacity: 0.22, roughness: 0.05 }),
      plant: S({ color: '#22c55e', roughness: 0.72 }),
      leafA: S({ color: '#16a34a', roughness: 0.7 }),
      leafB: S({ color: '#15803d', roughness: 0.7 }),
      terracotta: S({ color: '#c2410c', roughness: 0.8 }),
      soil: S({ color: '#3f2d1d', roughness: 1 }),
      binGreen: S({ color: '#16a34a', roughness: 0.6 }),
      binYellow: S({ color: '#eab308', roughness: 0.6 }),
      binBlack: S({ color: '#334155', roughness: 0.65 }),
      cabinet: S({ color: '#e3dfd6', roughness: 0.55 }),
      cabinetDark: S({ color: '#c9c4be', roughness: 0.6 }),
      worktop: S({ color: '#4b4b54', roughness: 0.38 }),
      appliance: S({ color: '#dcdde0', roughness: 0.32, metalness: 0.15 }),
      ovenGlass: S({ color: '#1b2638', roughness: 0.14, metalness: 0.32 }),
      hobRing: S({ color: '#71717a', roughness: 0.4, metalness: 0.4 }),
      fridgeInside: S({ color: '#f1f5f9', roughness: 0.6 }),
      mirror: S({ color: '#dbeafe', roughness: 0.04, metalness: 0.9 }),
      towel: S({ color: '#e0f2fe', roughness: 0.95 }),
      towelBlue: S({ color: '#38bdf8', roughness: 0.95 }),
      bathMat: S({ color: '#94a3b8', roughness: 0.95 }),
      basket: S({ color: '#a8a29e', roughness: 0.9 }),
      jacket: S({ color: '#3f5168', roughness: 0.85 }),
      sneakerWhite: S({ color: '#f8fafc', roughness: 0.6 }),
      sneakerRed: S({ color: '#dc2626', roughness: 0.6 }),
      sneakerBlue: S({ color: '#2563eb', roughness: 0.6 }),
      backpack: S({ color: '#334155', roughness: 0.84 }),
      backpack2: S({ color: '#475569', roughness: 0.84 }),
      bottleBlue: S({ color: '#38bdf8', roughness: 0.4 }),
      bottleGreen: S({ color: '#22c55e', roughness: 0.4 }),
      fruitRed: S({ color: '#dc2626', roughness: 0.5 }),
      paper: S({ color: '#f8fafc', roughness: 0.9 }),
      clockFace: S({ color: '#f1f0ec', roughness: 0.65 }),
      poster: S({ map: posterTex, roughness: 0.7 }),
      calendar: S({ map: calendarTex, roughness: 0.8 }),
      screen: new THREE.MeshBasicMaterial({ map: codeTex }),
      screenLaptop: new THREE.MeshBasicMaterial({ map: codeTex2 }),
      bulb: S({ color: '#fef08a', emissive: '#facc15', emissiveIntensity: 0.95 }),
      lampShade: S({ color: '#334155', roughness: 0.4, metalness: 0.5 }),
      led: S({ color: '#fff3db', emissive: '#ffe7be', emissiveIntensity: 0.52 }),
      ledRed: S({ color: '#450a0a', emissive: '#ef4444', emissiveIntensity: 1.1 }),
      ledBlue: S({ color: '#082f49', emissive: '#38bdf8', emissiveIntensity: 1.15 })
    };

    ['#dc2626', '#2563eb', '#16a34a', '#d97706', '#7c3aed', '#0f766e', '#e11d48', '#475569'].forEach(
      (c, i) => {
        this._mats[`book${i}`] = S({ color: c, roughness: 0.8 });
      }
    );
  }

  _buildLayout() {
    const M = this._mats;

    this._addBox(new THREE.PlaneGeometry(7.2, 7.4), M.floor, [0, 0, 0.1], [-PI / 2, 0, 0], false, true);
    this._tileFloor(2.51, 3.38, 2.125, 1.89);
    this._tileFloor(2.26, 2.86, -2.25, 2.15);

    this._addBox(new THREE.PlaneGeometry(7.2, 7.4), M.ceiling, [0, H, 0.1], [PI / 2, 0, 0], false, false);

    // Side outer walls
    this._addBox(box(0.14, H, 7.2), M.wall, [-3.45, H / 2, 0.1]);
    this._addBox(box(0.14, H, 7.2), M.wall, [3.45, H / 2, 0.1]);

    // South (+Z) wall with REAL doorway cutout at x in [-0.60, +0.30], y in [0, 2.10]
    this._addBox(box(2.92, H, 0.14), M.wall, [-2.06, H / 2, 3.65]);
    this._addBox(box(3.22, H, 0.14), M.wall, [1.91, H / 2, 3.65]);
    this._addBox(box(0.90, H - 2.1, 0.14), M.wall, [-0.15, 2.45, 3.65]);

    // North (-Z) wall with window opening
    this._addBox(box(2.65, H, 0.16), M.wall, [-2.12, H / 2, -3.45]);
    this._addBox(box(2.65, H, 0.16), M.wall, [2.12, H / 2, -3.45]);
    this._addBox(box(1.6, 1.05, 0.16), M.wall, [0, 0.525, -3.45]);
    this._addBox(box(1.6, 0.45, 0.16), M.wall, [0, 2.575, -3.45]);

    // Kitchen divider
    this._addBox(box(0.14, H, 1.6), M.wall, [0.8, H / 2, 0.7]);
    this._addBox(box(0.14, H, 0.8), M.wall, [0.8, H / 2, 3.2]);
    this._addBox(box(0.14, 0.65, 1.3), M.wall, [0.8, 2.475, 2.15]);

    // Bathroom divider
    this._addBox(box(2.4, H, 0.14), M.wall, [-2.2, H / 2, 0.65]);
    this._addBox(box(0.14, H, 1.4), M.wall, [-1.05, H / 2, 1.35]);
    this._addBox(box(0.14, H, 0.5), M.wall, [-1.05, H / 2, 3.35]);
    this._addBox(box(0.14, 0.65, 1.2), M.wall, [-1.05, 2.475, 2.5]);

    // Static obstacles (south wall split around doorway so player can walk out when door opens!)
    this._addObstacle(-3.6, -3.28, -3.6, 3.8);
    this._addObstacle(3.28, 3.6, -3.6, 3.8);
    this._addObstacle(-3.6, 3.6, -3.6, -3.28);
    this._addObstacle(-3.6, -0.64, 3.48, 3.8);
    this._addObstacle(0.34, 3.6, 3.48, 3.8);
    this._addObstacle(0.7, 0.9, -0.1, 1.5);
    this._addObstacle(0.7, 0.9, 2.8, 3.6);
    this._addObstacle(-3.5, -1.0, 0.55, 0.75);
    this._addObstacle(-1.15, -0.95, 0.65, 2.05);
    this._addObstacle(-1.15, -0.95, 3.1, 3.6);

    const skirt = (x, z, w, d) => this._addBox(box(w, 0.09, d), M.trim, [x, 0.045, z], null, false, true);
    skirt(-2.1, -3.355, 2.56, 0.03);
    skirt(2.1, -3.355, 2.56, 0.03);
    skirt(-3.365, -1.325, 0.03, 4.09);
    skirt(3.365, 0.105, 0.03, 6.95);

    // Front door with full-depth frame jambs + hinged leaf
    const dx = -0.15;
    const dz = 3.545;
    this._put(box(1.02, 0.07, 0.24), M.trim, dx, 2.13, 3.64);
    [-0.48, 0.48].forEach((s) => this._put(box(0.06, 2.12, 0.24), M.trim, dx + s, 1.06, 3.64));
    this._put(box(0.92, 0.014, 0.2), M.chrome, dx, 0.007, 3.64, this.group, null, false, true);

    this._frontDoorPivot = new THREE.Group();
    this._frontDoorPivot.position.set(dx - 0.45, 0, dz);
    this._frontDoorPivot.userData.dynamic = true;
    this.group.add(this._frontDoorPivot);

    this._put(rbox(0.9, 2.08, 0.05), M.oak, 0.45, 1.04, 0, this._frontDoorPivot);
    this._put(rbox(0.62, 0.8, 0.012, 0.004), M.oakDark, 0.45, 0.6, -0.03, this._frontDoorPivot);
    this._put(rbox(0.62, 0.8, 0.012, 0.004), M.oakDark, 0.45, 1.5, -0.03, this._frontDoorPivot);
    this._put(box(0.12, 0.02, 0.03), M.chrome, 0.78, 1.0, -0.045, this._frontDoorPivot);
    this._put(cyl(0.025, 0.025, 0.012, 12), M.chrome, 0.81, 1.0, -0.03, this._frontDoorPivot, [PI / 2, 0, 0]);
    this._put(cyl(0.012, 0.012, 0.01, 10), M.chrome, 0.45, 1.72, -0.03, this._frontDoorPivot, [PI / 2, 0, 0]);

    // Window frame
    const win = new THREE.Group();
    win.position.set(0, 1.7, -3.45);
    this.group.add(win);
    this._put(box(1.64, 0.07, 0.2), M.trim, 0, 0.65, 0, win);
    this._put(box(1.72, 0.06, 0.28), M.trim, 0, -0.65, 0.05, win);
    this._put(box(0.07, 1.32, 0.2), M.trim, -0.79, 0, 0, win);
    this._put(box(0.07, 1.32, 0.2), M.trim, 0.79, 0, 0, win);

    this._windowSash = new THREE.Group();
    this._windowSash.position.set(-0.74, 0, 0);
    this._windowSash.userData.dynamic = true;
    win.add(this._windowSash);
    const sw = 1.48;
    const sh = 1.22;
    this._put(box(sw, 0.05, 0.05), M.trim, 0.74, sh / 2 - 0.025, 0, this._windowSash);
    this._put(box(sw, 0.05, 0.05), M.trim, 0.74, -sh / 2 + 0.025, 0, this._windowSash);
    this._put(box(0.05, sh, 0.05), M.trim, 0.025, 0, 0, this._windowSash);
    this._put(box(0.05, sh, 0.05), M.trim, sw - 0.025, 0, 0, this._windowSash);
    this._put(box(0.04, sh, 0.04), M.trim, 0.74, 0, 0, this._windowSash);
    this._put(box(sw - 0.08, sh - 0.08, 0.01), M.glass, 0.74, 0, 0, this._windowSash, null, false, false);
    this._put(box(0.02, 0.11, 0.03), M.chrome, sw - 0.1, -0.05, 0.04, this._windowSash);
  }

  /**
   * Real 1:1 connected German Treppenhaus (1. OG landing + descending stairs)
   * right outside the open apartment doorway. Auto-culled when door is shut!
   */
  _buildStairwellPreview() {
    const S = (o) => new THREE.MeshStandardMaterial(o);
    const g = new THREE.Group();
    g.name = 'stairwell-portal-preview';
    g.userData.dynamic = true;
    g.visible = false;
    this.group.add(g);
    this._stairPreviewGroup = g;

    const cx = -0.15;
    const z0 = 3.72;
    const halfW = 1.2;
    const W = halfW * 2;
    const landDepth = 1.5;
    const zTop = z0 + landDepth; // 5.22
    const stepRise = 0.175;
    const stepRun = 0.27;
    const stepsPerFlight = 8;
    const flightRise = stepRise * stepsPerFlight; // 1.40
    const flightRun = stepRun * stepsPerFlight;   // 2.16
    const flightLen = Math.hypot(flightRise, flightRun);
    const slope = Math.atan2(flightRise, flightRun);
    const zMid0 = zTop + flightRun; // 7.38
    const zMid1 = zMid0 + 1.0;      // 8.38

    const plasterTex = this._trackTex(createPlasterTexture('#e9e4d8', 3, 3));
    const greenTex = this._trackTex(createPlasterTexture('#75816f', 2, 2));
    const terrazzoTex = this._canvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#b9b6ae';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 650; i++) {
        ctx.fillStyle = ['#8f8c85', '#d6d3cc', '#6f6c66', '#a39f97'][i % 4];
        ctx.globalAlpha = 0.55;
        const s = 1 + (i % 3);
        ctx.fillRect((i * 53) % w, (i * 97) % h, s, s);
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#6e6b64';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, w - 2, h - 2);
    }, true);
    terrazzoTex.repeat.set(2, 5);

    const mWall = S({ map: plasterTex, roughness: 0.94 });
    const mWain = S({ map: greenTex, roughness: 0.82 });
    const mTrim = S({ color: '#f1ede4', roughness: 0.55 });
    const mCeil = S({ color: '#f3f1ea', roughness: 0.96 });
    const mFloor = S({ map: terrazzoTex, roughness: 0.55 });
    const mStep = S({ map: terrazzoTex, color: '#dcd9d2', roughness: 0.6 });
    const mNosing = S({ color: '#3b404c', roughness: 0.35, metalness: 0.7 });
    const mRail = S({ color: '#2c3140', roughness: 0.32, metalness: 0.75 });
    const mMat = S({ color: '#2f3a4a', roughness: 0.95 });

    this._stairWinMat = S({
      color: '#d8e6f6',
      emissive: '#9fc1e8',
      emissiveIntensity: 0.58,
      roughness: 0.35
    });

    const addP = (geo, mat, x, y, z, rx = 0, ry = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, 0);
      g.add(m);
      return m;
    };

    // 1. OG Landing + Zwischenpodest floors
    addP(box(W, 0.12, landDepth + 0.08), mFloor, cx, -0.06, (z0 + zTop) / 2);
    addP(box(W, 0.12, 1.05), mFloor, cx, -flightRise - 0.06, (zMid0 + zMid1) / 2);
    addP(box(0.92, 0.02, 0.52), mMat, cx, 0.012, z0 + 0.42);

    // Side & far enclosure walls
    const totalDepth = 6.2;
    const zCenter = z0 + totalDepth / 2;
    addP(box(0.14, 5.8, totalDepth), mWall, cx - halfW - 0.07, 0.1, zCenter);
    addP(box(0.14, 5.8, totalDepth), mWall, cx + halfW + 0.07, 0.1, zCenter);
    addP(box(W + 0.3, 5.4, 0.14), mWall, cx, -0.6, z0 + totalDepth);

    // Olive-green wainscoting along landing & podest
    [-1, 1].forEach((s) => {
      addP(box(0.02, 1.05, landDepth), mWain, cx + s * (halfW - 0.012), 0.525, (z0 + zTop) / 2);
      addP(box(0.035, 0.045, landDepth), mTrim, cx + s * (halfW - 0.018), 1.07, (z0 + zTop) / 2);
      addP(box(0.02, 1.05, 1.0), mWain, cx + s * (halfW - 0.012), -flightRise + 0.525, (zMid0 + zMid1) / 2);
      addP(box(0.035, 0.045, 1.0), mTrim, cx + s * (halfW - 0.018), -flightRise + 1.07, (zMid0 + zMid1) / 2);
    });

    // Descending 1st flight (8 real terrazzo steps with nosings)
    for (let i = 0; i < stepsPerFlight; i++) {
      const zc = zTop + (i + 0.5) * stepRun;
      const topY = -(i + 1) * stepRise;
      const sh = stepRise + 0.02;
      addP(box(W, sh, stepRun + 0.01), mStep, cx, topY - sh / 2, zc);
      addP(box(W, 0.012, 0.05), mNosing, cx, topY + 0.003, zc - stepRun / 2 + 0.025);
    }

    // First 4 steps of 2nd flight continuing down into depth
    for (let i = 0; i < 4; i++) {
      const zc = zMid1 + (i + 0.5) * stepRun;
      const topY = -flightRise - (i + 1) * stepRise;
      const sh = stepRise + 0.02;
      addP(box(W, sh, stepRun + 0.01), mStep, cx, topY - sh / 2, zc);
      addP(box(W, 0.012, 0.05), mNosing, cx, topY + 0.003, zc - stepRun / 2 + 0.025);
    }

    // Handrails (landing + sloped flight)
    [-1, 1].forEach((s) => {
      const rxPos = cx + s * (halfW - 0.06);
      addP(box(0.045, 0.05, landDepth - 0.15), mRail, rxPos, 0.95, (z0 + zTop) / 2);
      addP(box(0.045, 0.05, flightLen + 0.25), mRail, rxPos, -flightRise / 2 + 0.95, zTop + flightRun / 2, slope, 0);
    });

    // Ceilings (landing + sloped over flight + podest)
    addP(box(W + 0.2, 0.1, landDepth + 0.2), mCeil, cx, H + 0.05, (z0 + zTop) / 2);
    addP(box(W + 0.2, 0.1, flightLen + 0.2), mCeil, cx, H - flightRise / 2 + 0.05, zTop + flightRun / 2, slope, 0);
    addP(box(W + 0.2, 0.1, 2.2), mCeil, cx, H - flightRise + 0.05, zMid0 + 1.0);

    // 1. OG Floor Sign on right wall (matches StairwellScene right wall when looking down stairs!)
    const signTex = this._canvasTex(256, 128, (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#1e3a8a';
      ctx.lineWidth = 8;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = '#1e3a8a';
      ctx.font = 'bold 64px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('1. OG', w / 2, h / 2 + 4);
    });
    addP(
      new THREE.PlaneGeometry(0.34, 0.17),
      new THREE.MeshBasicMaterial({ map: signTex }),
      cx - halfW + 0.015, 2.0, z0 + 0.85, 0, PI / 2
    );

    // Frosted Stairwell Windows on left wall (+X in apartment = -X in stairwell)
    const addWin = (y, z) => {
      addP(box(0.06, 1.5, 1.1), mTrim, cx + halfW - 0.03, y, z);
      addP(new THREE.PlaneGeometry(0.94, 1.34), this._stairWinMat, cx + halfW - 0.065, y, z, 0, -PI / 2);
      addP(box(0.03, 1.34, 0.05), mTrim, cx + halfW - 0.08, y, z);
    };
    addWin(1.75, z0 + 0.75);
    addWin(0.35, zMid0 + 0.45);

    // Warm Treppenhaus ceiling dome lamp + light
    const domeMat = S({ color: '#fff7e0', emissive: '#ffe4b0', emissiveIntensity: 1.05, roughness: 0.35 });
    addP(cyl(0.16, 0.18, 0.05, 16), mTrim, cx, H - 0.03, z0 + 0.78);
    addP(new THREE.SphereGeometry(0.13, 14, 10, 0, PI * 2, PI / 2, PI / 2), domeMat, cx, H - 0.06, z0 + 0.78);
    const hallLight = new THREE.PointLight('#ffe6b8', 0.72, 8.0, 1.8);
    hallLight.position.set(cx, H - 0.36, z0 + 0.78);
    g.add(hallLight);
  }

  _buildMainRoom() {
    const M = this._mats;
    const rng = makeRng(42);

    this._put(rbox(2.4, 0.022, 1.8, 0.01), M.rugLight, -0.3, 0.011, -0.75, this.group, null, false, true);
    this._put(rbox(2.06, 0.006, 1.46, 0.003), M.rugInner, -0.3, 0.024, -0.75, this.group, null, false, true);
    [-0.7, 0.7].forEach((dx) =>
      this._put(box(0.05, 0.008, 1.46), M.rugBorder, -0.3 + dx, 0.027, -0.75, this.group, null, false, true)
    );

    const bedHost = this._group(-2.15, 0, -2.28, 0, true);
    const bed = new THREE.Group();
    bed.userData.dynamic = true;
    bedHost.add(bed);
    [-0.6, 0.6].forEach((sx) =>
      [-0.98, 0.98].forEach((sz) => this._put(box(0.06, 0.14, 0.06), M.oakDark, sx, 0.07, sz, bed))
    );
    [-0.625, 0.625].forEach((sx) => this._put(rbox(0.05, 0.2, 2.0), M.oak, sx, 0.24, 0, bed));
    this._put(box(1.2, 0.04, 1.96), M.oakDark, 0, 0.27, 0, bed);
    this._put(rbox(1.32, 0.95, 0.07), M.oak, 0, 0.55, -1.015, bed);
    this._put(rbox(1.32, 0.42, 0.06), M.oak, 0, 0.33, 1.015, bed);
    this._put(rbox(1.2, 0.2, 1.94, 0.05), M.sheet, 0, 0.39, 0, bed);
    this._put(rbox(1.26, 0.12, 1.35, 0.05), M.bedding, 0, 0.52, 0.3, bed);
    [-0.15, 0.2, 0.55].forEach((z) =>
      this._put(cyl(0.035, 0.035, 1.18, 8), M.bedding, 0, 0.6, z, bed, [0, 0, PI / 2])
    );
    this._put(rbox(1.22, 0.05, 0.26, 0.02), M.sheet, 0, 0.595, -0.38, bed);
    [-0.3, 0.3].forEach((px, i) =>
      this._put(rbox(0.5, 0.13, 0.34, 0.06), M.pillow, px, 0.56, -0.72, bed, [0.1, i ? 0.04 : -0.04, 0])
    );
    this._put(rbox(1.02, 0.035, 0.42), M.blanket, 0.05, 0.62, 0.82, bed, [0, 0.05, 0]);
    loadNormalizedClone('apt_bed.glb', {
      targetLength: 2.08,
      alignBottom: true,
      rotationY: 0,
      maxEnvIntensity: 0.20,
      maxMetalness: 0.06,
      minRoughness: 0.72
    }).then((glb) => {
      if (!glb || this._disposed) return;
      bed.visible = false;
      bedHost.add(glb);
    });
    this._addObstacle(-3.4, -1.45, -3.4, -1.15);

    this._put(rbox(0.42, 0.5, 0.4), M.oak, -3.12, 0.25, -3.05);
    this._put(box(0.36, 0.17, 0.01), M.oakDark, -3.12, 0.38, -2.845);
    this._put(box(0.36, 0.17, 0.01), M.oakDark, -3.12, 0.17, -2.845);
    this._put(sph(0.015, 8, 6), M.chrome, -3.12, 0.38, -2.835);
    this._put(sph(0.015, 8, 6), M.chrome, -3.12, 0.17, -2.835);
    this._put(rbox(0.11, 0.075, 0.05, 0.01), M.black, -3.05, 0.5375, -3.05);
    this._put(box(0.07, 0.03, 0.005), M.ledRed, -3.05, 0.545, -3.024);
    this._put(cyl(0.035, 0.03, 0.1, 12), M.glass, -3.22, 0.55, -2.95, this.group, null, false, false);

    this._put(rbox(1.2, 2.1, 0.62, 0.02), M.oakDark, 2.7, 1.05, -2.9);
    [-0.2975, 0.2975].forEach((dx) => this._put(rbox(0.585, 1.98, 0.02, 0.008), M.oak, 2.7 + dx, 1.05, -2.58));
    [-0.05, 0.05].forEach((dx) => this._put(box(0.018, 0.3, 0.025), M.chrome, 2.7 + dx, 1.0, -2.555));
    this._put(box(1.26, 0.05, 0.68), M.oak, 2.7, 2.125, -2.9);
    this._addObstacle(2.05, 3.35, -3.25, -2.55);

    const bp = this._group(1.78, 0, -2.82, 0.4);
    this._put(rbox(0.3, 0.44, 0.2, 0.07), M.backpack, 0, 0.22, 0, bp);
    this._put(rbox(0.24, 0.2, 0.07, 0.03), M.backpack2, 0, 0.16, 0.12, bp);
    this._put(rbox(0.3, 0.09, 0.21, 0.04), M.backpack2, 0, 0.4, 0.005, bp);
    this._put(new THREE.TorusGeometry(0.05, 0.01, 6, 12), M.backpack2, 0, 0.47, 0, bp);

    const desk = this._group(2.75, 0, -1.15, -PI / 2);
    this._put(rbox(1.65, 0.04, 0.76), M.oak, 0, 0.74, 0, desk);
    this._put(rbox(0.04, 0.72, 0.7, 0.006), M.oak, -0.8, 0.36, 0, desk);
    this._put(rbox(0.44, 0.7, 0.68), M.oak, 0.56, 0.35, 0, desk);
    [0.12, 0.34, 0.56].forEach((y) => {
      this._put(box(0.4, 0.2, 0.012), M.oakDark, 0.56, y, 0.345, desk);
      this._put(box(0.12, 0.016, 0.016), M.chrome, 0.56, y + 0.05, 0.362, desk);
    });
    this._put(box(1.2, 0.4, 0.02), M.oakDark, -0.2, 0.5, -0.34, desk);
    this._put(rbox(0.2, 0.42, 0.44, 0.015), M.black, -0.35, 0.21, -0.05, desk);
    this._put(box(0.012, 0.012, 0.004), M.ledBlue, -0.35, 0.34, 0.17, desk);

    this._put(cyl(0.1, 0.11, 0.012, 16), M.black, 0.1, 0.766, -0.17, desk);
    this._put(box(0.04, 0.22, 0.02), M.black, 0.1, 0.88, -0.2, desk);
    this._put(rbox(0.66, 0.38, 0.035), M.black, 0.1, 1.1, -0.2, desk);
    this._put(new THREE.PlaneGeometry(0.62, 0.34), M.screen, 0.1, 1.1, -0.18, desk, null, false, false);

    this._put(rbox(0.32, 0.014, 0.22, 0.005), M.chrome, -0.45, 0.767, 0.08, desk);
    this._put(rbox(0.32, 0.21, 0.01, 0.004), M.chrome, -0.45, 0.867, -0.03, desk, [-0.2, 0, 0]);
    this._put(new THREE.PlaneGeometry(0.29, 0.18), M.screenLaptop, -0.45, 0.868, -0.0246, desk, [-0.2, 0, 0], false, false);

    this._put(rbox(0.42, 0.015, 0.14, 0.005), M.black, 0.1, 0.7675, 0.2, desk);
    this._put(box(0.4, 0.004, 0.12), M.plastic, 0.1, 0.777, 0.2, desk);
    this._put(rbox(0.06, 0.025, 0.1, 0.01), M.black, 0.5, 0.7725, 0.2, desk);
    this._put(cyl(0.04, 0.036, 0.09, 14), M.ceramic, 0.7, 0.805, -0.1, desk);
    this._put(new THREE.TorusGeometry(0.025, 0.007, 6, 12), M.ceramic, 0.74, 0.805, -0.1, desk);
    this._put(rbox(0.15, 0.02, 0.2, 0.004), M.book3, -0.2, 0.77, 0.26, desk, [0, 0.15, 0]);
    const hp = new THREE.Group();
    hp.position.set(0.62, 0.77, -0.3);
    hp.rotation.y = 0.5;
    desk.add(hp);
    this._put(new THREE.TorusGeometry(0.075, 0.012, 8, 16, PI), M.black, 0, 0.06, 0, hp);
    [-0.075, 0.075].forEach((x) => this._put(cyl(0.035, 0.035, 0.03, 12), M.black, x, 0.0, 0, hp, [0, 0, PI / 2]));
    [0.77, 0.795, 0.82].forEach((y, i) =>
      this._put(rbox(0.16, 0.022, 0.22, 0.004), M[`book${(i * 3 + 1) % 8}`], 0.7, y, 0.27, desk, [0, 0.1 * i - 0.1, 0])
    );

    const lampFallback = new THREE.Group();
    lampFallback.userData.dynamic = true;
    desk.add(lampFallback);
    this._put(cyl(0.07, 0.08, 0.02, 16), M.lampShade, -0.74, 0.77, -0.22, lampFallback);
    this._put(cyl(0.01, 0.01, 0.34, 8), M.chrome, -0.74, 0.94, -0.22, lampFallback);
    this._put(box(0.012, 0.012, 0.22), M.chrome, -0.74, 1.11, -0.12, lampFallback);
    this._put(cyl(0.03, 0.075, 0.1, 16), M.lampShade, -0.74, 1.07, -0.01, lampFallback);
    this._lampBulb = this._put(sph(0.03, 10, 8), M.bulb, -0.74, 1.02, -0.01, lampFallback, null, false, false);
    this._lampLight = new THREE.PointLight('#ffd9a0', 0.52, 3.5, 2);
    this._lampLight.position.set(-0.74, 0.98, -0.01);
    desk.add(this._lampLight);
    loadNormalizedClone('apt_desk_lamp.glb', {
      targetHeight: 0.42,
      alignBottom: true,
      rotationY: 0,
      maxEnvIntensity: 0.30,
      maxMetalness: 0.35,
      minRoughness: 0.48
    }).then((glb) => {
      if (!glb || this._disposed) return;
      lampFallback.visible = false;
      glb.position.set(-0.74, 0.76, -0.18);
      desk.add(glb);
    });
    this._addObstacle(2.3, 3.2, -2.0, -0.3);

    const chairHost = this._group(1.85, 0, -1.15, PI * 0.65, true);
    const chair = new THREE.Group();
    chair.userData.dynamic = true;
    chairHost.add(chair);
    for (let i = 0; i < 5; i++) {
      const a = (i * PI * 2) / 5;
      this._put(rbox(0.035, 0.025, 0.26, 0.008), M.chrome, Math.sin(a) * 0.12, 0.085, Math.cos(a) * 0.12, chair, [0, a, 0]);
      this._put(sph(0.03, 8, 6), M.darkMetal, Math.sin(a) * 0.24, 0.03, Math.cos(a) * 0.24, chair);
    }
    this._put(cyl(0.026, 0.026, 0.34, 12), M.chrome, 0, 0.26, 0, chair);
    this._put(rbox(0.5, 0.08, 0.48, 0.035), M.chairFabric, 0, 0.47, 0, chair);
    this._put(rbox(0.3, 0.5, 0.07, 0.03), M.chairFabric, 0, 0.78, -0.22, chair, [-0.1, 0, 0]);
    [-1, 1].forEach((s) => this._put(rbox(0.1, 0.5, 0.07, 0.03), M.chairFabric, s * 0.19, 0.78, -0.2, chair, [-0.1, s * 0.35, 0]));
    this._put(rbox(0.3, 0.12, 0.09, 0.03), M.chairFabric, 0, 0.68, -0.18, chair);
    this._put(box(0.04, 0.1, 0.03), M.chrome, 0, 1.04, -0.24, chair);
    this._put(rbox(0.26, 0.12, 0.06, 0.03), M.chairFabric, 0, 1.12, -0.25, chair, [-0.15, 0, 0]);
    [-0.27, 0.27].forEach((ax) => {
      this._put(cyl(0.016, 0.016, 0.2, 8), M.chrome, ax, 0.58, 0.0, chair);
      this._put(rbox(0.06, 0.03, 0.28, 0.01), M.black, ax, 0.69, 0.02, chair);
    });
    this._put(rbox(0.44, 0.1, 0.14, 0.04), M.hoodie, 0, 1.0, -0.26, chair, [0.1, 0, 0]);
    this._put(rbox(0.4, 0.36, 0.05, 0.02), M.hoodie, 0, 0.82, -0.3, chair);
    loadNormalizedClone('apt_chair_desk.glb', {
      targetHeight: 1.08,
      alignBottom: true,
      rotationY: 0,
      maxEnvIntensity: 0.28,
      maxMetalness: 0.25,
      minRoughness: 0.55
    }).then((glb) => {
      if (!glb || this._disposed) return;
      glb.traverse((child) => {
        if (!child.isMesh || !child.material) return;
        const srcMats = Array.isArray(child.material) ? child.material : [child.material];
        const nextMats = srcMats.map((orig) => {
          const mat = orig.clone();
          const name = (mat.name || child.name || '').toLowerCase();
          const isFrame = /metal|frame|leg|wheel|caster|base|chrome|steel|plastic|arm/.test(name) || (mat.metalness ?? 0) > 0.2;
          if (!mat.map && mat.color) {
            mat.color.set(isFrame ? '#5a6472' : '#3a4250');
          }
          mat.roughness = isFrame ? 0.5 : 0.84;
          mat.metalness = isFrame ? 0.25 : 0.04;
          mat.needsUpdate = true;
          return mat;
        });
        child.material = Array.isArray(child.material) ? nextMats : nextMats[0];
      });
      chair.visible = false;
      chairHost.add(glb);
    });

    const rad = this._group(0, 0.45, -3.32);
    for (let i = -5; i <= 5; i++) this._put(rbox(0.05, 0.56, 0.09, 0.012), M.trim, i * 0.085, 0, 0, rad);
    this._put(box(0.96, 0.03, 0.11), M.trim, 0, 0.3, 0, rad);
    this._put(box(0.96, 0.03, 0.11), M.trim, 0, -0.3, 0, rad);
    this._put(cyl(0.03, 0.03, 0.05, 12), M.trim, 0.52, 0.34, 0, rad);
    [-0.48, 0.48].forEach((x) => this._put(cyl(0.012, 0.012, 0.2, 8), M.chrome, x, -0.33, 0.03, rad));

    // Curtain rod + wall brackets + full-height pleated fabric drapes hanging from the rod with rings
    this._put(cyl(0.013, 0.013, 2.7, 10), M.darkMetal, 0, 2.45, -3.18, this.group, [0, 0, PI / 2]);
    [-1.35, 1.35].forEach((x) => this._put(sph(0.026, 8, 6), M.darkMetal, x, 2.45, -3.18));
    [-1.2, 0, 1.2].forEach((x) => this._put(box(0.02, 0.02, 0.16), M.darkMetal, x, 2.45, -3.28));
    [-1, 1].forEach((side) => {
      for (let k = 0; k < 6; k++) {
        const x = side * (0.62 + k * 0.105);
        const zOff = (k % 2 === 0 ? 0.028 : -0.022);
        this._put(
          cyl(0.024, 0.024, 0.012, 10),
          M.chrome,
          x,
          2.45,
          -3.18,
          this.group,
          [0, 0, PI / 2],
          false,
          false
        );
        this._put(
          cyl(0.058, 0.068, 2.34, 8),
          M.curtain,
          x,
          1.26,
          -3.19 + zOff,
          this.group,
          null,
          false,
          true
        );
      }
    });

    this._put(rbox(0.22, 0.03, 1.2, 0.008), M.oak, 3.27, 1.55, -1.15);
    [-1.6, -0.7].forEach((z) => this._put(box(0.015, 0.14, 0.18), M.darkMetal, 3.3, 1.47, z));
    let bz = -1.72;
    for (let i = 0; i < 9; i++) {
      const h = 0.18 + rng() * 0.09;
      const t = 0.03 + rng() * 0.02;
      this._put(box(0.16, h, t), M[`book${i % 8}`], 3.28, 1.565 + h / 2, bz + t / 2);
      bz += t + 0.003;
    }
    this._put(cyl(0.05, 0.04, 0.09, 12), M.terracotta, 3.28, 1.61, -0.8);
    this._put(sph(0.07, 10, 8), M.plant, 3.28, 1.72, -0.8);
    this._put(box(0.02, 0.14, 0.1), M.trim, 3.2, 1.635, -0.64, this.group, [0, 0, 0]);

    const plantHost = this._group(1.2, 0, -3.05, 0, true);
    const plantFallback = new THREE.Group();
    plantFallback.userData.dynamic = true;
    plantHost.add(plantFallback);
    this._put(cyl(0.17, 0.13, 0.3, 16), M.terracotta, 0, 0.15, 0, plantFallback);
    this._put(cyl(0.16, 0.16, 0.01, 16), M.soil, 0, 0.3, 0, plantFallback);
    this._put(cyl(0.015, 0.02, 0.5, 8), M.leafB, 0, 0.55, 0, plantFallback);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const r = 0.12 + 0.05 * (i % 3);
      const leaf = this._put(
        sph(0.1, 8, 6),
        i % 2 ? M.leafA : M.leafB,
        Math.cos(a) * r,
        0.5 + i * 0.07,
        Math.sin(a) * r,
        plantFallback,
        [0, -a, -0.4]
      );
      leaf.scale.set(1.7, 0.18, 1);
    }
    loadNormalizedClone('apt_plant.glb', {
      targetHeight: 1.15,
      alignBottom: true,
      rotationY: 0,
      maxEnvIntensity: 0.20,
      maxMetalness: 0.05,
      minRoughness: 0.75
    }).then((glb) => {
      if (!glb || this._disposed) return;
      plantFallback.visible = false;
      plantHost.add(glb);
    });
    this._addObstacle(0.98, 1.42, -3.3, -2.8);
  }

  _buildKitchen() {
    const M = this._mats;
    const cx = 2.525;

    this._put(rbox(1.55, 0.8, 0.6, 0.01), M.cabinetDark, cx, 0.46, 3.2);
    this._put(box(1.5, 0.06, 0.5), M.black, cx, 0.03, 3.21);
    this._put(rbox(1.57, 0.04, 0.64, 0.008), M.worktop, cx, 0.88, 3.2);
    [2.008, 2.525].forEach((x) => {
      this._put(rbox(0.5, 0.74, 0.018, 0.006), M.cabinet, x, 0.47, 2.89);
      this._put(box(0.16, 0.014, 0.016), M.chrome, x, 0.78, 2.872);
    });
    this._put(rbox(0.5, 0.5, 0.018, 0.006), M.ovenGlass, 3.042, 0.42, 2.89);
    this._put(box(0.4, 0.016, 0.02), M.chrome, 3.042, 0.62, 2.872);
    this._put(rbox(0.5, 0.2, 0.018, 0.006), M.cabinet, 3.042, 0.76, 2.89);

    this._put(box(0.44, 0.008, 0.36), M.chrome, 2.0, 0.904, 3.2, this.group, null, false, true);
    this._put(cyl(0.025, 0.025, 0.004, 12), M.black, 2.0, 0.909, 3.2);
    this._put(cyl(0.02, 0.025, 0.04, 10), M.chrome, 2.0, 0.92, 3.42);
    this._put(cyl(0.012, 0.012, 0.26, 10), M.chrome, 2.0, 1.05, 3.42);
    this._put(box(0.012, 0.012, 0.18), M.chrome, 2.0, 1.17, 3.33);
    this._put(box(0.07, 0.012, 0.012), M.chrome, 2.07, 0.96, 3.42);
    this._put(cyl(0.025, 0.025, 0.1, 10), M.bottleBlue, 2.26, 0.95, 3.42);

    this._put(box(0.56, 0.008, 0.5), M.black, 3.0, 0.904, 3.2, this.group, null, false, true);
    [[2.87, 3.09], [3.13, 3.09], [2.87, 3.31], [3.13, 3.31]].forEach(([x, z]) => {
      this._put(cyl(0.075, 0.075, 0.002, 20), M.hobRing, x, 0.9095, z, this.group, null, false, true);
      this._put(cyl(0.055, 0.055, 0.003, 20), M.black, x, 0.911, z, this.group, null, false, true);
    });
    this._put(cyl(0.095, 0.095, 0.12, 18), M.chrome, 2.87, 0.97, 3.09);
    this._put(cyl(0.1, 0.1, 0.012, 18), M.chrome, 2.87, 1.034, 3.09);
    this._put(cyl(0.1, 0.09, 0.03, 18), M.black, 3.13, 0.925, 3.09);
    this._put(box(0.03, 0.015, 0.2), M.black, 3.13, 0.93, 2.93);

    this._put(cyl(0.07, 0.085, 0.2, 14), M.chrome, 2.35, 1.0, 3.38);
    this._put(new THREE.TorusGeometry(0.05, 0.008, 6, 12), M.black, 2.35, 1.02, 3.3, this.group, [0, PI / 2, 0]);
    this._put(rbox(0.2, 0.17, 0.14, 0.04), M.appliance, 2.55, 0.985, 3.38);

    this._put(rbox(0.72, 0.7, 0.33, 0.01), M.cabinetDark, 2.14, 1.8, 3.415);
    [-0.18, 0.18].forEach((dx) => {
      this._put(rbox(0.35, 0.66, 0.015, 0.006), M.cabinet, 2.14 + dx, 1.8, 3.245);
      this._put(box(0.012, 0.14, 0.016), M.chrome, 2.14 + (dx > 0 ? 0.03 : -0.03), 1.6, 3.232);
    });
    this._put(rbox(0.6, 0.1, 0.45, 0.01), M.chrome, 3.0, 1.62, 3.35);
    this._put(box(0.22, 1.2, 0.16), M.chrome, 3.0, 2.2, 3.5);
    this._tilePanel(1.55, 0.6, cx, 1.2, 3.576, PI);
    this._addObstacle(1.7, 3.35, 2.85, 3.58);

    this._buildFridge();
    this._addObstacle(2.65, 3.4, 1.25, 1.95);

    this._put(rbox(0.9, 0.04, 0.7), M.oak, 1.6, 0.74, 1.45);
    [[-0.4, -0.3], [0.4, -0.3], [-0.4, 0.3], [0.4, 0.3]].forEach(([x, z]) =>
      this._put(cyl(0.02, 0.02, 0.72, 8), M.darkMetal, 1.6 + x, 0.36, 1.45 + z)
    );
    this._put(cyl(0.11, 0.09, 0.02, 18), M.ceramic, 1.6, 0.77, 1.58);
    this._put(cyl(0.1, 0.06, 0.07, 16), M.ceramic, 1.35, 0.795, 1.3);
    [[1.32, 1.3], [1.38, 1.28], [1.35, 1.34]].forEach(([x, z]) => this._put(sph(0.035, 8, 6), M.fruitRed, x, 0.85, z));
    this._put(cyl(0.04, 0.036, 0.09, 12), M.ceramic, 1.85, 0.805, 1.3);
    this._addObstacle(1.15, 2.05, 1.1, 1.8);

    const diningHosts = [];
    [[0.98, 0], [1.92, PI]].forEach(([z, ry]) => {
      const host = this._group(1.6, 0, z, ry, true);
      const c = new THREE.Group();
      c.userData.dynamic = true;
      host.add(c);
      this._put(rbox(0.42, 0.05, 0.42, 0.02), M.oak, 0, 0.45, 0, c);
      [-0.18, 0.18].forEach((x) =>
        [-0.18, 0.18].forEach((zz) => this._put(cyl(0.018, 0.018, 0.43, 8), M.oakDark, x, 0.215, zz, c))
      );
      this._put(rbox(0.42, 0.38, 0.04, 0.015), M.oak, 0, 0.7, -0.2, c);
      [-0.18, 0.18].forEach((x) => this._put(cyl(0.016, 0.016, 0.28, 8), M.oakDark, x, 0.6, -0.2, c));
      diningHosts.push({ host, fallback: c });
    });
    loadNormalizedClone('apt_chair_dining.glb', {
      targetHeight: 0.90,
      alignBottom: true,
      rotationY: 0,
      maxEnvIntensity: 0.22,
      maxMetalness: 0.08,
      minRoughness: 0.65
    }).then((proto) => {
      if (!proto || this._disposed) return;
      diningHosts.forEach(({ host, fallback }, i) => {
        fallback.visible = false;
        host.add(i === 0 ? proto : proto.clone(true));
      });
    });

    [[1.03, M.binGreen], [1.31, M.binYellow], [1.59, M.binBlack]].forEach(([x, mat]) => {
      this._put(cyl(0.12, 0.1, 0.44, 14), mat, x, 0.22, 3.3);
      this._put(cyl(0.125, 0.125, 0.025, 14), M.black, x, 0.455, 3.3);
    });
    this._addObstacle(0.88, 1.74, 3.08, 3.58);
  }

  _buildBathroom() {
    const M = this._mats;

    this._tilePanel(2.26, 1.5, -2.25, 0.75, 0.722, 0);
    this._tilePanel(2.86, 1.5, -3.378, 0.75, 2.15, PI / 2);
    this._tilePanel(2.26, 1.5, -2.25, 0.75, 3.578, PI);
    this._tilePanel(1.33, 1.5, -1.122, 0.75, 1.385, -PI / 2);
    this._tilePanel(0.48, 1.5, -1.122, 0.75, 3.34, -PI / 2);

    this._put(rbox(0.95, 0.06, 0.95, 0.015), M.ceramic, -2.9, 0.03, 1.2);
    this._put(cyl(0.04, 0.04, 0.004, 14), M.chrome, -2.9, 0.062, 1.2);
    this._put(box(0.012, 1.95, 0.95), M.glass, -2.425, 1.03, 1.2, this.group, null, false, false);
    this._put(box(0.45, 1.95, 0.012), M.glass, -3.15, 1.03, 1.675, this.group, null, false, false);
    this._put(box(0.5, 1.95, 0.012), M.glass, -2.675, 1.03, 1.675, this.group, null, false, false);
    this._put(box(0.02, 1.98, 0.02), M.chrome, -2.425, 1.03, 1.675);
    this._put(box(0.02, 0.02, 0.95), M.chrome, -2.425, 2.0, 1.2);
    this._put(box(0.02, 0.2, 0.02), M.chrome, -2.9, 1.0, 1.685);
    this._put(box(0.02, 0.02, 0.3), M.chrome, -3.1, 2.05, 0.87);
    this._put(cyl(0.1, 0.1, 0.015, 20), M.chrome, -3.1, 2.03, 1.0);
    this._put(cyl(0.03, 0.03, 0.05, 12), M.chrome, -2.8, 1.1, 0.745, this.group, [PI / 2, 0, 0]);
    this._put(box(0.08, 0.015, 0.015), M.chrome, -2.8, 1.1, 0.77);
    this._put(cyl(0.03, 0.03, 0.2, 10), M.bottleBlue, -3.3, 0.16, 0.85);
    this._put(cyl(0.028, 0.028, 0.17, 10), M.bottleGreen, -3.22, 0.145, 0.85);
    this._addObstacle(-3.4, -2.35, 0.72, 1.78);

    this._put(cyl(0.1, 0.13, 0.3, 14), M.ceramic, -3.12, 0.15, 2.35);
    const bowl = this._put(cyl(0.19, 0.13, 0.2, 20), M.ceramic, -3.0, 0.38, 2.35);
    bowl.scale.set(1.3, 1, 1);
    const lid = this._put(cyl(0.19, 0.19, 0.02, 20), M.ceramic, -3.0, 0.5, 2.35);
    lid.scale.set(1.3, 1, 1);
    this._put(rbox(0.2, 0.4, 0.4, 0.03), M.ceramic, -3.27, 0.62, 2.35);
    this._put(rbox(0.22, 0.03, 0.42, 0.012), M.ceramic, -3.27, 0.83, 2.35);
    this._put(cyl(0.03, 0.03, 0.015, 12), M.chrome, -3.27, 0.85, 2.35);
    this._put(cyl(0.05, 0.05, 0.1, 12), M.paper, -3.32, 0.75, 1.9, this.group, [PI / 2, 0, 0]);
    this._addObstacle(-3.4, -2.65, 2.1, 2.6);

    this._put(rbox(0.58, 0.85, 0.6, 0.02), M.appliance, -3.08, 0.425, 3.2);
    this._put(new THREE.TorusGeometry(0.15, 0.03, 10, 24), M.chrome, -2.785, 0.42, 3.2, this.group, [0, PI / 2, 0]);
    this._put(cyl(0.14, 0.14, 0.02, 24), M.ovenGlass, -2.79, 0.42, 3.2, this.group, [0, 0, PI / 2]);
    this._put(box(0.01, 0.1, 0.54), M.plastic, -2.787, 0.78, 3.2);
    this._put(cyl(0.03, 0.03, 0.02, 12), M.chrome, -2.78, 0.78, 3.35, this.group, [0, 0, PI / 2]);
    this._put(box(0.01, 0.03, 0.08), M.ledBlue, -2.78, 0.78, 3.05);
    this._put(rbox(0.4, 0.08, 0.3, 0.03), M.towel, -3.1, 0.89, 3.2);
    this._addObstacle(-3.4, -2.75, 2.88, 3.58);

    this._put(rbox(0.6, 0.6, 0.42, 0.01), M.cabinet, -1.65, 0.34, 3.37);
    this._put(rbox(0.62, 0.05, 0.44, 0.02), M.ceramic, -1.65, 0.665, 3.37);
    this._put(cyl(0.025, 0.025, 0.004, 12), M.black, -1.65, 0.692, 3.4);
    this._put(cyl(0.01, 0.01, 0.12, 8), M.chrome, -1.65, 0.75, 3.5);
    this._put(box(0.012, 0.012, 0.1), M.chrome, -1.65, 0.8, 3.45);
    [-0.15, 0.15].forEach((dx) => {
      this._put(rbox(0.28, 0.52, 0.012, 0.004), M.cabinetDark, -1.65 + dx, 0.34, 3.155);
      this._put(box(0.012, 0.1, 0.014), M.chrome, -1.65 + (dx > 0 ? 0.03 : -0.03), 0.52, 3.145);
    });
    this._put(box(0.64, 0.74, 0.1), M.trim, -1.65, 1.5, 3.53);
    const mirror = new THREE.PlaneGeometry(0.58, 0.68);
    this._addBox(mirror, M.mirror, [-1.65, 1.5, 3.478], [0, PI, 0], false, false);
    this._put(box(0.5, 0.03, 0.04), M.led, -1.65, 1.92, 3.55);
    this._put(cyl(0.025, 0.022, 0.08, 10), M.ceramic, -1.85, 0.715, 3.4);
    [-0.01, 0.01].forEach((dx, i) =>
      this._put(cyl(0.004, 0.004, 0.16, 6), i ? M.bottleBlue : M.bottleGreen, -1.85 + dx, 0.78, 3.4, this.group, [0, 0, dx * 12])
    );
    this._addObstacle(-1.95, -1.15, 3.0, 3.58);

    this._put(sph(0.014, 8, 6), M.chrome, -1.13, 1.62, 3.34);
    this._put(rbox(0.03, 0.6, 0.28, 0.01), M.towelBlue, -1.105, 1.32, 3.34);
    this._put(rbox(0.6, 0.012, 0.4, 0.005), M.bathMat, -2.05, 0.012, 2.6, this.group, null, false, true);
    this._put(cyl(0.17, 0.15, 0.4, 16), M.basket, -1.45, 0.2, 1.0);
  }

  _buildFlur() {
    const M = this._mats;

    this._put(box(0.34, 1.1, 0.04), M.trim, -0.8, 1.4, 3.56);
    this._addBox(new THREE.PlaneGeometry(0.28, 1.04), M.mirror, [-0.8, 1.4, 3.538], [0, PI, 0], false, false);

    this._put(rbox(0.03, 0.12, 0.6, 0.01), M.oak, 0.715, 1.7, 3.2);
    [3.0, 3.2, 3.4].forEach((z) => this._put(cyl(0.01, 0.01, 0.05, 8), M.chrome, 0.69, 1.68, z, this.group, [0, 0, PI / 2]));
    this._put(rbox(0.1, 0.55, 0.34, 0.04), M.jacket, 0.65, 1.4, 3.2);

    const rack = this._group(0.52, 0, 3.43);
    [-0.2, 0.2].forEach((x) => this._put(box(0.02, 0.4, 0.28), M.oakDark, x, 0.2, 0, rack));
    [0.02, 0.2, 0.4].forEach((y) => this._put(box(0.42, 0.02, 0.3), M.oak, 0, y, 0, rack));
    const sneaker = (x, y, mat) => {
      this._put(rbox(0.1, 0.03, 0.26, 0.01), M.sneakerWhite, x, y + 0.015, 0, rack);
      this._put(rbox(0.1, 0.08, 0.17, 0.03), mat, x, y + 0.07, 0.04, rack);
    };
    sneaker(-0.08, 0.03, M.sneakerRed);
    sneaker(0.08, 0.03, M.sneakerRed);
    sneaker(-0.08, 0.21, M.sneakerBlue);
    sneaker(0.08, 0.21, M.sneakerBlue);
    this._addObstacle(0.3, 0.74, 3.25, 3.58);

    this._put(rbox(0.75, 0.015, 0.45, 0.006), M.chairFabric, -0.15, 0.0075, 3.05, this.group, null, false, true);
  }

  _buildLifeDetails() {
    const M = this._mats;

    this._put(box(0.02, 0.72, 0.54), M.trim, -3.375, 1.65, -2.3);
    this._addBox(new THREE.PlaneGeometry(0.5, 0.68), M.poster, [-3.362, 1.65, -2.3], [0, PI / 2, 0], false, false);

    this._put(cyl(0.16, 0.16, 0.03, 24), M.darkMetal, -1.15, 2.1, -3.375, this.group, [PI / 2, 0, 0]);
    this._addBox(new THREE.CircleGeometry(0.145, 24), M.clockFace, [-1.15, 2.1, -3.358], null, false, false);
    this._put(box(0.012, 0.1, 0.004), M.black, -1.15 + 0.043, 2.1 + 0.025, -3.355, this.group, [0, 0, -PI / 3], false);
    this._put(box(0.014, 0.07, 0.004), M.black, -1.15 - 0.029, 2.1 + 0.02, -3.355, this.group, [0, 0, -5.323], false);

    this._addBox(new THREE.PlaneGeometry(0.22, 0.26), M.calendar, [3.372, 1.6, -0.2], [0, -PI / 2, 0], false, false);
  }

  _buildLights() {
    const M = this._mats;
    [[0, -0.8], [-0.1, 2.2], [2.1, 1.7], [-2.25, 2.15]].forEach(([x, z]) => {
      this._put(cyl(0.23, 0.23, 0.015, 24), M.trim, x, H - 0.008, z, this.group, null, false, false);
      this._put(cyl(0.2, 0.2, 0.03, 24), M.led, x, H - 0.03, z, this.group, null, false, false);
    });
  }

  _mergeStatics() {
    if (typeof mergeGeometries !== 'function') return;
    this.group.updateMatrixWorld(true);

    const buckets = new Map();
    this.group.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.material || Array.isArray(o.material)) return;
      for (let p = o; p && p !== this.group; p = p.parent) {
        if (p.userData && p.userData.dynamic) return;
      }
      const key = `${o.material.uuid}|${o.castShadow ? 1 : 0}|${o.receiveShadow ? 1 : 0}`;
      if (!buckets.has(key)) {
        buckets.set(key, { material: o.material, cast: o.castShadow, receive: o.receiveShadow, meshes: [] });
      }
      buckets.get(key).meshes.push(o);
    });

    buckets.forEach((b) => {
      if (b.meshes.length < 2) return;
      const geos = b.meshes.map((m) => {
        const g = m.geometry.clone();
        g.applyMatrix4(m.matrixWorld);
        return g;
      });
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) return;
      b.meshes.forEach((m) => {
        if (m.parent) m.parent.remove(m);
        m.geometry.dispose();
      });
      const mesh = new THREE.Mesh(merged, b.material);
      mesh.castShadow = b.cast;
      mesh.receiveShadow = b.receive;
      this.group.add(mesh);
    });
  }

  _registerInteractables() {
    this.interactables = [
      { id: 'laptop', icon: '💻', key: 'interact.laptop', fallback: 'استخدام اللابتوب', x: 2.35, z: -1.15, radius: 1.35 },
      { id: 'bed', icon: '🛏️', key: 'interact.bed', fallback: 'النوم', x: -1.3, z: -1.9, radius: 1.5 },
      { id: 'radiator', icon: '🔥', key: 'interact.radiator', fallback: 'التدفئة', x: 0, z: -3.15, radius: 1.3 },
      { id: 'window', icon: '🪟', key: 'interact.window', fallback: 'النافذة', x: 0, z: -3.15, radius: 1.3 },
      { id: 'wardrobe', icon: '👔', key: 'interact.wardrobe', fallback: 'الخزانة', x: 2.2, z: -2.5, radius: 1.3 },
      { id: 'fridge', icon: '🧊', key: 'interact.fridge', fallback: 'الثلاجة / الطبخ', x: 2.6, z: 1.6, radius: 1.3 },
      { id: 'espresso', icon: '☕', key: 'interact.espresso', fallback: 'ماكينة الإسبريسو', x: 2.45, z: 3.15, radius: 1.25 },
      { id: 'trash', icon: '♻️', key: 'interact.trash', fallback: 'فرز النفايات', x: 1.3, z: 3.1, radius: 1.2 },
      { id: 'shower', icon: '🚿', key: 'interact.shower', fallback: 'الاستحمام', x: -2.4, z: 1.3, radius: 1.25 },
      { id: 'toilet', icon: '🚽', key: 'interact.toilet', fallback: 'المرحاض', x: -2.75, z: 2.35, radius: 1.2 },
      { id: 'sink', icon: '🪥', key: 'interact.sink', fallback: 'تفريش الأسنان', x: -1.65, z: 3.2, radius: 1.3 },
      { id: 'door', icon: '🚪', key: 'interact.door', fallback: 'فتح باب الشقة', x: -0.15, z: 3.18, radius: 1.3 }
    ];
  }

  toggleWindow() {
    this.windowOpen = !this.windowOpen;
    this._windowTargetAngle = this.windowOpen ? 1.15 : 0;
    this._playWindowSound(this.windowOpen);
    return this.windowOpen;
  }

  _playWindowSound(open) {
    try {
      if (!audioModule) return;
      if (!audioModule.ctx && audioModule._ensureCtx) audioModule._ensureCtx();
      if (!audioModule.ctx) return;
      if (audioModule._resume) audioModule._resume();
      const ctx = audioModule.ctx;
      const master = audioModule.masterGain || ctx.destination;
      const now = ctx.currentTime;

      if (open) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(200, now);
        osc.frequency.exponentialRampToValueAtTime(115, now + 0.35);
        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.value = 900;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.022, now + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
        osc.connect(filt);
        filt.connect(g);
        g.connect(master);
        osc.start(now);
        osc.stop(now + 0.42);

        const bufSize = Math.floor(ctx.sampleRate * 0.5);
        const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufSize; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / bufSize);
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const wf = ctx.createBiquadFilter();
        wf.type = 'bandpass';
        wf.frequency.value = 1500;
        wf.Q.value = 0.7;
        const wg = ctx.createGain();
        wg.gain.value = 0.055;
        src.connect(wf);
        wf.connect(wg);
        wg.connect(master);
        src.start(now + 0.04);
        src.stop(now + 0.6);
      } else {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.exponentialRampToValueAtTime(72, now + 0.13);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.18, now + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
        osc.connect(g);
        g.connect(master);
        osc.start(now);
        osc.stop(now + 0.2);

        const bufSize = Math.floor(ctx.sampleRate * 0.14);
        const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufSize; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufSize, 1.5);
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const wf = ctx.createBiquadFilter();
        wf.type = 'bandpass';
        wf.frequency.value = 850;
        wf.Q.value = 1.1;
        const wg = ctx.createGain();
        wg.gain.value = 0.08;
        src.connect(wf);
        wf.connect(wg);
        wg.connect(master);
        src.start(now);
        src.stop(now + 0.18);
      }
    } catch {
      // Ignore audio errors
    }
  }

  toggleLamp() {
    this.lampOn = !this.lampOn;
    if (this._mats.bulb) this._mats.bulb.emissiveIntensity = this.lampOn ? 0.95 : 0;
    if (this._lampLight) this._lampLight.intensity = this.lampOn ? 0.52 : 0;
    return this.lampOn;
  }

  _buildFridge() {
    const M = this._mats;
    // Dedicated fridge interior materials stored on this._mats so dispose() cleans them automatically
    M.fridgeLiner = new THREE.MeshStandardMaterial({
      color: '#e8f1f8',
      emissive: '#dbeafe',
      emissiveIntensity: 0,
      roughness: 0.78
    });
    M.fridgeLiner.userData = { _isFridgeLiner: true };
    M.fridgeGlass = new THREE.MeshStandardMaterial({
      color: '#d7eeff',
      transparent: true,
      opacity: 0.34,
      roughness: 0.08,
      metalness: 0.12,
      depthWrite: false
    });
    M.fridgeGasket = new THREE.MeshStandardMaterial({ color: '#b9c3cf', roughness: 0.85 });
    M.fridgeDrawer = new THREE.MeshStandardMaterial({
      color: '#cfe8f7',
      transparent: true,
      opacity: 0.52,
      roughness: 0.18,
      depthWrite: false
    });
    M.fridgeLed = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      emissive: '#e0f2fe',
      emissiveIntensity: 0,
      roughness: 0.25
    });
    this._fridgeLinerMat = M.fridgeLiner;
    this._fridgeLedMat = M.fridgeLed;

    // Mark dynamic so _mergeStatics() keeps cavity/light/door intact
    const cab = this._group(0, 0, 0, 0, true);
    cab.name = 'kitchen-fridge-cabinet';

    // Lower freezer section (remains solid/closed so it never clips the 0.76m dining table)
    this._put(rbox(0.62, 0.84, 0.64, 0.016), M.appliance, 3.03, 0.43, 1.6, cab);
    this._put(rbox(0.036, 0.80, 0.64, 0.008), M.appliance, 2.702, 0.44, 1.6, cab);
    this._put(box(0.025, 0.28, 0.025), M.chrome, 2.67, 0.62, 1.86, cab);

    // Upper main fridge cavity: exterior shell around hollow space (x ∈ [2.72, 3.34], y ∈ [0.85, 1.86], z ∈ [1.28, 1.92])
    this._put(box(0.04, 1.01, 0.64), M.appliance, 3.32, 1.355, 1.6, cab);     // exterior back
    this._put(box(0.62, 1.01, 0.036), M.appliance, 3.03, 1.355, 1.298, cab);  // exterior -Z side
    this._put(box(0.62, 1.01, 0.036), M.appliance, 3.03, 1.355, 1.902, cab);  // exterior +Z side
    this._put(box(0.62, 0.04, 0.64), M.appliance, 3.03, 1.84, 1.6, cab);      // exterior top
    this._put(box(0.62, 0.036, 0.64), M.appliance, 3.03, 0.868, 1.6, cab);    // divider floor

    // Cool-white matte insulated interior liner (5 inside walls)
    this._put(box(0.012, 0.94, 0.568), M.fridgeLiner, 3.296, 1.355, 1.6, cab, null, false, true);
    this._put(box(0.576, 0.94, 0.012), M.fridgeLiner, 3.01, 1.355, 1.32, cab, null, false, true);
    this._put(box(0.576, 0.94, 0.012), M.fridgeLiner, 3.01, 1.355, 1.88, cab, null, false, true);
    this._put(box(0.576, 0.012, 0.568), M.fridgeLiner, 3.01, 1.816, 1.6, cab, null, false, true);
    this._put(box(0.576, 0.012, 0.568), M.fridgeLiner, 3.01, 0.892, 1.6, cab, null, false, true);

    // Interior ceiling LED strip + single lightweight non-shadow PointLight
    this._put(box(0.24, 0.014, 0.34), M.fridgeLed, 2.95, 1.806, 1.6, cab, null, false, false);
    this._fridgeLight = new THREE.PointLight('#dff1ff', 0, 1.75, 2);
    this._fridgeLight.position.set(2.96, 1.70, 1.60);
    this._fridgeLight.castShadow = false;
    cab.add(this._fridgeLight);

    // Bottom crisper drawer (y ∈ [0.898, 1.032], front pull lip clear of door racks)
    this._put(box(0.42, 0.125, 0.52), M.fridgeDrawer, 3.05, 0.962, 1.6, cab, null, false, false);
    this._put(box(0.016, 0.128, 0.53), M.fridgeDrawer, 2.838, 0.964, 1.6, cab, null, false, false);
    this._put(box(0.018, 0.018, 0.22), M.chrome, 2.825, 1.015, 1.6, cab, null, false, false);

    // 3 subtle semi-transparent glass shelves with crisp front trim (front X ends at 2.83 -> clear of door racks!)
    [1.04, 1.30, 1.55].forEach((sy) => {
      this._put(box(0.45, 0.01, 0.54), M.fridgeGlass, 3.06, sy, 1.6, cab, null, false, false);
      this._put(box(0.016, 0.018, 0.542), M.fridgeLiner, 2.836, sy, 1.6, cab, null, false, false);
    });

    // Potted plant on top of fridge
    this._put(cyl(0.07, 0.055, 0.1, 12), M.terracotta, 3.03, 1.91, 1.6);
    this._put(sph(0.1, 10, 8), M.plant, 3.03, 2.04, 1.6);

    // Upper hinged main door pivoted at outer -Z edge (2.70, 0, 1.28) -> swings smoothly to ~-100° (-1.745 rad)
    this._fridgeDoor = this._group(2.70, 0, 1.28, 0, true);
    this._fridgeDoor.name = 'kitchen-fridge-door-hinge';
    this._fridgeDoorMeshes = [];

    const addDoorPart = (geo, mat, x, y, z, cast = false) => {
      const m = this._put(geo, mat, x, y, z, this._fridgeDoor, null, cast, true);
      m.userData.fridgeDoor = true;
      this._fridgeDoorMeshes.push(m);
      return m;
    };

    // Main outer slab + inner cool-white liner + rubber gasket seal + chrome pull handle
    addDoorPart(rbox(0.036, 0.99, 0.64, 0.008), M.appliance, 0.002, 1.365, 0.32, true);
    addDoorPart(box(0.008, 0.93, 0.58), M.fridgeLiner, 0.022, 1.365, 0.32);
    // Gasket frame
    addDoorPart(box(0.012, 0.94, 0.02), M.fridgeGasket, 0.024, 1.365, 0.025);
    addDoorPart(box(0.012, 0.94, 0.02), M.fridgeGasket, 0.024, 1.365, 0.615);
    addDoorPart(box(0.012, 0.02, 0.60), M.fridgeGasket, 0.024, 1.83, 0.32);
    addDoorPart(box(0.012, 0.02, 0.60), M.fridgeGasket, 0.024, 0.90, 0.32);
    // Exterior chrome handle on +Z side of door
    addDoorPart(box(0.026, 0.32, 0.026), M.chrome, -0.032, 1.24, 0.57, true);

    // 3 molded interior door racks (protrude to local x = 0.105 -> world x = 2.805 when closed, clear of shelves at x = 2.83!)
    [1.02, 1.31, 1.54].forEach((ry) => {
      addDoorPart(box(0.08, 0.014, 0.50), M.fridgeLiner, 0.062, ry, 0.32);
      addDoorPart(box(0.01, 0.055, 0.50), M.fridgeGlass, 0.10, ry + 0.03, 0.32);
      addDoorPart(box(0.08, 0.05, 0.012), M.fridgeGlass, 0.062, ry + 0.028, 0.072);
      addDoorPart(box(0.08, 0.05, 0.012), M.fridgeGlass, 0.062, ry + 0.028, 0.568);
    });
  }

  getFridgeDoorMeshes() {
    return this._fridgeDoorMeshes || [];
  }

  setFridgeOpen(open = true, instant = false) {
    this.fridgeOpen = Boolean(open);
    this._fridgeDoorTarget = this.fridgeOpen ? -1.745 : 0; // ~100° outward away from espresso/counter
    if (instant) {
      this._fridgeDoorAngle = this._fridgeDoorTarget;
      if (this._fridgeDoor) this._fridgeDoor.rotation.y = this._fridgeDoorAngle;
      const openFrac = this.fridgeOpen ? 1 : 0;
      if (this._fridgeLight) this._fridgeLight.intensity = openFrac * 1.05;
      if (this._fridgeLedMat) this._fridgeLedMat.emissiveIntensity = openFrac * 1.65;
      if (this._fridgeLinerMat) this._fridgeLinerMat.emissiveIntensity = openFrac * 0.14;
    }
    return this.fridgeOpen;
  }

  toggleFridge() {
    return this.setFridgeOpen(!this.fridgeOpen);
  }

  setFrontDoorOpen(open = true, instant = false) {
    this.frontDoorOpen = Boolean(open);
    this._frontDoorTarget = this.frontDoorOpen ? 1.42 : 0;
    if (instant) {
      this._frontDoorAngle = this._frontDoorTarget;
      if (this._frontDoorPivot) this._frontDoorPivot.rotation.y = this._frontDoorAngle;
    }
    if (this._stairPreviewGroup && (this.frontDoorOpen || this._frontDoorAngle > 0.01)) {
      this._stairPreviewGroup.visible = true;
    }
  }

  toggleFrontDoor() {
    this.setFrontDoorOpen(!this.frontDoorOpen);
    this._playWindowSound(this.frontDoorOpen);
    return this.frontDoorOpen;
  }

  update(dt = 0.016) {
    if (this._fridgeDoor) {
      const fk = Math.min(1, dt * 6.8);
      this._fridgeDoorAngle += (this._fridgeDoorTarget - this._fridgeDoorAngle) * fk;
      this._fridgeDoor.rotation.y = this._fridgeDoorAngle;
      const openFrac = Math.min(1, Math.abs(this._fridgeDoorAngle) / 0.9);
      if (this._fridgeLight) this._fridgeLight.intensity = openFrac * 1.05;
      if (this._fridgeLedMat) this._fridgeLedMat.emissiveIntensity = openFrac * 1.65;
      if (this._fridgeLinerMat) this._fridgeLinerMat.emissiveIntensity = openFrac * 0.14;
    }
    if (this._frontDoorPivot) {
      const k = Math.min(1, dt * 6.5);
      this._frontDoorAngle += (this._frontDoorTarget - this._frontDoorAngle) * k;
      this._frontDoorPivot.rotation.y = this._frontDoorAngle;
    }
    if (this._stairPreviewGroup) {
      const show = this._frontDoorAngle > 0.015 || this._frontDoorTarget > 0.015;
      this._stairPreviewGroup.visible = show;
      if (show && this._stairWinMat) {
        const hour = timeSystem.getNormalizedDayTime() * 24;
        const isNight = hour < 6 || hour >= 20.5;
        if (this._stairWinIsNight !== isNight) {
          this._stairWinIsNight = isNight;
          this._stairWinMat.emissiveIntensity = isNight ? 0.12 : 0.6;
          this._stairWinMat.color.set(isNight ? '#334155' : '#d8e6f6');
        }
      }
    }
    if (this._windowSash) {
      const k = Math.min(1, dt * 4.5);
      this._windowAngle += (this._windowTargetAngle - this._windowAngle) * k;
      this._windowSash.rotation.y = this._windowAngle;
    }
  }

  canMoveTo(x, z, radius = 0.34) {
    // Closed front door blocks exit
    if (!this.frontDoorOpen || this._frontDoorAngle < 0.65) {
      if (x + radius > -0.64 && x - radius < 0.34 && z + radius > 3.46 && z - radius < 3.8) {
        return false;
      }
    }

    // Smooth lateral clearance while walking through the open doorway
    const inDoorway = this.frontDoorOpen && x > -0.62 && x < 0.32 && z > 3.15;
    const r = inDoorway ? 0.2 : radius;

    for (const o of this.obstacles) {
      if (x + r > o.minX && x - r < o.maxX && z + r > o.minZ && z - r < o.maxZ) {
        return false;
      }
    }

    // Keep player inside the stairwell landing preview bounds until handoff triggers
    if (z > 3.72) {
      if (x < -1.1 || x > 0.8 || z > 5.05) return false;
    }
    return true;
  }

  _buildContactShadows() {
    // Grounded fake AO decals under key apartment furniture (1 shared texture/geo)
    const sg = this._group(0, 0, 0, 0, true);
    sg.name = 'apartment-contact-shadows';
    const decals = [
      // Bed + nightstand
      [1.72, 2.38, 0.56, -2.15, 0.009, -2.28],
      [0.64, 0.62, 0.52, -3.12, 0.009, -3.05],
      // Wardrobe + backpack
      [1.56, 0.92, 0.52, 2.7, 0.009, -2.9],
      [0.54, 0.44, 0.46, 1.78, 0.009, -2.82],
      // Desk + office chair + indoor plant
      [1.15, 2.02, 0.54, 2.75, 0.009, -1.15],
      [0.86, 0.86, 0.48, 1.85, 0.009, -1.15],
      [0.62, 0.62, 0.46, 1.2, 0.009, -3.05],
      // Kitchen counter, fridge, dining table + chairs, bins
      [1.92, 0.94, 0.56, 2.525, 0.011, 3.2],
      [0.88, 0.92, 0.54, 3.03, 0.011, 1.6],
      [1.22, 1.02, 0.52, 1.6, 0.011, 1.45],
      [0.64, 0.64, 0.44, 1.6, 0.011, 0.98],
      [0.64, 0.64, 0.44, 1.6, 0.011, 1.92],
      [1.05, 0.48, 0.44, 1.31, 0.011, 3.3],
      // Bathroom toilet + basket + vanity
      [0.72, 0.72, 0.44, -3.05, 0.011, 2.35],
      [0.52, 0.52, 0.42, -1.45, 0.011, 1.0],
      [0.82, 0.62, 0.46, -1.65, 0.011, 3.37]
    ];
    for (let i = 0; i < decals.length; i++) {
      const [w, d, op, x, y, z] = decals[i];
      sg.add(createContactShadowMesh(w, d, op, x, y, z));
    }
  }

  dispose() {
    this._disposed = true;
    const disposedMats = new Set();
    this.group.traverse((obj) => {
      safeDisposeGeo(obj.geometry);
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && !disposedMats.has(m)) {
            disposedMats.add(m);
            safeDisposeMat(m, false);
          }
        }
      }
    });
    Object.values(this._mats).forEach((m) => {
      if (m && !disposedMats.has(m)) {
        disposedMats.add(m);
        safeDisposeMat(m, false);
      }
    });
    this._textures.forEach((t) => safeDisposeTex(t));
    this._textures = [];
    this.scene.remove(this.group);
    this._windowBackdrop?.dispose?.();
  }
}
