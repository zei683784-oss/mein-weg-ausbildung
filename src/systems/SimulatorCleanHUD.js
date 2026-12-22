import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';

/* ============================================================================
 * SimulatorCleanHUD.js
 * Steam-Simulator Minimalist HUD Overhaul (Zero edits to legacy scene files):
 *  - Replaces the bulky full-width bottom needs bar in the Apartment with
 *    5 sleek translucent circular SVG radial gauges tucked cleanly at bottom-center
 *  - Preserves the backpack button, joystick & all top HUD buttons untouched
 *  - Color-codes stress (inverted: low = calm, high = warning) & pulses low stats
 *  - Auto-hides cleanly whenever the Main Menu or any modal is open
 *  - Provides a subtle reactive center reticle aura when aiming at 3D carry items
 * ============================================================================ */

const NEEDS_SPEC = [
  { key: 'hunger',  icon: '🍔', label: 'الجوع',   invert: false },
  { key: 'energy',  icon: '⚡', label: 'الطاقة',  invert: false },
  { key: 'hygiene', icon: '🧼', label: 'النظافة', invert: false },
  { key: 'stress',  icon: '🧠', label: 'التوتر',  invert: true  },
  { key: 'focus',   icon: '🎯', label: 'التركيز', invert: false }
];

const RING_R = 16;
const RING_CIRC = 2 * Math.PI * RING_R;

function injectCleanHudStyles() {
  if (document.getElementById('azubi-cleanhud-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-cleanhud-styles';
  s.textContent = `
    .sch-legacy-hidden {
      display: none !important;
      pointer-events: none !important;
    }

    .sch-dock {
      position: fixed;
      left: 50%;
      bottom: calc(10px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%);
      z-index: 16;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 5px 10px;
      border-radius: 999px;
      background: rgba(8, 13, 24, 0.72);
      border: 1px solid rgba(148, 163, 184, 0.28);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42);
      pointer-events: none;
      user-select: none;
      -webkit-user-select: none;
      transition: opacity 0.18s ease, transform 0.18s ease;
    }
    .sch-dock.sch-hidden {
      opacity: 0 !important;
      visibility: hidden !important;
      transform: translateX(-50%) translateY(10px);
    }

    .sch-gauge {
      position: relative;
      width: 38px;
      height: 38px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .sch-gauge svg {
      width: 38px;
      height: 38px;
      transform: rotate(-90deg);
      overflow: visible;
    }
    .sch-track {
      fill: rgba(15, 23, 42, 0.65);
      stroke: rgba(148, 163, 184, 0.22);
      stroke-width: 3.2;
    }
    .sch-prog {
      fill: none;
      stroke-width: 3.2;
      stroke-linecap: round;
      transition: stroke-dashoffset 0.28s ease, stroke 0.25s ease;
    }
    .sch-icon {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 0.88rem;
      line-height: 1;
      filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.65));
    }
    .sch-gauge.warn {
      animation: schPulseWarn 1.1s ease-in-out infinite;
    }
    @keyframes schPulseWarn {
      0%, 100% { transform: scale(1); }
      50% { transform: scale(1.1); }
    }

    /* Subtle reactive reticle ring around the center dot for 3D grab targets */
    .sch-reticle-ring {
      position: fixed;
      left: 50%;
      top: 50%;
      width: 24px;
      height: 24px;
      transform: translate(-50%, -50%) scale(0.7);
      border-radius: 50%;
      border: 2px solid rgba(56, 189, 248, 0.88);
      box-shadow: 0 0 12px rgba(56, 189, 248, 0.55);
      opacity: 0;
      pointer-events: none;
      z-index: 15;
      transition: opacity 0.14s ease, transform 0.14s ease, border-color 0.14s ease;
    }
    .sch-reticle-ring.grab {
      opacity: 1;
      transform: translate(-50%, -50%) scale(1);
      border-color: #38bdf8;
    }
    .sch-reticle-ring.place {
      opacity: 1;
      transform: translate(-50%, -50%) scale(1.12);
      border-color: #4ade80;
      box-shadow: 0 0 14px rgba(74, 222, 128, 0.65);
    }
  `;
  document.head.appendChild(s);
}

/**
 * Finds the legacy full-width bottom needs bar safely without touching the
 * separate bottom-right Backpack button or bottom-left Joystick.
 */
function findLegacyNeedsBar() {
  const vw = window.innerWidth || 360;
  const vh = window.innerHeight || 640;
  const keywords = ['الجوع', 'الطاقة', 'النظافة', 'التوتر', 'التركيز'];

  let best = null;
  let bestScore = Infinity;

  const nodes = document.querySelectorAll('div, section, footer');
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    if (el.dataset.schOwn === '1' || el.classList.contains('sch-legacy-hidden')) continue;
    if (el.querySelector('canvas')) continue;

    const txt = el.textContent || '';
    let hits = 0;
    for (let k = 0; k < keywords.length; k++) {
      if (txt.includes(keywords[k])) hits++;
    }
    if (hits < 4) continue;

    const rect = el.getBoundingClientRect();
    if (rect.height < 24 || rect.height > vh * 0.24) continue;
    if (rect.width < vw * 0.45) continue;
    if (rect.top < vh * 0.72) continue;

    // Prefer the tightest inner wrapper containing the 5 needs labels
    const area = rect.width * rect.height;
    if (area < bestScore) {
      bestScore = area;
      best = el;
    }
  }
  return best;
}

function isMenuOrModalBlocking(ownRoot) {
  const vw = window.innerWidth || 360;
  const vh = window.innerHeight || 640;
  const children = document.body.children;

  for (let i = 0; i < children.length; i++) {
    const el = children[i];
    if (!el || el.nodeType !== 1 || el === ownRoot) continue;
    if (el.dataset.schOwn === '1' || el.dataset.wsOwn === '1') continue;
    const tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'CANVAS' || tag === 'LINK') continue;
    if (
      el.classList?.contains('sim-compass') ||
      el.classList?.contains('sfx-layer') ||
      el.classList?.contains('cf-zoom-veil') ||
      (el.id && el.id.startsWith('azubi-cinematic-vig-'))
    ) {
      continue;
    }
    if (el.querySelector && el.querySelector('canvas')) {
      // Check one level inside main app wrapper for start menu / full modal overlays
      for (const sub of el.children) {
        if (!sub || sub.nodeType !== 1 || sub.querySelector?.('canvas')) continue;
        const scs = window.getComputedStyle(sub);
        if (scs.display === 'none' || scs.visibility === 'hidden' || parseFloat(scs.opacity || '1') <= 0.08) continue;
        if (scs.pointerEvents === 'none') continue;
        const sr = sub.getBoundingClientRect();
        if (sr.width >= vw * 0.4 && sr.height >= vh * 0.44 && (sub.textContent || '').trim().length >= 4) {
          return true;
        }
      }
      continue;
    }

    const cs = window.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') <= 0.08) continue;
    if (cs.pointerEvents === 'none') continue;
    const rect = el.getBoundingClientRect();
    if (rect.width >= vw * 0.38 && rect.height >= vh * 0.42 && (el.textContent || '').trim().length >= 4) {
      return true;
    }
  }
  return false;
}

export function attachSimulatorCleanHUD(scene, renderer = null, { preset = 'interior' } = {}) {
  if (!scene) return { dispose() {} };
  injectCleanHudStyles();

  let disposed = false;
  const hiddenLegacyNodes = [];

  // 1. Reactive Center Reticle Aura (used in all scenes by GrabAndPlace3DSystem)
  const reticleRing = document.createElement('div');
  reticleRing.className = 'sch-reticle-ring';
  reticleRing.dataset.schOwn = '1';
  document.body.appendChild(reticleRing);

  const onReticleMode = (mode) => {
    reticleRing.classList.remove('grab', 'place');
    if (mode === 'grab') reticleRing.classList.add('grab');
    else if (mode === 'place') reticleRing.classList.add('place');
  };
  const unsubReticle = eventBus.on('reticle:mode', onReticleMode);

  // Only replace the bottom needs bar in Apartment ('interior')
  if (preset !== 'interior') {
    return {
      dispose() {
        disposed = true;
        unsubReticle?.();
        reticleRing.remove();
      }
    };
  }

  // 2. Build Compact Circular Radial Needs Dock
  const dock = document.createElement('div');
  dock.className = 'sch-dock';
  dock.dataset.schOwn = '1';
  dock.dir = 'rtl';

  const gaugeRefs = {};
  for (const spec of NEEDS_SPEC) {
    const g = document.createElement('div');
    g.className = 'sch-gauge';
    g.title = spec.label;
    g.innerHTML = `
      <svg viewBox="0 0 40 40">
        <circle class="sch-track" cx="20" cy="20" r="${RING_R}"></circle>
        <circle class="sch-prog" cx="20" cy="20" r="${RING_R}"
          stroke-dasharray="${RING_CIRC.toFixed(2)}"
          stroke-dashoffset="0" stroke="#38bdf8"></circle>
      </svg>
      <span class="sch-icon">${spec.icon}</span>
    `;
    dock.appendChild(g);
    gaugeRefs[spec.key] = {
      wrap: g,
      prog: g.querySelector('.sch-prog'),
      invert: spec.invert
    };
  }
  document.body.appendChild(dock);

  const hideLegacyBarIfPresent = () => {
    const legacy = findLegacyNeedsBar();
    if (!legacy) return;
    // Safely preserve any standalone button (e.g., backpack) if it shares a container
    const hasActionBtn = Array.from(legacy.children).some(
      (c) => c.tagName === 'BUTTON' || (c.querySelector && c.querySelector('button') && c.getBoundingClientRect().width < 84)
    );
    if (hasActionBtn) {
      Array.from(legacy.children).forEach((child) => {
        if (child.tagName === 'BUTTON' || child.getBoundingClientRect().width < 84) return;
        if (!child.classList.contains('sch-legacy-hidden')) {
          child.classList.add('sch-legacy-hidden');
          hiddenLegacyNodes.push(child);
        }
      });
    } else {
      legacy.classList.add('sch-legacy-hidden');
      hiddenLegacyNodes.push(legacy);
    }
  };

  const syncGauges = () => {
    if (disposed) return;
    const needs = gameState.state?.player?.needs || {};

    for (const spec of NEEDS_SPEC) {
      const ref = gaugeRefs[spec.key];
      const raw = Number(needs[spec.key]);
      const val = Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : (spec.invert ? 15 : 80);

      // For stress: ring fills as stress rises, color shifts green -> amber -> red
      const offset = RING_CIRC * (1 - val / 100);
      ref.prog.style.strokeDashoffset = offset.toFixed(2);

      let strokeCol = '#38bdf8';
      let isWarn = false;
      if (spec.invert) {
        if (val >= 72) { strokeCol = '#ef4444'; isWarn = true; }
        else if (val >= 45) { strokeCol = '#f59e0b'; }
        else { strokeCol = '#4ade80'; }
      } else {
        if (val <= 24) { strokeCol = '#ef4444'; isWarn = true; }
        else if (val <= 50) { strokeCol = '#facc15'; }
        else { strokeCol = '#38bdf8'; }
      }
      ref.prog.style.stroke = strokeCol;
      ref.wrap.classList.toggle('warn', isWarn);
    }
  };

  const syncVisibility = () => {
    if (disposed) return;
    hideLegacyBarIfPresent();
    const blocked = isMenuOrModalBlocking(dock);
    dock.classList.toggle('sch-hidden', blocked);
    if (blocked) reticleRing.classList.remove('grab', 'place');
    syncGauges();
  };

  const unsubHud = eventBus.on('hud:refresh', syncGauges);
  syncVisibility();
  const pollId = setInterval(syncVisibility, 240);

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      clearInterval(pollId);
      unsubHud?.();
      unsubReticle?.();
      dock.remove();
      reticleRing.remove();
      hiddenLegacyNodes.forEach((n) => n?.classList?.remove('sch-legacy-hidden'));
      hiddenLegacyNodes.length = 0;
    }
  };
}
