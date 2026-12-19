import * as THREE from 'three';
import {
  createPutzTexture,
  createRoofTileTexture,
  createStoneBaseTexture,
  createShopSignTexture,
  createCanvasTexture
} from './GermanWorldTextures.js';

function makeRng(seed) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

export class GermanArchitectureBuilder {
  constructor(texturesSink = []) {
    this._textures = texturesSink;
    this._matCache = new Map();
    this._putzColors = ['#d8c8a8', '#c9b99a', '#e2d6bd', '#b8a58a', '#c4a484', '#cfc5b4'];
    this._rnd = makeRng(777);
  }

  _track(t) {
    if (t && Array.isArray(this._textures)) this._textures.push(t);
    return t;
  }

  _getPutzMat(color, rx = 4, ry = 4) {
    const key = `${color}|${rx}|${ry}`;
    if (!this._matCache.has(key)) {
      const tex = this._track(createPutzTexture(color, rx, ry));
      this._matCache.set(key, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    }
    return this._matCache.get(key);
  }

  _getSharedMats() {
    if (!this._shared) {
      const roofTex = this._track(createRoofTileTexture(5, 3));
      const baseTex = this._track(createStoneBaseTexture(4, 1));
      this._shared = {
        roof: new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.85 }),
        base: new THREE.MeshStandardMaterial({ map: baseTex, roughness: 0.88 }),
        trim: new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.55 }),
        darkMetal: new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.65 }),
        glassDark: new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.15, metalness: 0.25 }),
        glassLit: new THREE.MeshStandardMaterial({
          color: '#fef3c7',
          emissive: '#f59e0b',
          emissiveIntensity: 0.75,
          roughness: 0.2
        }),
        glassDim: new THREE.MeshStandardMaterial({
          color: '#334155',
          roughness: 0.2,
          metalness: 0.3
        }),
        doorWood: new THREE.MeshStandardMaterial({ color: '#6b3f1d', roughness: 0.65 }),
        awningRed: new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.8 }),
        awningGreen: new THREE.MeshStandardMaterial({ color: '#166534', roughness: 0.8 }),
        awningYellow: new THREE.MeshStandardMaterial({ color: '#ca8a04', roughness: 0.8 })
      };
    }
    return this._shared;
  }

  /**
   * Builds a realistic German Altbau / modern building facade with depth, windows,
   * balconies, roof, downspouts and optional ground-floor shopfront.
   * Facade faces -X if side='right' (building at +X), or +X if side='left' (building at -X).
   */
  buildBuilding(parent, opts) {
    const {
      x,
      z,
      width = 16,       // along Z
      depth = 9,        // along X
      floors = 4,
      floorHeight = 3.0,
      side = 'right',   // 'right' => facade at x, body goes +X; 'left' => facade at x, body goes -X
      wallColor = null,
      shop = null,      // { title, subtitle, bg, fg, accent, awning }
      style = 'altbau', // 'altbau' | 'modern'
      hasHomeDoor = false,
      doorLabel = null,
      seed = 1
    } = opts;

    const rng = makeRng(seed * 97 + 13);
    const S = this._getSharedMats();
    const color = wallColor || this._putzColors[Math.floor(rng() * this._putzColors.length)];
    const wallMat = this._getPutzMat(color, 4, 4);

    const g = new THREE.Group();
    g.position.set(x, 0, z);
    parent.add(g);

    const dir = side === 'right' ? 1 : -1; // body extends in +X or -X from facade plane x=0
    const h = floors * floorHeight + (shop ? 3.4 : 0);

    const addBox = (w, hh, d, mat, px, py, pz, cast = true, rec = true) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), mat);
      m.position.set(px, py, pz);
      m.castShadow = cast;
      m.receiveShadow = rec;
      g.add(m);
      return m;
    };

    // Main body behind facade
    addBox(depth - 0.25, h, width - 0.2, wallMat, dir * (depth / 2 + 0.15), h / 2, 0);

    // Stone base (Sockel)
    addBox(0.18, 1.25, width, S.base, dir * 0.02, 0.625, 0);

    // Horizontal cornices (Gesims) between floors
    for (let f = 1; f <= floors; f++) {
      const cy = (shop ? 3.4 : 0) + f * floorHeight;
      addBox(0.22, 0.14, width + 0.06, S.trim, dir * 0.05, cy, 0, false, true);
    }

    // Roof (pitched Mansard/Giebel)
    const roofH = style === 'altbau' ? 2.4 : 1.4;
    const roofGeo = new THREE.ConeGeometry(Math.max(width, depth) * 0.72, roofH, 4);
    roofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(roofGeo, S.roof);
    roof.scale.set((depth / Math.max(width, depth)) * 1.38, 1, (width / Math.max(width, depth)) * 1.38);
    roof.position.set(dir * (depth / 2 + 0.1), h + roofH / 2 - 0.1, 0);
    roof.castShadow = true;
    g.add(roof);

    // Downspout (Regenrohr)
    for (const oz of [-width / 2 + 0.35, width / 2 - 0.35]) {
      addBox(0.09, h, 0.09, S.darkMetal, dir * 0.22, h / 2, oz, false, false);
    }

    // Ground floor shopfront OR home entrance
    const gfY = 1.7;
    if (shop) {
      const signTex = this._track(createShopSignTexture(shop.title, shop.subtitle || '', shop.bg || '#1e293b', shop.fg || '#f8fafc', shop.accent || '#38bdf8'));
      const signMat = new THREE.MeshBasicMaterial({ map: signTex });
      // Fascia board
      addBox(0.24, 0.85, width - 0.8, S.darkMetal, dir * 0.08, 2.75, 0);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(width - 1.1, 0.72), signMat);
      sign.position.set(dir * 0.21, 2.75, 0);
      sign.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      g.add(sign);

      // Display windows
      const winW = width - 2.6;
      addBox(0.08, 1.8, winW, S.glassLit, dir * 0.05, 1.25, 0, false, false);
      // Mullions
      for (let i = -2; i <= 2; i++) {
        addBox(0.1, 1.86, 0.08, S.darkMetal, dir * 0.07, 1.25, (winW / 5) * i, false, false);
      }
      // Awning
      const awnMat = shop.awning === 'red' ? S.awningRed : shop.awning === 'green' ? S.awningGreen : S.awningYellow;
      const awn = addBox(1.1, 0.08, width - 1.4, awnMat, dir * 0.55, 2.15, 0);
      awn.rotation.z = -dir * 0.22;
    }

    if (hasHomeDoor) {
      // Building 14 entrance on right facade
      addBox(0.16, 2.35, 1.25, S.trim, dir * 0.08, 1.18, 0);
      addBox(0.1, 2.15, 0.98, S.doorWood, dir * 0.12, 1.08, 0);
      addBox(0.06, 1.0, 0.62, S.glassDark, dir * 0.16, 1.35, 0, false, false);
      // Small canopy
      addBox(0.85, 0.1, 1.5, S.darkMetal, dir * 0.45, 2.55, 0);
      if (doorLabel) {
        const lblTex = this._track(createCanvasTexture(256, 128, (ctx, w, hh) => {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, w, hh);
          ctx.fillStyle = '#f8fafc';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = 'bold 44px sans-serif';
          ctx.fillText(doorLabel, w / 2, hh / 2);
        }));
        const lbl = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.22), new THREE.MeshBasicMaterial({ map: lblTex }));
        lbl.position.set(dir * 0.19, 1.95, 0);
        lbl.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        g.add(lbl);
      }
    }

    // Upper floors: windows + optional balconies
    const startY = shop ? 3.4 : 0;
    const cols = Math.max(3, Math.floor(width / 2.7));
    const colSpacing = (width - 1.6) / cols;

    for (let f = 0; f < floors; f++) {
      const fy = startY + f * floorHeight + 1.65;
      for (let c = 0; c < cols; c++) {
        const wz = -width / 2 + 0.9 + colSpacing * (c + 0.5);
        const lit = rng() > 0.55;
        const glassMat = lit ? S.glassLit : S.glassDim;

        // Window recess + frame
        addBox(0.12, 1.45, 1.08, S.trim, dir * 0.04, fy, wz, false, false);
        addBox(0.06, 1.25, 0.9, glassMat, dir * 0.08, fy, wz, false, false);
        // Sprossen (mullions)
        addBox(0.09, 1.27, 0.05, S.trim, dir * 0.09, fy, wz, false, false);
        addBox(0.09, 0.05, 0.92, S.trim, dir * 0.09, fy, wz, false, false);
        // Windowsill
        addBox(0.24, 0.08, 1.2, S.trim, dir * 0.1, fy - 0.76, wz, false, true);

        // Small Altbau balcony on 2nd floor every other window
        if (style === 'altbau' && f === 1 && c % 2 === 0) {
          addBox(0.75, 0.1, 1.35, S.base, dir * 0.38, fy - 0.85, wz);
          // railing bars
          addBox(0.04, 0.04, 1.35, S.darkMetal, dir * 0.74, fy - 0.05, wz, false, false);
          for (let b = -2; b <= 2; b++) {
            addBox(0.025, 0.78, 0.025, S.darkMetal, dir * 0.74, fy - 0.44, wz + b * 0.26, false, false);
          }
        }
      }
    }

    return g;
  }
}
