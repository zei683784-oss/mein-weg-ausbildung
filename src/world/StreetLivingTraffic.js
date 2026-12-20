import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const PLATES = [
  'WÜ · IT 420',
  'B · AZ 2026',
  'M · DE 108',
  'HH · SB 77',
  'F · TN 904',
  'K · VW 315',
  'N · DH 552',
  'S · MB 630'
];

function makeCanvasTex(w, h, draw, sink) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (sink) sink.push(t);
  return t;
}

function makePlateTex(code, sink) {
  return makeCanvasTex(160, 40, (ctx, w, h) => {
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
    ctx.fillText(code, 90, h / 2 + 1);
  }, sink);
}

/* ==================================================================== */
/*  Upgraded German City Bus 42 Rig (Driver + Blinkers + Brake Lights)  */
/* ==================================================================== */

export function createUpgradedBus42({ destination = 'school', texturesSink = [] } = {}) {
  const group = new THREE.Group();
  group.userData._newTree = true;

  const yellowMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.34, metalness: 0.16 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45, metalness: 0.08 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.48, metalness: 0.25 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.12, metalness: 0.42, transparent: true, opacity: 0.82 });
  const frontGlassMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.1, metalness: 0.35, transparent: true, opacity: 0.52 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.28, metalness: 0.65 });

  const headMat = new THREE.MeshStandardMaterial({ color: '#fffbeb', emissive: '#fef9c3', emissiveIntensity: 1.6 });
  const tailMat = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 1.1 });
  const blinkMat = new THREE.MeshStandardMaterial({ color: '#fb923c', emissive: '#f97316', emissiveIntensity: 0.15 });

  // Lower skirt & yellow body
  const skirt = new THREE.Mesh(new RoundedBoxGeometry(9.8, 0.46, 2.38, 2, 0.06), darkMat);
  skirt.position.set(0, 0.56, 0);
  const lower = new THREE.Mesh(new RoundedBoxGeometry(9.9, 1.08, 2.42, 3, 0.12), yellowMat);
  lower.position.set(0, 1.26, 0);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(9.94, 0.14, 2.45), whiteMat);
  stripe.position.set(0, 1.5, 0);
  const roof = new THREE.Mesh(new RoundedBoxGeometry(9.35, 0.62, 2.34, 3, 0.14), whiteMat);
  roof.position.set(-0.22, 2.68, 0);
  const visor = new THREE.Mesh(new RoundedBoxGeometry(1.15, 0.54, 2.28, 3, 0.12), yellowMat);
  visor.position.set(4.32, 2.6, 0);
  visor.rotation.z = -0.22;
  group.add(skirt, lower, stripe, roof, visor);

  // Side panoramic glass & yellow window pillars
  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.88, 2.46), glassMat);
  sideGlass.position.set(-0.9, 2.04, 0);
  group.add(sideGlass);
  [-4.1, -2.55, -1.0, 0.55, 2.05].forEach((px) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.92, 2.5), yellowMat);
    pillar.position.set(px, 2.04, 0);
    group.add(pillar);
  });

  // Transparent front windshield + visible Bus Driver & steering wheel inside
  const windshield = new THREE.Mesh(new RoundedBoxGeometry(0.12, 1.32, 2.18, 2, 0.05), frontGlassMat);
  windshield.position.set(4.92, 1.98, 0);
  windshield.rotation.z = 0.06;
  group.add(windshield);

  const driver = new THREE.Group();
  driver.position.set(4.15, 1.25, -0.52);
  const drvTorso = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.52, 0.42),
    new THREE.MeshStandardMaterial({ color: '#1e3a8a', roughness: 0.8 })
  );
  drvTorso.position.y = 0.28;
  const drvHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 10, 8),
    new THREE.MeshStandardMaterial({ color: '#e6b89c', roughness: 0.75 })
  );
  drvHead.position.y = 0.68;
  const drvCap = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.26), darkMat);
  drvCap.position.set(0.03, 0.8, 0);
  const wheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 6, 14), darkMat);
  wheelRing.position.set(0.36, 0.36, 0);
  wheelRing.rotation.y = Math.PI / 2;
  wheelRing.rotation.x = 0.45;
  driver.add(drvTorso, drvHead, drvCap, wheelRing);
  group.add(driver);

  // Front LED destination sign + side mini number
  const destLabel = destination === 'work' ? 'TECHNOVA IT' : 'BERUFSSCHULE';
  const ledTex = makeCanvasTex(512, 96, (ctx, w, h) => {
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 42px monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText('42', 18, 48);
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(destLabel, 96, 50);
  }, texturesSink);
  const ledPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.88, 0.36), new THREE.MeshBasicMaterial({ map: ledTex }));
  ledPlane.rotation.y = Math.PI / 2;
  ledPlane.position.set(4.97, 2.74, 0);
  group.add(ledPlane);

  // German license plate
  const plateTex = makePlateTex('B · VG 420', texturesSink);
  const plateMat = new THREE.MeshBasicMaterial({ map: plateTex });
  const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.14), plateMat);
  frontPlate.rotation.y = Math.PI / 2;
  frontPlate.position.set(4.97, 0.66, 0);
  group.add(frontPlate);

  // Side mirrors
  [-1.34, 1.34].forEach((mz) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.24), darkMat);
    arm.position.set(4.45, 2.15, mz * 0.92);
    const mirror = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.52, 0.12, 2, 0.03), darkMat);
    mirror.position.set(4.45, 2.06, mz);
    group.add(arm, mirror);
  });

  // Headlights, taillights & hazard/turn blinkers
  [-0.84, 0.84].forEach((lz) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.42), headMat);
    hl.position.set(4.96, 0.96, lz);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.24), tailMat);
    tl.position.set(-4.96, 1.12, lz);
    const fBlink = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.18), blinkMat);
    fBlink.position.set(4.97, 1.14, lz * 1.15);
    const rBlink = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.18), blinkMat);
    rBlink.position.set(-4.97, 1.38, lz * 1.15);
    group.add(hl, tl, fBlink, rBlink);
  });

  // Smooth sliding boarding doors (+Z sidewalk side)
  const doorLeft = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.98, 0.08), glassMat);
  doorLeft.position.set(3.25, 1.48, 1.22);
  const doorRight = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.98, 0.08), glassMat);
  doorRight.position.set(3.85, 1.48, 1.22);
  group.add(doorLeft, doorRight);

  // Wheels with rims
  const wheels = [];
  const tireGeo = new THREE.CylinderGeometry(0.49, 0.49, 0.3, 18);
  const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.32, 12);
  [[-3.15, 1.18], [-3.15, -1.18], [3.1, 1.18], [3.1, -1.18]].forEach(([wx, wz]) => {
    const wg = new THREE.Group();
    wg.position.set(wx, 0.49, wz);
    const tire = new THREE.Mesh(tireGeo, darkMat);
    tire.rotation.x = Math.PI / 2;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.x = Math.PI / 2;
    wg.add(tire, rim);
    wheels.push(wg);
    group.add(wg);
  });

  let doorOpen = 0;
  let targetDoor = 0;
  let blinkAccum = 0;

  return {
    group,
    wheels,
    doors: [doorLeft, doorRight],
    setDoorsOpen(open) {
      targetDoor = open ? 1 : 0;
    },
    update(deltaX, dt, { braking = false, hazards = false, night = 0 } = {}) {
      if (Math.abs(deltaX) > 0.0001) {
        const ang = deltaX / 0.49;
        wheels.forEach((w) => { w.rotation.z -= ang; });
      }
      doorOpen += (targetDoor - doorOpen) * Math.min(1, dt * 7);
      doorLeft.position.x = 3.25 - doorOpen * 0.48;
      doorRight.position.x = 3.85 + doorOpen * 0.48;

      headMat.emissiveIntensity = 0.8 + night * 1.4;
      tailMat.emissiveIntensity = braking ? 2.5 : 0.7 + night * 0.9;

      if (hazards) {
        blinkAccum += dt;
        const on = Math.floor(blinkAccum * 2.6) % 2 === 0;
        blinkMat.emissiveIntensity = on ? 2.6 : 0.1;
      } else {
        blinkMat.emissiveIntensity = 0.1;
      }
    }
  };
}

/* ==================================================================== */
/*  Living German Street Traffic + Cyclists                             */
/* ==================================================================== */

export class StreetLivingTraffic {
  constructor(parentGroup, texturesSink = []) {
    this._parent = parentGroup;
    this._textures = texturesSink;
    this._root = new THREE.Group();
    this._root.name = 'living-traffic';
    this._root.userData._newTree = true;
    parentGroup.add(this._root);

    this._cars = [];
    this._cyclists = [];
    this._policeTimer = 0;
    this._hornCooldown = 0;
    this._bellCooldown = 0;

    this._sharedGeos = {
      tire: new THREE.CylinderGeometry(0.32, 0.32, 0.22, 14),
      rim: new THREE.CylinderGeometry(0.18, 0.18, 0.24, 10),
      bikeWheel: new THREE.TorusGeometry(0.32, 0.032, 6, 16),
      beam: new THREE.PlaneGeometry(4.2, 1.55)
    };
    this._sharedMats = {
      tire: new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.88 }),
      rim: new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.3, metalness: 0.6 }),
      glass: new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.12, metalness: 0.38 }),
      darkTrim: new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.6 }),
      headBeam: new THREE.MeshBasicMaterial({
        map: this._makeHeadlightBeamTex(),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    };

    this._spawnVehicles();
    this._spawnCyclists();
  }

  _makeHeadlightBeamTex() {
    return makeCanvasTex(128, 64, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, h / 2, w, h / 2);
      g.addColorStop(0, 'rgba(255, 248, 210, 0.55)');
      g.addColorStop(0.6, 'rgba(255, 240, 190, 0.18)');
      g.addColorStop(1, 'rgba(255, 240, 190, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.28);
      ctx.lineTo(w, 0);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h * 0.72);
      ctx.closePath();
      ctx.fill();
    }, this._textures);
  }

  _buildVehicleMesh(type, color, plateCode) {
    const g = new THREE.Group();
    g.userData._newTree = true;

    const bodyMat = new THREE.MeshStandardMaterial({
      color: type === 'dhl' ? '#facc15' : type === 'polizei' ? '#cbd5e1' : color,
      roughness: type === 'dhl' ? 0.42 : 0.32,
      metalness: type === 'dhl' ? 0.12 : 0.36
    });
    const headMat = new THREE.MeshStandardMaterial({ color: '#fffbeb', emissive: '#fef9c3', emissiveIntensity: 0.6 });
    const brakeMat = new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#ef4444', emissiveIntensity: 0.45 });

    const isVan = type === 'dhl';
    const isSedan = type === 'sedan' || type === 'polizei';
    const length = isVan ? 4.9 : isSedan ? 4.35 : 3.85;
    const width = isVan ? 1.88 : 1.72;
    const halfL = length / 2;

    if (isVan) {
      // Iconic German DHL Delivery Van
      const cargo = new THREE.Mesh(new RoundedBoxGeometry(3.45, 1.9, width, 3, 0.1), bodyMat);
      cargo.position.set(-0.68, 1.32, 0);
      const hood = new THREE.Mesh(new RoundedBoxGeometry(1.45, 1.15, width - 0.04, 3, 0.1), bodyMat);
      hood.position.set(1.65, 0.92, 0);
      const cab = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.75, width - 0.1, 2, 0.08), this._sharedMats.glass);
      cab.position.set(1.42, 1.72, 0);
      g.add(cargo, hood, cab);

      const dhlTex = makeCanvasTex(256, 96, (ctx, w, h) => {
        ctx.fillStyle = '#facc15';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#dc2626';
        ctx.font = 'italic 900 54px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('DHL', w / 2, h / 2 - 4);
        ctx.fillRect(24, h - 18, w - 48, 6);
      }, this._textures);
      const logoMat = new THREE.MeshBasicMaterial({ map: dhlTex });
      [-1, 1].forEach((side) => {
        const logo = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.66), logoMat);
        logo.position.set(-0.65, 1.48, side * (width / 2 + 0.015));
        logo.rotation.y = side > 0 ? 0 : Math.PI;
        g.add(logo);
      });
    } else {
      // Hatchback / German Sedan / Polizei
      const lower = new THREE.Mesh(new RoundedBoxGeometry(length, 0.68, width, 3, 0.12), bodyMat);
      lower.position.y = 0.62;
      const cabinLen = isSedan ? 2.15 : 2.25;
      const cabinX = isSedan ? -0.15 : -0.32;
      const cabin = new THREE.Mesh(new RoundedBoxGeometry(cabinLen, 0.58, width - 0.2, 3, 0.12), bodyMat);
      cabin.position.set(cabinX, 1.18, 0);
      const winBand = new THREE.Mesh(new THREE.BoxGeometry(cabinLen + 0.04, 0.42, width - 0.16), this._sharedMats.glass);
      winBand.position.set(cabinX, 1.18, 0);
      g.add(lower, cabin, winBand);

      if (type === 'polizei') {
        // German Polizei blue stripes + roof Blaulicht bar
        const polTex = makeCanvasTex(256, 64, (ctx, w, h) => {
          ctx.fillStyle = '#1d4ed8';
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = '#facc15';
          ctx.fillRect(0, h - 8, w, 8);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 34px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('POLIZEI', w / 2, h / 2 - 2);
        }, this._textures);
        const polMat = new THREE.MeshBasicMaterial({ map: polTex });
        [-1, 1].forEach((side) => {
          const strip = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 0.34), polMat);
          strip.position.set(0, 0.68, side * (width / 2 + 0.015));
          strip.rotation.y = side > 0 ? 0 : Math.PI;
          g.add(strip);
        });
        const barBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.95), this._sharedMats.darkTrim);
        barBase.position.set(-0.1, 1.51, 0);
        const blueL = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#2563eb', emissiveIntensity: 1.8 });
        const blueR = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#2563eb', emissiveIntensity: 0.4 });
        const lampL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.34), blueL);
        lampL.position.set(-0.1, 1.58, -0.28);
        const lampR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.34), blueR);
        lampR.position.set(-0.1, 1.58, 0.28);
        g.add(barBase, lampL, lampR);
        g.userData._policeLamps = [blueL, blueR];
      }
    }

    // Bumpers & Grill
    const grill = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, width * 0.56), this._sharedMats.darkTrim);
    grill.position.set(halfL - 0.02, 0.55, 0);
    g.add(grill);

    // Front/Rear EU License Plates
    const plateTex = makePlateTex(plateCode, this._textures);
    const pMat = new THREE.MeshBasicMaterial({ map: plateTex });
    const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.12), pMat);
    fPlate.rotation.y = Math.PI / 2;
    fPlate.position.set(halfL + 0.03, 0.44, 0);
    const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.12), pMat);
    rPlate.rotation.y = -Math.PI / 2;
    rPlate.position.set(-halfL - 0.03, 0.48, 0);
    g.add(fPlate, rPlate);

    // Headlights & Taillights
    [-width * 0.34, width * 0.34].forEach((lz) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.3), headMat);
      hl.position.set(halfL - 0.01, 0.72, lz);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.32), brakeMat);
      tl.position.set(-halfL + 0.01, 0.74, lz);
      g.add(hl, tl);
    });

    // Subtle ground headlight beam cone (visible at dusk/night)
    const beam = new THREE.Mesh(this._sharedGeos.beam, this._sharedMats.headBeam);
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(halfL + 2.05, 0.025, 0);
    g.add(beam);

    // Wheels
    const wheels = [];
    const wxOff = isVan ? 1.55 : length * 0.31;
    [[-wxOff, width / 2], [-wxOff, -width / 2], [wxOff, width / 2], [wxOff, -width / 2]].forEach(([wx, wz]) => {
      const wg = new THREE.Group();
      wg.position.set(wx, 0.32, wz);
      const t = new THREE.Mesh(this._sharedGeos.tire, this._sharedMats.tire);
      t.rotation.x = Math.PI / 2;
      const r = new THREE.Mesh(this._sharedGeos.rim, this._sharedMats.rim);
      r.rotation.x = Math.PI / 2;
      wg.add(t, r);
      wheels.push(wg);
      g.add(wg);
    });

    return { group: g, wheels, headMat, brakeMat, halfL, width, policeLamps: g.userData._policeLamps || null };
  }

  _spawnVehicles() {
    // Eastbound (+1, z = -0.35) and Westbound (-1, z = -3.15)
    const specs = [
      { dir: 1,  z: -0.35, x: -34, type: 'sedan',     color: '#334155', maxSpeed: 8.2 },
      { dir: 1,  z: -0.35, x: -58, type: 'dhl',       color: '#facc15', maxSpeed: 7.4 },
      { dir: 1,  z: -0.35, x: 34,  type: 'hatchback', color: '#991b1b', maxSpeed: 8.6 },
      { dir: -1, z: -3.15, x: 26,  type: 'hatchback', color: '#e2e8f0', maxSpeed: 8.4 },
      { dir: -1, z: -3.15, x: 52,  type: 'polizei',   color: '#cbd5e1', maxSpeed: 8.8 },
      { dir: -1, z: -3.15, x: -24, type: 'sedan',     color: '#1e3a8a', maxSpeed: 8.0 }
    ];

    specs.forEach((sp, i) => {
      const meshRig = this._buildVehicleMesh(sp.type, sp.color, PLATES[i % PLATES.length]);
      meshRig.group.position.set(sp.x, 0, sp.z);
      meshRig.group.rotation.y = sp.dir > 0 ? 0 : Math.PI;
      this._root.add(meshRig.group);

      this._cars.push({
        ...meshRig,
        dir: sp.dir,
        z: sp.z,
        x: sp.x,
        speed: sp.maxSpeed * 0.65,
        maxSpeed: sp.maxSpeed,
        braking: false
      });
    });
  }

  _buildCyclist(jacketColor, bikeColor) {
    const g = new THREE.Group();
    g.userData._newTree = true;

    const frameMat = new THREE.MeshStandardMaterial({ color: bikeColor, roughness: 0.35, metalness: 0.45 });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#e5b899', roughness: 0.78 });
    const jacketMat = new THREE.MeshStandardMaterial({ color: jacketColor, roughness: 0.82 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 });
    const lampMat = new THREE.MeshStandardMaterial({ color: '#fffbeb', emissive: '#fef9c3', emissiveIntensity: 1.4 });

    const frontW = new THREE.Mesh(this._sharedGeos.bikeWheel, this._sharedMats.tire);
    frontW.position.set(0.55, 0.34, 0);
    const rearW = new THREE.Mesh(this._sharedGeos.bikeWheel, this._sharedMats.tire);
    rearW.position.set(-0.55, 0.34, 0);

    // Frame triangle + handlebars + saddle
    const topTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.88, 6), frameMat);
    topTube.rotation.z = Math.PI / 2;
    topTube.position.set(0.02, 0.76, 0);
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.68, 6), frameMat);
    fork.position.set(0.46, 0.65, 0);
    fork.rotation.z = 0.28;
    const seatPost = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.62, 6), frameMat);
    seatPost.position.set(-0.24, 0.64, 0);
    seatPost.rotation.z = 0.2;
    const handleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 6), this._sharedMats.darkTrim);
    handleBar.rotation.x = Math.PI / 2;
    handleBar.position.set(0.38, 0.98, 0);
    const frontLamp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.06), lampMat);
    frontLamp.position.set(0.52, 0.92, 0);

    // Rider leaning slightly forward
    const torso = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.52, 0.36, 2, 0.06), jacketMat);
    torso.position.set(-0.08, 1.24, 0);
    torso.rotation.z = -0.28;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), skinMat);
    head.position.set(0.04, 1.58, 0);
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      helmetMat
    );
    helmet.position.set(0.04, 1.6, 0);

    // Animated pedaling legs
    const legGeo = new THREE.BoxGeometry(0.11, 0.52, 0.11);
    const legL = new THREE.Group();
    legL.position.set(-0.18, 0.96, 0.12);
    const legLMesh = new THREE.Mesh(legGeo, pantsMat);
    legLMesh.position.y = -0.26;
    legL.add(legLMesh);

    const legR = new THREE.Group();
    legR.position.set(-0.18, 0.96, -0.12);
    const legRMesh = new THREE.Mesh(legGeo, pantsMat);
    legRMesh.position.y = -0.26;
    legR.add(legRMesh);

    g.add(frontW, rearW, topTube, fork, seatPost, handleBar, frontLamp, torso, head, helmet, legL, legR);
    return { group: g, frontW, rearW, legL, legR, phase: Math.random() * 6 };
  }

  _spawnCyclists() {
    const specs = [
      { x: -38, speed: 4.5, jacket: '#0284c7', bike: '#dc2626' },
      { x: 18,  speed: 4.1, jacket: '#15803d', bike: '#1e293b' }
    ];
    specs.forEach((sp) => {
      const rig = this._buildCyclist(sp.jacket, sp.bike);
      rig.group.position.set(sp.x, 0.146, 2.58);
      this._root.add(rig.group);
      this._cyclists.push({
        ...rig,
        x: sp.x,
        speed: sp.speed,
        maxSpeed: sp.speed
      });
    });
  }

  isBlocked(x, z, r = 0.34) {
    for (const car of this._cars) {
      if (
        x + r > car.x - car.halfL &&
        x - r < car.x + car.halfL &&
        z + r > car.z - car.width / 2 - 0.1 &&
        z - r < car.z + car.width / 2 + 0.1
      ) {
        return true;
      }
    }
    return false;
  }

  update(dt, {
    carLight = 'green', // 'red' | 'redYellow' | 'green' | 'yellow'
    playerPos = null,
    busX = -46,
    busVisible = false,
    rain = 0,
    night = 0,
    onHorn = null,
    onBell = null
  } = {}) {
    this._hornCooldown = Math.max(0, this._hornCooldown - dt);
    this._bellCooldown = Math.max(0, this._bellCooldown - dt);
    this._policeTimer += dt;

    // Update shared ground headlight beams once per frame
    const beamOp = Math.min(0.65, night * 0.55 + rain * 0.2);
    this._sharedMats.headBeam.opacity = beamOp;

    const mustStopAtLight = carLight === 'red' || carLight === 'redYellow' || carLight === 'yellow';

    for (const car of this._cars) {
      let targetSpeed = car.maxSpeed * (1 - rain * 0.18);
      let triggeredHorn = false;

      // 1. Traffic light stop line check (crosswalk spans x = 0.7..3.3)
      if (mustStopAtLight) {
        if (car.dir > 0) {
          const distToLine = -0.6 - (car.x + car.halfL);
          if (distToLine > -0.35 && distToLine < 11.5) {
            if (distToLine < 0.8) targetSpeed = 0;
            else targetSpeed = Math.min(targetSpeed, distToLine * 0.85);
          }
        } else {
          const distToLine = (car.x - car.halfL) - 4.6;
          if (distToLine > -0.35 && distToLine < 11.5) {
            if (distToLine < 0.8) targetSpeed = 0;
            else targetSpeed = Math.min(targetSpeed, distToLine * 0.85);
          }
        }
      }

      // 2. Car-following distance (same lane)
      for (const other of this._cars) {
        if (other === car || other.dir !== car.dir) continue;
        const gap = car.dir > 0
          ? (other.x - other.halfL) - (car.x + car.halfL)
          : (car.x - car.halfL) - (other.x + other.halfL);
        if (gap > -1.0 && gap < 10.0) {
          if (gap < 2.2) targetSpeed = 0;
          else targetSpeed = Math.min(targetSpeed, (gap - 1.8) * 1.15);
        }
      }

      // 3. Yield behind Bus 42 in Eastbound lane (StVO §20)
      if (car.dir > 0 && busVisible) {
        const busRear = busX - 5.1;
        const gapToBus = busRear - (car.x + car.halfL);
        if (gapToBus > -1.5 && gapToBus < 12.5) {
          if (gapToBus < 2.4) targetSpeed = 0;
          else targetSpeed = Math.min(targetSpeed, (gapToBus - 2.0) * 1.0);
        }
      }

      // 4. Emergency brake + German horn if player steps into car's path
      if (playerPos && Math.abs(playerPos.z - car.z) < 1.35) {
        const distToPlayer = car.dir > 0
          ? playerPos.x - (car.x + car.halfL)
          : (car.x - car.halfL) - playerPos.x;
        if (distToPlayer > -0.4 && distToPlayer < 7.5) {
          targetSpeed = 0;
          if (car.speed > 1.8 && distToPlayer < 6.0 && this._hornCooldown <= 0) {
            triggeredHorn = true;
          }
        }
      }

      if (triggeredHorn) {
        this._hornCooldown = 4.2;
        onHorn?.();
      }

      // Smooth physics-like acceleration / deceleration
      const accel = targetSpeed < car.speed ? 10.5 : 4.2;
      car.speed += (targetSpeed - car.speed) * Math.min(1, dt * accel);
      if (car.speed < 0.05 && targetSpeed === 0) car.speed = 0;
      car.braking = targetSpeed < car.speed - 0.35 || car.speed < 0.15;

      const dx = car.dir * car.speed * dt;
      car.x += dx;

      // Seamless wrap around street edges
      if (car.dir > 0 && car.x > 64) car.x = -64;
      else if (car.dir < 0 && car.x < -64) car.x = 64;

      car.group.position.x = car.x;

      // Wheel rotation synced to distance
      const rot = Math.abs(dx) / 0.32;
      for (const w of car.wheels) w.rotation.z -= rot;

      // Lights update
      car.headMat.emissiveIntensity = 0.35 + night * 1.7 + rain * 0.5;
      car.brakeMat.emissiveIntensity = car.braking ? 2.4 : 0.35 + night * 0.9;

      // Subtle alternating police blue strobe
      if (car.policeLamps) {
        const flash = Math.floor(this._policeTimer * 5) % 2 === 0;
        car.policeLamps[0].emissiveIntensity = flash ? 2.2 : 0.35;
        car.policeLamps[1].emissiveIntensity = flash ? 0.35 : 2.2;
      }
    }

    // Update Red Radweg Cyclists
    for (const cyc of this._cyclists) {
      let targetSpd = cyc.maxSpeed * (1 - rain * 0.2);

      // Slow down & ring bike bell if player walks on the red Radweg!
      if (playerPos && Math.abs(playerPos.z - 2.58) < 0.88) {
        const ahead = playerPos.x - cyc.x;
        if (ahead > 0 && ahead < 6.5) {
          targetSpd = ahead < 2.2 ? 0 : 1.3;
          if (this._bellCooldown <= 0 && ahead < 5.5) {
            this._bellCooldown = 4.5;
            onBell?.();
          }
        }
      }

      cyc.speed += (targetSpd - cyc.speed) * Math.min(1, dt * 7);
      const dx = cyc.speed * dt;
      cyc.x += dx;
      if (cyc.x > 58) cyc.x = -58;
      cyc.group.position.x = cyc.x;

      if (cyc.speed > 0.1) {
        const wRot = dx / 0.32;
        cyc.frontW.rotation.z -= wRot;
        cyc.rearW.rotation.z -= wRot;
        cyc.phase += dx * 2.8;
        cyc.legL.rotation.z = Math.sin(cyc.phase) * 0.45;
        cyc.legR.rotation.z = -Math.sin(cyc.phase) * 0.45;
      }
    }
  }

  dispose() {
    const geos = new Set(Object.values(this._sharedGeos));
    const mats = new Set(Object.values(this._sharedMats));
    this._root.traverse((o) => {
      if (o.geometry) geos.add(o.geometry);
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach((m) => mats.add(m));
        else mats.add(o.material);
      }
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    this._parent?.remove(this._root);
    this._cars = [];
    this._cyclists = [];
  }
}
