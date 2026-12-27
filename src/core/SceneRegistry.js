import { eventBus } from './EventBus.js';

export const SCENE_ANCHORS = {
  interior: {
    mailbox:      { x: -0.97, y: 1.34, z: 1.55, ry: Math.PI / 2 },
    stovePan:     { x: 3.12,  y: 0.915, z: 3.31, ry: Math.PI },
    meinWegBoard: { x: 3.36,  y: 1.54, z: 0.35, ry: -Math.PI / 2 },
    studioTablet: { x: 2.98,  y: 0.762, z: -0.72, ry: -Math.PI / 2 },

    dhlStart:     { x: 0.22,  y: 0.01, z: 2.86, ry: -0.25 },
    dhlTarget:    { x: 2.50,  y: 0.762, z: -1.82, ry: -Math.PI / 2 },
    mugStart:     { x: 2.48,  y: 0.902, z: 3.04, ry: 0 },
    mugTarget:    { x: 2.58,  y: 0.762, z: -0.80, ry: -0.4 },

    isTileFloor: (x, z) => (x >= 0.85 && z >= 0.2) || (x <= -1.05 && z >= 0.7)
  },

  street: {
    scooter:      { x: -11.2, y: 0.14, z: 4.95, ry: -Math.PI / 2 },
    car:          { x: -5.5,  y: 0.0,  z: -5.25, ry: Math.PI / 2 },
    lampXs:       [-32, -20, -9, 1, 17, 27, 38],
    lampHeadZ:    1.33,
    lampHeadY:    4.56
  },

  office: {
    pcBench:      { x: 3.25,  y: 0.0,  z: 5.25, ry: Math.PI },
    serverRack:   { x: -1.96, y: 0.0,  z: -6.70, ry: 0 },
    crateStart:   { x: -2.85, y: 0.01, z: 4.35, ry: 0 },
    crateTarget:  { x: 2.18,  y: 0.01, z: 5.20, ry: Math.PI }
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
    .toast {
      z-index: 9920 !important;
      pointer-events: none !important;
    }
    /* Keep street & shop toasts cleanly below the top compass bar */
    .gs-toast,
    .ed-toast,
    .wi-toast {
      top: calc(84px + env(safe-area-inset-top, 0px)) !important;
    }
    /* Single unified stack above the 5 radial gauges — zero button collisions */
    .azubi-action-stack {
      position: fixed;
      left: 50%;
      bottom: calc(64px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%);
      z-index: 26;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      pointer-events: none;
    }
    @media (max-height: 520px) {
      .azubi-action-stack {
        bottom: calc(58px + env(safe-area-inset-bottom, 0px));
      }
      .azubi-action-stack button {
        padding: 5px 12px !important;
        font-size: 0.72rem !important;
      }
    }
    body.azubi-menu-open #fps-inv-btn,
    body.azubi-menu-open #fps-inv-panel,
    body.azubi-menu-open .sch-dock,
    body.azubi-menu-open .azubi-action-stack,
    body.azubi-menu-open #azubi-routine-box,
    body.azubi-menu-open .gp-carry-chip {
      display: none !important;
      opacity: 0 !important;
      visibility: hidden !important;
      pointer-events: none !important;
    }
  `;
  document.head.appendChild(s);
}

export function getActionStack(hostParent = document.body) {
  ensureGlobalUILayers();
  const root = hostParent || document.body;
  let stack = root.querySelector(':scope > .azubi-action-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.className = 'azubi-action-stack';
    stack.dataset.wsOwn = '1';
    stack.dataset.gpOwn = '1';
    root.appendChild(stack);
  }
  return stack;
}

function isOwnEl(el, ownEls) {
  if (!el || !ownEls) return false;
  if (ownEls instanceof Set) return ownEls.has(el);
  if (Array.isArray(ownEls)) return ownEls.includes(el);
  return el === ownEls;
}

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
      if (child.classList?.contains('azubi-action-stack')) continue;

      const tag = child.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'CANVAS' || tag === 'LINK') continue;
      if (
        child.classList?.contains('sim-compass') ||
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
