import * as THREE from 'three';

/* ============================================================================
 * GraphicsCache.js
 * Central low-cost mobile realism & resource-caching utilities:
 *  - Shared disposal-safe tag (`userData._sharedCache = true`)
 *  - Renderer ACES Filmic tone mapping + smart DPR capping
 *  - Per-renderer cached PMREM environment maps (RoomEnvironment / sky gradient)
 *  - ONE shared soft radial contact-shadow CanvasTexture, PlaneGeometry & materials
 *  - ONE shared German EU license plate CanvasTexture
 *  - Keyed CanvasTexture cache for compact procedural PBR maps
 * ============================================================================ */

export function markShared(obj) {
  if (!obj) return obj;
  if (!obj.userData) obj.userData = {};
  obj.userData._sharedCache = true;
  return obj;
}

export function isShared(obj) {
  return Boolean(obj && obj.userData && obj.userData._sharedCache);
}

export function safeDisposeGeo(geo) {
  if (geo && !isShared(geo) && typeof geo.dispose === 'function') {
    geo.dispose();
  }
}

export function safeDisposeTex(tex) {
  if (tex && !isShared(tex) && typeof tex.dispose === 'function') {
    tex.dispose();
  }
}

export function safeDisposeMat(mat, disposeMaps = false) {
  if (!mat || isShared(mat)) return;
  if (disposeMaps) {
    safeDisposeTex(mat.map);
    safeDisposeTex(mat.bumpMap);
    safeDisposeTex(mat.normalMap);
    safeDisposeTex(mat.roughnessMap);
    safeDisposeTex(mat.metalnessMap);
    safeDisposeTex(mat.emissiveMap);
  }
  if (typeof mat.dispose === 'function') {
    mat.dispose();
  }
}

/* ---------------- Renderer Configuration (Sharpness + Mobile FPS) ---------------- */

export function getCappedPixelRatio(quality = 'medium') {
  const dpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
  if (quality === 'low') return Math.min(dpr, 1.0);
  if (quality === 'high') return Math.min(dpr, 1.75);
  return Math.min(dpr, 1.5);
}

export function configureRenderer(renderer, { quality = 'medium', exposure = 1.08 } = {}) {
  if (!renderer) return renderer;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  renderer.setPixelRatio(getCappedPixelRatio(quality));
  return renderer;
}

/* ---------------- Cached CanvasTexture Utility ---------------- */

const _texCache = new Map();

export function createCachedCanvasTex(
  key,
  w,
  h,
  draw,
  { repeatX = 1, repeatY = 1, isColor = true, anisotropy = 2 } = {}
) {
  const fullKey = `${key}|${w}x${h}|${repeatX}x${repeatY}|${isColor ? 'c' : 'l'}`;
  const existing = _texCache.get(fullKey);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  } else {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = Math.min(2, anisotropy || 1);
  tex.needsUpdate = true;
  markShared(tex);
  _texCache.set(fullKey, tex);
  return tex;
}

/* ---------------- Shared Soft Radial Contact Shadow Assets ---------------- */

let _contactShadowTex = null;
let _contactShadowGeo = null;
const _contactShadowMats = new Map();

export function getSharedContactShadowTexture() {
  if (_contactShadowTex) return _contactShadowTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rad = ctx.createRadialGradient(
    size * 0.5, size * 0.5, size * 0.1,
    size * 0.5, size * 0.5, size * 0.49
  );
  rad.addColorStop(0.0, 'rgba(8, 12, 24, 0.72)');
  rad.addColorStop(0.52, 'rgba(8, 12, 24, 0.34)');
  rad.addColorStop(0.82, 'rgba(8, 12, 24, 0.10)');
  rad.addColorStop(1.0, 'rgba(8, 12, 24, 0.0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  _contactShadowTex = markShared(tex);
  return _contactShadowTex;
}

export function getSharedContactShadowGeo() {
  if (_contactShadowGeo) return _contactShadowGeo;
  const geo = new THREE.PlaneGeometry(1, 1);
  _contactShadowGeo = markShared(geo);
  return _contactShadowGeo;
}

export function getSharedContactShadowMaterial(opacity = 0.52) {
  // Bucket opacities to 0.05 steps so virtually all decals share 1-3 materials
  const bucket = Math.round(Math.max(0.05, Math.min(1, opacity)) * 20) / 20;
  const existing = _contactShadowMats.get(bucket);
  if (existing) return existing;

  const mat = new THREE.MeshBasicMaterial({
    map: getSharedContactShadowTexture(),
    transparent: true,
    opacity: bucket,
    depthWrite: false
  });
  markShared(mat);
  _contactShadowMats.set(bucket, mat);
  return mat;
}

export function createContactShadowMesh(w, d, opacity = 0.52, x = 0, y = 0.01, z = 0) {
  const mesh = new THREE.Mesh(
    getSharedContactShadowGeo(),
    getSharedContactShadowMaterial(opacity)
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.scale.set(w, d, 1);
  mesh.renderOrder = 1;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData = mesh.userData || {};
  mesh.userData.dynamic = true;
  mesh.userData._isContactShadow = true;
  return mesh;
}

/* ---------------- Shared German EU License Plate Texture ---------------- */

let _sharedPlateTex = null;

export function getSharedPlateTexture() {
  if (_sharedPlateTex) return _sharedPlateTex;
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 40;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 160, 40);
  // EU blue strip
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 24, 40);
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(12, 13, 6.2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('D', 12, 33);
  // Outer plate border
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.8;
  ctx.strokeRect(1.4, 1.4, 157.2, 37.2);
  // Registration sticker dots
  ctx.fillStyle = '#0284c7';
  ctx.beginPath();
  ctx.arc(54, 14, 3.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(54, 26, 3.3, 0, Math.PI * 2);
  ctx.fill();
  // Text
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('B MW 2026', 108, 21);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  _sharedPlateTex = markShared(tex);
  return _sharedPlateTex;
}

/* ---------------- Per-Renderer Cached PMREM Environment ---------------- */

const _pmremCacheByRenderer = new WeakMap();

function buildStreetEnvScene() {
  const envScene = new THREE.Scene();
  const geos = [];
  const mats = [];

  // Tiny sky/horizon gradient dome (zero textures, immediate disposal after bake)
  const skyGeo = new THREE.SphereGeometry(18, 16, 12);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uTop: { value: new THREE.Color('#4a86d1') },
      uHorizon: { value: new THREE.Color('#dcebfb') },
      uGround: { value: new THREE.Color('#424b57') }
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 col = h >= 0.0
          ? mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.6))
          : mix(uHorizon, uGround, pow(clamp(-h, 0.0, 1.0), 0.45));
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  geos.push(skyGeo);
  mats.push(skyMat);
  envScene.add(new THREE.Mesh(skyGeo, skyMat));

  // Soft sun bounce disc for crisp specular glints on car paint & glass
  const sunGeo = new THREE.CircleGeometry(3.0, 16);
  const sunMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.75, 1.6, 1.38) });
  const sun = new THREE.Mesh(sunGeo, sunMat);
  sun.position.set(7, 9.5, 5.5);
  sun.lookAt(0, 0, 0);
  geos.push(sunGeo);
  mats.push(sunMat);
  envScene.add(sun);

  return {
    scene: envScene,
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    }
  };
}

function buildInteriorEnvScene() {
  const envScene = new THREE.Scene();
  const geos = [];
  const mats = [];

  const addPanel = (geo, hex, scale, pos, rot = [0, 0, 0]) => {
    const col = new THREE.Color(hex);
    if (scale !== 1) col.multiplyScalar(scale);
    const mat = new THREE.MeshBasicMaterial({ color: col });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    geos.push(geo);
    mats.push(mat);
    envScene.add(mesh);
  };

  // Muted warm-neutral plaster shell prevents washed-out whites under PMREM
  const roomGeo = new THREE.BoxGeometry(20, 12, 20);
  const roomMat = new THREE.MeshBasicMaterial({ color: '#4f4840', side: THREE.BackSide });
  geos.push(roomGeo);
  mats.push(roomMat);
  envScene.add(new THREE.Mesh(roomGeo, roomMat));

  // Warm wood floor bounce & softer ceiling
  addPanel(new THREE.PlaneGeometry(19, 19), '#2f241b', 0.9, [0, -5.8, 0], [-Math.PI / 2, 0, 0]);
  addPanel(new THREE.PlaneGeometry(19, 19), '#6b6359', 0.85, [0, 5.8, 0], [Math.PI / 2, 0, 0]);
  // One soft daylight window bounce + warm ceiling lamp strip (subtle speculars only)
  addPanel(new THREE.PlaneGeometry(6.4, 3.6), '#cde0f5', 1.15, [0, 1.0, -9.8], [0, 0, 0]);
  addPanel(new THREE.PlaneGeometry(4.5, 2.0), '#ffead0', 0.95, [0, 5.7, 0.5], [Math.PI / 2, 0, 0]);

  return {
    scene: envScene,
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    }
  };
}

/**
 * Generates & caches ONE lightweight PMREM environment map per (renderer, preset).
 * Immediately disposes the temporary scene and PMREMGenerator after baking.
 * Safe to share across scene switches on the same renderer; call
 * disposeRendererPMREM(renderer) only right before destroying that renderer.
 */
export function getSharedPMREMEnv(renderer, preset = 'interior') {
  if (!renderer || typeof THREE.PMREMGenerator !== 'function') return null;

  let perPreset = _pmremCacheByRenderer.get(renderer);
  if (!perPreset) {
    perPreset = new Map();
    _pmremCacheByRenderer.set(renderer, perPreset);
  }

  const key = preset === 'street' ? 'street' : 'room';
  const cached = perPreset.get(key);
  if (cached) return cached;

  let pmrem = null;
  let tempEnv = null;
  try {
    pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    tempEnv = key === 'street' ? buildStreetEnvScene() : buildInteriorEnvScene();
    const renderTarget = pmrem.fromScene(tempEnv.scene, 0.04);
    tempEnv.dispose();
    tempEnv = null;

    const entry = {
      renderTarget,
      texture: markShared(renderTarget.texture)
    };
    perPreset.set(key, entry);
    return entry;
  } catch {
    if (tempEnv) tempEnv.dispose();
    if (roomEnv && typeof roomEnv.dispose === 'function') roomEnv.dispose();
    return null;
  } finally {
    if (pmrem) pmrem.dispose();
  }
}

export function disposeRendererPMREM(renderer) {
  if (!renderer) return;
  const perPreset = _pmremCacheByRenderer.get(renderer);
  if (!perPreset) return;
  for (const entry of perPreset.values()) {
    try {
      entry?.renderTarget?.dispose?.();
    } catch {
      // ignore
    }
  }
  perPreset.clear();
  _pmremCacheByRenderer.delete(renderer);
}
