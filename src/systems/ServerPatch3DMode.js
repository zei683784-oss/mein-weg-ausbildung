import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { ausbildungSystem } from './AusbildungSystem.js';
import {
  getRendererThermalConfig,
  isFullScreenUIOverlayOpen,
  shouldRenderFrame
} from './SmartThermalOptimizer.js';

/* ============================================================================
 * ServerPatch3DMode.js
 * True 3D Interactive 19" Server Rack, Cat6 TubeGeometry Patch Cables &
 * Mechanical UFW Firewall Switches (Replaces the 2D ServerPatchBench modal!):
 *  - Drag 1 finger to orbit and inspect the 19" rack & protruding 3D cables
 *  - Tap a 3D Switch Port -> Tap a 3D Patch Panel Jack -> drapes a curved 3D
 *    Cat6 TubeGeometry cable with RJ45 plugs & animated flowing data pulses!
 *  - Tap physical 3D metallic Firewall Toggle Switches to ALLOW / BLOCK ports
 *  - Tap the physical 3D green "PING & VERIFY" console button to run live
 *    diagnostics on the 3D CRT/LCD monitor and claim Euros + XP + Trust!
 *  - Uses class 'spb-backdrop' so SmartThermalOptimizer pauses background shadows.
 * ============================================================================ */

let activePatch3D = null;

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
    briefAr: 'وصّل كابلات الـ 4 منافذ حسب الـ VLAN، وافتح HTTPS/DNS وأغلق TELNET.',
    topPorts: [
      { id: 'wan',  label: 'WAN-IN',  vlan: 'UPLINK', color: '#38bdf8' },
      { id: 'dev',  label: 'VLAN-10', vlan: 'DEV-PC', color: '#4ade80' },
      { id: 'voip', label: 'VLAN-20', vlan: 'PHONE',  color: '#fbbf24' },
      { id: 'nas',  label: 'VLAN-30', vlan: 'BACKUP', color: '#c084fc' }
    ],
    bottomJacks: [
      { id: 'j0', targetId: 'voip', label: 'VOIP-TEL',  hint: 'VLAN-20' },
      { id: 'j1', targetId: 'wan',  label: 'GLASFASER', hint: 'UPLINK'  },
      { id: 'j2', targetId: 'nas',  label: 'NAS-RAID',  hint: 'VLAN-30' },
      { id: 'j3', targetId: 'dev',  label: 'AZUBI-DEV', hint: 'VLAN-10' }
    ],
    firewallRules: [
      { port: '443', name: 'HTTPS',   required: true,  initial: false },
      { port: '53',  name: 'DNS',     required: true,  initial: false },
      { port: '23',  name: 'TELNET!', required: false, initial: true  },
      { port: '22',  name: 'SSH',     required: true,  initial: true  }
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
    briefAr: 'وصّل كابلات المحاسبة والـ VPN، فعّل HTTPS و WireGuard واحظر SMB و TELNET.',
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
      { port: '443',   name: 'HTTPS',   required: true,  initial: false },
      { port: '51820', name: 'WG-VPN',  required: true,  initial: false },
      { port: '445',   name: 'SMB!',    required: false, initial: true  },
      { port: '23',    name: 'TELNET!', required: false, initial: true  }
    ],
    pingHost: 'datev-vpn.weber.de'
  },
  {
    id: 'cloud_cluster',
    code: '#NET-308',
    client: 'Berlin Cloud — سيرفر قواعد البيانات',
    tierAr: 'متقدم',
    minDone: 1,
    pay: 145,
    xp: 60,
    trust: 7,
    briefAr: 'اربط Load Balancer و API و PostgreSQL، وفعّل HTTPS/PGSQL/SSH وأغلق FTP.',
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
      { port: '443',  name: 'HTTPS', required: true,  initial: false },
      { port: '5432', name: 'PGSQL', required: true,  initial: false },
      { port: '21',   name: 'FTP!',  required: false, initial: true  },
      { port: '22',   name: 'SSH',   required: true,  initial: false }
    ],
    pingHost: 'api-prod.berlin-cloud.de'
  },
  {
    id: 'ddos_failover',
    code: '#NET-412',
    client: '🚨 Rechenzentrum Frankfurt Failover',
    tierAr: 'خبير IT',
    minDone: 2,
    pay: 185,
    xp: 75,
    trust: 9,
    briefAr: 'طوارئ! حوّل كابلات المسار الاحتياطي، فعّل HTTPS و BGP واحظر RDP و TELNET.',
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
      { port: '443',  name: 'HTTPS',   required: true,  initial: false },
      { port: '179',  name: 'BGP',     required: true,  initial: false },
      { port: '3389', name: 'RDP!',    required: false, initial: true  },
      { port: '23',   name: 'TELNET!', required: false, initial: true  }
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

function injectSP3DStyles() {
  if (document.getElementById('azubi-sp3d-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-sp3d-styles';
  s.textContent = `
    .sp3d-root {
      position: fixed;
      inset: 0;
      z-index: 9756;
      background: #060a12;
      overflow: hidden;
      pointer-events: auto !important;
      user-select: none;
      -webkit-user-select: none;
      touch-action: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .sp3d-canvas { position: absolute; inset: 0; z-index: 1; }
    .sp3d-canvas canvas { width: 100% !important; height: 100% !important; display: block; }

    .sp3d-top {
      position: absolute;
      top: calc(10px + env(safe-area-inset-top, 0px));
      left: 12px;
      right: 12px;
      z-index: 5;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      pointer-events: none;
    }
    .sp3d-pill {
      background: rgba(8, 13, 24, 0.88);
      border: 1px solid rgba(56, 189, 248, 0.48);
      border-radius: 12px;
      padding: 6px 12px;
      font-size: 0.75rem;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      pointer-events: auto;
      max-width: 72vw;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .sp3d-btn {
      border: 1px solid rgba(148, 163, 184, 0.42);
      background: rgba(15, 23, 42, 0.90);
      color: #f8fafc;
      border-radius: 11px;
      padding: 7px 11px;
      font-size: 0.75rem;
      font-weight: 800;
      cursor: pointer;
      pointer-events: auto;
      touch-action: manipulation;
    }
    .sp3d-btn:active { transform: scale(0.95); }
    .sp3d-btn.danger {
      background: rgba(185, 28, 28, 0.84);
      border-color: rgba(248, 113, 113, 0.65);
    }
    .sp3d-btn.success {
      background: linear-gradient(135deg, #22c55e, #15803d);
      border-color: #86efac;
      color: #022c22;
      padding: 9px 15px;
      font-size: 0.81rem;
    }

    .sp3d-bottom {
      position: absolute;
      left: 50%;
      bottom: calc(14px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%);
      z-index: 5;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 7px;
      pointer-events: none;
      width: min(560px, 94vw);
    }
    .sp3d-hint {
      background: rgba(6, 11, 22, 0.90);
      border: 1.5px solid rgba(56, 189, 248, 0.58);
      border-radius: 999px;
      padding: 6px 15px;
      font-size: 0.76rem;
      font-weight: 800;
      text-align: center;
      box-shadow: 0 8px 22px rgba(0, 0, 0, 0.55);
    }
    .sp3d-hint.ok { border-color: #4ade80; color: #86efac; }
    .sp3d-hint.err { border-color: #ef4444; color: #fca5a5; }
    .sp3d-actions {
      display: none;
      gap: 8px;
      pointer-events: auto;
    }
    .sp3d-actions.show { display: inline-flex; }
  `;
  document.head.appendChild(s);
}

class ServerPatch3DSession {
  constructor({ contractIdx = null, onClose = () => {} } = {}) {
    this.onClose = onClose;
    this._active = true;
    this._geos = [];
    this._mats = [];
    this._texs = [];

    const daily = getNetDailyState();
    const unlocked = NETWORK_CONTRACTS.filter((c) => daily.totalDone >= c.minDone);
    const maxIdx = Math.max(0, unlocked.length - 1);
    this._contractIdx =
      typeof contractIdx === 'number'
        ? Math.min(contractIdx % NETWORK_CONTRACTS.length, maxIdx)
        : daily.totalDone % (maxIdx + 1);
    this._contract = NETWORK_CONTRACTS[this._contractIdx];

    // Live interactive state
    this._selectedTop = null;
    this._links = {}; // topIdx -> bottomIdx
    this._fwState = {};
    this._contract.firewallRules.forEach((r) => {
      this._fwState[r.port] = Boolean(r.initial);
    });
    this._completed = false;
    this._termMode = 'idle'; // 'idle' | 'err' | 'ok'
    this._termLines = [
      `$ ssh admin@${this._contract.pingHost}`,
      `> 1. Tap Switch Port -> Tap Patch Jack`,
      `> 2. Flip Firewall Switches`,
      `> 3. Press Green PING Button`
    ];

    // Smooth camera orbit framing both 19" Rack (left) & 3D Terminal Console (right)
    this._yaw = 0.08;
    this._pitch = 0.06;
    this._dist = 1.68;
    this._targetYaw = 0.08;
    this._targetPitch = 0.06;
    this._targetDist = 1.68;
    this._lookAt = new THREE.Vector3(0.11, 0.56, 0.0);
    this._targetLookAt = new THREE.Vector3(0.11, 0.56, 0.0);

    // 3D References
    this._interactables = [];
    this._topPortRefs = [];
    this._botJackRefs = [];
    this._fwSwitchRefs = [];
    this._cableGroup = null;
    this._cableDynamicGeos = [];
    this._cableDynamicMats = [];
    this._cablePulses = [];
    this._pingBtnPress = 0;

    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._clock = new THREE.Clock();
    this._audioCtx = null;

    this._mount();
  }

  _g(geo) { this._geos.push(geo); return geo; }
  _m(opts) { const m = new THREE.MeshStandardMaterial(opts); this._mats.push(m); return m; }
  _bm(opts) { const m = new THREE.MeshBasicMaterial(opts); this._mats.push(m); return m; }

  _makeTex(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this._texs.push(t);
    return t;
  }

  _put(geo, mat, x, y, z, parent, rot = null) {
    const mesh = new THREE.Mesh(this._g(geo), mat);
    mesh.position.set(x, y, z);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(mesh);
    return mesh;
  }

  _tagHit(mesh, payload) {
    mesh.userData.hit = payload;
    this._interactables.push(mesh);
    return mesh;
  }

  _sfx(type) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!this._audioCtx) this._audioCtx = new Ctx();
      if (this._audioCtx.state === 'suspended') this._audioCtx.resume();
      const ctx = this._audioCtx;
      const now = ctx.currentTime;

      const tone = (f0, f1, dur, vol = 0.08, wave = 'triangle', delay = 0) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = wave;
        o.frequency.setValueAtTime(f0, now + delay);
        o.frequency.exponentialRampToValueAtTime(f1, now + delay + dur);
        g.gain.setValueAtTime(0.0001, now + delay);
        g.gain.exponentialRampToValueAtTime(vol, now + delay + 0.007);
        g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
        o.connect(g).connect(ctx.destination);
        o.start(now + delay);
        o.stop(now + delay + dur + 0.02);
      };

      if (type === 'pick') {
        tone(540, 760, 0.05, 0.06, 'triangle', 0);
      } else if (type === 'plug') {
        tone(340, 880, 0.04, 0.09, 'square', 0);
        tone(1280, 1620, 0.06, 0.07, 'triangle', 0.03);
      } else if (type === 'unplug') {
        tone(460, 210, 0.06, 0.07, 'triangle', 0);
      } else if (type === 'switch') {
        tone(760, 380, 0.035, 0.08, 'square', 0);
        tone(1120, 920, 0.03, 0.05, 'triangle', 0.02);
      } else if (type === 'fail') {
        tone(220, 155, 0.14, 0.09, 'sawtooth', 0);
        tone(175, 125, 0.18, 0.08, 'sawtooth', 0.13);
      } else if (type === 'success') {
        tone(523.25, 523.25, 0.09, 0.08, 'triangle', 0);
        tone(659.25, 659.25, 0.09, 0.08, 'triangle', 0.09);
        tone(783.99, 783.99, 0.11, 0.09, 'triangle', 0.18);
        tone(1046.5, 1046.5, 0.24, 0.10, 'triangle', 0.28);
      }
    } catch {
      // Ignore audio errors
    }
  }

  _mount() {
    injectSP3DStyles();
    ausbildungSystem.ensure();

    const daily = getNetDailyState();
    this.root = document.createElement('div');
    // Includes 'spb-backdrop' so SmartThermalOptimizer automatically pauses background shadows!
    this.root.className = 'sp3d-root spb-backdrop';
    this.root.dir = 'rtl';
    this.root.innerHTML = `
      <div class="sp3d-canvas" id="sp3d-canvas"></div>

      <div class="sp3d-top">
        <div class="sp3d-pill">
          <span style="color:#38bdf8;">🌐 ${this._contract.code}</span>
          <span>·</span>
          <span>${this._contract.client}</span>
          <span style="color:#94a3b8; font-size:0.68rem;">(${daily.count}/${daily.maxPaid})</span>
        </div>
        <div style="display:flex; gap:6px;">
          <button type="button" class="sp3d-btn" id="sp3d-cam">🔍 تقريب</button>
          <button type="button" class="sp3d-btn danger" id="sp3d-exit">✕ خروج</button>
        </div>
      </div>

      <div class="sp3d-bottom">
        <div class="sp3d-hint" id="sp3d-hint">${this._contract.briefAr}</div>
        <div class="sp3d-actions" id="sp3d-actions">
          <button type="button" class="sp3d-btn success" id="sp3d-next">⚡ استلام عقد شبكة تالي</button>
          <button type="button" class="sp3d-btn" id="sp3d-done-exit">✅ العودة للمكتب</button>
        </div>
      </div>
    `;
    document.body.appendChild(this.root);

    this._init3D();
    this._bindEvents();
    this._syncRackStates();
    this._updateTerminalCanvas();

    this._clock.start();
    this._loop();
  }

  _init3D() {
    const wrap = this.root.querySelector('#sp3d-canvas');
    const w = Math.max(window.innerWidth, 320);
    const h = Math.max(window.innerHeight, 240);

    this._scene = new THREE.Scene();
    this._scene.background = new THREE.Color('#070d18');
    this._scene.fog = new THREE.Fog('#070d18', 3.4, 8.5);

    this._camera = new THREE.PerspectiveCamera(44, w / h, 0.04, 24);
    this._scene.add(this._camera);

    const thermalCfg = getRendererThermalConfig();
    this._renderer = new THREE.WebGLRenderer({
      antialias: thermalCfg.antialias,
      powerPreference: thermalCfg.powerPreference
    });
    this._renderer.setPixelRatio(thermalCfg.pixelRatio);
    this._renderer.setSize(w, h);
    this._renderer.outputColorSpace = THREE.SRGBColorSpace;
    this._renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this._renderer.toneMappingExposure = 1.08;
    wrap.appendChild(this._renderer.domElement);

    // Server Room Cold Cyan + Overhead Work Light
    const amb = new THREE.AmbientLight('#cbd5e1', 0.65);
    const hemi = new THREE.HemisphereLight('#bae6fd', '#0f172a', 0.6);
    const key = new THREE.DirectionalLight('#f8fafc', 1.35);
    key.position.set(1.5, 2.2, 2.6);
    const cyanRim = new THREE.DirectionalLight('#38bdf8', 0.78);
    cyanRim.position.set(-2.2, 1.4, 0.8);
    const warmRack = new THREE.PointLight('#e0f2fe', 1.0, 4.5, 1.5);
    warmRack.position.set(0.0, 1.35, 0.85);
    this._scene.add(amb, hemi, key, cyanRim, warmRack);

    this._buildServerRoomBackdrop();
    this._buildRackCabinet();
    this._buildConsoleTerminal();
  }

  _buildServerRoomBackdrop() {
    const mFloor = this._m({ color: '#111827', roughness: 0.75, metalness: 0.2 });
    const mWall = this._m({ color: '#0b1220', roughness: 0.9 });
    this._put(new THREE.BoxGeometry(4.5, 0.08, 2.4), mFloor, 0, -0.04, 0, this._scene);
    this._put(new THREE.PlaneGeometry(6.0, 3.6), mWall, 0, 1.4, -0.85, this._scene);
  }

  _buildRackCabinet() {
    const ct = this._contract;
    this._rackRoot = new THREE.Group();
    this._rackRoot.position.set(-0.22, 0.0, -0.06);
    this._scene.add(this._rackRoot);

    const mCabinet = this._m({ color: '#090e17', roughness: 0.45, metalness: 0.68 });
    const mRail = this._m({ color: '#475569', roughness: 0.35, metalness: 0.8 });
    const mFace = this._m({ color: '#172033', roughness: 0.48, metalness: 0.55 });
    const mSocketIn = this._m({ color: '#020617', roughness: 0.85 });
    const mGoldPin = this._m({ color: '#eab308', roughness: 0.25, metalness: 0.9 });

    // 19" Cabinet outer frame & perforated side walls
    this._put(new RoundedBoxGeometry(0.84, 1.18, 0.44, 2, 0.015), mCabinet, 0, 0.59, -0.22, this._rackRoot);
    // Vertical steel mounting rails left & right
    this._put(new THREE.BoxGeometry(0.032, 1.12, 0.025), mRail, -0.39, 0.59, -0.005, this._rackRoot);
    this._put(new THREE.BoxGeometry(0.032, 1.12, 0.025), mRail, 0.39, 0.59, -0.005, this._rackRoot);

    // Top Header Banner on Cabinet
    const hdrTex = this._makeTex(512, 64, (g, w, h) => {
      g.fillStyle = '#090f1c'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#38bdf8'; g.fillRect(0, h - 6, w, 6);
      g.fillStyle = '#e2e8f0'; g.font = 'bold 26px monospace';
      g.fillText('TECHNOVA RACK-01 · 19" CORE', 18, 40);
      g.fillStyle = '#4ade80'; g.fillText('● PWR', 418, 40);
    });
    this._put(new THREE.PlaneGeometry(0.76, 0.09), this._bm({ map: hdrTex }), 0, 1.10, 0.003, this._rackRoot);

    // Helper to build a single tactile 3D RJ45 port bay with label plate, LED, & hitbox
    const buildRJ45Socket = ({ x, y, title, sub, accentCol, labelAbove, hitPayload }) => {
      const grp = new THREE.Group();
      grp.position.set(x, y, 0.012);
      this._rackRoot.add(grp);

      const collarMat = this._m({
        color: accentCol,
        emissive: accentCol,
        emissiveIntensity: 0.22,
        roughness: 0.35
      });
      const ledMat = this._m({
        color: '#334155',
        emissive: '#000000',
        emissiveIntensity: 0.0
      });

      // Outer port frame + recessed RJ45 jack cavity + gold contacts
      this._put(new RoundedBoxGeometry(0.095, 0.072, 0.022, 2, 0.004), collarMat, 0, 0, 0, grp);
      this._put(new THREE.BoxGeometry(0.064, 0.048, 0.024), mSocketIn, 0, -0.004, 0.003, grp);
      this._put(new THREE.BoxGeometry(0.046, 0.010, 0.010), mGoldPin, 0, -0.020, 0.012, grp);
      // Status LED right above-right of socket
      this._put(new THREE.SphereGeometry(0.009, 10, 8), ledMat, 0.036, 0.024, 0.014, grp);

      // Selection glowing ring (shown while picking cable destination)
      const selRingMat = this._bm({ color: '#ffffff', transparent: true, opacity: 0.0, side: THREE.DoubleSide });
      const selRing = this._put(new THREE.RingGeometry(0.052, 0.064, 24), selRingMat, 0, 0, 0.018, grp);

      // Crisp Label Plate (above for Switch ports, below for Patch Panel jacks)
      const lblTex = this._makeTex(256, 112, (g, w, h) => {
        g.fillStyle = '#090f1d'; g.fillRect(0, 0, w, h);
        g.strokeStyle = accentCol; g.lineWidth = 6; g.strokeRect(4, 4, w - 8, h - 8);
        g.fillStyle = '#ffffff'; g.font = 'bold 42px monospace';
        g.textAlign = 'center';
        g.fillText(title, w / 2, 52);
        g.fillStyle = accentCol; g.font = 'bold 30px monospace';
        g.fillText(sub, w / 2, 92);
      });
      this._put(
        new THREE.PlaneGeometry(0.155, 0.066),
        this._bm({ map: lblTex }),
        0,
        labelAbove ? 0.074 : -0.074,
        0.010,
        grp
      );

      // Generous invisible touch hitbox slightly proud in +Z for reliable mobile taps
      const hitMesh = this._put(
        new THREE.BoxGeometry(0.165, 0.165, 0.08),
        this._bm({ visible: false }),
        0,
        labelAbove ? 0.025 : -0.025,
        0.04,
        grp
      );
      this._tagHit(hitMesh, hitPayload);

      return {
        group: grp,
        anchor: new THREE.Vector3(x, y, 0.024),
        collarMat,
        ledMat,
        selRing,
        selRingMat
      };
    };

    const portXs = [-0.265, -0.088, 0.088, 0.265];

    /* ---- UNIT 1 (Top): Cisco Catalyst Core Switch (y = 0.90) ---- */
    this._put(new RoundedBoxGeometry(0.75, 0.21, 0.03, 2, 0.005), mFace, 0, 0.92, -0.005, this._rackRoot);
    ct.topPorts.forEach((tp, ti) => {
      const ref = buildRJ45Socket({
        x: portXs[ti],
        y: 0.88,
        title: tp.label,
        sub: tp.vlan,
        accentCol: tp.color,
        labelAbove: true,
        hitPayload: { kind: 'top', idx: ti }
      });
      this._topPortRefs.push(ref);
    });

    /* ---- UNIT 2 (Middle): Cat6A Wall Patch Panel (y = 0.56) ---- */
    this._put(new RoundedBoxGeometry(0.75, 0.21, 0.03, 2, 0.005), mFace, 0, 0.54, -0.005, this._rackRoot);
    ct.bottomJacks.forEach((bj, bi) => {
      const ref = buildRJ45Socket({
        x: portXs[bi],
        y: 0.58,
        title: bj.label,
        sub: bj.hint,
        accentCol: '#94a3b8',
        labelAbove: false,
        hitPayload: { kind: 'bot', idx: bi }
      });
      this._botJackRefs.push(ref);
    });

    /* ---- Cable Holder Group (for dynamic 3D TubeGeometry Cat6 cables!) ---- */
    this._cableGroup = new THREE.Group();
    this._rackRoot.add(this._cableGroup);

    /* ---- UNIT 3 (Lower): Linux UFW Hardware Firewall Panel with 4 Physical 3D Switches ---- */
    this._put(new RoundedBoxGeometry(0.75, 0.34, 0.032, 2, 0.006), mFace, 0, 0.21, -0.005, this._rackRoot);

    const fwHdrTex = this._makeTex(512, 48, (g, w, h) => {
      g.fillStyle = '#0f172a'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#fbbf24'; g.font = 'bold 26px monospace';
      g.fillText('🛡️ LINUX UFW HARDWARE FIREWALL · TAP TOGGLE', 14, 33);
    });
    this._put(new THREE.PlaneGeometry(0.72, 0.06), this._bm({ map: fwHdrTex }), 0, 0.345, 0.013, this._rackRoot);

    const mChrome = this._m({ color: '#cbd5e1', roughness: 0.22, metalness: 0.88 });
    const mSwitchHousing = this._m({ color: '#090d16', roughness: 0.5, metalness: 0.4 });

    ct.firewallRules.forEach((rule, fi) => {
      const sx = portXs[fi];
      const sy = 0.19;
      const sg = new THREE.Group();
      sg.position.set(sx, sy, 0.014);
      this._rackRoot.add(sg);

      // Switch bezel + metal toggle pivot
      this._put(new RoundedBoxGeometry(0.088, 0.105, 0.022, 2, 0.005), mSwitchHousing, 0, 0, 0, sg);
      this._put(new THREE.CylinderGeometry(0.016, 0.019, 0.018, 12), mChrome, 0, 0, 0.012, sg, [Math.PI / 2, 0, 0]);

      const leverPivot = new THREE.Group();
      leverPivot.position.set(0, 0, 0.014);
      sg.add(leverPivot);
      const leverTipMat = this._m({ color: '#4ade80', emissive: '#22c55e', emissiveIntensity: 0.35, roughness: 0.3 });
      this._put(new THREE.CylinderGeometry(0.007, 0.009, 0.055, 10), mChrome, 0, 0, 0.026, leverPivot, [Math.PI / 2, 0, 0]);
      this._put(new THREE.SphereGeometry(0.016, 12, 10), leverTipMat, 0, 0, 0.056, leverPivot);

      const ledMat = this._m({ color: '#22c55e', emissive: '#22c55e', emissiveIntensity: 1.5 });
      this._put(new THREE.SphereGeometry(0.011, 10, 8), ledMat, 0, 0.068, 0.012, sg);

      // High-contrast label under each physical switch
      const swTex = this._makeTex(256, 112, (g, w, h) => {
        const isDanger = !rule.required;
        g.fillStyle = '#090f1d'; g.fillRect(0, 0, w, h);
        g.strokeStyle = isDanger ? '#f87171' : '#38bdf8';
        g.lineWidth = 5; g.strokeRect(4, 4, w - 8, h - 8);
        g.fillStyle = '#ffffff'; g.font = 'bold 42px monospace'; g.textAlign = 'center';
        g.fillText(`:${rule.port}`, w / 2, 50);
        g.fillStyle = isDanger ? '#fca5a5' : '#93c5fd';
        g.font = 'bold 30px monospace';
        g.fillText(rule.name, w / 2, 92);
      });
      this._put(new THREE.PlaneGeometry(0.155, 0.068), this._bm({ map: swTex }), 0, -0.095, 0.006, sg);

      // Generous mobile hitbox
      const hitMesh = this._put(
        new THREE.BoxGeometry(0.16, 0.21, 0.11),
        this._bm({ visible: false }),
        0, -0.02, 0.04, sg
      );
      this._tagHit(hitMesh, { kind: 'fw', port: rule.port });

      this._fwSwitchRefs.push({
        port: rule.port,
        leverPivot,
        leverTipMat,
        ledMat
      });
    });
  }

  _buildConsoleTerminal() {
    // Angled 3D Rack-Side Diagnostic Terminal + Physical 3D Green PING Pushbutton!
    const con = new THREE.Group();
    con.position.set(0.56, 0.0, 0.04);
    con.rotation.y = -0.32;
    this._scene.add(con);

    const mBody = this._m({ color: '#111827', roughness: 0.44, metalness: 0.58 });
    const mTrim = this._m({ color: '#334155', roughness: 0.35, metalness: 0.7 });

    // Pedestal stand + monitor chassis
    this._put(new RoundedBoxGeometry(0.46, 0.04, 0.30, 2, 0.008), mBody, 0, 0.02, 0, con);
    this._put(new THREE.BoxGeometry(0.10, 0.44, 0.06), mTrim, 0, 0.24, -0.05, con);
    this._put(new RoundedBoxGeometry(0.60, 0.42, 0.04, 2, 0.01), mBody, 0, 0.64, -0.02, con);

    this._termCanvas = document.createElement('canvas');
    this._termCanvas.width = 512;
    this._termCanvas.height = 340;
    this._termTex = new THREE.CanvasTexture(this._termCanvas);
    this._termTex.colorSpace = THREE.SRGBColorSpace;
    this._texs.push(this._termTex);

    this._put(new THREE.PlaneGeometry(0.55, 0.365), this._bm({ map: this._termTex }), 0, 0.64, 0.003, con);

    // Physical 3D Industrial "PING & VERIFY" Pushbutton Desk Module directly under the monitor!
    const btnBase = new THREE.Group();
    btnBase.position.set(0, 0.25, 0.07);
    btnBase.rotation.x = 0.26;
    con.add(btnBase);

    this._put(new RoundedBoxGeometry(0.44, 0.14, 0.14, 2, 0.012), mBody, 0, 0, 0, btnBase);
    this._pingBtnMat = this._m({
      color: '#22c55e',
      emissive: '#16a34a',
      emissiveIntensity: 1.15,
      roughness: 0.28
    });
    this._pingCap = this._put(
      new RoundedBoxGeometry(0.32, 0.07, 0.05, 2, 0.012),
      this._pingBtnMat,
      0, 0.01, 0.062, btnBase
    );

    const btnTxtTex = this._makeTex(256, 64, (g, w, h) => {
      g.fillStyle = '#052e16'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#86efac'; g.font = 'bold 30px monospace';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('▶ PING / VERIFY', w / 2, h / 2 + 2);
    });
    this._put(new THREE.PlaneGeometry(0.28, 0.055), this._bm({ map: btnTxtTex }), 0, 0.01, 0.089, btnBase);

    const btnHit = this._put(
      new THREE.BoxGeometry(0.42, 0.16, 0.14),
      this._bm({ visible: false }),
      0, 0.01, 0.07, btnBase
    );
    this._tagHit(btnHit, { kind: 'verify' });
  }

  _clearDynamicCables() {
    while (this._cableGroup.children.length > 0) {
      this._cableGroup.remove(this._cableGroup.children[0]);
    }
    this._cableDynamicGeos.forEach((g) => g.dispose());
    this._cableDynamicMats.forEach((m) => m.dispose());
    this._cableDynamicGeos.length = 0;
    this._cableDynamicMats.length = 0;
    this._cablePulses.length = 0;
  }

  _rebuildCables() {
    this._clearDynamicCables();
    const ct = this._contract;

    const addDynGeo = (geo) => { this._cableDynamicGeos.push(geo); return geo; };
    const addDynMat = (mat) => { this._cableDynamicMats.push(mat); return mat; };

    const plugGeo = addDynGeo(new RoundedBoxGeometry(0.042, 0.032, 0.048, 2, 0.005));
    const pulseGeo = addDynGeo(new THREE.SphereGeometry(0.012, 8, 6));

    // 1. Draw all plugged 3D Cat6 TubeGeometry cables!
    Object.entries(this._links).forEach(([tiStr, bi], orderIdx) => {
      const ti = Number(tiStr);
      const topRef = this._topPortRefs[ti];
      const botRef = this._botJackRefs[bi];
      const tp = ct.topPorts[ti];
      if (!topRef || !botRef || !tp) return;

      const p0 = topRef.anchor.clone();
      const p3 = botRef.anchor.clone();

      // Natural outward 3D drape + slight depth layering per cable so crossing cables never collide!
      const bulgeZ = 0.145 + orderIdx * 0.026 + Math.abs(ti - bi) * 0.018;
      const p1 = new THREE.Vector3(p0.x, p0.y - 0.08, p0.z + bulgeZ);
      const p2 = new THREE.Vector3(p3.x, p3.y + 0.07, p3.z + bulgeZ);

      const curve = new THREE.CubicBezierCurve3(p0, p1, p2, p3);
      const tubeGeo = addDynGeo(new THREE.TubeGeometry(curve, 22, 0.0115, 8, false));
      const cableMat = addDynMat(
        new THREE.MeshStandardMaterial({
          color: tp.color,
          emissive: tp.color,
          emissiveIntensity: 0.16,
          roughness: 0.42,
          metalness: 0.12
        })
      );
      this._cableGroup.add(new THREE.Mesh(tubeGeo, cableMat));

      // Molded 3D RJ45 boot plugs at both ends
      const plugMat = addDynMat(new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.4, metalness: 0.35 }));
      const plugTop = new THREE.Mesh(plugGeo, plugMat);
      plugTop.position.set(p0.x, p0.y, p0.z + 0.016);
      const plugBot = new THREE.Mesh(plugGeo, plugMat);
      plugBot.position.set(p3.x, p3.y, p3.z + 0.016);
      this._cableGroup.add(plugTop, plugBot);

      // Animated data packet pulse traveling down the 3D Cat6 cable!
      const pulseMat = addDynMat(new THREE.MeshBasicMaterial({ color: '#ffffff' }));
      const pulseDot = new THREE.Mesh(pulseGeo, pulseMat);
      this._cableGroup.add(pulseDot);
      this._cablePulses.push({ mesh: pulseDot, curve, phase: orderIdx * 0.27 });
    });

    // 2. If user currently picked a Top Port, show a dangling loose cable end waiting to be plugged!
    if (this._selectedTop !== null) {
      const topRef = this._topPortRefs[this._selectedTop];
      const tp = ct.topPorts[this._selectedTop];
      if (topRef && tp) {
        const p0 = topRef.anchor.clone();
        const looseCurve = new THREE.CubicBezierCurve3(
          p0,
          new THREE.Vector3(p0.x, p0.y - 0.04, p0.z + 0.11),
          new THREE.Vector3(p0.x, p0.y - 0.12, p0.z + 0.13),
          new THREE.Vector3(p0.x, p0.y - 0.16, p0.z + 0.08)
        );
        const looseGeo = addDynGeo(new THREE.TubeGeometry(looseCurve, 14, 0.0115, 8, false));
        const looseMat = addDynMat(
          new THREE.MeshStandardMaterial({
            color: tp.color,
            emissive: tp.color,
            emissiveIntensity: 0.55,
            roughness: 0.35
          })
        );
        this._cableGroup.add(new THREE.Mesh(looseGeo, looseMat));
      }
    }
  }

  _syncRackStates() {
    const ct = this._contract;
    const botToTop = {};
    Object.entries(this._links).forEach(([ti, bi]) => {
      botToTop[bi] = Number(ti);
    });

    // Update Top Switch LEDs & Selection Rings
    this._topPortRefs.forEach((ref, ti) => {
      const linked = this._links[ti] !== undefined;
      const sel = this._selectedTop === ti;
      ref.selRingMat.opacity = sel ? 0.95 : 0.0;
      if (linked) {
        ref.ledMat.color.set('#22c55e');
        ref.ledMat.emissive.set('#22c55e');
        ref.ledMat.emissiveIntensity = 1.8;
      } else if (sel) {
        ref.ledMat.color.set('#facc15');
        ref.ledMat.emissive.set('#facc15');
        ref.ledMat.emissiveIntensity = 1.9;
      } else {
        ref.ledMat.color.set('#334155');
        ref.ledMat.emissive.set('#000000');
        ref.ledMat.emissiveIntensity = 0;
      }
    });

    // Update Bottom Patch Panel LEDs (Green = exact VLAN match, Red = mismatch!)
    this._botJackRefs.forEach((ref, bi) => {
      const linkedTi = botToTop[bi];
      if (linkedTi !== undefined) {
        const match = ct.topPorts[linkedTi]?.id === ct.bottomJacks[bi]?.targetId;
        const col = match ? '#22c55e' : '#ef4444';
        ref.ledMat.color.set(col);
        ref.ledMat.emissive.set(col);
        ref.ledMat.emissiveIntensity = 1.9;
        ref.collarMat.color.set(ct.topPorts[linkedTi].color);
      } else {
        ref.ledMat.color.set('#334155');
        ref.ledMat.emissive.set('#000000');
        ref.ledMat.emissiveIntensity = 0;
        ref.collarMat.color.set('#64748b');
      }
    });

    // Update 3D Firewall Switch LED colors
    this._fwSwitchRefs.forEach((sw) => {
      const allow = Boolean(this._fwState[sw.port]);
      const col = allow ? '#22c55e' : '#ef4444';
      sw.ledMat.color.set(col);
      sw.ledMat.emissive.set(col);
      sw.leverTipMat.color.set(col);
      sw.leverTipMat.emissive.set(col);
    });

    this._rebuildCables();
  }

  _updateTerminalCanvas() {
    if (!this._termCanvas || !this._termTex) return;
    const g = this._termCanvas.getContext('2d');
    const w = 512, h = 340;
    const ct = this._contract;

    const bg = this._termMode === 'ok' ? '#041d14' : this._termMode === 'err' ? '#1f080d' : '#081120';
    const border = this._termMode === 'ok' ? '#22c55e' : this._termMode === 'err' ? '#ef4444' : '#38bdf8';

    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = border; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);

    g.fillStyle = border;
    g.font = 'bold 24px monospace';
    g.fillText(`TECHNOVA NET-CONSOLE [${ct.code}]`, 22, 46);

    // Live cabling & firewall summary bar
    const linked = Object.keys(this._links).length;
    g.fillStyle = '#94a3b8';
    g.font = 'bold 18px monospace';
    g.fillText(`PATCH LINKS: ${linked}/4   HOST: ${ct.pingHost}`, 22, 82);

    // Firewall live matrix on screen
    g.fillStyle = '#cbd5e1';
    g.font = 'bold 17px monospace';
    ct.firewallRules.forEach((r, idx) => {
      const allow = Boolean(this._fwState[r.port]);
      const rx = 22 + (idx % 2) * 240;
      const ry = 116 + Math.floor(idx / 2) * 30;
      g.fillStyle = allow ? '#4ade80' : '#f87171';
      g.fillText(`${allow ? '[ALLOW]' : '[BLOCK]'} :${r.port} ${r.name}`, rx, ry);
    });

    // Terminal output lines
    g.strokeStyle = 'rgba(148,163,184,0.28)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(20, 168); g.lineTo(w - 20, 168); g.stroke();

    g.font = '18px monospace';
    this._termLines.slice(0, 5).forEach((line, i) => {
      g.fillStyle =
        this._termMode === 'ok' ? '#86efac' :
        this._termMode === 'err' && line.startsWith('!') ? '#fca5a5' :
        '#e2e8f0';
      g.fillText(line.slice(0, 44), 22, 202 + i * 28);
    });

    this._termTex.needsUpdate = true;
  }

  _setHint(text, mode = '') {
    const h = this.root.querySelector('#sp3d-hint');
    if (!h) return;
    h.textContent = text;
    h.classList.remove('ok', 'err');
    if (mode) h.classList.add(mode);
  }

  _verifyNetwork() {
    if (this._completed) return;
    this._pingBtnPress = 1.0;

    const ct = this._contract;
    const linkedCount = Object.keys(this._links).length;
    if (linkedCount < ct.topPorts.length) {
      this._sfx('fail');
      this._termMode = 'err';
      this._termLines = [
        `$ ping -c 2 ${ct.pingHost}`,
        `! ERROR: Only ${linkedCount}/4 Cat6 cables linked.`,
        `> Tap Switch port -> Tap Patch Jack!`
      ];
      this._setHint(`⚠️ وصّل جميع الكابلات الـ 4 أولاً (${linkedCount}/4 موصولة)`, 'err');
      this._updateTerminalCanvas();
      return;
    }

    const wrongCables = [];
    ct.topPorts.forEach((tp, ti) => {
      const bi = this._links[ti];
      const bj = ct.bottomJacks[bi];
      if (!bj || bj.targetId !== tp.id) {
        wrongCables.push(`${tp.label} != ${bj?.label || '?'}`);
      }
    });

    if (wrongCables.length > 0) {
      this._sfx('fail');
      this._termMode = 'err';
      this._termLines = [
        `$ traceroute ${ct.pingHost}`,
        `! VLAN MISMATCH: ${wrongCables[0]}`,
        `> Tap red-LED port to unplug & fix VLAN!`
      ];
      this._setHint('⚠️ في كبل موصول بمنفذ VLAN غلط (لمبته حمراء) — اضغطه لفكّه وتعديله!', 'err');
      this._updateTerminalCanvas();
      return;
    }

    const badRule = ct.firewallRules.find((r) => Boolean(this._fwState[r.port]) !== Boolean(r.required));
    if (badRule) {
      this._sfx('fail');
      this._termMode = 'err';
      this._termLines = [
        `$ ufw status verbose`,
        `! AUDIT FAIL: Port :${badRule.port} (${badRule.name})`,
        badRule.required ? `> Flip switch :${badRule.port} UP (ALLOW)!` : `> Flip switch :${badRule.port} DOWN (BLOCK)!`
      ];
      this._setHint(
        badRule.required
          ? `🛡️ المنفذ :${badRule.port} (${badRule.name}) لازم يكون مفتوح ALLOW!`
          : `🛡️ المنفذ :${badRule.port} (${badRule.name}) خطر أمني — أغلقه BLOCK!`,
        'err'
      );
      this._updateTerminalCanvas();
      return;
    }

    // SUCCESS!
    this._completed = true;
    this._termMode = 'ok';
    this._sfx('success');

    const daily = getNetDailyState();
    const meta = (gameState.state.meta = gameState.state.meta || {});
    meta.netContractsDone = (Number(meta.netContractsDone) || 0) + 1;

    const c = ausbildungSystem.ensure();
    const p = gameState.state.player;

    if (daily.count < daily.maxPaid) {
      meta.netBenchCount = (Number(meta.netBenchCount) || 0) + 1;
      const bonusMult = ausbildungSystem.hasUpgrade('thinkpad') ? 1.15 : 1.0;
      const earnedPay = Math.round(ct.pay * bonusMult);
      const earnedXp = Math.round(ct.xp * (ausbildungSystem.hasUpgrade('dual_monitor') ? 1.15 : 1));

      p.money = Math.round(((p.money || 0) + earnedPay) * 100) / 100;
      c.xp += earnedXp;
      c.trust = Math.min(100, c.trust + ct.trust);
      meta.ausbildungXp = c.xp;
      ausbildungSystem.addTransaction(`🌐 شبكة وسيرفر (${ct.code})`, earnedPay);

      if (p.needs) {
        p.needs.energy = Math.max(5, (p.needs.energy ?? 80) - 10);
        p.needs.focus = Math.min(100, (p.needs.focus ?? 70) + 6);
        p.needs.mood = Math.min(100, (p.needs.mood ?? 75) + 8);
      }
      timeSystem.advanceMinutes(35);

      this._termLines = [
        `$ ping -c 3 ${ct.pingHost}`,
        `64 bytes: icmp_seq=1 ttl=64 time=8.2 ms`,
        `✓ 0% packet loss · UFW ACTIVE`,
        `✓ REWARD: +${earnedPay} EUR · +${earnedXp} XP!`
      ];
      this._setHint(`✅ عقد ${ct.code} ناجح! +${earnedPay} € · +${earnedXp} XP · +${ct.trust}% ثقة`, 'ok');
      eventBus.emit('ui:toast', `🌐 عقد شبكة (${ct.code}) ناجح! +${earnedPay} € · +${earnedXp} XP`);
    } else {
      c.xp += 10;
      meta.ausbildungXp = c.xp;
      this._termLines = [
        `$ ping -c 3 ${ct.pingHost}`,
        `✓ 0% packet loss · UFW ACTIVE`,
        `✓ LAB PRACTICE COMPLETE (+10 XP)`
      ];
      this._setHint('✅ فحص الشبكة ناجح (+10 XP) — العقود المدفوعة تتجدد غداً!', 'ok');
      eventBus.emit('ui:toast', '🌐 فحص الشبكة ناجح (+10 XP)');
    }

    this.root.querySelector('#sp3d-actions')?.classList.add('show');
    this._updateTerminalCanvas();
    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');
  }

  _handleHit(hit) {
    if (!hit) return;

    if (hit.kind === 'verify') {
      this._verifyNetwork();
      return;
    }

    if (this._completed) return;

    if (hit.kind === 'top') {
      const ti = hit.idx;
      if (this._links[ti] !== undefined) {
        delete this._links[ti];
        this._selectedTop = ti;
        this._sfx('unplug');
      } else {
        this._selectedTop = this._selectedTop === ti ? null : ti;
        this._sfx('pick');
      }
      this._syncRackStates();
      this._updateTerminalCanvas();
      if (this._selectedTop !== null) {
        const tp = this._contract.topPorts[this._selectedTop];
        this._setHint(`🔌 اختر مخرج الـ Patch Panel المطابق لـ ${tp.label} (${tp.vlan})`);
      }
    } else if (hit.kind === 'bot') {
      const bi = hit.idx;
      const existingTop = Object.keys(this._links).find((k) => this._links[k] === bi);

      if (this._selectedTop !== null) {
        if (existingTop !== undefined) delete this._links[existingTop];
        this._links[this._selectedTop] = bi;
        this._selectedTop = null;
        this._sfx('plug');
        this._setHint(this._contract.briefAr);
      } else if (existingTop !== undefined) {
        delete this._links[existingTop];
        this._sfx('unplug');
      }
      this._syncRackStates();
      this._updateTerminalCanvas();
    } else if (hit.kind === 'fw') {
      this._fwState[hit.port] = !this._fwState[hit.port];
      this._sfx('switch');
      this._syncRackStates();
      this._updateTerminalCanvas();
    }
  }

  _bindEvents() {
    const dom = this._renderer.domElement;
    let pointerDown = false;
    let downX = 0, downY = 0, lastX = 0, lastY = 0;
    let moved = false;
    let zoomed = false;

    const onDown = (e) => {
      pointerDown = true;
      moved = false;
      downX = lastX = e.clientX;
      downY = lastY = e.clientY;
    };

    const onMove = (e) => {
      if (!pointerDown) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 10) moved = true;
      if (moved) {
        this._targetYaw = THREE.MathUtils.clamp(this._targetYaw - dx * 0.0055, -0.58, 0.65);
        this._targetPitch = THREE.MathUtils.clamp(this._targetPitch + dy * 0.0045, -0.18, 0.42);
      }
    };

    const onUp = (e) => {
      if (!pointerDown) return;
      pointerDown = false;
      if (moved) return;

      const rect = dom.getBoundingClientRect();
      this._ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this._ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this._raycaster.setFromCamera(this._ndc, this._camera);

      const hits = this._raycaster.intersectObjects(this._interactables, false);
      if (hits.length > 0) {
        this._handleHit(hits[0].object?.userData?.hit);
      }
    };

    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);

    const onCamToggle = () => {
      zoomed = !zoomed;
      this._targetDist = zoomed ? 1.18 : 1.68;
      this._targetLookAt.set(zoomed ? -0.16 : 0.11, zoomed ? 0.56 : 0.56, 0.0);
      const btn = this.root.querySelector('#sp3d-cam');
      if (btn) btn.textContent = zoomed ? '🔭 إبعاد' : '🔍 تقريب';
    };

    const onExit = () => this.destroy();
    const onNext = () => {
      const daily = getNetDailyState();
      const unlockedCount = Math.max(1, NETWORK_CONTRACTS.filter((c) => daily.totalDone >= c.minDone).length);
      const nextIdx = (this._contractIdx + 1) % unlockedCount;
      const cb = this.onClose;
      this.destroy();
      openServerPatch3D({ contractIdx: nextIdx, onClose: cb });
    };

    const onResize = () => {
      if (!this._renderer || !this._camera) return;
      const w = Math.max(window.innerWidth, 320);
      const h = Math.max(window.innerHeight, 240);
      this._camera.aspect = w / h;
      this._camera.updateProjectionMatrix();
      this._renderer.setSize(w, h);
    };

    this.root.querySelector('#sp3d-cam')?.addEventListener('click', onCamToggle);
    this.root.querySelector('#sp3d-exit')?.addEventListener('click', onExit);
    this.root.querySelector('#sp3d-done-exit')?.addEventListener('click', onExit);
    this.root.querySelector('#sp3d-next')?.addEventListener('click', onNext);
    window.addEventListener('resize', onResize);

    this._unbind = () => {
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('resize', onResize);
    };
  }

  _loop() {
    if (!this._active) return;
    this._rafId = requestAnimationFrame(() => this._loop());
    const now = performance.now();
    if (document.hidden || isFullScreenUIOverlayOpen(this.root)) {
      this._clock.getDelta();
      this._lastRenderTime = 0;
      return;
    }
    if (!shouldRenderFrame(this._lastRenderTime || 0, now)) return;
    this._lastRenderTime = now;

    const dt = Math.min(this._clock.getDelta(), 0.05);
    const t = this._clock.elapsedTime;

    // 1. Smooth Camera Orbit
    const lf = Math.min(1, dt * 8.0);
    this._yaw += (this._targetYaw - this._yaw) * lf;
    this._pitch += (this._targetPitch - this._pitch) * lf;
    this._dist += (this._targetDist - this._dist) * lf;
    this._lookAt.lerp(this._targetLookAt, lf);

    const cx = this._lookAt.x + Math.sin(this._yaw) * Math.cos(this._pitch) * this._dist;
    const cy = this._lookAt.y + Math.sin(this._pitch) * this._dist;
    const cz = this._lookAt.z + Math.cos(this._yaw) * Math.cos(this._pitch) * this._dist;
    this._camera.position.set(cx, cy, cz);
    this._camera.lookAt(this._lookAt);

    // 2. Smoothly animate 3D Firewall metallic levers (UP = ALLOW, DOWN = BLOCK)
    for (let i = 0; i < this._fwSwitchRefs.length; i++) {
      const sw = this._fwSwitchRefs[i];
      const targetAngle = this._fwState[sw.port] ? -0.46 : 0.46;
      sw.leverPivot.rotation.x += (targetAngle - sw.leverPivot.rotation.x) * Math.min(1, dt * 16);
    }

    // 3. Animate glowing data pulses streaming along every 3D Cat6 cable!
    for (let i = 0; i < this._cablePulses.length; i++) {
      const p = this._cablePulses[i];
      const u = (t * 0.72 + p.phase) % 1.0;
      p.curve.getPoint(u, p.mesh.position);
    }

    // 4. Physical 3D Ping Pushbutton depress & spring-back animation
    if (this._pingCap) {
      this._pingBtnPress = Math.max(0, this._pingBtnPress - dt * 5.5);
      this._pingCap.position.z = 0.062 - this._pingBtnPress * 0.022;
      const ready = Object.keys(this._links).length === this._contract.topPorts.length && !this._completed;
      this._pingBtnMat.emissiveIntensity = ready ? 1.1 + Math.sin(t * 5.5) * 0.55 : this._completed ? 0.5 : 0.65;
    }

    // 5. Pulse selected switch port ring
    if (this._selectedTop !== null && this._topPortRefs[this._selectedTop]) {
      const s = 1.0 + Math.sin(t * 8.0) * 0.1;
      this._topPortRefs[this._selectedTop].selRing.scale.setScalar(s);
    }

    this._renderer.render(this._scene, this._camera);
  }

  destroy() {
    if (!this._active) return;
    this._active = false;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    this._unbind?.();
    this._clearDynamicCables();
    if (this._audioCtx) {
      this._audioCtx.close().catch(() => {});
      this._audioCtx = null;
    }
    this._geos.forEach((g) => g?.dispose?.());
    this._mats.forEach((m) => m?.dispose?.());
    this._texs.forEach((t) => t?.dispose?.());
    if (this._renderer) {
      this._renderer.dispose();
      this._renderer.forceContextLoss();
      this._renderer = null;
    }
    this.root?.remove();
    if (activePatch3D === this) activePatch3D = null;
    this.onClose?.();
  }
}

export function closeServerPatch3D() {
  if (activePatch3D) {
    activePatch3D.destroy();
    activePatch3D = null;
  }
}

export function openServerPatch3D(opts = {}) {
  closeServerPatch3D();
  activePatch3D = new ServerPatch3DSession(opts);
  return activePatch3D;
}
