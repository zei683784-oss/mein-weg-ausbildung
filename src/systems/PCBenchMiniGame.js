import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { ausbildungSystem } from './AusbildungSystem.js';

/* ============================================================================
 * PCBenchMiniGame.js
 * Hands-on IT Hardware Repair & PC Building Bench (PC Building Simulator feel)
 * Real multi-step tactile workflow (zero multiple-choice quizzes!):
 *   1. Unscrew 4 corner thumbscrews (rotation + screwdriver sound)
 *   2. Slide off the tempered glass side panel
 *   3. Read the motherboard Debug LED & remove the visibly faulty part
 *   4. Pick the exact replacement part from the workshop tray & snap it in
 *   5. Press the glowing POWER button -> fans spin, BIOS POST beep, OS boots!
 * ============================================================================ */

let activeBenchEl = null;
let sharedAudio = null;

function playBenchSfx(type) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!sharedAudio) sharedAudio = new Ctx();
    if (sharedAudio.state === 'suspended') sharedAudio.resume();
    const ctx = sharedAudio;
    const now = ctx.currentTime;

    const tone = (freq, dur, vol = 0.08, wave = 'sine', delay = 0, freqEnd = null) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + delay);
      if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, now + delay + dur);
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.exponentialRampToValueAtTime(vol, now + delay + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.02);
    };

    if (type === 'screw') {
      tone(320, 0.09, 0.06, 'sawtooth', 0, 560);
      tone(680, 0.05, 0.04, 'triangle', 0.06, 480);
    } else if (type === 'glass') {
      tone(920, 0.14, 0.05, 'sine', 0, 620);
      tone(1340, 0.1, 0.04, 'triangle', 0.05, 980);
    } else if (type === 'unplug') {
      tone(380, 0.08, 0.08, 'triangle', 0, 190);
    } else if (type === 'snap') {
      tone(420, 0.05, 0.08, 'square', 0, 740);
      tone(1040, 0.09, 0.08, 'triangle', 0.04, 1280);
    } else if (type === 'power') {
      tone(190, 0.25, 0.06, 'sawtooth', 0, 360); // fan spin-up hum
      tone(1000, 0.12, 0.1, 'square', 0.28);    // authentic BIOS POST beep!
      tone(659.25, 0.1, 0.08, 'triangle', 0.45);
      tone(880, 0.12, 0.08, 'triangle', 0.55);
      tone(1174.6, 0.22, 0.09, 'triangle', 0.67);
    } else if (type === 'wrong') {
      tone(210, 0.16, 0.09, 'sawtooth', 0, 150);
    }
  } catch {
    // Ignore audio errors
  }
}

const REPAIR_ORDERS = [
  {
    id: 'dead_ram',
    ticketNo: '#IT-409',
    client: 'TechNova Dev Workstation (Herr Klein)',
    symptomAr: 'الجهاز بيشتغل ثانية وبيطفي بدون صورة — لمبة DRAM حمراء عالمذربورد.',
    debugLed: 'DRAM',
    faultSlot: 'ram',
    faultLabel: 'DDR5 16GB (محروقة 🔥)',
    correctPartId: 'ram_ddr5',
    pay: 72,
    xp: 30,
    trust: 4,
    bootLine: 'UEFI OK · 32GB DDR5-5600 Dual Channel Detected'
  },
  {
    id: 'dead_ssd',
    ticketNo: '#IT-415',
    client: 'Buchhaltung PC (Frau Weber)',
    symptomAr: 'الشاشة بتطلع "No Bootable Device" — لمبة BOOT شغالة والـ M.2 SSD ميت.',
    debugLed: 'BOOT',
    faultSlot: 'ssd',
    faultLabel: 'NVMe SSD 512GB (عاطل ⚠)',
    correctPartId: 'ssd_nvme',
    pay: 85,
    xp: 36,
    trust: 5,
    bootLine: 'Windows 11 Pro · NVMe PCIe 4.0 1TB Healthy (34°C)'
  },
  {
    id: 'dead_gpu',
    ticketNo: '#IT-422',
    client: 'CAD & 3D Grafik-PC (Studio Berlin)',
    symptomAr: 'خطوط غريبة عالشاشة وكرت الشاشة ما عم يدور — لمبة VGA شغالة.',
    debugLed: 'VGA',
    faultSlot: 'gpu',
    faultLabel: 'RTX Grafik (مروحة معطلة ⚡)',
    correctPartId: 'gpu_rtx',
    pay: 110,
    xp: 44,
    trust: 6,
    bootLine: 'DisplayPort OK · RTX 4070 Ready (4K 120Hz)'
  },
  {
    id: 'dead_psu',
    ticketNo: '#IT-431',
    client: 'Server-Node Backup (Lindenstraße GmbH)',
    symptomAr: 'انقطاع كهرباء فجائي ومو واصل طاقة للمذربورد — لمبة PWR حمراء.',
    debugLed: 'PWR',
    faultSlot: 'psu',
    faultLabel: '750W PSU (فيوز محروق 💥)',
    correctPartId: 'psu_750',
    pay: 95,
    xp: 40,
    trust: 5,
    bootLine: 'Ubuntu Server 24.04 LTS · Power Rails 12.0V OK'
  }
];

const PARTS_TRAY = [
  { id: 'ram_ddr5', slot: 'ram', icon: '🧩', name: 'RAM 32GB DDR5', spec: '5600 MHz · ECC' },
  { id: 'ssd_nvme', slot: 'ssd', icon: '💾', name: 'NVMe M.2 1TB', spec: 'PCIe 4.0 · 7000MB/s' },
  { id: 'gpu_rtx',  slot: 'gpu', icon: '🎮', name: 'RTX 4070 GPU', spec: '12GB GDDR6X' },
  { id: 'psu_750',  slot: 'psu', icon: '⚡', name: 'Netzteil 750W', spec: '80+ Gold Modular' }
];

function getDailyBenchState() {
  const today = Number(gameState.state.time?.day) || 1;
  const meta = (gameState.state.meta = gameState.state.meta || {});
  if (meta.pcBenchDay !== today) {
    meta.pcBenchDay = today;
    meta.pcBenchCount = 0;
  }
  return {
    today,
    count: Number(meta.pcBenchCount) || 0,
    maxPaid: 3,
    totalRepairs: Number(meta.pcRepairsDone) || 0
  };
}

function injectBenchStyles() {
  if (document.getElementById('azubi-pcbench-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-pcbench-styles';
  s.textContent = `
    .pcb-backdrop {
      position: fixed; inset: 0; z-index: 9720;
      background: rgba(2, 6, 23, 0.88);
      backdrop-filter: blur(10px);
      display: flex; align-items: center; justify-content: center;
      padding: 8px;
      pointer-events: auto !important;
      user-select: none; -webkit-user-select: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .pcb-backdrop * { box-sizing: border-box; }
    .pcb-shell {
      width: min(760px, 98vw);
      max-height: 94dvh;
      display: flex; flex-direction: column;
      background: linear-gradient(155deg, #0b1120 0%, #131f38 100%);
      border: 1.5px solid rgba(56, 189, 248, 0.45);
      border-radius: 18px;
      overflow: hidden;
      box-shadow: 0 28px 70px rgba(0, 0, 0, 0.82);
    }
    .pcb-header {
      display: flex; justify-content: space-between; align-items: center; gap: 8px;
      padding: 8px 14px;
      background: #060b16;
      border-bottom: 1px solid rgba(148, 163, 184, 0.22);
    }
    .pcb-title { font-size: 0.88rem; font-weight: 900; color: #38bdf8; }
    .pcb-steps {
      display: flex; gap: 5px; align-items: center; font-size: 0.68rem; font-weight: 800;
    }
    .pcb-step-dot {
      padding: 2px 7px; border-radius: 999px;
      background: #1e293b; color: #64748b; border: 1px solid #334155;
    }
    .pcb-step-dot.active { background: rgba(2,132,199,0.3); color: #7dd3fc; border-color: #38bdf8; }
    .pcb-step-dot.done { background: rgba(22,163,74,0.28); color: #86efac; border-color: #22c55e; }
    .pcb-close {
      background: rgba(239, 68, 68, 0.24); color: #fecaca;
      border: 1px solid rgba(239, 68, 68, 0.48);
      border-radius: 8px; padding: 3px 10px; font-weight: 800; cursor: pointer;
    }

    .pcb-grid {
      display: grid;
      grid-template-columns: 1.12fr 0.88fr;
      gap: 10px;
      padding: 10px 12px;
      overflow-y: auto;
      flex: 1;
    }
    @media (max-width: 600px) {
      .pcb-grid { grid-template-columns: 1fr; }
    }

    /* Interactive PC Tower Case */
    .pcb-case {
      position: relative;
      min-height: 258px;
      background: linear-gradient(145deg, #111827 0%, #090e1a 100%);
      border: 3px solid #334155;
      border-radius: 14px;
      padding: 12px;
      overflow: hidden;
      box-shadow: inset 0 0 32px rgba(0, 0, 0, 0.85);
    }
    .pcb-case.powered {
      border-color: #38bdf8;
      box-shadow: inset 0 0 28px rgba(56, 189, 248, 0.25), 0 0 18px rgba(56, 189, 248, 0.25);
    }

    /* Motherboard visual plate */
    .pcb-mobo {
      position: relative;
      width: 100%;
      height: 100%;
      min-height: 230px;
      background:
        repeating-linear-gradient(90deg, rgba(30, 58, 138, 0.14) 0 2px, transparent 2px 16px),
        repeating-linear-gradient(0deg, rgba(30, 58, 138, 0.14) 0 2px, transparent 2px 16px),
        #0d1729;
      border: 1.5px solid #1e3a5f;
      border-radius: 10px;
      padding: 8px;
      display: grid;
      grid-template-columns: 1fr 0.65fr;
      grid-template-rows: auto auto auto;
      gap: 7px;
    }

    .pcb-led-strip {
      grid-column: 1 / -1;
      display: flex; justify-content: space-between; align-items: center;
      background: #060b14; border: 1px solid #1e293b; border-radius: 7px;
      padding: 4px 8px; font-family: ui-monospace, Consolas, monospace; font-size: 0.66rem;
    }
    .pcb-led-group { display: flex; gap: 6px; direction: ltr; }
    .pcb-led {
      display: inline-flex; align-items: center; gap: 3px;
      padding: 1px 5px; border-radius: 4px; background: #0f172a; color: #64748b;
    }
    .pcb-led .dot { width: 6px; height: 6px; border-radius: 50%; background: #334155; }
    .pcb-led.err { color: #fecaca; border: 1px solid rgba(239, 68, 68, 0.55); }
    .pcb-led.err .dot { background: #ef4444; box-shadow: 0 0 8px #ef4444; animation: pcbBlink 0.7s infinite; }
    .pcb-led.ok { color: #86efac; }
    .pcb-led.ok .dot { background: #22c55e; box-shadow: 0 0 8px #22c55e; }

    /* Hardware Slots */
    .pcb-slot {
      position: relative;
      border-radius: 9px;
      padding: 7px 8px;
      background: #132036;
      border: 1.5px solid #334155;
      color: #cbd5e1;
      font-size: 0.7rem;
      font-weight: 800;
      display: flex; flex-direction: column; justify-content: center; align-items: center;
      gap: 3px; text-align: center;
      cursor: pointer; touch-action: manipulation;
      transition: transform 0.12s ease, border-color 0.15s ease, background 0.15s ease;
    }
    .pcb-slot:active { transform: scale(0.97); }
    .pcb-slot.fault {
      background: rgba(127, 29, 29, 0.42);
      border-color: #ef4444;
      color: #fecaca;
      box-shadow: 0 0 12px rgba(239, 68, 68, 0.35);
      animation: pcbPulseErr 1.2s infinite;
    }
    .pcb-slot.empty {
      background: rgba(14, 165, 233, 0.12);
      border: 2px dashed #38bdf8;
      color: #7dd3fc;
    }
    .pcb-slot.empty.ready {
      background: rgba(34, 197, 94, 0.2);
      border-color: #4ade80;
      color: #bbf7d0;
      box-shadow: 0 0 14px rgba(74, 222, 128, 0.4);
    }
    .pcb-slot.healthy {
      background: rgba(20, 83, 45, 0.22);
      border-color: rgba(74, 222, 128, 0.55);
      color: #bbf7d0;
    }
    .pcb-slot-cpu {
      background: #0f1b2e;
      border-color: #334155;
      cursor: default;
    }
    .pcb-fan {
      width: 30px; height: 30px; border-radius: 50%;
      border: 2px solid #475569;
      background: conic-gradient(#38bdf8 0 40deg, #1e293b 40deg 120deg, #38bdf8 120deg 160deg, #1e293b 160deg 240deg, #38bdf8 240deg 280deg, #1e293b 280deg 360deg);
    }
    .pcb-case.powered .pcb-fan {
      animation: pcbSpin 0.45s linear infinite;
      border-color: #38bdf8;
      box-shadow: 0 0 10px rgba(56, 189, 248, 0.55);
    }

    /* Tempered Glass Side Panel + 4 Corner Screws */
    .pcb-glass {
      position: absolute; inset: 5px; z-index: 5;
      background: linear-gradient(135deg, rgba(148, 163, 184, 0.24) 0%, rgba(15, 23, 42, 0.52) 55%, rgba(56, 189, 248, 0.16) 100%);
      border: 2px solid rgba(148, 163, 184, 0.55);
      border-radius: 11px;
      backdrop-filter: blur(2px);
      display: flex; align-items: center; justify-content: center;
      transition: transform 0.35s ease, opacity 0.3s ease;
    }
    .pcb-glass.removed {
      transform: translateX(105%);
      opacity: 0;
      pointer-events: none;
    }
    .pcb-screw {
      position: absolute;
      width: 32px; height: 32px; border-radius: 50%;
      background: radial-gradient(circle at 35% 35%, #cbd5e1, #475569);
      border: 2px solid #94a3b8;
      color: #0f172a; font-weight: 900; font-size: 0.9rem;
      display: flex; align-items: center; justify-content: center;
      cursor: pointer; touch-action: manipulation;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.6);
      transition: transform 0.25s ease, opacity 0.25s ease;
    }
    .pcb-screw.tl { top: 8px; left: 8px; }
    .pcb-screw.tr { top: 8px; right: 8px; }
    .pcb-screw.bl { bottom: 8px; left: 8px; }
    .pcb-screw.br { bottom: 8px; right: 8px; }
    .pcb-screw.out {
      transform: rotate(360deg) scale(0.2);
      opacity: 0;
      pointer-events: none;
    }
    .pcb-slide-btn {
      padding: 10px 16px; border-radius: 12px;
      background: linear-gradient(135deg, #38bdf8, #0284c7);
      border: 2px solid rgba(255, 255, 255, 0.7);
      color: #020617; font-weight: 900; font-size: 0.8rem;
      cursor: pointer; touch-action: manipulation;
      box-shadow: 0 8px 22px rgba(56, 189, 248, 0.45);
    }

    /* Right Workshop Control Column */
    .pcb-panel {
      display: flex; flex-direction: column; gap: 7px;
    }
    .pcb-monitor {
      background: #050a14;
      border: 1.5px solid #334155;
      border-radius: 11px;
      padding: 8px 10px;
      font-size: 0.74rem;
      line-height: 1.45;
    }
    .pcb-monitor.booted {
      border-color: #22c55e;
      background: #041d15;
    }
    .pcb-tray-grid {
      display: grid; grid-template-columns: 1fr 1fr; gap: 6px;
    }
    .pcb-part {
      background: #162032;
      border: 1.5px solid #334155;
      border-radius: 10px;
      padding: 7px 6px;
      color: #e2e8f0;
      text-align: center;
      cursor: pointer; touch-action: manipulation;
      transition: transform 0.1s ease, border-color 0.15s ease;
    }
    .pcb-part:active { transform: scale(0.96); }
    .pcb-part.sel {
      background: rgba(2, 132, 199, 0.34);
      border-color: #38bdf8;
      box-shadow: 0 0 12px rgba(56, 189, 248, 0.4);
    }
    .pcb-part:disabled { opacity: 0.42; cursor: default; }

    .pcb-pwr-btn {
      width: 100%; border: none; border-radius: 11px;
      padding: 10px 12px; font-weight: 900; font-size: 0.82rem;
      cursor: pointer; touch-action: manipulation;
      background: linear-gradient(135deg, #22c55e, #15803d);
      color: #022c22;
      box-shadow: 0 6px 18px rgba(34, 197, 94, 0.4);
    }
    .pcb-pwr-btn:disabled {
      background: #1e293b; color: #64748b; box-shadow: none; cursor: default;
    }
    .pcb-hint {
      font-size: 0.73rem; font-weight: 700; text-align: center;
      color: #7dd3fc; min-height: 18px;
    }

    @keyframes pcbSpin { to { transform: rotate(360deg); } }
    @keyframes pcbBlink { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }
    @keyframes pcbPulseErr {
      0%, 100% { box-shadow: 0 0 8px rgba(239, 68, 68, 0.3); }
      50% { box-shadow: 0 0 18px rgba(239, 68, 68, 0.72); }
    }
  `;
  document.head.appendChild(s);
}

export function closePCBenchModal() {
  if (activeBenchEl) {
    activeBenchEl.remove();
    activeBenchEl = null;
  }
}

export function openPCBenchModal({
  onComplete = () => {},
  onClose = () => {}
} = {}) {
  closePCBenchModal();
  injectBenchStyles();
  ausbildungSystem.ensure();

  const daily = getDailyBenchState();
  const paidAvailable = daily.count < daily.maxPaid;
  const orderIdx = (daily.totalRepairs + daily.today) % REPAIR_ORDERS.length;
  const order = REPAIR_ORDERS[orderIdx];

  // Interactive workbench state
  const screws = [true, true, true, true];
  let glassRemoved = false;
  let faultState = 'broken'; // 'broken' | 'empty' | 'fixed'
  let selectedPartId = null;
  let poweredOn = false;
  let hintMsg = '🔩 الخطوة 1: اضغط على البراغي الـ 4 في زوايا الغطاء الزجاجي لفكّها!';

  const finishClose = () => {
    closePCBenchModal();
    onClose();
  };

  const backdrop = document.createElement('div');
  backdrop.className = 'pcb-backdrop';
  backdrop.addEventListener('pointerdown', (e) => e.stopPropagation());
  backdrop.addEventListener('pointermove', (e) => e.stopPropagation());
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) finishClose();
  });

  const shell = document.createElement('div');
  shell.className = 'pcb-shell';
  shell.dir = 'rtl';
  backdrop.appendChild(shell);
  document.body.appendChild(backdrop);
  activeBenchEl = backdrop;

  const currentStage = () => {
    if (poweredOn) return 5;
    if (faultState === 'fixed') return 4;
    if (faultState === 'empty') return 3;
    if (glassRemoved) return 2;
    return 1;
  };

  const renderSlot = (slotKey, icon, healthyName, extraStyle = '') => {
    const isTarget = order.faultSlot === slotKey;
    let cls = 'pcb-slot';
    let label = healthyName;
    let sub = '✓ سليم';

    if (isTarget) {
      if (faultState === 'broken') {
        cls += ' fault';
        label = order.faultLabel;
        sub = 'اضغط للفك ⏏';
      } else if (faultState === 'empty') {
        cls += selectedPartId ? ' empty ready' : ' empty';
        label = 'منفذ فارغ';
        sub = selectedPartId ? 'اضغط للتركيب ⚡' : 'اختر البديل ⬅';
      } else {
        cls += ' healthy';
        const part = PARTS_TRAY.find((p) => p.id === order.correctPartId);
        label = part ? part.name : healthyName;
        sub = '✓ راكب وجاهز';
      }
    } else if (poweredOn) {
      cls += ' healthy';
    }

    return `
      <button type="button" class="${cls}" data-slot="${slotKey}" style="${extraStyle}">
        <span style="font-size:1.02rem;">${icon}</span>
        <span>${label}</span>
        <span style="font-size:0.62rem; opacity:0.85;">${sub}</span>
      </button>
    `;
  };

  const completeRepair = () => {
    poweredOn = true;
    playBenchSfx('power');

    const c = ausbildungSystem.ensure();
    const p = gameState.state.player;
    const meta = (gameState.state.meta = gameState.state.meta || {});
    meta.pcRepairsDone = (Number(meta.pcRepairsDone) || 0) + 1;

    if (paidAvailable) {
      meta.pcBenchCount = (Number(meta.pcBenchCount) || 0) + 1;
      const mult =
        1 +
        (ausbildungSystem.hasUpgrade('dual_monitor') ? 0.15 : 0) +
        (ausbildungSystem.hasUpgrade('thinkpad') ? 0.25 : 0);
      const earnedPay = Math.round(order.pay * (ausbildungSystem.hasUpgrade('thinkpad') ? 1.15 : 1));
      const earnedXp = Math.round(order.xp * mult);

      p.money = Math.round(((p.money || 0) + earnedPay) * 100) / 100;
      c.xp += earnedXp;
      c.trust = Math.min(100, c.trust + order.trust);
      meta.ausbildungXp = c.xp;
      ausbildungSystem.addTransaction(`🔧 صيانة PC (${order.ticketNo})`, earnedPay);

      if (p.needs) {
        p.needs.energy = Math.max(5, (p.needs.energy ?? 80) - 10);
        p.needs.mood = Math.min(100, (p.needs.mood ?? 75) + 8);
      }
      timeSystem.advanceMinutes(30);
      hintMsg = `🎉 إقلاع ناجح! ربحت +${earnedPay} € · +${earnedXp} XP · +${order.trust}% ثقة الشركة!`;
      eventBus.emit('ui:toast', hintMsg);
    } else {
      c.xp += 8;
      meta.ausbildungXp = c.xp;
      hintMsg = '🎉 إقلاع ناجح (تدريب حر +8 XP) — العقود المدفوعة تتجدد غداً!';
      eventBus.emit('ui:toast', hintMsg);
    }

    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');
    onComplete({ order });
    render();
  };

  const render = () => {
    const stg = currentStage();
    const screwsLeft = screws.filter(Boolean).length;
    const leds = ['DRAM', 'BOOT', 'VGA', 'PWR'];

    shell.innerHTML = `
      <div class="pcb-header">
        <div class="pcb-title">🔧 طاولة صيانة الهاردوير · ${order.ticketNo}</div>
        <div class="pcb-steps">
          <span class="pcb-step-dot ${stg > 1 ? 'done' : 'active'}">1 فتح</span>
          <span class="pcb-step-dot ${stg > 2 ? 'done' : stg === 2 ? 'active' : ''}">2 فك</span>
          <span class="pcb-step-dot ${stg > 3 ? 'done' : stg === 3 ? 'active' : ''}">3 تركيب</span>
          <span class="pcb-step-dot ${stg >= 5 ? 'done' : stg === 4 ? 'active' : ''}">4 تشغيل</span>
        </div>
        <button type="button" class="pcb-close" id="pcb-close">✕</button>
      </div>

      <div class="pcb-grid">
        <!-- LEFT: Interactive PC Tower Chassis -->
        <div class="pcb-case ${poweredOn ? 'powered' : ''}">
          <div class="pcb-mobo">
            <div class="pcb-led-strip">
              <span style="color:#94a3b8;">EZ-DEBUG LED</span>
              <div class="pcb-led-group">
                ${leds
                  .map((l) => {
                    const isErr = l === order.debugLed && faultState !== 'fixed';
                    const isOk = poweredOn || (l === order.debugLed && faultState === 'fixed');
                    return `<span class="pcb-led ${isErr ? 'err' : isOk ? 'ok' : ''}"><span class="dot"></span>${l}</span>`;
                  })
                  .join('')}
              </div>
            </div>

            <div class="pcb-slot pcb-slot-cpu">
              <div class="pcb-fan"></div>
              <span style="font-size:0.65rem; color:#94a3b8;">CPU Cooler · Ryzen 7</span>
            </div>

            ${renderSlot('ram', '🧩', 'RAM DDR5')}
            ${renderSlot('ssd', '💾', 'M.2 NVMe SSD')}
            ${renderSlot('psu', '⚡', 'PSU 24-Pin')}
            ${renderSlot('gpu', '🎮', 'RTX Graphics Card', 'grid-column: 1 / -1; flex-direction: row; gap: 10px;')}
          </div>

          <div class="pcb-glass ${glassRemoved ? 'removed' : ''}">
            ${screws
              .map(
                (on, idx) =>
                  `<button type="button" class="pcb-screw ${['tl', 'tr', 'bl', 'br'][idx]} ${on ? '' : 'out'}" data-screw="${idx}">+</button>`
              )
              .join('')}
            ${
              screwsLeft === 0
                ? `<button type="button" class="pcb-slide-btn" id="pcb-remove-glass">🖐️ سحب الغطاء الزجاجي</button>`
                : `<div style="background:rgba(2,6,23,0.82); padding:7px 12px; border-radius:10px; font-size:0.75rem; font-weight:800; border:1px solid rgba(56,189,248,0.45);">
                    🔩 فكّ البراغي الـ ${screwsLeft} بالزوايا أولاً
                  </div>`
            }
          </div>
        </div>

        <!-- RIGHT: Diagnostic Monitor, Parts Tray & Power -->
        <div class="pcb-panel">
          <div class="pcb-monitor ${poweredOn ? 'booted' : ''}">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
              <strong style="color:${poweredOn ? '#4ade80' : '#fbbf24'}; font-size:0.76rem;">
                ${poweredOn ? '🟢 SYSTEM BOOT OK' : `📋 ${order.client}`}
              </strong>
              <span style="color:#4ade80; font-weight:900; font-size:0.74rem;">
                ${paidAvailable ? `+${order.pay} €` : 'تدريب'}
              </span>
            </div>
            <div style="color:${poweredOn ? '#bbf7d0' : '#cbd5e1'}; font-family:${poweredOn ? 'monospace' : 'inherit'};">
              ${poweredOn ? `> BIOS POST: 1 BEEP (OK)<br>> ${order.bootLine}` : order.symptomAr}
            </div>
          </div>

          <div style="font-size:0.71rem; font-weight:800; color:#94a3b8;">
            🧰 طاولة القطع البديلة (${daily.count}/${daily.maxPaid} عقود اليوم · إجمالي: ${Number(gameState.state.meta?.pcRepairsDone) || 0}):
          </div>
          <div class="pcb-tray-grid">
            ${PARTS_TRAY.map((pt) => {
              const sel = selectedPartId === pt.id;
              const disabled = faultState !== 'empty' || poweredOn;
              return `
                <button type="button" class="pcb-part ${sel ? 'sel' : ''}" data-part="${pt.id}" ${disabled ? 'disabled' : ''}>
                  <div style="font-size:1rem;">${pt.icon}</div>
                  <div style="font-size:0.71rem; font-weight:800;">${pt.name}</div>
                  <div style="font-size:0.61rem; color:#94a3b8;">${pt.spec}</div>
                </button>
              `;
            }).join('')}
          </div>

          ${
            poweredOn
              ? `<button type="button" class="pcb-pwr-btn" id="pcb-done-close">✅ تسليم الجهاز واستلام المكافأة</button>`
              : `<button type="button" class="pcb-pwr-btn" id="pcb-power-btn" ${faultState !== 'fixed' ? 'disabled' : ''}>
                  ⏻ تشغيل زر الباور واختبار الإقلاع (POST)
                </button>`
          }
          <div class="pcb-hint">${hintMsg}</div>
        </div>
      </div>
    `;

    shell.querySelector('#pcb-close')?.addEventListener('click', finishClose);
    shell.querySelector('#pcb-done-close')?.addEventListener('click', finishClose);

    // 1. Unscrew corner screws
    shell.querySelectorAll('[data-screw]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.screw);
        if (!screws[i]) return;
        screws[i] = false;
        playBenchSfx('screw');
        const rem = screws.filter(Boolean).length;
        hintMsg = rem === 0
          ? '✨ ممتاز! اسحب الغطاء الزجاجي الآن للوصول للمذربورد.'
          : `🔩 باقي ${rem} براغي لفك الغطاء.`;
        render();
      });
    });

    // 2. Slide off glass panel
    shell.querySelector('#pcb-remove-glass')?.addEventListener('click', () => {
      glassRemoved = true;
      playBenchSfx('glass');
      hintMsg = `🔍 لمبة ${order.debugLed} حمراء! اضغط عالقطعة العطلانة (الحمراء) لفكّها.`;
      render();
    });

    // 3. Interact with motherboard hardware slots
    shell.querySelectorAll('[data-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!glassRemoved || poweredOn) return;
        const slot = btn.dataset.slot;
        if (slot !== order.faultSlot) {
          playBenchSfx('wrong');
          hintMsg = `⚠️ هي القطعة سليمة! ركّز على عطل لمبة ${order.debugLed} (المحددة بالأحمر).`;
          render();
          return;
        }

        if (faultState === 'broken') {
          faultState = 'empty';
          playBenchSfx('unplug');
          hintMsg = '🧰 فكّيت القطعة العطلانة! اختر القطعة البديلة المناسبة من الطاولة واضغط عالمنفذ الفارغ.';
          render();
        } else if (faultState === 'empty') {
          if (!selectedPartId) {
            playBenchSfx('wrong');
            hintMsg = '👈 اختر قطعة بديلة من طاولة القطع أولاً!';
            render();
            return;
          }
          if (selectedPartId !== order.correctPartId) {
            playBenchSfx('wrong');
            hintMsg = '❌ هي القطعة مو متوافقة مع هاد المنفذ — جرّب القطعة الصح!';
            selectedPartId = null;
            render();
            return;
          }
          faultState = 'fixed';
          selectedPartId = null;
          playBenchSfx('snap');
          hintMsg = '✅ ركبت القطعة بمكانها الصح (Click)! اكبس زر الباور ⏻ لاختبار الإقلاع.';
          render();
        }
      });
    });

    // 4. Pick replacement part from workshop tray
    shell.querySelectorAll('[data-part]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (faultState !== 'empty' || poweredOn) return;
        selectedPartId = btn.dataset.part;
        playBenchSfx('screw');
        hintMsg = '⚡ ممتاز — اضغط الآن على المنفذ الفارغ المتقطع لتركيب القطعة!';
        render();
      });
    });

    // 5. Power ON & BIOS POST test
    shell.querySelector('#pcb-power-btn')?.addEventListener('click', () => {
      if (faultState !== 'fixed' || poweredOn) return;
      completeRepair();
    });
  };

  render();
}
