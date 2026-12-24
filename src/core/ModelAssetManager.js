import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { markShared } from './GraphicsCache.js';

/* ============================================================================
 * ModelAssetManager.js
 * Session-cached GLB asset loader & normalizer tailored for mobile FPS:
 *  - Fetches & parses each `<base>/models/<filename>.glb` ONCE per session.
 *  - Validates the 4-byte binary glTF header ('glTF') to skip HTML 404s safely.
 *  - Marks all cached geometries, materials, and texture maps with
 *    `userData._sharedCache = true` so per-scene dispose() never frees them.
 *  - Shares geometries and materials across clones for minimal GPU memory &
 *    lean draw calls.
 *  - Reuses scratch Box3/Vector3 objects during normalization.
 * ============================================================================ */

const gltfLoader = new GLTFLoader();
const assetPromises = new Map();
const assetCache = new Map();
const prototypeCache = new Map();
const failedModels = new Set();

// Reusable scratch math objects (zero allocations across repeated clones)
const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();

const GLB_MAGIC_BYTES = [0x67, 0x6c, 0x54, 0x46]; // 'glTF'

export function getModelsBaseUrl() {
  const base =
    typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL
      ? import.meta.env.BASE_URL
      : './';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}models/`;
}

function normalizeFilename(filename) {
  const raw = String(filename || '').trim();
  if (!raw) return '';
  return raw.toLowerCase().endsWith('.glb') ? raw : `${raw}.glb`;
}

function hasValidGlbHeader(buffer) {
  if (!buffer || buffer.byteLength < 12) return false;
  const view = new Uint8Array(buffer, 0, 4);
  for (let i = 0; i < 4; i++) {
    if (view[i] !== GLB_MAGIC_BYTES[i]) return false;
  }
  return true;
}

function markPrototypeShared(root) {
  const visitedMats = new Set();
  root.traverse((obj) => {
    if (!obj || !obj.isMesh) return;
    obj.frustumCulled = true;
    if (obj.geometry) markShared(obj.geometry);
    if (!obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      if (!m || visitedMats.has(m)) continue;
      visitedMats.add(m);
      markShared(m);
      ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'bumpMap'].forEach((k) => {
        if (m[k]) markShared(m[k]);
      });
    }
  });
}

function logLoadErrorOnce(filename, reason) {
  if (failedModels.has(filename)) return;
  failedModels.add(filename);
  console.warn(`[ModelAssetManager] Could not load "${filename}": ${reason}`);
}

/**
 * Fetches, validates, parses, and caches a `.glb` asset `{ scene, animations, extras }`
 * once per session. Resolves to `null` on failure.
 */
export function loadModelAsset(filename) {
  const clean = normalizeFilename(filename);
  if (!clean || failedModels.has(clean)) return Promise.resolve(null);

  if (assetCache.has(clean)) {
    return Promise.resolve(assetCache.get(clean));
  }
  if (assetPromises.has(clean)) {
    return assetPromises.get(clean);
  }

  const url = `${getModelsBaseUrl()}${clean}`;
  const promise = (async () => {
    try {
      const resp = await fetch(url);
      if (!resp.ok) {
        logLoadErrorOnce(clean, `HTTP ${resp.status}`);
        return null;
      }
      const buffer = await resp.arrayBuffer();
      if (!hasValidGlbHeader(buffer)) {
        logLoadErrorOnce(clean, 'invalid binary glTF header');
        return null;
      }
      const gltf = await new Promise((resolve, reject) => {
        gltfLoader.parse(buffer, '', resolve, reject);
      });
      const root = gltf?.scene;
      if (!root) {
        logLoadErrorOnce(clean, 'empty glTF scene');
        return null;
      }
      markPrototypeShared(root);
      const entry = {
        scene: root,
        animations: Array.isArray(gltf.animations) ? gltf.animations : [],
        extras: gltf.parser?.json?.extras || null
      };
      assetCache.set(clean, entry);
      prototypeCache.set(clean, root);
      return entry;
    } catch (err) {
      logLoadErrorOnce(clean, err?.message || String(err));
      return null;
    } finally {
      assetPromises.delete(clean);
    }
  })();

  assetPromises.set(clean, promise);
  return promise;
}

/**
 * Fetches, validates, parses, and caches a `.glb` prototype once per session.
 * Resolves to the cached `THREE.Group` prototype, or `null` on failure.
 */
export async function loadModelPrototype(filename) {
  const asset = await loadModelAsset(filename);
  return asset ? asset.scene : null;
}

/**
 * Preloads a batch of `.glb` filenames in parallel without blocking rendering.
 */
export function preloadModels(filenames = []) {
  return Promise.all(filenames.map((f) => loadModelPrototype(f)));
}

function buildNormalizedWrapper(prototype, {
  targetHeight = null,
  targetWidth = null,
  targetLength = null,
  alignBottom = true,
  rotationY = 0,
  maxEnvIntensity = 0.45,
  maxMetalness = null,
  minRoughness = null,
  castShadow = false,
  receiveShadow = true
} = {}) {
  const wrapper = new THREE.Group();
  wrapper.userData._isGlbWrapper = true;

  // Deep-clone hierarchy while sharing geometries & materials with the cache
  const instance = prototype.clone(true);
  if (rotationY) {
    instance.rotation.y = rotationY;
  }
  instance.updateMatrixWorld(true);

  _box.setFromObject(instance);
  _box.getSize(_size);

  let scale = 1;
  if (typeof targetHeight === 'number' && targetHeight > 0 && _size.y > 1e-4) {
    scale = targetHeight / _size.y;
  } else if (typeof targetLength === 'number' && targetLength > 0) {
    const longest = Math.max(_size.x, _size.z);
    if (longest > 1e-4) scale = targetLength / longest;
  } else if (typeof targetWidth === 'number' && targetWidth > 0 && _size.x > 1e-4) {
    scale = targetWidth / _size.x;
  }

  instance.scale.multiplyScalar(scale);
  instance.updateMatrixWorld(true);

  _box.setFromObject(instance);
  _box.getCenter(_center);

  instance.position.x -= _center.x;
  instance.position.z -= _center.z;
  if (alignBottom !== false) {
    instance.position.y -= _box.min.y;
  } else {
    instance.position.y -= _center.y;
  }

  const visitedMats = new Set();
  instance.traverse((obj) => {
    if (!obj || !obj.isMesh) return;
    obj.frustumCulled = true;
    obj.castShadow = Boolean(castShadow);
    obj.receiveShadow = Boolean(receiveShadow);
    if (!obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      if (!m || visitedMats.has(m)) continue;
      visitedMats.add(m);
      if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) {
        const curEnv = Number.isFinite(m.envMapIntensity) ? m.envMapIntensity : 1;
        if (curEnv > maxEnvIntensity) m.envMapIntensity = maxEnvIntensity;
        if (typeof maxMetalness === 'number' && m.metalness > maxMetalness) {
          m.metalness = maxMetalness;
        }
        if (typeof minRoughness === 'number' && m.roughness < minRoughness) {
          m.roughness = minRoughness;
        }
        m.userData = m.userData || {};
        m.userData._pbrUpgraded = true;
        m.needsUpdate = true;
      }
    }
  });

  wrapper.add(instance);
  return wrapper;
}

/**
 * Synchronous helper for models already warmed via `preloadModels` / prior loads.
 * Returns a normalized clone `THREE.Group`, or `null` if not cached yet.
 */
export function getCachedNormalizedClone(filename, options = {}) {
  const clean = normalizeFilename(filename);
  const proto = prototypeCache.get(clean);
  if (!proto) return null;
  return buildNormalizedWrapper(proto, options);
}

/**
 * Loads (or reuses cached) `.glb` and returns a normalized `THREE.Group` clone
 * scaled to requested dimensions, centered in X/Z, and grounded at y = 0.
 * Returns `null` if the model fails to load.
 */
export async function loadNormalizedClone(filename, options = {}) {
  const proto = await loadModelPrototype(filename);
  if (!proto) return null;
  return buildNormalizedWrapper(proto, options);
}
