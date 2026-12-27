import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

function makeTex(w, h, draw, sink, repX = 1, repY = 1) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repX > 1 || repY > 1) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
  }
  if (sink) sink.push(t);
  return t;
}

/**
 * True hollow, walkable 3D German low-floor city bus (Linie 42).
 * Local coords:
 *   Length X: [-5.2, +5.2] (front is +X)
 *   Width  Z: [-1.25, +1.25] (sidewalk/doors on +Z)
 *   Interior floor top: y = 0.34
 *   Interior ceiling:   y = 2.56
 *   Front door gap: localX [2.85, 4.15], localZ = +1.22
 *   Mid   door gap: localX [-0.85, 0.45], localZ = +1.22
 */
export class WalkableGermanBus {
  constructor({ destination = 'work', texturesSink = [] } = {}) {
    this.destination = destination;
    this._textures = texturesSink;

    this.group = new THREE.Group();
    this.group.name = 'walkable-german-bus-42';
    this.group.userData._newTree = true;

    this._wheels = [];
    this._straps = [];
    this._seats = [];
    this._stopLightMats = [];

    this._frontDoorOpen = 0;
    this._frontDoorTarget = 0;
    this._midDoorOpen = 0;
    this._midDoorTarget = 0;
    this._blinkAccum = 0;
    this._scanned = false;
    this._stopRequested = false;

    this._inspector = null;
    this._inspectorPhase = 0;

    this._buildMaterials();
    this._buildShell();
    this._buildDoors();
    this._buildDriverAndScanner();
    this._buildInteriorSeatsAndPoles();
    this._buildCeilingDisplay();
    this._buildWheelsAndLights();
    this._buildInspector();
  }

  _buildMaterials() {
    const seatTex = makeTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#1e3a8a';
      ctx.fillRect(0, 0, w, h);
      const cols = ['#38bdf8', '#facc15', '#ef4444', '#60a5fa'];
      for (let i = 0; i < 48; i++) {
        ctx.fillStyle = cols[i % cols.length];
        ctx.globalAlpha = 0.55;
        ctx.fillRect((i * 29) % w, (i * 47) % h, 9, 4);
        ctx.fillRect((i * 29 + 14) % w, (i * 47 + 8) % h, 4, 9);
      }
      ctx.globalAlpha = 1;
    }, this._textures, 2, 2);

    const floorTex = makeTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = i % 3 === 0 ? '#64748b' : '#1e293b';
        ctx.fillRect((i * 37) % w, (i * 53) % h, 3, 3);
      }
    }, this._textures, 12, 3);

    this._m = {
      yellow: new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.28, metalness: 0.24, envMapIntensity: 0.78 }),
      white: new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.42, metalness: 0.10, envMapIntensity: 0.45 }),
      interiorWall: new THREE.MeshStandardMaterial({ color: '#dce3ec', roughness: 0.65 }),
      dark: new THREE.MeshStandardMaterial({ color: '#2d3138', roughness: 0.48, metalness: 0.26, envMapIntensity: 0.42 }),
      tire: new THREE.MeshStandardMaterial({ color: '#1b1f26', roughness: 0.90, metalness: 0.04 }),
      metal: new THREE.MeshStandardMaterial({ color: '#cfd6df', roughness: 0.24, metalness: 0.78, envMapIntensity: 0.80 }),
      pole: new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.30, metalness: 0.28, envMapIntensity: 0.6 }),
      floor: new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.86 }),
      seat: new THREE.MeshStandardMaterial({ map: seatTex, roughness: 0.82 }),
      glass: new THREE.MeshStandardMaterial({
        color: '#bae6fd',
        transparent: true,
        opacity: 0.18,
        roughness: 0.08,
        metalness: 0.34,
        envMapIntensity: 0.88,
        depthWrite: false,
        side: THREE.DoubleSide
      }),
      ledStrip: new THREE.MeshStandardMaterial({
        color: '#fffbeb',
        emissive: '#fef3c7',
        emissiveIntensity: 1.35
      }),
      headLight: new THREE.MeshStandardMaterial({
        color: '#fffbeb',
        emissive: '#fef9c3',
        emissiveIntensity: 1.05
      }),
      tailLight: new THREE.MeshStandardMaterial({
        color: '#ef4444',
        emissive: '#dc2626',
        emissiveIntensity: 0.85
      }),
      blink: new THREE.MeshStandardMaterial({
        color: '#fb923c',
        emissive: '#f97316',
        emissiveIntensity: 0.12
      })
    };
  }

  _box(w, h, d, mat, x, y, z, parent = this.group) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  _buildShell() {
    const M = this._m;

    // Low-floor chassis deck (top surface y = 0.34)
    this._box(10.4, 0.26, 2.48, M.floor, 0, 0.21, 0);
    // Exterior dark skirt trim
    this._box(10.44, 0.22, 0.05, M.dark, 0, 0.24, -1.24);
    this._box(4.32, 0.22, 0.05, M.dark, -3.02, 0.24, 1.24);
    this._box(2.42, 0.22, 0.05, M.dark, 1.65, 0.24, 1.24);
    this._box(1.04, 0.22, 0.05, M.dark, 4.68, 0.24, 1.24);
    // Yellow glowing boarding step strips at both doors
    const stepMat = new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#facc15', emissiveIntensity: 0.45 });
    this._box(1.3, 0.04, 0.14, stepMat, 3.5, 0.33, 1.19);
    this._box(1.3, 0.04, 0.14, stepMat, -0.2, 0.33, 1.19);

    // Roof assembly (interior ceiling y = 2.56, exterior top y = 2.82)
    this._box(10.35, 0.12, 2.48, M.interiorWall, 0, 2.62, 0);
    const roofCap = new THREE.Mesh(new RoundedBoxGeometry(10.36, 0.24, 2.46, 3, 0.11), M.white);
    roofCap.position.set(0, 2.78, 0);
    this.group.add(roofCap);
    // Roof AC pod
    const acPod = new THREE.Mesh(new RoundedBoxGeometry(2.6, 0.24, 1.5, 3, 0.10), M.white);
    acPod.position.set(-0.8, 2.96, 0);
    this.group.add(acPod);

    // Interior ceiling LED strips + warm PointLights
    [-0.62, 0.62].forEach((lz) => {
      this._box(8.4, 0.025, 0.09, M.ledStrip, -0.2, 2.55, lz);
    });
    const cabLight1 = new THREE.PointLight('#fff8eb', 1.15, 7.5);
    cabLight1.position.set(1.8, 2.42, 0);
    const cabLight2 = new THREE.PointLight('#fff8eb', 1.05, 7.5);
    cabLight2.position.set(-2.4, 2.42, 0);
    this.group.add(cabLight1, cabLight2);

    // Rear wall (localX = -5.16)
    const rearLower = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.86, 2.48, 2, 0.06), M.yellow);
    rearLower.position.set(-5.16, 0.76, 0);
    this.group.add(rearLower);
    this._box(0.04, 0.84, 2.38, M.interiorWall, -5.12, 0.76, 0);
    const rearHeader = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.38, 2.46, 2, 0.07), M.yellow);
    rearHeader.position.set(-5.15, 2.42, 0);
    this.group.add(rearHeader);
    this._box(0.03, 1.06, 2.24, M.glass, -5.16, 1.7, 0);

    // Front wall & beveled aerodynamic nose (localX = +5.16)
    const frontLower = new THREE.Mesh(new RoundedBoxGeometry(0.20, 0.86, 2.46, 3, 0.08), M.yellow);
    frontLower.position.set(5.16, 0.76, 0);
    this.group.add(frontLower);
    const frontBumper = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.22, 2.48, 2, 0.06), M.dark);
    frontBumper.position.set(5.18, 0.32, 0);
    this.group.add(frontBumper);
    const frontHeader = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.56, 2.46, 3, 0.11), M.yellow);
    frontHeader.position.set(5.10, 2.58, 0);
    this.group.add(frontHeader);
    // Clear panoramic front windshield with rounded surround
    this._box(0.04, 1.24, 2.26, M.glass, 5.16, 1.74, 0);

    // Front exterior LED destination display with crisp dark bezel
    const destLabel = this.destination === 'work' ? '• TechNova IT' : '• Berufsschule';
    const frontLedTex = makeTex(512, 96, (ctx, w, h) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#2d3138';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, w - 6, h - 6);
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 48px monospace';
      ctx.textBaseline = 'middle';
      ctx.fillText('42', 20, 49);
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 36px sans-serif';
      ctx.fillText(destLabel, 96, 50);
    }, this._textures);
    const ledFront = new THREE.Mesh(
      new THREE.PlaneGeometry(1.94, 0.36),
      new THREE.MeshBasicMaterial({ map: frontLedTex })
    );
    ledFront.rotation.y = Math.PI / 2;
    ledFront.position.set(5.245, 2.59, 0);
    this.group.add(ledFront);

    // Side exterior LED number above middle section
    const sideLed = new THREE.Mesh(
      new THREE.PlaneGeometry(1.25, 0.24),
      new THREE.MeshBasicMaterial({ map: frontLedTex })
    );
    sideLed.position.set(1.65, 2.44, 1.265);
    this.group.add(sideLed);

    // EU License Plate
    const plateTex = makeTex(160, 40, (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(0, 0, 22, h);
      ctx.fillStyle = '#facc15';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('D', 11, 31);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 21px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('B · VG 420', 90, h / 2 + 1);
    }, this._textures);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.14), new THREE.MeshBasicMaterial({ map: plateTex }));
    plate.rotation.y = Math.PI / 2;
    plate.position.set(5.26, 0.56, 0);
    this.group.add(plate);

    // LEFT WALL (road side, localZ = -1.22): lower yellow exterior + light interior + upper beam + pillars + glass
    this._box(10.36, 0.82, 0.06, M.yellow, 0, 0.75, -1.23);
    this._box(10.28, 0.8, 0.04, M.interiorWall, 0, 0.75, -1.18);
    this._box(10.36, 0.12, 0.07, M.white, 0, 1.08, -1.24);
    this._box(10.36, 0.34, 0.08, M.yellow, 0, 2.42, -1.22);
    this._box(10.2, 1.12, 0.025, M.glass, 0, 1.71, -1.21);
    [-5.12, -3.4, -1.7, 0.0, 1.7, 3.4, 5.1].forEach((px) => {
      this._box(0.11, 1.16, 0.09, M.dark, px, 1.71, -1.22);
    });

    // RIGHT WALL (sidewalk/door side, localZ = +1.22): split cleanly around Front & Mid doors!
    this._box(10.36, 0.34, 0.08, M.yellow, 0, 2.42, 1.22);
    const addRightWallSeg = (x0, x1) => {
      const len = x1 - x0;
      const cx = (x0 + x1) / 2;
      this._box(len, 0.82, 0.06, M.yellow, cx, 0.75, 1.23);
      this._box(len - 0.04, 0.8, 0.04, M.interiorWall, cx, 0.75, 1.18);
      this._box(len, 0.12, 0.07, M.white, cx, 1.08, 1.24);
      this._box(len - 0.08, 1.12, 0.025, M.glass, cx, 1.71, 1.21);
    };
    addRightWallSeg(-5.18, -0.85); // Rear wall section
    addRightWallSeg(0.45, 2.85);   // Middle wall section
    addRightWallSeg(4.15, 5.18);   // Front corner section

    // Right wall pillars framing doors and windows
    [-5.12, -3.0, -0.85, 0.45, 1.65, 2.85, 4.15, 5.1].forEach((px) => {
      this._box(0.11, 1.94, 0.09, M.dark, px, 1.32, 1.22);
    });

    // Exterior side mirrors
    [-1.4, 1.4].forEach((mz) => {
      this._box(0.1, 0.06, 0.24, M.dark, 4.85, 2.15, mz * 0.92);
      const mir = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.5, 0.1, 2, 0.03), M.dark);
      mir.position.set(4.85, 2.06, mz);
      this.group.add(mir);
    });
  }

  _makeDoorLeaf(width) {
    const g = new THREE.Group();
    const M = this._m;
    // Frame + glass + yellow bottom kickplate
    this._box(width, 0.32, 0.05, M.yellow, 0, -0.78, 0, g);
    this._box(width, 0.06, 0.05, M.dark, 0, 0.92, 0, g);
    this._box(0.06, 1.9, 0.05, M.dark, -width / 2 + 0.03, 0, 0, g);
    this._box(0.06, 1.9, 0.05, M.dark, width / 2 - 0.03, 0, 0, g);
    this._box(width - 0.12, 1.48, 0.025, M.glass, 0, 0.12, 0, g);
    return g;
  }

  _buildDoors() {
    // Front door gap: [2.85, 4.15] -> center 3.50
    this._fDoorL = this._makeDoorLeaf(0.64);
    this._fDoorL.position.set(3.18, 1.3, 1.24);
    this._fDoorR = this._makeDoorLeaf(0.64);
    this._fDoorR.position.set(3.82, 1.3, 1.24);

    // Middle door gap: [-0.85, 0.45] -> center -0.20
    this._mDoorL = this._makeDoorLeaf(0.64);
    this._mDoorL.position.set(-0.52, 1.3, 1.24);
    this._mDoorR = this._makeDoorLeaf(0.64);
    this._mDoorR.position.set(0.12, 1.3, 1.24);

    this.group.add(this._fDoorL, this._fDoorR, this._mDoorL, this._mDoorR);
  }

  _buildDriverAndScanner() {
    const M = this._m;

    // Dashboard & steering column
    this._box(0.68, 0.72, 1.25, M.dark, 4.78, 0.72, -0.55);
    const dashGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.16),
      new THREE.MeshBasicMaterial({ color: '#38bdf8' })
    );
    dashGlow.rotation.y = -Math.PI / 2;
    dashGlow.rotation.x = -0.35;
    dashGlow.position.set(4.43, 1.06, -0.6);
    this.group.add(dashGlow);

    // Steering wheel
    this._steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.024, 6, 16), M.dark);
    this._steeringWheel.position.set(4.46, 1.15, -0.6);
    this._steeringWheel.rotation.y = Math.PI / 2;
    this._steeringWheel.rotation.x = 0.55;
    this.group.add(this._steeringWheel);

    // Glass partition behind driver
    this._box(0.04, 1.2, 0.92, M.glass, 3.62, 1.56, -0.74);
    this._box(0.06, 0.7, 0.94, M.dark, 3.62, 0.69, -0.74);

    // Seated Bus Driver (3D character)
    const driver = new THREE.Group();
    driver.position.set(4.06, 0.34, -0.6);
    const drvShirt = new THREE.MeshStandardMaterial({ color: '#1e3a8a', roughness: 0.8 });
    const drvSkin = new THREE.MeshStandardMaterial({ color: '#e6b89c', roughness: 0.75 });
    // Driver seat
    this._box(0.45, 0.45, 0.48, M.dark, -0.1, 0.25, 0, driver);
    this._box(0.12, 0.65, 0.48, M.dark, -0.28, 0.75, 0, driver);
    // Torso, arms, head & cap
    this._box(0.26, 0.52, 0.4, drvShirt, -0.05, 0.75, 0, driver);
    this._box(0.36, 0.1, 0.1, drvShirt, 0.16, 0.82, 0.2, driver);
    this._box(0.36, 0.1, 0.1, drvShirt, 0.16, 0.82, -0.2, driver);
    this._driverHead = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), drvSkin);
    this._driverHead.position.set(0, 1.15, 0);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.26), M.dark);
    cap.position.set(0.03, 1.26, 0);
    driver.add(this._driverHead, cap);
    this.group.add(driver);

    // 3D NFC Ticket Validator (Entwerter) right inside the front door!
    const scanPole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 2.22, 8), M.pole);
    scanPole.position.set(3.2, 1.45, 0.48);
    this.group.add(scanPole);

    const scannerGroup = new THREE.Group();
    scannerGroup.position.set(3.2, 1.38, 0.48);
    const housing = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.34, 0.18, 2, 0.03), M.yellow);
    scannerGroup.add(housing);

    this._scanCanvas = document.createElement('canvas');
    this._scanCanvas.width = 256;
    this._scanCanvas.height = 192;
    this._scanCtx = this._scanCanvas.getContext('2d');
    this._scanTex = new THREE.CanvasTexture(this._scanCanvas);
    this._scanTex.colorSpace = THREE.SRGBColorSpace;
    this._textures.push(this._scanTex);

    this._scanLedMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 1.8
    });
    const ledRing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.02), this._scanLedMat);
    ledRing.position.set(0, 0.12, 0.095);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.18, 0.18),
      new THREE.MeshBasicMaterial({ map: this._scanTex })
    );
    screen.position.set(0, -0.02, 0.095);
    scannerGroup.add(ledRing, screen);
    this.group.add(scannerGroup);

    this._drawScannerScreen(false);
  }

  _drawScannerScreen(ok) {
    const ctx = this._scanCtx;
    if (!ctx) return;
    ctx.fillStyle = ok ? '#052e16' : '#0f172a';
    ctx.fillRect(0, 0, 256, 192);
    ctx.strokeStyle = ok ? '#4ade80' : '#38bdf8';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 244, 180);
    ctx.fillStyle = ok ? '#4ade80' : '#7dd3fc';
    ctx.textAlign = 'center';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(ok ? '✓ GÜLTIG' : 'NFC / QR', 128, 72);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(ok ? 'Gute Fahrt!' : 'Ticket halten', 128, 128);
    this._scanTex.needsUpdate = true;

    if (this._scanLedMat) {
      this._scanLedMat.color.set(ok ? '#4ade80' : '#38bdf8');
      this._scanLedMat.emissive.set(ok ? '#22c55e' : '#0284c7');
    }
  }

  setTicketScanned(ok) {
    this._scanned = Boolean(ok);
    this._drawScannerScreen(this._scanned);
  }

  _addSeatedPassenger(x, z, coatCol, hairCol) {
    const g = new THREE.Group();
    g.position.set(x, 0.34, z);
    const coat = new THREE.MeshStandardMaterial({ color: coatCol, roughness: 0.85 });
    const pants = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.88 });
    const skin = new THREE.MeshStandardMaterial({ color: '#e3b28e', roughness: 0.76 });
    const hair = new THREE.MeshStandardMaterial({ color: hairCol, roughness: 0.85 });

    // Seated torso + thighs + shins + head
    this._box(0.24, 0.5, 0.36, coat, -0.05, 0.76, 0, g);
    this._box(0.38, 0.14, 0.3, pants, 0.14, 0.48, 0, g);
    this._box(0.14, 0.42, 0.28, pants, 0.28, 0.24, 0, g);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), skin);
    head.position.set(-0.02, 1.14, 0);
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.135, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
      hair
    );
    cap.position.set(-0.02, 1.16, 0);
    g.add(head, cap);
    this.group.add(g);
  }

  _buildInteriorSeatsAndPoles() {
    const M = this._m;

    const addSeat = (lx, lz, occupied = false, id = '') => {
      const sg = new THREE.Group();
      sg.position.set(lx, 0.34, lz);
      // Base pedestal
      this._box(0.36, 0.36, 0.34, M.dark, 0, 0.18, 0, sg);
      // Cushion (faces +X)
      const cush = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.1, 0.52, 2, 0.03), M.seat);
      cush.position.set(0.06, 0.4, 0);
      // Backrest (at -X side of seat)
      const back = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.64, 0.52, 2, 0.03), M.seat);
      back.position.set(-0.18, 0.74, 0);
      const backShell = new THREE.Mesh(new RoundedBoxGeometry(0.04, 0.66, 0.54, 2, 0.02), M.dark);
      backShell.position.set(-0.23, 0.74, 0);
      // Top yellow grab handle on backrest
      this._box(0.04, 0.04, 0.46, M.pole, -0.18, 1.09, 0, sg);
      sg.add(cush, back, backShell);
      this.group.add(sg);

      if (!occupied) {
        this._seats.push({ id, lx, lz });
      }
    };

    // Left row seats (road side, localZ = -0.86)
    addSeat(-4.2, -0.86, true);
    this._addSeatedPassenger(-4.2, -0.86, '#7f1d1d', '#2b1e16');
    addSeat(-3.1, -0.86, false, 'seat_L2');
    addSeat(-2.0, -0.86, false, 'seat_L3');
    addSeat(-0.9, -0.86, false, 'seat_L4');
    addSeat(0.2,  -0.86, true);
    this._addSeatedPassenger(0.2, -0.86, '#1f4d3a', '#8c6239');
    addSeat(1.3,  -0.86, false, 'seat_L6');
    addSeat(2.4,  -0.86, false, 'seat_L7');

    // Right row seats (sidewalk side, localZ = +0.86, leaving doors clear)
    addSeat(-4.2, 0.86, false, 'seat_R1');
    addSeat(-3.1, 0.86, true);
    this._addSeatedPassenger(-3.1, 0.86, '#334155', '#1f1916');
    addSeat(-2.0, 0.86, false, 'seat_R3');
    addSeat(1.1,  0.86, false, 'seat_R4');
    addSeat(2.1,  0.86, false, 'seat_R5');

    // Overhead horizontal yellow grab rails
    [-0.46, 0.46].forEach((rz) => {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 8.2, 8), M.pole);
      rail.rotation.z = Math.PI / 2;
      rail.position.set(-0.4, 2.22, rz);
      this.group.add(rail);
    });

    // Hanging overhead straps (sway dynamically with bus motion!)
    [-3.2, -1.6, 0.2, 1.8].forEach((sx, idx) => {
      const sp = new THREE.Group();
      sp.position.set(sx, 2.22, idx % 2 === 0 ? -0.46 : 0.46);
      this._box(0.02, 0.24, 0.03, M.dark, 0, -0.12, 0, sp);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 6, 12), M.pole);
      ring.position.y = -0.27;
      sp.add(ring);
      this._straps.push(sp);
      this.group.add(sp);
    });

    // Vertical yellow grab poles + Physical 3D Red STOP Buttons!
    const poleCoords = [
      [-3.5, -0.48], [-1.4, -0.48], [0.8, -0.48], [2.7, -0.48],
      [-2.5, 0.48], [0.7, 0.48], [2.6, 0.48]
    ];
    poleCoords.forEach(([px, pz], i) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 2.22, 8), M.pole);
      p.position.set(px, 1.45, pz);
      this.group.add(p);

      // Mount a physical 3D red STOP button box on 4 poles along the aisle
      if (i % 2 === 0) {
        const stopMat = new THREE.MeshStandardMaterial({
          color: '#dc2626',
          emissive: '#ef4444',
          emissiveIntensity: 0.45
        });
        this._stopLightMats.push(stopMat);
        const btnBox = new THREE.Mesh(new RoundedBoxGeometry(0.075, 0.16, 0.08, 2, 0.015), M.dark);
        btnBox.position.set(px, 1.38, pz);
        const redBtn = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.07, 0.055), stopMat);
        redBtn.position.set(px, 1.38, pz);
        this.group.add(btnBox, redBtn);
      }
    });
  }

  _buildCeilingDisplay() {
    this._dispCanvas = document.createElement('canvas');
    this._dispCanvas.width = 512;
    this._dispCanvas.height = 128;
    this._dispCtx = this._dispCanvas.getContext('2d');
    this._dispTex = new THREE.CanvasTexture(this._dispCanvas);
    this._dispTex.colorSpace = THREE.SRGBColorSpace;
    this._textures.push(this._dispTex);

    const box = this._box(0.14, 0.34, 1.38, this._m.dark, 3.05, 2.34, 0);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, 0.28),
      new THREE.MeshBasicMaterial({ map: this._dispTex })
    );
    face.rotation.y = -Math.PI / 2;
    face.position.set(2.97, 2.34, 0);
    this.group.add(box, face);

    const dest = this.destination === 'work' ? 'TechNova IT-Park' : 'Berufsschule IT';
    this.updateRouteDisplay('Lindenstraße (Einstieg)', dest, 0, false);
  }

  updateRouteDisplay(currentStop, nextStop, progress = 0, wagenHaelt = false) {
    const ctx = this._dispCtx;
    if (!ctx) return;
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 508, 124);

    // Line badge
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(14, 14, 62, 42);
    ctx.fillStyle = '#090d16';
    ctx.font = 'bold 30px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('42', 45, 36);

    // Next stop text
    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(`NÄCHSTER HALT:`, 90, 26);
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(nextStop, 90, 54);

    // Progress bar along bottom
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(14, 90, 325, 16);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(14, 90, Math.round(325 * Math.max(0.05, Math.min(1, progress))), 16);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '14px monospace';
    ctx.fillText(currentStop, 14, 78);

    // Iconic red "WAGEN HÄLT" indicator on right side
    ctx.fillStyle = wagenHaelt ? '#dc2626' : '#1e293b';
    ctx.fillRect(354, 16, 142, 94);
    ctx.strokeStyle = wagenHaelt ? '#fecaca' : '#334155';
    ctx.lineWidth = 3;
    ctx.strokeRect(354, 16, 142, 94);
    ctx.fillStyle = wagenHaelt ? '#ffffff' : '#475569';
    ctx.textAlign = 'center';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('WAGEN', 425, 48);
    ctx.fillText('HÄLT', 425, 82);

    this._dispTex.needsUpdate = true;

    this._stopRequested = wagenHaelt;
    this._stopLightMats.forEach((m) => {
      m.emissiveIntensity = wagenHaelt ? 2.4 : 0.45;
    });
  }

  _buildWheelsAndLights() {
    const M = this._m;

    // Flush-mounted headlights, taillights & blinkers
    [-0.86, 0.86].forEach((lz) => {
      this._box(0.04, 0.14, 0.40, M.headLight, 5.245, 0.72, lz);
      this._box(0.04, 0.30, 0.22, M.tailLight, -5.225, 0.96, lz);
      this._box(0.04, 0.10, 0.16, M.blink, 5.25, 0.90, lz * 1.12);
      this._box(0.04, 0.12, 0.16, M.blink, -5.23, 1.22, lz * 1.12);
    });

    const tireGeo = new THREE.CylinderGeometry(0.49, 0.49, 0.30, 20);
    const rimGeo = new THREE.CylinderGeometry(0.29, 0.29, 0.315, 14);
    const hubGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.33, 10);
    [[-3.25, 1.16], [-3.25, -1.16], [2.05, 1.16], [2.05, -1.16]].forEach(([wx, wz]) => {
      const wg = new THREE.Group();
      wg.position.set(wx, 0.49, wz);
      const tire = new THREE.Mesh(tireGeo, M.tire);
      tire.rotation.x = Math.PI / 2;
      const rim = new THREE.Mesh(rimGeo, M.metal);
      rim.rotation.x = Math.PI / 2;
      const hub = new THREE.Mesh(hubGeo, M.dark);
      hub.rotation.x = Math.PI / 2;
      wg.add(tire, rim, hub);
      this._wheels.push(wg);
      this.group.add(wg);
    });
  }

  _buildInspector() {
    // 3D Ticket Inspector (Kontrolleur) who walks down the aisle mid-ride!
    const g = new THREE.Group();
    g.visible = false;
    g.position.set(3.4, 0.34, 0);

    const vest = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.75 });
    const badge = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.7 });
    const pants = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 });
    const skin = new THREE.MeshStandardMaterial({ color: '#e6b89c', roughness: 0.75 });

    this._box(0.22, 0.56, 0.36, vest, 0, 1.04, 0, g);
    this._box(0.03, 0.1, 0.14, badge, -0.12, 1.15, 0.08, g);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), skin);
    head.position.y = 1.46;
    g.add(head);

    // Legs & arms
    const legL = new THREE.Group();
    legL.position.set(0, 0.76, -0.1);
    this._box(0.13, 0.68, 0.13, pants, 0, -0.34, 0, legL);
    const legR = new THREE.Group();
    legR.position.set(0, 0.76, 0.1);
    this._box(0.13, 0.68, 0.13, pants, 0, -0.34, 0, legR);

    // Right arm holding handheld NFC reader
    const armR = new THREE.Group();
    armR.position.set(0, 1.24, 0.22);
    this._box(0.1, 0.42, 0.1, vest, 0, -0.18, 0, armR);
    this._box(0.14, 0.06, 0.09, badge, -0.1, -0.34, 0, armR);

    g.add(legL, legR, armR);
    this.group.add(g);
    this._inspector = { group: g, legL, legR, armR, x: 3.4, active: false, state: 'idle' };
  }

  startInspectorWalk(targetSeatLx) {
    if (!this._inspector) return;
    this._inspector.x = 3.2;
    this._inspector.targetX = targetSeatLx + 0.35;
    this._inspector.state = 'approaching';
    this._inspector.group.position.set(3.2, 0.34, 0);
    this._inspector.group.rotation.y = 0; // facing -X down aisle
    this._inspector.group.visible = true;
  }

  finishInspectorWalk() {
    if (!this._inspector) return;
    this._inspector.state = 'leaving';
  }

  getInspectorState() {
    return this._inspector ? this._inspector.state : 'idle';
  }

  setDoors(frontOpen, midOpen = false) {
    this._frontDoorTarget = frontOpen ? 1 : 0;
    this._midDoorTarget = midOpen ? 1 : 0;
  }

  isFrontDoorPassable() {
    return this._frontDoorOpen > 0.55;
  }

  isMidDoorPassable() {
    return this._midDoorOpen > 0.55;
  }

  getAvailableSeats() {
    return this._seats;
  }

  /**
   * Checks whether world position (x, z) is allowed with respect to the hollow bus.
   * Allows walking smoothly through open doors into the aisle, while blocking closed doors & walls!
   */
  canMoveAt(x, z, r = 0.26) {
    const lx = x - this.group.position.x;
    const lz = z - this.group.position.z;

    // Completely outside bus bounding box -> free!
    if (lx < -5.3 - r || lx > 5.3 + r || lz < -1.32 - r || lz > 1.32 + r) {
      return true;
    }

    // Inside interior walkable aisle
    if (lx >= -4.45 + r && lx <= 3.72 - r && lz >= -0.48 + r && lz <= 0.48 - r) {
      return true;
    }

    // Passing through open Front Door corridor
    if (this.isFrontDoorPassable() && lx >= 2.86 + r && lx <= 4.14 - r && lz >= 0.15 && lz <= 1.35 + r) {
      return true;
    }

    // Passing through open Middle Door corridor
    if (this.isMidDoorPassable() && lx >= -0.84 + r && lx <= 0.44 - r && lz >= 0.15 && lz <= 1.35 + r) {
      return true;
    }

    return false;
  }

  isPointInsideBus(x, z) {
    const lx = x - this.group.position.x;
    const lz = z - this.group.position.z;
    return lx > -5.1 && lx < 5.0 && lz > -1.2 && lz < 1.2;
  }

  getWorldBox() {
    const bx = this.group.position.x;
    const bz = this.group.position.z;
    return { minX: bx - 5.35, maxX: bx + 5.35, minZ: bz - 1.4, maxZ: bz + 1.4 };
  }

  update(deltaX, dt, { braking = false, hazards = false, night = 0, speed = 0, playerSeatLz = 0 } = {}) {
    // Rotate wheels
    if (Math.abs(deltaX) > 0.0001) {
      const ang = deltaX / 0.49;
      for (const w of this._wheels) w.rotation.z -= ang;
    }

    // Smooth hydraulic door sliding
    const dk = Math.min(1, dt * 6.5);
    this._frontDoorOpen += (this._frontDoorTarget - this._frontDoorOpen) * dk;
    this._midDoorOpen += (this._midDoorTarget - this._midDoorOpen) * dk;

    this._fDoorL.position.x = 3.18 - this._frontDoorOpen * 0.56;
    this._fDoorL.position.z = 1.24 + this._frontDoorOpen * 0.09;
    this._fDoorR.position.x = 3.82 + this._frontDoorOpen * 0.56;
    this._fDoorR.position.z = 1.24 + this._frontDoorOpen * 0.09;

    this._mDoorL.position.x = -0.52 - this._midDoorOpen * 0.56;
    this._mDoorL.position.z = 1.24 + this._midDoorOpen * 0.09;
    this._mDoorR.position.x = 0.12 + this._midDoorOpen * 0.56;
    this._mDoorR.position.z = 1.24 + this._midDoorOpen * 0.09;

    // Exterior lights & hazards
    this._m.headLight.emissiveIntensity = 0.8 + night * 1.4;
    this._m.tailLight.emissiveIntensity = braking ? 2.5 : 0.7 + night * 0.9;
    if (hazards) {
      this._blinkAccum += dt;
      this._m.blink.emissiveIntensity = Math.floor(this._blinkAccum * 2.6) % 2 === 0 ? 2.5 : 0.1;
    } else {
      this._m.blink.emissiveIntensity = 0.1;
    }

    // Subtle steering wheel & swaying straps during bus movement
    const t = performance.now() * 0.001;
    const motionFactor = Math.min(1, Math.abs(speed) / 8);
    if (this._steeringWheel) {
      this._steeringWheel.rotation.z = Math.sin(t * 1.4) * 0.15 * motionFactor;
    }
    this._straps.forEach((sp, i) => {
      const sway = Math.sin(t * 3.1 + i) * (0.04 + 0.18 * motionFactor);
      sp.rotation.z = sway + (braking ? 0.22 : 0);
      sp.rotation.x = Math.cos(t * 2.2 + i) * 0.06 * motionFactor;
    });

    // Update 3D Ticket Inspector walking along aisle
    if (this._inspector && this._inspector.group.visible) {
      const ins = this._inspector;
      if (ins.state === 'approaching') {
        const diff = ins.targetX - ins.x;
        if (Math.abs(diff) < 0.15) {
          ins.state = 'waiting';
          ins.legL.rotation.z = 0;
          ins.legR.rotation.z = 0;
          // Turn politely toward the player's seat side
          ins.group.rotation.y = playerSeatLz > 0 ? Math.PI / 2 : -Math.PI / 2;
        } else {
          ins.x += Math.sign(diff) * 1.15 * dt;
          ins.group.position.x = ins.x;
          this._inspectorPhase += dt * 7.5;
          const sw = Math.sin(this._inspectorPhase) * 0.45;
          ins.legL.rotation.z = sw;
          ins.legR.rotation.z = -sw;
        }
      } else if (ins.state === 'leaving') {
        ins.group.rotation.y = 0;
        ins.x -= 1.25 * dt;
        ins.group.position.x = ins.x;
        this._inspectorPhase += dt * 7.5;
        const sw = Math.sin(this._inspectorPhase) * 0.45;
        ins.legL.rotation.z = sw;
        ins.legR.rotation.z = -sw;
        if (ins.x < -4.2) {
          ins.state = 'done';
          ins.group.visible = false;
        }
      }
    }
  }

  dispose() {
    const geos = new Set();
    const mats = new Set(Object.values(this._m));
    this.group.traverse((o) => {
      if (o.geometry) geos.add(o.geometry);
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach((m) => mats.add(m));
        else mats.add(o.material);
      }
    });
    geos.forEach((g) => {
      if (g && !g.userData?._sharedCache && typeof g.dispose === 'function') g.dispose();
    });
    mats.forEach((m) => {
      if (m && !m.userData?._sharedCache && typeof m.dispose === 'function') m.dispose();
    });
    if (this.group.parent) this.group.parent.remove(this.group);
  }
}
