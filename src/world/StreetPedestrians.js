import * as THREE from 'three';

const COAT_COLORS = ['#1e3a5f', '#4a3728', '#334155', '#7f1d1d', '#1f4d3a', '#4c3f54', '#57534e', '#1e293b'];
const PANTS_COLORS = ['#111827', '#1e293b', '#374151', '#292524'];
const SKIN_TONES = ['#f1c7a6', '#e3b28e', '#d69f78', '#c68b59'];
const HAIR_COLORS = ['#1f1916', '#4a3222', '#8c6239', '#b8945e', '#64748b'];
const UMBRELLA_COLORS = ['#dc2626', '#1d4ed8', '#0f172a', '#059669', '#d97706', '#7c3aed'];

const NPC_NAMES = [
  'Frau Müller',
  'Herr Becker',
  'Lukas (Azubi)',
  'Anna',
  'Herr Weber',
  'Jonas',
  'Frau Klein',
  'Markus',
  'Sofia',
  'Herr Hoffmann'
];

export class StreetPedestrians {
  constructor(parentGroup) {
    this._parent = parentGroup;
    this._root = new THREE.Group();
    this._root.name = 'german-pedestrians';
    this._root.userData._newTree = true;
    parentGroup.add(this._root);

    this._npcs = [];
    this._umbrellaScale = 0;

    // Shared geometries for low memory & high mobile FPS
    this._geos = {
      head: new THREE.SphereGeometry(0.13, 10, 8),
      hair: new THREE.SphereGeometry(0.14, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.56),
      torso: new THREE.BoxGeometry(0.36, 0.58, 0.22),
      arm: new THREE.BoxGeometry(0.1, 0.48, 0.1),
      leg: new THREE.BoxGeometry(0.13, 0.64, 0.14),
      shoe: new THREE.BoxGeometry(0.14, 0.08, 0.22),
      bag: new THREE.BoxGeometry(0.28, 0.38, 0.14),
      phone: new THREE.BoxGeometry(0.08, 0.14, 0.015),
      umbPole: new THREE.CylinderGeometry(0.014, 0.014, 0.85, 6),
      umbCanopy: new THREE.CylinderGeometry(0.03, 0.56, 0.22, 8)
      
    };

    this._mats = {
      shoe: new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.78 }),
      umbPole: new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.4, metalness: 0.4 }),
      phoneScreen: new THREE.MeshStandardMaterial({
        color: '#bae6fd',
        emissive: '#38bdf8',
        emissiveIntensity: 1.3
      }),
      edekaBag: new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.8 }),
      backpack: new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 })
    };

    this._spawnAll();
  }

  _createNpcMesh(idx, opts = {}) {
    const g = new THREE.Group();
    g.userData._newTree = true;

    const coatMat = new THREE.MeshStandardMaterial({ color: COAT_COLORS[idx % COAT_COLORS.length], roughness: 0.82 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: PANTS_COLORS[idx % PANTS_COLORS.length], roughness: 0.88 });
    const skinMat = new THREE.MeshStandardMaterial({ color: SKIN_TONES[idx % SKIN_TONES.length], roughness: 0.75 });
    const hairMat = new THREE.MeshStandardMaterial({ color: HAIR_COLORS[idx % HAIR_COLORS.length], roughness: 0.85 });
    const umbMat = new THREE.MeshStandardMaterial({
      color: UMBRELLA_COLORS[idx % UMBRELLA_COLORS.length],
      roughness: 0.55,
      side: THREE.DoubleSide
    });

    const torso = new THREE.Mesh(this._geos.torso, coatMat);
    torso.position.y = 1.04;
    const head = new THREE.Mesh(this._geos.head, skinMat);
    head.position.y = 1.48;
    const hair = new THREE.Mesh(this._geos.hair, hairMat);
    hair.position.y = 1.5;
    g.add(torso, head, hair);

    if (opts.hasBackpack) {
      const bp = new THREE.Mesh(this._geos.bag, this._mats.backpack);
      bp.position.set(0, 1.08, -0.16);
      g.add(bp);
    }

    // Articulated arms
    const armL = new THREE.Group();
    armL.position.set(-0.24, 1.28, 0);
    const armLMesh = new THREE.Mesh(this._geos.arm, coatMat);
    armLMesh.position.y = -0.22;
    armL.add(armLMesh);

    const armR = new THREE.Group();
    armR.position.set(0.24, 1.28, 0);
    const armRMesh = new THREE.Mesh(this._geos.arm, coatMat);
    armRMesh.position.y = -0.22;
    armR.add(armRMesh);

    if (opts.hasBag) {
      const bag = new THREE.Mesh(this._geos.bag, this._mats.edekaBag);
      bag.scale.set(0.9, 0.75, 0.6);
      bag.position.set(0, -0.52, 0);
      armL.add(bag);
    }

    if (opts.hasPhone) {
      const phone = new THREE.Mesh(this._geos.phone, this._mats.phoneScreen);
      phone.position.set(-0.06, -0.42, 0.1);
      phone.rotation.x = -0.65;
      armR.add(phone);
      armR.rotation.x = -0.95;
    }

    // Articulated legs + shoes
    const legL = new THREE.Group();
    legL.position.set(-0.1, 0.74, 0);
    const legLMesh = new THREE.Mesh(this._geos.leg, pantsMat);
    legLMesh.position.y = -0.34;
    const shoeL = new THREE.Mesh(this._geos.shoe, this._mats.shoe);
    shoeL.position.set(0, -0.68, 0.04);
    legL.add(legLMesh, shoeL);

    const legR = new THREE.Group();
    legR.position.set(0.1, 0.74, 0);
    const legRMesh = new THREE.Mesh(this._geos.leg, pantsMat);
    legRMesh.position.y = -0.34;
    const shoeR = new THREE.Mesh(this._geos.shoe, this._mats.shoe);
    shoeR.position.set(0, -0.68, 0.04);
    legR.add(legRMesh, shoeR);

    // Rain-reactive 3D Umbrella (hidden until rain starts!)
    const umbrella = new THREE.Group();
    umbrella.position.set(0.24, 1.26, 0.14);
    const pole = new THREE.Mesh(this._geos.umbPole, this._mats.umbPole);
    pole.position.y = 0.4;
    const canopy = new THREE.Mesh(this._geos.umbCanopy, umbMat);
    canopy.position.y = 0.82;
    umbrella.add(pole, canopy);
    umbrella.scale.setScalar(0.001);
    umbrella.visible = false;

    g.add(armL, armR, legL, legR, umbrella);
    return { group: g, head, armL, armR, legL, legR, umbrella };
  }

  _spawnAll() {
    const configs = [
      // Near sidewalk walkers (clear of Radweg z=2.58, signs z=3.2, clutter z=5.5)
      { role: 'walk', x: -21, z: 3.95, dir: 1,  speed: 1.35, hasBackpack: true },
      { role: 'walk', x: -2,  z: 4.45, dir: -1, speed: 1.22, hasBag: true },
      { role: 'walk', x: 16,  z: 3.95, dir: -1, speed: 1.42 },
      // Far sidewalk walkers (outside Sparkasse, Café, EDEKA)
      { role: 'walk', x: -16, z: -8.1, dir: 1,  speed: 1.28, hasBag: true },
      { role: 'walk', x: 8,   z: -8.75, dir: -1, speed: 1.38, hasBackpack: true },
      { role: 'walk', x: 24,  z: -8.1, dir: -1, speed: 1.2 },
      // Crosswalk NPCs (obey German Ampel strictly!)
      { role: 'crosswalk', x: 1.6, z: 3.45, targetSide: -1, speed: 1.32, hasBackpack: true },
      { role: 'crosswalk', x: 2.4, z: -7.1, targetSide: 1,  speed: 1.26, hasBag: true },
      // Bus Stop (Haltestelle 42) commuters
      { role: 'busWait', x: 10.2, z: 4.55, yaw: Math.PI, hasPhone: true },
      { role: 'busWait', x: 12.1, z: 4.45, yaw: Math.PI - 0.22, hasBackpack: true, boardsBus: true }
    ];

    configs.forEach((cfg, idx) => {
      const rig = this._createNpcMesh(idx, cfg);
      const y = 0.14;
      rig.group.position.set(cfg.x, y, cfg.z);
      if (cfg.role === 'walk') {
        rig.group.rotation.y = cfg.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else if (cfg.role === 'busWait') {
        rig.group.rotation.y = cfg.yaw;
      } else if (cfg.role === 'crosswalk') {
        rig.group.rotation.y = cfg.targetSide < 0 ? Math.PI : 0;
      }
      this._root.add(rig.group);

      this._npcs.push({
        ...rig,
        ...cfg,
        name: NPC_NAMES[idx % NPC_NAMES.length],
        y,
        phase: Math.random() * Math.PI * 2,
        idleTimer: Math.random() * 5,
        greeted: false,
        boarded: false,
        crossing: false
      });
    });
  }

  getNearbyNpc(playerPos, maxDist = 2.45) {
    if (!playerPos) return null;
    let closest = null;
    let bestD = maxDist;
    for (const npc of this._npcs) {
      if (npc.boarded) continue;
      const d = Math.hypot(playerPos.x - npc.x, playerPos.z - npc.z);
      if (d < bestD) {
        bestD = d;
        closest = npc;
      }
    }
    return closest;
  }

  getGreetingLine(npc, { hour = 9, rain = 0, lang = 'ar' } = {}) {
    const isMorning = hour >= 5 && hour < 11.5;
    const isEvening = hour >= 18 || hour < 5;

    if (npc.role === 'busWait') {
      if (lang === 'de') return `${npc.name}: "Linie 42 hat heute wieder 2 Minuten Verspätung, typisch!"`;
      if (lang === 'en') return `${npc.name}: "Bus 42 is 2 minutes late again, classic!"`;
      return `${npc.name}: "الباص 42 متأخر دقيقتين كالعادة — Morgen!"`;
    }
    if (rain > 0.3) {
      if (lang === 'de') return `${npc.name}: "Typisches deutsches Wetter heute! Bleib trocken!"`;
      if (lang === 'en') return `${npc.name}: "Classic German rain today! Stay dry!"`;
      return `${npc.name}: "طقس ألماني بامتياز اليوم! دير بالك من المطر"`;
    }
    if (isMorning) {
      if (lang === 'de') return `${npc.name}: "Guten Morgen! Viel Erfolg bei der Ausbildung!"`;
      if (lang === 'en') return `${npc.name}: "Guten Morgen! Good luck with your Ausbildung!"`;
      return `${npc.name}: "Guten Morgen! بالتوفيق بالأوسبيلدونغ اليوم!"`;
    }
    if (isEvening) {
      if (lang === 'de') return `${npc.name}: "Guten Abend! Schönen Feierabend noch!"`;
      if (lang === 'en') return `${npc.name}: "Good evening! Enjoy your Feierabend!"`;
      return `${npc.name}: "Guten Abend! مساء الخير وFeierabend سعيد!"`;
    }
    if (lang === 'de') return `${npc.name}: "Hallo! Alles gut? Die Brötchen bei Müller sind super!"`;
    if (lang === 'en') return `${npc.name}: "Hallo! The Brötchen at Bäckerei Müller are fresh today!"`;
    return `${npc.name}: "Hallo! الصمون بمخبز Müller اليوم طازة وممتاز!"`;
  }

  update(dt, { pedGreen = true, rain = 0, busState = 'hidden', playerPos = null } = {}) {
    // Smooth umbrella pop-open animation when rain starts
    const wantUmb = rain > 0.22 ? 1 : 0;
    this._umbrellaScale += (wantUmb - this._umbrellaScale) * Math.min(1, dt * 4.5);
    const showUmb = this._umbrellaScale > 0.03;

    for (const npc of this._npcs) {
      if (npc.boarded) continue;

      let moving = false;

      if (npc.role === 'walk') {
        // Pause politely if right in front of the player
        let blockedByPlayer = false;
        if (playerPos && Math.abs(playerPos.z - npc.z) < 0.75) {
          const ahead = npc.dir > 0 ? playerPos.x - npc.x : npc.x - playerPos.x;
          if (ahead > 0 && ahead < 1.35) blockedByPlayer = true;
        }
        if (!blockedByPlayer) {
          npc.x += npc.dir * npc.speed * dt;
          if (npc.x > 34) {
            npc.dir = -1;
            npc.group.rotation.y = -Math.PI / 2;
          } else if (npc.x < -34) {
            npc.dir = 1;
            npc.group.rotation.y = Math.PI / 2;
          }
          moving = true;
        }
      } else if (npc.role === 'crosswalk') {
        const nearZ = 3.45;
        const farZ = -7.1;
        const destZ = npc.targetSide < 0 ? farZ : nearZ;

        // Start crossing only on pedestrian GREEN; once on the asphalt, finish safely
        if (!npc.crossing && pedGreen) {
          npc.crossing = true;
        }
        if (npc.crossing) {
          const step = Math.sign(destZ - npc.z) * npc.speed * dt;
          if (Math.abs(destZ - npc.z) <= Math.abs(step) + 0.04) {
            npc.z = destZ;
            npc.crossing = false;
            npc.targetSide *= -1;
            npc.group.rotation.y = npc.targetSide < 0 ? Math.PI : 0;
          } else {
            npc.z += step;
            moving = true;
          }
        } else {
          // Subtle head look left/right while waiting for green Ampelmännchen
          npc.idleTimer += dt;
          npc.head.rotation.y = Math.sin(npc.idleTimer * 1.1) * 0.35;
        }
        const onSidewalk = npc.z > 2.02 || npc.z < -6.22;
        const targetY = onSidewalk ? 0.14 : 0.0;
        npc.y += (targetY - npc.y) * Math.min(1, dt * 12);
      } else if (npc.role === 'busWait') {
        npc.idleTimer += dt;
        if (npc.boardsBus && busState === 'boarding') {
          // Walk toward Bus 42 front door (x ≈ 14.5, z ≈ 1.4) and board!
          const tx = 14.6;
          const tz = 1.65;
          const dx = tx - npc.x;
          const dz = tz - npc.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.45) {
            npc.boarded = true;
            npc.group.visible = false;
            continue;
          }
          npc.x += (dx / dist) * 1.4 * dt;
          npc.z += (dz / dist) * 1.4 * dt;
          npc.group.rotation.y = Math.atan2(dx, dz);
          moving = true;
        } else {
          npc.head.rotation.y = Math.sin(npc.idleTimer * 0.8) * 0.22;
        }
      }

      // Walking limb animation + head bob
      if (moving) {
        npc.phase += dt * 7.8;
        const sw = Math.sin(npc.phase) * 0.55;
        npc.legL.rotation.x = sw;
        npc.legR.rotation.x = -sw;
        npc.armL.rotation.x = -sw * 0.65;
        if (!npc.hasPhone && !showUmb) {
          npc.armR.rotation.x = sw * 0.65;
        }
        npc.group.position.set(npc.x, npc.y + Math.abs(Math.sin(npc.phase)) * 0.032, npc.z);
      } else {
        npc.legL.rotation.x *= 0.85;
        npc.legR.rotation.x *= 0.85;
        npc.armL.rotation.x *= 0.85;
        if (!npc.hasPhone && !showUmb) npc.armR.rotation.x *= 0.85;
        npc.group.position.set(npc.x, npc.y, npc.z);
      }

      // Umbrella animation
      npc.umbrella.visible = showUmb;
      if (showUmb) {
        npc.umbrella.scale.setScalar(this._umbrellaScale);
        if (!npc.hasPhone) npc.armR.rotation.x = -0.65;
      }
    }
  }

  dispose() {
    const geos = new Set(Object.values(this._geos));
    const mats = new Set(Object.values(this._mats));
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
    this._npcs = [];
  }
}
