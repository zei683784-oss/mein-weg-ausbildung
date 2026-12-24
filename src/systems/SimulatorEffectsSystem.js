import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { ausbildungSystem } from './AusbildungSystem.js';

/* ============================================================================
 * SimulatorEffectsSystem.js
 * Tactile Simulator Feedback & Progression Polish (Zero edits to scenes):
 *  1. Floating Delta Popups (+75 €, -13 €, +35 XP, +5% ثقة) whenever player
 *     stats change across ANY system in the game!
 *  2. Cinematic Promotion / Rank-Up Banner when reaching a new Ausbildung rank
 *  3. German End-of-Day Report ("Tagesbericht") on new day or on-demand tap
 * ============================================================================ */

let activeSummaryEl = null;

function injectFxStyles() {
  if (document.getElementById('azubi-simfx-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-simfx-styles';
  s.textContent = `
    .sfx-layer {
      position: fixed; inset: 0; z-index: 9850;
      pointer-events: none; overflow: hidden;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    }
    .sfx-float {
      position: absolute;
      left: 50%;
      top: 44%;
      transform: translate(-50%, 0);
      font-size: 1.05rem;
      font-weight: 900;
      padding: 4px 12px;
      border-radius: 999px;
      background: rgba(2, 6, 23, 0.78);
      border: 1px solid currentColor;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.48);
      white-space: nowrap;
      animation: sfxFloatUp 1.35s cubic-bezier(0.2, 0.85, 0.25, 1) forwards;
    }
    @keyframes sfxFloatUp {
      0%   { opacity: 0; transform: translate(-50%, 14px) scale(0.84); }
      18%  { opacity: 1; transform: translate(-50%, -6px) scale(1.06); }
      78%  { opacity: 1; transform: translate(-50%, -44px) scale(1); }
      100% { opacity: 0; transform: translate(-50%, -68px) scale(0.95); }
    }

    .sfx-promo {
      position: fixed;
      top: 22%; left: 50%; transform: translateX(-50%);
      z-index: 9860;
      background: linear-gradient(135deg, rgba(15, 23, 42, 0.96), rgba(30, 58, 138, 0.96));
      border: 2px solid #facc15;
      border-radius: 18px;
      padding: 14px 24px;
      text-align: center;
      color: #f8fafc;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.78), 0 0 28px rgba(250, 204, 21, 0.45);
      pointer-events: none;
      animation: sfxPromoIn 0.35s ease;
    }
    @keyframes sfxPromoIn {
      from { opacity: 0; transform: translate(-50%, -14px) scale(0.9); }
      to   { opacity: 1; transform: translate(-50%, 0) scale(1); }
    }

    .sfx-day-btn {
      position: fixed;
      left: calc(116px + env(safe-area-inset-left, 0px));
      top: 198px;
      z-index: 44;
      height: 34px;
      padding: 0 11px;
      border-radius: 11px;
      border: 1px solid rgba(74, 222, 128, 0.52);
      background: rgba(15, 23, 42, 0.84);
      backdrop-filter: blur(8px);
      color: #dcfce7;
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
      .sfx-day-btn {
        left: calc(108px + env(safe-area-inset-left, 0px));
        top: calc(172px + env(safe-area-inset-top, 0px));
        height: 28px;
        padding: 0 9px;
        border-radius: 9px;
        font-size: 0.67rem;
      }
    }
    body.azubi-clean-hud .sfx-day-btn {
      opacity: 0.08 !important;
      pointer-events: none !important;
    }

    .sfx-sum-bg {
      position: fixed; inset: 0; z-index: 9745;
      background: rgba(2, 6, 23, 0.82);
      backdrop-filter: blur(8px);
      display: flex; align-items: center; justify-content: center;
      padding: 12px;
      pointer-events: auto !important;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .sfx-sum-card {
      width: min(440px, 95vw);
      background: linear-gradient(155deg, #0b1220 0%, #17253f 100%);
      border: 1.5px solid rgba(74, 222, 128, 0.5);
      border-radius: 18px;
      padding: 15px 16px;
      box-shadow: 0 26px 64px rgba(0, 0, 0, 0.82);
    }
    .sfx-kpi-grid {
      display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px;
      margin: 10px 0 12px;
    }
    .sfx-kpi {
      background: rgba(2, 6, 23, 0.55);
      border: 1px solid rgba(148, 163, 184, 0.24);
      border-radius: 11px; padding: 9px; text-align: center;
    }
  `;
  document.head.appendChild(s);
}

export function closeDaySummaryModal() {
  if (activeSummaryEl) {
    activeSummaryEl.remove();
    activeSummaryEl = null;
  }
}

export function openDaySummaryModal({ titleAr = '📊 ملخص يومك في ألمانيا (Tagesbericht)' } = {}) {
  closeDaySummaryModal();
  injectFxStyles();

  const career = ausbildungSystem.ensure();
  const rank = ausbildungSystem.getRankInfo();
  const today = Number(gameState.state.time?.day) || 1;
  const txs = (career.transactions || []).filter((t) => t.day === today);
  const earned = Math.round(txs.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0) * 100) / 100;
  const spent = Math.round(Math.abs(txs.filter((t) => t.amount < 0).reduce((s, t) => s + t.amount, 0)) * 100) / 100;
  const net = Math.round((earned - spent) * 100) / 100;
  const money = Number(gameState.state.player?.money || 0).toFixed(2).replace('.00', '');
  const meta = gameState.state.meta || {};

  const bg = document.createElement('div');
  bg.className = 'sfx-sum-bg';
  bg.addEventListener('pointerdown', (e) => e.stopPropagation());
  bg.addEventListener('click', (e) => {
    if (e.target === bg) closeDaySummaryModal();
  });

  const card = document.createElement('div');
  card.className = 'sfx-sum-card';
  card.dir = 'rtl';
  card.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; padding-bottom:8px; border-bottom:1px solid rgba(148,163,184,0.22);">
      <div>
        <strong style="font-size:0.92rem; color:#4ade80;">${titleAr}</strong>
        <div style="font-size:0.69rem; color:#94a3b8;">${timeSystem.getFormattedDate()} · ${rank.titleAr}</div>
      </div>
      <button type="button" id="sfx-sum-x" style="background:rgba(239,68,68,0.24); color:#fecaca; border:1px solid rgba(239,68,68,0.48); border-radius:8px; padding:4px 10px; font-weight:800; cursor:pointer;">✕</button>
    </div>

    <div class="sfx-kpi-grid">
      <div class="sfx-kpi">
        <div style="font-size:1.05rem; font-weight:900; color:#4ade80; direction:ltr;">+${earned} €</div>
        <div style="font-size:0.67rem; color:#94a3b8;">أرباح اليوم</div>
      </div>
      <div class="sfx-kpi">
        <div style="font-size:1.05rem; font-weight:900; color:#f87171; direction:ltr;">-${spent} €</div>
        <div style="font-size:0.67rem; color:#94a3b8;">مصاريف اليوم</div>
      </div>
      <div class="sfx-kpi">
        <div style="font-size:1.05rem; font-weight:900; color:#38bdf8;">${rank.xp} XP</div>
        <div style="font-size:0.67rem; color:#94a3b8;">الخبرة (ثقة: ${rank.trust}%)</div>
      </div>
      <div class="sfx-kpi">
        <div style="font-size:1.05rem; font-weight:900; color:#fde047; direction:ltr;">${money} €</div>
        <div style="font-size:0.67rem; color:#94a3b8;">الرصيد الحالي (صافي اليوم: ${net >= 0 ? '+' : ''}${net}€)</div>
      </div>
    </div>

    <div style="background:rgba(15,23,42,0.8); border:1px solid #334155; border-radius:10px; padding:8px 10px; font-size:0.73rem; color:#cbd5e1; margin-bottom:11px; line-height:1.5;">
      🔧 صيانات PC منجزة: <strong>${Number(meta.pcRepairsDone) || 0}</strong> ·
      🌐 عقود شبكات: <strong>${Number(meta.netContractsDone) || 0}</strong> ·
      🚗 مشاوير قيادة: <strong>${Number(meta.driveTripsDone) || 0}</strong>
    </div>

    <button type="button" id="sfx-sum-ok" style="width:100%; border:none; border-radius:11px; padding:10px; font-weight:900; font-size:0.82rem; cursor:pointer; background:linear-gradient(135deg,#4ade80,#16a34a); color:#022c22;">
      🚀 متابعة رحلة الأوسبيلدونغ
    </button>
  `;

  card.querySelector('#sfx-sum-x')?.addEventListener('click', closeDaySummaryModal);
  card.querySelector('#sfx-sum-ok')?.addEventListener('click', closeDaySummaryModal);

  bg.appendChild(card);
  document.body.appendChild(bg);
  activeSummaryEl = bg;
}

export function attachSimulatorEffects(scene, renderer = null, { preset = 'interior' } = {}) {
  if (!scene) return { dispose() {} };
  injectFxStyles();

  const layer = document.createElement('div');
  layer.className = 'sfx-layer';
  document.body.appendChild(layer);

  let prevMoney = Number(gameState.state.player?.money ?? 0);
  let prevXp = Number(gameState.state.career?.xp ?? 0);
  let prevTrust = Number(gameState.state.career?.trust ?? 50);
  let prevRankTitle = ausbildungSystem.getRankInfo().titleAr;

  const spawnFloat = (text, color, offsetY = 0) => {
    const el = document.createElement('div');
    el.className = 'sfx-float';
    el.style.color = color;
    el.style.top = `calc(44% + ${offsetY}px)`;
    el.textContent = text;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 1400);
  };

  const showPromoBanner = (newTitle) => {
    const b = document.createElement('div');
    b.className = 'sfx-promo';
    b.dir = 'rtl';
    b.innerHTML = `
      <div style="font-size:0.76rem; color:#fde047; font-weight:800;">🎉 ترقية جديدة في مسارك المهني!</div>
      <div style="font-size:1.1rem; font-weight:900; margin-top:4px;">${newTitle}</div>
    `;
    document.body.appendChild(b);
    setTimeout(() => b.remove(), 3400);
  };

  const onRefresh = () => {
    const curMoney = Number(gameState.state.player?.money ?? prevMoney);
    const curXp = Number(gameState.state.career?.xp ?? prevXp);
    const curTrust = Number(gameState.state.career?.trust ?? prevTrust);

    const dMoney = Math.round((curMoney - prevMoney) * 100) / 100;
    const dXp = Math.round(curXp - prevXp);
    const dTrust = Math.round(curTrust - prevTrust);

    let stack = 0;
    if (Math.abs(dMoney) >= 0.2) {
      spawnFloat(dMoney > 0 ? `+${dMoney} €` : `${dMoney} €`, dMoney > 0 ? '#4ade80' : '#f87171', stack);
      stack += 32;
    }
    if (dXp > 0) {
      spawnFloat(`+${dXp} XP`, '#38bdf8', stack);
      stack += 32;
    }
    if (dTrust !== 0) {
      spawnFloat(dTrust > 0 ? `+${dTrust}% ثقة` : `${dTrust}% ثقة`, dTrust > 0 ? '#fbbf24' : '#f87171', stack);
    }

    prevMoney = curMoney;
    prevXp = curXp;
    prevTrust = curTrust;

    const curTitle = ausbildungSystem.getRankInfo().titleAr;
    if (curTitle && curTitle !== prevRankTitle) {
      prevRankTitle = curTitle;
      showPromoBanner(curTitle);
    }
  };

  const unsubHud = eventBus.on('hud:refresh', onRefresh);

  let dayBtn = null;
  if (preset === 'interior') {
    const hostParent = renderer?.domElement?.parentElement?.parentElement || document.body;
    dayBtn = document.createElement('button');
    dayBtn.type = 'button';
    dayBtn.className = 'sfx-day-btn';
    dayBtn.dir = 'rtl';
    dayBtn.textContent = '📊 ملخص اليوم';
    dayBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    dayBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openDaySummaryModal();
    });
    hostParent.appendChild(dayBtn);
  }

  return {
    dispose() {
      unsubHud?.();
      closeDaySummaryModal();
      dayBtn?.remove();
      layer.remove();
    }
  };
}
