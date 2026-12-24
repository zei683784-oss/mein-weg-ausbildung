import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { eventBus } from '../core/EventBus.js';
import { getActiveGraphicsQuality } from './SmartThermalOptimizer.js';

/* ============================================================================
 * CinematicPostFX.js
 * Quality-gated mobile-optimized Post-Processing pipeline:
 *  - 'low' / 'medium' (default mobile tiers): Skips EffectComposer,
 *    UnrealBloomPass, and HalfFloatType render targets completely. Renders
 *    directly via WebGLRenderer with ACESFilmicToneMapping + lightweight CSS
 *    vignette — massive GPU VRAM/bandwidth savings with warm cinematic tone.
 *  - 'high': Enables selective HDR UnrealBloom + ACES grade with pixelRatio
 *    capped safely (<= 1.0) and half-resolution bloom pass.
 *  - Live `settings:changed` handling cleanly allocates or disposes render
 *    targets with zero leaks.
 * ============================================================================ */

const PRESET_TUNING = {
  street:   { bloomStrength: 0.18, bloomRadius: 0.42, bloomThreshold: 1.04, saturation: 1.06, contrast: 1.06, vignette: 0.22 },
  shop:     { bloomStrength: 0.12, bloomRadius: 0.36, bloomThreshold: 1.14, saturation: 1.05, contrast: 1.06, vignette: 0.16 },
  office:   { bloomStrength: 0.12, bloomRadius: 0.38, bloomThreshold: 1.14, saturation: 1.05, contrast: 1.06, vignette: 0.18 },
  interior: { bloomStrength: 0.10, bloomRadius: 0.34, bloomThreshold: 1.20, saturation: 1.04, contrast: 1.07, vignette: 0.20 }
};

const CinematicGradeShader = {
  uniforms: {
    tDiffuse:    { value: null },
    uExposure:   { value: 0.96 },
    uSaturation: { value: 1.06 },
    uContrast:   { value: 1.05 },
    uVignette:   { value: 0.20 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uExposure;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uVignette;
    varying vec2 vUv;

    vec3 acesFilm(vec3 x) {
      const float a = 2.51;
      const float b = 0.03;
      const float c = 2.43;
      const float d = 0.59;
      const float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    vec3 linearToSRGB(vec3 c) {
      vec3 lo = c * 12.92;
      vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
      return mix(lo, hi, step(vec3(0.0031308), c));
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb * (uExposure * 0.92);

      // Filmic tone mapping
      col = acesFilm(col);

      // Subtle saturation boost
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Gentle S-curve contrast
      col = clamp((col - 0.5) * uContrast + 0.5, 0.0, 1.0);

      // Soft cinematic lens vignette
      vec2 distVec = (vUv - 0.5) * vec2(1.15, 1.0);
      float distSq = dot(distVec, distVec);
      float vig = smoothstep(0.78, 0.16, distSq);
      col *= mix(1.0 - uVignette, 1.0, vig);

      // Accurate sRGB encoding for display
      col = linearToSRGB(clamp(col, 0.0, 1.0));
      gl_FragColor = vec4(col, texel.a);
    }
  `
};

function createCssVignetteElement(strength = 0.22) {
  if (typeof document === 'undefined' || !document.body) return null;
  const el = document.createElement('div');
  el.id = `azubi-cinematic-vig-${Math.floor(Math.random() * 1e6)}`;
  el.style.cssText = `
    position: fixed; inset: 0; z-index: 2;
    pointer-events: none;
    background: radial-gradient(circle at 50% 50%,
      rgba(0,0,0,0) 58%,
      rgba(2,6,23,${(strength * 0.75).toFixed(2)}) 100%);
  `;
  document.body.appendChild(el);
  return el;
}

/**
 * Attaches quality-gated cinematic look onto an existing Three.js renderer.
 * - 'low' / 'medium': Direct WebGLRenderer with ACESFilmicToneMapping + lightweight CSS vignette.
 * - 'high': Selective HDR UnrealBloom (half-res) + ACES grade with pixelRatio capped <= 1.0.
 */
export function attachCinematicPostFX(
  scene,
  renderer,
  { preset = 'interior', quality = null } = {}
) {
  if (!scene) {
    return {
      setWeatherMood() {},
      setQuality() {},
      isComposerActive: () => false,
      getQuality: () => getActiveGraphicsQuality(quality),
      dispose() {}
    };
  }

  const cfg = PRESET_TUNING[preset] || PRESET_TUNING.interior;
  const hasDedicatedRenderer = Boolean(
    renderer && typeof renderer.render === 'function' && renderer.domElement
  );

  let composer = null;
  let renderTarget = null;
  let renderPass = null;
  let bloomPass = null;
  let gradePass = null;
  let origRender = null;
  let cssVigEl = null;
  let disposed = false;
  let currentQuality = getActiveGraphicsQuality(quality);
  let lastRainy = false;

  const ensureDirectToneMapping = () => {
    if (!renderer) return;
    try {
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
    } catch { /* ignore */ }
  };

  const disposeCssVignette = () => {
    if (cssVigEl) {
      cssVigEl.remove();
      cssVigEl = null;
    }
  };

  const ensureCssVignette = (rainy = lastRainy) => {
    const vigStrength = rainy ? cfg.vignette + 0.08 : cfg.vignette;
    if (!cssVigEl) {
      cssVigEl = createCssVignetteElement(vigStrength);
    } else if (cssVigEl.style) {
      cssVigEl.style.background = `radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 58%, rgba(2,6,23,${(vigStrength * 0.75).toFixed(2)}) 100%)`;
    }
  };

  const disposeComposer = () => {
    if (origRender && renderer) {
      renderer.render = origRender;
      origRender = null;
    }
    if (renderer && renderer.__azubiPostFXActive) {
      renderer.__azubiPostFXActive = false;
    }
    try { bloomPass?.dispose?.(); } catch { /* ignore */ }
    try { gradePass?.dispose?.(); } catch { /* ignore */ }
    try { composer?.dispose?.(); } catch { /* ignore */ }
    try { renderTarget?.dispose?.(); } catch { /* ignore */ }
    bloomPass = null;
    gradePass = null;
    renderPass = null;
    composer = null;
    renderTarget = null;
  };

  const initComposer = () => {
    if (composer || !hasDedicatedRenderer || renderer.__azubiPostFXActive) return Boolean(composer);

    try {
      const dom = renderer.domElement;
      const winW = typeof window !== 'undefined' ? window.innerWidth : 320;
      const winH = typeof window !== 'undefined' ? window.innerHeight : 240;
      const initW = Math.max(dom.clientWidth || winW || 320, 64);
      const initH = Math.max(dom.clientHeight || winH || 240, 64);
      const isWebGL2 = Boolean(renderer.capabilities?.isWebGL2);

      // Use HalfFloatType on WebGL2 only on High tier so HDR emissives bloom cleanly
      const rtType = isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType;
      renderTarget = new THREE.WebGLRenderTarget(initW, initH, {
        type: rtType,
        samples: 0
      });

      composer = new EffectComposer(renderer, renderTarget);
      // Cap PostFX pixelRatio safely <= 1.0 to keep High mode thermally controlled on mobile
      const rendererPR = typeof renderer.getPixelRatio === 'function' ? renderer.getPixelRatio() : 1;
      const cappedPR = Math.min(rendererPR || 1, 1.0);
      composer.setPixelRatio(cappedPR);
      composer.setSize(initW, initH);

      // Dummy camera replaced dynamically on every render call
      renderPass = new RenderPass(scene, new THREE.PerspectiveCamera());
      composer.addPass(renderPass);

      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(initW * 0.5)), Math.max(1, Math.floor(initH * 0.5))),
        lastRainy ? cfg.bloomStrength + 0.09 : cfg.bloomStrength,
        cfg.bloomRadius,
        isWebGL2 ? cfg.bloomThreshold : 0.84
      );
      composer.addPass(bloomPass);

      gradePass = new ShaderPass(CinematicGradeShader);
      gradePass.uniforms.uExposure.value = renderer.toneMappingExposure || 0.98;
      gradePass.uniforms.uSaturation.value = lastRainy ? 0.94 : cfg.saturation;
      gradePass.uniforms.uContrast.value = cfg.contrast;
      gradePass.uniforms.uVignette.value = lastRainy ? cfg.vignette + 0.08 : cfg.vignette;
      composer.addPass(gradePass);

      origRender = renderer.render.bind(renderer);
      let insideComposer = false;
      let lastW = initW;
      let lastH = initH;

      renderer.__azubiPostFXActive = true;
      renderer.render = function (targetScene, targetCamera) {
        if (disposed || insideComposer || targetScene !== scene || !targetCamera || !composer) {
          return origRender(targetScene, targetCamera);
        }

        try {
          const cw = typeof window !== 'undefined' ? window.innerWidth : 320;
          const ch = typeof window !== 'undefined' ? window.innerHeight : 240;
          const curW = Math.max(dom.clientWidth || cw || 320, 64);
          const curH = Math.max(dom.clientHeight || ch || 240, 64);
          if (curW !== lastW || curH !== lastH) {
            lastW = curW;
            lastH = curH;
            composer.setSize(curW, curH);
          }

          renderPass.scene = targetScene;
          renderPass.camera = targetCamera;
          gradePass.uniforms.uExposure.value = renderer.toneMappingExposure || 0.98;

          insideComposer = true;
          composer.render();
          insideComposer = false;
        } catch {
          insideComposer = false;
          origRender(targetScene, targetCamera);
        }
      };

      disposeCssVignette();
      return true;
    } catch {
      // Safe fallback if GPU doesn't support float targets
      disposeComposer();
      ensureDirectToneMapping();
      ensureCssVignette(lastRainy);
      return false;
    }
  };

  const applyQuality = (nextQuality) => {
    if (disposed) return;
    currentQuality = getActiveGraphicsQuality(nextQuality);

    // On low & medium (default mobile tiers): skip EffectComposer / UnrealBloomPass / HalfFloatType completely
    if (currentQuality !== 'high' || !hasDedicatedRenderer) {
      disposeComposer();
      ensureDirectToneMapping();
      ensureCssVignette(lastRainy);
      return;
    }

    initComposer();
  };

  applyQuality(currentQuality);

  const unsubSettings =
    quality == null
      ? eventBus.on('settings:changed', (next) => {
          if (disposed) return;
          applyQuality(next?.graphicsQuality || getActiveGraphicsQuality());
        })
      : null;

  return {
    setWeatherMood({ rainy = false } = {}) {
      lastRainy = Boolean(rainy);
      if (disposed) return;
      if (gradePass && bloomPass) {
        gradePass.uniforms.uSaturation.value = lastRainy ? 0.94 : cfg.saturation;
        gradePass.uniforms.uVignette.value = lastRainy ? cfg.vignette + 0.08 : cfg.vignette;
        bloomPass.strength = lastRainy ? cfg.bloomStrength + 0.09 : cfg.bloomStrength;
      } else if (cssVigEl) {
        ensureCssVignette(lastRainy);
      }
    },
    setQuality(nextQuality) {
      applyQuality(nextQuality);
    },
    isComposerActive() {
      return Boolean(composer && !disposed);
    },
    getQuality() {
      return currentQuality;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubSettings?.();
      disposeComposer();
      disposeCssVignette();
    }
  };
}
