import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { ausbildungSystem, SALARY_TIERS } from './AusbildungSystem.js';
import { openPCBench3D, closePCBench3D } from './PCBench3DMode.js';

/* ============================================================================
 * MeinWegJourneySystem.js
 * The heart & motivation engine of your German IT Ausbildung simulator:
 *  1. "رحلتي بألمانيا (Mein Weg)" — 8 authentic German career milestones with
 *     claimable Euro & XP rewards (Anmeldung -> Probezeit -> Lehrjahre -> IHK)
 *  2. German-style "Gehaltsabrechnung" showing your Ausbildung pay tier,
 *     B2 bonus & direct-pay balance (1:1 ins Konto, no tax simulation yet)
 *     across your real progression from 1. Lehrjahr to Fachinformatiker!
 *  3. One-tap workshop shortcut to launch the hands-on PC Repair Bench.
 * Zero edits to existing scene files!
 * ============================================================================ */

let activeJourneyEl = null;

const MILESTONES = [
  {
    id: 'anmeldung',
    icon: '🏛️',
    titleAr: 'Anmeldung وبداية عقد الأوسبيلدونغ',
    descAr: 'سجّلت سكنك بألمانيا واستلمت شقتك وبطاقة TechNova IT.',
    rewardEuro: 35,
    rewardXp: 15,
    check: () => true
  },
  {
    id: 'first_shift',
    icon: '🚌',
    titleAr: 'أول يوم دوام رسمي (الشركة / المدرسة)',
    descAr: 'ركبت الباص 42 وأنهيت أول يوم دوام فعلي بنجاح.',
    rewardEuro: 45,
    rewardXp: 25,
    check: ({ career }) => (career.totalShifts || 0) >= 1
  },
  {
    id: 'first_pc_repair',
    icon: '🔧',
    titleAr: 'أول صيانة هاردوير PC بإيدك',
    descAr: 'فكّيت كيس كمبيوتر وشخّصت العطل وبدّلت القطعة وشغّلته بنجاح.',
    rewardEuro: 65,
    rewardXp: 35,
    check: ({ meta }) => (Number(meta.pcRepairsDone) || 0) >= 1
  },
  {
    id: 'first_bericht',
    icon: '📝',
    titleAr: 'أول Berichtsheft موقّع من المدير',
    descAr: 'التزمت بدفتر تقارير الأوسبيلدونغ الأسبوعي ووقّعه Herr Schneider.',
    rewardEuro: 40,
    rewardXp: 25,
    check: ({ career }) => (career.berichtsheftWeek || 0) > 0
  },
  {
    id: 'first_upgrade',
    icon: '⚙️',
    titleAr: 'أول استثمار بعتادك أو لغتك',
    descAr: 'اشتريت أول تطوير (إسبريسو، شاشة تانية، ThinkPad، أو كورس B2).',
    rewardEuro: 55,
    rewardXp: 30,
    check: ({ career }) => Array.isArray(career.upgrades) && career.upgrades.length >= 1
  },
  {
    id: 'probezeit_pass',
    icon: '🛡️',
    titleAr: 'اجتياز فترة التجربة (Probezeit bestanden!)',
    descAr: 'أثبتّ نفسك بالشركة ووصلت للشهر 2 أو خبرة 120 XP بثقة عالية.',
    rewardEuro: 90,
    rewardXp: 45,
    check: ({ career }) => (career.monthCount || 1) >= 2 || (career.xp || 0) >= 120
  },
  {
    id: 'year2_promo',
    icon: '📈',
    titleAr: 'الترقية للسنة الثانية (2. Lehrjahr)',
    descAr: 'وصلت للشهر 4 أو خبرة 260 XP وارتفع راتبك الشهري تلقائياً.',
    rewardEuro: 140,
    rewardXp: 60,
    check: ({ career }) => (career.monthCount || 1) >= 4 || (career.xp || 0) >= 260
  },
  {
    id: 'ihk_grad',
    icon: '🏆',
    titleAr: 'التخرّج الرسمي — شهادة IHK وعقد Festvertrag',
    descAr: 'نجحت بامتحان IHK وصرت Fachinformatiker معتمد براتب موظف كامل!',
    rewardEuro: 300,
    rewardXp: 120,
    check: ({ career }) => Boolean(career.ihkPassed)
  }
];

function getClaimedSet() {
  const meta = (gameState.state.meta = gameState.state.meta || {});
  if (!Array.isArray(meta.claimedMilestones)) meta.claimedMilestones = [];
  return new Set(meta.claimedMilestones);
}

export function getUnclaimedMilestoneCount() {
  const career = ausbildungSystem.ensure();
  const meta = gameState.state.meta || {};
  const claimed = getClaimedSet();
  return MILESTONES.filter((m) => !claimed.has(m.id) && m.check({ career, meta })).length;
}

/**
 * Builds payslip breakdown matching the exact monthly salary paid by AusbildungSystem.
 * In-game payouts are transferred 1:1 into player.money with zero tax/insurance deduction.
 */
function buildGermanPayslip(career, rank) {
  const stageLabels = {
    probezeit: 'Probezeit (Azubi)',
    year1: '1. Ausbildungsjahr (Azubi)',
    year2: '2. Ausbildungsjahr (Azubi)',
    year3: '3. Ausbildungsjahr (Azubi · IHK-Vorbereitung)',
    ihk: 'Fachinformatiker (Festvertrag · IHK)'
  };
  const stageKey = career.ihkPassed ? 'ihk' : (rank.stageKey || 'probezeit');
  const stageLabel = stageLabels[stageKey] || stageLabels.probezeit;
  const baseSalary = Number.isFinite(Number(rank.baseSalary))
    ? Number(rank.baseSalary)
    : (SALARY_TIERS[stageKey] ?? SALARY_TIERS.probezeit);
  const hasB2Bonus = Boolean(rank.hasB2Bonus);
  const netto = Number.isFinite(Number(rank.monthlySalary))
    ? Number(rank.monthlySalary)
    : (hasB2Bonus ? Math.round(baseSalary * 1.1) : baseSalary);
  const b2BonusAmount = Math.max(0, netto - baseSalary);

  return {
    stageKey,
    stageLabel,
    baseSalary,
    hasB2Bonus,
    b2BonusAmount,
    brutto: netto,
    totalDeduct: 0,
    netto
  };
}

function injectMeinWegStyles() {
  if (document.getElementById('azubi-meinweg-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-meinweg-styles';
  s.textContent = `
    .mw-dock {
      position: fixed;
      z-index: 44;
      display: flex;
      align-items: center;
      gap: 6px;
      pointer-events: none;
    }
    .mw-pill {
      position: relative;
      height: 36px;
      padding: 0 11px;
      border-radius: 11px;
      border: 1px solid rgba(56, 189, 248, 0.48);
      background: rgba(15, 23, 42, 0.8);
      backdrop-filter: blur(8px);
      color: #f8fafc;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      font-size: 0.74rem;
      font-weight: 800;
      display: inline-flex; align-items: center; gap: 5px;
      cursor: pointer;
      pointer-events: auto !important;
      touch-action: manipulation;
      white-space: nowrap;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
    }
    .mw-pill.bench {
      border-color: rgba(74, 222, 128, 0.55);
      color: #dcfce7;
    }
    .mw-pill-badge {
      position: absolute; top: -5px; right: -5px;
      min-width: 17px; height: 17px; padding: 0 4px;
      border-radius: 999px; background: #ef4444; color: #fff;
      font-size: 0.64rem; font-weight: 900;
      display: none; align-items: center; justify-content: center;
    }

    body.azubi-clean-hud .mw-dock {
      opacity: 0.08 !important;
      pointer-events: none !important;
    }

    .mw-backdrop {
      position: fixed; inset: 0; z-index: 9700;
      background: rgba(2, 6, 23, 0.85);
      backdrop-filter: blur(10px);
      display: flex; align-items: center; justify-content: center;
      padding: 10px;
      pointer-events: auto !important;
      user-select: none; -webkit-user-select: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .mw-backdrop * { box-sizing: border-box; }
    .mw-shell {
      width: min(640px, 97vw);
      max-height: 91dvh;
      display: flex; flex-direction: column;
      background: linear-gradient(155deg, #0b1220 0%, #14223d 100%);
      border: 1.5px solid rgba(56, 189, 248, 0.45);
      border-radius: 18px;
      overflow: hidden;
      box-shadow: 0 28px 70px rgba(0, 0, 0, 0.8);
    }
    .mw-head {
      display: flex; justify-content: space-between; align-items: center; gap: 8px;
      padding: 9px 14px;
      background: #060b16;
      border-bottom: 1px solid rgba(148, 163, 184, 0.22);
    }
    .mw-tabs {
      display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px;
      padding: 8px 12px;
      background: rgba(15, 23, 42, 0.72);
      border-bottom: 1px solid rgba(148, 163, 184, 0.16);
    }
    .mw-tab {
      border: 1px solid rgba(148, 163, 184, 0.24);
      background: #162032; color: #cbd5e1;
      border-radius: 9px; padding: 7px 6px;
      font-size: 0.78rem; font-weight: 800; cursor: pointer;
    }
    .mw-tab.active {
      background: linear-gradient(135deg, #0284c7, #0369a1);
      border-color: #38bdf8; color: #fff;
    }
    .mw-body { padding: 11px 13px 14px; overflow-y: auto; flex: 1; }
    .mw-ms {
      display: flex; justify-content: space-between; align-items: center; gap: 9px;
      padding: 9px 11px; border-radius: 12px; margin-bottom: 7px;
      background: rgba(15, 23, 42, 0.84);
      border: 1px solid rgba(148, 163, 184, 0.22);
    }
    .mw-ms.ready {
      border-color: #4ade80;
      background: rgba(20, 83, 45, 0.28);
    }
    .mw-ms.claimed { opacity: 0.65; border-color: rgba(74, 222, 128, 0.3); }
    .mw-claim-btn {
      border: none; border-radius: 9px; padding: 7px 11px;
      font-weight: 900; font-size: 0.74rem; white-space: nowrap;
      cursor: pointer; touch-action: manipulation;
      background: linear-gradient(135deg, #4ade80, #16a34a); color: #022c22;
    }

    /* Authentic German Paper Payslip Card */
    .mw-slip {
      background: linear-gradient(180deg, #fffdf9 0%, #f1f5f9 100%);
      color: #0f172a;
      border: 2px solid #cbd5e1;
      border-radius: 12px;
      padding: 13px 14px;
      font-size: 0.76rem;
      margin-bottom: 10px;
    }
    .mw-slip-row {
      display: flex; justify-content: space-between; align-items: center;
      padding: 4px 0; border-bottom: 1px dashed #cbd5e1;
    }
    .mw-slip-row.total {
      border-bottom: none; border-top: 2px solid #0f172a;
      margin-top: 6px; padding-top: 7px;
      font-size: 0.92rem; font-weight: 900; color: #15803d;
    }
  `;
  document.head.appendChild(s);
}

export function closeMeinWegModal() {
  if (activeJourneyEl) {
    activeJourneyEl.remove();
    activeJourneyEl = null;
  }
}

export function openMeinWegModal({ initialTab = 'journey', onBadgeChange = () => {} } = {}) {
  closeMeinWegModal();
  injectMeinWegStyles();
  ausbildungSystem.ensure();

  let tab = initialTab;

  const backdrop = document.createElement('div');
  backdrop.className = 'mw-backdrop';
  backdrop.addEventListener('pointerdown', (e) => e.stopPropagation());
  backdrop.addEventListener('pointermove', (e) => e.stopPropagation());
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeMeinWegModal();
  });

  const shell = document.createElement('div');
  shell.className = 'mw-shell';
  shell.dir = 'rtl';
  backdrop.appendChild(shell);
  document.body.appendChild(backdrop);
  activeJourneyEl = backdrop;

  const render = () => {
    const career = ausbildungSystem.ensure();
    const meta = gameState.state.meta || {};
    const rank = ausbildungSystem.getRankInfo();
    const claimed = getClaimedSet();
    const doneCount = MILESTONES.filter((m) => m.check({ career, meta })).length;
    const pct = Math.round((doneCount / MILESTONES.length) * 100);

    let contentHtml = '';
    if (tab === 'journey') {
      const listHtml = MILESTONES.map((m) => {
        const unlocked = m.check({ career, meta });
        const isClaimed = claimed.has(m.id);
        const cls = isClaimed ? 'claimed' : unlocked ? 'ready' : '';
        return `
          <div class="mw-ms ${cls}">
            <div style="display:flex; align-items:center; gap:9px;">
              <span style="font-size:1.25rem;">${m.icon}</span>
              <div>
                <div style="font-size:0.81rem; font-weight:800; color:#f8fafc;">${m.titleAr}</div>
                <div style="font-size:0.7rem; color:#94a3b8; margin-top:2px;">${m.descAr}</div>
              </div>
            </div>
            ${
              isClaimed
                ? `<span style="color:#4ade80; font-size:0.72rem; font-weight:800; white-space:nowrap;">✓ مُنجَز</span>`
                : unlocked
                  ? `<button type="button" class="mw-claim-btn" data-claim="${m.id}">استلام +${m.rewardEuro}€</button>`
                  : `<span style="color:#64748b; font-size:0.7rem; font-weight:700; white-space:nowrap;">🔒 +${m.rewardEuro}€</span>`
            }
          </div>
        `;
      }).join('');

      contentHtml = `
        <div style="background:rgba(2,6,23,0.55); border:1px solid rgba(56,189,248,0.35); border-radius:12px; padding:10px 12px; margin-bottom:9px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px; font-size:0.78rem;">
            <strong style="color:#38bdf8;">🇩🇪 تقدّمك في رحلة الأوسبيلدونغ (${doneCount}/${MILESTONES.length})</strong>
            <strong style="color:#4ade80;">${pct}%</strong>
          </div>
          <div style="height:8px; background:#0f172a; border-radius:999px; overflow:hidden;">
            <div style="width:${pct}%; height:100%; background:linear-gradient(90deg, #38bdf8, #4ade80);"></div>
          </div>
        </div>
        ${listHtml}
      `;
    } else {
      const slip = buildGermanPayslip(career, rank);
      const pName = gameState.state.player?.name || 'Azubi IT';
      const ladder = [
        { key: 'probezeit', lbl: 'Probezeit', val: `${SALARY_TIERS.probezeit.toLocaleString('de-DE')} €`, active: slip.stageKey === 'probezeit' },
        { key: 'year1', lbl: '1. Lehrjahr', val: `${SALARY_TIERS.year1.toLocaleString('de-DE')} €`, active: slip.stageKey === 'year1' },
        { key: 'year2', lbl: '2. Lehrjahr', val: `${SALARY_TIERS.year2.toLocaleString('de-DE')} €`, active: slip.stageKey === 'year2' },
        { key: 'year3', lbl: '3. Lehrjahr', val: `${SALARY_TIERS.year3.toLocaleString('de-DE')} €`, active: slip.stageKey === 'year3' },
        { key: 'ihk', lbl: 'IHK (Fachinf.)', val: `${SALARY_TIERS.ihk.toLocaleString('de-DE')} €`, active: slip.stageKey === 'ihk' }
      ];

      contentHtml = `
        <div class="mw-slip" dir="ltr">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #1e3a8a; padding-bottom:6px; margin-bottom:7px;">
            <div>
              <div style="font-weight:900; color:#1e3a8a; font-size:0.86rem;">ENTGELTABRECHNUNG (GEHALTSZETTEL)</div>
              <div style="font-size:0.68rem; color:#475569;">Arbeitgeber: TechNova IT GmbH · Direktzahlung (1:1 ins Konto)</div>
            </div>
            <div style="text-align:right; font-size:0.68rem; color:#334155;">
              <strong>${String(pName ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')}</strong><br>${timeSystem.getFormattedDate()}
            </div>
          </div>

          <div class="mw-slip-row">
            <span><strong>${slip.stageLabel}</strong> (Grundgehalt / الأساسي)</span>
            <strong>${slip.baseSalary.toLocaleString('de-DE')},00 €</strong>
          </div>
          ${slip.hasB2Bonus ? `
          <div class="mw-slip-row" style="color:#15803d;">
            <span>Sprachbonus Deutschkurs B2 (+10%)</span>
            <strong>+${slip.b2BonusAmount.toLocaleString('de-DE')},00 €</strong>
          </div>` : ''}
          <div class="mw-slip-row" style="color:#475569;">
            <span>Steuern & Sozialabgaben (غير مقتطعة داخل اللعبة — مبسّط)</span>
            <span>0,00 €</span>
          </div>
          <div class="mw-slip-row total">
            <span>Auszahlungsbetrag (صافي الراتب Netto — المحوّل فعلياً)</span>
            <span>${slip.netto.toLocaleString('de-DE')},00 €</span>
          </div>
          <div style="font-size:0.66rem; color:#475569; margin-top:6px; text-align:right;" dir="rtl">
            ℹ️ يطابق هذا الرقم المبلغ الذي يُحوَّل فعلياً إلى رصيدك البنكي في يوم الراتب (كل 7 أيام).
          </div>
        </div>

        <div style="font-size:0.74rem; font-weight:800; color:#cbd5e1; margin-bottom:6px;">
          🚀 مسار تطوّر راتبك الشهري الفعلي (الأساسي قبل علاوة B2 +10%):
        </div>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(84px, 1fr)); gap:6px; text-align:center;">
          ${ladder
            .map(
              (l) => `
            <div style="
              background:${l.active ? 'rgba(2,132,199,0.34)' : '#162032'};
              border:1px solid ${l.active ? '#38bdf8' : '#334155'};
              border-radius:9px; padding:7px 4px;
            ">
              <div style="font-size:0.78rem; font-weight:900; color:${l.active ? '#4ade80' : '#f8fafc'}; direction:ltr;">${l.val}</div>
              <div style="font-size:0.62rem; color:#94a3b8; margin-top:2px;">${l.lbl}</div>
            </div>
          `
            )
            .join('')}
        </div>
      `;
    }

    shell.innerHTML = `
      <div class="mw-head">
        <strong style="font-size:0.9rem; color:#38bdf8;">🇩🇪 رحلتي بالأوسبيلدونغ (Mein Weg)</strong>
        <div style="display:flex; gap:6px; align-items:center;">
          <button type="button" id="mw-open-bench" style="
            background:rgba(22,163,74,0.28); color:#86efac;
            border:1px solid rgba(74,222,128,0.55); border-radius:8px;
            padding:4px 9px; font-size:0.74rem; font-weight:800; cursor:pointer;
          ">🔧 طاولة صيانة PC</button>
          <button type="button" id="mw-close" style="
            background:rgba(239,68,68,0.24); color:#fecaca;
            border:1px solid rgba(239,68,68,0.48); border-radius:8px;
            padding:4px 10px; font-weight:800; cursor:pointer;
          ">✕</button>
        </div>
      </div>

      <div class="mw-tabs">
        <button type="button" class="mw-tab ${tab === 'journey' ? 'active' : ''}" data-mwtab="journey">🗺️ محطات الرحلة (${doneCount}/${MILESTONES.length})</button>
        <button type="button" class="mw-tab ${tab === 'payslip' ? 'active' : ''}" data-mwtab="payslip">🧾 كشف الراتب الألماني (Gehalt)</button>
      </div>

      <div class="mw-body">${contentHtml}</div>
    `;

    shell.querySelector('#mw-close')?.addEventListener('click', closeMeinWegModal);
    shell.querySelector('#mw-open-bench')?.addEventListener('click', () => {
      closeMeinWegModal();
      openPCBench3D({
        onComplete: () => onBadgeChange()
      });
    });

    shell.querySelectorAll('[data-mwtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        tab = btn.dataset.mwtab;
        render();
      });
    });

    shell.querySelectorAll('[data-claim]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ms = MILESTONES.find((x) => x.id === btn.dataset.claim);
        if (!ms) return;
        const c = ausbildungSystem.ensure();
        const m = (gameState.state.meta = gameState.state.meta || {});
        if (!Array.isArray(m.claimedMilestones)) m.claimedMilestones = [];
        if (m.claimedMilestones.includes(ms.id)) return;

        m.claimedMilestones.push(ms.id);
        const p = gameState.state.player;
        p.money = Math.round(((p.money || 0) + ms.rewardEuro) * 100) / 100;
        c.xp += ms.rewardXp;
        m.ausbildungXp = c.xp;
        ausbildungSystem.addTransaction(`🏅 إنجاز Mein Weg: ${ms.titleAr}`, ms.rewardEuro);

        eventBus.emit('hud:refresh');
        eventBus.emit('phone:badge');
        eventBus.emit('ui:toast', `🏅 مكافأة إنجاز: +${ms.rewardEuro} € · +${ms.rewardXp} XP!`);
        onBadgeChange();
        render();
      });
    });
  };

  render();
}

/* ---------------- Compact Scene HUD Mount (Apartment & TechNova Office) ---------------- */

export function attachMeinWegHUD(scene, renderer = null, { preset = 'interior' } = {}) {
  if (!scene || (preset !== 'interior' && preset !== 'office')) {
    return { dispose() {} };
  }

  injectMeinWegStyles();
  const hostParent = renderer?.domElement?.parentElement?.parentElement || document.body;

  const dock = document.createElement('div');
  dock.className = 'mw-dock';
  dock.dir = 'rtl';

  if (preset === 'interior') {
    // Sits cleanly below the Phone button on the right, clear of top-left CameraFeel & RoomLifestyle docks
    dock.style.right = 'calc(10px + env(safe-area-inset-right, 0px))';
    dock.style.top = 'calc(90px + env(safe-area-inset-top, 0px))';
    dock.style.flexDirection = 'column';
    dock.style.alignItems = 'flex-end';
  } else {
    // Safe on both portrait and landscape inside TechNova / Berufsschule
    dock.style.left = 'calc(12px + env(safe-area-inset-left, 0px))';
    dock.style.bottom = 'calc(116px + env(safe-area-inset-bottom, 0px))';
  }

  const journeyBtn = document.createElement('button');
  journeyBtn.type = 'button';
  journeyBtn.className = 'mw-pill';
  journeyBtn.innerHTML = '<span>🇩🇪 رحلتي</span><span class="mw-pill-badge" id="mw-badge">0</span>';

  const benchBtn = document.createElement('button');
  benchBtn.type = 'button';
  benchBtn.className = 'mw-pill bench';
  benchBtn.textContent = '🔧 صيانة PC';

  dock.append(journeyBtn, benchBtn);
  hostParent.appendChild(dock);

  const badgeEl = journeyBtn.querySelector('#mw-badge');
  const syncBadge = () => {
    if (!badgeEl) return;
    const n = getUnclaimedMilestoneCount();
    if (n > 0) {
      badgeEl.textContent = String(n);
      badgeEl.style.display = 'inline-flex';
    } else {
      badgeEl.style.display = 'none';
    }
  };

  const stopProp = (e) => e.stopPropagation();
  journeyBtn.addEventListener('pointerdown', stopProp);
  benchBtn.addEventListener('pointerdown', stopProp);

  journeyBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openMeinWegModal({ onBadgeChange: syncBadge });
  });

  benchBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openPCBench3D({ onComplete: syncBadge });
  });

  const unsub = eventBus.on('hud:refresh', syncBadge);
  syncBadge();

  return {
    dispose() {
      unsub?.();
      closeMeinWegModal();
      closePCBench3D();
      dock.remove();
    }
  };
}
