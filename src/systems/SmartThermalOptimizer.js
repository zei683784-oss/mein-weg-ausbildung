import * as THREE from 'three';
import { eventBus } from '../core/EventBus.js';
import { settingsSystem } from './SettingsSystem.js';
import { gameState } from '../core/GameState.js';

/* ============================================================================
 * SmartThermalOptimizer.js
 * Shared mobile thermal & battery guardrails across the app and all 3D scenes:
 *  1. Shared renderer quality/DPR/antialias/powerPreference/fpsLimit config
 *  2. Shared frame pacing helper respecting user's fpsLimit (30/45/60/90/120)
 *  3. Battle-tested isFullScreenUIOverlayOpen() visibility check (never freezes
 *     3D when phone/modals are closed or hidden)
 *  4. Disables expensive WebView GPU backdrop-filter blur readbacks over WebGL
 *  5. Idle-aware shadow-map throttling (skips redraws when hidden, covered, or
 *     camera hasn't moved meaningfully, with slower cadence on low/medium)
 *  6. Trims invisible shadow casters & caps excessive texture anisotropy
 * ============================================================================ */

const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _lastCamPos = new THREE.Vector3();
const _curCamPos = new THREE.Vector3();
const _lastCamQuat = new THREE.Quaternion();
const _curCamQuat = new THREE.Quaternion();

export const FULLSCREEN_MODAL_SELECTORS = [
  '#pause-overlay',
  '#azubi-os-overlay',
  '#azubi-sleep-card-backdrop',
  '.gtap-shell',
  '.wd-backdrop',
  '.ihk-backdrop',
  '.lh-backdrop',
  '.mb-modal-backdrop',
  '.mb-backdrop',
  '.mw-backdrop',
  '.pcb-backdrop',
  '.spb-backdrop',
  '.kc-backdrop',
  '.rd-backdrop',
  '.le-backdrop',
  '.sfx-sum-bg',
  '.mt-overlay',
  '.pfand-overlay',
  '.vd-modal-bg',
  '.vd-drive-root',
  '.gs-modal.open',
  '.wi-modal.open',
  '.rc-dialogue-backdrop.open',
  '#fps-inv-panel.open'
];

const FULLSCREEN_MODAL_QUERY = FULLSCREEN_MODAL_SELECTORS.join(', ');

export function getActiveGraphicsQuality(override = null) {
  const raw =
    override ||
    settingsSystem?.settings?.graphicsQuality ||
    gameState?.state?.settings?.graphicsQuality ||
    'medium';
  const q = String(raw).toLowerCase();
  if (q === 'low' || q === 'high' || q === 'medium') return q;
  return 'medium';
}

export function getActiveFpsLimit(override = null) {
  const raw =
    override != null
      ? override
      : settingsSystem?.settings?.fpsLimit ?? gameState?.state?.settings?.fpsLimit ?? 60;
  const n = Number(raw);
  if (Number.isFinite(n) && n >= 15 && n <= 240) return Math.min(Math.round(n), 60);
  return 60;
}

export function getRendererThermalConfig(qualityOverride = null, fpsLimitOverride = null) {
  const quality = getActiveGraphicsQuality(qualityOverride);
  const dpr =
    typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0
      ? window.devicePixelRatio
      : 1;
  const isMobile =
    typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
      (navigator.maxTouchPoints || 0) > 1);

  const pixelRatio =
    quality === 'low'
      ? 1.0
      : Math.min(dpr, 1.25);

  const antialias = !isMobile && quality === 'high';
  const powerPreference = !isMobile && quality === 'high' ? 'high-performance' : 'default';
  const shadowsEnabled = quality !== 'low';
  const fpsLimit = getActiveFpsLimit(fpsLimitOverride);
  const frameIntervalMs = Math.max(1000 / fpsLimit, 16.67);

  return {
    quality,
    pixelRatio,
    antialias,
    powerPreference,
    shadowsEnabled,
    fpsLimit,
    frameIntervalMs
  };
}

export function shouldRenderFrame(lastTime, now, fpsLimitOverride = null) {
  const fpsLimit = getActiveFpsLimit(fpsLimitOverride);
  if (!Number.isFinite(lastTime) || lastTime <= 0) return true;
  const intervalMs = Math.max(fpsLimit > 0 ? 1000 / fpsLimit : 16.67, 16.67);
  return now - lastTime >= intervalMs;
}

export function applyThermalRendererSettings(renderer, qualityOverride = null) {
  if (!renderer) return null;
  const cfg = getRendererThermalConfig(qualityOverride);
  if (typeof renderer.setPixelRatio === 'function') {
    renderer.setPixelRatio(cfg.pixelRatio);
  }
  if (renderer.shadowMap && typeof renderer.shadowMap.enabled === 'boolean') {
    renderer.shadowMap.enabled = cfg.shadowsEnabled;
  }
  return cfg;
}

function isElementGenuinelyVisible(el) {
  if (!el) return false;
  if (el.hidden) return false;
  if (typeof el.getAttribute === 'function' && el.getAttribute('aria-hidden') === 'true') {
    return false;
  }

  // Phone floating shell starts without `.open` (opacity 0) and removes `.open` immediately on close
  if (el.classList?.contains?.('gtap-shell') && !el.classList.contains('open')) {
    return false;
  }

  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const cs = window.getComputedStyle(el);
    if (cs) {
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      const op = cs.opacity !== '' && cs.opacity != null ? parseFloat(cs.opacity) : 1;
      if (Number.isFinite(op) && op <= 0.05) return false;
    }
  } else if (el.style) {
    if (el.style.display === 'none' || el.style.visibility === 'hidden') return false;
    if (
      el.style.opacity !== '' &&
      el.style.opacity != null &&
      parseFloat(el.style.opacity) <= 0.05
    ) {
      return false;
    }
  }

  if (typeof el.getBoundingClientRect === 'function') {
    const rect = el.getBoundingClientRect();
    if (rect && Number(rect.width) <= 0 && Number(rect.height) <= 0) {
      return false;
    }
  }

  return true;
}

/**
 * Returns true when the tab is hidden OR a genuinely open/visible UI overlay
 * (phone shell `.gtap-shell.open`, pause menu, mailbox, workday/exam, laptop/shop
 * overlays, sleep reflection card, or another 3D overlay scene) is covering the view.
 * Pass `excludeElement = this.root` from stacked 3D mini-scenes so they never pause themselves.
 */
let _overlayCacheVal = false;
let _overlayCacheTs = -1;
let _overlayCacheEventsBound = false;

function _invalidateOverlayCache() {
  _overlayCacheTs = -1;
}

export function isFullScreenUIOverlayOpen(excludeElement = null) {
  if (typeof document === 'undefined') return false;
  if (document.hidden) return true;

  if (!_overlayCacheEventsBound && typeof window !== 'undefined') {
    _overlayCacheEventsBound = true;
    document.addEventListener('click', _invalidateOverlayCache, true);
    document.addEventListener('pointerup', _invalidateOverlayCache, true);
    document.addEventListener('keyup', _invalidateOverlayCache, true);
    document.addEventListener('visibilitychange', _invalidateOverlayCache);
  }

  const now = typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
  if (!excludeElement && _overlayCacheTs >= 0 && now - _overlayCacheTs < 110) {
    return _overlayCacheVal;
  }

  let result = false;
  if (typeof document.querySelectorAll === 'function') {
    const nodes = document.querySelectorAll(FULLSCREEN_MODAL_QUERY);
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (!el || el === excludeElement) continue;
      if (isElementGenuinelyVisible(el)) {
        result = true;
        break;
      }
    }
  } else if (typeof document.querySelector === 'function') {
    for (let i = 0; i < FULLSCREEN_MODAL_SELECTORS.length; i++) {
      const el = document.querySelector(FULLSCREEN_MODAL_SELECTORS[i]);
      if (!el || el === excludeElement) continue;
      if (isElementGenuinelyVisible(el)) {
        result = true;
        break;
      }
    }
  }

  if (!excludeElement) {
    _overlayCacheVal = result;
    _overlayCacheTs = now;
  }
  return result;
}

function injectNoBlurStyle() {
  if (typeof document === 'undefined' || !document.head) return;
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

function getShadowIntervalMs(preset, quality) {
  if (quality === 'low') return 0;
  if (quality === 'high') {
    return preset === 'interior' ? 200 : preset === 'street' ? 120 : 150;
  }
  // medium (default mobile tier)
  return preset === 'interior' ? 360 : preset === 'street' ? 220 : 260;
}

function getShadowIdleMaxMs(preset, quality) {
  if (quality === 'high') {
    return preset === 'street' ? 900 : 1500;
  }
  return preset === 'street' ? 1400 : 2400;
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

  /* ---- 2. Idle-Aware Native Shadow Map Refresh Throttling (No Render Hook!) ---- */

  const rendererHasShadowMap = Boolean(renderer && renderer.shadowMap);
  const origShadowEnabled = rendererHasShadowMap ? renderer.shadowMap.enabled : false;
  const origAutoUpdate = rendererHasShadowMap ? renderer.shadowMap.autoUpdate : true;

  let cachedCamera = null;
  let hasCamSample = false;
  let lastShadowUpdateAt = 0;
  let shadowTimer = null;

  const findSceneCamera = () => {
    if (cachedCamera && cachedCamera.isCamera) return cachedCamera;
    scene.traverse((obj) => {
      if (!cachedCamera && obj && obj.isCamera && obj.isPerspectiveCamera) {
        cachedCamera = obj;
      }
    });
    return cachedCamera;
  };

  const hasCameraMovedMeaningfully = () => {
    const cam = findSceneCamera();
    if (!cam) return true;
    cam.getWorldPosition(_curCamPos);
    cam.getWorldQuaternion(_curCamQuat);
    if (!hasCamSample) {
      _lastCamPos.copy(_curCamPos);
      _lastCamQuat.copy(_curCamQuat);
      hasCamSample = true;
      return true;
    }
    const distSq = _curCamPos.distanceToSquared(_lastCamPos);
    const quatDot = Math.abs(_curCamQuat.dot(_lastCamQuat));
    if (distSq > 0.0025 || quatDot < 0.9992) {
      _lastCamPos.copy(_curCamPos);
      _lastCamQuat.copy(_curCamQuat);
      return true;
    }
    return false;
  };

  const triggerShadowUpdate = (force = false) => {
    if (disposed || !rendererHasShadowMap || !renderer.shadowMap.enabled) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (isFullScreenUIOverlayOpen()) return;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const quality = getActiveGraphicsQuality();
    const idleMaxMs = getShadowIdleMaxMs(preset, quality);

    if (!force && !hasCameraMovedMeaningfully() && now - lastShadowUpdateAt < idleMaxMs) {
      return;
    }

    lastShadowUpdateAt = now;
    renderer.shadowMap.needsUpdate = true;
  };

  const requestShadowRefresh = () => triggerShadowUpdate(true);

  const configureShadowTimer = () => {
    if (shadowTimer) {
      clearInterval(shadowTimer);
      shadowTimer = null;
    }
    if (disposed || !rendererHasShadowMap || !origShadowEnabled) return;

    const cfg = getRendererThermalConfig();
    renderer.shadowMap.enabled = cfg.shadowsEnabled;
    if (!cfg.shadowsEnabled) return;

    renderer.shadowMap.autoUpdate = false;
    const intervalMs = getShadowIntervalMs(preset, cfg.quality);
    if (intervalMs > 0) {
      triggerShadowUpdate(true);
      shadowTimer = setInterval(() => triggerShadowUpdate(false), intervalMs);
    }
  };

  configureShadowTimer();

  // Trigger instant shadow refresh whenever player interacts, equips decor, changes settings, or returns to app
  const unsubHud = eventBus.on('hud:refresh', requestShadowRefresh);
  const unsubReticle = eventBus.on('reticle:mode', requestShadowRefresh);
  const unsubSettings = eventBus.on('settings:changed', () => {
    if (disposed) return;
    if (renderer) applyThermalRendererSettings(renderer);
    configureShadowTimer();
  });
  const onVisChange = () => {
    if (typeof document !== 'undefined' && !document.hidden) requestShadowRefresh();
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisChange);
  }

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
      unsubSettings?.();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisChange);
      }

      if (rendererHasShadowMap && renderer && renderer.shadowMap) {
        renderer.shadowMap.enabled = origShadowEnabled;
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
