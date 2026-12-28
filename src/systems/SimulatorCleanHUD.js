import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { isUIBlocking, ensureGlobalUILayers } from '../core/SceneRegistry.js';

const NEEDS_SPEC = [
  { key: 'hunger',  icon: '🍔', label: 'الجوع',   invert: false },
  { key: 'energy',  icon: '⚡', label: 'الطاقة',  invert: false },
  { key: 'hygiene', icon: '🧼', label: 'النظافة', invert: false },
  { key: 'stress',  icon: '🧠', label: 'التوتر',  invert: true  },
  { key: 'focus',   icon: '🎯', label: 'التركيز', invert: false },
  { key: 'mood',    icon: '😊', label: 'المزاج',  invert: false }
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
      z-index: 9520;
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
    @media (max-width: 520px) {
      .sch-dock {
        left: auto;
        right: calc(10px + env(safe-area-inset-right, 0px));
        bottom: calc(10px + env(safe-area-inset-bottom, 0px));
        transform: none;
        gap: 4px;
        padding: 4px 7px;
      }
      .sch-dock.sch-hidden {
        transform: translateY(10px);
      }
      .sch-gauge,
      .sch-gauge svg {
        width: 30px;
        height: 30px;
      }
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

export function attachSimulatorCleanHUD(scene, renderer = null, { preset = 'interior' } = {}) {
  if (!scene) return { dispose() {} };
  ensureGlobalUILayers();
  injectCleanHudStyles();

  let disposed = false;
  const hiddenLegacyNodes = [];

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

  if (preset !== 'interior' && preset !== 'street') {
    return {
      dispose() {
        disposed = true;
        unsubReticle?.();
        reticleRing.remove();
      }
    };
  }

  const dock = document.createElement('div');
  dock.className = 'sch-dock sch-hidden';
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

  const ownEls = new Set([dock, reticleRing]);

  const hideLegacyNeedsBar = () => {
    const legacy = document.querySelector('#ui-root .hud-bottom');
    if (legacy && !legacy.classList.contains('sch-legacy-hidden')) {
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
    if (disposed || (typeof document !== 'undefined' && document.hidden)) return;
    hideLegacyNeedsBar();
    const blocked = isUIBlocking(preset, document.body, ownEls);
    dock.classList.toggle('sch-hidden', blocked);
    if (blocked) reticleRing.classList.remove('grab', 'place');
    else syncGauges();
  };

  const unsubHud = eventBus.on('hud:refresh', syncVisibility);
  const unsubNav = eventBus.on('ui:navigate', syncVisibility);
  syncVisibility();
  const pollId = setInterval(syncVisibility, 220);

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      clearInterval(pollId);
      unsubHud?.();
      unsubNav?.();
      unsubReticle?.();
      dock.remove();
      reticleRing.remove();
      hiddenLegacyNodes.forEach((n) => n?.classList?.remove('sch-legacy-hidden'));
      hiddenLegacyNodes.length = 0;
    }
  };
}
