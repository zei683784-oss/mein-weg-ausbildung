import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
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
    this.scene.background = new THREE.Color('#cfd8e3');

    this.camera = new THREE.PerspectiveCamera(
      52,
      window.innerWidth / window.innerHeight,
      0.1,
      60
    );

    // Orbit camera state (kept safely inside the room)
    this._camTarget = new THREE.Vector3(0, 1.05, -0.2);
    this._camAngle = Math.PI * 0.22;
    this._camPitch = 0.26;
    this._camDistance = 3.2;
    this._isDragging = false;
    this._lastPointer = { x: 0, y: 0 };

    this._textures = [];
    this._lighting = new LightingRig(this.scene);
    this._character = null;

    this._setupWarmWindowLight();
    this._buildRoom();
    this._spawnCharacter();
    this._updateCamera();
    this._lighting.updateByTime(timeSystem.getNormalizedDayTime());

    this._bindEvents();
  }

  _setupWarmWindowLight() {
    // Soft warm sunlight streaming through the back window
    this._sunLight = new THREE.DirectionalLight('#fff2d6', 1.35);
    this._sunLight.position.set(1.2, 3.2, -5.2);
    this._sunLight.target.position.set(-0.2, 0.2, 0.8);
    this._sunLight.castShadow = true;
    this._sunLight.shadow.mapSize.set(1024, 1024);
    this._sunLight.shadow.camera.near = 0.5;
    this._sunLight.shadow.camera.far = 14;
    this._sunLight.shadow.camera.left = -3.5;
    this._sunLight.shadow.camera.right = 3.5;
    this._sunLight.shadow.camera.top = 3.5;
    this._sunLight.shadow.camera.bottom = -3.5;
    this._sunLight.shadow.bias = -0.0008;
    this.scene.add(this._sunLight);
    this.scene.add(this._sunLight.target);

    // Subtle warm bounce light inside the room
    const fillLight = new THREE.HemisphereLight('#fffaf0', '#b89f82', 0.55);
    this.scene.add(fillLight);
  }

  _createStreetBackdropTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    // Sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, 320);
    sky.addColorStop(0, '#93c5fd');
    sky.addColorStop(1, '#e0f2fe');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 512, 512);

    // German Altbau style buildings
    const buildings = [
      { x: 0, w: 130, h: 280, color: '#e6ccb2', roof: '#9c4221' },
      { x: 130, w: 140, h: 310, color: '#f3d5b5', roof: '#7f1d1d' },
      { x: 270, w: 120, h: 270, color: '#d6ccc2', roof: '#57534e' },
      { x: 390, w: 122, h: 295, color: '#e9d8a6', roof: '#9a3412' }
    ];

    buildings.forEach((b) => {
      const topY = 512 - b.h;
      ctx.fillStyle = b.color;
      ctx.fillRect(b.x, topY, b.w, b.h);

      // Sloped roof strip
      ctx.fillStyle = b.roof;
      ctx.fillRect(b.x, topY - 26, b.w, 26);

      // Windows
      ctx.fillStyle = '#f8fafc';
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 3; col++) {
          const wx = b.x + 14 + col * 38;
          const wy = topY + 24 + row * 56;
          ctx.fillRect(wx, wy, 24, 34);
          ctx.fillStyle = '#64748b';
          ctx.fillRect(wx + 3, wy + 3, 18, 28);
          ctx.fillStyle = '#f8fafc';
        }
      }
    });

    // Green tree tops in foreground
    ctx.fillStyle = '#65a30d';
    ctx.beginPath();
    ctx.arc(85, 450, 70, 0, Math.PI * 2);
    ctx.arc(430, 460, 65, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this._textures.push(tex);
    return tex;
  }

  _createCodeScreenTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 42, 160);
    ctx.fillRect(0, 0, 256, 16);

    const colors = ['#38bdf8', '#a78bfa', '#34d399', '#fbbf24', '#e2e8f0'];
    for (let i = 0; i < 11; i++) {
      ctx.fillStyle = colors[i % colors.length];
      const indent = (i % 3) * 14;
      const w = 50 + ((i * 37) % 110);
      ctx.fillRect(54 + indent, 26 + i * 11, w, 5);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this._textures.push(tex);
    return tex;
  }

  _createPosterTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 340;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 256, 340);
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(16, 16, 224, 180);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(128, 106, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('AUSBILDUNG', 128, 250);
    ctx.font = '18px sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('FACHINFORMATIKER', 128, 285);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this._textures.push(tex);
    return tex;
  }

  _buildRoom() {
    // Textures
    const woodFloorTex = createWoodTexture('#c49a6c', '#9c7248', 4, 4);
    const oakWoodTex = createWoodTexture('#b08354', '#875f36', 2, 2);
    const wallTex = createPlasterTexture('#ebe6dc', 2, 2);
    const beddingTex = createFabricTexture('#d6d3cb', '#c5c1b8', 3, 3);
    const rugTex = createFabricTexture('#475569', '#334155', 4, 4);
    const codeTex = this._createCodeScreenTexture();
    const streetTex = this._createStreetBackdropTexture();
    const posterTex = this._createPosterTexture();
    this._textures.push(woodFloorTex, oakWoodTex, wallTex, beddingTex, rugTex);

    // Materials (reused for 60 FPS)
    const floorMat = new THREE.MeshStandardMaterial({ map: woodFloorTex, roughness: 0.68, metalness: 0.02 });
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.92 });
    const ceilingMat = new THREE.MeshStandardMaterial({ color: '#f5f2eb', roughness: 0.95 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.55 });
    const oakMat = new THREE.MeshStandardMaterial({ map: oakWoodTex, roughness: 0.62 });
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.38, metalness: 0.55 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.25, metalness: 0.75 });
    const beddingMat = new THREE.MeshStandardMaterial({ map: beddingTex, roughness: 0.88 });
    const sheetMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.9 });
    const rugMat = new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95 });
    const screenMat = new THREE.MeshStandardMaterial({
      map: codeTex,
      emissive: '#38bdf8',
      emissiveMap: codeTex,
      emissiveIntensity: 0.45,
      roughness: 0.2
    });

    const W = 4.8; // room width
    const D = 4.8; // room depth
    const H = 2.8; // room height

    // --- Floor & Ceiling ---
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, D), ceilingMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = H;
    this.scene.add(ceiling);

    // Ceiling lamp
    const ceilingLamp = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.06, 20),
      new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff7ed', emissiveIntensity: 0.35 })
    );
    ceilingLamp.position.set(0, H - 0.03, 0);
    this.scene.add(ceilingLamp);

    // --- 4 Enclosed Walls (with REAL window cutout on Back Wall) ---
    // Left Wall
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, H, D), wallMat);
    leftWall.position.set(-W / 2, H / 2, 0);
    leftWall.receiveShadow = true;
    this.scene.add(leftWall);

    // Right Wall
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, H, D), wallMat);
    rightWall.position.set(W / 2, H / 2, 0);
    rightWall.receiveShadow = true;
    this.scene.add(rightWall);

    // Front Wall (with Door)
    const frontWall = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.12), wallMat);
    frontWall.position.set(0, H / 2, D / 2);
    frontWall.receiveShadow = true;
    this.scene.add(frontWall);

    // Room Door on Front Wall
    const door = new THREE.Mesh(new RoundedBoxGeometry(0.92, 2.1, 0.06, 2, 0.015), oakMat);
    door.position.set(1.2, 1.05, D / 2 - 0.07);
    this.scene.add(door);
    const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 0.06), chromeMat);
    doorHandle.position.set(0.84, 1.02, D / 2 - 0.12);
    this.scene.add(doorHandle);

    // Back Wall built from 4 segments around the window opening (x: -0.75 to 0.75, y: 1.05 to 2.35)
    const backZ = -D / 2;
    const backLeft = new THREE.Mesh(new THREE.BoxGeometry(1.65, H, 0.14), wallMat);
    backLeft.position.set(-1.575, H / 2, backZ);
    backLeft.receiveShadow = true;
    this.scene.add(backLeft);

    const backRight = new THREE.Mesh(new THREE.BoxGeometry(1.65, H, 0.14), wallMat);
    backRight.position.set(1.575, H / 2, backZ);
    backRight.receiveShadow = true;
    this.scene.add(backRight);

    const backBottom = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.05, 0.14), wallMat);
    backBottom.position.set(0, 0.525, backZ);
    backBottom.receiveShadow = true;
    this.scene.add(backBottom);

    const backTop = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 0.14), wallMat);
    backTop.position.set(0, 2.575, backZ);
    backTop.receiveShadow = true;
    this.scene.add(backTop);

    // Window Frame, Sill, Mullion & Glass
    const winGroup = new THREE.Group();
    winGroup.position.set(0, 1.7, backZ);
    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.07, 0.18), trimMat);
    frameTop.position.y = 0.65;
    const frameBot = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.06, 0.26), trimMat); // Window sill
    frameBot.position.set(0, -0.65, 0.05);
    const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.32, 0.18), trimMat);
    frameL.position.x = -0.75;
    const frameR = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.32, 0.18), trimMat);
    frameR.position.x = 0.75;
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.26, 0.08), trimMat);
    winGroup.add(frameTop, frameBot, frameL, frameR, mullion);

    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(1.44, 1.24),
      new THREE.MeshStandardMaterial({
        color: '#e0f2fe',
        transparent: true,
        opacity: 0.18,
        roughness: 0.05
      })
    );
    winGroup.add(glass);
    this.scene.add(winGroup);

    // German Street Backdrop outside the window
    const streetBackdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(5.5, 4.2),
      new THREE.MeshBasicMaterial({ map: streetTex })
    );
    streetBackdrop.position.set(0, 1.8, backZ - 2.6);
    this.scene.add(streetBackdrop);

    // Skirting boards (baseboards)
    const skirtBack = new THREE.Mesh(new THREE.BoxGeometry(W, 0.09, 0.03), trimMat);
    skirtBack.position.set(0, 0.045, backZ + 0.08);
    const skirtLeft = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, D), trimMat);
    skirtLeft.position.set(-W / 2 + 0.07, 0.045, 0);
    const skirtRight = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, D), trimMat);
    skirtRight.position.set(W / 2 - 0.07, 0.045, 0);
    this.scene.add(skirtBack, skirtLeft, skirtRight);

    // Radiator under the window
    const radGroup = new THREE.Group();
    radGroup.position.set(0, 0.45, backZ + 0.14);
    for (let i = -5; i <= 5; i++) {
      const fin = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.56, 0.1, 2, 0.015), trimMat);
      fin.position.x = i * 0.085;
      fin.castShadow = true;
      radGroup.add(fin);
    }
    this.scene.add(radGroup);

    // --- Rug ---
    const rug = new THREE.Mesh(new RoundedBoxGeometry(2.1, 0.025, 1.5, 2, 0.01), rugMat);
    rug.position.set(0.1, 0.012, 0.25);
    rug.receiveShadow = true;
    this.scene.add(rug);

    // --- Single Bed (Left side) ---
    const bedGroup = new THREE.Group();
    bedGroup.position.set(-1.62, 0, -0.85);

    const bedFrame = new THREE.Mesh(new RoundedBoxGeometry(1.18, 0.24, 2.08, 3, 0.03), oakMat);
    bedFrame.position.y = 0.22;
    bedFrame.castShadow = true;
    bedFrame.receiveShadow = true;
    bedGroup.add(bedFrame);

    // Bed legs
    const bedLegGeo = new THREE.CylinderGeometry(0.035, 0.03, 0.12, 10);
    [[-0.52, -0.96], [0.52, -0.96], [-0.52, 0.96], [0.52, 0.96]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(bedLegGeo, oakMat);
      leg.position.set(lx, 0.06, lz);
      bedGroup.add(leg);
    });

    // Headboard
    const headboard = new THREE.Mesh(new RoundedBoxGeometry(1.18, 0.88, 0.08, 3, 0.025), oakMat);
    headboard.position.set(0, 0.54, -1.0);
    headboard.castShadow = true;
    bedGroup.add(headboard);

    // Mattress & Blanket
    const mattress = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.2, 1.98, 4, 0.05), sheetMat);
    mattress.position.set(0, 0.41, 0.02);
    mattress.castShadow = true;
    mattress.receiveShadow = true;
    bedGroup.add(mattress);

    const blanket = new THREE.Mesh(new RoundedBoxGeometry(1.14, 0.14, 1.38, 4, 0.06), beddingMat);
    blanket.position.set(0, 0.48, 0.34);
    blanket.castShadow = true;
    blanket.receiveShadow = true;
    bedGroup.add(blanket);

    const pillow = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.14, 0.42, 4, 0.06), sheetMat);
    pillow.position.set(0, 0.56, -0.72);
    pillow.rotation.x = 0.14;
    pillow.castShadow = true;
    bedGroup.add(pillow);

    this.scene.add(bedGroup);

    // Bedside table (back-left corner)
    const nightstand = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.52, 0.42, 3, 0.02), oakMat);
    nightstand.position.set(-2.05, 0.26, -2.1);
    nightstand.castShadow = true;
    nightstand.receiveShadow = true;
    this.scene.add(nightstand);

    // Poster on Left Wall
    const poster = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.9),
      new THREE.MeshStandardMaterial({ map: posterTex, roughness: 0.7 })
    );
    poster.rotation.y = Math.PI / 2;
    poster.position.set(-W / 2 + 0.07, 1.65, -0.4);
    this.scene.add(poster);

    // --- Wardrobe (Back-Right) ---
    const wardrobeGroup = new THREE.Group();
    wardrobeGroup.position.set(1.75, 0, -1.98);
    const wBody = new THREE.Mesh(new RoundedBoxGeometry(1.05, 2.05, 0.6, 3, 0.02), oakMat);
    wBody.position.y = 1.025;
    wBody.castShadow = true;
    wBody.receiveShadow = true;
    wardrobeGroup.add(wBody);

    // Wardrobe handles
    [-0.06, 0.06].forEach((hx) => {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.22, 0.04), darkMetalMat);
      handle.position.set(hx, 1.08, 0.31);
      wardrobeGroup.add(handle);
    });
    this.scene.add(wardrobeGroup);

    // --- IT Study Desk (Right Wall) ---
    const deskGroup = new THREE.Group();
    deskGroup.position.set(1.88, 0, -0.35);
    deskGroup.rotation.y = -Math.PI / 2;

    const deskTop = new THREE.Mesh(new RoundedBoxGeometry(1.55, 0.06, 0.74, 3, 0.02), oakMat);
    deskTop.position.y = 0.75;
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    deskGroup.add(deskTop);

    // Drawer unit on right side of desk
    const drawers = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.72, 0.66, 2, 0.02), oakMat);
    drawers.position.set(0.52, 0.36, 0);
    drawers.castShadow = true;
    deskGroup.add(drawers);

    // Left legs
    const legGeo = new THREE.BoxGeometry(0.05, 0.72, 0.05);
    [[-0.7, -0.3], [-0.7, 0.3]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, darkMetalMat);
      leg.position.set(lx, 0.36, lz);
      leg.castShadow = true;
      deskGroup.add(leg);
    });

    // Monitor
    const monitor = new THREE.Mesh(new RoundedBoxGeometry(0.64, 0.38, 0.035, 2, 0.01), darkMetalMat);
    monitor.position.set(0.18, 1.08, -0.18);
    monitor.castShadow = true;
    deskGroup.add(monitor);
    const monScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.59, 0.33), screenMat);
    monScreen.position.set(0.18, 1.08, -0.16);
    deskGroup.add(monScreen);
    const monStand = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.14, 0.06), darkMetalMat);
    monStand.position.set(0.18, 0.85, -0.18);
    deskGroup.add(monStand);

    // Laptop
    const lapBase = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.018, 0.25, 2, 0.006), chromeMat);
    lapBase.position.set(-0.36, 0.79, -0.02);
    lapBase.rotation.y = 0.25;
    deskGroup.add(lapBase);
    const lapLid = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.23, 0.014, 2, 0.005), darkMetalMat);
    lapLid.position.set(-0.39, 0.9, -0.13);
    lapLid.rotation.y = 0.25;
    lapLid.rotation.x = -0.22;
    deskGroup.add(lapLid);
    const lapScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.2), screenMat);
    lapScreen.position.set(-0.385, 0.9, -0.12);
    lapScreen.rotation.y = 0.25;
    lapScreen.rotation.x = -0.22;
    deskGroup.add(lapScreen);

    // Keyboard & Mouse
    const keyboard = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.018, 0.13, 2, 0.006), darkMetalMat);
    keyboard.position.set(0.18, 0.79, 0.08);
    deskGroup.add(keyboard);
    const mouse = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.024, 0.1, 3, 0.01), darkMetalMat);
    mouse.position.set(0.46, 0.79, 0.08);
    deskGroup.add(mouse);

    // Coffee Mug
    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.036, 0.09, 14),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.3 })
    );
    mug.position.set(-0.08, 0.825, 0.14);
    deskGroup.add(mug);

    // Desk Lamp
    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.02, 14), darkMetalMat);
    lampBase.position.set(-0.62, 0.79, -0.2);
    const lampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 8), darkMetalMat);
    lampArm.position.set(-0.62, 0.96, -0.2);
    lampArm.rotation.z = -0.2;
    const lampHead = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.12, 14), darkMetalMat);
    lampHead.position.set(-0.55, 1.12, -0.2);
    lampHead.rotation.z = 0.5;
    deskGroup.add(lampBase, lampArm, lampHead);

    this.scene.add(deskGroup);

    // Wall Shelf with Books above Desk
    const shelf = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.04, 0.9, 2, 0.01), oakMat);
    shelf.scale.x = 4;
    shelf.position.set(W / 2 - 0.18, 1.68, -0.35);
    shelf.castShadow = true;
    this.scene.add(shelf);

    const bookColors = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#6366f1'];
    bookColors.forEach((col, i) => {
      const book = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.22 + (i % 2) * 0.04, 0.045),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.75 })
      );
      book.position.set(W / 2 - 0.18, 1.82, -0.62 + i * 0.06);
      this.scene.add(book);
    });

    // --- Office Chair ---
    const chairGroup = new THREE.Group();
    chairGroup.position.set(1.15, 0, -0.35);
    chairGroup.rotation.y = Math.PI * 0.65;

    const chairBase = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.04, 5), darkMetalMat);
    chairBase.position.y = 0.06;
    const chairPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.38, 10), chromeMat);
    chairPole.position.y = 0.25;
    const chairSeat = new THREE.Mesh(new RoundedBoxGeometry(0.48, 0.08, 0.46, 3, 0.03), darkMetalMat);
        chairSeat.position.y = 0.46;
    chairSeat.castShadow = true;
    const chairBack = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.52, 0.07, 3, 0.03), darkMetalMat);
    chairBack.position.set(0, 0.76, -0.2);
    chairBack.castShadow = true;
    chairGroup.add(chairBase, chairPole, chairSeat, chairBack);
    this.scene.add(chairGroup);

    // --- Backpack next to desk ---
    const backpack = new THREE.Mesh(
      new RoundedBoxGeometry(0.3, 0.42, 0.2, 4, 0.06),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85 })
    );
    backpack.position.set(1.92, 0.21, 0.75);
    backpack.rotation.y = -0.3;
    backpack.castShadow = true;
    this.scene.add(backpack);
  }

  _spawnCharacter() {
    if (this._character) {
      this.scene.remove(this._character);
    }
    const appearance = gameState.state.player?.appearance || {};
    this._character = buildCharacter(appearance);
    this._character.position.set(0.05, 0, 0.25);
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
      this._camPitch = Math.max(0.08, Math.min(0.65, this._camPitch + dy * 0.005));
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
    let x = this._camTarget.x + Math.sin(this._camAngle) * Math.cos(this._camPitch) * this._camDistance;
    let y = this._camTarget.y + Math.sin(this._camPitch) * this._camDistance;
    let z = this._camTarget.z + Math.cos(this._camAngle) * Math.cos(this._camPitch) * this._camDistance;

    // Keep camera strictly inside the 4 walls & below ceiling (no wall clipping)
    x = Math.max(-2.15, Math.min(2.15, x));
    y = Math.max(0.45, Math.min(2.55, y));
    z = Math.max(-2.15, Math.min(2.15, z));

    this.camera.position.set(x, y, z);
    this.camera.lookAt(this._camTarget);
  }

  onResize(width, height) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  update(dt) {
    timeSystem.update(dt);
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
