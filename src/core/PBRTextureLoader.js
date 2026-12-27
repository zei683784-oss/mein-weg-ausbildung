import * as THREE from 'three';

const _loader = new THREE.TextureLoader();
const _cache = new Map();

function getBaseUrl() {
  const base =
    typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL
      ? import.meta.env.BASE_URL
      : './';
  return base.endsWith('/') ? base : `${base}/`;
}

export function loadCachedTexture(file, { srgb = false, repeatX = 1, repeatY = 1, anisotropy = 4 } = {}) {
  const key = `${file}|${srgb ? 'srgb' : 'lin'}|${repeatX}x${repeatY}`;
  if (_cache.has(key)) return _cache.get(key);

  const url = `${getBaseUrl()}textures/${file}`;
  const tex = _loader.load(url, (loaded) => {
    loaded.needsUpdate = true;
  });
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.userData = { ...(tex.userData || {}), _sharedCache: true };

  _cache.set(key, tex);
  return tex;
}

/**
 * Loads a cached CC0 1K PBR texture set (diffuse + OpenGL normal + roughness)
 * from `public/textures/${prefix}_{diff,nor,rough}.webp`.
 */
export function loadPBRSet(prefix, { repeatX = 1, repeatY = 1, anisotropy = 4 } = {}) {
  return {
    map: loadCachedTexture(`${prefix}_diff.webp`, { srgb: true, repeatX, repeatY, anisotropy }),
    normalMap: loadCachedTexture(`${prefix}_nor.webp`, { srgb: false, repeatX, repeatY, anisotropy }),
    roughnessMap: loadCachedTexture(`${prefix}_rough.webp`, { srgb: false, repeatX, repeatY, anisotropy })
  };
}

/**
 * Applies a cached CC0 1K PBR texture set directly to a MeshStandardMaterial
 * and marks `userData._realPbr = true` so procedural PBR patches do not override it.
 */
export function applyPBRToMaterial(
  mat,
  prefix,
  { repeatX = 1, repeatY = 1, anisotropy = 4, normalScale = 0.65, roughness = 1.0, metalness = null } = {}
) {
  if (!mat) return mat;
  const set = loadPBRSet(prefix, { repeatX, repeatY, anisotropy });
  mat.map = set.map;
  mat.normalMap = set.normalMap;
  mat.roughnessMap = set.roughnessMap;
  if (mat.normalScale && typeof mat.normalScale.set === 'function') {
    mat.normalScale.set(normalScale, normalScale);
  }
  mat.roughness = roughness;
  if (typeof metalness === 'number') mat.metalness = metalness;
  mat.userData = { ...(mat.userData || {}), _realPbr: true, _germanPbrDone: true };
  mat.needsUpdate = true;
  return mat;
}
