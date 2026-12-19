import * as THREE from 'three';

function createCanvas(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return { canvas, ctx: canvas.getContext('2d') };
}

function finalizeTexture(canvas, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

export function createWoodTexture(baseColor = '#8c6239', grainColor = '#5e3f21', repeatX = 2, repeatY = 2) {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  // Wood planks & subtle grain lines
  const plankCount = 4;
  const plankHeight = size / plankCount;

  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankHeight;
    ctx.fillStyle = p % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(0, y0, size, plankHeight);

    ctx.strokeStyle = grainColor;
    for (let i = 0; i < 36; i++) {
      ctx.globalAlpha = 0.08 + Math.random() * 0.14;
      ctx.lineWidth = 1 + Math.random() * 2;
      ctx.beginPath();
      const y = y0 + Math.random() * plankHeight;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(
        size * 0.33, y + (Math.random() - 0.5) * 8,
        size * 0.66, y + (Math.random() - 0.5) * 8,
        size, y
      );
      ctx.stroke();
    }

    // Plank seam
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#2b1b0e';
    ctx.fillRect(0, y0, size, 2);
  }

  ctx.globalAlpha = 1;
  return finalizeTexture(canvas, repeatX, repeatY);
}

export function createPlasterTexture(baseColor = '#e6e2d8', repeatX = 2, repeatY = 2) {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 0.5 + Math.random() * 1.8;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.045)';
    ctx.fillRect(x, y, r, r);
  }

  return finalizeTexture(canvas, repeatX, repeatY);
}

export function createFabricTexture(baseColor = '#334155', weaveColor = '#475569', repeatX = 4, repeatY = 4) {
  const size = 256;
  const { canvas, ctx } = createCanvas(size);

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
  return finalizeTexture(canvas, repeatX, repeatY);
}
