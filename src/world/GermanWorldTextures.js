import * as THREE from 'three';
import { markShared } from '../core/GraphicsCache.js';

const _worldCanvasCache = new Map();
const _worldTexCache = new Map();

function makeRng(seed) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

export function createCanvasTexture(w, h, draw, repeatX = 1, repeatY = 1, sink = null) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  if (repeatX !== 1 || repeatY !== 1) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
  }
  if (sink) sink.push(t);
  return t;
}

function getCachedWorldTex(baseKey, w, h, draw, repeatX = 1, repeatY = 1) {
  const fullKey = `${baseKey}|${repeatX}|${repeatY}`;
  const found = _worldTexCache.get(fullKey);
  if (found) return found;

  let c = _worldCanvasCache.get(baseKey);
  if (!c) {
    c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    _worldCanvasCache.set(baseKey, c);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  if (repeatX !== 1 || repeatY !== 1) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
  }
  markShared(t);
  _worldTexCache.set(fullKey, t);
  return t;
}

export function createAsphaltTexture(repeatX = 1, repeatY = 10) {
  return getCachedWorldTex('asphalt', 256, 256, (g, w, h) => {
    // Realistic medium-dark German asphalt so grain reads clearly in daylight
    g.fillStyle = '#474c55';
    g.fillRect(0, 0, w, h);
    const rnd = makeRng(101);
    for (let i = 0; i < 7000; i++) {
      const v = 56 + Math.floor(rnd() * 38);
      g.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      g.fillRect(rnd() * w, rnd() * h, 1.8, 1.8);
    }
    // Subtle lighter tire-wear bands
    g.fillStyle = 'rgba(255,255,255,0.04)';
    g.fillRect(0, h * 0.18, w, h * 0.18);
    g.fillRect(0, h * 0.64, w, h * 0.18);
    // Fine tar cracks
    g.strokeStyle = 'rgba(20,22,26,0.32)';
    g.lineWidth = 1.2;
    for (let i = 0; i < 8; i++) {
      g.beginPath();
      let x = rnd() * w;
      let y = rnd() * h;
      g.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += (rnd() - 0.5) * 42;
        y += (rnd() - 0.5) * 42;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  }, repeatX, repeatY);
}

export function createSidewalkTexture(repeatX = 3, repeatY = 24) {
  return getCachedWorldTex('sidewalk', 256, 256, (g, w, h) => {
    g.fillStyle = '#8b8780';
    g.fillRect(0, 0, w, h);
    const rnd = makeRng(202);
    const rows = 4;
    const cols = 2;
    const rh = h / rows;
    const cw = w / cols;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const base = 168 + Math.floor((rnd() - 0.5) * 14);
        g.fillStyle = `rgb(${base},${base - 3},${base - 9})`;
        g.fillRect(c * cw + 3, r * rh + 3, cw - 6, rh - 6);
        for (let k = 0; k < 35; k++) {
          const v = base - 12 - Math.floor(rnd() * 18);
          g.fillStyle = `rgba(${v},${v},${v},0.45)`;
          g.fillRect(c * cw + 4 + rnd() * (cw - 8), r * rh + 4 + rnd() * (rh - 8), 2, 2);
        }
      }
    }
    g.strokeStyle = 'rgba(55,52,48,0.55)';
    g.lineWidth = 3;
    for (let r = 0; r <= rows; r++) {
      g.beginPath();
      g.moveTo(0, r * rh);
      g.lineTo(w, r * rh);
      g.stroke();
    }
    for (let c = 0; c <= cols; c++) {
      g.beginPath();
      g.moveTo(c * cw, 0);
      g.lineTo(c * cw, h);
      g.stroke();
    }
  }, repeatX, repeatY);
}

export function createBikeLaneTexture(repeatX = 1, repeatY = 28) {
  return getCachedWorldTex('bikelane', 128, 256, (g, w, h) => {
    g.fillStyle = '#8c2626';
    g.fillRect(0, 0, w, h);
    const rnd = makeRng(303);
    for (let i = 0; i < 2200; i++) {
      const r = 112 + Math.floor(rnd() * 45);
      g.fillStyle = `rgba(${r},${30 + Math.floor(rnd() * 18)},${30},0.55)`;
      g.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
    g.fillStyle = '#e5e7eb';
    g.fillRect(2, 0, 4, h);
    g.fillRect(w - 6, 0, 4, h);
  }, repeatX, repeatY);
}

export function createCurbTexture(repeatX = 1, repeatY = 18) {
  return getCachedWorldTex('curb', 128, 128, (g, w, h) => {
    g.fillStyle = '#9ca3af';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#4b5563';
    g.lineWidth = 4;
    g.strokeRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.fillRect(4, 4, w - 8, 10);
  }, repeatX, repeatY);
}

export function createPutzTexture(baseHex = '#d8c8a8', repeatX = 4, repeatY = 4) {
  return getCachedWorldTex(`putz|${baseHex}`, 256, 256, (g, w, h) => {
    g.fillStyle = baseHex;
    g.fillRect(0, 0, w, h);
    const rnd = makeRng(404);
    for (let i = 0; i < 3200; i++) {
      const a = 0.04 + rnd() * 0.06;
      g.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
      g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 3, 2 + rnd() * 3);
    }
    for (let i = 0; i < 6; i++) {
      const x = rnd() * w;
      const gr = g.createLinearGradient(x, 0, x, h);
      gr.addColorStop(0, 'rgba(40,35,30,0.08)');
      gr.addColorStop(1, 'rgba(40,35,30,0)');
      g.fillStyle = gr;
      g.fillRect(x, 0, 6 + rnd() * 10, h);
    }
  }, repeatX, repeatY);
}

export function createRoofTileTexture(repeatX = 6, repeatY = 3) {
  return getCachedWorldTex('rooftile', 256, 256, (g, w, h) => {
    g.fillStyle = '#7c2d12';
    g.fillRect(0, 0, w, h);
    const rnd = makeRng(505);
    const rows = 8;
    const cols = 8;
    const rh = h / rows;
    const cw = w / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw / 2);
      for (let c = -1; c <= cols; c++) {
        const shade = 110 + Math.floor(rnd() * 35);
        g.fillStyle = `rgb(${shade + 28},${shade - 35},${shade - 62})`;
        g.fillRect(c * cw + off + 1, r * rh + 1, cw - 2, rh - 2);
        g.fillStyle = 'rgba(0,0,0,0.22)';
        g.fillRect(c * cw + off, r * rh + rh - 3, cw, 3);
      }
    }
  }, repeatX, repeatY);
}

export function createStoneBaseTexture(repeatX = 4, repeatY = 1) {
  return getCachedWorldTex('stonebase', 256, 128, (g, w, h) => {
    g.fillStyle = '#6b665e';
    g.fillRect(0, 0, w, h);
    const rnd = makeRng(606);
    const rows = 4;
    const cols = 4;
    const rh = h / rows;
    const cw = w / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw / 2);
      for (let c = -1; c <= cols; c++) {
        const v = 105 + Math.floor(rnd() * 25);
        g.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
        g.fillRect(c * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
      }
    }
  }, repeatX, repeatY);
}

export function createShopSignTexture(title, subtitle, bg = '#1e293b', fg = '#f8fafc', accent = '#38bdf8') {
  return createCanvasTexture(512, 128, (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = accent;
    g.fillRect(0, h - 12, w, 12);
    g.strokeStyle = 'rgba(255,255,255,0.25)';
    g.lineWidth = 4;
    g.strokeRect(4, 4, w - 8, h - 20);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.font = 'bold 46px sans-serif';
    g.fillText(title, w / 2, 62);
    if (subtitle) {
      g.font = 'bold 22px sans-serif';
      g.fillStyle = accent;
      g.fillText(subtitle, w / 2, 96);
    }
  });
}

/**
 * Rich procedural storefront interior window + glass reflection + entrance door.
 * Types: 'bakery' | 'spaeti' | 'apotheke' | 'doener' | 'sparkasse' | 'cafe' | 'edeka'
 */
export function createStorefrontWindowTexture(type = 'bakery') {
  return createCanvasTexture(512, 256, (g, w, h) => {
    // Warm or cool interior backdrop
    const bgGr = g.createLinearGradient(0, 0, 0, h);
    if (type === 'apotheke') {
      bgGr.addColorStop(0, '#ecfdf5');
      bgGr.addColorStop(1, '#bbf7d0');
    } else if (type === 'sparkasse') {
      bgGr.addColorStop(0, '#1e293b');
      bgGr.addColorStop(1, '#334155');
    } else if (type === 'edeka') {
      bgGr.addColorStop(0, '#fefce8');
      bgGr.addColorStop(1, '#e0f2fe');
    } else if (type === 'spaeti') {
      bgGr.addColorStop(0, '#1e3a5f');
      bgGr.addColorStop(1, '#2d4b73');
    } else {
      // bakery, doener, cafe
      bgGr.addColorStop(0, '#5a3418');
      bgGr.addColorStop(0.55, '#8c5325');
      bgGr.addColorStop(1, '#3b210e');
    }
    g.fillStyle = bgGr;
    g.fillRect(0, 0, w, h);

    // Ceiling hanging pendant lights inside the shop
    for (let lx = 68; lx < 360; lx += 96) {
      const glow = g.createRadialGradient(lx, 36, 4, lx, 36, 62);
      glow.addColorStop(0, 'rgba(255, 245, 200, 0.95)');
      glow.addColorStop(0.5, 'rgba(255, 215, 130, 0.32)');
      glow.addColorStop(1, 'rgba(255, 215, 130, 0)');
      g.fillStyle = glow;
      g.fillRect(lx - 64, 0, 128, 105);
      g.fillStyle = '#1f2937';
      g.fillRect(lx - 2, 0, 4, 24);
      g.fillStyle = '#fef3c7';
      g.beginPath();
      g.arc(lx, 28, 9, 0, Math.PI * 2);
      g.fill();
    }

    // Shop-specific interior shelves & counters (left 72% = display window, right 28% = glass door)
    const dispW = Math.floor(w * 0.72);

    if (type === 'bakery') {
      // Wooden bread shelves + pastry counter
      for (let sy = 64; sy <= 144; sy += 40) {
        g.fillStyle = '#5c3317';
        g.fillRect(14, sy, dispW - 28, 7);
        for (let bx = 26; bx < dispW - 36; bx += 38) {
          g.fillStyle = bx % 76 === 26 ? '#d97706' : '#b45309';
          g.beginPath();
          g.ellipse(bx + 14, sy - 9, 15, 9, 0, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.fillStyle = '#fef3c7';
      g.fillRect(12, 174, dispW - 24, 72);
      g.fillStyle = '#92400e';
      g.fillRect(12, 174, dispW - 24, 12);
    } else if (type === 'spaeti') {
      // Lit drink fridges with colorful bottles
      const drinkCols = ['#ef4444', '#22c55e', '#facc15', '#38bdf8', '#f97316', '#a855f7'];
      for (let f = 0; f < 3; f++) {
        const fx = 16 + f * 114;
        g.fillStyle = '#e0f2fe';
        g.fillRect(fx, 44, 102, 194);
        g.strokeStyle = '#0f172a';
        g.lineWidth = 4;
        g.strokeRect(fx, 44, 102, 194);
        for (let row = 0; row < 4; row++) {
          const ry = 80 + row * 40;
          g.fillStyle = '#94a3b8';
          g.fillRect(fx + 4, ry, 94, 4);
          for (let b = 0; b < 6; b++) {
            g.fillStyle = drinkCols[(row + b + f) % drinkCols.length];
            g.fillRect(fx + 10 + b * 14, ry - 22, 9, 22);
          }
        }
      }
    } else if (type === 'apotheke') {
      // Clean white shelves + iconic German red/green pharmacy cross
      for (let sy = 76; sy <= 186; sy += 36) {
        g.fillStyle = '#94a3b8';
        g.fillRect(14, sy, dispW - 28, 5);
        for (let bx = 22; bx < dispW - 34; bx += 28) {
          g.fillStyle = bx % 56 === 22 ? '#ffffff' : '#38bdf8';
          g.fillRect(bx, sy - 20, 18, 20);
        }
      }
      // Glowing green pharmacy cross decal on glass
      g.fillStyle = '#16a34a';
      g.fillRect(dispW / 2 - 14, 72, 28, 92);
      g.fillRect(dispW / 2 - 46, 104, 92, 28);
      g.strokeStyle = '#ffffff';
      g.lineWidth = 4;
      g.strokeRect(dispW / 2 - 14, 72, 28, 92);
      g.strokeRect(dispW / 2 - 46, 104, 92, 28);
    } else if (type === 'doener') {
      // Menu board + warm counter + vertical spit silhouette
      g.fillStyle = '#111827';
      g.fillRect(22, 46, 210, 56);
      g.fillStyle = '#fde047';
      g.font = 'bold 20px sans-serif';
      g.fillText('DÖNER 6€ · DÜRÜM 7€', 32, 80);
      // Warm spit glow
      g.fillStyle = '#f97316';
      g.fillRect(256, 56, 78, 110);
      g.fillStyle = '#7c2d12';
      g.beginPath();
      g.ellipse(295, 112, 24, 44, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#d4d4d8';
      g.fillRect(14, 174, dispW - 28, 72);
    } else if (type === 'sparkasse') {
      // Red Sparkasse accent wall + 2 glowing blue ATM screens
      g.fillStyle = '#dc2626';
      g.fillRect(0, 0, dispW, 56);
      g.fillStyle = '#ffffff';
      g.font = 'bold 24px sans-serif';
      g.fillText('Geldautomat · 24h', 24, 38);
      for (let a = 0; a < 2; a++) {
        const ax = 40 + a * 155;
        g.fillStyle = '#cbd5e1';
        g.fillRect(ax, 78, 116, 166);
        g.fillStyle = '#0ea5e9';
        g.fillRect(ax + 16, 98, 84, 54);
        g.fillStyle = '#334155';
        g.fillRect(ax + 24, 166, 68, 22);
      }
    } else if (type === 'cafe') {
      // Cozy warm wall + round café tables + espresso bar
      g.fillStyle = '#78350f';
      g.fillRect(18, 138, dispW - 36, 18);
      for (let tx = 65; tx < dispW - 40; tx += 115) {
        g.fillStyle = '#fef3c7';
        g.fillRect(tx - 32, 168, 64, 10);
        g.fillStyle = '#1f2937';
        g.fillRect(tx - 4, 178, 8, 68);
        // Coffee cup on table
        g.fillStyle = '#ffffff';
        g.fillRect(tx - 8, 156, 14, 12);
      }
    } else {
      // EDEKA supermarket aisles & produce crates
      const prodCols = ['#ef4444', '#22c55e', '#facc15', '#fb923c', '#3b82f6'];
      for (let a = 0; a < 3; a++) {
        const ax = 18 + a * 112;
        g.fillStyle = '#e2e8f0';
        g.fillRect(ax, 54, 98, 188);
        for (let r = 0; r < 4; r++) {
          g.fillStyle = prodCols[(a + r) % prodCols.length];
          g.fillRect(ax + 8, 68 + r * 42, 82, 24);
        }
      }
    }

    // Entrance glass door on right side (x = dispW .. w)
    g.fillStyle = '#0f172a';
    g.fillRect(dispW, 0, w - dispW, h);
    g.fillStyle = 'rgba(148, 197, 255, 0.24)';
    g.fillRect(dispW + 12, 14, w - dispW - 24, h - 42);
    // Vertical steel push handle
    g.fillStyle = '#e2e8f0';
    g.fillRect(dispW + 22, 112, 7, 54);
    // Small "OPEN / OFFEN" sign on door
    g.fillStyle = '#16a34a';
    g.fillRect(dispW + 44, 96, 56, 22);
    g.fillStyle = '#ffffff';
    g.font = 'bold 13px sans-serif';
    g.fillText('OFFEN', dispW + 51, 112);

    // Subtle diagonal glass reflections across entire storefront
    g.fillStyle = 'rgba(255, 255, 255, 0.12)';
    g.beginPath();
    g.moveTo(40, 0); g.lineTo(95, 0); g.lineTo(25, h); g.lineTo(-20, h);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(220, 0); g.lineTo(260, 0); g.lineTo(190, h); g.lineTo(155, h);
    g.closePath();
    g.fill();

    // Dark outer window border
    g.strokeStyle = '#111827';
    g.lineWidth = 10;
    g.strokeRect(5, 5, w - 10, h - 10);
  });
}

/**
 * Classic German transit blue patterned upholstery texture (BVG/DB style).
 */
export function createBusSeatTexture() {
  return createCanvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#1b3a7a';
    g.fillRect(0, 0, w, h);
    const rnd = makeRng(808);
    const flecks = ['#2563eb', '#38bdf8', '#facc15', '#e2e8f0', '#0f2352'];
    for (let i = 0; i < 650; i++) {
      g.fillStyle = flecks[Math.floor(rnd() * flecks.length)];
      g.globalAlpha = 0.45 + rnd() * 0.4;
      const x = rnd() * w;
      const y = rnd() * h;
      const rw = 4 + rnd() * 10;
      const rh = 2 + rnd() * 6;
      g.fillRect(x, y, rw, rh);
    }
    g.globalAlpha = 1;
  }, 2, 2);
}

/**
 * Anti-slip speckled grey German city bus flooring.
 */
export function createBusFloorTexture() {
  return createCanvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#334155';
    g.fillRect(0, 0, w, h);
    const rnd = makeRng(909);
    for (let i = 0; i < 2400; i++) {
      g.fillStyle = rnd() > 0.65 ? '#94a3b8' : rnd() > 0.3 ? '#1e293b' : '#cbd5e1';
      g.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
  }, 2, 6);
}

export function createStreetSignTexture(text, bg = '#1d4ed8', fg = '#ffffff') {
  return createCanvasTexture(256, 128, (g, w, h) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = bg;
    g.fillRect(6, 6, w - 12, h - 12);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 34px sans-serif';
    g.fillText(text, w / 2, h / 2);
  });
}

export function createFloorPlaqueTexture(label) {
  return createCanvasTexture(256, 128, (g, w, h) => {
    g.fillStyle = '#e2e8f0';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#334155';
    g.lineWidth = 6;
    g.strokeRect(3, 3, w - 6, h - 6);
    g.fillStyle = '#0f172a';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 64px monospace';
    g.fillText(label, w / 2, h / 2);
  });
}
