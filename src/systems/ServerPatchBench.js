import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { ausbildungSystem } from './AusbildungSystem.js';

/* ============================================================================
 * ServerPatchBench.js
 * Tactile 19" Server Rack, RJ45 Patch Panel Cabling & Firewall Workbench:
 *  - Tap a Switch Port -> Tap its matching Patch Panel Socket to snap a
 *    curved animated SVG RJ45 patch cable between them (live data pulses!)
 *  - Configure real Linux Firewall (UFW) ports: ALLOW required services and
 *    BLOCK insecure ports (like Telnet 23 / exposed DB)
 *  - Run live Terminal Diagnostics (ping / traceroute / ufw status)
 *  - 4 escalating German IT Network Contracts (+85 € up to +185 € & XP!)
 * Zero edits to existing scene files.
 * ============================================================================ */

let activePatchEl = null;
let patchAudio = null;

function playPatchSfx(type) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!patchAudio) patchAudio = new Ctx();
    if (patchAudio.state === 'suspended') patchAudio.resume();
    const ctx = patchAudio;
    const now = ctx.currentTime;

    const tone = (freq, dur, vol = 0.08, wave = 'sine', delay = 0, freqEnd = null) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + delay);
      if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, now + delay + dur);
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.exponentialRampToValueAtTime(vol, now + delay + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.02);
    };

    if (type === 'pick') {
      tone(520, 0.05, 0.06, 'triangle', 0, 720);
    } else if (type === 'plug') {
      // Crisp RJ45 clip snap!
      tone(340, 0.04, 0.09, 'square', 0, 820);
      tone(1260, 0.06, 0.07, 'triangle', 0.03, 1540);
    } else if (type === 'unplug') {
      tone(420, 0.06, 0.07, 'triangle', 0, 210);
    } else if (type === 'toggle') {
      tone(680, 0.04, 0.06, 'square', 0, 520);
    } else if (type === 'fail') {
      tone(220, 0.14, 0.09, 'sawtooth', 0, 155);
      tone(175, 0.18, 0.08, 'sawtooth', 0.13, 130);
    } else if (type === 'success') {
      tone(523.25, 0.09, 0.08, 'triangle', 0);
      tone(659.25, 0.09, 0.08, 'triangle', 0.09);
      tone(783.99, 0.11, 0.09, 'triangle', 0.18);
      tone(1046.5, 0.22, 0.10, 'triangle', 0.28);
    }
  } catch {
    // Ignore audio errors
  }
}

const NETWORK_CONTRACTS = [
  {
    id: 'technova_lan',
    code: '#NET-101',
    client: 'TechNova IT — طابق المبرمجين',
    tierAr: 'مبتدئ',
    minDone: 0,
    pay: 85,
    xp: 35,
    trust: 5,
    briefAr: 'وصّل كابلات السويتش بمخارج الـ Patch Panel المطابقة، وافتح منفذي HTTPS و DNS بالـ Firewall.',
    topPorts: [
      { id: 'wan',  label: 'WAN-IN',  vlan: 'UPLINK', color: '#38bdf8' },
      { id: 'dev',  label: 'VLAN-10', vlan: 'DEV-PC', color: '#4ade80' },
      { id: 'voip', label: 'VLAN-20', vlan: 'PHONE',  color: '#fbbf24' },
      { id: 'nas',  label: 'VLAN-30', vlan: 'BACKUP', color: '#c084fc' }
    ],
    // Shuffled bottom wall jacks (matches topPorts via targetId)
    bottomJacks: [
      { id: 'j0', targetId: 'voip', label: 'VOIP-TEL',  hint: 'VLAN-20' },
      { id: 'j1', targetId: 'wan',  label: 'GLASFASER', hint: 'UPLINK'  },
      { id: 'j2', targetId: 'nas',  label: 'NAS-RAID',  hint: 'VLAN-30' },
      { id: 'j3', targetId: 'dev',  label: 'AZUBI-DEV', hint: 'VLAN-10' }
    ],
    firewallRules: [
      { port: '443', name: 'HTTPS (Web)',   required: true,  initial: false },
      { port: '53',  name: 'DNS (Resolve)', required: true,  initial: false },
      { port: '23',  name: 'TELNET (خطر!)', required: false, initial: true  },
      { port: '22',  name: 'SSH (Admin)',   required: true,  initial: true  }
    ],
    pingHost: 'gateway.technova.de'
  },
  {
    id: 'kanzlei_vlan',
    code: '#NET-204',
    client: 'Kanzlei Weber — عزل شبكة المحاسبة',
    tierAr: 'متوسط',
    minDone: 0,
    pay: 115,
    xp: 48,
    trust: 6,
    briefAr: 'عزل شبكة المحاسبة وتوصيل الـ VPN! وصّل جميع الكابلات، فعّل HTTPS/VPN/DNS وأغلق Telnet و SMB المكشوف.',
    topPorts: [
      { id: 'fw',   label: 'DMZ-FW',  vlan: 'ISP',    color: '#38bdf8' },
      { id: 'acc',  label: 'VLAN-40', vlan: 'DATEV',  color: '#f97316' },
      { id: 'vpn',  label: 'WG-VPN',  vlan: 'REMOTE', color: '#4ade80' },
      { id: 'prt',  label: 'VLAN-50', vlan: 'DRUCK',  color: '#facc15' }
    ],
    bottomJacks: [
      { id: 'j0', targetId: 'prt', label: 'PRINTER',   hint: 'VLAN-50' },
      { id: 'j1', targetId: 'acc', label: 'BUCHHALT',  hint: 'VLAN-40' },
      { id: 'j2', targetId: 'fw',  label: 'TELEKOM',   hint: 'ISP'     },
      { id: 'j3', targetId: 'vpn', label: 'WIREGUARD', hint: 'REMOTE'  }
    ],
    firewallRules: [
      { port: '443',   name: 'HTTPS (DATEV)', required: true,  initial: false },
      { port: '51820', name: 'WireGuard VPN', required: true,  initial: false },
      { port: '445',   name: 'SMB WAN (خطر)', required: false, initial: true  },
      { port: '23',    name: 'TELNET (خطر)',  required: false, initial: true  }
    ],
    pingHost: 'datev-vpn.weber-kanzlei.de'
  },
  {
    id: 'cloud_cluster',
    code: '#NET-308',
    client: 'Berlin Cloud GmbH — ربط سيرفر قواعد البيانات',
    tierAr: 'متقدم',
    minDone: 1,
    pay: 145,
    xp: 60,
    trust: 7,
    briefAr: 'ربط Load Balancer بسيرفر API وقاعدة PostgreSQL الداخلية مع إغلاق بورت FTP غير المشفّر.',
    topPorts: [
      { id: 'lb',  label: 'NGINX-LB', vlan: 'EDGE',    color: '#38bdf8' },
      { id: 'api', label: 'NODE-API', vlan: 'APP',     color: '#4ade80' },
      { id: 'db',  label: 'PG-SQL',   vlan: 'DB-PRIV', color: '#c084fc' },
      { id: 'mon', label: 'GRAFANA',  vlan: 'METRICS', color: '#fbbf24' }
    ],
    bottomJacks: [
      { id: 'j0', targetId: 'db',  label: 'DB-NODE-1', hint: 'DB-PRIV' },
      { id: 'j1', targetId: 'mon', label: 'PROMETH',   hint: 'METRICS' },
      { id: 'j2', targetId: 'api', label: 'K8S-POD',   hint: 'APP'     },
      { id: 'j3', targetId: 'lb',  label: 'CF-EDGE',   hint: 'EDGE'    }
    ],
    firewallRules: [
      { port: '443',  name: 'HTTPS TLS 1.3',  required: true,  initial: false },
      { port: '5432', name: 'PostgreSQL LAN', required: true,  initial: false },
      { port: '21',   name: 'FTP Plain (خطر)',required: false, initial: true  },
      { port: '22',   name: 'SSH Key-Only',   required: true,  initial: false }
    ],
    pingHost: 'api-prod.berlin-cloud.de'
  },
  {
    id: 'ddos_failover',
    code: '#NET-412',
    client: '🚨 طوارئ: Rechenzentrum Frankfurt Failover',
    tierAr: 'خبير IT',
    minDone: 2,
    pay: 185,
    xp: 75,
    trust: 9,
    briefAr: 'سيرفر الإنتاج وقع! حوّل كابلات المسار الاحتياطي فوراً، فعّل BGP/HTTPS/SSH واحظر هجوم RDP و Telnet!',
    topPorts: [
      { id: 'bgp', label: 'BGP-CORE', vlan: 'DE-CIX',  color: '#ef4444' },
      { id: 'ha',  label: 'HA-SYNC',  vlan: 'CLUSTER', color: '#38bdf8' },
      { id: 'sec', label: 'SIEM-LOG', vlan: 'SOC',     color: '#4ade80' },
      { id: 'san', label: 'SAN-10G',  vlan: 'STORAGE', color: '#facc15' }
    ],
    bottomJacks: [
      { id: 'j0', targetId: 'san', label: 'NVME-SAN',  hint: 'STORAGE' },
      { id: 'j1', targetId: 'bgp', label: 'DE-CIX-FF', hint: 'DE-CIX'  },
      { id: 'j2', targetId: 'sec', label: 'WAZUH-SOC', hint: 'SOC'     },
      { id: 'j3', targetId: 'ha',  label: 'FAILOVER',  hint: 'CLUSTER' }
    ],
    firewallRules: [
      { port: '443',  name: 'HTTPS Failover', required: true,  initial: false },
      { port: '179',  name: 'BGP Routing',    required: true,  initial: false },
      { port: '3389', name: 'RDP WAN (هجوم!)',required: false, initial: true  },
      { port: '23',   name: 'TELNET (خطر)',   required: false, initial: true  }
    ],
    pingHost: 'core-ffm.de-cix.net'
  }
];

function getNetDailyState() {
  const today = Number(gameState.state.time?.day) || 1;
  const meta = (gameState.state.meta = gameState.state.meta || {});
  if (meta.netBenchDay !== today) {
    meta.netBenchDay = today;
    meta.netBenchCount = 0;
  }
  return {
    today,
    count: Number(meta.netBenchCount) || 0,
    maxPaid: 3,
    totalDone: Number(meta.netContractsDone) || 0
  };
}

function injectPatchStyles() {
  if (document.getElementById('azubi-patchbench-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-patchbench-styles';
  s.textContent = `
    .spb-launch-btn {
      position: fixed;
      z-index: 44;
      height: 34px;
      padding: 0 11px;
      border-radius: 11px;
      border: 1px solid rgba(56, 189, 248, 0.56);
      background: rgba(15, 23, 42, 0.84);
      backdrop-filter: blur(8px);
      color: #bae6fd;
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
    body.azubi-clean-hud .spb-launch-btn {
      opacity: 0.08 !important;
      pointer-events: none !important;
    }

    .spb-backdrop {
      position: fixed; inset: 0; z-index: 9730;
      background: rgba(2, 6, 23, 0.89);
      backdrop-filter: blur(10px);
      display: flex; align-items: center; justify-content: center;
      padding: 8px;
      pointer-events: auto !important;
      user-select: none; -webkit-user-select: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .spb-backdrop * { box-sizing: border-box; }
    .spb-shell {
      width: min(820px, 98vw);
      max-height: 94dvh;
      display: flex; flex-direction: column;
      background: linear-gradient(155deg, #070d19 0%, #111c33 100%);
      border: 1.5px solid rgba(56, 189, 248, 0.48);
      border-radius: 18px;
      overflow: hidden;
      box-shadow: 0 28px 72px rgba(0, 0, 0, 0.85);
    }
    .spb-head {
      display: flex; justify-content: space-between; align-items: center; gap: 8px;
      padding: 8px 14px;
      background: #040811;
      border-bottom: 1px solid rgba(148, 163, 184, 0.22);
    }
    .spb-close {
      background: rgba(239, 68, 68, 0.24); color: #fecaca;
      border: 1px solid rgba(239, 68, 68, 0.48);
      border-radius: 8px; padding: 3px 10px; font-weight: 800; cursor: pointer;
    }

    /* Contract Selector Pills */
    .spb-contracts {
      display: flex; gap: 6px; padding: 7px 12px;
      background: rgba(15, 23, 42, 0.72);
      border-bottom: 1px solid rgba(148, 163, 184, 0.15);
      overflow-x: auto;
    }
    .spb-ct-btn {
      border: 1px solid #334155; background: #162032; color: #cbd5e1;
      border-radius: 9px; padding: 5px 10px;
      font-size: 0.71rem; font-weight: 800; white-space: nowrap;
      cursor: pointer; touch-action: manipulation;
    }
    .spb-ct-btn.active {
      background: rgba(2, 132, 199, 0.34);
      border-color: #38bdf8; color: #fff;
    }
    .spb-ct-btn:disabled { opacity: 0.42; cursor: default; }

    .spb-main {
      display: grid;
      grid-template-columns: 1.18fr 0.82fr;
      gap: 10px;
      padding: 10px 12px;
      overflow-y: auto;
      flex: 1;
    }
    @media (max-width: 640px) {
      .spb-main { grid-template-columns: 1fr; }
    }

    /* 19-inch Metal Server Rack Chassis */
    .spb-rack {
      background: #090e18;
      border: 2.5px solid #334155;
      border-radius: 13px;
      padding: 9px;
      display: flex; flex-direction: column;
      box-shadow: inset 0 0 28px rgba(0, 0, 0, 0.85);
    }
    .spb-unit {
      background: linear-gradient(180deg, #1e293b 0%, #0f172a 100%);
      border: 1.5px solid #475569;
      border-radius: 9px;
      padding: 6px;
    }
    .spb-unit-lbl {
      display: flex; justify-content: space-between; align-items: center;
      font-family: ui-monospace, Consolas, monospace;
      font-size: 0.62rem; font-weight: 800; color: #94a3b8;
      margin-bottom: 5px; padding: 0 3px;
      direction: ltr;
    }
    .spb-ports-row {
      display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px;
      direction: ltr;
    }
    .spb-port {
      position: relative;
      background: #060b14;
      border: 1.5px solid #334155;
      border-radius: 8px;
      padding: 6px 3px;
      color: #e2e8f0;
      text-align: center;
      cursor: pointer; touch-action: manipulation;
      transition: transform 0.1s ease, border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .spb-port:active { transform: scale(0.95); }
    .spb-port.selected {
      border-color: #ffffff;
      box-shadow: 0 0 14px var(--pcol, #38bdf8);
      background: rgba(56, 189, 248, 0.18);
    }
    .spb-port.linked {
      border-color: var(--pcol, #4ade80);
      background: rgba(20, 83, 45, 0.22);
    }
    .spb-rj45 {
      width: 24px; height: 18px; margin: 3px auto 0;
      background: #020617;
      border: 1.5px solid #475569;
      border-radius: 3px;
      position: relative;
    }
    .spb-rj45::after {
      content: ''; position: absolute; bottom: 2px; left: 4px; right: 4px; height: 4px;
      background: repeating-linear-gradient(90deg, #eab308 0 2px, transparent 2px 3.5px);
    }
    .spb-led {
      position: absolute; top: 4px; right: 4px;
      width: 6px; height: 6px; border-radius: 50%;
      background: #334155;
    }
    .spb-led.on {
      background: #22c55e;
      box-shadow: 0 0 7px #22c55e;
    }
    .spb-led.err {
      background: #ef4444;
      box-shadow: 0 0 7px #ef4444;
    }

    /* SVG Curved Cable Bay */
    .spb-cable-bay {
      position: relative;
      height: 82px;
      width: 100%;
      overflow: visible;
    }
    .spb-cable-svg {
      width: 100%; height: 100%;
      display: block;
      overflow: visible;
    }
    .spb-pulse-line {
      stroke-dasharray: 8 14;
      animation: spbFlow 0.85s linear infinite;
    }
    @keyframes spbFlow {
      from { stroke-dashoffset: 22; }
      to { stroke-dashoffset: 0; }
    }

    /* Right Side: Firewall & Diagnostics Terminal */
    .spb-side {
      display: flex; flex-direction: column; gap: 7px;
    }
    .spb-fw-box {
      background: rgba(15, 23, 42, 0.86);
      border: 1px solid #334155;
      border-radius: 11px; padding: 8px 9px;
    }
    .spb-fw-row {
      display: flex; justify-content: space-between; align-items: center; gap: 6px;
      padding: 4px 0;
      border-bottom: 1px dashed rgba(148, 163, 184, 0.16);
      font-size: 0.72rem;
    }
    .spb-fw-row:last-child { border-bottom: none; }
    .spb-fw-toggle {
      border: none; border-radius: 7px; padding: 4px 9px;
      font-size: 0.68rem; font-weight: 900; cursor: pointer;
      min-width: 68px; touch-action: manipulation;
    }
    .spb-fw-toggle.allow { background: rgba(22, 163, 74, 0.28); color: #86efac; border: 1px solid #22c55e; }
    .spb-fw-toggle.block { background: rgba(220, 38, 38, 0.28); color: #fecaca; border: 1px solid #ef4444; }

    .spb-term {
      background: #030711;
      border: 1.5px solid #1e293b;
      border-radius: 10px;
      padding: 7px 9px;
      font-family: ui-monospace, Consolas, monospace;
      font-size: 0.67rem;
      line-height: 1.48;
      color: #94a3b8;
      min-height: 76px;
      direction: ltr;
      text-align: left;
    }
    .spb-term.ok { border-color: #22c55e; color: #86efac; background: #031912; }
    .spb-term.err { border-color: #ef4444; color: #fca5a5; }

    .spb-run-btn {
      width: 100%; border: none; border-radius: 11px;
      padding: 10px 12px; font-weight: 900; font-size: 0.81rem;
      cursor: pointer; touch-action: manipulation;
      background: linear-gradient(135deg, #38bdf8, #0284c7);
      color: #020617;
      box-shadow: 0 6px 20px rgba(56, 189, 248, 0.36);
    }
    .spb-run-btn.done {
      background: linear-gradient(135deg, #4ade80, #16a34a);
      color: #022c22;
    }
  `;
  document.head.appendChild(s);
}

export function closeServerPatchModal() {
  if (activePatchEl) {
    activePatchEl.remove();
    activePatchEl = null;
  }
}

export function openServerPatchModal({ onComplete = () => {}, onClose = () => {} } = {}) {
  closeServerPatchModal();
  injectPatchStyles();
  ausbildungSystem.ensure();

  let contractIdx = 0;
  let selectedTopIdx = null;
  let links = {}; // topIdx -> bottomIdx
  let fwState = {};
  let termState = 'idle'; // 'idle' | 'err' | 'ok'
  let termLines = [];
  let completed = false;

  const loadContract = (idx) => {
    contractIdx = idx;
    const ct = NETWORK_CONTRACTS[contractIdx];
    selectedTopIdx = null;
    links = {};
    fwState = {};
    ct.firewallRules.forEach((r) => {
      fwState[r.port] = Boolean(r.initial);
    });
    termState = 'idle';
    completed = false;
    termLines = [
      `$ ssh admin@${ct.pingHost}`,
      `> Waiting for 4/4 Patch Panel RJ45 links & UFW policy...`
    ];
  };

  loadContract(0);

  const finishClose = () => {
    closeServerPatchModal();
    onClose();
  };

  const backdrop = document.createElement('div');
  backdrop.className = 'spb-backdrop';
  backdrop.addEventListener('pointerdown', (e) => e.stopPropagation());
  backdrop.addEventListener('pointermove', (e) => e.stopPropagation());
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) finishClose();
  });

  const shell = document.createElement('div');
  shell.className = 'spb-shell';
  shell.dir = 'rtl';
  backdrop.appendChild(shell);
  document.body.appendChild(backdrop);
  activePatchEl = backdrop;

  const verifyAndFinish = () => {
    const ct = NETWORK_CONTRACTS[contractIdx];
    const linkedCount = Object.keys(links).length;
    if (linkedCount < ct.topPorts.length) {
      playPatchSfx('fail');
      termState = 'err';
      termLines = [
        `$ ping -c 2 ${ct.pingHost}`,
        `! ERROR: Only ${linkedCount}/4 RJ45 cables plugged in.`,
        `> Connect all 4 Switch ports to matching Patch Panel jacks!`
      ];
      render();
      return;
    }

    // Check every cable routing match
    const wrongCables = [];
    ct.topPorts.forEach((tp, ti) => {
      const bi = links[ti];
      const bj = ct.bottomJacks[bi];
      if (!bj || bj.targetId !== tp.id) {
        wrongCables.push(`${tp.label} ≠ ${bj?.label || '?'}`);
      }
    });

    if (wrongCables.length > 0) {
      playPatchSfx('fail');
      termState = 'err';
      termLines = [
        `$ traceroute ${ct.pingHost}`,
        `! VLAN MISMATCH: ${wrongCables.slice(0, 2).join(' | ')}`,
        `> Tap a wrong port to unplug & match the VLAN tag!`
      ];
      render();
      return;
    }

    // Check Firewall rules
    const badRules = ct.firewallRules.filter((r) => Boolean(fwState[r.port]) !== Boolean(r.required));
    if (badRules.length > 0) {
      playPatchSfx('fail');
      termState = 'err';
      const first = badRules[0];
      termLines = [
        `$ ufw status verbose`,
        `! SECURITY AUDIT FAILED on Port ${first.port} (${first.name})`,
        first.required
          ? `> Port ${first.port} MUST be ALLOWED for service to reach host.`
          : `> Port ${first.port} is a security vulnerability — BLOCK it!`
      ];
      render();
      return;
    }

    // SUCCESS!
    completed = true;
    termState = 'ok';
    playPatchSfx('success');

    const daily = getNetDailyState();
    const meta = (gameState.state.meta = gameState.state.meta || {});
    meta.netContractsDone = (Number(meta.netContractsDone) || 0) + 1;

    const c = ausbildungSystem.ensure();
    const p = gameState.state.player;
    const paidAvailable = daily.count < daily.maxPaid;

    if (paidAvailable) {
      meta.netBenchCount = (Number(meta.netBenchCount) || 0) + 1;
      const bonusMult = ausbildungSystem.hasUpgrade('thinkpad') ? 1.15 : 1.0;
      const earnedPay = Math.round(ct.pay * bonusMult);
      const earnedXp = Math.round(ct.xp * (ausbildungSystem.hasUpgrade('dual_monitor') ? 1.15 : 1));

      p.money = Math.round(((p.money || 0) + earnedPay) * 100) / 100;
      c.xp += earnedXp;
      c.trust = Math.min(100, c.trust + ct.trust);
      meta.ausbildungXp = c.xp;
      ausbildungSystem.addTransaction(`🌐 عقد شبكة ${ct.code}`, earnedPay);

      if (p.needs) {
        p.needs.energy = Math.max(5, (p.needs.energy ?? 80) - 10);
        p.needs.focus = Math.min(100, (p.needs.focus ?? 70) + 6);
        p.needs.mood = Math.min(100, (p.needs.mood ?? 75) + 8);
      }
      timeSystem.advanceMinutes(35);

      termLines = [
        `$ ping -c 3 ${ct.pingHost}`,
        `64 bytes from ${ct.pingHost}: icmp_seq=1 ttl=64 time=9.4 ms`,
        `✓ 0% packet loss · UFW ACTIVE · Earned +${earnedPay} € & +${earnedXp} XP!`
      ];
      eventBus.emit('ui:toast', `🌐 عقد ${ct.code} ناجح! +${earnedPay} € · +${earnedXp} XP · +${ct.trust}% ثقة`);
    } else {
      c.xp += 10;
      meta.ausbildungXp = c.xp;
      termLines = [
        `$ ping -c 3 ${ct.pingHost}`,
        `✓ 0% packet loss · UFW ACTIVE · Lab Practice (+10 XP)`
      ];
      eventBus.emit('ui:toast', '🌐 فحص الشبكة ناجح (+10 XP) — العقود المدفوعة تتجدد غداً!');
    }

    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');
    onComplete({ contract: ct });
    render();
  };

  const renderCablesSvg = (ct) => {
    const paths = [];
    Object.entries(links).forEach(([tiStr, bi]) => {
      const ti = Number(tiStr);
      const tp = ct.topPorts[ti];
      const bj = ct.bottomJacks[bi];
      if (!tp || !bj) return;
      const x1 = 50 + ti * 100;
      const x2 = 50 + bi * 100;
      const col = tp.color || '#38bdf8';
      const d = `M ${x1} 2 C ${x1} 48, ${x2} 34, ${x2} 80`;

      paths.push(`
        <path d="${d}" fill="none" stroke="rgba(0,0,0,0.55)" stroke-width="8" stroke-linecap="round"/>
        <path d="${d}" fill="none" stroke="${col}" stroke-width="5" stroke-linecap="round"/>
        <path d="${d}" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" opacity="0.8" class="spb-pulse-line"/>
        <circle cx="${x1}" cy="3" r="4.5" fill="${col}" stroke="#0f172a" stroke-width="1.5"/>
        <circle cx="${x2}" cy="79" r="4.5" fill="${col}" stroke="#0f172a" stroke-width="1.5"/>
      `);
    });
    return `<svg class="spb-cable-svg" viewBox="0 0 400 82" preserveAspectRatio="none">${paths.join('')}</svg>`;
  };

  const render = () => {
    const ct = NETWORK_CONTRACTS[contractIdx];
    const daily = getNetDailyState();
    const linkedBottomToTop = {};
    Object.entries(links).forEach(([ti, bi]) => {
      linkedBottomToTop[bi] = Number(ti);
    });

    shell.innerHTML = `
      <div class="spb-head">
        <div>
          <strong style="font-size:0.88rem; color:#38bdf8;">🌐 معمل الشبكات والسيرفرات (Patch Panel & Firewall)</strong>
          <span style="font-size:0.69rem; color:#94a3b8; margin-right:8px;">عقود اليوم: ${daily.count}/${daily.maxPaid} · منجز: ${daily.totalDone}</span>
        </div>
        <button type="button" class="spb-close" id="spb-close">✕</button>
      </div>

      <div class="spb-contracts">
        ${NETWORK_CONTRACTS.map((c, i) => {
          const locked = daily.totalDone < c.minDone;
          return `
            <button type="button" class="spb-ct-btn ${i === contractIdx ? 'active' : ''}" data-ct="${i}" ${locked ? 'disabled' : ''}>
              ${locked ? '🔒' : '⚡'} ${c.code} (${c.tierAr} · +${c.pay}€)
            </button>
          `;
        }).join('')}
      </div>

      <div class="spb-main">
        <!-- LEFT: 19" Switch + SVG Patch Cables + Wall Patch Panel -->
        <div class="spb-rack">
          <div style="font-size:0.74rem; color:#e2e8f0; background:rgba(2,132,199,0.16); border:1px solid rgba(56,189,248,0.32); border-radius:8px; padding:6px 9px; margin-bottom:8px; line-height:1.4;">
            <strong style="color:#7dd3fc;">${ct.client}:</strong> ${ct.briefAr}
          </div>

          <div class="spb-unit">
            <div class="spb-unit-lbl">
              <span>CISCO CATALYST 24P · CORE SWITCH [1U]</span>
              <span style="color:#4ade80;">● PWR OK</span>
            </div>
            <div class="spb-ports-row">
              ${ct.topPorts
                .map((tp, ti) => {
                  const isSel = selectedTopIdx === ti;
                  const isLinked = links[ti] !== undefined;
                  return `
                    <button type="button" class="spb-port ${isSel ? 'selected' : ''} ${isLinked ? 'linked' : ''}"
                      data-top="${ti}" style="--pcol:${tp.color};">
                      <span class="spb-led ${isLinked ? 'on' : ''}"></span>
                      <div style="font-size:0.66rem; font-weight:900; color:${tp.color};">${tp.label}</div>
                      <div style="font-size:0.59rem; color:#94a3b8;">${tp.vlan}</div>
                      <div class="spb-rj45"></div>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>

          <div class="spb-cable-bay">
            ${renderCablesSvg(ct)}
          </div>

          <div class="spb-unit">
            <div class="spb-unit-lbl">
              <span>CAT6A PATCH PANEL · RACK JACKS [1U]</span>
              <span>TAP PORT → TAP JACK</span>
            </div>
            <div class="spb-ports-row">
              ${ct.bottomJacks
                .map((bj, bi) => {
                  const linkedTi = linkedBottomToTop[bi];
                  const isLinked = linkedTi !== undefined;
                  const cableCol = isLinked ? ct.topPorts[linkedTi].color : '#64748b';
                  const isMatch = isLinked && ct.topPorts[linkedTi].id === bj.targetId;
                  return `
                    <button type="button" class="spb-port ${isLinked ? 'linked' : ''}"
                      data-bot="${bi}" style="--pcol:${cableCol};">
                      <span class="spb-led ${isLinked ? (isMatch ? 'on' : 'err') : ''}"></span>
                      <div class="spb-rj45" style="margin:0 auto 3px;"></div>
                      <div style="font-size:0.64rem; font-weight:900;">${bj.label}</div>
                      <div style="font-size:0.58rem; color:#94a3b8;">${bj.hint}</div>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        </div>

        <!-- RIGHT: UFW Firewall Rules & Live Ping Terminal -->
        <div class="spb-side">
          <div class="spb-fw-box">
            <div style="font-size:0.75rem; font-weight:900; color:#fbbf24; margin-bottom:5px;">
              🛡️ جدار الحماية (Linux UFW Firewall)
            </div>
            ${ct.firewallRules
              .map((r) => {
                const allowed = Boolean(fwState[r.port]);
                return `
                  <div class="spb-fw-row">
                    <div>
                      <strong style="color:#f8fafc; direction:ltr; display:inline-block;">:${r.port}</strong>
                      <span style="color:#cbd5e1; margin-right:4px;">${r.name}</span>
                    </div>
                    <button type="button" class="spb-fw-toggle ${allowed ? 'allow' : 'block'}" data-fw="${r.port}">
                      ${allowed ? '✓ ALLOW' : '✕ BLOCK'}
                    </button>
                  </div>
                `;
              })
              .join('')}
          </div>

          <div class="spb-term ${termState === 'ok' ? 'ok' : termState === 'err' ? 'err' : ''}">
            ${termLines.map((l) => `<div>${l}</div>`).join('')}
          </div>

          ${
            completed
              ? `<button type="button" class="spb-run-btn done" id="spb-done">✅ تسليم العقد بنجاح (إغلاق)</button>`
              : `<button type="button" class="spb-run-btn" id="spb-verify">▶ تشغيل فحص الشبكة (Ping & Verify)</button>`
          }
        </div>
      </div>
    `;

    shell.querySelector('#spb-close')?.addEventListener('click', finishClose);
    shell.querySelector('#spb-done')?.addEventListener('click', finishClose);

    shell.querySelectorAll('[data-ct]').forEach((btn) => {
      btn.addEventListener('click', () => {
        playPatchSfx('pick');
        loadContract(Number(btn.dataset.ct));
        render();
      });
    });

    shell.querySelectorAll('[data-top]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (completed) return;
        const ti = Number(btn.dataset.top);
        if (links[ti] !== undefined) {
          delete links[ti];
          selectedTopIdx = ti;
          playPatchSfx('unplug');
        } else {
          selectedTopIdx = selectedTopIdx === ti ? null : ti;
          playPatchSfx('pick');
        }
        render();
      });
    });

    shell.querySelectorAll('[data-bot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (completed) return;
        const bi = Number(btn.dataset.bot);
        const existingTop = linkedBottomToTop[bi];

        if (selectedTopIdx !== null) {
          // Disconnect any cable currently occupying this bottom jack
          if (existingTop !== undefined) delete links[existingTop];
          links[selectedTopIdx] = bi;
          selectedTopIdx = null;
          playPatchSfx('plug');
          render();
        } else if (existingTop !== undefined) {
          delete links[existingTop];
          playPatchSfx('unplug');
          render();
        }
      });
    });

    shell.querySelectorAll('[data-fw]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (completed) return;
        const port = btn.dataset.fw;
        fwState[port] = !fwState[port];
        playPatchSfx('toggle');
        render();
      });
    });

    shell.querySelector('#spb-verify')?.addEventListener('click', () => {
      if (!completed) verifyAndFinish();
    });
  };

  render();
}

export function attachServerPatchHUD(scene, renderer = null, { preset = 'interior' } = {}) {
  if (!scene || (preset !== 'interior' && preset !== 'office')) {
    return { dispose() {} };
  }

  injectPatchStyles();
  const hostParent = renderer?.domElement?.parentElement?.parentElement || document.body;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'spb-launch-btn';
  btn.dir = 'rtl';
  btn.textContent = '🌐 شبكة وسيرفر';

  if (preset === 'interior') {
    btn.style.left = '234px';
    btn.style.top = '158px';
  } else {
    // Sits cleanly right above CameraFeel buttons in TechNova / Berufsschule
    btn.style.left = '146px';
    btn.style.bottom = 'calc(64px + env(safe-area-inset-bottom, 0px))';
  }

  btn.addEventListener('pointerdown', (e) => e.stopPropagation());
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    openServerPatchModal();
  });
  hostParent.appendChild(btn);

  return {
    dispose() {
      closeServerPatchModal();
      btn.remove();
    }
  };
}
