import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/* ============================================================================
 * VisualUpgradePipeline.js
 * 1. Procedural PBR Environment Maps (IBL reflections for interior/office/shop/street)
 * 2. Lightweight micro-surface bump enhancement for flat procedural materials
 * 3. Drop-in GLB 3D Model Loader (public/models/<name>.glb) with auto-fit & safe fallback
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

/* ---------------- Procedural Micro-Grain Bump Texture ---------------- */

function createMicroBumpTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const d = img.data;

  // Deterministic subtle organic grain (fast, tileable, zero flicker)
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < d.length; i += 4) {
    const v = Math.floor(114 + rand() * 28);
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

/* ---------------- Procedural PMREM Scene (When renderer is available) ---------------- */

function buildEnvironmentScene(preset) {
  const envScene = new THREE.Scene();
  const geos = [];
  const mats = [];

  const addPanel = (geo, color, intensity, pos, rot = [0, 0, 0]) => {
    geos.push(geo);
    const mat = new THREE.MeshBasicMaterial({ color });
    if (intensity > 1) mat.color.multiplyScalar(intensity);
    mats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    envScene.add(mesh);
  };

  if (preset === 'street') {
    // Outdoor German daylight sky dome + warm sun highlight + street asphalt bounce
    const skyGeo = new THREE.SphereGeometry(28, 16, 12);
    geos.push(skyGeo);
    const skyMat = new THREE.MeshBasicMaterial({ color: '#8cc5f8', side: THREE.BackSide });
    mats.push(skyMat);
    envScene.add(new THREE.Mesh(skyGeo, skyMat));

    addPanel(new THREE.PlaneGeometry(45, 45), '#6b7280', 0.9, [0, -8, 0], [-Math.PI / 2, 0, 0]);
    addPanel(new THREE.CircleGeometry(6.5, 16), '#fff7d6', 2.8, [-10, 14, -8], [0.7, 0.5, 0]);
    addPanel(new THREE.PlaneGeometry(24, 9), '#e2e8f0', 1.15, [0, 2, -16], [0, 0, 0]);
    addPanel(new THREE.PlaneGeometry(24, 9), '#cbd5e1', 1.0, [16, 2, 0], [0, -Math.PI / 2, 0]);
  } else {
    // Crisp interior architectural reflection box (softboxes + daylight window + warm oak floor)
    const isWarm = preset === 'interior';
    const isShop = preset === 'shop';
    const wallCol = isWarm ? '#d8cfc4' : isShop ? '#eef2f6' : '#dce6f2';
    const floorCol = isWarm ? '#8b6844' : isShop ? '#cbd5e1' : '#9c7c58';

    const roomGeo = new THREE.BoxGeometry(20, 12, 20);
    geos.push(roomGeo);
    const roomMat = new THREE.MeshBasicMaterial({ color: wallCol, side: THREE.BackSide });
    mats.push(roomMat);
    envScene.add(new THREE.Mesh(roomGeo, roomMat));

    // Floor bounce
    addPanel(new THREE.PlaneGeometry(19, 19), floorCol, 0.85, [0, -5.8, 0], [-Math.PI / 2, 0, 0]);
    // Overhead architectural LED softboxes
    addPanel(new THREE.PlaneGeometry(7, 3.2), '#ffffff', 2.2, [-3.8, 5.8, -2], [Math.PI / 2, 0, 0]);
    addPanel(new THREE.PlaneGeometry(7, 3.2), '#f0f9ff', 2.0, [3.8, 5.8, 2.5], [Math.PI / 2, 0, 0]);
    // Bright daylight window reflection card
    addPanel(new THREE.PlaneGeometry(8, 5.5), isWarm ? '#fff7ed' : '#e0f2fe', 2.5, [-9.8, 1.2, 0], [0, Math.PI / 2, 0]);
    // Opposite cool fill card for clean metallic edge definition
    addPanel(new THREE.PlaneGeometry(9, 4.5), '#bae6fd', 1.15, [9.8, 1.0, 0], [0, -Math.PI / 2, 0]);
  }

  return {
    envScene,
    cleanup() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    }
  };
}

/* ---------------- Equirectangular Fallback (When renderer isn't passed) ---------------- */

function createEquirectangularEnvTex(preset) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');

  const grad = g.createLinearGradient(0, 0, 0, 256);
  if (preset === 'street') {
    grad.addColorStop(0.0, '#60a5fa');
    grad.addColorStop(0.45, '#e0f2fe');
    grad.addColorStop(0.55, '#cbd5e1');
    grad.addColorStop(1.0, '#475569');
  } else {
    grad.addColorStop(0.0, '#ffffff');
    grad.addColorStop(0.35, '#e2e8f0');
    grad.addColorStop(0.55, '#d6cdc2');
    grad.addColorStop(1.0, '#856648');
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 256);

  // Soft ceiling strips & daylight window highlight patches for glossy reflections
  g.fillStyle = 'rgba(255, 255, 255, 0.92)';
  g.fillRect(50, 18, 140, 32);
  g.fillRect(310, 18, 140, 32);
  g.fillStyle = 'rgba(255, 250, 235, 0.95)';
  g.fillRect(92, 82, 110, 68);
  g.fillStyle = 'rgba(186, 230, 253, 0.55)';
  g.fillRect(355, 88, 95, 58);

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------------- Scene PBR Material Enhancer ---------------- */

export function enhanceSceneMaterials(scene, microBumpTex, envIntensity = 0.8) {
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
      const rough = Number.isFinite(m.roughness) ? m.roughness : 0.7;
      const isGlass = Boolean(m.transparent && (m.opacity ?? 1) < 0.72);
      const isEmissiveBright = (Number(m.emissiveIntensity) || 0) > 0.75;

      // Balanced per-material reflection strength (metals & glass gleam, plaster stays matte)
      if (isGlass) {
        m.envMapIntensity = 1.4 * envIntensity;
        m.roughness = Math.min(rough, 0.14);
      } else if (metal >= 0.45) {
        m.envMapIntensity = 1.28 * envIntensity;
      } else if (rough <= 0.48) {
        m.envMapIntensity = 0.88 * envIntensity;
      } else {
        m.envMapIntensity = 0.48 * envIntensity;
      }

      // Add subtle micro-grain bump to flat untextured surfaces for richer shading
      if (microBumpTex && !m.bumpMap && !m.normalMap && !isGlass && !isEmissiveBright && rough >= 0.35) {
        m.bumpMap = microBumpTex;
        m.bumpScale = metal >= 0.4 ? 0.004 : 0.011;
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
        ? 0.92
        : preset === 'shop'
          ? 0.82
          : 0.78;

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

      // Ensure crisp filmic tone mapping on renderer
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      if (!renderer.toneMappingExposure || renderer.toneMappingExposure < 1.0) {
        renderer.toneMappingExposure = preset === 'street' ? 1.08 : 1.12;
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

  return {
    envMap: envTex,
    refreshMaterials() {
      if (enhanceMaterials) enhanceSceneMaterials(scene, microBumpTex, intensity);
    },
    dispose() {
      if (scene.environment === envTex) {
        scene.environment = null;
      }
      if (renderTarget) {
        renderTarget.dispose();
        renderTarget = null;
      } else if (envTex) {
        envTex.dispose();
      }
      if (microBumpTex) {
        microBumpTex.dispose();
      }
    }
  };
}

/* ---------------- Optional Drop-In GLB 3D Asset Loader ---------------- */

function normalizeAndFitModel(root, { targetHeight = null, targetWidth = null, envIntensity = 1.0 } = {}) {
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  let scale = 1;
  if (targetHeight && size.y > 0.0001) {
    scale = targetHeight / size.y;
  } else if (targetWidth && size.x > 0.0001) {
    scale = targetWidth / size.x;
  }

  root.scale.multiplyScalar(scale);
  box.setFromObject(root);
  box.getCenter(center);

  // Place bottom-center neatly at (0, 0, 0)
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

/**
 * Attempts to load `public/models/<modelName>.glb`.
 * If present, swaps out `fallbackGroup` cleanly; if missing, keeps fallback silently!
 */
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
      // Lightweight HEAD/GET check to avoid noisy GLTFLoader parse errors on HTML 404 fallbacks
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
