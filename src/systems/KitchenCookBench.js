import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { ausbildungSystem } from './AusbildungSystem.js';
import { getFridgeMeals, addFridgeMeals } from './LifeEconomyModule.js';
import { getSharedAudioContext, resumeSharedAudioContext } from './AudioAndPhone.js';

/* ============================================================================
 * KitchenCookBench.js
 * Tactile Interactive German WG Stove Cooking Mini-Game:
 *  - Pick a dish (Pasta Pesto, Käse-Omelett, Hähnchen-Pfanne) using 1 fridge meal
 *  - Turn on the electric stove -> procedural sizzle sound + rising steam
 *  - Flip/stir to keep heat steady and lift the pan right in the Golden Zone!
 *  - Perfect timing = Chef Meal (+55 Hunger, +20 Energy, +14 Mood, +10 XP)
 * Zero edits to ApartmentModule.js or BedroomScene.js.
 * ============================================================================ */

let activeCookEl = null;

const RECIPES = [
  { id: 'pasta',  icon: '🍝', nameAr: 'باستا بيستو ألمانية',   speed: 24, sweetMin: 64, sweetMax: 84 },
  { id: 'omelet', icon: '🍳', nameAr: 'أومليت بالجبنة والأعشاب', speed: 29, sweetMin: 68, sweetMax: 85 },
  { id: 'pfanne', icon: '🥘', nameAr: 'مقلاة دجاج وخضار (Pfanne)', speed: 33, sweetMin: 70, sweetMax: 86 }
];

function injectCookStyles() {
  if (document.getElementById('azubi-cookbench-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-cookbench-styles';
  s.textContent = `
    .kc-btn {
      position: fixed;
      left: calc(14px + env(safe-area-inset-left, 0px));
      top: 198px;
      z-index: 44;
      height: 34px;
      padding: 0 11px;
      border-radius: 11px;
      border: 1px solid rgba(251, 146, 60, 0.58);
      background: rgba(15, 23, 42, 0.84);
      backdrop-filter: blur(8px);
      color: #ffedd5;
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
      white-space: nowrap;
    }
    @media (max-height: 500px) {
      .kc-btn {
        left: calc(12px + env(safe-area-inset-left, 0px));
        top: calc(172px + env(safe-area-inset-top, 0px));
        height: 28px;
        padding: 0 9px;
        border-radius: 9px;
        font-size: 0.67rem;
      }
    }
    body.azubi-clean-hud .kc-btn {
      opacity: 0.08 !important;
      pointer-events: none !important;
    }

    .kc-backdrop {
      position: fixed; inset: 0; z-index: 9735;
      background: rgba(2, 6, 23, 0.86);
      backdrop-filter: blur(9px);
      display: flex; align-items: center; justify-content: center;
      padding: 12px;
      pointer-events: auto !important;
      user-select: none; -webkit-user-select: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .kc-backdrop * { box-sizing: border-box; }
    .kc-card {
      width: min(480px, 96vw);
      background: linear-gradient(155deg, #0b1120 0%, #1c1917 100%);
      border: 1.5px solid rgba(251, 146, 60, 0.52);
      border-radius: 18px;
      padding: 14px 16px;
      box-shadow: 0 26px 66px rgba(0, 0, 0, 0.84);
    }
    .kc-recipes {
      display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px;
      margin-bottom: 10px;
    }
    .kc-rec {
      background: rgba(15, 23, 42, 0.82);
      border: 1.5px solid #334155;
      border-radius: 11px; padding: 7px 5px;
      color: #e2e8f0; text-align: center;
      font-size: 0.69rem; font-weight: 800;
      cursor: pointer; touch-action: manipulation;
    }
    .kc-rec.on {
      border-color: #fb923c;
      background: rgba(154, 52, 18, 0.32);
      color: #ffedd5;
    }

    /* Interactive Frying Pan Visual */
    .kc-stove {
      position: relative;
      height: 158px;
      background: radial-gradient(circle at 50% 58%, #292524 0%, #0c0a09 75%);
      border: 2px solid #44403c;
      border-radius: 14px;
      display: flex; align-items: center; justify-content: center;
      overflow: hidden;
      margin-bottom: 10px;
    }
    .kc-burner {
      width: 124px; height: 124px; border-radius: 50%;
      background: radial-gradient(circle, #1c1917 30%, #44403c 68%, #1c1917 100%);
      border: 3px solid #57534e;
      display: flex; align-items: center; justify-content: center;
      transition: box-shadow 0.25s ease, border-color 0.25s ease;
    }
    .kc-burner.hot {
      border-color: #f97316;
      box-shadow: 0 0 32px rgba(249, 115, 22, 0.72), inset 0 0 24px rgba(239, 68, 68, 0.55);
    }
    .kc-pan {
      width: 96px; height: 96px; border-radius: 50%;
      background: radial-gradient(circle at 38% 35%, #334155 0%, #0f172a 78%);
      border: 4px solid #64748b;
      display: flex; align-items: center; justify-content: center;
      font-size: 2.3rem;
      position: relative;
      transition: transform 0.14s ease;
    }
    .kc-pan.flip { transform: scale(1.12) rotate(-14deg); }
    .kc-steam {
      position: absolute; top: 12px; left: 50%; transform: translateX(-50%);
      font-size: 1.25rem; opacity: 0; pointer-events: none;
    }
    .kc-stove.cooking .kc-steam {
      animation: kcSteam 1.1s ease-out infinite;
    }
    @keyframes kcSteam {
      0%   { opacity: 0; transform: translate(-50%, 16px) scale(0.7); }
      45%  { opacity: 0.85; }
      100% { opacity: 0; transform: translate(-50%, -26px) scale(1.35); }
    }

    /* Doneness Progress Bar with Golden Sweet Spot */
    .kc-bar-wrap {
      position: relative;
      height: 22px;
      background: #0f172a;
      border: 1.5px solid #475569;
      border-radius: 999px;
      overflow: hidden;
      margin-bottom: 10px;
    }
    .kc-sweet {
      position: absolute; top: 0; bottom: 0;
      background: rgba(34, 197, 94, 0.34);
      border-left: 2px solid #4ade80;
      border-right: 2px solid #4ade80;
      z-index: 2;
    }
    .kc-burn {
      position: absolute; top: 0; bottom: 0; right: 0;
      background: rgba(239, 68, 68, 0.28);
      z-index: 1;
    }
    .kc-fill {
      position: absolute; top: 0; bottom: 0; left: 0;
      width: 0%;
      background: linear-gradient(90deg, #38bdf8, #fbbf24, #f97316);
      z-index: 3;
      transition: width 0.04s linear;
    }

    .kc-actions { display: flex; gap: 8px; }
    .kc-act-btn {
      flex: 1; border: none; border-radius: 11px;
      padding: 10px 12px; font-weight: 900; font-size: 0.82rem;
      cursor: pointer; touch-action: manipulation;
    }
    .kc-act-btn:disabled { opacity: 0.45; cursor: default; }
  `;
  document.head.appendChild(s);
}

export function closeKitchenCookModal() {
  if (activeCookEl) {
    activeCookEl._cleanup?.();
    activeCookEl.remove();
    activeCookEl = null;
  }
}

export function openKitchenCookModal() {
  closeKitchenCookModal();
  injectCookStyles();
  ausbildungSystem.ensure();

  let selectedIdx = 0;
  let cooking = false;
  let finished = false;
  let progress = 0; // 0..100
  let rafId = null;
  let lastNow = 0;
  let resultMsg = '';

  let audioCtx = null;
  let sizzleSrc = null;
  let sizzleGain = null;

  const stopSizzle = () => {
    if (sizzleSrc) {
      try { sizzleSrc.stop(); } catch { /* ignore */ }
      try { sizzleSrc.disconnect(); } catch { /* ignore */ }
      sizzleSrc = null;
    }
    if (sizzleGain) {
      try { sizzleGain.disconnect(); } catch { /* ignore */ }
      sizzleGain = null;
    }
    audioCtx = null;
  };

  const startSizzle = () => {
    try {
      audioCtx = resumeSharedAudioContext?.() || getSharedAudioContext?.();
      if (!audioCtx) return;
      const len = Math.floor(audioCtx.sampleRate * 2);
      const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.25;

      sizzleSrc = audioCtx.createBufferSource();
      sizzleSrc.buffer = buf;
      sizzleSrc.loop = true;

      const hp = audioCtx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2600;

      sizzleGain = audioCtx.createGain();
      sizzleGain.gain.value = 0.08;

      sizzleSrc.connect(hp).connect(sizzleGain).connect(audioCtx.destination);
      sizzleSrc.start();
    } catch {
      // Ignore audio errors
    }
  };

  const playChime = (ok) => {
    try {
      const c = resumeSharedAudioContext?.() || getSharedAudioContext?.();
      if (!c) return;
      const now = c.currentTime;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = ok ? 'triangle' : 'sawtooth';
      o.frequency.setValueAtTime(ok ? 660 : 200, now);
      o.frequency.exponentialRampToValueAtTime(ok ? 1046 : 130, now + 0.2);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      o.connect(g).connect(c.destination);
      o.start(now);
      o.stop(now + 0.24);
    } catch {
      // Ignore
    }
  };

  const backdrop = document.createElement('div');
  backdrop.className = 'kc-backdrop';
  backdrop._cleanup = () => {
    if (rafId) cancelAnimationFrame(rafId);
    stopSizzle();
  };
  backdrop.addEventListener('pointerdown', (e) => e.stopPropagation());
  backdrop.addEventListener('pointermove', (e) => e.stopPropagation());
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop && !cooking) closeKitchenCookModal();
  });

  const card = document.createElement('div');
  card.className = 'kc-card';
  card.dir = 'rtl';
  backdrop.appendChild(card);
  document.body.appendChild(backdrop);
  activeCookEl = backdrop;

  const finishDish = (burnt = false) => {
    cooking = false;
    finished = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    stopSizzle();

    const rec = RECIPES[selectedIdx];
    const p = gameState.state.player;
    const needs = p.needs || {};
    const c = ausbildungSystem.ensure();

    if (burnt || progress >= 98) {
      playChime(false);
      needs.mood = Math.max(0, (needs.mood ?? 75) - 6);
      resultMsg = '🔥 احترقت الوجبة! راحت وجبة من الثلاجة — انتبه للتوقيت بالمرة الجاية.';
    } else if (progress >= rec.sweetMin && progress <= rec.sweetMax) {
      playChime(true);
      needs.hunger = Math.min(100, (needs.hunger ?? 70) + 55);
      needs.energy = Math.min(100, (needs.energy ?? 75) + 20);
      needs.mood = Math.min(100, (needs.mood ?? 75) + 14);
      needs.stress = Math.max(0, (needs.stress ?? 15) - 8);
      c.xp += 10;
      if (gameState.state.meta) gameState.state.meta.ausbildungXp = c.xp;
      resultMsg = `👨‍🍳 وجبة شيف ممتازة! (+55 شبع · +20 طاقة · +14 مزاج · +10 XP)`;
    } else if (progress < rec.sweetMin) {
      playChime(true);
      needs.hunger = Math.min(100, (needs.hunger ?? 70) + 28);
      needs.energy = Math.min(100, (needs.energy ?? 75) + 8);
      resultMsg = '🍽️ استوت نص استواء — مقبولة (+28 شبع · +8 طاقة).';
    } else {
      playChime(true);
      needs.hunger = Math.min(100, (needs.hunger ?? 70) + 34);
      needs.energy = Math.min(100, (needs.energy ?? 75) + 10);
      resultMsg = '🍳 تحمّصت شوي زيادة بس طيبة (+34 شبع · +10 طاقة).';
    }

    timeSystem.advanceMinutes(18);
    eventBus.emit('hud:refresh');
    eventBus.emit('ui:toast', resultMsg);
    render();
  };

  const loop = (now) => {
    if (!cooking) return;
    rafId = requestAnimationFrame(loop);
    const dt = Math.min((now - lastNow) / 1000, 0.05);
    lastNow = now;

    const rec = RECIPES[selectedIdx];
    progress = Math.min(100, progress + rec.speed * dt);

    const fillEl = card.querySelector('#kc-fill');
    if (fillEl) fillEl.style.width = `${progress.toFixed(1)}%`;

    if (progress >= 100) {
      finishDish(true);
    }
  };

  const render = () => {
    const rec = RECIPES[selectedIdx];
    const meals = getFridgeMeals();
    const burnWidth = Math.max(6, 100 - rec.sweetMax);

    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; padding-bottom:8px; border-bottom:1px solid rgba(148,163,184,0.22);">
        <div>
          <strong style="font-size:0.94rem; color:#fdba74;">🍳 مطبخ الغاز التفاعلي (WG Küche)</strong>
          <div style="font-size:0.7rem; color:#94a3b8;">وجبات الثلاجة المتاحة: <strong style="color:${meals > 0 ? '#4ade80' : '#f87171'};">${meals} 🥘</strong></div>
        </div>
        <button type="button" id="kc-close" style="background:rgba(239,68,68,0.24); color:#fecaca; border:1px solid rgba(239,68,68,0.48); border-radius:8px; padding:4px 10px; font-weight:800; cursor:pointer;">✕</button>
      </div>

      <div class="kc-recipes">
        ${RECIPES.map(
          (r, i) => `
          <button type="button" class="kc-rec ${i === selectedIdx ? 'on' : ''}" data-rec="${i}" ${cooking ? 'disabled' : ''}>
            <div style="font-size:1.25rem;">${r.icon}</div>
            <div style="margin-top:2px;">${r.nameAr}</div>
          </button>
        `
        ).join('')}
      </div>

      <div class="kc-stove ${cooking ? 'cooking' : ''}">
        <div class="kc-steam">💨 ♨️ 💨</div>
        <div class="kc-burner ${cooking ? 'hot' : ''}">
          <div class="kc-pan" id="kc-pan">${rec.icon}</div>
        </div>
      </div>

      <div style="font-size:0.7rem; color:#cbd5e1; margin-bottom:4px; display:flex; justify-content:space-between;">
        <span>مؤشر النضج — ارفع المقلاة عند <strong style="color:#4ade80;">المنطقة الخضراء</strong>!</span>
        <span style="color:#f87171;">🔥 احتراق</span>
      </div>
      <div class="kc-bar-wrap" dir="ltr">
        <div class="kc-sweet" style="left:${rec.sweetMin}%; width:${rec.sweetMax - rec.sweetMin}%;"></div>
        <div class="kc-burn" style="width:${burnWidth}%;"></div>
        <div class="kc-fill" id="kc-fill" style="width:${progress.toFixed(1)}%;"></div>
      </div>

      <div class="kc-actions">
        ${
          !cooking && !finished
            ? `<button type="button" class="kc-act-btn" id="kc-start" ${meals <= 0 ? 'disabled' : ''} style="background:linear-gradient(135deg,#f97316,#ea580c); color:#fff;">
                ${meals > 0 ? '🔥 تشغيل الغاز وبدء الطبخ (1 وجبة)' : '🧊 الثلاجة فاضية — تسوّق من EDEKA'}
              </button>`
            : cooking
              ? `<button type="button" class="kc-act-btn" id="kc-flip" style="background:#1e293b; border:1px solid #64748b; color:#f8fafc;">🥄 تقليب المقلاة</button>
                 <button type="button" class="kc-act-btn" id="kc-serve" style="background:linear-gradient(135deg,#4ade80,#16a34a); color:#022c22;">🍽️ رفع وتقديم الآن!</button>`
              : `<button type="button" class="kc-act-btn" id="kc-again" style="background:linear-gradient(135deg,#38bdf8,#0284c7); color:#020617;">✅ تمام (إغلاق)</button>`
        }
      </div>

      ${resultMsg ? `<div style="margin-top:9px; text-align:center; font-size:0.77rem; font-weight:800; color:#fde047;">${resultMsg}</div>` : ''}
    `;

    card.querySelector('#kc-close')?.addEventListener('click', closeKitchenCookModal);
    card.querySelector('#kc-again')?.addEventListener('click', closeKitchenCookModal);

    card.querySelectorAll('[data-rec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (cooking) return;
        selectedIdx = Number(btn.dataset.rec);
        finished = false;
        progress = 0;
        resultMsg = '';
        render();
      });
    });

    card.querySelector('#kc-start')?.addEventListener('click', () => {
      if (getFridgeMeals() <= 0 || cooking) return;
      addFridgeMeals(-1);
      cooking = true;
      finished = false;
      progress = 0;
      resultMsg = '';
      startSizzle();
      render();
      lastNow = performance.now();
      rafId = requestAnimationFrame(loop);
    });

    card.querySelector('#kc-flip')?.addEventListener('click', () => {
      if (!cooking) return;
      const pan = card.querySelector('#kc-pan');
      pan?.classList.add('flip');
      setTimeout(() => pan?.classList.remove('flip'), 150);
      progress = Math.max(0, progress - 6);
    });

    card.querySelector('#kc-serve')?.addEventListener('click', () => {
      if (!cooking) return;
      finishDish(false);
    });
  };

  render();
}

export function attachKitchenCookHUD(scene, renderer = null, { preset = 'interior' } = {}) {
  if (!scene || preset !== 'interior') return { dispose() {} };

  injectCookStyles();
  const hostParent = renderer?.domElement?.parentElement?.parentElement || document.body;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'kc-btn';
  btn.dir = 'rtl';
  btn.textContent = '🍳 طبخ عالغاز';
  btn.addEventListener('pointerdown', (e) => e.stopPropagation());
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    openKitchenCookModal();
  });
  hostParent.appendChild(btn);

  return {
    dispose() {
      closeKitchenCookModal();
      btn.remove();
    }
  };
}
