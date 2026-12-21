import * as THREE from 'three';

/* ============================================================================
 * CrosshairAimSystem.js
 * True 3D crosshair gaze targeting (yaw + pitch ray-to-volume test)
 * + lightweight reactive reticle HUD (glowing ring + subtle aim label).
 * Zero per-frame allocations — mobile 120fps friendly.
 * ============================================================================ */

const _camPos = new THREE.Vector3();
const _camDir = new THREE.Vector3();

/**
 * Picks the single best interactable target that the center crosshair ray is
 * actively aimed at in 3D space.
 *
 * Each target should define:
 *   { id, x, y, z, maxDist?, radius?, hitRadius?, minDot?, priority? }
 */
export function pickCrosshairTarget(camera, targets) {
  if (!camera || !Array.isArray(targets) || targets.length === 0) return null;

  camera.getWorldPosition(_camPos);
  camera.getWorldDirection(_camDir);

  let best = null;
  let bestScore = Infinity;

  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    if (!t) continue;

    const tx = Number(t.x);
    const ty = Number.isFinite(Number(t.y)) ? Number(t.y) : 1.1;
    const tz = Number(t.z);
    if (!Number.isFinite(tx) || !Number.isFinite(tz)) continue;

    const dx = tx - _camPos.x;
    const dy = ty - _camPos.y;
    const dz = tz - _camPos.z;

    const horizDist = Math.hypot(dx, dz);
    const maxDist = Number(t.maxDist ?? t.radius ?? 2.8);
    if (horizDist > maxDist) continue;

    const dist3D = Math.hypot(dx, dy, dz);
    const invD = dist3D > 0.0001 ? 1 / dist3D : 0;
    const dot = dist3D > 0.0001 ? (dx * _camDir.x + dy * _camDir.y + dz * _camDir.z) * invD : 1;

    // Must be clearly in front of the player's gaze
    if (dot < 0.72) continue;

    // Perpendicular distance from the center crosshair ray to the target's 3D center
    const proj = dx * _camDir.x + dy * _camDir.y + dz * _camDir.z;
    const perpDist = Math.sqrt(Math.max(0, dist3D * dist3D - proj * proj));

    const hitRadius = Number(t.hitRadius ?? 0.78);
    const minDot = Number(t.minDot ?? 0.9);

    // Hit if tightly centered by angle OR ray passes inside the object's physical 3D volume
    const aimed = dot >= minDot || (dot >= 0.76 && perpDist <= hitRadius);
    if (!aimed) continue;

    // Tightest angle & closest perpendicular alignment to the crosshair center wins
    const priorityBonus = Number(t.priority) || 0;
    const score = (1 - dot) * 4.5 + (perpDist / Math.max(0.25, hitRadius)) * 0.45 + dist3D * 0.05 - priorityBonus;

    if (score < bestScore) {
      bestScore = score;
      best = t;
    }
  }

  return best;
}

/**
 * Checks whether the player's camera is aimed at a single 3D point/volume.
 */
export function isAimedAtPoint(camera, { x, y = 1.15, z, maxDist = 3.0, hitRadius = 0.85, minDot = 0.88 }) {
  return Boolean(pickCrosshairTarget(camera, [{ id: '_pt', x, y, z, maxDist, hitRadius, minDot }]));
}

/* ---------------- Reactive Crosshair & Floating Target Label ---------------- */

function injectCrosshairStyles() {
  if (document.getElementById('azubi-aim-hud-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-aim-hud-styles';
  s.textContent = `
    .aim-reticle {
      position: fixed;
      top: 50%;
      left: 50%;
      width: 7px;
      height: 7px;
      margin: -3.5px 0 0 -3.5px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.86);
      border: 1.5px solid transparent;
      box-shadow: 0 0 6px rgba(0, 0, 0, 0.65);
      pointer-events: none;
      z-index: 48;
      transition: width 0.12s ease, height 0.12s ease, margin 0.12s ease,
                  background 0.12s ease, border-color 0.12s ease, box-shadow 0.12s ease;
    }
    .aim-reticle.locked {
      width: 15px;
      height: 15px;
      margin: -7.5px 0 0 -7.5px;
      background: rgba(56, 189, 248, 0.18);
      border-color: var(--aim-accent, #38bdf8);
      box-shadow: 0 0 12px var(--aim-accent, #38bdf8), inset 0 0 4px rgba(255, 255, 255, 0.45);
    }
    .aim-label {
      position: fixed;
      top: calc(50% + 17px);
      left: 50%;
      transform: translateX(-50%) translateY(3px);
      padding: 4px 11px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.86);
      border: 1px solid var(--aim-accent, rgba(56, 189, 248, 0.55));
      color: #f8fafc;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      font-size: 0.72rem;
      font-weight: 800;
      white-space: nowrap;
      max-width: 72vw;
      overflow: hidden;
      text-overflow: ellipsis;
      pointer-events: none;
      opacity: 0;
      z-index: 48;
      backdrop-filter: blur(6px);
      transition: opacity 0.12s ease, transform 0.12s ease;
    }
    .aim-label.show {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
    }
  `;
  document.head.appendChild(s);
}

/**
 * Mounts a sleek reactive crosshair + floating aim tag into a parent container
 * (or attaches onto an existing crosshair element cleanly).
 */
export function createCrosshairHUD({ parent = document.body, existingDot = null, zIndex = 48 } = {}) {
  injectCrosshairStyles();

  let dot = existingDot;
  let ownsDot = false;
  if (!dot) {
    dot = document.createElement('div');
    dot.className = 'aim-reticle';
    dot.style.zIndex = String(zIndex);
    parent.appendChild(dot);
    ownsDot = true;
  } else {
    dot.classList.add('aim-reticle');
    dot.style.zIndex = String(zIndex);
  }

  const label = document.createElement('div');
  label.className = 'aim-label';
  label.dir = 'rtl';
  label.style.zIndex = String(zIndex);
  parent.appendChild(label);

  let lastText = '';
  let lastAccent = '';
  let lastLocked = false;

  return {
    setTarget(text = '', accent = '#38bdf8') {
      const locked = Boolean(text);
      if (locked === lastLocked && text === lastText && accent === lastAccent) return;
      lastLocked = locked;
      lastText = text;
      lastAccent = accent;

      dot.style.setProperty('--aim-accent', accent);
      label.style.setProperty('--aim-accent', accent);

      if (locked) {
        dot.classList.add('locked');
        label.textContent = text;
        label.classList.add('show');
      } else {
        dot.classList.remove('locked');
        label.classList.remove('show');
      }
    },
    setVisible(v) {
      const disp = v ? '' : 'none';
      dot.style.display = disp;
      label.style.display = disp;
    },
    destroy() {
      label.remove();
      if (ownsDot) dot.remove();
      else dot.classList.remove('aim-reticle', 'locked');
    }
  };
}
