import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { buildStylizedNPC } from './StylizedNPCBuilder.js';
import { loadModelAsset } from '../core/ModelAssetManager.js';
import { markShared, safeDisposeGeo, safeDisposeMat } from '../core/GraphicsCache.js';
import {
  RECURRING_CHARACTERS,
  STREET_RECURRING_IDS,
  getRecurringCharacterSlot,
  getRecurringGreeting,
  getScheduleClockSnapshot
} from './RecurringCharacters.js';

const FEMALE_NPC_NAMES = [
  'Frau Klein',
  'Sofia'
];

const MALE_NPC_NAMES = [
  'Herr Weber',
  'Jonas',
  'Markus',
  'Herr Hoffmann'
];

const PED_GLB_SPECS = {
  female: {
    file: 'street/ped_female.glb',
    height: 1.68,
    naturalWalkSpeed: 1.21,
    bodyMatName: 'f001_body',
    tints: [null, '#5c6e58', '#3e5166', '#9e8368', '#6e3440']
  },
  male: {
    file: 'street/ped_male.glb',
    height: 1.77,
    naturalWalkSpeed: 1.01,
    bodyMatName: 'm001_body',
    tints: [null, '#424852', '#2f4159', '#4f6780', '#736355']
  }
};

// Module-level cached recolored clothing materials (shared across sessions, zero VRAM bloat)
const _clothingMatCache = new Map();

// Reusable scratch math objects (used strictly during one-time load normalization, never in update())
const _normBox = new THREE.Box3();
const _normSize = new THREE.Vector3();
const _normCenter = new THREE.Vector3();

function getRecoloredClothingMaterial(gender, baseMat, targetHex) {
  if (!targetHex || !baseMat?.map?.image || typeof document === 'undefined') {
    return baseMat;
  }
  const key = `${gender}|${targetHex.toLowerCase()}`;
  const cached = _clothingMatCache.get(key);
  if (cached) return cached;

  const img = baseMat.map.image;
  const w = Math.min(512, img.width || 512);
  const h = Math.min(512, img.height || 512);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const cleanHex = targetHex.replace('#', '');
  const tr = parseInt(cleanHex.slice(0, 2), 16);
  const tg = parseInt(cleanHex.slice(2, 4), 16);
  const tb = parseInt(cleanHex.slice(4, 6), 16);

  for (let py = 0; py < h; py++) {
    const v = py / h;
    for (let px = 0; px < w; px++) {
      const u = px / w;
      const idx = (py * w + px) * 4;
      const r = d[idx];
      const g = d[idx + 1];
      const b = d[idx + 2];

      // Skip pure black UV gutter
      if (r < 12 && g < 12 && b < 12) continue;

      let isShirt = false;
      if (gender === 'female') {
        // Female atlas: rose blouse sits in torso, bottom hem & sleeve cuffs; skip jeans (v > 0.55 & blue) & skin/shoes
        const isJeansBlue = b > r + 18 && b > g + 8 && v > 0.55;
        const isSkin = r > 155 && g > 108 && b > 82 && (r - b) > 32 && (r - g) < 55;
        const isPinkBlouse = r > g + 16 && r > b + 6 && v > 0.04 && v < 0.99;
        isShirt = (!isJeansBlue && !isSkin && isPinkBlouse);
      } else {
        // Male atlas: dark olive button-down shirt sits in center column & sleeve band; skip jeans (top corners) & skin (bottom corners)
        const inCenterShirt = u > 0.29 && u < 0.71 && v > 0.03 && v < 0.92;
        const inSleeves = v > 0.42 && v < 0.62 && (u <= 0.30 || u >= 0.70);
        const isDarkOlive = r < 115 && g < 115 && b < 105 && Math.abs(r - g) < 22 && (g - b) >= -6;
        isShirt = (inCenterShirt || inSleeves) && isDarkOlive;
      }

      if (isShirt) {
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        // Preserve fabric fold shading, stitching, buttons, and AO shadows
        const refLum = gender === 'female' ? 0.55 : 0.23;
        const shade = Math.max(0.25, Math.min(1.55, lum / refLum));
        d[idx] = Math.min(255, Math.round(tr * shade));
        d[idx + 1] = Math.min(255, Math.round(tg * shade));
        d[idx + 2] = Math.min(255, Math.round(tb * shade));
      }
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = markShared(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = baseMat.map.flipY;
  tex.anisotropy = 2;
  tex.needsUpdate = true;

  const mat = baseMat.clone();
  mat.map = tex;
  mat.envMapIntensity = 0.42;
  mat.userData = { ...(mat.userData || {}), _sharedCache: true, _pbrUpgraded: true };
  mat.needsUpdate = true;
  _clothingMatCache.set(key, mat);
  return mat;
}

export class StreetPedestrians {
  constructor(parentGroup) {
    this._parent = parentGroup;
    this._root = new THREE.Group();
    this._root.name = 'german-pedestrians';
    this._root.userData._newTree = true;
    parentGroup.add(this._root);

    this._npcs = [];
    this._recurringMap = new Map();
    this._umbrellaScale = 0;
    this._scheduleAccum = 0;
    this._hasPendingScheduleChange = false;
    this._interactionLockId = null;
    this._interactionLockTimer = 0;
    this._activeDialogueCharId = null;

    this._spawnAll();
  }

  _createNpcMesh(idx, opts = {}) {
    return buildStylizedNPC({
      idx: typeof opts.idx === 'number' ? opts.idx : idx,
      shirtCol: opts.shirtCol,
      pantsCol: opts.pantsCol,
      skinCol: opts.skinCol,
      hairCol: opts.hairCol,
      capCol: opts.capCol,
      collarCol: opts.collarCol,
      hasBackpack: opts.hasBackpack,
      hasLaptopBag: opts.hasLaptopBag,
      hasBag: opts.hasBag,
      hasPhone: opts.hasPhone,
      glasses: typeof opts.glasses === 'boolean' ? opts.glasses : (idx % 3 === 0),
      hairStyle: typeof opts.hairStyle === 'number' ? opts.hairStyle : idx,
      withUmbrella: true,
      includeShadow: true
    });
  }

  _attachRealisticHuman(npc, idx) {
    const gender = npc.gender || (idx % 2 === 0 ? 'female' : 'male');
    const spec = PED_GLB_SPECS[gender];
    if (!spec) return;

    loadModelAsset(spec.file).then((asset) => {
      if (!asset || !asset.scene || this._root.userData._disposed || npc._removed || npc.boarded) return;

      // Clone rigged human cleanly with independent skeleton binding
      const clone = SkeletonUtils.clone(asset.scene);

      // Measure & normalize to real-world European human height (~1.68m female / ~1.77m male)
      clone.updateMatrixWorld(true);
      _normBox.setFromObject(clone);
      _normBox.getSize(_normSize);
      const scale = _normSize.y > 1e-4 ? spec.height / _normSize.y : 1;
      clone.scale.multiplyScalar(scale);
      clone.updateMatrixWorld(true);

      _normBox.setFromObject(clone);
      _normBox.getCenter(_normCenter);
      clone.position.x -= _normCenter.x;
      clone.position.z -= _normCenter.z;
      clone.position.y -= _normBox.min.y;

      const tintHex = npc.glbTint !== undefined
        ? npc.glbTint
        : spec.tints[Math.floor(idx / 2) % spec.tints.length];
      clone.traverse((obj) => {
        if (!obj || !obj.isMesh) return;
        obj.frustumCulled = true;
        obj.castShadow = false;
        obj.receiveShadow = true;
        const m = obj.material;
        if (!m) return;
        if (m.name === spec.bodyMatName && tintHex) {
          obj.material = getRecoloredClothingMaterial(gender, m, tintHex);
        } else if (m.isMeshStandardMaterial) {
          m.envMapIntensity = 0.42;
          if (m.name && m.name.toLowerCase().includes('opacity')) {
            m.alphaTest = 0.4;
            m.transparent = false;
            m.depthWrite = true;
            m.side = THREE.DoubleSide;
          }
          m.needsUpdate = true;
        }
      });

      // Independent AnimationMixer synced to movement speed
      const mixer = new THREE.AnimationMixer(clone);
      const clips = asset.animations || [];
      const idleClip = clips.find((c) => c.name === 'Idle') || null;
      const walkClip = clips.find((c) => c.name === 'Walk') || null;
      const phoneClip = clips.find((c) => c.name === 'Phone') || null;

      const actions = {
        idle: idleClip ? mixer.clipAction(idleClip) : null,
        walk: walkClip ? mixer.clipAction(walkClip) : null,
        phone: phoneClip ? mixer.clipAction(phoneClip) : null
      };

      const startKey =
        npc.role === 'walk' && actions.walk ? 'walk'
          : npc.hasPhone && actions.phone ? 'phone'
            : actions.idle ? 'idle'
              : actions.walk ? 'walk'
                : null;

      if (actions.walk) {
        const speedRatio = (npc.speed || 1.25) / (asset.extras?.walkNaturalSpeed || spec.naturalWalkSpeed);
        actions.walk.timeScale = Math.max(0.75, Math.min(1.45, speedRatio));
      }

      if (startKey && actions[startKey]) {
        const act = actions[startKey];
        act.play();
        if (act.getClip().duration > 0) {
          act.time = Math.random() * act.getClip().duration;
        }
      }

      // Hide fallback procedural NPC meshes while keeping the grounded contact shadow decal
      for (let i = 0; i < npc.group.children.length; i++) {
        const ch = npc.group.children[i];
        if (ch !== npc.shadow) ch.visible = false;
      }

      npc.group.add(clone);
      npc.glbRoot = clone;
      npc.mixer = mixer;
      npc.actions = actions;
      npc.activeActionKey = startKey;
    });
  }

  _spawnAll() {
    // 6 ambient pedestrians (4 walkers + 2 crosswalk) + up to 4 scheduled recurring NPCs = max 10 total.
    const configs = [
      // Near sidewalk walkers (clear of Radweg z=2.58, signs z=3.2, clutter z=5.5)
      { role: 'walk',      gender: 'female', x: -21, z: 3.95,  dir: 1,  speed: 1.35, hasBackpack: true },
      { role: 'walk',      gender: 'male',   x: 16,  z: 3.95,  dir: -1, speed: 1.42, hasLaptopBag: true },
      // Far sidewalk walkers (outside Sparkasse, Café, EDEKA)
      { role: 'walk',      gender: 'female', x: -16, z: -8.1,  dir: 1,  speed: 1.28, hasBag: true },
      { role: 'walk',      gender: 'male',   x: 24,  z: -8.1,  dir: -1, speed: 1.20 },
      // Crosswalk NPCs (obey German Ampel strictly!)
      { role: 'crosswalk', gender: 'female', x: 1.6, z: 3.45,  targetSide: -1, speed: 1.32, hasBackpack: true },
      { role: 'crosswalk', gender: 'male',   x: 2.4, z: -7.1,  targetSide: 1,  speed: 1.26, hasBag: true }
    ];

    let femaleIdx = 0;
    let maleIdx = 0;
    configs.forEach((cfg, idx) => {
      const gender = cfg.gender === 'female' ? 'female' : 'male';
      const npcName = gender === 'female'
        ? FEMALE_NPC_NAMES[femaleIdx++ % FEMALE_NPC_NAMES.length]
        : MALE_NPC_NAMES[maleIdx++ % MALE_NPC_NAMES.length];

      const rig = this._createNpcMesh(idx, cfg);
      const y = 0.14;
      rig.group.position.set(cfg.x, y, cfg.z);
      if (cfg.role === 'walk') {
        rig.group.rotation.y = cfg.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else if (cfg.role === 'crosswalk') {
        rig.group.rotation.y = cfg.targetSide < 0 ? Math.PI : 0;
      }
      this._root.add(rig.group);

      const npc = {
        ...rig,
        ...cfg,
        gender,
        name: npcName,
        isRecurring: false,
        charId: null,
        slotKey: null,
        y,
        phase: Math.random() * Math.PI * 2,
        idleTimer: Math.random() * 5,
        greeted: false,
        boarded: false,
        crossing: false,
        _removed: false,
        glbRoot: null,
        mixer: null,
        actions: null,
        activeActionKey: null
      };
      this._npcs.push(npc);
      this._attachRealisticHuman(npc, idx);
    });

    // Spawn any recurring characters currently on-schedule for the street immediately on mount.
    this._syncRecurringSchedule(null, null, true);
  }

  _spawnRecurringNpc(charId, slot) {
    if (!charId || !slot || this._recurringMap.has(charId)) return;
    const def = RECURRING_CHARACTERS[charId];
    if (!def) return;

    const app = def.appearance;
    const rig = this._createNpcMesh(app.idx, {
      idx: app.idx,
      shirtCol: app.shirtCol,
      pantsCol: app.pantsCol,
      skinCol: app.skinCol,
      hairCol: app.hairCol,
      capCol: app.capCol,
      collarCol: app.collarCol,
      hairStyle: app.hairStyle,
      glasses: app.glasses,
      hasBackpack: Boolean(slot.hasBackpack),
      hasLaptopBag: Boolean(app.hasLaptopBag),
      hasBag: Boolean(slot.hasBag),
      hasPhone: Boolean(slot.hasPhone)
    });

    const y = typeof slot.y === 'number' ? slot.y : 0.14;
    rig.group.position.set(slot.x, y, slot.z);
    rig.group.rotation.y = slot.yaw || 0;
    this._root.add(rig.group);

    const npc = {
      ...rig,
      role: slot.role || 'recurringWait',
      gender: def.gender,
      name: def.name,
      isRecurring: true,
      charId,
      slotKey: slot.slotKey,
      x: slot.x,
      z: slot.z,
      y,
      yaw: slot.yaw || 0,
      hasBackpack: Boolean(slot.hasBackpack),
      hasBag: Boolean(slot.hasBag),
      hasPhone: Boolean(slot.hasPhone),
      boardsBus: Boolean(slot.boardsBus),
      glbTint: app.glbTint,
      phase: (app.idx % 7) * 0.65,
      idleTimer: (app.idx % 5) * 0.8,
      greeted: false,
      boarded: false,
      crossing: false,
      _removed: false,
      glbRoot: null,
      mixer: null,
      actions: null,
      activeActionKey: null
    };

    this._npcs.push(npc);
    this._recurringMap.set(charId, npc);
    this._attachRealisticHuman(npc, app.idx);
  }

  _removeRecurringNpc(charId) {
    const npc = this._recurringMap.get(charId);
    if (!npc) return;
    npc._removed = true;
    this._recurringMap.delete(charId);
    if (npc.mixer) {
      npc.mixer.stopAllAction();
      if (npc.glbRoot) npc.mixer.uncacheRoot(npc.glbRoot);
      npc.mixer = null;
    }
    this._root.remove(npc.group);
    const idx = this._npcs.indexOf(npc);
    if (idx !== -1) this._npcs.splice(idx, 1);
    npc.glbRoot = null;
    npc.actions = null;
  }

  _isSafeToChange(x, z, playerPos, playerYaw) {
    if (!playerPos) return true;
    const dx = x - playerPos.x;
    const dz = z - playerPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 12) return false;
    if (typeof playerYaw === 'number' && Number.isFinite(playerYaw) && dist < 24) {
      const fx = -Math.sin(playerYaw);
      const fz = -Math.cos(playerYaw);
      const dot = (dx * fx + dz * fz) / (dist || 1);
      if (dot > 0.2) return false;
    }
    return true;
  }

  _isNpcInteracting(npc, playerPos) {
    if (!npc) return false;
    if (npc.isRecurring && this._activeDialogueCharId === npc.charId) {
      return true;
    }
    if (npc.isRecurring && this._interactionLockId === npc.charId && this._interactionLockTimer > 0) {
      return true;
    }
    if (playerPos && Math.hypot(playerPos.x - npc.x, playerPos.z - npc.z) < 3.4) {
      return true;
    }
    return false;
  }

  markInteracting(npc, durationSec = 4.5, opts = {}) {
    if (!npc || !npc.isRecurring || !npc.charId) return;
    if (opts && opts.locked) {
      this._activeDialogueCharId = npc.charId;
      return;
    }
    this._interactionLockId = npc.charId;
    this._interactionLockTimer = Math.max(this._interactionLockTimer, durationSec);
  }

  lockNpc(charId) {
    if (!charId) return;
    this._activeDialogueCharId = charId;
    this._interactionLockId = charId;
    this._interactionLockTimer = Math.max(this._interactionLockTimer, 6.0);
  }

  releaseInteraction(charId = null) {
    if (!charId || this._activeDialogueCharId === charId) {
      this._activeDialogueCharId = null;
    }
    if (!charId || this._interactionLockId === charId) {
      this._interactionLockTimer = Math.min(this._interactionLockTimer, 1.5);
      if (!charId) {
        this._interactionLockId = null;
        this._interactionLockTimer = 0;
      }
    }
  }

  _syncRecurringSchedule(playerPos, playerYaw, force = false) {
    let pending = false;
    const clock = getScheduleClockSnapshot();

    for (let i = 0; i < STREET_RECURRING_IDS.length; i++) {
      const charId = STREET_RECURRING_IDS[i];
      const slot = getRecurringCharacterSlot(charId, 'street', clock);
      const existing = this._recurringMap.get(charId) || null;

      if (!slot) {
        if (!existing) continue;
        if (existing.boarded) {
          this._removeRecurringNpc(charId);
          continue;
        }
        if (force || (!this._isNpcInteracting(existing, playerPos) && this._isSafeToChange(existing.x, existing.z, playerPos, playerYaw))) {
          this._removeRecurringNpc(charId);
        } else {
          pending = true;
        }
        continue;
      }

      if (existing) {
        if (existing.slotKey === slot.slotKey) continue;
        // Different slot on the street: relocate only when out of view and not interacting.
        const canLeaveOld = force || (!this._isNpcInteracting(existing, playerPos) && this._isSafeToChange(existing.x, existing.z, playerPos, playerYaw));
        const canEnterNew = force || this._isSafeToChange(slot.x, slot.z, playerPos, playerYaw);
        if (canLeaveOld && canEnterNew) {
          this._removeRecurringNpc(charId);
          this._spawnRecurringNpc(charId, slot);
        } else {
          pending = true;
        }
        continue;
      }

      // Not yet spawned: spawn only if safe (out of view / far from player) or initial mount.
      if (force || this._isSafeToChange(slot.x, slot.z, playerPos, playerYaw)) {
        this._spawnRecurringNpc(charId, slot);
      } else {
        pending = true;
      }
    }

    this._hasPendingScheduleChange = pending;
  }

  _switchAction(npc, targetKey) {
    if (!npc.actions || !targetKey || npc.activeActionKey === targetKey) return;
    const next = npc.actions[targetKey];
    if (!next) return;
    const prev = npc.activeActionKey ? npc.actions[npc.activeActionKey] : null;
    if (prev && prev !== next) prev.fadeOut(0.22);
    next.reset().fadeIn(0.22).play();
    npc.activeActionKey = targetKey;
  }

  getNearbyNpc(playerPos, maxDist = 2.45) {
    if (!playerPos) return null;
    let closest = null;
    let bestD = maxDist;
    for (let i = 0; i < this._npcs.length; i++) {
      const npc = this._npcs[i];
      if (npc.boarded) continue;
      const d = Math.hypot(playerPos.x - npc.x, playerPos.z - npc.z);
      if (d < bestD) {
        bestD = d;
        closest = npc;
      }
    }
    return closest;
  }

  getNearbyRecurringNpc(playerPos, maxDist = 2.65) {
    if (!playerPos) return null;
    let closest = null;
    let bestD = maxDist;
    for (let i = 0; i < this._npcs.length; i++) {
      const npc = this._npcs[i];
      if (!npc.isRecurring || npc.boarded) continue;
      const d = Math.hypot(playerPos.x - npc.x, playerPos.z - npc.z);
      if (d < bestD) {
        bestD = d;
        closest = npc;
      }
    }
    return closest;
  }

  getGreetingLine(npc, { hour = 9, rain = 0, lang = 'ar' } = {}) {
    if (npc && npc.isRecurring && npc.charId) {
      const { dow } = getScheduleClockSnapshot();
      return getRecurringGreeting(npc.charId, { dow, hour, rain, lang });
    }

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

  update(dt, { pedGreen = true, rain = 0, busState = 'hidden', playerPos = null, playerYaw = null } = {}) {
    if (this._interactionLockTimer > 0) {
      this._interactionLockTimer = Math.max(0, this._interactionLockTimer - dt);
      if (this._interactionLockTimer === 0) this._interactionLockId = null;
    }

    // Throttled schedule sync inside existing RAF update loop (zero setInterval, zero per-frame allocations).
    this._scheduleAccum += dt;
    const syncInterval = this._hasPendingScheduleChange ? 1.5 : 5.0;
    if (this._scheduleAccum >= syncInterval) {
      this._scheduleAccum = 0;
      this._syncRecurringSchedule(playerPos, playerYaw, false);
    }

    for (let i = 0; i < this._npcs.length; i++) {
      const npc = this._npcs[i];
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
          npc.idleTimer += dt;
          if (!npc.glbRoot && npc.head) {
            npc.head.rotation.y = Math.sin(npc.idleTimer * 1.1) * 0.35;
          }
        }
        const onSidewalk = npc.z > 2.02 || npc.z < -6.22;
        const targetY = onSidewalk ? 0.14 : 0.0;
        npc.y += (targetY - npc.y) * Math.min(1, dt * 12);
      } else if (npc.role === 'busWait') {
        npc.idleTimer += dt;
        const lockedForTalk = npc.isRecurring && this._activeDialogueCharId === npc.charId;
        if (lockedForTalk && playerPos) {
          const tx = playerPos.x - npc.x;
          const tz = playerPos.z - npc.z;
          if (tx * tx + tz * tz > 0.04) {
            const targetYaw = Math.atan2(tx, tz);
            const diff = Math.atan2(Math.sin(targetYaw - npc.group.rotation.y), Math.cos(targetYaw - npc.group.rotation.y));
            npc.group.rotation.y += diff * Math.min(1, dt * 6);
          }
        } else if (npc.boardsBus && busState === 'boarding') {
          // Walk toward Bus 42 front door (x ≈ 14.6, z ≈ 1.65) and board!
          const tx = 14.6;
          const tz = 1.65;
          const dx = tx - npc.x;
          const dz = tz - npc.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.45) {
            npc.boarded = true;
            npc.group.visible = false;
            if (npc.mixer) npc.mixer.stopAllAction();
            continue;
          }
          npc.x += (dx / dist) * 1.4 * dt;
          npc.z += (dz / dist) * 1.4 * dt;
          npc.group.rotation.y = Math.atan2(dx, dz);
          moving = true;
        } else if (!npc.glbRoot && npc.head) {
          npc.head.rotation.y = Math.sin(npc.idleTimer * 0.8) * 0.22;
        }
      } else if (npc.role === 'recurringWait') {
        npc.idleTimer += dt;
        const lockedForTalk = npc.isRecurring && this._activeDialogueCharId === npc.charId;
        if (lockedForTalk && playerPos) {
          const tx = playerPos.x - npc.x;
          const tz = playerPos.z - npc.z;
          if (tx * tx + tz * tz > 0.04) {
            const targetYaw = Math.atan2(tx, tz);
            const diff = Math.atan2(Math.sin(targetYaw - npc.group.rotation.y), Math.cos(targetYaw - npc.group.rotation.y));
            npc.group.rotation.y += diff * Math.min(1, dt * 6);
          }
        } else if (!npc.glbRoot && npc.head) {
          npc.head.rotation.y = Math.sin(npc.idleTimer * 0.72 + npc.phase) * 0.2;
        }
      }

      if (npc.mixer) {
        // Real motion-captured GLB animation cross-fade (natural hip bob already inside clip)
        const targetKey = moving ? 'walk' : (npc.hasPhone && npc.actions?.phone ? 'phone' : 'idle');
        this._switchAction(npc, targetKey);
        npc.mixer.update(dt);
        npc.group.position.set(npc.x, npc.y, npc.z);
        if (npc.shadow) npc.shadow.position.y = 0.012;
      } else if (moving) {
        // Fallback limb swing while GLB loads
        npc.phase += dt * 7.8;
        const sw = Math.sin(npc.phase) * 0.52;
        const bob = Math.abs(Math.sin(npc.phase)) * 0.03;
        npc.legL.rotation.x = sw;
        npc.legR.rotation.x = -sw;
        npc.armL.rotation.x = -sw * 0.62;
        if (!npc.hasPhone) npc.armR.rotation.x = sw * 0.62;
        npc.group.position.set(npc.x, npc.y + bob, npc.z);
        if (npc.shadow) npc.shadow.position.y = 0.012 - bob;
      } else {
        npc.legL.rotation.x *= 0.85;
        npc.legR.rotation.x *= 0.85;
        npc.armL.rotation.x *= 0.85;
        if (!npc.hasPhone) npc.armR.rotation.x *= 0.85;
        npc.group.position.set(npc.x, npc.y, npc.z);
        if (npc.shadow) npc.shadow.position.y = 0.012;
      }

      if (npc.umbrella) npc.umbrella.visible = false;
    }
  }

  dispose() {
    this._root.userData._disposed = true;
    this._recurringMap.clear();
    this._interactionLockId = null;
    this._interactionLockTimer = 0;
    this._activeDialogueCharId = null;
    this._hasPendingScheduleChange = false;
    for (let i = 0; i < this._npcs.length; i++) {
      const npc = this._npcs[i];
      npc._removed = true;
      if (npc.mixer) {
        npc.mixer.stopAllAction();
        if (npc.glbRoot) npc.mixer.uncacheRoot(npc.glbRoot);
        npc.mixer = null;
      }
    }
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
