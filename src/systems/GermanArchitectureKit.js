import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { isFullScreenUIOverlayOpen } from './SmartThermalOptimizer.js';
import { timeSystem } from './TimeSystem.js';

const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();
const _hsl = { h: 0, s: 0, l: 0 };

function createGermanSkyDome(scene, pool) {
  const geo = new THREE.SphereGeometry(92, 24, 16);
  pool.geos.push(geo);

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    transparent: true,
    uniforms: {
      uTopColor:     { value: new THREE.Color('#2f6ec4') },
      uHorizonColor: { value: new THREE.Color('#d9ecff') },
      uGroundColor:  { value: new THREE.Color('#8ea2b8') },
      uSunDir:       { value: new THREE.Vector3(-0.42, 0.48, -0.76).normalize() },
      uSunColor:     { value: new THREE.Color('#fff5d6') },
      uOpacity:      { value: 1.0 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uOpacity;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;
        vec3 sky = h >= 0.0
          ? mix(uHorizonColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.58))
          : mix(uHorizonColor, uGroundColor, clamp(-h * 4.0, 0.0, 1.0));

        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        sky += uSunColor * (pow(sunAmt, 14.0) * 0.24 + pow(sunAmt, 220.0) * 0.65);

        gl_FragColor = vec4(sky, uOpacity);
      }
    `
  });
  pool.mats.push(mat);

  const dome = new THREE.Mesh(geo, mat);
  dome.renderOrder = -10;
  scene.add(dome);

  return {
    mesh: dome,
    syncWithSceneBg(bg) {
      if (!(bg instanceof THREE.Color)) return;
      bg.getHSL(_hsl);
      if (_hsl.l < 0.24) {
        dome.visible = false;
        return;
      }
      dome.visible = true;
      const dayFactor = THREE.MathUtils.clamp((_hsl.l - 0.24) / 0.34, 0, 1);
      mat.uniforms.uOpacity.value = dayFactor;

      if (_hsl.h < 0.15 && _hsl.s > 0.25) {
        mat.uniforms.uTopColor.value.set('#2c3e6e');
        mat.uniforms.uHorizonColor.value.copy(bg).offsetHSL(0, 0.08, 0.08);
        mat.uniforms.uSunColor.value.set('#ff9e58');
      } else if (_hsl.s < 0.24) {
        mat.uniforms.uTopColor.value.copy(bg).multiplyScalar(0.84);
        mat.uniforms.uHorizonColor.value.copy(bg).multiplyScalar(1.12);
        mat.uniforms.uSunColor.value.set('#cbd5e1');
      } else {
        mat.uniforms.uTopColor.value.set('#2d6dc4');
        mat.uniforms.uHorizonColor.value.set('#dceeff');
        mat.uniforms.uSunColor.value.set('#fff6d6');
      }
    }
  };
}

function buildCleanStreetLandmarks(root, helpers) {
  const { put, mTrack, bTrack, makeTex } = helpers;
  const sidewalkY = 0.14;

  const mAnthracite = mTrack({ color: '#1f2937', roughness: 0.42, metalness: 0.62 });
  const mSteel = mTrack({ color: '#94a3b8', roughness: 0.30, metalness: 0.78 });
  const mCopperGreen = mTrack({ color: '#2d6a5c', roughness: 0.46, metalness: 0.38 });
  const mPostYellow = mTrack({ color: '#facc15', roughness: 0.34, metalness: 0.22 });

  /* 1. Berliner Litfaßsäule placed cleanly on open Far Sidewalk (-13.5, -7.8) */
  const lit = new THREE.Group();
  lit.position.set(-13.5, sidewalkY, -7.8);
  root.add(lit);

  const posterTex = makeTex(512, 256, (g, w, h) => {
    g.fillStyle = '#f8fafc'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#0f172a'; g.fillRect(8, 12, 156, 232);
    g.fillStyle = '#38bdf8'; g.fillRect(8, 12, 156, 44);
    g.fillStyle = '#0f172a'; g.font = 'bold 20px sans-serif'; g.textAlign = 'center';
    g.fillText('BERLIN IT', 86, 41);
    g.fillStyle = '#facc15'; g.font = 'bold 18px sans-serif';
    g.fillText('AUSBILDUNG', 86, 118);
    g.fillStyle = '#e2e8f0'; g.font = '15px sans-serif';
    g.fillText('IHK · 2026', 86, 156);

    g.fillStyle = '#991b1b'; g.fillRect(174, 12, 156, 232);
    g.fillStyle = '#fef3c7'; g.font = 'bold 21px sans-serif';
    g.fillText('KONZERT', 252, 66);
    g.fillText('HAUS', 252, 96);
    g.fillStyle = '#facc15'; g.font = 'bold 16px sans-serif';
    g.fillText('SYMPHONIE', 252, 162);

    g.fillStyle = '#fef3c7'; g.fillRect(340, 12, 164, 232);
    g.fillStyle = '#b45309'; g.fillRect(340, 12, 164, 52);
    g.fillStyle = '#ffffff'; g.font = 'bold 20px sans-serif';
    g.fillText('FRISCH!', 422, 46);
    g.fillStyle = '#78350f'; g.font = 'bold 22px sans-serif';
    g.fillText('BREZEL', 422, 130);
    g.fillText('1,20 €', 422, 174);
  });

  put(new THREE.CylinderGeometry(0.62, 0.66, 0.36, 22), mAnthracite, 0, 0.18, 0, lit);
  put(new THREE.CylinderGeometry(0.56, 0.56, 2.05, 22), mTrack({ map: posterTex, roughness: 0.62 }), 0, 1.38, 0, lit);
  const capPts = [
    new THREE.Vector2(0.58, 0.0),
    new THREE.Vector2(0.64, 0.06),
    new THREE.Vector2(0.60, 0.14),
    new THREE.Vector2(0.46, 0.32),
    new THREE.Vector2(0.18, 0.44),
    new THREE.Vector2(0.0,  0.50)
  ];
  put(new THREE.LatheGeometry(capPts, 22), mCopperGreen, 0, 2.40, 0, lit);

  /* 2. Yellow Deutsche Post Street Postbox cleanly beside Haus Nr. 14 (-13.0, 5.75) */
  const pb = new THREE.Group();
  pb.position.set(-13.0, sidewalkY, 5.75);
  pb.rotation.y = Math.PI;
  root.add(pb);

  const postTex = makeTex(192, 224, (g, w, h) => {
    g.fillStyle = '#facc15'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#0f172a'; g.fillRect(24, 24, 144, 18);
    g.strokeStyle = '#0f172a'; g.lineWidth = 7;
    g.beginPath(); g.arc(96, 98, 26, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#0f172a'; g.fillRect(66, 94, 60, 8);
    g.fillStyle = '#ffffff'; g.fillRect(28, 142, 136, 60);
    g.strokeStyle = '#0f172a'; g.lineWidth = 3; g.strokeRect(28, 142, 136, 60);
    g.fillStyle = '#0f172a'; g.font = 'bold 16px sans-serif'; g.textAlign = 'center';
    g.fillText('Deutsche Post', 96, 165);
    g.font = 'bold 14px sans-serif';
    g.fillText('Mo-Sa 17:00', 96, 188);
  });

  put(new THREE.CylinderGeometry(0.038, 0.042, 1.12, 10), mSteel, 0, 0.56, 0, pb);
  put(new RoundedBoxGeometry(0.42, 0.52, 0.28, 2, 0.025), mPostYellow, 0, 1.24, 0, pb);
  put(new THREE.BoxGeometry(0.45, 0.04, 0.34), mPostYellow, 0, 1.51, 0.02, pb, [0.18, 0, 0]);
  put(new THREE.PlaneGeometry(0.36, 0.44), bTrack({ map: postTex }), 0, 1.24, 0.143, pb);
}

function buildGermanApartmentDetails(root, helpers) {
  const { put, gTrack, mTrack } = helpers;

  const mWhiteTrim = mTrack({ color: '#f4f4f0', roughness: 0.45 });
  const mThermoCap = mTrack({ color: '#e2e8f0', roughness: 0.4 });
  const mChrome = mTrack({ color: '#cbd5e1', roughness: 0.18, metalness: 0.88 });

  // Verified Apartment bounds: x[-3.38..3.38], z[-3.37..3.58], ceiling y=2.80
  const W = 6.76;
  const D = 6.95;
  const cx = 0;
  const cz = 0.105;
  const cY = 2.76;

  // White Altbau Ceiling Crown Moulding
  put(new THREE.BoxGeometry(W, 0.08, 0.06), mWhiteTrim, cx, cY, -3.34, root);
  put(new THREE.BoxGeometry(W, 0.08, 0.06), mWhiteTrim, cx, cY, 3.55, root);
  put(new THREE.BoxGeometry(0.06, 0.08, D), mWhiteTrim, -3.35, cY, cz, root);
  put(new THREE.BoxGeometry(0.06, 0.08, D), mWhiteTrim, 3.35, cY, cz, root);

  // Schuko Light Switch & Wall Socket on clear East wall (x=3.36, z=0.95)
  const sw = new THREE.Group();
  sw.position.set(3.365, 1.12, 0.95);
  sw.rotation.y = -Math.PI / 2;
  root.add(sw);
  put(new RoundedBoxGeometry(0.085, 0.085, 0.014, 2, 0.004), mWhiteTrim, 0, 0, 0, sw);
  put(new RoundedBoxGeometry(0.056, 0.056, 0.018, 2, 0.003), mThermoCap, 0, 0, 0.004, sw);
  put(new RoundedBoxGeometry(0.085, 0.085, 0.014, 2, 0.004), mWhiteTrim, 0, -0.78, 0, sw);
  put(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 14), mChrome, 0, -0.78, 0.004, sw, [Math.PI / 2, 0, 0]);

  // Soft Diagonal Window Sunbeams streaming from the REAL North window (x=0, z=-3.45)
  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color('#fff1c9') },
      uOpacity: { value: 0.065 }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float edgeX = sin(vUv.x * 3.14159265);
        float fadeY = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
        float alpha = edgeX * edgeX * fadeY * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `
  });
  helpers.mats.push(beamMat);

  const beamGeo = gTrack(new THREE.PlaneGeometry(1.3, 2.8));
  const beams = [];
  for (let i = 0; i < 2; i++) {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(-0.35 + i * 0.65, 1.45, -2.55);
    beam.rotation.set(-0.48, 0.08 * (i === 0 ? -1 : 1), 0);
    beam.renderOrder = 3;
    root.add(beam);
    beams.push(beam);
  }
  return { beamMat, beams };
}

export function attachGermanArchitectureKit(scene, { preset = 'interior' } = {}) {
  if (!scene || (preset !== 'street' && preset !== 'interior')) {
    return { dispose() {} };
  }

  let disposed = false;
  let rafId = null;
  let lastSync = 0;

  const geos = [];
  const mats = [];
  const texs = [];

  const helpers = {
    geos,
    mats,
    texs,
    gTrack: (g) => { geos.push(g); return g; },
    mTrack: (opts) => { const m = new THREE.MeshStandardMaterial(opts); mats.push(m); return m; },
    bTrack: (opts) => { const m = new THREE.MeshBasicMaterial(opts); mats.push(m); return m; },
    makeTex: (w, h, draw) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      draw(c.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      texs.push(t);
      return t;
    },
    put: (geo, mat, x, y, z, parent, rot = null) => {
      const m = new THREE.Mesh(geo, mat);
      geos.push(geo);
      m.position.set(x, y, z);
      if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
      parent.add(m);
      return m;
    }
  };

  const root = new THREE.Group();
  root.name = `azubi-german-arch-${preset}`;
  scene.add(root);

  let beamState = null;

  try {
    if (preset === 'street') {
      // AtmosphereModule already renders the dynamic day/night/stars sky dome on the street.
      buildCleanStreetLandmarks(root, helpers);
    } else if (preset === 'interior') {
      beamState = buildGermanApartmentDetails(root, helpers);
    }
  } catch {
    // Graceful non-fatal fallback
  }

  let onVisibilityChange = null;
  if (beamState) {
    const syncSunbeams = () => {
      const h = (timeSystem.getNormalizedDayTime?.() ?? 0.4) * 24;
      const dayFactor = h >= 7 && h <= 18
        ? Math.min(1, Math.min((h - 7) / 1.5, (18 - h) / 1.5))
        : 0;
      beamState.beamMat.uniforms.uOpacity.value = 0.065 * dayFactor;
      const show = dayFactor > 0.01;
      for (let i = 0; i < beamState.beams.length; i++) beamState.beams[i].visible = show;
    };
    const tick = (now) => {
      if (disposed) return;
      if (document.hidden) {
        rafId = null;
        return;
      }
      rafId = requestAnimationFrame(tick);
      if (isFullScreenUIOverlayOpen()) return;
      if (now - lastSync >= 450) {
        lastSync = now;
        syncSunbeams();
      }
    };
    onVisibilityChange = () => {
      if (disposed) return;
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else if (!rafId) {
        lastSync = 0;
        rafId = requestAnimationFrame(tick);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    syncSunbeams();
    if (!document.hidden) rafId = requestAnimationFrame(tick);
  }

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      if (onVisibilityChange) {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      root.parent?.remove(root);
      geos.forEach((g) => g?.dispose?.());
      mats.forEach((m) => m?.dispose?.());
      texs.forEach((t) => t?.dispose?.());
    }
  };
}
