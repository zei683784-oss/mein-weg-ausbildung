import * as THREE from 'three';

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
  t.anisotropy = 4;
  if (repeatX !== 1 || repeatY !== 1) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
  }
  if (sink) sink.push(t);
  return t;
}

export function createAsphaltTexture(repeatX = 1, repeatY = 10) {
  return createCanvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#26282c';
    g.fillRect(0, 0, w, h);
    const rnd = makeRng(101);
    for (let i = 0; i < 6500; i++) {
      const v = 34 + Math.floor(rnd() * 28);
      g.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
      g.fillRect(rnd() * w, rnd() * h, 1.5, 1.5);
    }
    // subtle cracks and wear
    g.strokeStyle = 'rgba(15,16,18,0.35)';
    g.lineWidth = 1;
    for (let i = 0; i < 8; i++) {
      g.beginPath();
      let x = rnd() * w;
      let y = rnd() * h;
      g.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += (rnd() - 0.5) * 40;
        y += (rnd() - 0.5) * 40;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  }, repeatX, repeatY);
}

export function createSidewalkTexture(repeatX = 3, repeatY = 24) {
  return createCanvasTexture(256, 256, (g, w, h) => {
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
        // speckle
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
  return createCanvasTexture(128, 256, (g, w, h) => {
    g.fillStyle = '#7f1d1d';
    g.fillRect(0, 0, w, h);
    const rnd = makeRng(303);
    for (let i = 0; i < 2200; i++) {
      const r = 95 + Math.floor(rnd() * 45);
      g.fillStyle = `rgba(${r},${24 + Math.floor(rnd() * 18)},${24},0.55)`;
      g.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
    // white edge lines
    g.fillStyle = '#e5e7eb';
    g.fillRect(2, 0, 4, h);
    g.fillRect(w - 6, 0, 4, h);
  }, repeatX, repeatY);
}

export function createCurbTexture(repeatX = 1, repeatY = 18) {
  return createCanvasTexture(128, 128, (g, w, h) => {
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
  return createCanvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = baseHex;
    g.fillRect(0, 0, w, h);
    const rnd = makeRng(404);
    for (let i = 0; i < 3200; i++) {
      const a = 0.04 + rnd() * 0.06;
      g.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
      g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 3, 2 + rnd() * 3);
    }
    // subtle weather streaks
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
  return createCanvasTexture(256, 256, (g, w, h) => {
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
  return createCanvasTexture(256, 128, (g, w, h) => {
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
