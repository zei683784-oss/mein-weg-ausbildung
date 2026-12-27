import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { ausbildungSystem } from './AusbildungSystem.js';
import { isFullScreenUIOverlayOpen } from './SmartThermalOptimizer.js';

/* ============================================================================
 * RoomLifestyleSystem.js
 * Transforms the player's plain WG room into a sleek German IT Developer Studio
 * in real-time 3D (ZERO edits to ApartmentModule.js or BedroomScene.js!):
 *  1. RGB Backlit Desk LED Strip + Real Dynamic Wall Wash Light + Color Picker
 *  2. Tempered-Glass RGB Gaming/Dev PC Tower with 3 Animated Spinning Fans
 *  3. Studio Monitor Speakers + Framed Berlin Skyline & Dev Wall Art
 *  4. Modern Geometric Floor Rug + Warm Ambient Scandinavian Corner Floor Lamp
 * ============================================================================ */

export const DECOR_DAILY_RELIEF_CAP = 4;

export const STUDIO_DECOR_CATALOG = [
  {
    id: 'rgb_desk',
    icon: '🌈',
    nameAr: 'شريط إضاءة RGB خلف المكتب',
    descAr: 'إضاءة LED حقيقية تنعكس على جدار المكتب مع 4 ألوان قابلة للتبديل (+5 مزاج · -2 إرهاق ذهني يومياً).',
    price: 65,
    debtReliefBonus: 2
  },
  {
    id: 'studio_audio',
    icon: '🔊',
    nameAr: 'سبيكرات استوديو + لوحات برلين',
    descAr: 'سماعتين استوديو عَالمكتب + لوحتين مؤطّرتين لبرج برلين والبرمجة (+8 مزاج · -3 إرهاق ذهني يومياً).',
    price: 95,
    debtReliefBonus: 3
  },
  {
    id: 'cozy_studio',
    icon: '🛋️',
    nameAr: 'سجادة عصرية + مصباح أرضي دافئ',
    descAr: 'سجادة حديثة بنص الغرفة مع مصباح زاوية ذهبي يعطي أجواء شقة ألمانية راقية (+10 مزاج · -4 إرهاق ذهني يومياً).',
    price: 120,
    debtReliefBonus: 4
  },
  {
    id: 'gaming_pc',
    icon: '🖥️',
    nameAr: 'تجميعة PC زجاجية بمراوح RGB',
    descAr: 'كيس احترافي زجاجي على مكتبك بـ 3 مراوح مضيئة دوّارة (+15 XP فوري +12 مزاج · -3 إرهاق ذهني يومياً).',
    price: 180,
    debtReliefBonus: 3
  }
];

const RGB_THEMES = [
  { id: 'cyan',   nameAr: 'سماوي',   hex: '#38bdf8', light: '#0ea5e9' },
  { id: 'matrix', nameAr: 'ماتريكس', hex: '#4ade80', light: '#22c55e' },
  { id: 'purple', nameAr: 'بنفسجي',  hex: '#c084fc', light: '#a855f7' },
  { id: 'amber',  nameAr: 'ذهبي',    hex: '#fbbf24', light: '#f59e0b' }
];

let activeDecorModal = null;

function ensureLifestyleState() {
  const meta = (gameState.state.meta = gameState.state.meta || {});
  if (!Array.isArray(meta.roomDecor)) meta.roomDecor = [];
  if (!meta.rgbTheme) meta.rgbTheme = 'cyan';
  return meta;
}

function hasDecor(id) {
  return ensureLifestyleState().roomDecor.includes(id);
}

/**
 * Computes capped daily cognitive debt recovery bonus from owned STUDIO_DECOR_CATALOG items.
 */
export function getDecorRecoveryBonus(decorIdsOverride = null) {
  const source = Array.isArray(decorIdsOverride)
    ? decorIdsOverride
    : gameState.state?.meta?.roomDecor;
  if (!Array.isArray(source) || source.length === 0) return 0;

  const owned = new Set(source);
  let total = 0;
  for (const item of STUDIO_DECOR_CATALOG) {
    if (item && owned.has(item.id)) {
      total += Math.max(0, Number(item.debtReliefBonus) || 0);
    }
  }
  return Math.min(DECOR_DAILY_RELIEF_CAP, total);
}

function injectDecorStyles() {
  if (document.getElementById('azubi-roomdecor-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-roomdecor-styles';
  s.textContent = `
    .rd-launch-btn {
      position: fixed;
      left: calc(14px + env(safe-area-inset-left, 0px));
      top: 158px;
      z-index: 44;
      height: 34px;
      padding: 0 11px;
      border-radius: 11px;
      border: 1px solid rgba(192, 132, 252, 0.55);
      background: rgba(15, 23, 42, 0.82);
      backdrop-filter: blur(8px);
      color: #f3e8ff;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      font-size: 0.73rem;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      cursor: pointer;
      pointer-events: auto !important;
      touch-action: manipulation;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
    }
    @media (max-height: 500px) {
      .rd-launch-btn {
        left: calc(12px + env(safe-area-inset-left, 0px));
        top: calc(139px + env(safe-area-inset-top, 0px));
        height: 28px;
        padding: 0 9px;
        border-radius: 9px;
        font-size: 0.67rem;
      }
    }
    body.azubi-clean-hud .rd-launch-btn {
      opacity: 0.08 !important;
      pointer-events: none !important;
    }

    .rd-backdrop {
      position: fixed; inset: 0; z-index: 9710;
      background: rgba(2, 6, 23, 0.78);
      backdrop-filter: blur(8px);
      display: flex; align-items: center; justify-content: center;
      padding: 12px;
      pointer-events: auto !important;
      user-select: none; -webkit-user-select: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .rd-backdrop * { box-sizing: border-box; }
    .rd-card {
      width: min(520px, 96vw);
      max-height: 89dvh;
      overflow-y: auto;
      background: linear-gradient(155deg, #0b1220 0%, #17233f 100%);
      border: 1.5px solid rgba(192, 132, 252, 0.48);
      border-radius: 18px;
      padding: 14px 16px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.78);
    }
    .rd-head {
      display: flex; justify-content: space-between; align-items: center; gap: 8px;
      padding-bottom: 9px; margin-bottom: 10px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.22);
    }
    .rd-item {
      display: flex; justify-content: space-between; align-items: center; gap: 10px;
      background: rgba(15, 23, 42, 0.85);
      border: 1px solid rgba(148, 163, 184, 0.24);
      border-radius: 12px; padding: 9px 11px; margin-bottom: 8px;
    }
    .rd-item.owned {
      border-color: rgba(74, 222, 128, 0.5);
      background: rgba(20, 83, 45, 0.22);
    }
    .rd-buy-btn {
      border: none; border-radius: 9px; padding: 7px 12px;
      font-weight: 800; font-size: 0.76rem; white-space: nowrap;
      cursor: pointer; touch-action: manipulation;
    }
    .rd-buy-btn:disabled { opacity: 0.55; cursor: default; }
    .rd-rgb-row {
      display: flex; align-items: center; justify-content: space-between; gap: 6px;
      background: rgba(2, 6, 23, 0.55);
      border: 1px solid rgba(148, 163, 184, 0.22);
      border-radius: 11px; padding: 8px 10px; margin-bottom: 10px;
    }
    .rd-swatch {
      border: 2px solid transparent; border-radius: 999px;
      padding: 4px 9px; font-size: 0.7rem; font-weight: 800;
      color: #020617; cursor: pointer;
    }
    .rd-swatch.on { border-color: #ffffff; box-shadow: 0 0 12px currentColor; }
  `;
  document.head.appendChild(s);
}

function closeDecorModal() {
  if (activeDecorModal) {
    activeDecorModal.remove();
    activeDecorModal = null;
  }
}

export function attachRoomLifestyle(scene, renderer = null, { preset = 'interior', showLaunchButton = false } = {}) {
  if (!scene || preset !== 'interior') return { dispose() {} };

  injectDecorStyles();
  ensureLifestyleState();

  let disposed = false;
  let rafId = null;
  let lastNow = performance.now();

  const geos = [];
  const mats = [];
  const texs = [];
  const fans = [];

  const gTrack = (g) => { geos.push(g); return g; };
  const mTrack = (opts) => { const m = new THREE.MeshStandardMaterial(opts); mats.push(m); return m; };
  const bTrack = (opts) => { const m = new THREE.MeshBasicMaterial(opts); mats.push(m); return m; };
  const canvasTex = (w, h, draw) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    texs.push(t);
    return t;
  };
  const put = (geo, mat, x, y, z, parent, rot = null) => {
    const m = new THREE.Mesh(gTrack(geo), mat);
    m.position.set(x, y, z);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(m);
    return m;
  };

  const root = new THREE.Group();
  root.name = 'azubi-studio-lifestyle-3d';
  scene.add(root);

  // Matches ApartmentModule desk transform: pos (2.75, 0, -1.15), ry = -PI/2
  const deskSpace = new THREE.Group();
  deskSpace.position.set(2.75, 0, -1.15);
  deskSpace.rotation.y = -Math.PI / 2;
  root.add(deskSpace);

  /* ---------------- 1. RGB Desk LED Backlight Strip ---------------- */
  const rgbGroup = new THREE.Group();
  deskSpace.add(rgbGroup);

  const rgbStripMat = mTrack({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 2.2 });
  put(new THREE.BoxGeometry(1.56, 0.024, 0.024), rgbStripMat, 0.05, 0.77, -0.44, rgbGroup);
  put(new THREE.BoxGeometry(0.024, 0.024, 0.62), rgbStripMat, -0.73, 0.77, -0.14, rgbGroup);

  const rgbLight = new THREE.PointLight('#0ea5e9', 1.35, 3.8, 1.8);
  rgbLight.position.set(0.05, 1.05, -0.32);
  rgbGroup.add(rgbLight);

  /* ---------------- 2. Tempered-Glass RGB Gaming/Dev PC Tower ---------------- */
  const pcGroup = new THREE.Group();
  pcGroup.position.set(-0.78, 0.76, -0.06);
  deskSpace.add(pcGroup);

  const mCase = mTrack({ color: '#0f172a', roughness: 0.35, metalness: 0.6 });
  const mGlass = mTrack({ color: '#93c5fd', transparent: true, opacity: 0.24, roughness: 0.08, metalness: 0.3 });
  const mFanBlade = mTrack({ color: '#e2e8f0', emissive: '#38bdf8', emissiveIntensity: 1.3 });

  // Mid-tower chassis + side glass pane
  put(new RoundedBoxGeometry(0.22, 0.44, 0.42, 2, 0.012), mCase, 0, 0.22, 0, pcGroup);
  put(new THREE.PlaneGeometry(0.36, 0.38), mGlass, 0.112, 0.22, 0, pcGroup, [0, Math.PI / 2, 0]);
  // Internal glowing GPU bar
  put(new THREE.BoxGeometry(0.14, 0.025, 0.25), rgbStripMat, 0.02, 0.18, 0.02, pcGroup);

  // 3 Front Spinning RGB Intake Fans
  [0.11, 0.22, 0.33].forEach((fy) => {
    const ring = put(new THREE.TorusGeometry(0.044, 0.008, 8, 18), rgbStripMat, 0, fy, 0.212, pcGroup);
    const hub = new THREE.Group();
    hub.position.set(0, fy, 0.21);
    put(new THREE.BoxGeometry(0.072, 0.014, 0.006), mFanBlade, 0, 0, 0, hub);
    put(new THREE.BoxGeometry(0.014, 0.072, 0.006), mFanBlade, 0, 0, 0, hub);
    pcGroup.add(hub);
    fans.push({ hub, ring });
  });

  /* ---------------- 3. Studio Monitor Speakers & Berlin Wall Art ---------------- */
  const audioArtGroup = new THREE.Group();
  root.add(audioArtGroup);

  const deskAudio = new THREE.Group();
  deskAudio.position.set(2.75, 0, -1.15);
  deskAudio.rotation.y = -Math.PI / 2;
  audioArtGroup.add(deskAudio);

  const mSpk = mTrack({ color: '#18181b', roughness: 0.48, metalness: 0.25 });
  const mKevlar = mTrack({ color: '#eab308', roughness: 0.42, metalness: 0.2 });
  const mTweeter = mTrack({ color: '#94a3b8', roughness: 0.3, metalness: 0.7 });

  [-0.58, 0.56].forEach((sx) => {
    const sg = new THREE.Group();
    sg.position.set(sx, 0.76, -0.32);
    sg.rotation.y = sx < 0 ? 0.22 : -0.22;
    put(new RoundedBoxGeometry(0.15, 0.24, 0.17, 2, 0.012), mSpk, 0, 0.12, 0, sg);
    put(new THREE.CylinderGeometry(0.046, 0.036, 0.014, 16), mKevlar, 0, 0.085, 0.084, sg, [Math.PI / 2, 0, 0]);
    put(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 12), mTweeter, 0, 0.178, 0.084, sg, [Math.PI / 2, 0, 0]);
    deskAudio.add(sg);
  });

  // Framed Berlin Fernsehturm Skyline Art on North Wall (z ≈ -3.35)
  const mFrame = mTrack({ color: '#1e293b', roughness: 0.4, metalness: 0.5 });
  const berlinTex = canvasTex(320, 224, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#0f172a');
    sky.addColorStop(0.55, '#1d4ed8');
    sky.addColorStop(1, '#f97316');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);

    // Fernsehturm (Berlin TV Tower) silhouette
    g.fillStyle = '#0b1120';
    g.fillRect(156, 30, 8, 150);
    g.beginPath();
    g.arc(160, 78, 18, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#38bdf8';
    g.fillRect(145, 76, 30, 4);

    // City skyline blocks
    g.fillStyle = '#090e1a';
    const heights = [44, 62, 38, 72, 48, 56, 40, 68, 52];
    heights.forEach((bh, i) => g.fillRect(i * 36, h - bh, 34, bh));

    g.fillStyle = '#f8fafc';
    g.font = 'bold 24px sans-serif';
    g.textAlign = 'center';
    g.fillText('BERLIN · MEIN WEG', w / 2, h - 14);
  });
  put(new THREE.BoxGeometry(0.92, 0.66, 0.03), mFrame, -0.55, 1.72, -3.38, audioArtGroup);
  put(new THREE.PlaneGeometry(0.84, 0.58), bTrack({ map: berlinTex }), -0.55, 1.72, -3.362, audioArtGroup);

  // Framed Minimalist Developer Poster on West Wall (x ≈ -3.36)
  const devTex = canvasTex(256, 320, (g, w, h) => {
    g.fillStyle = '#0b1120';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#38bdf8';
    g.lineWidth = 8;
    g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#4ade80';
    g.font = 'bold 26px monospace';
    g.textAlign = 'center';
    g.fillText('while(alive) {', w / 2, 76);
    g.fillStyle = '#38bdf8';
    g.fillText('  learn();', w / 2, 128);
    g.fillStyle = '#facc15';
    g.fillText('  code();', w / 2, 174);
    g.fillStyle = '#c084fc';
    g.fillText('  succeed();', w / 2, 220);
    g.fillStyle = '#4ade80';
    g.fillText('}', w / 2, 272);
  });
  put(new THREE.BoxGeometry(0.03, 0.78, 0.62), mFrame, -3.38, 1.66, 0.6, audioArtGroup);
  put(new THREE.PlaneGeometry(0.54, 0.7), bTrack({ map: devTex }), -3.362, 1.66, 0.6, audioArtGroup, [0, Math.PI / 2, 0]);

  /* ---------------- 4. Cozy Modern Rug & Warm Ambient Floor Lamp ---------------- */
  const cozyGroup = new THREE.Group();
  root.add(cozyGroup);

  const rugTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#1e293b';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#38bdf8';
    g.lineWidth = 8;
    g.strokeRect(14, 14, w - 28, h - 28);
    g.strokeStyle = 'rgba(248, 250, 252, 0.18)';
    g.lineWidth = 4;
    for (let i = -w; i < w * 2; i += 32) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + w, h);
      g.stroke();
    }
  });
  put(
    new THREE.PlaneGeometry(2.15, 1.65),
    mTrack({ map: rugTex, roughness: 0.94 }),
    0.15, 0.014, 0.25, cozyGroup, [-Math.PI / 2, 0, 0]
  );

  // Tall Warm Scandinavian Standing Lamp tucked cleanly in NW corner (-2.95, -2.95)
  const lampGroup = new THREE.Group();
  lampGroup.position.set(-2.95, 0, -2.95);
  cozyGroup.add(lampGroup);

  const mBrass = mTrack({ color: '#b48a3c', roughness: 0.3, metalness: 0.78 });
  const mShade = mTrack({ color: '#fef3c7', emissive: '#f59e0b', emissiveIntensity: 0.9, roughness: 0.8 });
  put(new THREE.CylinderGeometry(0.18, 0.2, 0.03, 18), mBrass, 0, 0.015, 0, lampGroup);
  put(new THREE.CylinderGeometry(0.018, 0.022, 1.56, 10), mBrass, 0, 0.79, 0, lampGroup);
  put(new THREE.CylinderGeometry(0.14, 0.21, 0.28, 18, 1, true), mShade, 0, 1.62, 0, lampGroup);

  const warmLampLight = new THREE.PointLight('#fbbf24', 1.25, 5.8, 1.6);
  warmLampLight.position.set(0, 1.58, 0);
  lampGroup.add(warmLampLight);

  /* ---------------- Sync Visibility & RGB Theme ---------------- */

  const sync3D = () => {
    const meta = ensureLifestyleState();
    const theme = RGB_THEMES.find((t) => t.id === meta.rgbTheme) || RGB_THEMES[0];

    rgbGroup.visible = hasDecor('rgb_desk');
    pcGroup.visible = hasDecor('gaming_pc');
    audioArtGroup.visible = hasDecor('studio_audio');
    cozyGroup.visible = hasDecor('cozy_studio');

    rgbStripMat.color.set(theme.hex);
    rgbStripMat.emissive.set(theme.hex);
    mFanBlade.emissive.set(theme.hex);
    rgbLight.color.set(theme.light);
  };

  /* ---------------- Studio Decorator Modal ---------------- */

  const openDecorModal = () => {
    closeDecorModal();

    const backdrop = document.createElement('div');
    backdrop.className = 'rd-backdrop';
    backdrop.addEventListener('pointerdown', (e) => e.stopPropagation());
    backdrop.addEventListener('pointermove', (e) => e.stopPropagation());
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeDecorModal();
    });

    const card = document.createElement('div');
    card.className = 'rd-card';
    card.dir = 'rtl';
    backdrop.appendChild(card);
    document.body.appendChild(backdrop);
    activeDecorModal = backdrop;

    const render = () => {
      const meta = ensureLifestyleState();
      const money = Number(gameState.state.player?.money || 0);
      const moneyStr = money.toFixed(2).replace('.00', '');
      const ownedCount = STUDIO_DECOR_CATALOG.filter((d) => hasDecor(d.id)).length;
      const decorRelief = getDecorRecoveryBonus(meta.roomDecor);
      const hasAnyRgb = hasDecor('rgb_desk') || hasDecor('gaming_pc');

      const rgbPickerHtml = hasAnyRgb
        ? `
          <div class="rd-rgb-row">
            <span style="font-size:0.74rem; font-weight:800; color:#e2e8f0;">🎨 لون إضاءة الـ RGB:</span>
            <div style="display:flex; gap:5px; flex-wrap:wrap;">
              ${RGB_THEMES.map(
                (t) => `
                  <button type="button" class="rd-swatch ${meta.rgbTheme === t.id ? 'on' : ''}"
                    data-rgb="${t.id}" style="background:${t.hex}; color:#020617;">
                    ${t.nameAr}
                  </button>
                `
              ).join('')}
            </div>
          </div>
        `
        : '';

      const itemsHtml = STUDIO_DECOR_CATALOG.map((d) => {
        const owned = hasDecor(d.id);
        const canAfford = money >= d.price;
        return `
          <div class="rd-item ${owned ? 'owned' : ''}">
            <div>
              <div style="font-size:0.83rem; font-weight:800;">${d.icon} ${d.nameAr}</div>
              <div style="font-size:0.71rem; color:#94a3b8; margin-top:2px; line-height:1.4;">${d.descAr}</div>
            </div>
            <button type="button" class="rd-buy-btn" data-buydecor="${d.id}" ${owned ? 'disabled' : ''} style="
              background:${owned ? '#14532d' : canAfford ? 'linear-gradient(135deg,#c084fc,#9333ea)' : '#334155'};
              color:${owned ? '#86efac' : '#fff'};
            ">
              ${owned ? '✓ مُركَّب' : `${d.price} €`}
            </button>
          </div>
        `;
      }).join('');

      card.innerHTML = `
        <div class="rd-head">
          <div>
            <strong style="font-size:0.94rem; color:#e9d5ff;">🛋️ تحويل غرفتك لاستوديو IT (${ownedCount}/${STUDIO_DECOR_CATALOG.length})</strong>
            <div style="font-size:0.71rem; color:#94a3b8; margin-top:2px;">كل قطعة تشتريها بتنزل بغرفتك فوراً · راحة ذهنية يومية: <strong style="color:#38bdf8;">-${decorRelief}/${DECOR_DAILY_RELIEF_CAP}</strong> · رصيدك: <strong style="color:#4ade80;">${moneyStr} €</strong></div>
          </div>
          <button type="button" id="rd-close" style="background:rgba(239,68,68,0.24); color:#fecaca; border:1px solid rgba(239,68,68,0.48); border-radius:8px; padding:4px 10px; font-weight:800; cursor:pointer;">✕</button>
        </div>
        ${rgbPickerHtml}
        ${itemsHtml}
      `;

      card.querySelector('#rd-close')?.addEventListener('click', closeDecorModal);

      card.querySelectorAll('[data-rgb]').forEach((btn) => {
        btn.addEventListener('click', () => {
          ensureLifestyleState().rgbTheme = btn.dataset.rgb;
          sync3D();
          render();
        });
      });

      card.querySelectorAll('[data-buydecor]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = STUDIO_DECOR_CATALOG.find((x) => x.id === btn.dataset.buydecor);
          if (!item || hasDecor(item.id)) return;
          const p = gameState.state.player;
          if ((p.money || 0) < item.price) {
            eventBus.emit('ui:toast', `💸 تحتاج ${item.price} € لشراء ${item.nameAr}`);
            return;
          }
          p.money = Math.round(((p.money || 0) - item.price) * 100) / 100;
          ensureLifestyleState().roomDecor.push(item.id);
          ausbildungSystem.addTransaction(`🛋️ ديكور الغرفة: ${item.nameAr}`, -item.price);

          if (p.needs) {
            p.needs.mood = Math.min(100, (p.needs.mood ?? 75) + 12);
            p.needs.focus = Math.min(100, (p.needs.focus ?? 70) + 8);
          }
          if (item.id === 'gaming_pc') {
            const c = ausbildungSystem.ensure();
            c.xp += 15;
            gameState.state.meta.ausbildungXp = c.xp;
          }

          sync3D();
          eventBus.emit('hud:refresh');
          eventBus.emit('ui:toast', `✨ تم تركيب ${item.icon} ${item.nameAr} في غرفتك!`);
          render();
        });
      });
    };

    render();
  };

  /* ---------------- Launch Button (Optional) & Event Hook ---------------- */

  let launchBtn = null;
  if (showLaunchButton) {
    const hostParent = renderer?.domElement?.parentElement?.parentElement || document.body;
    launchBtn = document.createElement('button');
    launchBtn.type = 'button';
    launchBtn.className = 'rd-launch-btn';
    launchBtn.dir = 'rtl';
    launchBtn.textContent = '🛋️ ديكور الاستوديو';
    launchBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    launchBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openDecorModal();
    });
    hostParent.appendChild(launchBtn);
  }

  const unsubOpen = eventBus.on('roomDecor:open', openDecorModal);
  const unsub = eventBus.on('hud:refresh', sync3D);
  sync3D();

  const tick = (now) => {
    if (disposed) return;
    if (document.hidden) {
      rafId = null;
      lastNow = now;
      return;
    }
    rafId = requestAnimationFrame(tick);
    if (isFullScreenUIOverlayOpen()) {
      lastNow = now;
      return;
    }
    const dt = Math.min((now - lastNow) / 1000, 0.05);
    lastNow = now;

    if (pcGroup.visible) {
      for (let i = 0; i < fans.length; i++) {
        fans[i].hub.rotation.z -= dt * (9.5 + i * 0.8);
      }
    }
    if (rgbGroup.visible) {
      rgbLight.intensity = 1.2 + Math.sin(now * 0.0025) * 0.18;
    }
  };

  const onVisibilityChange = () => {
    if (disposed) return;
    if (document.hidden) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    } else if (!rafId) {
      lastNow = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  if (!document.hidden) rafId = requestAnimationFrame(tick);

  return {
    sync3D,
    openDecorModal,
    dispose() {
      if (disposed) return;
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      unsubOpen?.();
      unsub?.();
      closeDecorModal();
      launchBtn?.remove();
      root.parent?.remove(root);
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    }
  };
}
