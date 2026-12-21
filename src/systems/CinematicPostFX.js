import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/* ============================================================================
 * CinematicPostFX.js
 * Lightweight mobile-optimized Post-Processing pipeline:
 *  - Selective HDR UnrealBloom (only bright LEDs, screens & street lamps glow)
 *  - ACES Filmic tone mapping + subtle contrast & saturation grade
 *  - Soft cinematic Vignette + accurate Linear-to-sRGB output
 *  - Non-invasive hook on renderer.render (zero edits to existing scenes!)
 * ============================================================================ */

const PRESET_TUNING = {
  street:   { bloomStrength: 0.30, bloomRadius: 0.52, bloomThreshold: 0.90, saturation: 1.07, contrast: 1.05, vignette: 0.24 },
  shop:     { bloomStrength: 0.22, bloomRadius: 0.42, bloomThreshold: 0.92, saturation: 1.06, contrast: 1.04, vignette: 0.18 },
  office:   { bloomStrength: 0.25, bloomRadius: 0.45, bloomThreshold: 0.90, saturation: 1.05, contrast: 1.05, vignette: 0.20 },
  interior: { bloomStrength: 0.24, bloomRadius: 0.44, bloomThreshold: 0.90, saturation: 1.05, contrast: 1.04, vignette: 0.22 }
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

/**
 * Fallback lightweight CSS vignette for scenes that don't expose their renderer
 * (e.g., BedroomScene uses main app renderer externally).
 */
function attachCssVignette(strength = 0.26) {
  const id = `azubi-cinematic-vig-${Math.floor(Math.random() * 1e6)}`;
  const el = document.createElement('div');
  el.id = id;
  el.style.cssText = `
    position: fixed; inset: 0; z-index: 2;
    pointer-events: none;
    background: radial-gradient(circle at 50% 50%,
      rgba(0,0,0,0) 58%,
      rgba(2,6,23,${(strength * 0.75).toFixed(2)}) 100%);
  `;
  document.body.appendChild(el);
  return {
    setWeatherMood() {},
    dispose() {
      el.remove();
    }
  };
}

/**
 * Attaches mobile-friendly Bloom + ACES + Vignette post-processing directly onto
 * an existing Three.js renderer without modifying the scene's own render loop.
 */
export function attachCinematicPostFX(scene, renderer, { preset = 'interior' } = {}) {
  if (!scene) return { setWeatherMood() {}, dispose() {} };
  const cfg = PRESET_TUNING[preset] || PRESET_TUNING.interior;

  // If no dedicated renderer reference was passed, provide subtle lens framing
  if (!renderer || typeof renderer.render !== 'function' || !renderer.domElement) {
    return attachCssVignette(cfg.vignette);
  }

  // Avoid double-hooking the same renderer
  if (renderer.__azubiPostFXActive) {
    return { setWeatherMood() {}, dispose() {} };
  }

  let composer = null;
  let renderTarget = null;
  let renderPass = null;
  let bloomPass = null;
  let gradePass = null;
  let origRender = null;
  let disposed = false;

  try {
    const dom = renderer.domElement;
    const initW = Math.max(dom.clientWidth || window.innerWidth || 320, 64);
    const initH = Math.max(dom.clientHeight || window.innerHeight || 240, 64);
    const isWebGL2 = Boolean(renderer.capabilities?.isWebGL2);

    // Use HalfFloatType on WebGL2 so only true HDR emissives (>0.9) bloom cleanly
    const rtType = isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType;
    renderTarget = new THREE.WebGLRenderTarget(initW, initH, {
      type: rtType,
      samples: 0
    });

    composer = new EffectComposer(renderer, renderTarget);
    const cappedPR = Math.min(renderer.getPixelRatio ? renderer.getPixelRatio() : 1, 1.5);
    composer.setPixelRatio(cappedPR);
    composer.setSize(initW, initH);

    // Dummy camera replaced dynamically on every render call
    renderPass = new RenderPass(scene, new THREE.PerspectiveCamera());
    composer.addPass(renderPass);

    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(initW * 0.5), Math.floor(initH * 0.5)),
      cfg.bloomStrength,
      cfg.bloomRadius,
      isWebGL2 ? cfg.bloomThreshold : 0.84
    );
    composer.addPass(bloomPass);

    gradePass = new ShaderPass(CinematicGradeShader);
    gradePass.uniforms.uExposure.value = renderer.toneMappingExposure || 0.98;
    gradePass.uniforms.uSaturation.value = cfg.saturation;
    gradePass.uniforms.uContrast.value = cfg.contrast;
    gradePass.uniforms.uVignette.value = cfg.vignette;
    composer.addPass(gradePass);

    origRender = renderer.render.bind(renderer);
    let insideComposer = false;
    let lastW = initW;
    let lastH = initH;

    renderer.__azubiPostFXActive = true;
    renderer.render = function (targetScene, targetCamera) {
      if (disposed || insideComposer || targetScene !== scene || !targetCamera) {
        return origRender(targetScene, targetCamera);
      }

      try {
        const curW = Math.max(dom.clientWidth || window.innerWidth || 320, 64);
        const curH = Math.max(dom.clientHeight || window.innerHeight || 240, 64);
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
  } catch {
    // Safe fallback if GPU doesn't support float targets
    return attachCssVignette(cfg.vignette);
  }

  return {
    setWeatherMood({ rainy = false } = {}) {
      if (!gradePass || !bloomPass || disposed) return;
      gradePass.uniforms.uSaturation.value = rainy ? 0.94 : cfg.saturation;
      gradePass.uniforms.uVignette.value = rainy ? cfg.vignette + 0.08 : cfg.vignette;
      bloomPass.strength = rainy ? cfg.bloomStrength + 0.09 : cfg.bloomStrength;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (origRender) {
        renderer.render = origRender;
      }
      renderer.__azubiPostFXActive = false;
      bloomPass?.dispose?.();
      composer?.dispose?.();
      renderTarget?.dispose?.();
    }
  };
}
