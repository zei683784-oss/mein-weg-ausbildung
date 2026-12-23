import * as THREE from 'three';
import { markShared } from '../core/GraphicsCache.js';

const _canvasCache = new Map();
const _texCache = new Map();

function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createCanvas(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return { canvas, ctx: canvas.getContext('2d') };
}

function finalizeCachedTexture(baseKey, canvas, repeatX = 1, repeatY = 1) {
  const fullKey = `${baseKey}|${repeatX}|${repeatY}`;
  const existing = _texCache.get(fullKey);
  if (existing) return existing;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  markShared(tex);
  _texCache.set(fullKey, tex);
  return tex;
}

function getCachedCanvas(baseKey, size, drawFn) {
  let canvas = _canvasCache.get(baseKey);
  if (!canvas) {
    const made = createCanvas(size);
    drawFn(made.ctx, size, seededRng(hashStr(baseKey)));
    canvas = made.canvas;
    _canvasCache.set(baseKey, canvas);
  }
  return canvas;
}

export function createWoodTexture(baseColor = '#8c6239', grainColor = '#5e3f21', repeatX = 2, repeatY = 2) {
  const baseKey = `wood|${baseColor}|${grainColor}`;
  const canvas = getCachedCanvas(baseKey, 256, (ctx, size, rnd) => {
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, size, size);

    // Wood planks & subtle grain lines
    const plankCount = 4;
    const plankHeight = size / plankCount;

    for (let p = 0; p < plankCount; p++) {
      const y0 = p * plankHeight;
      ctx.fillStyle = p % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
      ctx.fillRect(0, y0, size, plankHeight);

      ctx.strokeStyle = grainColor;
      for (let i = 0; i < 28; i++) {
        ctx.globalAlpha = 0.08 + rnd() * 0.14;
        ctx.lineWidth = 1 + rnd() * 1.6;
        ctx.beginPath();
        const y = y0 + rnd() * plankHeight;
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(
          size * 0.33, y + (rnd() - 0.5) * 6,
          size * 0.66, y + (rnd() - 0.5) * 6,
          size, y
        );
        ctx.stroke();
      }

      // Plank seam
      ctx.globalAlpha = 0.36;
      ctx.fillStyle = '#2b1b0e';
      ctx.fillRect(0, y0, size, 1.5);
    }

    ctx.globalAlpha = 1;
  });
  return finalizeCachedTexture(baseKey, canvas, repeatX, repeatY);
}

export function createPlasterTexture(baseColor = '#e6e2d8', repeatX = 2, repeatY = 2) {
  const baseKey = `plaster|${baseColor}`;
  const canvas = getCachedCanvas(baseKey, 256, (ctx, size, rnd) => {
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 2800; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const r = 0.6 + rnd() * 1.6;
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.065)' : 'rgba(0,0,0,0.048)';
      ctx.fillRect(x, y, r, r);
    }
  });
  return finalizeCachedTexture(baseKey, canvas, repeatX, repeatY);
}

export function createFabricTexture(baseColor = '#334155', weaveColor = '#475569', repeatX = 4, repeatY = 4) {
  const baseKey = `fabric|${baseColor}|${weaveColor}`;
  const canvas = getCachedCanvas(baseKey, 128, (ctx, size) => {
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = weaveColor;
    ctx.globalAlpha = 0.25;
    for (let y = 0; y < size; y += 4) {
      ctx.fillRect(0, y, size, 1);
    }
    for (let x = 0; x < size; x += 4) {
      ctx.fillRect(x, 0, 1, size);
    }

    ctx.globalAlpha = 1;
  });
  return finalizeCachedTexture(baseKey, canvas, repeatX, repeatY);
}
