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
 * PCBench3DMode.js
 * True 3D Interactive PC Hardware Repair Workbench (Replaces 2D PC Modal!):
 *  - Drag 1 finger to orbit & inspect the open ATX workstation on an ESD mat
 *  - Tap directly on 3D objects via THREE.Raycaster:
 *      Step 0: Tap 3D Tempered Glass side panel -> slides open onto desk
 *      Step 1: Tap blinking red faulty 3D part (RAM / GPU / NVMe / PSU) -> pulls out
 *      Step 2: Tap fresh 3D spare part on ESD mat (or green slot ghost) -> snaps in
 *      Step 3: Tap side glass panel -> slides back & locks onto chassis
 *      Step 4: Tap physical 3D Power Button on top of case -> fans spin up,
 *              RGB lights ignite, EZ-Debug LED turns green & 3D Monitor boots Linux!
 *  - Uses class 'pcb-backdrop' so SmartThermalOptimizer freezes background shadows.
 * ============================================================================ */

let activeSession = null;

const CONTRACTS = [
  {
    id: 'hw_ram',
    code: '#HW-301',
    client: 'محاسبة Weber — شاشة سوداء عند الإقلاع',
    faultPart: 'ram',
    partAr: 'قطعة الـ RAM (DDR5)',
    errCode: 'DRAM_ERR · 0x55',
    errLine: 'DIMM_B2 NO RESPONSE',
    pay: 85,
    xp: 32,
    trust: 4
  },
  {
    id: 'hw_gpu',
    code: '#HW-302',
    client: 'استوديو التصميم — كرت الشاشة فاصل إشارة',
    faultPart: 'gpu',
    partAr: 'كرت الشاشة (RTX GPU)',
    errCode: 'VGA_NO_BOOT · 0x97',
    errLine: 'PCIe x16 THERMAL FAULT',
    pay: 120,
    xp: 45,
    trust: 6
  },
  {
    id: 'hw_ssd',
    code: '#HW-303',
    client: 'سيرفر TechNova — قرص النظام تالف',
    faultPart: 'ssd',
    partAr: 'قرص التخزين (M.2 NVMe)',
    errCode: 'NVME_SMART_FAIL',
    errLine: 'NO BOOTABLE DEVICE',
    pay: 105,
    xp: 40,
    trust: 5
  },
  {
    id: 'hw_psu',
    code: '#HW-304',
    client: 'محطة مطور Linux — هبوط فولتية الباور',
    faultPart: 'psu',
    partAr: 'وحدة الطاقة (PSU 750W)',
    errCode: 'PSU_12V_DROP',
    errLine: 'ATX POWER RAIL FAULT',
    pay: 135,
    xp: 52,
    trust: 7
  }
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
    totalDone: Number(meta.pcRepairsDone) || 0
  };
}

function injectPC3DStyles() {
  if (document.getElementById('azubi-pc3d-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-pc3d-styles';
  s.textContent = `
    .pc3d-root {
      position: fixed;
      inset: 0;
      z-index: 9755;
      background: #070b14;
      overflow: hidden;
      pointer-events: auto !important;
      user-select: none;
      -webkit-user-select: none;
      touch-action: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .pc3d-canvas {
      position: absolute;
      inset: 0;
      z-index: 1;
    }
    .pc3d-canvas canvas {
      width: 100% !important;
      height: 100% !important;
      display: block;
    }

    /* Ultra-minimal diegetic top overlay (keeps 92%+ screen pure 3D!) */
    .pc3d-top {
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
    .pc3d-pill {
      background: rgba(8, 13, 24, 0.86);
      border: 1px solid rgba(56, 189, 248, 0.45);
      border-radius: 12px;
      padding: 6px 12px;
      font-size: 0.76rem;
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
    .pc3d-btn {
      border: 1px solid rgba(148, 163, 184, 0.42);
      background: rgba(15, 23, 42, 0.88);
      color: #f8fafc;
      border-radius: 11px;
      padding: 7px 12px;
      font-size: 0.76rem;
      font-weight: 800;
      cursor: pointer;
      pointer-events: auto;
      touch-action: manipulation;
    }
    .pc3d-btn:active { transform: scale(0.95); }
    .pc3d-btn.danger {
      background: rgba(185, 28, 28, 0.82);
      border-color: rgba(248, 113, 113, 0.65);
    }
    .pc3d-btn.success {
      background: linear-gradient(135deg, #22c55e, #15803d);
      border-color: #86efac;
      color: #022c22;
      padding: 9px 16px;
      font-size: 0.82rem;
    }

    .pc3d-bottom {
      position: absolute;
      left: 50%;
      bottom: calc(16px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%);
      z-index: 5;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      pointer-events: none;
      width: min(520px, 94vw);
    }
    .pc3d-hint {
      background: rgba(6, 11, 22, 0.88);
      border: 1.5px solid rgba(56, 189, 248, 0.58);
      border-radius: 999px;
      padding: 7px 16px;
      font-size: 0.79rem;
      font-weight: 800;
      text-align: center;
      box-shadow: 0 8px 22px rgba(0, 0, 0, 0.52);
    }
    .pc3d-hint.done {
      border-color: #4ade80;
      color: #86efac;
    }
    .pc3d-actions {
      display: none;
      gap: 8px;
      pointer-events: auto;
    }
    .pc3d-actions.show {
      display: inline-flex;
    }
  `;
  document.head.appendChild(s);
}

class PCBench3DSession {
  constructor({ contractIdx = null, onClose = () => {} } = {}) {
    this.onClose = onClose;
    this._active = true;
    this._geos = [];
    this._mats = [];
    this._texs = [];

    const daily = getDailyBenchState();
    this._contractIdx =
      typeof contractIdx === 'number'
        ? contractIdx % CONTRACTS.length
        : daily.totalDone % CONTRACTS.length;
    this._contract = CONTRACTS[this._contractIdx];

    // Repair State Machine: 0=OPEN_GLASS, 1=REMOVE_FAULTY, 2=INSTALL_SPARE, 3=CLOSE_GLASS, 4=POWER_ON, 5=DONE
    this._step = 0;
    this._poweredOn = false;
    this._fanSpeed = 0;

    // Smooth Orbit Camera around the 3D PC Case
    this._yaw = 0.24;
    this._pitch = 0.22;
    this._dist = 1.62;
    this._targetYaw = 0.24;
    this._targetPitch = 0.22;
    this._targetDist = 1.62;
    this._lookAt = new THREE.Vector3(0.08, 0.42, 0.0);
    this._targetLookAt = new THREE.Vector3(0.08, 0.42, 0.0);

    // Animated 3D transform targets
    this._anims = new Map();
    this._interactables = [];
    this._fans = [];
    this._rgbMats = [];

    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._clock = new THREE.Clock();
    this._audioCtx = null;

    this._mount();
  }

  _g(geo) { this._geos.push(geo); return geo; }
  _m(opts) { const m = new THREE.MeshStandardMaterial(opts); this._mats.push(m); return m; }
  _bm(opts) { const m = new THREE.MeshBasicMaterial(opts); this._mats.push(m); return m; }

  _put(geo, mat, x, y, z, parent, rot = null) {
    const mesh = new THREE.Mesh(this._g(geo), mat);
    mesh.position.set(x, y, z);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(mesh);
    return mesh;
  }

  _tagInteractive(obj, partKey) {
    obj.userData.partKey = partKey;
    obj.traverse((child) => {
      if (child.isMesh) {
        child.userData.partKey = partKey;
        this._interactables.push(child);
      }
    });
  }

  _animateTo(obj, pos, rot = null, speed = 8.5) {
    this._anims.set(obj, {
      pos: pos.clone(),
      rot: rot ? rot.clone() : obj.rotation.clone(),
      speed
    });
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
        g.gain.exponentialRampToValueAtTime(vol, now + delay + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
        o.connect(g).connect(ctx.destination);
        o.start(now + delay);
        o.stop(now + delay + dur + 0.02);
      };

      if (type === 'glass') {
        tone(640, 320, 0.14, 0.06, 'sine', 0);
        tone(220, 150, 0.12, 0.06, 'triangle', 0.06);
      } else if (type === 'pull') {
        tone(380, 190, 0.11, 0.08, 'triangle', 0);
        tone(760, 520, 0.06, 0.05, 'square', 0.02);
      } else if (type === 'snap') {
        // Crisp DIMM / PCIe plastic latch click!
        tone(420, 960, 0.05, 0.09, 'square', 0);
        tone(1180, 1560, 0.07, 0.07, 'triangle', 0.035);
      } else if (type === 'boot') {
        // Classic PC POST beep + fan spin-up whoosh!
        tone(1000, 1000, 0.14, 0.08, 'square', 0.06);
        tone(140, 310, 0.45, 0.05, 'sawtooth', 0.18);
        tone(523.25, 659.25, 0.12, 0.07, 'triangle', 0.35);
        tone(783.99, 1046.5, 0.22, 0.08, 'triangle', 0.48);
      } else if (type === 'wrong') {
        tone(210, 150, 0.12, 0.06, 'sawtooth', 0);
      }
    } catch {
      // Ignore audio errors
    }
  }

  _mount() {
    injectPC3DStyles();

    this.root = document.createElement('div');
    // Includes 'pcb-backdrop' so SmartThermalOptimizer automatically pauses background scene shadows!
    this.root.className = 'pc3d-root pcb-backdrop';
    this.root.dir = 'rtl';
    this.root.innerHTML = `
      <div class="pc3d-canvas" id="pc3d-canvas"></div>

      <div class="pc3d-top">
        <div class="pc3d-pill">
          <span style="color:#4ade80;">🔧 ${this._contract.code}</span>
          <span>·</span>
          <span>${this._contract.client}</span>
        </div>
        <div style="display:flex; gap:6px;">
          <button type="button" class="pc3d-btn" id="pc3d-cam">🔍 تقريب</button>
          <button type="button" class="pc3d-btn danger" id="pc3d-exit">✕ خروج</button>
        </div>
      </div>

      <div class="pc3d-bottom">
        <div class="pc3d-hint" id="pc3d-hint"></div>
        <div class="pc3d-actions" id="pc3d-actions">
          <button type="button" class="pc3d-btn success" id="pc3d-next">⚡ استلام جهاز تالي</button>
          <button type="button" class="pc3d-btn" id="pc3d-done-exit">✅ العودة للمكتب</button>
        </div>
      </div>
    `;
    document.body.appendChild(this.root);

    this._init3D();
    this._bindEvents();
    this._updateStepUI();

    this._clock.start();
    this._loop();
  }

  _init3D() {
    const wrap = this.root.querySelector('#pc3d-canvas');
    const w = Math.max(window.innerWidth, 320);
    const h = Math.max(window.innerHeight, 240);

    this._scene = new THREE.Scene();
    this._scene.background = new THREE.Color('#0c1322');
    this._scene.fog = new THREE.Fog('#0c1322', 3.4, 8.5);

    this._camera = new THREE.PerspectiveCamera(46, w / h, 0.04, 24);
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

    // Crisp TechNova IT Workbench Studio Lighting
    const amb = new THREE.AmbientLight('#cbd5e1', 0.65);
    const hemi = new THREE.HemisphereLight('#e0f2fe', '#1e293b', 0.6);
    const key = new THREE.DirectionalLight('#fff8eb', 1.45);
    key.position.set(1.6, 2.5, 2.2);
    const rim = new THREE.DirectionalLight('#38bdf8', 0.72);
    rim.position.set(-2.0, 1.6, -1.5);
    const benchSpot = new THREE.PointLight('#fef3c7', 1.1, 4.5, 1.5);
    benchSpot.position.set(0.0, 1.45, 0.55);
    this._scene.add(amb, hemi, key, rim, benchSpot);

    this._buildWorkbench();
    this._buildPCCase();
    this._buildSpareAndMonitor();
    this._updateMonitorScreen();
  }

  _buildWorkbench() {
    const mDesk = this._m({ color: '#272c36', roughness: 0.72, metalness: 0.18 });
    const mWall = this._m({ color: '#111827', roughness: 0.9 });
    const mPeg = this._m({ color: '#1e293b', roughness: 0.65, metalness: 0.35 });

    // Workbench surface & dark workshop back wall
    this._put(new THREE.BoxGeometry(3.8, 0.08, 1.8), mDesk, 0, -0.04, 0, this._scene);
    this._put(new THREE.PlaneGeometry(5.5, 3.2), mWall, 0, 1.2, -0.85, this._scene);
    this._put(new RoundedBoxGeometry(2.1, 0.75, 0.04, 2, 0.01), mPeg, 0, 0.85, -0.82, this._scene);

    // Blue Anti-Static ESD Mat with German markings
    const matC = document.createElement('canvas');
    matC.width = 512; matC.height = 256;
    const g = matC.getContext('2d');
    g.fillStyle = '#0f3d68'; g.fillRect(0, 0, 512, 256);
    g.strokeStyle = 'rgba(125,211,252,0.28)'; g.lineWidth = 2;
    for (let x = 24; x < 512; x += 24) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
    for (let y = 24; y < 256; y += 24) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
    g.strokeStyle = '#38bdf8'; g.lineWidth = 5; g.strokeRect(8, 8, 496, 240);
    g.fillStyle = '#bae6fd'; g.font = 'bold 20px monospace';
    g.fillText('TECHNOVA IT · ESD SAFE WORKBENCH', 24, 34);
    g.fillStyle = '#fde047'; g.font = 'bold 16px monospace';
    g.fillText('ERSATZTEIL / SPARE', 300, 236);
    const matTex = new THREE.CanvasTexture(matC);
    matTex.colorSpace = THREE.SRGBColorSpace;
    this._texs.push(matTex);

    this._put(
      new THREE.BoxGeometry(1.75, 0.008, 0.88),
      this._m({ map: matTex, roughness: 0.78 }),
      0.06, 0.004, 0.08, this._scene
    );

    // Magnetic Screw Bowl + Precision Screwdriver prop
    const mChrome = this._m({ color: '#cbd5e1', roughness: 0.25, metalness: 0.85 });
    const mGrip = this._m({ color: '#f97316', roughness: 0.55 });
    this._put(new THREE.CylinderGeometry(0.065, 0.048, 0.025, 16), mChrome, -0.62, 0.016, 0.28, this._scene);
    this._put(new THREE.CylinderGeometry(0.011, 0.011, 0.11, 10), mGrip, -0.45, 0.015, 0.36, this._scene, [0, 0.4, Math.PI / 2]);
    this._put(new THREE.CylinderGeometry(0.003, 0.003, 0.12, 8), mChrome, -0.35, 0.015, 0.31, this._scene, [0, 0.4, Math.PI / 2]);
  }

  _makeSpinningFan(radius, parent, x, y, z, rot = [0, 0, 0], withRgb = false) {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(grp);

    const mFrame = this._m({ color: '#111827', roughness: 0.5, metalness: 0.3 });
    const mBlade = this._m({ color: '#334155', roughness: 0.4, metalness: 0.25 });
    this._put(new THREE.TorusGeometry(radius, radius * 0.13, 8, 20), mFrame, 0, 0, 0, grp);

    if (withRgb) {
      const rgbMat = this._m({ color: '#1e293b', emissive: '#38bdf8', emissiveIntensity: 0.0 });
      this._rgbMats.push(rgbMat);
      this._put(new THREE.TorusGeometry(radius * 0.96, radius * 0.06, 8, 20), rgbMat, 0, 0, 0.006, grp);
    }

    const rotor = new THREE.Group();
    this._put(new THREE.CylinderGeometry(radius * 0.28, radius * 0.28, 0.018, 12), mFrame, 0, 0, 0, rotor, [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const blade = this._put(
        new THREE.BoxGeometry(radius * 0.68, radius * 0.22, 0.006),
        mBlade,
        Math.cos(a) * radius * 0.46,
        Math.sin(a) * radius * 0.46,
        0,
        rotor,
        [0.32, 0, a]
      );
      blade.updateMatrix();
    }
    grp.add(rotor);
    this._fans.push(rotor);
    return grp;
  }

  _buildPartMesh(partKey, isSpare = false) {
    const g = new THREE.Group();
    const isFaulty = !isSpare && this._contract.faultPart === partKey;

    const faultEmissive = isFaulty ? '#ef4444' : isSpare ? '#22c55e' : '#000000';
    const baseEmissiveInt = isFaulty ? 0.55 : isSpare ? 0.25 : 0.0;

    const mBody = this._m({
      color: isFaulty ? '#3b1518' : '#1e293b',
      emissive: faultEmissive,
      emissiveIntensity: baseEmissiveInt,
      roughness: 0.38,
      metalness: 0.55
    });
    const mAccent = this._m({
      color: isFaulty ? '#f87171' : '#38bdf8',
      emissive: isFaulty ? '#ef4444' : '#0284c7',
      emissiveIntensity: isFaulty ? 0.9 : 0.22,
      roughness: 0.3
    });
    const mGold = this._m({ color: '#eab308', roughness: 0.25, metalness: 0.85 });

    if (partKey === 'ram') {
      // Tall DDR5 Memory Stick with heatspreader & top RGB bar
      this._put(new RoundedBoxGeometry(0.018, 0.175, 0.044, 2, 0.004), mBody, 0, 0, 0, g);
      this._put(new THREE.BoxGeometry(0.016, 0.17, 0.010), mAccent, 0, 0, 0.022, g);
      this._put(new THREE.BoxGeometry(0.008, 0.155, 0.008), mGold, 0, 0, -0.022, g);
      // Generous invisible touch hitbox for effortless mobile tapping
      const hit = this._put(new THREE.BoxGeometry(0.075, 0.21, 0.09), this._bm({ visible: false }), 0, 0, 0, g);
      hit.userData.isHitbox = true;
    } else if (partKey === 'gpu') {
      // Dual-Fan RTX Workstation GPU
      this._put(new RoundedBoxGeometry(0.32, 0.056, 0.145, 2, 0.008), mBody, 0, 0, 0, g);
      this._put(new THREE.BoxGeometry(0.28, 0.012, 0.010), mAccent, 0, 0.012, 0.074, g);
      this._put(new THREE.BoxGeometry(0.14, 0.008, 0.012), mGold, -0.05, 0, -0.073, g);
      this._makeSpinningFan(0.042, g, -0.075, -0.03, 0.0, [Math.PI / 2, 0, 0], false);
      this._makeSpinningFan(0.042, g, 0.075, -0.03, 0.0, [Math.PI / 2, 0, 0], false);
      this._put(new THREE.BoxGeometry(0.35, 0.09, 0.17), this._bm({ visible: false }), 0, 0, 0, g);
    } else if (partKey === 'ssd') {
      // M.2 2280 NVMe SSD with controller & NAND chips
      const mPcb = this._m({
        color: isFaulty ? '#7f1d1d' : '#0f5132',
        emissive: faultEmissive,
        emissiveIntensity: baseEmissiveInt,
        roughness: 0.45
      });
      this._put(new THREE.BoxGeometry(0.125, 0.036, 0.008), mPcb, 0, 0, 0, g);
      this._put(new THREE.BoxGeometry(0.028, 0.024, 0.012), mBody, -0.025, 0, 0.003, g);
      this._put(new THREE.BoxGeometry(0.028, 0.024, 0.012), mBody, 0.022, 0, 0.003, g);
      this._put(new THREE.BoxGeometry(0.012, 0.030, 0.010), mGold, 0.062, 0, 0, g);
      this._put(new THREE.BoxGeometry(0.16, 0.085, 0.07), this._bm({ visible: false }), 0, 0, 0, g);
    } else {
      // Modular 750W ATX PSU Module
      this._put(new RoundedBoxGeometry(0.21, 0.12, 0.16, 2, 0.01), mBody, 0, 0, 0, g);
      this._put(new THREE.BoxGeometry(0.18, 0.022, 0.008), mAccent, 0, 0.02, 0.082, g);
      this._put(new THREE.BoxGeometry(0.12, 0.036, 0.008), mGold, 0, -0.025, 0.082, g);
      this._put(new THREE.BoxGeometry(0.24, 0.15, 0.19), this._bm({ visible: false }), 0, 0, 0, g);
    }

    return { group: g, pulseMat: mBody, accentMat: mAccent };
  }

  _buildPCCase() {
    // Open Mid-Tower Chassis centered slightly left on the ESD mat
    this._caseRoot = new THREE.Group();
    this._caseRoot.position.set(-0.18, 0.01, -0.02);
    this._scene.add(this._caseRoot);

    const mShell = this._m({ color: '#141a24', roughness: 0.42, metalness: 0.62 });
    const mInner = this._m({ color: '#0b1019', roughness: 0.65, metalness: 0.35 });
    const mShroud = this._m({ color: '#1e293b', roughness: 0.5, metalness: 0.48 });

    // Case structural walls: bottom, top, rear, front, backplate (open towards +Z camera!)
    this._put(new RoundedBoxGeometry(0.62, 0.028, 0.28, 2, 0.008), mShell, 0, 0.014, 0, this._caseRoot);
    this._put(new RoundedBoxGeometry(0.62, 0.028, 0.28, 2, 0.008), mShell, 0, 0.666, 0, this._caseRoot);
    this._put(new RoundedBoxGeometry(0.026, 0.68, 0.28, 2, 0.008), mShell, -0.298, 0.34, 0, this._caseRoot);
    this._put(new RoundedBoxGeometry(0.028, 0.68, 0.28, 2, 0.008), mShell, 0.298, 0.34, 0, this._caseRoot);
    this._put(new THREE.BoxGeometry(0.58, 0.63, 0.02), mInner, 0, 0.34, -0.125, this._caseRoot);
    // PSU lower shroud cover (right side left open if PSU is the faulty part!)
    this._put(new THREE.BoxGeometry(0.32, 0.145, 0.23), mShroud, 0.12, 0.095, -0.01, this._caseRoot);

    // Top RGB Case Light Strip
    const stripRgb = this._m({ color: '#0f172a', emissive: '#38bdf8', emissiveIntensity: 0.0 });
    this._rgbMats.push(stripRgb);
    this._put(new THREE.BoxGeometry(0.52, 0.012, 0.016), stripRgb, 0, 0.646, 0.09, this._caseRoot);

    // Physical 3D Power Button on top-right of the PC chassis
    this._powerBtnGroup = new THREE.Group();
    this._powerBtnGroup.position.set(0.22, 0.684, 0.07);
    this._caseRoot.add(this._powerBtnGroup);
    this._powerRingMat = this._m({ color: '#334155', emissive: '#38bdf8', emissiveIntensity: 0.15, roughness: 0.25 });
    this._put(new THREE.CylinderGeometry(0.028, 0.032, 0.014, 18), mShell, 0, 0, 0, this._powerBtnGroup);
    this._put(new THREE.TorusGeometry(0.018, 0.004, 8, 18), this._powerRingMat, 0, 0.008, 0, this._powerBtnGroup, [Math.PI / 2, 0, 0]);
    this._put(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 12), this._bm({ visible: false }), 0, 0.01, 0, this._powerBtnGroup);
    this._tagInteractive(this._powerBtnGroup, 'power');

    // Detailed ATX Motherboard PCB Texture
    const mbC = document.createElement('canvas');
    mbC.width = 512; mbC.height = 512;
    const g = mbC.getContext('2d');
    g.fillStyle = '#0d1522'; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = 'rgba(56,189,248,0.22)'; g.lineWidth = 2;
    for (let i = 24; i < 488; i += 22) {
      g.beginPath(); g.moveTo(i, 30); g.lineTo(i, 480); g.stroke();
      g.beginPath(); g.moveTo(30, i); g.lineTo(480, i); g.stroke();
    }
    g.fillStyle = '#1e293b';
    g.fillRect(34, 40, 68, 175); // VRM Heatsink Left
    g.fillRect(116, 32, 165, 42); // VRM Heatsink Top
    g.fillRect(320, 350, 125, 95); // Chipset Heatsink
    g.fillStyle = '#64748b'; g.font = 'bold 20px monospace';
    g.fillText('TECHNOVA Z790 PRO', 140, 485);
    const mbTex = new THREE.CanvasTexture(mbC);
    mbTex.colorSpace = THREE.SRGBColorSpace;
    this._texs.push(mbTex);

    this._put(
      new THREE.BoxGeometry(0.42, 0.44, 0.012),
      this._m({ map: mbTex, roughness: 0.52, metalness: 0.25 }),
      -0.04, 0.40, -0.105, this._caseRoot
    );

    // EZ-Debug Motherboard Status LED (Blinks Red while broken -> Solid Green on POST OK!)
    this._ezDebugMat = this._m({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 2.2 });
    this._put(new THREE.SphereGeometry(0.011, 10, 8), this._ezDebugMat, 0.145, 0.56, -0.095, this._caseRoot);

    // CPU Air Cooler Tower + Spinning Fan
    const mAlum = this._m({ color: '#94a3b8', roughness: 0.28, metalness: 0.82 });
    this._put(new RoundedBoxGeometry(0.11, 0.11, 0.09, 2, 0.01), mAlum, -0.07, 0.47, -0.055, this._caseRoot);
    this._makeSpinningFan(0.046, this._caseRoot, -0.07, 0.47, -0.006, [0, 0, 0], true);

    // Rear Exhaust & Front Intake Spinning RGB Case Fans
    this._makeSpinningFan(0.058, this._caseRoot, -0.275, 0.50, -0.01, [0, Math.PI / 2, 0], true);
    this._makeSpinningFan(0.058, this._caseRoot, 0.275, 0.49, -0.01, [0, -Math.PI / 2, 0], true);
    this._makeSpinningFan(0.058, this._caseRoot, 0.275, 0.34, -0.01, [0, -Math.PI / 2, 0], true);

    // Installed Motherboard Components (RAM, GPU, NVMe SSD, PSU)
    this._partSlots = {
      ram: new THREE.Vector3(0.075, 0.47, -0.075),
      gpu: new THREE.Vector3(-0.06, 0.30, -0.025),
      ssd: new THREE.Vector3(-0.05, 0.375, -0.092),
      psu: new THREE.Vector3(-0.16, 0.09, -0.02)
    };

    // Decorative second RAM stick beside the main RAM slot
    const mRamDeco = this._m({ color: '#1e293b', roughness: 0.38, metalness: 0.5 });
    this._put(new RoundedBoxGeometry(0.016, 0.175, 0.042, 2, 0.003), mRamDeco, 0.045, 0.47, -0.075, this._caseRoot);

    this._installedParts = {};
    for (const key of ['ram', 'gpu', 'ssd', 'psu']) {
      const built = this._buildPartMesh(key, false);
      built.group.position.copy(this._partSlots[key]);
      this._caseRoot.add(built.group);
      this._installedParts[key] = built;

      if (key === this._contract.faultPart) {
        this._faultyObj = built;
        this._tagInteractive(built.group, 'faulty');
      }
    }

    // Glowing Green 3D Target Ghost Slot (appears after pulling out the faulty part!)
    const fKey = this._contract.faultPart;
    const ghostDims =
      fKey === 'ram' ? [0.028, 0.185, 0.055] :
      fKey === 'gpu' ? [0.33, 0.068, 0.155] :
      fKey === 'ssd' ? [0.135, 0.045, 0.022] :
      [0.22, 0.13, 0.17];

    this._slotGhostMat = this._m({
      color: '#4ade80',
      emissive: '#22c55e',
      emissiveIntensity: 1.1,
      transparent: true,
      opacity: 0.34,
      depthWrite: false
    });
    this._slotGhost = new THREE.Mesh(this._g(new THREE.BoxGeometry(...ghostDims)), this._slotGhostMat);
    this._slotGhost.position.copy(this._partSlots[fKey]);
    this._slotGhost.visible = false;
    this._caseRoot.add(this._slotGhost);
    this._tagInteractive(this._slotGhost, 'slot_ghost');

    // Removable Tempered Glass Side Panel + 4 Knurled Thumbscrews
    this._glassClosedPos = new THREE.Vector3(0, 0.34, 0.145);
    this._glassOpenPos = new THREE.Vector3(-0.74, 0.34, 0.22);
    this._glassGroup = new THREE.Group();
    this._glassGroup.position.copy(this._glassClosedPos);
    this._caseRoot.add(this._glassGroup);

    this._glassMat = this._m({
      color: '#bae6fd',
      roughness: 0.08,
      metalness: 0.2,
      transparent: true,
      opacity: 0.26,
      depthWrite: false
    });
    const mBorder = this._m({ color: '#0f172a', roughness: 0.4, metalness: 0.5 });
    const mScrew = this._m({ color: '#cbd5e1', roughness: 0.25, metalness: 0.85 });

    this._put(new THREE.BoxGeometry(0.60, 0.64, 0.010), this._glassMat, 0, 0, 0, this._glassGroup);
    // Thin dark bezel border
    this._put(new THREE.BoxGeometry(0.60, 0.024, 0.013), mBorder, 0, 0.31, 0, this._glassGroup);
    this._put(new THREE.BoxGeometry(0.60, 0.024, 0.013), mBorder, 0, -0.31, 0, this._glassGroup);
    this._put(new THREE.BoxGeometry(0.024, 0.64, 0.013), mBorder, -0.29, 0, 0, this._glassGroup);
    this._put(new THREE.BoxGeometry(0.024, 0.64, 0.013), mBorder, 0.29, 0, 0, this._glassGroup);
    [[-0.27, 0.29], [0.27, 0.29], [-0.27, -0.29], [0.27, -0.29]].forEach(([sx, sy]) => {
      this._put(new THREE.CylinderGeometry(0.012, 0.012, 0.018, 12), mScrew, sx, sy, 0.006, this._glassGroup, [Math.PI / 2, 0, 0]);
    });
    this._tagInteractive(this._glassGroup, 'glass');
  }

  _buildSpareAndMonitor() {
    // 1. Fresh Replacement 3D Component resting on the blue ESD Mat to the right!
    const fKey = this._contract.faultPart;
    this._spareObj = this._buildPartMesh(fKey, true);
    this._spareStartPos = new THREE.Vector3(0.46, 0.09, 0.24);
    this._spareObj.group.position.copy(this._spareStartPos);
    if (fKey === 'ram') this._spareObj.group.rotation.set(0, 0.2, Math.PI / 2);
    else if (fKey === 'ssd') this._spareObj.group.rotation.set(-Math.PI / 2, 0, 0.2);
    else this._spareObj.group.rotation.set(0, -0.35, 0);
    this._scene.add(this._spareObj.group);
    this._tagInteractive(this._spareObj.group, 'spare');

    // 2. Live 3D Diagnostic Monitor sitting to the right of the PC Case!
    const mon = new THREE.Group();
    mon.position.set(0.56, 0.01, -0.14);
    mon.rotation.y = -0.32;
    this._scene.add(mon);

    const mMon = this._m({ color: '#111827', roughness: 0.42, metalness: 0.55 });
    this._put(new RoundedBoxGeometry(0.22, 0.014, 0.16, 2, 0.004), mMon, 0, 0.007, 0, mon);
    this._put(new THREE.BoxGeometry(0.04, 0.22, 0.025), mMon, 0, 0.12, -0.04, mon);
    this._put(new RoundedBoxGeometry(0.56, 0.34, 0.024, 2, 0.008), mMon, 0, 0.34, -0.01, mon);

    this._monCanvas = document.createElement('canvas');
    this._monCanvas.width = 512;
    this._monCanvas.height = 300;
    this._monTex = new THREE.CanvasTexture(this._monCanvas);
    this._monTex.colorSpace = THREE.SRGBColorSpace;
    this._texs.push(this._monTex);

    this._put(
      new THREE.PlaneGeometry(0.52, 0.30),
      this._bm({ map: this._monTex }),
      0, 0.34, 0.004, mon
    );
  }

  _updateMonitorScreen() {
    if (!this._monCanvas || !this._monTex) return;
    const g = this._monCanvas.getContext('2d');
    const w = 512, h = 300;
    const ct = this._contract;

    if (this._poweredOn) {
      g.fillStyle = '#031d14';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#4ade80'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
      g.fillStyle = '#4ade80'; g.font = 'bold 30px monospace';
      g.fillText('✓ UEFI BIOS POST: OK', 26, 62);
      g.fillStyle = '#e2e8f0'; g.font = '20px monospace';
      g.fillText('CPU: AMD Ryzen 7 · 42°C', 26, 110);
      g.fillText('RAM: 32GB DDR5-6000 OK', 26, 144);
      g.fillText('GPU & NVMe: HEALTHY 100%', 26, 178);
      g.fillStyle = '#38bdf8'; g.font = 'bold 22px monospace';
      g.fillText('> Ubuntu 26.04 LTS Booted!', 26, 230);
      g.fillStyle = '#fde047'; g.font = 'bold 20px monospace';
      g.fillText(`CONTRACT ${ct.code} PASSED`, 26, 268);
    } else if (this._step >= 3) {
      g.fillStyle = '#0b1629';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#38bdf8'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
      g.fillStyle = '#38bdf8'; g.font = 'bold 28px monospace';
      g.fillText('TECHNOVA DIAGNOSTIC', 26, 62);
      g.fillStyle = '#4ade80'; g.font = 'bold 22px monospace';
      g.fillText('✓ NEW HARDWARE DETECTED', 26, 128);
      g.fillStyle = '#fde047'; g.font = '20px monospace';
      g.fillText(this._step === 3 ? '> Close Side Glass Panel' : '> Press POWER BUTTON', 26, 182);
    } else {
      g.fillStyle = '#1f080b';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#ef4444'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
      g.fillStyle = '#f87171'; g.font = 'bold 30px monospace';
      g.fillText('! HARDWARE POST ERROR', 26, 60);
      g.fillStyle = '#fecaca'; g.font = 'bold 24px monospace';
      g.fillText(ct.errCode, 26, 114);
      g.fillStyle = '#e2e8f0'; g.font = '20px monospace';
      g.fillText(ct.errLine, 26, 156);
      g.fillStyle = '#fde047'; g.font = '18px monospace';
      g.fillText(
        this._step === 0
          ? '> STEP 1: Remove Side Glass'
          : this._step === 1
            ? '> STEP 2: Pull Faulty Part'
            : '> STEP 3: Snap Spare Part',
        26, 232
      );
    }
    this._monTex.needsUpdate = true;
  }

  _updateStepUI() {
    const hint = this.root.querySelector('#pc3d-hint');
    const acts = this.root.querySelector('#pc3d-actions');
    const ct = this._contract;
    if (!hint) return;

    hint.classList.toggle('done', this._step === 5);
    acts?.classList.toggle('show', this._step === 5);

    if (this._step === 0) {
      hint.textContent = '1️⃣ اضغط على الغطاء الزجاجي للكيس لفكّه وفتحه';
      this._targetYaw = 0.24; this._targetPitch = 0.20; this._targetDist = 1.62;
      this._targetLookAt.set(0.06, 0.38, 0.0);
    } else if (this._step === 1) {
      hint.textContent = `2️⃣ اضغط مباشرة على ${ct.partAr} العطلانة (تضوي أحمر) لسحبها`;
      this._targetYaw = 0.04; this._targetPitch = 0.14; this._targetDist = 1.24;
      this._targetLookAt.set(-0.18, 0.36, -0.02);
    } else if (this._step === 2) {
      hint.textContent = `3️⃣ اضغط على القطعة الجديدة عالطاولة (يمين) لتركيبها بالمذربورد`;
      this._targetYaw = 0.26; this._targetPitch = 0.28; this._targetDist = 1.48;
      this._targetLookAt.set(0.08, 0.28, 0.04);
    } else if (this._step === 3) {
      hint.textContent = '4️⃣ ممتاز! اضغط على الغطاء الزجاجي (يسار) لإغلاق الكيس';
      this._targetYaw = -0.18; this._targetPitch = 0.18; this._targetDist = 1.65;
      this._targetLookAt.set(-0.26, 0.36, 0.02);
    } else if (this._step === 4) {
      hint.textContent = '5️⃣ اضغط زر التشغيل (Power) أعلى الكيس للتشغيل والفحص!';
      this._targetYaw = 0.22; this._targetPitch = 0.42; this._targetDist = 1.45;
      this._targetLookAt.set(0.06, 0.46, 0.0);
    } else {
      hint.textContent = `✅ تم الإصلاح وإقلاع النظام بنجاح! (${ct.code})`;
      this._targetYaw = 0.34; this._targetPitch = 0.18; this._targetDist = 1.66;
      this._targetLookAt.set(0.14, 0.38, -0.02);
    }

    this._updateMonitorScreen();
  }

  _handlePartTap(partKey) {
    if (this._step === 0 && partKey === 'glass') {
      this._step = 1;
      this._sfx('glass');
      this._animateTo(this._glassGroup, this._glassOpenPos, new THREE.Euler(0, 0.32, 0), 7.5);
      this._updateStepUI();
    } else if (this._step === 1 && partKey === 'faulty') {
      this._step = 2;
      this._sfx('pull');
      // Slide faulty part out to the discard side of the desk
      this._animateTo(this._faultyObj.group, new THREE.Vector3(-0.62, 0.07, 0.38), new THREE.Euler(0.4, 0.6, 0.2), 7.5);
      this._slotGhost.visible = true;
      this._updateStepUI();
    } else if (this._step === 2 && (partKey === 'spare' || partKey === 'slot_ghost')) {
      this._step = 3;
      this._sfx('snap');
      this._slotGhost.visible = false;
      // Reparent spare part into caseRoot preserving world position, then animate smoothly into slot!
      this._caseRoot.attach(this._spareObj.group);
      this._animateTo(this._spareObj.group, this._partSlots[this._contract.faultPart], new THREE.Euler(0, 0, 0), 9.0);
      this._updateStepUI();
    } else if (this._step === 3 && partKey === 'glass') {
      this._step = 4;
      this._sfx('glass');
      this._animateTo(this._glassGroup, this._glassClosedPos, new THREE.Euler(0, 0, 0), 8.5);
      this._updateStepUI();
    } else if (this._step === 4 && partKey === 'power') {
      this._step = 5;
      this._poweredOn = true;
      this._sfx('boot');
      this._completeContractRewards();
      this._updateStepUI();
    } else {
      this._sfx('wrong');
    }
  }

  _completeContractRewards() {
    const ct = this._contract;
    const daily = getDailyBenchState();
    const meta = (gameState.state.meta = gameState.state.meta || {});
    meta.pcRepairsDone = (Number(meta.pcRepairsDone) || 0) + 1;

    const c = ausbildungSystem.ensure();
    const p = gameState.state.player;

    if (daily.count < daily.maxPaid) {
      meta.pcBenchCount = (Number(meta.pcBenchCount) || 0) + 1;
      const payMult = ausbildungSystem.hasUpgrade('thinkpad') ? 1.15 : 1.0;
      const xpMult = ausbildungSystem.hasUpgrade('dual_monitor') ? 1.15 : 1.0;
      const earnedPay = Math.round(ct.pay * payMult);
      const earnedXp = Math.round(ct.xp * xpMult);

      p.money = Math.round(((p.money || 0) + earnedPay) * 100) / 100;
      c.xp += earnedXp;
      c.trust = Math.min(100, c.trust + ct.trust);
      meta.ausbildungXp = c.xp;
      ausbildungSystem.addTransaction(`🔧 صيانة PC (${ct.code})`, earnedPay);

      if (p.needs) {
        p.needs.energy = Math.max(5, (p.needs.energy ?? 80) - 8);
        p.needs.mood = Math.min(100, (p.needs.mood ?? 75) + 8);
      }
      timeSystem.advanceMinutes(30);
      eventBus.emit('ui:toast', `🔧 صيانة ناجحة (${ct.code})! +${earnedPay} € · +${earnedXp} XP · +${ct.trust}% ثقة`);
    } else {
      c.xp += 10;
      meta.ausbildungXp = c.xp;
      eventBus.emit('ui:toast', '🔧 تدريب صيانة ناجح (+10 XP) — العقود المدفوعة تتجدد غداً!');
    }

    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');
  }

  _bindEvents() {
    const dom = this._renderer.domElement;
    let pointerDown = false;
    let downX = 0;
    let downY = 0;
    let lastX = 0;
    let lastY = 0;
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
        this._targetYaw = THREE.MathUtils.clamp(this._targetYaw - dx * 0.0065, -0.85, 0.95);
        this._targetPitch = THREE.MathUtils.clamp(this._targetPitch + dy * 0.005, 0.02, 0.72);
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
      if (hits.length === 0) return;

      // Prioritize the expected part for the current step if multiple hitboxes overlap along ray
      const expectedKey =
        this._step === 0 || this._step === 3 ? 'glass' :
        this._step === 1 ? 'faulty' :
        this._step === 2 ? 'spare' :
        this._step === 4 ? 'power' : '';

      let chosen = null;
      for (const h of hits) {
        const k = h.object?.userData?.partKey;
        if (!k) continue;
        if (k === expectedKey || (this._step === 2 && k === 'slot_ghost')) {
          chosen = k;
          break;
        }
        if (!chosen) chosen = k;
      }
      if (chosen) this._handlePartTap(chosen);
    };

    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);

    const onCamToggle = () => {
      zoomed = !zoomed;
      this._targetDist = zoomed ? 1.08 : 1.62;
      const btn = this.root.querySelector('#pc3d-cam');
      if (btn) btn.textContent = zoomed ? '🔭 إبعاد' : '🔍 تقريب';
    };
    const onExit = () => this.destroy();
    const onNext = () => {
      const nextIdx = (this._contractIdx + 1) % CONTRACTS.length;
      const cb = this.onClose;
      this.destroy();
      openPCBench3D({ contractIdx: nextIdx, onClose: cb });
    };
    const onResize = () => {
      if (!this._renderer || !this._camera) return;
      const w = Math.max(window.innerWidth, 320);
      const h = Math.max(window.innerHeight, 240);
      this._camera.aspect = w / h;
      this._camera.updateProjectionMatrix();
      this._renderer.setSize(w, h);
    };

    this.root.querySelector('#pc3d-cam')?.addEventListener('click', onCamToggle);
    this.root.querySelector('#pc3d-exit')?.addEventListener('click', onExit);
    this.root.querySelector('#pc3d-done-exit')?.addEventListener('click', onExit);
    this.root.querySelector('#pc3d-next')?.addEventListener('click', onNext);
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

    // 1. Smoothly orbit & frame camera
    const lerpF = Math.min(1, dt * 7.5);
    this._yaw += (this._targetYaw - this._yaw) * lerpF;
    this._pitch += (this._targetPitch - this._pitch) * lerpF;
    this._dist += (this._targetDist - this._dist) * lerpF;
    this._lookAt.lerp(this._targetLookAt, lerpF);

    const cx = this._lookAt.x + Math.sin(this._yaw) * Math.cos(this._pitch) * this._dist;
    const cy = this._lookAt.y + Math.sin(this._pitch) * this._dist;
    const cz = this._lookAt.z + Math.cos(this._yaw) * Math.cos(this._pitch) * this._dist;
    this._camera.position.set(cx, cy, cz);
    this._camera.lookAt(this._lookAt);

    // 2. Smoothly step active 3D object animations
    for (const [obj, anim] of this._anims.entries()) {
      const f = Math.min(1, dt * anim.speed);
      obj.position.lerp(anim.pos, f);
      obj.rotation.x += (anim.rot.x - obj.rotation.x) * f;
      obj.rotation.y += (anim.rot.y - obj.rotation.y) * f;
      obj.rotation.z += (anim.rot.z - obj.rotation.z) * f;
      if (obj.position.distanceTo(anim.pos) < 0.002) {
        obj.position.copy(anim.pos);
        obj.rotation.copy(anim.rot);
        this._anims.delete(obj);
      }
    }

    // 3. Diegetic 3D visual cues (pulsing faulty part / glass / spare / power button)
    const pulse = 0.5 + 0.5 * Math.sin(t * 6.0);
    if (this._glassMat) {
      this._glassMat.opacity = this._step === 0 || this._step === 3 ? 0.24 + pulse * 0.14 : 0.22;
    }
    if (this._faultyObj) {
      this._faultyObj.pulseMat.emissiveIntensity = this._step === 1 ? 0.45 + pulse * 0.9 : 0.18;
    }
    if (this._spareObj) {
      this._spareObj.pulseMat.emissiveIntensity = this._step === 2 ? 0.35 + pulse * 0.8 : 0.06;
    }
    if (this._slotGhost && this._slotGhost.visible) {
      this._slotGhostMat.opacity = 0.22 + pulse * 0.22;
    }
    if (this._powerRingMat) {
      this._powerRingMat.emissive.set(this._poweredOn ? '#4ade80' : '#38bdf8');
      this._powerRingMat.emissiveIntensity = this._step === 4 ? 0.8 + pulse * 1.6 : this._poweredOn ? 1.8 : 0.12;
    }

    // 4. Motherboard EZ-Debug LED, RGB Lighting & Spinning Fans!
    if (this._ezDebugMat) {
      if (this._poweredOn) {
        this._ezDebugMat.color.set('#4ade80');
        this._ezDebugMat.emissive.set('#22c55e');
        this._ezDebugMat.emissiveIntensity = 2.0;
      } else {
        this._ezDebugMat.color.set('#ef4444');
        this._ezDebugMat.emissive.set('#ef4444');
        this._ezDebugMat.emissiveIntensity = this._step < 3 ? 0.6 + pulse * 1.8 : 0.3;
      }
    }

    const targetFan = this._poweredOn ? 16.0 : 0.0;
    this._fanSpeed += (targetFan - this._fanSpeed) * Math.min(1, dt * 2.8);
    if (this._fanSpeed > 0.02) {
      for (let i = 0; i < this._fans.length; i++) {
        this._fans[i].rotation.z -= this._fanSpeed * dt;
      }
    }
    const targetRgb = this._poweredOn ? 1.65 : 0.0;
    for (let i = 0; i < this._rgbMats.length; i++) {
      this._rgbMats[i].emissiveIntensity += (targetRgb - this._rgbMats[i].emissiveIntensity) * Math.min(1, dt * 4.0);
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
    if (activeSession === this) activeSession = null;
    this.onClose?.();
  }
}

export function closePCBench3D() {
  if (activeSession) {
    activeSession.destroy();
    activeSession = null;
  }
}

export function openPCBench3D(opts = {}) {
  closePCBench3D();
  activeSession = new PCBench3DSession(opts);
  return activeSession;
}
