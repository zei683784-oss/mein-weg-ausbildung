import * as THREE from 'three';
import { timeSystem } from './TimeSystem.js';

/* ============================================================================
 * GermanNightAtmosphere.js
 * Dynamic Dusk & Night Lighting Atmosphere for the German Street (zero edits
 * to GermanStreetScene.js!):
 *  - Automatically tracks game time (Day -> Golden Sunset -> Deep German Night)
 *  - Twinkling 3D Starfield dome + Glowing Moon (soft Bloom halo!)
 *  - Warm amber German streetlamp glow lanterns + glowing asphalt light pools
 *    + 3 pre-allocated PointLights (zero shader recompile stutters!)
 *  - Harmonizes seamlessly with GermanWeatherSystem (Rain + Night reflections!)
 *  - Compact preview chip above the weather pill (Auto / Sunset / Night)
 * ============================================================================ */

const TIME_MODES = ['auto', 'dusk', 'night'];
const TIME_MODE_LABELS = {
  auto:  { icon: '🕒', text: 'جو تلقائي', col: '#e2e8f0' },
  dusk:  { icon: '🌆', text: 'غروب ألماني', col: '#fb923c' },
  night: { icon: '🌙', text: 'ليل وإنارة', col: '#93c5fd' }
};

const _duskSky = new THREE.Color('#c87659');
const _nightSky = new THREE.Color('#0b1428');
const _rainNightSky = new THREE.Color('#0d1726');
const _duskFog = new THREE.Color('#b06c5c');
const _nightFog = new THREE.Color('#0f1a33');
const _duskSun = new THREE.Color('#ff9a52');
const _nightSun = new THREE.Color('#4f74b8');
const _tmpCol = new THREE.Color();

function createLightPoolTex() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const rad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  rad.addColorStop(0.0, 'rgba(255, 224, 150, 0.85)');
  rad.addColorStop(0.38, 'rgba(251, 191, 36, 0.36)');
  rad.addColorStop(0.75, 'rgba(245, 158, 11, 0.10)');
  rad.addColorStop(1.0, 'rgba(245, 158, 11, 0.0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function createStarTex() {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const g = c.getContext('2d');
  const rad = g.createRadialGradient(16, 16, 1, 16, 16, 14);
  rad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  rad.addColorStop(0.45, 'rgba(219, 234, 254, 0.65)');
  rad.addColorStop(1, 'rgba(219, 234, 254, 0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

/**
 * Returns { dusk: 0..1, night: 0..1 } smoothly for any 24h value.
 */
function computeAtmosphereFactors(hour) {
  let dusk = 0;
  let night = 0;

  // Evening transition: 17:30 -> 20:30
  if (hour >= 17.5 && hour < 19.2) {
    dusk = (hour - 17.5) / 1.7;
  } else if (hour >= 19.2 && hour < 20.8) {
    const t = (hour - 19.2) / 1.6;
    dusk = 1 - t;
    night = t;
  } else if (hour >= 20.8 || hour < 5.2) {
    night = 1;
  } else if (hour >= 5.2 && hour < 6.5) {
    // Early dawn transition
    const t = (hour - 5.2) / 1.3;
    night = 1 - t;
    dusk = t * 0.7;
  } else if (hour >= 6.5 && hour < 7.6) {
    dusk = (1 - (hour - 6.5) / 1.1) * 0.7;
  }

  return {
    dusk: Math.max(0, Math.min(1, dusk)),
    night: Math.max(0, Math.min(1, night))
  };
}

export function attachGermanNightAtmosphere(scene, renderer = null, { preset = 'street', weather = null } = {}) {
  if (!scene || preset !== 'street') return { dispose() {} };

  let disposed = false;
  let mode = 'auto';
  let rafId = null;
  let lastEval = 0;

  const geos = [];
  const mats = [];
  const texs = [];
  const gTrack = (g) => { geos.push(g); return g; };
  const mTrack = (m) => { mats.push(m); return m; };

  /* ---------------- Snapshot Original Street Lights & Sky ---------------- */

  const origBg = scene.background instanceof THREE.Color ? scene.background.clone() : new THREE.Color('#8ec5f5');
  const origFogColor = scene.fog?.color ? scene.fog.color.clone() : null;

  const dirLights = [];
  const ambLights = [];
  scene.traverse((obj) => {
    if (obj.isDirectionalLight) {
      dirLights.push({ light: obj, intensity: obj.intensity, color: obj.color.clone() });
    } else if (obj.isAmbientLight || obj.isHemisphereLight) {
      ambLights.push({ light: obj, intensity: obj.intensity });
    }
  });

  /* ---------------- 3D Night Sky, Moon & Warm Streetlamp Pools ---------------- */

  const nightGroup = new THREE.Group();
  nightGroup.name = 'azubi-german-night-atmosphere';
  scene.add(nightGroup);

  // 1. Twinkling Starfield Dome
  const STAR_COUNT = 240;
  const starPos = new Float32Array(STAR_COUNT * 3);
  for (let i = 0; i < STAR_COUNT; i++) {
    const theta = Math.random() * Math.PI * 2;
    const r = 28 + Math.random() * 44;
    starPos[i * 3 + 0] = Math.cos(theta) * r;
    starPos[i * 3 + 1] = 24 + Math.random() * 24;
    starPos[i * 3 + 2] = Math.sin(theta) * r;
  }
  const starGeo = gTrack(new THREE.BufferGeometry());
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starTex = createStarTex();
  texs.push(starTex);
  const starMat = mTrack(new THREE.PointsMaterial({
    map: starTex,
    color: '#e0f2fe',
    size: 0.72,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  }));
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  nightGroup.add(stars);

  // 2. Soft Glowing Moon
  const moonMat = mTrack(new THREE.MeshBasicMaterial({
    color: '#fef3c7',
    transparent: true,
    opacity: 0,
    fog: false
  }));
  const moon = new THREE.Mesh(gTrack(new THREE.SphereGeometry(2.1, 16, 12)), moonMat);
  moon.position.set(-28, 32, -38);
  nightGroup.add(moon);

  // 3. Warm German Streetlamp Glow Orbs + Glowing Asphalt Pools along Lindenstraße
  const poolTex = createLightPoolTex();
  texs.push(poolTex);

  const lampOrbMat = mTrack(new THREE.MeshBasicMaterial({
    color: '#fde68a',
    transparent: true,
    opacity: 0
  }));
  const poolMat = mTrack(new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  }));

  const orbGeo = gTrack(new THREE.SphereGeometry(0.24, 10, 8));
  const poolGeo = gTrack(new THREE.PlaneGeometry(5.6, 5.6));

  // Streetlamp positions aligned cleanly along both Lindenstraße curbs
  const lampXs = [-24, -14, -4, 6, 16, 26];
  const lampZs = [-4.2, 6.4];
  for (const lx of lampXs) {
    for (const lz of lampZs) {
      const orb = new THREE.Mesh(orbGeo, lampOrbMat);
      orb.position.set(lx, 4.45, lz);
      nightGroup.add(orb);

      const pool = new THREE.Mesh(poolGeo, poolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(lx, 0.022, lz);
      pool.renderOrder = 2;
      nightGroup.add(pool);
    }
  }

  // 4. Three Real Pre-Allocated Warm PointLights (Zero runtime shader recompile!)
  const warmLights = [
    { x: -1.5, y: 3.9, z: 5.0 },  // Apartment & Pfandautomat area
    { x: 10.0, y: 3.9, z: -2.0 }, // Shops & EDEKA frontage
    { x: -12.0, y: 3.9, z: 1.5 }  // Bus stop / street stretch
  ].map(({ x, y, z }) => {
    const pt = new THREE.PointLight('#ffb84d', 0, 17, 1.45);
    pt.position.set(x, y, z);
    nightGroup.add(pt);
    return pt;
  });

  /* ---------------- Compact Time-of-Day Preview Chip ---------------- */

  const hostParent = renderer?.domElement?.parentElement?.parentElement || document.body;
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.dir = 'rtl';
  chip.style.cssText = `
    position: absolute;
    bottom: calc(48px + env(safe-area-inset-bottom, 0px));
    left: 50%;
    transform: translateX(-50%);
    z-index: 9;
    background: rgba(15, 23, 42, 0.76);
    border: 1px solid rgba(148, 163, 184, 0.34);
    backdrop-filter: blur(8px);
    color: #f8fafc;
    padding: 4px 10px;
    border-radius: 999px;
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    font-size: 0.68rem;
    font-weight: 800;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    cursor: pointer;
    pointer-events: auto !important;
    touch-action: manipulation;
    white-space: nowrap;
  `;

  const updateChipLabel = () => {
    const m = TIME_MODE_LABELS[mode];
    chip.innerHTML = `<span>${m.icon}</span><span style="color:${m.col};">${m.text}</span>`;
    chip.style.borderColor =
      mode === 'night' ? 'rgba(147, 197, 253, 0.65)' :
      mode === 'dusk' ? 'rgba(251, 146, 60, 0.65)' :
      'rgba(148, 163, 184, 0.34)';
  };

  chip.addEventListener('pointerdown', (e) => e.stopPropagation());
  chip.addEventListener('click', (e) => {
    e.stopPropagation();
    mode = TIME_MODES[(TIME_MODES.indexOf(mode) + 1) % TIME_MODES.length];
    updateChipLabel();
    applyAtmosphere(performance.now(), true);
  });
  updateChipLabel();
  hostParent.appendChild(chip);

  /* ---------------- Apply Atmosphere Frame Update ---------------- */

  let wasActiveOverride = false;

  const applyAtmosphere = (now, force = false) => {
    if (disposed) return;
    if (!force && now - lastEval < 180) return;
    lastEval = now;

    const hour =
      mode === 'dusk' ? 18.85 :
      mode === 'night' ? 22.5 :
      timeSystem.getNormalizedDayTime() * 24;

    const { dusk, night } = computeAtmosphereFactors(hour);
    const lampStrength = Math.min(1, dusk * 0.65 + night * 1.0);
    const isRainy = weather?.getMode?.() === 'rainy';

    // Show/hide 3D night props smoothly
    const showNightLayer = lampStrength > 0.04;
    nightGroup.visible = showNightLayer;

    if (showNightLayer) {
      const twinkle = 0.88 + Math.sin(now * 0.0024) * 0.12;
      starMat.opacity = isRainy ? night * 0.15 : night * 0.85 * twinkle;
      moonMat.opacity = isRainy ? night * 0.25 : night * 0.92;
      lampOrbMat.opacity = lampStrength * 0.95;
      poolMat.opacity = lampStrength * (isRainy ? 0.68 : 0.44);

      const lightIntensity = lampStrength * (isRainy ? 2.45 : 1.95);
      for (let i = 0; i < warmLights.length; i++) {
        warmLights[i].intensity = lightIntensity;
      }

      // Blend Sky & Fog to Golden Dusk or Deep German Night
      if (scene.background instanceof THREE.Color) {
        _tmpCol.copy(origBg);
        if (dusk > 0.01) _tmpCol.lerp(_duskSky, dusk * 0.85);
        if (night > 0.01) _tmpCol.lerp(isRainy ? _rainNightSky : _nightSky, night);
        scene.background.copy(_tmpCol);
      }

      if (scene.fog?.color && origFogColor) {
        _tmpCol.copy(origFogColor);
        if (dusk > 0.01) _tmpCol.lerp(_duskFog, dusk * 0.82);
        if (night > 0.01) _tmpCol.lerp(_nightFog, night);
        scene.fog.color.copy(_tmpCol);
      }

      // Adapt sun & ambient intensities
      for (const d of dirLights) {
        _tmpCol.copy(d.color);
        if (dusk > 0.01) _tmpCol.lerp(_duskSun, dusk * 0.85);
        if (night > 0.01) _tmpCol.lerp(_nightSun, night * 0.9);
        d.light.color.copy(_tmpCol);
        const mult = (1 - night * 0.72) * (isRainy ? 0.65 : 1);
        d.light.intensity = d.intensity * Math.max(0.18, mult);
      }
      for (const a of ambLights) {
        a.light.intensity = a.intensity * (1 - night * 0.56);
      }
      wasActiveOverride = true;
    } else if (wasActiveOverride) {
      // Cleanly restore daytime atmosphere & let weather re-apply if active
      wasActiveOverride = false;
      for (const d of dirLights) {
        d.light.color.copy(d.color);
        d.light.intensity = d.intensity;
      }
      for (const a of ambLights) {
        a.light.intensity = a.intensity;
      }
      if (weather?.setMode && weather?.getMode) {
        weather.setMode(weather.getMode());
      } else {
        if (scene.background instanceof THREE.Color) scene.background.copy(origBg);
        if (scene.fog?.color && origFogColor) scene.fog.color.copy(origFogColor);
      }
    }
  };

  const tick = (now) => {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    applyAtmosphere(now, false);
  };

  applyAtmosphere(performance.now(), true);
  rafId = requestAnimationFrame(tick);

  return {
    setMode(next) {
      if (!TIME_MODES.includes(next)) return;
      mode = next;
      updateChipLabel();
      applyAtmosphere(performance.now(), true);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      chip.remove();
      nightGroup.parent?.remove(nightGroup);
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    }
  };
}
