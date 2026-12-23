import { eventBus } from './EventBus.js';

/* ============================================================================
 * SceneRegistry.js
 * Single Source of Truth for verified 3D coordinates & global UI blocking.
 * Every add-on system reads anchors and modal/menu state from here so nothing
 * drifts, overlaps, or floats over the Main Menu.
 * ============================================================================ */

export const SCENE_ANCHORS = {
  interior: {
    // Verified from ApartmentModule.js:
    // Floor x[-3.45..3.45], z[-3.45..3.65] | Door at (-0.15, 3.55)
    // Kitchen worktop x[1.74..3.31], z[2.88..3.52], top y=0.90
    // Desk x[2.37..3.13], z[-1.98..-0.32], top y=0.76
    mailbox:      { x: -0.97, y: 1.34, z: 2.75, ry: Math.PI / 2 },
    stovePan:     { x: 3.12,  y: 0.915, z: 3.31, ry: 0 },
    meinWegBoard: { x: 3.36,  y: 1.54, z: 0.35, ry: -Math.PI / 2 },
    studioTablet: { x: 2.94,  y: 0.762, z: -0.52, ry: -Math.PI / 2 },

    dhlStart:     { x: 0.22,  y: 0.01, z: 2.86, ry: -0.25 },
    dhlTarget:    { x: 2.56,  y: 0.762, z: -1.55, ry: -Math.PI / 2 },
    mugStart:     { x: 2.48,  y: 0.902, z: 3.04, ry: 0 },
    mugTarget:    { x: 2.52,  y: 0.762, z: -1.05, ry: -0.4 },

    // Tile floor zones for footsteps (Kitchen + Bathroom)
    isTileFloor: (x, z) => (x >= 0.85 && z >= 0.2) || (x <= -1.05 && z >= 0.7)
  },

  street: {
    // Verified from GermanStreetScene.js:
    // South sidewalk z[2.02..6.40], y=0.14 | Red Radweg z=2.58
    // Bus 42 lane z=0.62 | North curb parking z=-5.25, y=0.0
    // Streetlamps at x=[-32,-20,-9,1,17,27,38], head at y=4.56, z=1.33
    scooter:      { x: -11.2, y: 0.14, z: 4.95, ry: -Math.PI / 2 },
    car:          { x: -5.5,  y: 0.0,  z: -5.25, ry: Math.PI / 2 },
    lampXs:       [-32, -20, -9, 1, 17, 27, 38],
    lampHeadZ:    1.33,
    lampHeadY:    4.56
  },

  office: {
    // Verified from WorkdayInteriorScene.js (TechNova IT):
    // Room x[-6.5..6.5], z[-7.5..6.0] | Exit door x[-1.6..1.6], z=5.95
    // Reception (Sabine) x[-4.08..-1.62], z[2.88..3.82]
    // AZUBI PC x[-5.14..-2.96], z[-1.1..-0.1] | Server room x[-6.5..-1.25], z[-7.5..-3.4]
    pcBench:      { x: 3.25,  y: 0.0,  z: 4.65, ry: Math.PI },
    serverRack:   { x: -1.96, y: 0.0,  z: -6.70, ry: 0 },
    crateStart:   { x: -2.85, y: 0.01, z: 4.45, ry: 0 },
    crateTarget:  { x: 2.18,  y: 0.01, z: 4.65, ry: Math.PI }
  },

  shop: {
    crateStart:   { x: -0.15, y: 0.01, z: -4.6, ry: 0 },
    crateTarget:  { x: 2.95,  y: 0.01, z: -1.1, ry: 0 }
  }
};

const BLOCKING_SELECTORS = [
  '.pc3d-root',
  '.sp3d-root',
  '.kc3d-root',
  '.mb3d-root',
  '.vd-drive-root',
  '.lh-backdrop',
  '.le-backdrop',
  '.ihk-backdrop',
  '.wd-backdrop',
  '.sfx-sum-bg',
  '.spb-backdrop',
  '.pcb-backdrop',
  '.mw-backdrop',
  '.mb-backdrop',
  '.kc-backdrop',
  '.rd-backdrop',
  '#azubi-os-overlay',
  '#cc-studio-root',
  '.gs-modal.open',
  '.wi-modal.open'
].join(', ');

export function ensureGlobalUILayers() {
  if (document.getElementById('azubi-core-layers')) return;
  const s = document.createElement('style');
  s.id = 'azubi-core-layers';
  s.textContent = `
    /* Keep global toasts above Street (9500), Workday (9550), and EDEKA (9580) */
    .toast {
      z-index: 9920 !important;
      pointer-events: none !important;
    }
    /* Never show floating backpack button over Main Menu / Settings / Creation */
    body.azubi-menu-open #fps-inv-btn,
    body.azubi-menu-open #fps-inv-panel,
    body.azubi-menu-open .sch-dock,
    body.azubi-menu-open .gp-prompt-bar,
    body.azubi-menu-open .gp-carry-chip,
    body.azubi-menu-open .ws-prompt-wrap {
      display: none !important;
      opacity: 0 !important;
      visibility: hidden !important;
      pointer-events: none !important;
    }
  `;
  document.head.appendChild(s);
}

function isOwnEl(el, ownEls) {
  if (!el || !ownEls) return false;
  if (ownEls instanceof Set) return ownEls.has(el);
  if (Array.isArray(ownEls)) return ownEls.includes(el);
  return el === ownEls;
}

/**
 * Reliable unified check: returns true whenever Main Menu, Settings,
 * Character Creation, another 3D scene overlay, or any modal is covering the view.
 */
export function isUIBlocking(preset = 'interior', hostParent = null, ownEls = null) {
  ensureGlobalUILayers();

  const hasMenuScreen = Boolean(document.querySelector('#ui-root .screen'));
  document.body.classList.toggle('azubi-menu-open', hasMenuScreen);

  if (hasMenuScreen) return true;

  if (preset === 'interior') {
    if (!document.getElementById('hud-interact-btn')) return true;
    if (document.querySelector('.gs-root, .st-root, .wi-root, .ed-root')) return true;
  }

  if (document.querySelector(BLOCKING_SELECTORS)) return true;

  const vw = window.innerWidth || 360;
  const vh = window.innerHeight || 640;
  const roots = [document.body];
  if (hostParent && hostParent !== document.body) roots.push(hostParent);

  for (const r of roots) {
    if (!r || !r.children) continue;
    for (const child of r.children) {
      if (!child || child.nodeType !== 1 || isOwnEl(child, ownEls)) continue;
      if (child.dataset?.gpOwn === '1' || child.dataset?.schOwn === '1' || child.dataset?.wsOwn === '1') continue;
      if (child.id === 'ui-root' || child.id === 'fps-inv-btn' || child.id === 'fps-inv-panel') continue;

      const tag = child.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'CANVAS' || tag === 'LINK') continue;
      if (
        child.classList?.contains('sim-compass') ||
        child.classList?.contains('sfx-layer') ||
        child.classList?.contains('cf-zoom-veil') ||
        child.classList?.contains('toast') ||
        (child.id && child.id.startsWith('azubi-cinematic-vig-'))
      ) {
        continue;
      }
      if (child.querySelector?.('canvas')) continue;

      const cs = window.getComputedStyle(child);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') <= 0.08) continue;
      if (cs.pointerEvents === 'none') continue;

      const rect = child.getBoundingClientRect();
      if (rect.width >= vw * 0.42 && rect.height >= vh * 0.42 && (child.textContent || '').trim().length >= 4) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Displays a toast guaranteed to be visible on whichever 3D scene is active.
 */
let _sceneToastTimer = null;
export function showSceneToast(msg, durationMs = 2900) {
  ensureGlobalUILayers();
  const text = String(msg || '');
  if (!text) return;

  const activeLocal =
    document.querySelector('.ed-root #ed-toast') ||
    document.querySelector('.wi-root #wi-toast') ||
    document.querySelector('.gs-root #gs-toast') ||
    document.querySelector('.st-root #st-toast');

  if (activeLocal) {
    activeLocal.textContent = text;
    activeLocal.classList.add('show');
    clearTimeout(_sceneToastTimer);
    _sceneToastTimer = setTimeout(() => activeLocal.classList.remove('show'), durationMs);
    return;
  }

  eventBus.emit('ui:toast', text);
}

