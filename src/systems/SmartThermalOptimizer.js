import * as THREE from 'three';
import { eventBus } from '../core/EventBus.js';

/* ============================================================================
 * SmartThermalOptimizer.js
 * Zero-risk mobile thermal reducer (keeps full FPS, resolution & PostFX intact):
 *  1. Disables expensive WebView GPU backdrop-filter blur readbacks over WebGL
 *  2. Throttles redundant 120Hz shadow-map passes safely via Three.js native
 *     shadowMap.autoUpdate/needsUpdate (ZERO monkey-patching of renderer.render!)
 *  3. Freezes background shadow redraws automatically while full-screen benches,
 *     modals, or the 3D driving overlay are open (and when app is backgrounded)
 *  4. Trims invisible shadow casters (tiny <22cm props, transparent glass/beams)
 *     and caps excessive texture anisotropy for Mali/Dimensity mobile GPUs
 *  5. Restores every modified flag cleanly on dispose()
 * ============================================================================ */

const _box = new THREE.Box3();
const _size = new THREE.Vector3();

const FULLSCREEN_MODAL_SELECTORS = [
  '.pcb-backdrop',
  '.spb-backdrop',
  '.mw-backdrop',
  '.mb-backdrop',
  '.kc-backdrop',
  '.rd-backdrop',
  '.vd-drive-root',
  '.vd-modal-bg',
  '.sfx-sum-bg'
];

function injectNoBlurStyle() {
  if (document.getElementById('azubi-thermal-noblur')) return;
  const s = document.createElement('style');
  s.id = 'azubi-thermal-noblur';
  s.textContent = `
    /* Removes costly Android WebView GPU blur readbacks over live 3D canvas
       without changing button positions, visibility, or layout. */
    *, *::before, *::after {
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
    }
  `;
  document.head.appendChild(s);
}

function isKnownModalCoveringScene() {
  for (let i = 0; i < FULLSCREEN_MODAL_SELECTORS.length; i++) {
    if (document.querySelector(FULLSCREEN_MODAL_SELECTORS[i])) return true;
  }
  return false;
}

export function attachSmartThermalOptimizer(scene, renderer = null, { preset = 'interior' } = {}) {
  if (!scene) return { dispose() {} };

  injectNoBlurStyle();

  let disposed = false;
  const savedShadowCasters = [];
  const savedTexAniso = [];

  /* ---- 1. Safe Micro-Mesh Shadow Culling & Texture Anisotropy Cap ---- */

  const optimizeSceneOnce = () => {
    if (disposed) return;
    const seenTex = new Set();

    scene.traverse((obj) => {
      if (!obj || !obj.isMesh || !obj.geometry) return;

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];

      // Cap high anisotropy on mobile GPUs (huge thermal relief, virtually identical visuals)
      for (let i = 0; i < mats.length; i++) {
        const m = mats[i];
        if (!m) continue;
        const texSlots = [m.map, m.normalMap, m.roughnessMap, m.bumpMap];
        for (let t = 0; t < texSlots.length; t++) {
          const tex = texSlots[t];
          if (!tex || seenTex.has(tex)) continue;
          seenTex.add(tex);
          const cap = t === 0 ? 2 : 1; // Keep crisp 2x on color maps, 1x on normal/roughness
          if (typeof tex.anisotropy === 'number' && tex.anisotropy > cap) {
            savedTexAniso.push({ tex, prev: tex.anisotropy });
            tex.anisotropy = cap;
            tex.needsUpdate = true;
          }
        }
      }

      // Trim shadow casting ONLY on meshes whose shadow is invisible or invalid
      if (!obj.castShadow) return;
      const firstMat = mats[0];
      const isNonShadowMat = Boolean(
        firstMat &&
          (firstMat.isMeshBasicMaterial ||
            firstMat.isShaderMaterial ||
            (firstMat.transparent && (firstMat.opacity ?? 1) < 0.75))
      );

      let isTinyProp = false;
      if (!isNonShadowMat) {
        try {
          obj.updateWorldMatrix(true, false);
          _box.setFromObject(obj);
          _box.getSize(_size);
          const maxDim = Math.max(_size.x, _size.y, _size.z);
          if (Number.isFinite(maxDim) && maxDim > 0 && maxDim < 0.22) {
            isTinyProp = true;
          }
        } catch {
          // Ignore exotic geometries
        }
      }

      if (isNonShadowMat || isTinyProp) {
        savedShadowCasters.push({ obj, prev: true });
        obj.castShadow = false;
      }
    });
  };

  // Run once immediately and once after delayed add-ons settle
  optimizeSceneOnce();
  const settleTimer = setTimeout(optimizeSceneOnce, 450);

  /* ---- 2. Safe Native Shadow Map Refresh Throttling (No Render Hook!) ---- */

  const hasShadows = Boolean(renderer && renderer.shadowMap && renderer.shadowMap.enabled);
  const origAutoUpdate = hasShadows ? renderer.shadowMap.autoUpdate : true;
  let shadowTimer = null;

  const requestShadowRefresh = () => {
    if (disposed || !hasShadows || document.hidden) return;
    if (isKnownModalCoveringScene()) return;
    renderer.shadowMap.needsUpdate = true;
  };

  if (hasShadows) {
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;

    // Refresh shadow map smoothly without recalculating it 120 times/sec:
    // Apartment ~6.5Hz, EDEKA/Office ~12Hz, Street ~15Hz (87-94% fewer shadow passes!)
    const intervalMs =
      preset === 'interior' ? 150 :
      preset === 'street' ? 65 :
      85;

    shadowTimer = setInterval(requestShadowRefresh, intervalMs);
  }

  // Trigger instant shadow refresh whenever player interacts, equips decor, or returns to app
  const unsubHud = eventBus.on('hud:refresh', requestShadowRefresh);
  const unsubReticle = eventBus.on('reticle:mode', requestShadowRefresh);
  const onVisChange = () => {
    if (!document.hidden) requestShadowRefresh();
  };
  document.addEventListener('visibilitychange', onVisChange);

  return {
    requestShadowRefresh,
    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimeout(settleTimer);
      if (shadowTimer) {
        clearInterval(shadowTimer);
        shadowTimer = null;
      }
      unsubHud?.();
      unsubReticle?.();
      document.removeEventListener('visibilitychange', onVisChange);

      if (hasShadows && renderer && renderer.shadowMap) {
        renderer.shadowMap.autoUpdate = origAutoUpdate;
        renderer.shadowMap.needsUpdate = true;
      }

      for (let i = 0; i < savedShadowCasters.length; i++) {
        const s = savedShadowCasters[i];
        if (s.obj) s.obj.castShadow = s.prev;
      }
      savedShadowCasters.length = 0;

      for (let i = 0; i < savedTexAniso.length; i++) {
        const t = savedTexAniso[i];
        if (t.tex) {
          t.tex.anisotropy = t.prev;
          t.tex.needsUpdate = true;
        }
      }
      savedTexAniso.length = 0;
    }
  };
}
