import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/* ============================================================================
 * GermanArchitectureKit.js
 * Authentic 3D German Architectural & Street Detailing (Zero legacy edits):
 *  - STREET ('street'):
 *      1. Physical Rayleigh-style Gradient Sky Dome (adapts smoothly to rain/dusk/night!)
 *      2. Gründerzeit Building Facade Cornices (Gesims) + Roofline Trim
 *      3. Red Geranium Flower Boxes (Blumenkästen) under detected upper windows
 *      4. Classic German Striped Shop Awnings (Markisen)
 *      5. Iconic Berliner Litfaßsäule (Advertising Pillar with Lathe copper cap)
 *      6. Iconic Yellow Deutsche Post Postbox (Posthorn + collection plate)
 *      7. Iconic Green/Yellow Haltestelle (H) Bus Stop Mast & Timetable Vitrine
 *      8. Classic German Enamel Street Sign (Lindenstraße), Tempo 30 & Zebrastreifen
 *      9. Anthracite Curb Bollards (Poller) with reflective red/white bands + BSR Bin
 *  - APARTMENT ('interior'):
 *      1. White Altbau Baseboards (Fußleisten) & Ceiling Crown Moulding (Stuck)
 *      2. Detailed 3D German Ribbed Radiator (Heizkörper) with 1-5 Thermostat
 *      3. Authentic German Schuko Light Switch & Double Wall Socket
 *      4. Soft Volumetric Diagonal Window Sunbeams (God Rays Shader)
 * ============================================================================ */

const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();
const _hsl = { h: 0, s: 0, l: 0 };

/* ---------------- Physical Atmospheric Sky Dome Shader ---------------- */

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

        // Soft Rayleigh solar halo & crisp sun disc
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
      // Fade out smoothly during dark night so stars & moon from GermanNightAtmosphere shine cleanly!
      if (_hsl.l < 0.24) {
        dome.visible = false;
        return;
      }
      dome.visible = true;
      const dayFactor = THREE.MathUtils.clamp((_hsl.l - 0.24) / 0.34, 0, 1);
      mat.uniforms.uOpacity.value = dayFactor;

      if (_hsl.h < 0.15 && _hsl.s > 0.25) {
        // Golden German sunset / dusk
        mat.uniforms.uTopColor.value.set('#2c3e6e');
        mat.uniforms.uHorizonColor.value.copy(bg).offsetHSL(0, 0.08, 0.08);
        mat.uniforms.uSunColor.value.set('#ff9e58');
      } else if (_hsl.s < 0.24) {
        // Overcast / rainy German sky
        mat.uniforms.uTopColor.value.copy(bg).multiplyScalar(0.84);
        mat.uniforms.uHorizonColor.value.copy(bg).multiplyScalar(1.12);
        mat.uniforms.uSunColor.value.set('#cbd5e1');
      } else {
        // Clear crisp German afternoon sky
        mat.uniforms.uTopColor.value.set('#2d6dc4');
        mat.uniforms.uHorizonColor.value.set('#dceeff');
        mat.uniforms.uSunColor.value.set('#fff6d6');
      }
    }
  };
}

/* ---------------- Scene Geometry Scanner (Zero Clipping!) ---------------- */

function scanStreetLayout(scene) {
  let roadBox = null;
  let sidewalkY = 0.14;
  const buildings = [];
  const obstacles = [];

  scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry || !obj.visible) return;
    obj.updateWorldMatrix(true, false);
    _box.setFromObject(obj);
    _box.getSize(_size);
    _box.getCenter(_center);

    // 1. Main road asphalt (longest dark flat ground surface)
    if (_size.y <= 0.35 && _box.max.y <= 0.28 && _box.min.y >= -0.6 && _size.x > 18 && _size.z >= 4.5 && _size.z <= 12) {
      if (!roadBox || _size.x > roadBox.max.x - roadBox.min.x) {
        roadBox = _box.clone();
      }
      return;
    }

    // 2. Sidewalk top height
    if (_size.y >= 0.06 && _size.y <= 0.32 && _box.max.y > 0.04 && _box.max.y <= 0.30 && _size.x > 12 && _size.z >= 1.5 && _size.z <= 5.5) {
      sidewalkY = Math.max(sidewalkY, _box.max.y);
      return;
    }

    // 3. Tall building walls (Altbau facades)
    if (_size.y >= 4.2 && _size.x >= 2.8 && Math.abs(_center.z) >= 4.5) {
      buildings.push({ box: _box.clone(), size: _size.clone(), center: _center.clone() });
      return;
    }

    // 4. Existing curb obstacles (poles, bus, cars, Pfandautomat, benches)
    if (_size.y >= 0.5 && _box.min.y < 1.8 && _size.x < 12 && _size.z < 6) {
      obstacles.push(_box.clone());
    }
  });

  const roadMinZ = roadBox ? roadBox.min.z : -3.6;
  const roadMaxZ = roadBox ? roadBox.max.z : 3.6;
  const roadMinX = roadBox ? roadBox.min.x + 2 : -28;
  const roadMaxX = roadBox ? roadBox.max.x - 2 : 28;

  const isSpotClear = (x, z, rad = 0.65) =>
    !obstacles.some(
      (b) => x + rad > b.min.x && x - rad < b.max.x && z + rad > b.min.z && z - rad < b.max.z
    );

  const reserveSpot = (x, z, rad = 0.65) => {
    obstacles.push(
      new THREE.Box3(
        new THREE.Vector3(x - rad, 0, z - rad),
        new THREE.Vector3(x + rad, 3, z + rad)
      )
    );
  };

  return { roadMinZ, roadMaxZ, roadMinX, roadMaxX, sidewalkY, buildings, isSpotClear, reserveSpot };
}

/* ---------------- Authentic German 3D Street Landmarks ---------------- */

function buildGermanStreetProps(root, layout, helpers) {
  const { put, gTrack, mTrack, bTrack, makeTex } = helpers;
  const { roadMinZ, roadMaxZ, sidewalkY, buildings, isSpotClear, reserveSpot } = layout;

  const northCurbZ = roadMinZ - 0.42;
  const southCurbZ = roadMaxZ + 0.42;

  /* ---- Shared High-Craft Architectural Materials ---- */
  const mStoneTrim = mTrack({ color: '#e6dfd3', roughness: 0.78 });
  const mAnthracite = mTrack({ color: '#1f2937', roughness: 0.42, metalness: 0.62 });
  const mSteel = mTrack({ color: '#94a3b8', roughness: 0.30, metalness: 0.78 });
  const mCopperGreen = mTrack({ color: '#2d6a5c', roughness: 0.46, metalness: 0.38 });
  const mPostYellow = mTrack({ color: '#facc15', roughness: 0.34, metalness: 0.22 });
  const mTerracotta = mTrack({ color: '#9a4326', roughness: 0.80 });
  const mFoliage = mTrack({ color: '#266134', roughness: 0.86 });
  const mGeraniumRed = mTrack({ color: '#dc2626', roughness: 0.72 });
  const mGeraniumPink = mTrack({ color: '#f43f5e', roughness: 0.72 });
  const mBsrOrange = mTrack({ color: '#ea580c', roughness: 0.42, metalness: 0.25 });

  /* ---- 1. Gründerzeit Building Facade Cornices (Gesims), Geranium Boxes & Shop Awnings ---- */
  const seenFacadeKeys = new Set();
  const awningColors = [
    ['#991b1b', '#fef2f2'], // Classic German Bäckerei crimson/cream
    ['#14532d', '#f0fdf4'], // Classic Apotheke / Café forest green/cream
    ['#1e3a8a', '#eff6ff']  // Classic Buchhandlung / Bistro navy/white
  ];

  buildings.forEach((b, idx) => {
    const isNorth = b.center.z < 0;
    const faceZ = isNorth ? b.box.max.z : b.box.min.z;
    const dirZ = isNorth ? 1 : -1;
    const width = b.size.x;
    const height = b.size.y;

    // Deduplicate overlapping wall segments
    const key = `${Math.round(b.center.x / 2)}_${isNorth ? 'N' : 'S'}`;
    if (seenFacadeKeys.has(key) || width < 3.2) return;
    seenFacadeKeys.add(key);

    // Classic horizontal Altbau stone stringcourse above ground floor (y ≈ 3.45m)
    if (height >= 5.2) {
      put(
        new THREE.BoxGeometry(width + 0.08, 0.16, 0.18),
        mStoneTrim,
        b.center.x, 3.45, faceZ + dirZ * 0.06, root
      );
      // Top roofline projecting stone cornice (Dachgesims)
      put(
        new THREE.BoxGeometry(width + 0.16, 0.22, 0.26),
        mStoneTrim,
        b.center.x, b.box.max.y - 0.12, faceZ + dirZ * 0.10, root
      );
      // Ground-floor dark sandstone plinth (Sockel)
      put(
        new THREE.BoxGeometry(width + 0.04, 0.52, 0.08),
        mAnthracite,
        b.center.x, sidewalkY + 0.26, faceZ + dirZ * 0.02, root
      );

      // Authentic German Red Geranium Window Flower Boxes (Blumenkästen) along 2nd floor!
      const boxCount = Math.min(3, Math.max(1, Math.floor(width / 3.0)));
      for (let i = 0; i < boxCount; i++) {
        const fx = b.box.min.x + ((i + 0.5) / boxCount) * width;
        const fy = 4.35;
        const fz = faceZ + dirZ * 0.14;

        put(new RoundedBoxGeometry(0.86, 0.16, 0.20, 2, 0.02), mTerracotta, fx, fy, fz, root);
        put(new THREE.BoxGeometry(0.80, 0.14, 0.18), mFoliage, fx, fy + 0.12, fz, root);
        for (let f = -1; f <= 1; f++) {
          put(
            new THREE.SphereGeometry(0.065, 7, 6),
            (i + f) % 2 === 0 ? mGeraniumRed : mGeraniumPink,
            fx + f * 0.24, fy + 0.20, fz + dirZ * 0.03, root
          );
        }
      }
    }

    // Striped Canvas Awning (Markise) on select north-side ground-floor shops
    if (isNorth && width >= 4.2 && idx % 2 === 0) {
      const [c1, c2] = awningColors[idx % awningColors.length];
      const awTex = makeTex(256, 128, (g, w, h) => {
        for (let sx = 0; sx < w; sx += 32) {
          g.fillStyle = (sx / 32) % 2 === 0 ? c1 : c2;
          g.fillRect(sx, 0, 32, h);
        }
        g.fillStyle = 'rgba(0,0,0,0.18)';
        g.fillRect(0, h - 14, w, 14);
      });
      const awMat = mTrack({ map: awTex, roughness: 0.85, side: THREE.DoubleSide });
      const awW = Math.min(3.6, width * 0.52);
      put(
        new THREE.BoxGeometry(awW, 0.06, 0.92),
        awMat,
        b.center.x, 2.72, faceZ + 0.44, root, [0.36, 0, 0]
      );
      // Scalloped front valance strip
      put(
        new THREE.BoxGeometry(awW, 0.16, 0.04),
        awMat,
        b.center.x, 2.50, faceZ + 0.86, root
      );
    }
  });

  /* ---- 2. Iconic Berliner Litfaßsäule (Cylindrical Advertising Pillar) ---- */
  const litCandidates = [
    { x: -7.5, z: northCurbZ - 0.55 },
    { x: 11.5, z: northCurbZ - 0.55 },
    { x: -11.5, z: southCurbZ + 0.55 }
  ];
  const litSpot = litCandidates.find((c) => isSpotClear(c.x, c.z, 0.72));
  if (litSpot) {
    reserveSpot(litSpot.x, litSpot.z, 0.72);
    const lit = new THREE.Group();
    lit.position.set(litSpot.x, sidewalkY, litSpot.z);
    root.add(lit);

    const posterTex = makeTex(512, 256, (g, w, h) => {
      g.fillStyle = '#f8fafc'; g.fillRect(0, 0, w, h);
      // Poster 1: Berlin Tech Festival
      g.fillStyle = '#0f172a'; g.fillRect(8, 12, 156, 232);
      g.fillStyle = '#38bdf8'; g.fillRect(8, 12, 156, 44);
      g.fillStyle = '#0f172a'; g.font = 'bold 20px sans-serif'; g.textAlign = 'center';
      g.fillText('BERLIN IT', 86, 41);
      g.fillStyle = '#facc15'; g.font = 'bold 18px sans-serif';
      g.fillText('AUSBILDUNG', 86, 118);
      g.fillStyle = '#e2e8f0'; g.font = '15px sans-serif';
      g.fillText('IHK · 2026', 86, 156);

      // Poster 2: Konzerthaus Klassik
      g.fillStyle = '#991b1b'; g.fillRect(174, 12, 156, 232);
      g.fillStyle = '#fef3c7'; g.font = 'bold 21px sans-serif';
      g.fillText('KONZERT', 252, 66);
      g.fillText('HAUS', 252, 96);
      g.fillStyle = '#facc15'; g.font = 'bold 16px sans-serif';
      g.fillText('SYMPHONIE', 252, 162);

      // Poster 3: Bäckerei Angebot
      g.fillStyle = '#fef3c7'; g.fillRect(340, 12, 164, 232);
      g.fillStyle = '#b45309'; g.fillRect(340, 12, 164, 52);
      g.fillStyle = '#ffffff'; g.font = 'bold 20px sans-serif';
      g.fillText('FRISCH!', 422, 46);
      g.fillStyle = '#78350f'; g.font = 'bold 22px sans-serif';
      g.fillText('BREZEL', 422, 130);
      g.fillText('1,20 €', 422, 174);
    });

    // Stepped stone base + poster cylinder + Lathe-profiled copper cap!
    put(new THREE.CylinderGeometry(0.62, 0.66, 0.36, 22), mAnthracite, 0, 0.18, 0, lit);
    put(
      new THREE.CylinderGeometry(0.56, 0.56, 2.05, 22),
      mTrack({ map: posterTex, roughness: 0.62 }),
      0, 1.38, 0, lit
    );
    const capPts = [
      new THREE.Vector2(0.58, 0.0),
      new THREE.Vector2(0.64, 0.06),
      new THREE.Vector2(0.60, 0.14),
      new THREE.Vector2(0.46, 0.32),
      new THREE.Vector2(0.18, 0.44),
      new THREE.Vector2(0.0,  0.50)
    ];
    put(new THREE.LatheGeometry(capPts, 22), mCopperGreen, 0, 2.40, 0, lit);
  }

  /* ---- 3. Iconic Yellow Deutsche Post Briefkasten (Street Postbox) ---- */
  const postCandidates = [
    { x: -3.2, z: southCurbZ + 0.35 },
    { x: 4.5,  z: southCurbZ + 0.35 },
    { x: 1.5,  z: northCurbZ - 0.35 }
  ];
  const postSpot = postCandidates.find((c) => isSpotClear(c.x, c.z, 0.5));
  if (postSpot) {
    reserveSpot(postSpot.x, postSpot.z, 0.5);
    const pb = new THREE.Group();
    pb.position.set(postSpot.x, sidewalkY, postSpot.z);
    if (postSpot.z > 0) pb.rotation.y = Math.PI;
    root.add(pb);

    const postTex = makeTex(192, 224, (g, w, h) => {
      g.fillStyle = '#facc15'; g.fillRect(0, 0, w, h);
      // Mail slot
      g.fillStyle = '#0f172a'; g.fillRect(24, 24, 144, 18);
      // Iconic stylized Posthorn ring + text
      g.strokeStyle = '#0f172a'; g.lineWidth = 7;
      g.beginPath(); g.arc(96, 98, 26, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#0f172a'; g.fillRect(66, 94, 60, 8);
      // White Leerung timetable plate
      g.fillStyle = '#ffffff'; g.fillRect(28, 142, 136, 60);
      g.strokeStyle = '#0f172a'; g.lineWidth = 3; g.strokeRect(28, 142, 136, 60);
      g.fillStyle = '#0f172a'; g.font = 'bold 16px sans-serif'; g.textAlign = 'center';
      g.fillText('Deutsche Post', 96, 165);
      g.font = 'bold 14px sans-serif';
      g.fillText('Mo-Sa 17:00', 96, 188);
    });

    put(new THREE.CylinderGeometry(0.038, 0.042, 1.12, 10), mSteel, 0, 0.56, 0, pb);
    put(new RoundedBoxGeometry(0.42, 0.52, 0.28, 2, 0.025), mPostYellow, 0, 1.24, 0, pb);
    // Rain hood
    put(new THREE.BoxGeometry(0.45, 0.04, 0.34), mPostYellow, 0, 1.51, 0.02, pb, [0.18, 0, 0]);
    put(new THREE.PlaneGeometry(0.36, 0.44), bTrack({ map: postTex }), 0, 1.24, 0.143, pb);
  }

  /* ---- 4. Iconic German Bus Stop Mast — Haltestelle (Green/Yellow "H") ---- */
  const hCandidates = [
    { x: -8.6, z: southCurbZ + 0.15 },
    { x: -12.5, z: southCurbZ + 0.15 },
    { x: -5.5, z: southCurbZ + 0.15 }
  ];
  const hSpot = hCandidates.find((c) => isSpotClear(c.x, c.z, 0.45));
  if (hSpot) {
    reserveSpot(hSpot.x, hSpot.z, 0.45);
    const hs = new THREE.Group();
    hs.position.set(hSpot.x, sidewalkY, hSpot.z);
    root.add(hs);

    const hDiscTex = makeTex(192, 192, (g, w, h) => {
      g.fillStyle = '#facc15'; g.beginPath(); g.arc(96, 96, 92, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#15803d'; g.lineWidth = 18;
      g.beginPath(); g.arc(96, 96, 80, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#15803d'; g.font = '900 108px sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('H', 96, 102);
    });
    const fahrplanTex = makeTex(192, 128, (g, w, h) => {
      g.fillStyle = '#15803d'; g.fillRect(0, 0, w, 38);
      g.fillStyle = '#ffffff'; g.fillRect(0, 38, w, h - 38);
      g.fillStyle = '#facc15'; g.font = 'bold 20px sans-serif'; g.textAlign = 'center';
      g.fillText('BUS 42 · BVG', 96, 26);
      g.fillStyle = '#0f172a'; g.font = 'bold 16px sans-serif';
      g.fillText('Lindenstraße', 96, 66);
      g.font = '14px monospace';
      g.fillText('07:15  07:30  07:45', 96, 95);
      g.fillText('TechNova IT / IHK', 96, 116);
    });

    put(new THREE.CylinderGeometry(0.036, 0.04, 2.75, 10), mSteel, 0, 1.375, 0, hs);
    // Double-sided iconic H sign disc
    put(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 22), mPostYellow, 0, 2.68, 0, hs, [Math.PI / 2, 0, 0]);
    put(new THREE.CircleGeometry(0.23, 22), bTrack({ map: hDiscTex }), 0, 2.68, 0.018, hs);
    put(new THREE.CircleGeometry(0.23, 22), bTrack({ map: hDiscTex }), 0, 2.68, -0.018, hs, [0, Math.PI, 0]);
    // Bus 42 timetable box
    put(new RoundedBoxGeometry(0.46, 0.34, 0.06, 2, 0.01), mAnthracite, 0, 1.58, 0, hs);
    put(new THREE.PlaneGeometry(0.42, 0.28), bTrack({ map: fahrplanTex }), 0, 1.58, 0.033, hs);
    put(new THREE.PlaneGeometry(0.42, 0.28), bTrack({ map: fahrplanTex }), 0, 1.58, -0.033, hs, [0, Math.PI, 0]);
  }

  /* ---- 5. Classic German Street Name Sign (Lindenstraße) & Traffic Signs ---- */
  const addSignPost = (x, z, buildTop) => {
    if (!isSpotClear(x, z, 0.35)) return;
    reserveSpot(x, z, 0.35);
    const sp = new THREE.Group();
    sp.position.set(x, sidewalkY, z);
    root.add(sp);
    put(new THREE.CylinderGeometry(0.028, 0.032, 2.45, 8), mSteel, 0, 1.225, 0, sp);
    buildTop(sp);
  };

  // Classic German Enamel Street Sign: "Lindenstraße"
  addSignPost(1.2, northCurbZ - 0.12, (sp) => {
    const tex = makeTex(256, 72, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#0f172a'; g.lineWidth = 6; g.strokeRect(5, 5, w - 10, h - 10);
      g.fillStyle = '#0f172a'; g.font = 'bold 31px serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('Lindenstraße', w / 2, h / 2 + 2);
    });
    put(new THREE.BoxGeometry(0.76, 0.21, 0.024), mAnthracite, 0, 2.36, 0, sp);
    put(new THREE.PlaneGeometry(0.73, 0.19), bTrack({ map: tex }), 0, 2.36, 0.014, sp);
    put(new THREE.PlaneGeometry(0.73, 0.19), bTrack({ map: tex }), 0, 2.36, -0.014, sp, [0, Math.PI, 0]);
  });

  // German Speed Limit 30 (Zeichen 274-30)
  addSignPost(-14.5, northCurbZ - 0.10, (sp) => {
    const tex = makeTex(192, 192, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(96, 96, 92, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#dc2626'; g.lineWidth = 22;
      g.beginPath(); g.arc(96, 96, 80, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#0f172a'; g.font = '900 84px sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('30', 96, 102);
    });
    put(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 20), mSteel, 0, 2.35, 0, sp, [Math.PI / 2, 0, 0]);
    put(new THREE.CircleGeometry(0.23, 20), bTrack({ map: tex }), 0, 2.35, 0.012, sp);
    put(new THREE.CircleGeometry(0.23, 20), bTrack({ map: tex }), 0, 2.35, -0.012, sp, [0, Math.PI, 0]);
  });

  /* ---- 6. Authentic German Sidewalk Bollards (Poller) & BSR Waste Bins ---- */
  const bollardGeo = gTrack(new THREE.CylinderGeometry(0.052, 0.058, 0.88, 10));
  const bandWhiteGeo = gTrack(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 10));
  const bandRedGeo = gTrack(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 10));
  const mRefWhite = mTrack({ color: '#f8fafc', emissive: '#e2e8f0', emissiveIntensity: 0.25, roughness: 0.3 });
  const mRefRed = mTrack({ color: '#dc2626', emissive: '#ef4444', emissiveIntensity: 0.35, roughness: 0.3 });

  const bollardXs = [-20, -16, -10.5, -5.8, 3.8, 11.2, 16.5, 21];
  for (const bx of bollardXs) {
    for (const bz of [northCurbZ, southCurbZ]) {
      if (!isSpotClear(bx, bz, 0.38)) continue;
      const g = new THREE.Group();
      g.position.set(bx, sidewalkY, bz);
      const post = new THREE.Mesh(bollardGeo, mAnthracite);
      post.position.y = 0.44;
      const bw = new THREE.Mesh(bandWhiteGeo, mRefWhite);
      bw.position.y = 0.72;
      const br = new THREE.Mesh(bandRedGeo, mRefRed);
      br.position.y = 0.63;
      g.add(post, bw, br);
      root.add(g);
    }
  }

  // German BSR Orange/Anthracite Street Bins
  [
    { x: -1.8, z: northCurbZ - 0.16 },
    { x: 9.2,  z: northCurbZ - 0.16 }
  ].forEach((pos) => {
    if (!isSpotClear(pos.x, pos.z, 0.35)) return;
    const bin = new THREE.Group();
    bin.position.set(pos.x, sidewalkY, pos.z);
    put(new THREE.CylinderGeometry(0.03, 0.03, 1.05, 8), mAnthracite, 0, 0.525, 0, bin);
    put(new RoundedBoxGeometry(0.32, 0.44, 0.24, 2, 0.03), mBsrOrange, 0, 0.72, 0.08, bin);
    put(new THREE.BoxGeometry(0.24, 0.10, 0.06), mAnthracite, 0, 0.84, 0.18, bin);
    root.add(bin);
  });
}

/* ---------------- Authentic German Altbau Apartment Details ---------------- */

function buildGermanApartmentDetails(scene, root, helpers) {
  const { put, gTrack, mTrack } = helpers;

  // Detect floor perimeter cleanly
  let bounds = null;
  let bestArea = 0;
  scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    obj.updateWorldMatrix(true, false);
    _box.setFromObject(obj);
    _box.getSize(_size);
    if (_size.y < 0.16 && Math.abs(_box.max.y) < 0.18 && _size.x > 3.5 && _size.z > 3.5) {
      const area = _size.x * _size.z;
      if (area > bestArea && area < 90) {
        bestArea = area;
        bounds = {
          minX: _box.min.x,
          maxX: _box.max.x,
          minZ: _box.min.z,
          maxZ: _box.max.z,
          height: 2.75
        };
      }
    }
  });
  if (!bounds) bounds = { minX: -3.45, maxX: 3.45, minZ: -3.45, maxZ: 3.55, height: 2.75 };

  const W = bounds.maxX - bounds.minX;
  const D = bounds.maxZ - bounds.minZ;
  const cx = (bounds.minX + bounds.maxX) * 0.5;
  const cz = (bounds.minZ + bounds.maxZ) * 0.5;

  const mWhiteTrim = mTrack({ color: '#f4f4f0', roughness: 0.45 });
  const mRadiator = mTrack({ color: '#f1f5f9', roughness: 0.34, metalness: 0.22 });
  const mChrome = mTrack({ color: '#cbd5e1', roughness: 0.18, metalness: 0.88 });
  const mThermoCap = mTrack({ color: '#e2e8f0', roughness: 0.4 });
  const mThermoMark = mTrack({ color: '#dc2626', roughness: 0.5 });

  /* ---- 1. German Altbau White Ceiling Crown Moulding (Stuckleisten) ---- */
  const cY = bounds.height - 0.04;
  put(new THREE.BoxGeometry(W, 0.08, 0.06), mWhiteTrim, cx, cY, bounds.minZ + 0.03, root);
  put(new THREE.BoxGeometry(W, 0.08, 0.06), mWhiteTrim, cx, cY, bounds.maxZ - 0.03, root);
  put(new THREE.BoxGeometry(0.06, 0.08, D), mWhiteTrim, bounds.minX + 0.03, cY, cz, root);
  put(new THREE.BoxGeometry(0.06, 0.08, D), mWhiteTrim, bounds.maxX - 0.03, cY, cz, root);

  /* ---- 2. White Wooden Baseboards (Fußleisten) along West/East/South Walls ---- */
  put(new THREE.BoxGeometry(0.035, 0.11, D), mWhiteTrim, bounds.minX + 0.018, 0.055, cz, root);
  put(new THREE.BoxGeometry(0.035, 0.11, D), mWhiteTrim, bounds.maxX - 0.018, 0.055, cz, root);
  put(new THREE.BoxGeometry(W, 0.11, 0.035), mWhiteTrim, cx, 0.055, bounds.maxZ - 0.018, root);

  /* ---- 3. Authentic 3D German Ribbed Radiator (Rippenheizkörper + Thermostat 1-5) ---- */
  const rad = new THREE.Group();
  rad.position.set(bounds.maxX - 0.11, 0.16, 1.55);
  rad.rotation.y = -Math.PI / 2;
  root.add(rad);

  const finGeo = gTrack(new RoundedBoxGeometry(0.048, 0.58, 0.11, 2, 0.01));
  for (let i = -6; i <= 6; i++) {
    const fin = new THREE.Mesh(finGeo, mRadiator);
    fin.position.set(i * 0.068, 0.29, 0);
    rad.add(fin);
  }
  put(new THREE.CylinderGeometry(0.018, 0.018, 0.92, 8), mRadiator, 0, 0.50, 0, rad, [0, 0, Math.PI / 2]);
  put(new THREE.CylinderGeometry(0.018, 0.018, 0.92, 8), mRadiator, 0, 0.08, 0, rad, [0, 0, Math.PI / 2]);
  // Classic rotary German Thermostat Valve (1..5)
  put(new THREE.CylinderGeometry(0.014, 0.014, 0.12, 8), mChrome, 0.49, 0.50, 0, rad, [0, 0, Math.PI / 2]);
  put(new THREE.CylinderGeometry(0.030, 0.026, 0.085, 12), mThermoCap, 0.56, 0.50, 0, rad, [0, 0, Math.PI / 2]);
  put(new THREE.BoxGeometry(0.018, 0.008, 0.062), mThermoMark, 0.56, 0.50, 0, rad);

  /* ---- 4. Authentic German Schuko Light Switch & Wall Socket ---- */
  const sw = new THREE.Group();
  sw.position.set(bounds.maxX - 0.015, 1.12, 0.62);
  sw.rotation.y = -Math.PI / 2;
  root.add(sw);
  put(new RoundedBoxGeometry(0.085, 0.085, 0.014, 2, 0.004), mWhiteTrim, 0, 0, 0, sw);
  put(new RoundedBoxGeometry(0.056, 0.056, 0.018, 2, 0.003), mThermoCap, 0, 0, 0.004, sw);
  // Lower Schuko power outlet at 32cm height
  put(new RoundedBoxGeometry(0.085, 0.085, 0.014, 2, 0.004), mWhiteTrim, 0, -0.78, 0, sw);
  put(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 14), mChrome, 0, -0.78, 0.004, sw, [Math.PI / 2, 0, 0]);

  /* ---- 5. Silky Volumetric Diagonal Window Sunbeams (God Rays) ---- */
  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color('#fff1c9') },
      uOpacity: { value: 0.075 }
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

  const beamGeo = gTrack(new THREE.PlaneGeometry(1.45, 3.2));
  for (let i = 0; i < 2; i++) {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(1.65 - i * 0.55, 1.42, -1.0 + i * 0.45);
    beam.rotation.set(0.32, -0.55, 0.42);
    beam.renderOrder = 3;
    root.add(beam);
  }
}

/* ---------------- Main Entrypoint ---------------- */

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

  let skyDome = null;

  try {
    if (preset === 'street') {
      skyDome = createGermanSkyDome(root, helpers);
      const layout = scanStreetLayout(scene);
      buildGermanStreetProps(root, layout, helpers);
    } else if (preset === 'interior') {
      buildGermanApartmentDetails(scene, root, helpers);
    }
  } catch {
    // Graceful non-fatal fallback
  }

  if (skyDome) {
    const tick = (now) => {
      if (disposed) return;
      rafId = requestAnimationFrame(tick);
      if (now - lastSync >= 180) {
        lastSync = now;
        skyDome.syncWithSceneBg(scene.background);
      }
    };
    skyDome.syncWithSceneBg(scene.background);
    rafId = requestAnimationFrame(tick);
  }

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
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
