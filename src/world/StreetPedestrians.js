import * as THREE from 'three';
import { buildStylizedNPC } from './StylizedNPCBuilder.js';
import { safeDisposeGeo, safeDisposeMat } from '../core/GraphicsCache.js';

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

    this._spawnAll();
  }

  _createNpcMesh(idx, opts = {}) {
    return buildStylizedNPC({
      idx,
      hasBackpack: opts.hasBackpack,
      hasLaptopBag: opts.hasLaptopBag,
      hasBag: opts.hasBag,
      hasPhone: opts.hasPhone,
      glasses: idx % 3 === 0,
      hairStyle: idx,
      withUmbrella: true,
      includeShadow: true
    });
  }

  _spawnAll() {
    const configs = [
      // Near sidewalk walkers (clear of Radweg z=2.58, signs z=3.2, clutter z=5.5)
      { role: 'walk', x: -21, z: 3.95, dir: 1,  speed: 1.35, hasBackpack: true },
      { role: 'walk', x: -2,  z: 4.45, dir: -1, speed: 1.22, hasBag: true },
      { role: 'walk', x: 16,  z: 3.95, dir: -1, speed: 1.42, hasLaptopBag: true },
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

      // Walking limb animation + head bob (shadow stays flat on pavement)
      if (moving) {
        npc.phase += dt * 7.8;
        const sw = Math.sin(npc.phase) * 0.52;
        const bob = Math.abs(Math.sin(npc.phase)) * 0.03;
        npc.legL.rotation.x = sw;
        npc.legR.rotation.x = -sw;
        npc.armL.rotation.x = -sw * 0.62;
        if (!npc.hasPhone && !showUmb) {
          npc.armR.rotation.x = sw * 0.62;
        }
        npc.group.position.set(npc.x, npc.y + bob, npc.z);
        if (npc.shadow) npc.shadow.position.y = 0.012 - bob;
      } else {
        npc.legL.rotation.x *= 0.85;
        npc.legR.rotation.x *= 0.85;
        npc.armL.rotation.x *= 0.85;
        if (!npc.hasPhone && !showUmb) npc.armR.rotation.x *= 0.85;
        npc.group.position.set(npc.x, npc.y, npc.z);
        if (npc.shadow) npc.shadow.position.y = 0.012;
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
    this._root.traverse((o) => {
      safeDisposeGeo(o.geometry);
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach((m) => safeDisposeMat(m));
        else safeDisposeMat(o.material);
      }
    });
    this._parent?.remove(this._root);
    this._npcs = [];
  }
}
