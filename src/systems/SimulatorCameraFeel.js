import * as THREE from 'three';
import { isFullScreenUIOverlayOpen } from './SmartThermalOptimizer.js';

/* ============================================================================
 * SimulatorCameraFeel.js
 * AAA First-Person Simulator Camera Physics & Controls (Zero edits to scenes):
 *  - Velocity-driven camera banking / strafe roll (critically damped spring)
 *  - Subtle yaw-turn roll + organic micro-breathing sway when idle
 *  - Dynamic motion FOV boost + smooth Inspect Telephoto Zoom (🔍 button / Z)
 *  - One-tap Cinema / Clean HUD toggle (👁️) for pure simulator immersion
 * ============================================================================ */

const _pos = new THREE.Vector3();
const _prevPos = new THREE.Vector3();
const _vel = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function injectCameraFeelStyles() {
  if (document.getElementById('azubi-camfeel-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-camfeel-styles';
  s.textContent = `
    .cf-dock {
      position: fixed;
      z-index: 44;
      display: flex;
      align-items: center;
      gap: 6px;
      pointer-events: none;
    }
    .cf-btn {
      width: 36px;
      height: 36px;
      border-radius: 11px;
      border: 1px solid rgba(148, 163, 184, 0.36);
      background: rgba(15, 23, 42, 0.74);
      backdrop-filter: blur(8px);
      color: #f8fafc;
      font-size: 0.92rem;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      pointer-events: auto !important;
      touch-action: manipulation;
      transition: transform 0.12s ease, background 0.15s ease, border-color 0.15s ease;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
    }
    .cf-btn:active { transform: scale(0.92); }
    .cf-btn.active {
      background: rgba(2, 132, 199, 0.85);
      border-color: #7dd3fc;
      box-shadow: 0 0 14px rgba(56, 189, 248, 0.55);
    }

    /* Subtle telephoto ring overlay when Inspect Zoom is active */
    .cf-zoom-veil {
      position: fixed;
      inset: 0;
      z-index: 3;
      pointer-events: none;
      opacity: 0;
      background: radial-gradient(circle at 50% 50%, rgba(0, 0, 0, 0) 46%, rgba(2, 6, 23, 0.48) 100%);
      transition: opacity 0.2s ease;
    }
    .cf-zoom-veil.on { opacity: 1; }

    /* Clean HUD Cinema Mode — keeps crosshair, joystick & interact button usable */
    body.azubi-clean-hud #azubi-routine-box,
    body.azubi-clean-hud #azubi-phone-btn,
    body.azubi-clean-hud .wi-hud-top,
    body.azubi-clean-hud .ed-hud-top,
    body.azubi-clean-hud .gs-hud-top {
      opacity: 0.08 !important;
      pointer-events: none !important;
      transition: opacity 0.2s ease;
    }
    @media (max-height: 500px) {
      .cf-btn {
        width: 32px;
        height: 32px;
        border-radius: 9px;
        font-size: 0.82rem;
      }
      #cf-dock-interior {
        top: calc(102px + env(safe-area-inset-top, 0px)) !important;
        left: calc(12px + env(safe-area-inset-left, 0px)) !important;
      }
    }
  `;
  document.head.appendChild(s);
}

export function attachSimulatorCameraFeel(scene, renderer = null, { preset = 'interior' } = {}) {
  if (!scene) return { dispose() {} };

  injectCameraFeelStyles();

  let disposed = false;
  let camera = null;
  let baseFov = null;
  let hasPrev = false;
  let prevYaw = 0;

  // Smoothed physics states
  let curRoll = 0;
  let curFov = 64;
  let zoomActive = false;
  let cleanHud = false;
  let elapsed = 0;
  let lastNow = performance.now();
  let rafId = null;

  const findCamera = () => {
    if (camera) return camera;
    scene.traverse((obj) => {
      if (!camera && obj && obj.isCamera && obj.isPerspectiveCamera) {
        camera = obj;
      }
    });
    if (camera && baseFov === null) {
      baseFov = Number(camera.fov) || 64;
      curFov = baseFov;
    }
    return camera;
  };

  // Mount unobtrusive simulator utility buttons (Inspect Zoom + Clean HUD)
  const hostParent = renderer?.domElement?.parentElement?.parentElement || document.body;
  const dock = document.createElement('div');
  dock.className = 'cf-dock';
  dock.id = `cf-dock-${preset}`;

  if (preset === 'interior') {
    // Sits cleanly right beneath the top-left Phone button in Apartment
    dock.style.left = 'calc(14px + env(safe-area-inset-left, 0px))';
    dock.style.top = '116px';
  } else {
    // Sits neatly beside the left joystick with zero overlap
    dock.style.left = 'calc(146px + env(safe-area-inset-left, 0px))';
    dock.style.bottom = 'calc(20px + env(safe-area-inset-bottom, 0px))';
  }

  const zoomBtn = document.createElement('button');
  zoomBtn.type = 'button';
  zoomBtn.className = 'cf-btn';
  zoomBtn.title = 'تركيز / زوم (Z)';
  zoomBtn.textContent = '🔍';

  const hudBtn = document.createElement('button');
  hudBtn.type = 'button';
  hudBtn.className = 'cf-btn';
  hudBtn.title = 'إخفاء/إظهار الواجهة';
  hudBtn.textContent = '👁️';

  dock.append(zoomBtn, hudBtn);
  hostParent.appendChild(dock);

  const zoomVeil = document.createElement('div');
  zoomVeil.className = 'cf-zoom-veil';
  hostParent.appendChild(zoomVeil);

  const setZoom = (on) => {
    zoomActive = Boolean(on);
    zoomBtn.classList.toggle('active', zoomActive);
    zoomVeil.classList.toggle('on', zoomActive);
  };

  const setCleanHud = (on) => {
    cleanHud = Boolean(on);
    hudBtn.classList.toggle('active', cleanHud);
    document.body.classList.toggle('azubi-clean-hud', cleanHud);
  };

  const stopProp = (e) => e.stopPropagation();
  zoomBtn.addEventListener('pointerdown', stopProp);
  hudBtn.addEventListener('pointerdown', stopProp);

  zoomBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setZoom(!zoomActive);
  });

  hudBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setCleanHud(!cleanHud);
  });

  const onKeyDown = (e) => {
    if (e.code === 'KeyZ' && !e.repeat) setZoom(true);
  };
  const onKeyUp = (e) => {
    if (e.code === 'KeyZ') setZoom(false);
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  const tick = (now) => {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    if (document.hidden || isFullScreenUIOverlayOpen()) {
      lastNow = now;
      return;
    }

    const dt = Math.min(Math.max((now - lastNow) / 1000, 0.001), 0.05);
    lastNow = now;
    elapsed += dt;

    const cam = findCamera();
    if (!cam) return;

    cam.getWorldPosition(_pos);
    cam.getWorldDirection(_forward);

    // Compute planar right vector & current heading
    _right.crossVectors(_forward, _up);
    if (_right.lengthSq() > 0.0001) _right.normalize();
    const curYaw = Math.atan2(_forward.x, -_forward.z);

    let lateralSpeed = 0;
    let forwardSpeed = 0;
    let yawRate = 0;

    if (hasPrev) {
      _vel.subVectors(_pos, _prevPos).divideScalar(dt);
      // Ignore teleports / scene transitions (>12 m/s)
      const planarSpeed = Math.hypot(_vel.x, _vel.z);
      if (planarSpeed < 12) {
        lateralSpeed = _vel.x * _right.x + _vel.z * _right.z;
        forwardSpeed = _vel.x * _forward.x + _vel.z * _forward.z;
      }

      const dyaw = Math.atan2(Math.sin(curYaw - prevYaw), Math.cos(curYaw - prevYaw));
      if (Math.abs(dyaw) < 0.7) {
        yawRate = dyaw / dt;
      }
    }

    _prevPos.copy(_pos);
    prevYaw = curYaw;
    hasPrev = true;

    // 1. Weighty strafe & turn camera roll (clamped to subtle realistic ±0.032 rad ≈ ±1.8°)
    const strafeRoll = THREE.MathUtils.clamp(-lateralSpeed * 0.0095, -0.024, 0.024);
    const turnRoll = THREE.MathUtils.clamp(-yawRate * 0.0042, -0.014, 0.014);
    const idleBreathRoll = Math.sin(elapsed * 1.45) * 0.0022;
    const targetRoll = (zoomActive ? 0.25 : 1.0) * (strafeRoll + turnRoll + idleBreathRoll);

    const rollSmooth = 1 - Math.exp(-10 * dt);
    curRoll = THREE.MathUtils.lerp(curRoll, targetRoll, rollSmooth);
    cam.rotation.z = curRoll;

    // 2. Dynamic FOV: crisp inspect zoom (40°) OR subtle speed expansion while walking forward
    const moveFovBoost = !zoomActive && forwardSpeed > 0.4
      ? Math.min(3.4, forwardSpeed * 0.95)
      : 0;
    const targetFov = zoomActive ? Math.max(36, baseFov - 24) : baseFov + moveFovBoost;
    const fovSmooth = 1 - Math.exp(-11 * dt);
    const nextFov = THREE.MathUtils.lerp(curFov, targetFov, fovSmooth);

    if (Math.abs(nextFov - curFov) > 0.015) {
      curFov = nextFov;
      cam.fov = curFov;
      cam.updateProjectionMatrix();
    }
  };

  findCamera();
  rafId = requestAnimationFrame(tick);

  return {
    setZoom,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      if (cleanHud) document.body.classList.remove('azubi-clean-hud');
      dock.remove();
      zoomVeil.remove();

      if (camera) {
        camera.rotation.z = 0;
        if (baseFov !== null && Math.abs(camera.fov - baseFov) > 0.05) {
          camera.fov = baseFov;
          camera.updateProjectionMatrix();
        }
      }
    }
  };
}
