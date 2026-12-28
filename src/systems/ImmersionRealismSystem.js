import * as THREE from 'three';
import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { SCENE_ANCHORS } from '../core/SceneRegistry.js';
import {
  getSharedContactShadowGeo,
  getSharedContactShadowMaterial
} from '../core/GraphicsCache.js';
import { settingsSystem } from './SettingsSystem.js';
import { getSharedAudioContext, resumeSharedAudioContext } from './AudioAndPhone.js';
import { isFullScreenUIOverlayOpen } from './SmartThermalOptimizer.js';

const _camPos = new THREE.Vector3();
const _prevCamPos = new THREE.Vector3();
const _camDelta = new THREE.Vector3();
const _objPos = new THREE.Vector3();
const _objDelta = new THREE.Vector3();
const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();
const _activeVehicles = [];
const _activePeds = [];

function isOurAddonObject(obj) {
  let cur = obj;
  while (cur) {
    if (typeof cur.name === 'string' && cur.name.startsWith('azubi-')) return true;
    cur = cur.parent;
  }
  return false;
}

function getSfxGain() {
  const s = { ...(gameState.state?.settings || {}), ...(settingsSystem?.settings || {}) };
  if (s.muted) return 0;
  const norm = (v, def) => {
    if (typeof v !== 'number' || Number.isNaN(v)) return def;
    return Math.max(0, Math.min(1, v > 1 ? v / 100 : v));
  };
  const master = norm(s.masterVolume ?? s.master ?? s.volumeMaster ?? s.volume, 0.8);
  const sfx = norm(s.sfxVolume ?? s.sfx ?? s.volumeSfx, 0.72);
  return master * sfx;
}

function isFullscreen3DOverlayOpen() {
  return Boolean(
    document.querySelector('.pc3d-root, .sp3d-root, .vd-drive-root, .ed-root')
  );
}

export function attachImmersionRealism(scene, renderer = null, { preset = 'interior', weather = null } = {}) {
  if (!scene) return { dispose() {} };

  let disposed = false;
  let camera = null;
  let rafId = null;
  let lastNow = performance.now();
  let hasPrevCam = false;

  let audioCtx = null;
  let noiseBuf = null;
  let strideAccum = 0;
  let footSide = 0;

  const unlockAudio = () => {
    if (disposed) return;
    if (audioCtx && noiseBuf) {
      resumeSharedAudioContext?.();
      return;
    }
    try {
      audioCtx = resumeSharedAudioContext?.() || getSharedAudioContext?.();
      if (!audioCtx) return;
      const len = Math.floor(audioCtx.sampleRate * 0.25);
      noiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    } catch {
      audioCtx = null;
    }
  };

  let cachedSfxGain = getSfxGain();
  const unsubSettings = eventBus.on('settings:changed', () => {
    cachedSfxGain = getSfxGain();
  });

  const onGesture = () => unlockAudio();
  window.addEventListener('pointerdown', onGesture, { passive: true });
  window.addEventListener('keydown', onGesture, { passive: true });

  const playFootstep = (surface) => {
    const gainMult = cachedSfxGain;
    if (!audioCtx || !noiseBuf || audioCtx.state !== 'running' || gainMult <= 0.01) return;

    const now = audioCtx.currentTime;
    const pitchJitter = (footSide % 2 === 0 ? 1.0 : 0.93) * (0.97 + Math.random() * 0.06);
    footSide++;

    const playNoise = (freq, q, dur, vol, type = 'bandpass') => {
      const src = audioCtx.createBufferSource();
      src.buffer = noiseBuf;
      const flt = audioCtx.createBiquadFilter();
      flt.type = type;
      flt.frequency.setValueAtTime(freq * pitchJitter, now);
      flt.Q.value = q;
      const g = audioCtx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, vol * gainMult), now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(flt).connect(g).connect(audioCtx.destination);
      src.start(now, Math.random() * 0.1);
      src.stop(now + dur + 0.02);
    };

    const playThud = (f0, f1, dur, vol) => {
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f0 * pitchJitter, now);
      osc.frequency.exponentialRampToValueAtTime(f1 * pitchJitter, now + dur);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, vol * gainMult), now + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g).connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    };

    if (surface === 'wood') {
      playThud(128, 54, 0.065, 0.09);
      playNoise(560, 1.4, 0.045, 0.055);
    } else if (surface === 'tile') {
      playThud(215, 105, 0.04, 0.055);
      playNoise(1750, 2.0, 0.038, 0.065);
    } else if (surface === 'wet_asphalt') {
      playThud(102, 52, 0.055, 0.07);
      playNoise(1050, 1.1, 0.05, 0.065);
      playNoise(3300, 1.4, 0.07, 0.05, 'highpass');
    } else {
      playThud(105, 56, 0.055, 0.075);
      playNoise(1180, 1.3, 0.048, 0.065);
    }
  };

  const hiddenHands = [];
  const handTrackers = new Map();
  let handsScanDone = false;

  const hideHandObj = (obj) => {
    if (!obj || !obj.visible || isOurAddonObject(obj)) return;
    hiddenHands.push({ obj, prevVisible: obj.visible });
    obj.visible = false;
  };

  const scanStaticHands = (cam) => {
    if (!cam) return;
    if (preset === 'shop' || preset === 'office' || preset === 'street') {
      cam.traverse((obj) => {
        if (!obj || obj.name !== 'fps-hands-root') return;
        let hasHeld = false;
        obj.traverse((child) => {
          if (child?.userData?.holdAnchor?.children?.length > 0) hasHeld = true;
        });
        if (!hasHeld) hideHandObj(obj);
      });
      return;
    }
    if (preset !== 'interior') return;

    for (let i = 0; i < cam.children.length; i++) {
      const ch = cam.children[i];
      if (!ch || isOurAddonObject(ch) || ch.isLight) continue;
      hideHandObj(ch);
    }

    scene.traverse((obj) => {
      if (!obj || !obj.visible || obj === cam || isOurAddonObject(obj) || obj.isLight || obj.isCamera) return;
      const nm = String(obj.name || '').toLowerCase();
      if (/(^|[_-])(hand|hands|arm|arms|viewmodel|fpshand|leftarm|rightarm)/.test(nm)) {
        hideHandObj(obj);
      }
    });
  };

  const detectCameraLockedHands = (cam, camDelta) => {
    if (preset !== 'interior' || camDelta.lengthSq() < 0.00025) return;

    for (let i = 0; i < scene.children.length; i++) {
      const ch = scene.children[i];
      if (!ch || !ch.visible || ch === cam || isOurAddonObject(ch) || ch.isLight || ch.isCamera) continue;

      ch.getWorldPosition(_objPos);
      const dist = _objPos.distanceTo(_camPos);
      if (dist > 1.15) {
        handTrackers.delete(ch);
        continue;
      }

      let tr = handTrackers.get(ch);
      if (!tr) {
        _box.setFromObject(ch);
        _box.getSize(_size);
        const maxDim = Math.max(_size.x, _size.y, _size.z);
        if (!Number.isFinite(maxDim) || maxDim <= 0.02 || maxDim > 1.15) continue;
        tr = { prevPos: _objPos.clone(), lockStreak: 0 };
        handTrackers.set(ch, tr);
        continue;
      }

      _objDelta.copy(_objPos).sub(tr.prevPos);
      tr.prevPos.copy(_objPos);

      if (_objDelta.distanceTo(camDelta) < 0.025 && _objDelta.lengthSq() > 0.00015) {
        tr.lockStreak++;
        if (tr.lockStreak >= 3) {
          hideHandObj(ch);
          handTrackers.delete(ch);
        }
      } else {
        tr.lockStreak = 0;
      }
    }
  };

  const streetActors = new Map();
  const shadowGeo = preset === 'street' ? getSharedContactShadowGeo() : null;
  const shadowMat = preset === 'street' ? getSharedContactShadowMaterial(0.6) : null;
  const shadowMeshes = [];
  let streetScanCooldown = 0;

  const indexStreetCandidates = () => {
    if (preset !== 'street') return;

    const inspectNode = (obj, depth) => {
      if (!obj || !obj.visible || obj.isLight || obj.isCamera || isOurAddonObject(obj)) return;
      if (streetActors.has(obj)) return;

      if (obj.isGroup && obj.children.length > 0 && depth < 2) {
        obj.updateWorldMatrix(true, false);
        _box.setFromObject(obj);
        _box.getSize(_size);

        const maxXZ = Math.max(_size.x, _size.z);
        const isContainer = maxXZ > 15 || obj.children.length > 16;
        if (isContainer) {
          for (let i = 0; i < obj.children.length; i++) inspectNode(obj.children[i], depth + 1);
          return;
        }

        const isVehicleSized = maxXZ >= 2.1 && maxXZ <= 14.5 && _size.y >= 1.1 && _size.y <= 4.5 && _box.min.y < 0.6;
        const isPedSized = maxXZ >= 0.22 && maxXZ <= 1.35 && _size.y >= 1.1 && _size.y <= 2.25 && _box.min.y < 0.5;
        if (isVehicleSized || isPedSized) {
          obj.getWorldPosition(_objPos);
          streetActors.set(obj, {
            kind: 'unknown',
            candidate: isVehicleSized ? 'vehicle' : 'ped',
            prevPos: _objPos.clone(),
            curPos: _objPos.clone(),
            size: _size.clone(),
            box: _box.clone(),
            moveHits: 0,
            hasOwnShadow: Boolean(obj.userData?._hasContactShadow),
            shadowMesh: null
          });
        }
      }
    };

    for (let i = 0; i < scene.children.length; i++) {
      inspectNode(scene.children[i], 0);
    }
  };

  const attachShadowToVehicle = (vehObj, info) => {
    if (!shadowMat || !shadowGeo || info.shadowMesh || info.hasOwnShadow || vehObj.userData?._hasContactShadow) return;
    const mesh = new THREE.Mesh(shadowGeo, shadowMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.set(info.size.x * 1.08, info.size.z * 1.08, 1);
    mesh.position.set(info.prevPos.x, 0.024, info.prevPos.z);
    mesh.renderOrder = 1;
    mesh.name = 'azubi-veh-shadow';
    scene.add(mesh);
    shadowMeshes.push(mesh);
    info.shadowMesh = mesh;
  };

  const updateStreetRealism = (dt) => {
    if (preset !== 'street') return;
    streetScanCooldown -= dt;
    if (streetScanCooldown <= 0) {
      streetScanCooldown = 2.0;
      indexStreetCandidates();
    }

    _activeVehicles.length = 0;
    _activePeds.length = 0;

    for (const [obj, info] of streetActors.entries()) {
      if (!obj.parent || !obj.visible) continue;
      obj.getWorldPosition(_objPos);
      const moved = _objPos.distanceToSquared(info.prevPos);

      if (info.kind === 'unknown') {
        if (moved > 0.00003) {
          info.moveHits++;
          if (info.moveHits >= 3) {
            info.kind = info.candidate;
            if (info.kind === 'vehicle') attachShadowToVehicle(obj, info);
          }
        }
      }

      info.prevPos.copy(_objPos);
      info.curPos.copy(_objPos);

      if (info.kind === 'vehicle') {
        info.box.setFromObject(obj);
        _activeVehicles.push(info);
        if (info.shadowMesh) {
          info.box.getCenter(_center);
          info.shadowMesh.position.set(_center.x, 0.024, _center.z);
        }
      } else if (info.kind === 'ped') {
        _activePeds.push({ obj, pos: info.curPos });
      }
    }

    if (_activeVehicles.length > 0 && _activePeds.length > 0) {
      const k = Math.min(1, dt * 16);
      for (let p = 0; p < _activePeds.length; p++) {
        const ped = _activePeds[p];
        for (let v = 0; v < _activeVehicles.length; v++) {
          const vb = _activeVehicles[v].box;
          const padX = 0.85;
          const padZ = 0.55;

          if (
            ped.pos.x >= vb.min.x - padX &&
            ped.pos.x <= vb.max.x + padX &&
            ped.pos.z >= vb.min.z - padZ &&
            ped.pos.z <= vb.max.z + padZ
          ) {
            const midZ = (vb.min.z + vb.max.z) * 0.5;
            const targetZ = ped.pos.z >= midZ ? vb.max.z + padZ + 0.18 : vb.min.z - padZ - 0.18;
            const dz = targetZ - ped.pos.z;
            ped.obj.position.z += dz * k;
            ped.pos.z += dz * k;
          }
        }
      }
    }
  };

  let lastCamScan = -1000;
  const tick = (now) => {
    if (disposed) return;
    if (document.hidden) {
      rafId = null;
      lastNow = now;
      return;
    }
    rafId = requestAnimationFrame(tick);
    if (isFullScreenUIOverlayOpen() || isFullscreen3DOverlayOpen()) {
      lastNow = now;
      return;
    }

    const dt = Math.min(Math.max((now - lastNow) / 1000, 0.001), 0.05);
    lastNow = now;

    if (!camera) {
      if (now - lastCamScan < 600) return;
      lastCamScan = now;
      scene.traverse((o) => {
        if (!camera && o && o.isCamera && o.isPerspectiveCamera) camera = o;
      });
      if (!camera) return;
    }

    if (!handsScanDone) {
      handsScanDone = true;
      scanStaticHands(camera);
    }

    camera.getWorldPosition(_camPos);

    if (hasPrevCam) {
      _camDelta.copy(_camPos).sub(_prevCamPos);
      detectCameraLockedHands(camera, _camDelta);

      const horizDist = Math.hypot(_camDelta.x, _camDelta.z);
      const horizSpeed = horizDist / dt;
      if (horizSpeed > 0.35 && horizSpeed < 8.5) {
        strideAccum += horizDist;
        if (strideAccum >= 0.72) {
          strideAccum = 0;
          let surface = 'tile';
          if (preset === 'interior') {
            surface = SCENE_ANCHORS.interior.isTileFloor(_camPos.x, _camPos.z) ? 'tile' : 'wood';
          } else if (preset === 'street') {
            surface = weather?.getMode?.() === 'rainy' ? 'wet_asphalt' : 'asphalt';
          }
          playFootstep(surface);
        }
      } else if (horizSpeed <= 0.1) {
        strideAccum = Math.min(strideAccum, 0.35);
      }
    }

    _prevCamPos.copy(_camPos);
    hasPrevCam = true;

    updateStreetRealism(dt);
  };

  const onVisibilityChange = () => {
    if (disposed) return;
    if (document.hidden) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    } else if (!rafId) {
      lastNow = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  if (!document.hidden) rafId = requestAnimationFrame(tick);

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
      unsubSettings?.();

      audioCtx = null;
      noiseBuf = null;

      for (let i = 0; i < hiddenHands.length; i++) {
        const h = hiddenHands[i];
        if (h.obj) h.obj.visible = h.prevVisible;
      }
      hiddenHands.length = 0;

      shadowMeshes.forEach((m) => m.parent?.remove(m));
      shadowMeshes.length = 0;
      streetActors.clear();
      handTrackers.clear();
    }
  };
}
