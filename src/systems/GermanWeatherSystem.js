import * as THREE from 'three';
import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { settingsSystem } from './SettingsSystem.js';
import { getSharedAudioContext, resumeSharedAudioContext } from './AudioAndPhone.js';
import { isFullScreenUIOverlayOpen } from './SmartThermalOptimizer.js';

/* ============================================================================
 * GermanWeatherSystem.js
 * Dynamic 3D German weather for street scenes (zero edits to GermanStreetScene):
 *  - Single draw-call 3D slanted rain streaks following the player camera
 *  - Automatic wet reflective asphalt + glossy road puddles during rain
 *  - Sky/fog/sun mood adaptation + PostFX bloom sync
 *  - Gentle procedural Web Audio rain ambience (respects settings volume/mute)
 *  - Minimal bottom-center weather chip (tap to cycle Clear / Overcast / Rain)
 * ============================================================================ */

const WEATHER_MODES = ['clear', 'overcast', 'rainy'];
const WEATHER_META = {
  clear:    { icon: '☀️', label: 'صافي', temp: '17°C', color: '#fde047' },
  overcast: { icon: '☁️', label: 'غائم', temp: '12°C', color: '#cbd5e1' },
  rainy:    { icon: '🌧️', label: 'ماطر', temp: '8°C',  color: '#38bdf8' }
};

const _camPos = new THREE.Vector3();
const _box = new THREE.Box3();
const _size = new THREE.Vector3();

function pickInitialWeather() {
  const day = Number(gameState.state?.time?.day) || 1;
  const msgs = gameState.state?.career?.messages || [];
  const hasRainNotice = msgs.some((m) => m && m.day === day && String(m.from || '').includes('الطقس'));
  if (hasRainNotice) return 'rainy';

  const mod = day % 3;
  if (mod === 0) return 'rainy';
  if (mod === 2) return 'overcast';
  return 'clear';
}

function getRainVolume() {
  const s = { ...(gameState.state?.settings || {}), ...(settingsSystem?.settings || {}) };
  if (s.muted) return 0;
  const norm = (v, def) => {
    if (typeof v !== 'number' || Number.isNaN(v)) return def;
    return Math.max(0, Math.min(1, v > 1 ? v / 100 : v));
  };
  const master = norm(s.masterVolume ?? s.master ?? s.volume, 0.8);
  const music = norm(s.musicVolume ?? s.music ?? s.sfxVolume, 0.6);
  return master * music * 0.18;
}

export function attachGermanWeather(scene, renderer = null, { postFX = null } = {}) {
  if (!scene) return { dispose() {} };

  let disposed = false;
  let currentMode = 'clear';
  let rafId = null;
  let lastTime = performance.now();
  let cameraRef = null;

  /* ---------------- Snapshot Original Street Atmosphere ---------------- */

  const origBg = scene.background instanceof THREE.Color ? scene.background.clone() : null;
  const origFog = scene.fog
    ? { color: scene.fog.color.clone(), near: scene.fog.near, far: scene.fog.far }
    : null;

  const sunLights = [];
  const wetTargets = [];

  const captureSceneTargets = () => {
    const seenMat = new Set();
    scene.traverse((obj) => {
      if (obj.isCamera && !cameraRef) cameraRef = obj;

      if (obj.isDirectionalLight && sunLights.length < 2) {
        sunLights.push({
          light: obj,
          origIntensity: obj.intensity,
          origColor: obj.color.clone()
        });
      }

      // Detect street asphalt / sidewalk meshes near y = 0 for wet reflections
      if (obj.isMesh && obj.geometry && obj.material && !Array.isArray(obj.material)) {
        const m = obj.material;
        if (!m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial) return;
        if (seenMat.has(m)) return;

        obj.updateWorldMatrix(true, false);
        _box.setFromObject(obj);
        _box.getSize(_size);

        const isGroundSurface =
          _size.y <= 0.35 &&
          _box.max.y <= 0.32 &&
          _box.min.y >= -0.6 &&
          _size.x * _size.z >= 14;

        if (isGroundSurface) {
          seenMat.add(m);
          wetTargets.push({
            mat: m,
            roughness: Number.isFinite(m.roughness) ? m.roughness : 0.85,
            metalness: Number.isFinite(m.metalness) ? m.metalness : 0.05,
            envMapIntensity: Number.isFinite(m.envMapIntensity) ? m.envMapIntensity : 0.8,
            color: m.color ? m.color.clone() : null
          });
        }
      }
    });
  };
  captureSceneTargets();

  /* ---------------- 3D Slanted Rain Streaks (1 Draw Call!) ---------------- */

  const DROP_COUNT = 620;
  const VOL_XZ = 24;
  const VOL_Y = 13.5;

  const positions = new Float32Array(DROP_COUNT * 6);
  const speeds = new Float32Array(DROP_COUNT);
  const offsets = new Float32Array(DROP_COUNT * 3);

  for (let i = 0; i < DROP_COUNT; i++) {
    offsets[i * 3 + 0] = (Math.random() - 0.5) * VOL_XZ;
    offsets[i * 3 + 1] = Math.random() * VOL_Y;
    offsets[i * 3 + 2] = (Math.random() - 0.5) * VOL_XZ;
    speeds[i] = 13.5 + Math.random() * 5.0;
  }

  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const rainMat = new THREE.LineBasicMaterial({
    color: '#dbeafe',
    transparent: true,
    opacity: 0.44,
    depthWrite: false
  });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  rainLines.visible = false;
  scene.add(rainLines);

  /* ---------------- Glossy Rain Puddle Decals ---------------- */

  const puddlesGroup = new THREE.Group();
  puddlesGroup.visible = false;
  const puddleGeo = new THREE.CircleGeometry(1, 20);
  const puddleMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.04,
    metalness: 0.28,
    envMapIntensity: 1.9,
    transparent: true,
    opacity: 0.52,
    depthWrite: false
  });

  const puddleCoords = [
    [-1.8, 2.2, 0.95], [2.4, 3.8, 1.15], [-4.5, 6.2, 1.3], [5.2, 1.5, 1.0],
    [-8.5, 3.4, 1.25], [9.4, 4.1, 1.1], [-12.0, 2.0, 1.35], [14.0, 3.0, 1.2],
    [0.6, 8.2, 1.4], [-6.2, -1.5, 1.05], [7.8, -1.2, 1.15], [-16.0, 4.5, 1.3]
  ];
  for (const [px, pz, rad] of puddleCoords) {
    const p = new THREE.Mesh(puddleGeo, puddleMat);
    p.rotation.x = -Math.PI / 2;
    p.position.set(px, 0.016, pz);
    p.scale.set(rad, rad * 0.72, 1);
    puddlesGroup.add(p);
  }
  scene.add(puddlesGroup);

  /* ---------------- Procedural Rain Ambience (Web Audio) ---------------- */

  let audioCtx = null;
  let rainGain = null;
  let rainSource = null;

  const ensureRainAudio = () => {
    if (rainSource) {
      resumeSharedAudioContext?.();
      return;
    }
    try {
      audioCtx = resumeSharedAudioContext?.() || getSharedAudioContext?.();
      if (!audioCtx) return;

      const len = Math.floor(audioCtx.sampleRate * 2.5);
      const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.14) * 0.6;
      }

      rainSource = audioCtx.createBufferSource();
      rainSource.buffer = buf;
      rainSource.loop = true;

      const lowFilter = audioCtx.createBiquadFilter();
      lowFilter.type = 'lowpass';
      lowFilter.frequency.value = 1850;

      const highFilter = audioCtx.createBiquadFilter();
      highFilter.type = 'highpass';
      highFilter.frequency.value = 260;

      rainGain = audioCtx.createGain();
      rainGain.gain.value = 0.0001;

      rainSource.connect(lowFilter);
      lowFilter.connect(highFilter);
      highFilter.connect(rainGain);
      rainGain.connect(audioCtx.destination);
      rainSource.start();
    } catch {
      // Ignore Web Audio failures
    }
  };

  const syncRainSound = (rainy) => {
    if (rainy) ensureRainAudio();
    if (!audioCtx || !rainGain) return;
    const targetVol = rainy ? Math.max(0.0001, getRainVolume()) : 0.0001;
    rainGain.gain.setTargetAtTime(targetVol, audioCtx.currentTime, 0.35);
  };

  /* ---------------- Compact Bottom-Center Weather Pill ---------------- */

  const hostParent = renderer?.domElement?.parentElement?.parentElement || document.body;
  const pill = document.createElement('button');
  pill.type = 'button';
  pill.dir = 'rtl';
  pill.style.cssText = `
    position: absolute;
    bottom: calc(74px + env(safe-area-inset-bottom, 0px));
    left: 50%;
    transform: translateX(-50%);
    z-index: 9;
    background: rgba(15, 23, 42, 0.78);
    border: 1px solid rgba(148, 163, 184, 0.36);
    backdrop-filter: blur(8px);
    color: #f8fafc;
    padding: 5px 11px;
    border-radius: 999px;
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    font-size: 0.71rem;
    font-weight: 800;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    cursor: pointer;
    pointer-events: auto !important;
    touch-action: manipulation;
    white-space: nowrap;
  `;
  pill.addEventListener('pointerdown', (e) => e.stopPropagation());
  pill.addEventListener('click', (e) => {
    e.stopPropagation();
    const nextIdx = (WEATHER_MODES.indexOf(currentMode) + 1) % WEATHER_MODES.length;
    setMode(WEATHER_MODES[nextIdx]);
  });
  hostParent.appendChild(pill);

  const onUserGesture = () => {
    if (!disposed && currentMode === 'rainy') syncRainSound(true);
  };
  window.addEventListener('pointerdown', onUserGesture, { passive: true });
  const unsubSettings = eventBus.on('settings:changed', () => {
    if (!disposed) syncRainSound(currentMode === 'rainy');
  });

  /* ---------------- Apply Weather State ---------------- */

  const setMode = (mode) => {
    if (disposed) return;
    currentMode = WEATHER_MODES.includes(mode) ? mode : 'clear';
    if (gameState?.state?.meta) {
      gameState.state.meta.currentWeather = currentMode;
    }
    const isRain = currentMode === 'rainy';
    const isCloudy = currentMode === 'overcast';
    const meta = WEATHER_META[currentMode];

    pill.innerHTML = `<span>${meta.icon}</span><span style="color:${meta.color};">${meta.label} · ${meta.temp}</span>`;
    pill.style.borderColor = isRain ? 'rgba(56, 189, 248, 0.65)' : 'rgba(148, 163, 184, 0.35)';

    rainLines.visible = isRain;
    puddlesGroup.visible = isRain;

    // 1. Sky & Fog atmosphere
    if (origBg && scene.background instanceof THREE.Color) {
      if (isRain) scene.background.set('#5f7086');
      else if (isCloudy) scene.background.set('#8999ad');
      else scene.background.copy(origBg);
    }
    if (origFog && scene.fog) {
      if (isRain) {
        scene.fog.color.set('#64768c');
        scene.fog.near = Math.min(origFog.near, 8);
        scene.fog.far = Math.min(origFog.far, 46);
      } else if (isCloudy) {
        scene.fog.color.set('#96a5b8');
        scene.fog.near = origFog.near;
        scene.fog.far = Math.min(origFog.far, 64);
      } else {
        scene.fog.color.copy(origFog.color);
        scene.fog.near = origFog.near;
        scene.fog.far = origFog.far;
      }
    }

    // 2. Sunlight adaptation
    for (const s of sunLights) {
      if (isRain) {
        s.light.intensity = s.origIntensity * 0.44;
        s.light.color.set('#b8cbe0');
      } else if (isCloudy) {
        s.light.intensity = s.origIntensity * 0.68;
        s.light.color.set('#dce6f2');
      } else {
        s.light.intensity = s.origIntensity;
        s.light.color.copy(s.origColor);
      }
    }

    // 3. Wet reflective asphalt & sidewalks
    for (const t of wetTargets) {
      if (isRain) {
        t.mat.roughness = Math.min(t.roughness, 0.18);
        t.mat.metalness = Math.max(t.metalness, 0.14);
        t.mat.envMapIntensity = Math.max(t.envMapIntensity, 1.55);
        if (t.color && t.mat.color) {
          t.mat.color.copy(t.color).multiplyScalar(0.76);
        }
      } else {
        t.mat.roughness = t.roughness;
        t.mat.metalness = t.metalness;
        t.mat.envMapIntensity = t.envMapIntensity;
        if (t.color && t.mat.color) {
          t.mat.color.copy(t.color);
        }
      }
      t.mat.needsUpdate = true;
    }

    postFX?.setWeatherMood?.({ rainy: isRain });
    syncRainSound(isRain);
  };

  /* ---------------- Animation Loop ---------------- */

  const tick = (now) => {
    if (disposed) return;
    if (document.hidden) {
      rafId = null;
      lastTime = now;
      return;
    }
    rafId = requestAnimationFrame(tick);
    if (isFullScreenUIOverlayOpen()) {
      lastTime = now;
      return;
    }
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    if (!rainLines.visible) return;

    if (!cameraRef) {
      scene.traverse((o) => {
        if (o.isCamera && !cameraRef) cameraRef = o;
      });
    }

    if (cameraRef) cameraRef.getWorldPosition(_camPos);
    else _camPos.set(0, 1.6, 0);

    const posAttr = rainGeo.attributes.position;
    const arr = posAttr.array;

    for (let i = 0; i < DROP_COUNT; i++) {
      let ox = offsets[i * 3 + 0];
      let oy = offsets[i * 3 + 1];
      let oz = offsets[i * 3 + 2];

      oy -= speeds[i] * dt;
      ox += 0.9 * dt;
      if (oy < 0.05) {
        oy = VOL_Y - Math.random() * 1.5;
        ox = (Math.random() - 0.5) * VOL_XZ;
        oz = (Math.random() - 0.5) * VOL_XZ;
      }

      offsets[i * 3 + 0] = ox;
      offsets[i * 3 + 1] = oy;
      offsets[i * 3 + 2] = oz;

      const wx = _camPos.x + ox;
      const wy = oy;
      const wz = _camPos.z + oz;

      const pIdx = i * 6;
      arr[pIdx + 0] = wx;
      arr[pIdx + 1] = wy;
      arr[pIdx + 2] = wz;
      arr[pIdx + 3] = wx + 0.055;
      arr[pIdx + 4] = wy - 0.52;
      arr[pIdx + 5] = wz + 0.035;
    }
    posAttr.needsUpdate = true;
  };

  const onVisibilityChange = () => {
    if (disposed) return;
    if (document.hidden) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (rainGain && audioCtx) rainGain.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.08);
    } else if (!rafId) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  setMode(pickInitialWeather());
  if (!document.hidden) rafId = requestAnimationFrame(tick);

  return {
    setMode,
    getMode: () => currentMode,
    dispose() {
      if (disposed) return;
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      window.removeEventListener('pointerdown', onUserGesture);
      unsubSettings?.();
      pill.remove();

      // Restore original street materials & atmosphere cleanly
      for (const t of wetTargets) {
        t.mat.roughness = t.roughness;
        t.mat.metalness = t.metalness;
        t.mat.envMapIntensity = t.envMapIntensity;
        if (t.color && t.mat.color) t.mat.color.copy(t.color);
        t.mat.needsUpdate = true;
      }

      scene.remove(rainLines);
      scene.remove(puddlesGroup);
      rainGeo.dispose();
      rainMat.dispose();
      puddleGeo.dispose();
      puddleMat.dispose();

      if (rainSource) {
        try { rainSource.stop(); } catch { /* ignore */ }
        try { rainSource.disconnect(); } catch { /* ignore */ }
        rainSource = null;
      }
      if (rainGain) {
        try { rainGain.disconnect(); } catch { /* ignore */ }
        rainGain = null;
      }
      audioCtx = null;
    }
  };
}
