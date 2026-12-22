import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { attachCinematicPostFX } from './CinematicPostFX.js';
import { attachRoomDepthAndDetails } from './RoomDepthAOSystem.js';
import { attachGermanPBRMaterials } from './GermanPBRMaterials.js';
import { attachGermanArchitectureKit } from './GermanArchitectureKit.js';
import { attachGermanWeather } from './GermanWeatherSystem.js';
import { attachSimulatorCameraFeel } from './SimulatorCameraFeel.js';
import { attachSimulatorCompass } from './SimulatorCompassHUD.js';
import { attachLivingWorld } from './LivingWorldEnhancer.js';
import { attachRoomLifestyle } from './RoomLifestyleSystem.js';
import { attachVehicleDrive } from './VehicleDriveSystem.js';
import { attachGermanSoundscape } from './GermanSoundscapeSystem.js';
import { attachGermanNightAtmosphere } from './GermanNightAtmosphere.js';
import { attachSimulatorEffects } from './SimulatorEffectsSystem.js';
import { attachWorldStations } from './WorldStationsSystem.js';
import { attachSimulatorCleanHUD } from './SimulatorCleanHUD.js';
import { attachGrabAndPlace3D } from './GrabAndPlace3DSystem.js';
import { attachImmersionRealism } from './ImmersionRealismSystem.js';
import { attachSmartThermalOptimizer } from './SmartThermalOptimizer.js';

/* ============================================================================
 * VisualUpgradePipeline.js
 * Authentic German 3D Simulator Hub — ZERO edits to legacy scene files:
 *  - Procedural German PBR Materials (Color + Sobel Normal + Roughness Maps)
 *  - Authentic German Architecture Kit (Gründerzeit cornices, geranium boxes,
 *    Litfaßsäule, Deutsche Post, Haltestelle H, Rayleigh Sky, Altbau Stuck/Radiator)
 *  - PBR Environment Maps + Contact Shadows + Corner AO + EDEKA Packaging
 *  - PostFX (Bloom + ACES + Vignette) + Auto Weather + Auto Dusk/Night Street
 *  - Procedural Soundscapes + Camera Feel + Clean Compass + Living World
 *  - Diegetic 3D Stations + 3D Grab/Place + Minimalist Radial HUD
 *  - Phase 1 Realism: Static Hand Hiding, Surface Footsteps & Street Anti-Clipping
 *  - Smart Thermal Optimizer (No-Blur WebView + Shadow Throttling)
 * ============================================================================ */

const gltfLoader = new GLTFLoader();
const missingModels = new Set();
const glbCache = new Map();

export const SUPPORTED_GLB_SLOTS = [
  'espresso.glb',
  'laptop.glb',
  'monitor.glb',
  'plant.glb',
  'chair.glb',
  'car.glb'
];

function getModelsBaseUrl() {
  const base =
    typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL
      ? import.meta.env.BASE_URL
      : './';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}models/`;
}

function safeAttach(fn) {
  try {
    return fn();
  } catch {
    return null;
  }
}

/* ---------------- Soft Grounding Contact Shadow Helper ---------------- */

export function createContactShadowHelper(parent) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');

  const rad = g.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.5);
  rad.addColorStop(0.0, 'rgba(10, 15, 28, 0.72)');
  rad.addColorStop(0.55, 'rgba(10, 15, 28, 0.34)');
  rad.addColorStop(1.0, 'rgba(10, 15, 28, 0.0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  const geo = new THREE.PlaneGeometry(1, 1);
  const mats = [];
  const meshes = [];

  return {
    add(x, z, w, d, opacity = 0.55, y = 0.008) {
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity,
        depthWrite: false
      });
      mats.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, y, z);
      mesh.scale.set(w, d, 1);
      mesh.renderOrder = 1;
      parent.add(mesh);
      meshes.push(mesh);
      return mesh;
    },
    dispose() {
      meshes.forEach((m) => m.parent?.remove(m));
      mats.forEach((m) => m.dispose());
      geo.dispose();
      tex.dispose();
    }
  };
}

/* ---------------- Procedural Micro-Grain Bump Texture ---------------- */

function createMicroBumpTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const d = img.data;

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < d.length; i += 4) {
    const v = Math.floor(112 + rand() * 32);
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

/* ---------------- Controlled PMREM Environment Scene ---------------- */

function buildEnvironmentScene(preset) {
  const envScene = new THREE.Scene();
  const geos = [];
  const mats = [];

  const addPanel = (geo, color, intensity, pos, rot = [0, 0, 0]) => {
    geos.push(geo);
    const mat = new THREE.MeshBasicMaterial({ color });
    if (intensity !== 1) mat.color.multiplyScalar(intensity);
    mats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    envScene.add(mesh);
  };

  if (preset === 'street') {
    const skyGeo = new THREE.SphereGeometry(28, 16, 12);
    geos.push(skyGeo);
    const skyMat = new THREE.MeshBasicMaterial({ color: '#78b4eb', side: THREE.BackSide });
    mats.push(skyMat);
    envScene.add(new THREE.Mesh(skyGeo, skyMat));

    addPanel(new THREE.PlaneGeometry(45, 45), '#4b5563', 0.85, [0, -8, 0], [-Math.PI / 2, 0, 0]);
    addPanel(new THREE.CircleGeometry(6, 16), '#fff4cf', 2.2, [-10, 14, -8], [0.7, 0.5, 0]);
    addPanel(new THREE.PlaneGeometry(24, 9), '#cbd5e1', 0.9, [0, 2, -16], [0, 0, 0]);
  } else {
    const isWarm = preset === 'interior';
    const wallCol = isWarm ? '#7c7368' : '#64748b';
    const floorCol = isWarm ? '#4c3a28' : '#334155';

    const roomGeo = new THREE.BoxGeometry(20, 12, 20);
    geos.push(roomGeo);
    const roomMat = new THREE.MeshBasicMaterial({ color: wallCol, side: THREE.BackSide });
    mats.push(roomMat);
    envScene.add(new THREE.Mesh(roomGeo, roomMat));

    addPanel(new THREE.PlaneGeometry(19, 19), floorCol, 0.9, [0, -5.8, 0], [-Math.PI / 2, 0, 0]);
    addPanel(new THREE.PlaneGeometry(6.5, 2.4), '#ffffff', 1.75, [-3.8, 5.8, -2], [Math.PI / 2, 0, 0]);
    addPanel(new THREE.PlaneGeometry(6.5, 2.4), '#e0f2fe', 1.65, [3.8, 5.8, 2.5], [Math.PI / 2, 0, 0]);
    addPanel(new THREE.PlaneGeometry(7.5, 4.8), isWarm ? '#fff7ed' : '#dbeafe', 1.85, [-9.8, 1.2, 0], [0, Math.PI / 2, 0]);
    addPanel(new THREE.PlaneGeometry(8, 3.6), '#93c5fd', 0.9, [9.8, 1.0, 0], [0, -Math.PI / 2, 0]);
  }

  return {
    envScene,
    cleanup() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    }
  };
}

function createEquirectangularEnvTex(preset) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');

  const grad = g.createLinearGradient(0, 0, 0, 256);
  if (preset === 'street') {
    grad.addColorStop(0.0, '#4f94db');
    grad.addColorStop(0.46, '#cfe6fb');
    grad.addColorStop(0.55, '#64748b');
    grad.addColorStop(1.0, '#334155');
  } else {
    grad.addColorStop(0.0, '#cbd5e1');
    grad.addColorStop(0.38, '#94a3b8');
    grad.addColorStop(0.58, '#64748b');
    grad.addColorStop(1.0, '#334155');
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 256);

  g.fillStyle = 'rgba(255, 255, 255, 0.85)';
  g.fillRect(50, 22, 130, 26);
  g.fillRect(320, 22, 130, 26);
  g.fillStyle = 'rgba(255, 248, 230, 0.88)';
  g.fillRect(96, 86, 98, 60);

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------------- Balanced Scene PBR Material Enhancer ---------------- */

export function enhanceSceneMaterials(scene, microBumpTex, envIntensity = 0.65) {
  if (!scene) return;
  const visited = new Set();

  scene.traverse((obj) => {
    if (!obj || !obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];

    for (const m of mats) {
      if (!m || visited.has(m)) continue;
      visited.add(m);
      if (!m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial) continue;
      if (m.userData && m.userData._pbrUpgraded) continue;

      m.userData = m.userData || {};
      m.userData._pbrUpgraded = true;

      const metal = Number(m.metalness) || 0;
      const rough = Number.isFinite(m.roughness) ? m.roughness : 0.72;
      const isGlass = Boolean(m.transparent && (m.opacity ?? 1) < 0.72);
      const isEmissiveBright = (Number(m.emissiveIntensity) || 0) > 0.75;

      if (isGlass) {
        m.envMapIntensity = 1.35 * envIntensity;
        m.roughness = Math.min(rough, 0.14);
      } else if (metal >= 0.4) {
        m.envMapIntensity = 1.2 * envIntensity;
      } else if (rough <= 0.42) {
        m.envMapIntensity = 0.65 * envIntensity;
      } else {
        m.envMapIntensity = 0.24 * envIntensity;
      }

      if (microBumpTex && !m.bumpMap && !m.normalMap && !isGlass && !isEmissiveBright && rough >= 0.35) {
        m.bumpMap = microBumpTex;
        m.bumpScale = metal >= 0.4 ? 0.005 : 0.012;
      }

      m.needsUpdate = true;
    }
  });
}

/* ---------------- Main Scene Visual Upgrade Entrypoint ---------------- */

export function applyVisualUpgrade(
  scene,
  renderer = null,
  { preset = 'interior', envIntensity = null, enhanceMaterials = true } = {}
) {
  if (!scene) return { envMap: null, dispose() {} };

  const intensity =
    typeof envIntensity === 'number'
      ? envIntensity
      : preset === 'street'
        ? 0.82
        : preset === 'shop'
          ? 0.65
          : 0.62;

  let renderTarget = null;
  let envTex = null;
  const microBumpTex = enhanceMaterials ? createMicroBumpTexture() : null;

  try {
    if (renderer && typeof THREE.PMREMGenerator === 'function') {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const built = buildEnvironmentScene(preset);
      renderTarget = pmrem.fromScene(built.envScene, 0.04);
      envTex = renderTarget.texture;
      built.cleanup();
      pmrem.dispose();

      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      if (!renderer.toneMappingExposure || renderer.toneMappingExposure > 1.06) {
        renderer.toneMappingExposure = preset === 'street' ? 1.02 : 0.98;
      }
    } else {
      envTex = createEquirectangularEnvTex(preset);
    }

    scene.environment = envTex;
    if (enhanceMaterials) {
      enhanceSceneMaterials(scene, microBumpTex, intensity);
    }
  } catch {
    // Graceful fallback if WebGL context does not support PMREM
  }

  // 1. Authentic German PBR Materials & Architectural Detailing
  const germanPbr = safeAttach(() => attachGermanPBRMaterials(scene, { preset }));
  const germanArch = safeAttach(() => attachGermanArchitectureKit(scene, { preset }));

  // 2. Core atmosphere & 3D systems
  const roomDepth = safeAttach(() => attachRoomDepthAndDetails(scene, { preset }));
  const roomLifestyle = safeAttach(() => attachRoomLifestyle(scene, renderer, { preset }));
  const livingWorld = safeAttach(() => attachLivingWorld(scene, { preset }));
  const postFX = safeAttach(() => attachCinematicPostFX(scene, renderer, { preset }));
  const camFeel = safeAttach(() => attachSimulatorCameraFeel(scene, renderer, { preset }));
  const compass = safeAttach(() => attachSimulatorCompass(scene, renderer, { preset }));
  const soundscape = safeAttach(() => attachGermanSoundscape(scene, renderer, { preset }));
  const simFx = safeAttach(() => attachSimulatorEffects(scene, renderer, { preset }));

  let weather = null;
  let nightAtmo = null;
  let vehicleDrive = null;
  if (preset === 'street') {
    weather = safeAttach(() => attachGermanWeather(scene, renderer, { postFX }));
    nightAtmo = safeAttach(() => attachGermanNightAtmosphere(scene, renderer, { preset, weather }));
    vehicleDrive = safeAttach(() => attachVehicleDrive(scene, renderer, { preset }));
  }

  // 3. Diegetic 3D Stations, Physical Grab/Carry/Place, Minimalist HUD & Phase 1 Realism
  const worldStations = safeAttach(() => attachWorldStations(scene, renderer, { preset }));
  const cleanHud = safeAttach(() => attachSimulatorCleanHUD(scene, renderer, { preset }));
  const grabPlace = safeAttach(() => attachGrabAndPlace3D(scene, renderer, { preset }));
  const immersion = safeAttach(() => attachImmersionRealism(scene, renderer, { preset, weather }));

  // 4. Runs LAST: mobile thermal optimizer
  const thermalOpt = safeAttach(() => attachSmartThermalOptimizer(scene, renderer, { preset }));

  const disposables = [
    thermalOpt, immersion, grabPlace, cleanHud, worldStations, vehicleDrive,
    nightAtmo, weather, simFx, soundscape, compass, camFeel, postFX,
    livingWorld, roomLifestyle, roomDepth, germanArch, germanPbr
  ];

  return {
    envMap: envTex,
    weather,
    nightAtmo,
    roomLifestyle,
    refreshMaterials() {
      if (enhanceMaterials) enhanceSceneMaterials(scene, microBumpTex, intensity);
      roomLifestyle?.sync3D?.();
      thermalOpt?.requestShadowRefresh?.();
    },
    dispose() {
      disposables.forEach((d) => {
        try { d?.dispose?.(); } catch { /* ignore */ }
      });
      if (scene.environment === envTex) scene.environment = null;
      if (renderTarget) {
        renderTarget.dispose();
        renderTarget = null;
      } else if (envTex) {
        envTex.dispose();
      }
      if (microBumpTex) microBumpTex.dispose();
    }
  };
}

/* ---------------- Drop-In GLB 3D Asset Loader ---------------- */

function normalizeAndFitModel(root, { targetHeight = null, targetWidth = null, envIntensity = 1.0 } = {}) {
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  let scale = 1;
  if (targetHeight && size.y > 0.0001) scale = targetHeight / size.y;
  else if (targetWidth && size.x > 0.0001) scale = targetWidth / size.x;

  root.scale.multiplyScalar(scale);
  box.setFromObject(root);
  box.getCenter(center);

  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= box.min.y;

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((m) => {
      if (m && (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) {
        m.envMapIntensity = envIntensity;
        m.needsUpdate = true;
      }
    });
  });

  return root;
}

export async function tryLoadGLBModel(
  modelName,
  {
    parent = null,
    fallbackGroup = null,
    targetHeight = null,
    targetWidth = null,
    position = [0, 0, 0],
    rotationY = 0,
    envIntensity = 1.0
  } = {}
) {
  const clean = String(modelName || '').replace(/\.glb$/i, '').trim();
  if (!clean || missingModels.has(clean)) return null;

  const url = `${getModelsBaseUrl()}${clean}.glb`;

  try {
    let baseScene = glbCache.get(clean);
    if (!baseScene) {
      const resp = await fetch(url);
      const ct = String(resp.headers.get('content-type') || '').toLowerCase();
      if (!resp.ok || ct.includes('text/html')) {
        missingModels.add(clean);
        return null;
      }
      const buffer = await resp.arrayBuffer();
      const gltf = await new Promise((resolve, reject) => {
        gltfLoader.parse(buffer, '', resolve, reject);
      });
      baseScene = gltf.scene;
      glbCache.set(clean, baseScene);
    }

    const wrapper = new THREE.Group();
    const instance = baseScene.clone(true);
    normalizeAndFitModel(instance, { targetHeight, targetWidth, envIntensity });
    wrapper.add(instance);
    wrapper.position.set(position[0], position[1], position[2]);
    wrapper.rotation.y = rotationY;

    if (parent) parent.add(wrapper);
    if (fallbackGroup) fallbackGroup.visible = false;
    return wrapper;
  } catch {
    missingModels.add(clean);
    return null;
  }
}
