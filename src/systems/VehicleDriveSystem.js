import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from './TimeSystem.js';
import { ausbildungSystem } from './AusbildungSystem.js';

/* ============================================================================
 * VehicleDriveSystem.js
 * Full 3D First-Person Cockpit Driving Simulator for Germany!
 * Launches cleanly from Lindenstraße with ZERO edits to GermanStreetScene.js:
 *  - Mode 1: 🛴 E-Scooter (25 km/h electric ride — rent 2 € or own 180 €)
 *  - Mode 2: 🚗 German Luxury Sedan (130 km/h cockpit with rotating steering
 *    wheel, live km/h digital cluster, headlights & horn — owned via first_car
 *    OR instant Fahrschule Probefahrt test drive!)
 *  - Real German road loop: 50 km/h Stadtzone -> Blitzer speed camera (flashes
 *    red & fines -25 € if speeding!) -> 120 km/h Autobahn -> traffic weaving
 *    -> finish route for Euros + IT XP + Mood boost!
 * ============================================================================ */

let activeDriveOverlay = null;

function ensureVehicleMeta() {
  const meta = (gameState.state.meta = gameState.state.meta || {});
  if (typeof meta.ownsScooter !== 'boolean') meta.ownsScooter = false;
  if (typeof meta.driveTripsDone !== 'number') meta.driveTripsDone = 0;
  return meta;
}

function injectDriveStyles() {
  if (document.getElementById('azubi-drive-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-drive-styles';
  s.textContent = `
    .vd-street-btn {
      position: fixed;
      left: 232px;
      bottom: calc(20px + env(safe-area-inset-bottom, 0px));
      z-index: 44;
      height: 36px;
      padding: 0 12px;
      border-radius: 11px;
      border: 1px solid rgba(250, 204, 21, 0.58);
      background: rgba(15, 23, 42, 0.84);
      backdrop-filter: blur(8px);
      color: #fef08a;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      font-size: 0.74rem;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      pointer-events: auto !important;
      touch-action: manipulation;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.42);
    }
    body.azubi-clean-hud .vd-street-btn {
      opacity: 0.08 !important;
      pointer-events: none !important;
    }

    /* Garage Launcher Modal */
    .vd-modal-bg {
      position: fixed; inset: 0; z-index: 9740;
      background: rgba(2, 6, 23, 0.86);
      backdrop-filter: blur(10px);
      display: flex; align-items: center; justify-content: center;
      padding: 12px;
      pointer-events: auto !important;
      user-select: none; -webkit-user-select: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .vd-modal-bg * { box-sizing: border-box; }
    .vd-garage {
      width: min(540px, 96vw);
      max-height: 90dvh; overflow-y: auto;
      background: linear-gradient(155deg, #0b1120 0%, #15223d 100%);
      border: 1.5px solid rgba(250, 204, 21, 0.48);
      border-radius: 18px; padding: 15px 16px;
      box-shadow: 0 26px 65px rgba(0, 0, 0, 0.8);
    }
    .vd-card {
      background: rgba(15, 23, 42, 0.88);
      border: 1px solid rgba(148, 163, 184, 0.25);
      border-radius: 13px; padding: 11px 12px; margin-bottom: 9px;
    }
    .vd-card.gold { border-color: rgba(250, 204, 21, 0.55); background: rgba(66, 32, 6, 0.22); }
    .vd-btn {
      border: none; border-radius: 10px; padding: 8px 12px;
      font-weight: 800; font-size: 0.78rem; cursor: pointer;
      touch-action: manipulation;
    }
    .vd-btn-pri { background: linear-gradient(135deg, #38bdf8, #0284c7); color: #020617; }
    .vd-btn-gold { background: linear-gradient(135deg, #facc15, #eab308); color: #1e293b; }
    .vd-btn-grn { background: linear-gradient(135deg, #4ade80, #16a34a); color: #022c22; }
    .vd-btn-sec { background: #1e293b; border: 1px solid #475569; color: #e2e8f0; }

    /* Full 3D Driving Overlay */
    .vd-drive-root {
      position: fixed; inset: 0; z-index: 9760;
      background: #020617; overflow: hidden;
      pointer-events: auto !important;
      user-select: none; -webkit-user-select: none;
      touch-action: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .vd-drive-root * { box-sizing: border-box; }
    .vd-canvas { position: absolute; inset: 0; z-index: 1; }
    .vd-canvas canvas { width: 100% !important; height: 100% !important; display: block; }

    .vd-flash {
      position: absolute; inset: 0; z-index: 9;
      background: rgba(239, 68, 68, 0.65);
      opacity: 0; pointer-events: none;
      transition: opacity 0.14s ease;
    }
    .vd-flash.on { opacity: 1; }

    .vd-hud-top {
      position: absolute;
      top: calc(10px + env(safe-area-inset-top, 0px));
      left: 12px; right: 12px; z-index: 6;
      display: flex; justify-content: space-between; align-items: center; gap: 8px;
      pointer-events: none;
    }
    .vd-pill {
      background: rgba(15, 23, 42, 0.88);
      border: 1px solid rgba(148, 163, 184, 0.36);
      backdrop-filter: blur(8px);
      padding: 6px 12px; border-radius: 12px;
      font-size: 0.76rem; font-weight: 800;
      display: inline-flex; align-items: center; gap: 8px;
      pointer-events: auto;
    }
    .vd-sign-limit {
      width: 34px; height: 34px; border-radius: 50%;
      background: #ffffff; color: #0f172a;
      border: 4px solid #dc2626;
      font-size: 0.76rem; font-weight: 900;
      display: inline-flex; align-items: center; justify-content: center;
    }
    .vd-sign-limit.autobahn {
      border-color: #64748b; background: #e2e8f0; color: #0f172a;
      font-size: 0.68rem;
    }

    .vd-speedo {
      position: absolute;
      bottom: calc(16px + env(safe-area-inset-bottom, 0px));
      left: 50%; transform: translateX(-50%);
      z-index: 6;
      background: rgba(6, 11, 22, 0.88);
      border: 1.5px solid rgba(56, 189, 248, 0.5);
      backdrop-filter: blur(8px);
      border-radius: 16px; padding: 7px 16px;
      text-align: center; min-width: 152px;
      pointer-events: none;
    }
    .vd-spd-num {
      font-size: 1.5rem; font-weight: 900; line-height: 1;
      font-variant-numeric: tabular-nums; color: #38bdf8;
    }
    .vd-spd-sub { font-size: 0.64rem; color: #94a3b8; font-weight: 800; margin-top: 2px; }

    /* Touch Driving Controls (Steering Left/Right + Brake/Gas Pedals) */
    .vd-steer-pad {
      position: absolute;
      left: 16px;
      bottom: calc(18px + env(safe-area-inset-bottom, 0px));
      z-index: 7; display: flex; gap: 10px;
    }
    .vd-pedal-pad {
      position: absolute;
      right: 16px;
      bottom: calc(18px + env(safe-area-inset-bottom, 0px));
      z-index: 7; display: flex; gap: 10px; align-items: flex-end;
    }
    .vd-ctrl {
      width: 66px; height: 66px; border-radius: 18px;
      border: 2px solid rgba(255, 255, 255, 0.35);
      background: rgba(15, 23, 42, 0.72);
      color: #f8fafc; font-size: 1.35rem; font-weight: 900;
      display: flex; align-items: center; justify-content: center;
      cursor: pointer; touch-action: none;
      backdrop-filter: blur(6px);
    }
    .vd-ctrl.pressed { transform: scale(0.93); background: rgba(2, 132, 199, 0.85); border-color: #7dd3fc; }
    .vd-ctrl.gas {
      height: 82px; width: 64px;
      background: rgba(22, 163, 74, 0.62); border-color: rgba(74, 222, 128, 0.72);
      font-size: 0.84rem; flex-direction: column;
    }
    .vd-ctrl.brake {
      height: 62px; width: 60px;
      background: rgba(220, 38, 38, 0.56); border-color: rgba(248, 113, 113, 0.72);
      font-size: 0.8rem; flex-direction: column;
    }
    .vd-toast {
      position: absolute;
      top: calc(56px + env(safe-area-inset-top, 0px));
      left: 50%; transform: translateX(-50%);
      z-index: 10;
      background: rgba(15, 23, 42, 0.94);
      border: 1px solid rgba(56, 189, 248, 0.6);
      padding: 7px 15px; border-radius: 999px;
      font-size: 0.79rem; font-weight: 800;
      opacity: 0; transition: opacity 0.2s ease;
      pointer-events: none; white-space: nowrap;
    }
    .vd-toast.show { opacity: 1; }
  `;
  document.head.appendChild(s);
}

/* ============================================================================
 * 3D First-Person Cockpit Driving Session
 * ============================================================================ */

class GermanDriveSession {
  constructor({ vehicle = 'car', isTestDrive = false, onFinish = () => {} } = {}) {
    this.vehicle = vehicle; // 'scooter' | 'car'
    this.isTestDrive = isTestDrive;
    this.onFinish = onFinish;

    this._active = true;
    this._ended = false;
    this._geos = [];
    this._mats = [];
    this._texs = [];

    this._isCar = vehicle === 'car';
    this._maxKmh = this._isCar ? 132 : 28;
    this._routeLen = this._isCar ? 1150 : 420; // meters

    // Physics state
    this._x = 1.9;        // right lane (+X = right, -X = left)
    this._z = 0;          // progresses in -Z
    this._speed = 0;      // m/s
    this._steer = 0;      // -1..1
    this._distDone = 0;
    this._fines = 0;
    this._collisions = 0;
    this._blitzerTriggered = false;
    this._hitCooldown = 0;

    // Input flags
    this._in = { left: false, right: false, gas: false, brake: false };

    // Audio
    this._audioCtx = null;
    this._engOsc = null;
    this._engGain = null;

    this._clock = new THREE.Clock();
    this._rafId = null;

    this._mount();
  }

  _g(geo) { this._geos.push(geo); return geo; }
  _m(opts) { const m = new THREE.MeshStandardMaterial(opts); this._mats.push(m); return m; }
  _bm(opts) { const m = new THREE.MeshBasicMaterial(opts); this._mats.push(m); return m; }

  _canvasTex(w, h, draw, repX = 1, repY = 1) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    if (repX > 1 || repY > 1) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repX, repY);
    }
    this._texs.push(t);
    return t;
  }

  _initAudio() {
    if (this._audioCtx) {
      if (this._audioCtx.state === 'suspended') this._audioCtx.resume().catch(() => {});
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      this._audioCtx = ctx;

      const osc = ctx.createOscillator();
      osc.type = this._isCar ? 'sawtooth' : 'sine';
      osc.frequency.value = this._isCar ? 54 : 180;

      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = this._isCar ? 260 : 620;

      const g = ctx.createGain();
      g.gain.value = 0.0001;

      osc.connect(filt).connect(g).connect(ctx.destination);
      osc.start();
      this._engOsc = osc;
      this._engGain = g;
    } catch {
      // Ignore audio errors
    }
  }

  _sfx(type) {
    try {
      this._initAudio();
      const ctx = this._audioCtx;
      if (!ctx) return;
      const now = ctx.currentTime;
      const tone = (freq, dur, vol = 0.09, wave = 'triangle', delay = 0) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = wave;
        o.frequency.setValueAtTime(freq, now + delay);
        g.gain.setValueAtTime(0.0001, now + delay);
        g.gain.exponentialRampToValueAtTime(vol, now + delay + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
        o.connect(g).connect(ctx.destination);
        o.start(now + delay);
        o.stop(now + delay + dur + 0.02);
      };

      if (type === 'horn') {
        if (this._isCar) {
          tone(392, 0.24, 0.1, 'sawtooth', 0);
          tone(494, 0.24, 0.09, 'sawtooth', 0);
        } else {
          tone(1760, 0.14, 0.09, 'sine', 0);
          tone(2217, 0.14, 0.07, 'sine', 0.06);
        }
      } else if (type === 'blitzer') {
        tone(1280, 0.08, 0.11, 'square', 0);
        tone(880, 0.16, 0.1, 'sawtooth', 0.09);
      } else if (type === 'bump') {
        tone(110, 0.18, 0.14, 'sawtooth', 0);
      } else if (type === 'win') {
        tone(523, 0.12, 0.09, 'triangle', 0);
        tone(659, 0.12, 0.09, 'triangle', 0.1);
        tone(784, 0.14, 0.09, 'triangle', 0.2);
        tone(1046, 0.26, 0.1, 'triangle', 0.32);
      }
    } catch {
      // Ignore audio errors
    }
  }

  _toast(msg) {
    const el = this.root?.querySelector('#vd-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
  }

  _mount() {
    this.root = document.createElement('div');
    this.root.className = 'vd-drive-root';
    this.root.innerHTML = `
      <div class="vd-canvas" id="vd-canvas"></div>
      <div class="vd-flash" id="vd-flash"></div>

      <div class="vd-hud-top" dir="rtl">
        <div class="vd-pill">
          <span>${this._isCar ? '🚗 قيادة سيارتك' : '🛴 E-Scooter'}</span>
          <span>·</span>
          <span id="vd-dist" style="color:#4ade80;">0 / ${this._routeLen} m</span>
          <span class="vd-sign-limit" id="vd-limit">50</span>
        </div>
        <div style="display:flex; gap:6px; pointer-events:auto;">
          <button type="button" class="vd-btn vd-btn-sec" id="vd-horn">${this._isCar ? '📯 زامور' : '🔔 جرس'}</button>
          <button type="button" class="vd-btn" id="vd-exit" style="background:rgba(239,68,68,0.8); color:#fff;">✕ خروج</button>
        </div>
      </div>

      <div class="vd-toast" id="vd-toast"></div>

      <div class="vd-speedo" dir="ltr">
        <div class="vd-spd-num" id="vd-spd">0</div>
        <div class="vd-spd-sub" id="vd-gear">${this._isCar ? 'km/h · DRIVE [D]' : 'km/h · ECO MODE'}</div>
      </div>

      <div class="vd-steer-pad">
        <button type="button" class="vd-ctrl" id="vd-left">◀</button>
        <button type="button" class="vd-ctrl" id="vd-right">▶</button>
      </div>

      <div class="vd-pedal-pad">
        <button type="button" class="vd-ctrl brake" id="vd-brake"><span>🛑</span><span>فرامل</span></button>
        <button type="button" class="vd-ctrl gas" id="vd-gas"><span>⚡</span><span>بنزين</span></button>
      </div>
    `;
    document.body.appendChild(this.root);

    this._init3D();
    this._bindControls();
    this._toast(
      this._isCar
        ? '🚗 منطقة مدينة (50 km/h) — انتبه من كاميرا الرادار Blitzer قبل الأوتوبان!'
        : '🛴 انطلق بـ E-Scooter بمسارك وتجنّب السيارات!'
    );

    this._clock.start();
    this._loop();
  }

  _init3D() {
    const wrap = this.root.querySelector('#vd-canvas');
    const w = Math.max(window.innerWidth, 320);
    const h = Math.max(window.innerHeight, 240);

    this._scene = new THREE.Scene();
    this._scene.background = new THREE.Color('#7db4e8');
    this._scene.fog = new THREE.Fog('#9cc2e6', 28, 128);

    this._camera = new THREE.PerspectiveCamera(66, w / h, 0.06, 150);
    this._scene.add(this._camera);

    this._renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this._renderer.setSize(w, h);
    this._renderer.outputColorSpace = THREE.SRGBColorSpace;
    this._renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this._renderer.toneMappingExposure = 1.04;
    wrap.appendChild(this._renderer.domElement);

    const amb = new THREE.AmbientLight('#e2e8f0', 0.55);
    const hemi = new THREE.HemisphereLight('#dbeafe', '#475569', 0.65);
    const sun = new THREE.DirectionalLight('#fff6dc', 1.15);
    sun.position.set(16, 26, 12);
    this._scene.add(amb, hemi, sun);

    this._buildRoadWorld();
    this._buildCockpit();
    this._buildTrafficAndBlitzer();
  }

  _buildRoadWorld() {
    // Rich procedural German Asphalt with crisp white dashed lane markings
    const roadTex = this._canvasTex(256, 512, (g, w, h) => {
      g.fillStyle = '#2d343e';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 600; i++) {
        g.fillStyle = i % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.08)';
        g.fillRect((i * 53) % w, (i * 97) % h, 2, 4);
      }
      // Crisp outer white lines
      g.fillStyle = '#f8fafc';
      g.fillRect(10, 0, 8, h);
      g.fillRect(w - 18, 0, 8, h);
      // Center dashed divider
      g.fillStyle = '#e2e8f0';
      for (let y = 16; y < h; y += 96) {
        g.fillRect(w / 2 - 4, y, 8, 52);
      }
    }, 1, 80);

    const roadLenTotal = this._routeLen + 160;
    const road = new THREE.Mesh(
      this._g(new THREE.PlaneGeometry(8.6, roadLenTotal)),
      this._m({ map: roadTex, roughness: 0.72, metalness: 0.06 })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0, -roadLenTotal / 2 + 25);
    this._scene.add(road);

    // Grass verges & sidewalks
    const grassMat = this._m({ color: '#3b6e3f', roughness: 0.92 });
    const walkMat = this._m({ color: '#94a3b8', roughness: 0.86 });
    [-1, 1].forEach((side) => {
      const walk = new THREE.Mesh(this._g(new THREE.BoxGeometry(2.6, 0.14, roadLenTotal)), walkMat);
      walk.position.set(side * 5.6, 0.07, -roadLenTotal / 2 + 25);
      const grass = new THREE.Mesh(this._g(new THREE.PlaneGeometry(60, roadLenTotal)), grassMat);
      grass.rotation.x = -Math.PI / 2;
      grass.position.set(side * 36.5, -0.02, -roadLenTotal / 2 + 25);
      this._scene.add(walk, grass);
    });

    // Reusable street props (German buildings in city half, trees & blue signs on Autobahn half)
    const mTrunk = this._m({ color: '#5c4033', roughness: 0.9 });
    const mLeaf = this._m({ color: '#266335', roughness: 0.85 });
    const mPole = this._m({ color: '#475569', roughness: 0.4, metalness: 0.65 });
    const mLamp = this._m({ color: '#fef08a', emissive: '#fde047', emissiveIntensity: 1.5 });
    const bCols = ['#d6cab8', '#c8d3df', '#dfd0b8', '#cbd5e1', '#d2b8a3'];
    const bMats = bCols.map((c) => this._m({ color: c, roughness: 0.85 }));
    const mRoof = this._m({ color: '#9a3412', roughness: 0.82 });

    const cityEnd = Math.floor(this._routeLen * 0.45);
    for (let z = -14; z > -this._routeLen - 40; z -= 18) {
      const inCity = -z < cityEnd;
      [-1, 1].forEach((side) => {
        // Street lamp
        const px = side * 4.85;
        const pole = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.06, 0.08, 4.8, 6)), mPole);
        pole.position.set(px, 2.4, z);
        const lamp = new THREE.Mesh(this._g(new THREE.BoxGeometry(0.45, 0.12, 0.22)), mLamp);
        lamp.position.set(px - side * 0.4, 4.75, z);
        this._scene.add(pole, lamp);

        if (inCity) {
          const bh = 7 + ((Math.abs(z) % 3) * 2.5);
          const bld = new THREE.Mesh(this._g(new THREE.BoxGeometry(7.2, bh, 12.5)), bMats[Math.abs(z) % bMats.length]);
          bld.position.set(side * 11.2, bh / 2, z);
          const roof = new THREE.Mesh(this._g(new THREE.BoxGeometry(7.6, 0.9, 12.9)), mRoof);
          roof.position.set(side * 11.2, bh + 0.45, z);
          this._scene.add(bld, roof);
        } else {
          const tx = side * (8.5 + (Math.abs(z) % 5));
          const trunk = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.22, 0.28, 3.2, 6)), mTrunk);
          trunk.position.set(tx, 1.6, z);
          const crown = new THREE.Mesh(this._g(new THREE.SphereGeometry(2.1, 8, 7)), mLeaf);
          crown.position.set(tx, 4.4, z);
          this._scene.add(trunk, crown);
        }
      });
    }

    // German Overhead Autobahn Gantry Sign & Destination Finish Arch
    const makeOverheadSign = (zPos, title, sub, bg = '#1d4ed8') => {
      const tex = this._canvasTex(512, 128, (g, w, h) => {
        g.fillStyle = bg;
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#ffffff';
        g.lineWidth = 8;
        g.strokeRect(5, 5, w - 10, h - 10);
        g.fillStyle = '#ffffff';
        g.font = 'bold 40px sans-serif';
        g.textAlign = 'center';
        g.fillText(title, w / 2, 56);
        g.fillStyle = '#fef08a';
        g.font = 'bold 24px sans-serif';
        g.fillText(sub, w / 2, 98);
      });
      [-4.9, 4.9].forEach((gx) => {
        const p = new THREE.Mesh(this._g(new THREE.BoxGeometry(0.22, 5.6, 0.22)), mPole);
        p.position.set(gx, 2.8, zPos);
        this._scene.add(p);
      });
      const beam = new THREE.Mesh(this._g(new THREE.BoxGeometry(10.2, 0.22, 0.22)), mPole);
      beam.position.set(0, 5.4, zPos);
      const board = new THREE.Mesh(this._g(new THREE.PlaneGeometry(6.2, 1.5)), this._bm({ map: tex }));
      board.position.set(0, 4.65, zPos + 0.14);
      this._scene.add(beam, board);
    };

    if (this._isCar) {
      makeOverheadSign(-cityEnd, 'AUTOBAHN A100 · 120 km/h', 'TechNova IT / Zentrum →', '#1d4ed8');
    }
    makeOverheadSign(-this._routeLen, '🏁 ZIEL ERREICHT · ANKUNFT', 'TechNova IT & Lindenstraße', '#15803d');
  }

  _buildCockpit() {
    this._cockpit = new THREE.Group();
    this._camera.add(this._cockpit);

    if (this._isCar) {
      // Luxury German Sedan Interior (Leather Dash, Rotating Steering Wheel, Digital Cluster, Hood Star!)
      const mLeather = this._m({ color: '#111827', roughness: 0.55 });
      const mTrim = this._m({ color: '#cbd5e1', roughness: 0.22, metalness: 0.85 });
      const mAmbient = this._m({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 1.8 });
      const mHood = this._m({ color: '#1e293b', roughness: 0.22, metalness: 0.72 });

      // Hood visible outside the windshield + subtle chrome hood crest
      const hood = new THREE.Mesh(this._g(new RoundedBoxGeometry(1.55, 0.08, 1.3, 2, 0.03)), mHood);
      hood.position.set(0.18, -0.58, -1.62);
      const crest = new THREE.Mesh(this._g(new THREE.TorusGeometry(0.038, 0.006, 6, 14)), mTrim);
      crest.position.set(0.18, -0.5, -2.18);
      this._cockpit.add(hood, crest);

      // Dashboard + Ambient LED Luxury Strip + Windshield A-Pillars
      const dash = new THREE.Mesh(this._g(new RoundedBoxGeometry(1.75, 0.26, 0.45, 2, 0.04)), mLeather);
      dash.position.set(0.22, -0.5, -0.68);
      const ledStrip = new THREE.Mesh(this._g(new THREE.BoxGeometry(1.68, 0.012, 0.014)), mAmbient);
      ledStrip.position.set(0.22, -0.37, -0.46);
      const pillarL = new THREE.Mesh(this._g(new THREE.BoxGeometry(0.08, 0.95, 0.08)), mLeather);
      pillarL.position.set(-0.62, 0.05, -0.56);
      pillarL.rotation.set(0.28, 0, -0.14);
      const pillarR = new THREE.Mesh(this._g(new THREE.BoxGeometry(0.08, 0.95, 0.08)), mLeather);
      pillarR.position.set(0.95, 0.05, -0.56);
      pillarR.rotation.set(0.28, 0, 0.14);
      this._cockpit.add(dash, ledStrip, pillarL, pillarR);

      // Rotating Steering Wheel Pivot
      const wheel = new THREE.Group();
      wheel.position.set(0, -0.31, -0.45);
      wheel.rotation.x = -0.25;
      const rim = new THREE.Mesh(this._g(new THREE.TorusGeometry(0.165, 0.02, 10, 28)), mLeather);
      const hub = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.052, 0.052, 0.03, 16)), mLeather);
      hub.rotation.x = Math.PI / 2;
      const starRing = new THREE.Mesh(this._g(new THREE.TorusGeometry(0.026, 0.004, 6, 16)), mTrim);
      starRing.position.z = 0.017;
      const spokeH = new THREE.Mesh(this._g(new THREE.BoxGeometry(0.31, 0.024, 0.018)), mTrim);
      const spokeV = new THREE.Mesh(this._g(new THREE.BoxGeometry(0.026, 0.15, 0.018)), mTrim);
      spokeV.position.y = -0.08;
      wheel.add(rim, hub, starRing, spokeH, spokeV);
      this._cockpit.add(wheel);
      this._wheelRig = wheel;
    } else {
      // Modern German E-Scooter Handlebar Rig
      const mBar = this._m({ color: '#0f172a', roughness: 0.4, metalness: 0.5 });
      const mTeal = this._m({ color: '#0d9488', roughness: 0.35, metalness: 0.4 });
      const mDisp = this._m({ color: '#4ade80', emissive: '#22c55e', emissiveIntensity: 1.4 });

      const rig = new THREE.Group();
      rig.position.set(0, -0.36, -0.54);
      const stem = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.022, 0.024, 0.45, 10)), mTeal);
      stem.position.y = -0.2;
      const bar = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.016, 0.016, 0.56, 10)), mBar);
      bar.rotation.z = Math.PI / 2;
      const disp = new THREE.Mesh(this._g(new THREE.BoxGeometry(0.08, 0.028, 0.045)), mDisp);
      disp.position.set(0, 0.022, 0);
      rig.add(stem, bar, disp);
      this._cockpit.add(rig);
      this._wheelRig = rig;
    }
  }

  _buildTrafficAndBlitzer() {
    this._traffic = [];
    const carCols = ['#dc2626', '#2563eb', '#e2e8f0', '#0f172a', '#d97706', '#15803d'];
    const mGlass = this._m({ color: '#1e293b', roughness: 0.15, metalness: 0.5 });
    const mTail = this._m({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 1.8 });
    const mHead = this._m({ color: '#fef9c3', emissive: '#fef08a', emissiveIntensity: 1.8 });
    const mWheel = this._m({ color: '#111827', roughness: 0.85 });

    const count = this._isCar ? 10 : 5;
    for (let i = 0; i < count; i++) {
      const g = new THREE.Group();
      const bodyMat = this._m({ color: carCols[i % carCols.length], roughness: 0.32, metalness: 0.55 });
      const base = new THREE.Mesh(this._g(new RoundedBoxGeometry(1.85, 0.68, 4.15, 2, 0.08)), bodyMat);
      base.position.y = 0.54;
      const cabin = new THREE.Mesh(this._g(new RoundedBoxGeometry(1.58, 0.54, 2.05, 2, 0.08)), mGlass);
      cabin.position.set(0, 1.08, 0.1);
      g.add(base, cabin);

      [-0.72, 0.72].forEach((lx) => {
        const tl = new THREE.Mesh(this._g(new THREE.BoxGeometry(0.32, 0.12, 0.06)), mTail);
        tl.position.set(lx, 0.62, 2.08);
        const hl = new THREE.Mesh(this._g(new THREE.BoxGeometry(0.32, 0.12, 0.06)), mHead);
        hl.position.set(lx, 0.58, -2.08);
        g.add(tl, hl);
      });
      [[-0.9, 1.25], [0.9, 1.25], [-0.9, -1.25], [0.9, -1.25]].forEach(([wx, wz]) => {
        const w = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 10)), mWheel);
        w.rotation.z = Math.PI / 2;
        w.position.set(wx, 0.32, wz);
        g.add(w);
      });

      const oncoming = i % 2 === 1;
      const laneX = oncoming ? -1.9 : 1.9;
      if (oncoming) g.rotation.y = Math.PI;
      const startZ = -48 - i * (this._isCar ? 78 : 55);
      g.position.set(laneX, 0, startZ);
      this._scene.add(g);

      this._traffic.push({
        mesh: g,
        oncoming,
        speed: oncoming ? (this._isCar ? 15 : 8) : (this._isCar ? 12.5 : 5.5)
      });
    }

    // German Speed Camera Tower (Blitzer!) at 35% of city route
    this._blitzerZ = -Math.floor(this._routeLen * 0.34);
    const bPole = new THREE.Mesh(
      this._g(new THREE.CylinderGeometry(0.18, 0.2, 2.6, 12)),
      this._m({ color: '#475569', roughness: 0.45, metalness: 0.6 })
    );
    bPole.position.set(4.55, 1.3, this._blitzerZ);
    const lens = new THREE.Mesh(
      this._g(new THREE.CircleGeometry(0.12, 14)),
      this._m({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 1.4 })
    );
    lens.position.set(4.34, 2.05, this._blitzerZ + 0.18);
    lens.rotation.y = -0.4;
    this._scene.add(bPole, lens);
  }

  _bindControls() {
    const bindHold = (id, key) => {
      const btn = this.root.querySelector(id);
      if (!btn) return;
      const down = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._initAudio();
        this._in[key] = true;
        btn.classList.add('pressed');
      };
      const up = () => {
        this._in[key] = false;
        btn.classList.remove('pressed');
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointerleave', up);
      btn.addEventListener('pointercancel', up);
    };

    bindHold('#vd-left', 'left');
    bindHold('#vd-right', 'right');
    bindHold('#vd-gas', 'gas');
    bindHold('#vd-brake', 'brake');

    this.root.querySelector('#vd-horn')?.addEventListener('click', () => this._sfx('horn'));
    this.root.querySelector('#vd-exit')?.addEventListener('click', () => this._endDrive(false));

    const onKey = (e, down) => {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') this._in.left = down;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') this._in.right = down;
      if (e.code === 'KeyW' || e.code === 'ArrowUp') this._in.gas = down;
      if (e.code === 'KeyS' || e.code === 'ArrowDown' || e.code === 'Space') this._in.brake = down;
      if (down && e.code === 'KeyH') this._sfx('horn');
    };
    const kd = (e) => onKey(e, true);
    const ku = (e) => onKey(e, false);
    const onResize = () => {
      if (!this._renderer || !this._camera) return;
      this._camera.aspect = window.innerWidth / window.innerHeight;
      this._camera.updateProjectionMatrix();
      this._renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('resize', onResize);

    this._unbind = () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('resize', onResize);
    };
  }

  _endDrive(completed) {
    if (this._ended) return;
    this._ended = true;

    const p = gameState.state.player;
    const c = ausbildungSystem.ensure();

    if (completed) {
      this._sfx('win');
      const bonusCash = this.isTestDrive ? 0 : this._isCar ? 38 : 18;
      const xpGain = this._isCar ? 26 : 14;
      const meta = ensureVehicleMeta();
      meta.driveTripsDone += 1;

      if (bonusCash > 0) {
        p.money = Math.round(((p.money || 0) + bonusCash) * 100) / 100;
        ausbildungSystem.addTransaction(
          this._isCar ? '🚗 توصيلة سريعة بسيارتك (Express)' : '🛴 مشوار E-Scooter سريع',
          bonusCash
        );
      }
      c.xp += xpGain;
      gameState.state.meta.ausbildungXp = c.xp;
      if (p.needs) {
        p.needs.mood = Math.min(100, (p.needs.mood ?? 75) + 12);
        p.needs.stress = Math.max(0, (p.needs.stress ?? 20) - 10);
      }
      timeSystem.advanceMinutes(15);
      eventBus.emit('hud:refresh');
      eventBus.emit(
        'ui:toast',
        bonusCash > 0
          ? `🏁 وصلت بنجاح! +${bonusCash} € · +${xpGain} XP · +12 مزاج`
          : `🏁 أنهيت القيادة التجريبية بنجاح! (+${xpGain} XP · +12 مزاج)`
      );
    }

    setTimeout(() => {
      const cb = this.onFinish;
      this.destroy();
      cb({ completed });
    }, completed ? 750 : 60);
  }

  _loop() {
    if (!this._active) return;
    this._rafId = requestAnimationFrame(() => this._loop());
    const dt = Math.min(this._clock.getDelta(), 0.05);

    const maxMs = this._maxKmh / 3.6;
    const accel = this._isCar ? 10.5 : 4.2;
    const brakeDecel = this._isCar ? 18.0 : 9.0;

    if (this._in.gas) this._speed = Math.min(maxMs, this._speed + accel * dt);
    else if (this._in.brake) this._speed = Math.max(0, this._speed - brakeDecel * dt);
    else this._speed = Math.max(0, this._speed - 3.6 * dt);

    const steerInput = (this._in.left ? -1 : 0) + (this._in.right ? 1 : 0);
    this._steer += (steerInput - this._steer) * Math.min(1, dt * 8.5);

    if (this._speed > 0.3) {
      const steerRate = (this._isCar ? 4.8 : 3.4) * Math.min(1, this._speed / 6);
      this._x = THREE.MathUtils.clamp(this._x + this._steer * steerRate * dt, -3.4, 3.4);
    }

    this._z -= this._speed * dt;
    this._distDone = Math.min(this._routeLen, Math.max(0, -this._z));

    const kmh = Math.round(this._speed * 3.6);
    const inAutobahn = this._isCar && this._distDone >= this._routeLen * 0.45;

    // Speed Camera (Blitzer) check in 50 km/h German city zone!
    if (this._isCar && !this._blitzerTriggered && this._z <= this._blitzerZ) {
      this._blitzerTriggered = true;
      if (kmh > 58) {
        this._fines += 25;
        this._sfx('blitzer');
        const fl = this.root.querySelector('#vd-flash');
        fl?.classList.add('on');
        setTimeout(() => fl?.classList.remove('on'), 220);

        const p = gameState.state.player;
        if ((p.money || 0) >= 25) {
          p.money = Math.round(((p.money || 0) - 25) * 100) / 100;
          ausbildungSystem.addTransaction('📸 مخالفة سرعة Blitzer (ألمانيا)', -25);
          eventBus.emit('hud:refresh');
        }
        this._toast(`📸 فلاش Blitzer! سرعتك ${kmh} km/h بمنطقة 50 (-25 € مخالفة)!`);
      } else {
        this._toast('✅ مررت أمام الرادار Blitzer بسرعة نظامية — سائق ألماني محترف!');
      }
    }

    // Update Traffic & Collision Check
    if (this._hitCooldown > 0) this._hitCooldown -= dt;
    for (const tr of this._traffic) {
      tr.mesh.position.z += (tr.oncoming ? tr.speed : -tr.speed) * dt;
      if (tr.mesh.position.z > this._z + 25) {
        tr.mesh.position.z = this._z - (120 + Math.random() * 80);
      }
      const dz = Math.abs(tr.mesh.position.z - this._z);
      const dx = Math.abs(tr.mesh.position.x - this._x);
      if (dz < 3.1 && dx < 1.38 && this._hitCooldown <= 0) {
        this._hitCooldown = 1.4;
        this._collisions++;
        this._speed *= 0.32;
        this._sfx('bump');
        this._toast('💥 انتبه! احتكاك بسيارة — خفّف السرعة والتزم مسارك');
      }
    }

    // Camera & Rotating Steering Wheel Physics
    const eyeY = this._isCar ? 1.24 : 1.56;
    const roadVib = Math.sin(this._z * 2.2) * 0.008 * Math.min(1, this._speed / 18);
    this._camera.position.set(this._x, eyeY + roadVib, this._z);
    this._camera.rotation.set(0, -this._steer * 0.045, -this._steer * 0.032);
    this._camera.fov = 66 + Math.min(14, (kmh / 130) * 14);
    this._camera.updateProjectionMatrix();

    if (this._wheelRig) {
      if (this._isCar) this._wheelRig.rotation.z = -this._steer * 0.85;
      else this._wheelRig.rotation.y = -this._steer * 0.25;
    }

    // Live Engine Sound Pitch
    if (this._audioCtx && this._engOsc && this._engGain) {
      const baseHz = this._isCar ? 52 + kmh * 1.45 : 165 + kmh * 6.5;
      this._engOsc.frequency.setTargetAtTime(baseHz, this._audioCtx.currentTime, 0.06);
      const vol = this._speed > 0.2 ? (this._isCar ? 0.055 : 0.03) : 0.014;
      this._engGain.gain.setTargetAtTime(vol, this._audioCtx.currentTime, 0.08);
    }

    // Update HUD Readouts
    const spdEl = this.root.querySelector('#vd-spd');
    const distEl = this.root.querySelector('#vd-dist');
    const limEl = this.root.querySelector('#vd-limit');
    if (spdEl) {
      spdEl.textContent = String(kmh);
      spdEl.style.color = !inAutobahn && kmh > 55 ? '#f87171' : '#38bdf8';
    }
    if (distEl) distEl.textContent = `${Math.round(this._distDone)} / ${this._routeLen} m`;
    if (limEl) {
      limEl.textContent = inAutobahn ? '120' : this._isCar ? '50' : '25';
      limEl.classList.toggle('autobahn', inAutobahn);
    }

    if (this._distDone >= this._routeLen) {
      this._endDrive(true);
    }

    this._renderer.render(this._scene, this._camera);
  }

  destroy() {
    this._active = false;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    this._unbind?.();
    if (this._engOsc) {
      try { this._engOsc.stop(); } catch { /* ignore */ }
    }
    if (this._audioCtx) {
      this._audioCtx.close().catch(() => {});
      this._audioCtx = null;
    }
    this._geos.forEach((g) => g.dispose());
    this._mats.forEach((m) => m.dispose());
    this._texs.forEach((t) => t.dispose());
    if (this._renderer) {
      this._renderer.dispose();
      this._renderer.forceContextLoss();
      this._renderer = null;
    }
    this.root?.remove();
    activeDriveOverlay = null;
  }
}

/* ============================================================================
 * Street Garage Launcher & Parked E-Scooter / Car Hook (Zero Street Edits!)
 * ============================================================================ */

export function attachVehicleDrive(scene, renderer = null, { preset = 'street' } = {}) {
  if (!scene || preset !== 'street') return { dispose() {} };

  injectDriveStyles();
  ensureVehicleMeta();

  let garageEl = null;

  const closeGarage = () => {
    if (garageEl) {
      garageEl.remove();
      garageEl = null;
    }
  };

  const launchDrive = (vehicle, isTestDrive) => {
    closeGarage();
    if (activeDriveOverlay) activeDriveOverlay.destroy();
    activeDriveOverlay = new GermanDriveSession({
      vehicle,
      isTestDrive
    });
  };

  const openGarageModal = () => {
    closeGarage();
    const bg = document.createElement('div');
    bg.className = 'vd-modal-bg';
    bg.addEventListener('pointerdown', (e) => e.stopPropagation());
    bg.addEventListener('pointermove', (e) => e.stopPropagation());
    bg.addEventListener('click', (e) => {
      if (e.target === bg) closeGarage();
    });

    const box = document.createElement('div');
    box.className = 'vd-garage';
    box.dir = 'rtl';
    bg.appendChild(box);
    document.body.appendChild(bg);
    garageEl = bg;

    const render = () => {
      const meta = ensureVehicleMeta();
      const ownsCar = ausbildungSystem.hasUpgrade('first_car');
      const ownsScooter = meta.ownsScooter;
      const money = Number(gameState.state.player?.money || 0);
      const moneyStr = money.toFixed(2).replace('.00', '');

      box.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; padding-bottom:8px; border-bottom:1px solid rgba(148,163,184,0.24);">
          <div>
            <strong style="font-size:0.96rem; color:#fde047;">🚗 مرآب وقيادة ألمانيا (Lindenstraße)</strong>
            <div style="font-size:0.71rem; color:#94a3b8;">رصيدك: <strong style="color:#4ade80;">${moneyStr} €</strong> · مشاوير مكتملة: ${meta.driveTripsDone}</div>
          </div>
          <button type="button" id="vd-g-close" style="background:rgba(239,68,68,0.24); color:#fecaca; border:1px solid rgba(239,68,68,0.48); border-radius:8px; padding:4px 10px; font-weight:800; cursor:pointer;">✕</button>
        </div>

        <div class="vd-card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
            <strong style="font-size:0.86rem;">🛴 E-Scooter كهربائي (25 km/h)</strong>
            <span style="font-size:0.73rem; font-weight:800; color:${ownsScooter ? '#4ade80' : '#38bdf8'};">${ownsScooter ? '✓ مملوك' : 'شراء 180 € أو إيجار 2 €'}</span>
          </div>
          <div style="font-size:0.73rem; color:#94a3b8; margin-bottom:9px; line-height:1.4;">
            مشوار سريع داخل الحي بيكسبك <strong>+18 € · +14 XP</strong> ومزاج عالي.
          </div>
          <div style="display:flex; gap:7px; flex-wrap:wrap;">
            ${
              ownsScooter
                ? `<button type="button" class="vd-btn vd-btn-grn" id="vd-ride-sc" style="flex:1;">▶ انطلق بالسكوتر مجاناً</button>`
                : `<button type="button" class="vd-btn vd-btn-pri" id="vd-rent-sc" style="flex:1;">🛴 إيجار سريع (2 €)</button>
                   <button type="button" class="vd-btn vd-btn-sec" id="vd-buy-sc">شراء دائم (180 €)</button>`
            }
          </div>
        </div>

        <div class="vd-card gold">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
            <strong style="font-size:0.86rem; color:#fef08a;">🚗 سيارة سيدان ألمانية (Stadt + Autobahn 130 km/h)</strong>
            <span style="font-size:0.73rem; font-weight:800; color:${ownsCar ? '#4ade80' : '#fbbf24'};">${ownsCar ? '✓ سيارتك الخاصة' : 'Fahrschule متاح'}</span>
          </div>
          <div style="font-size:0.73rem; color:#cbd5e1; margin-bottom:9px; line-height:1.45;">
            كابينة قيادة 3D ودركسيون بيلف معك + رادار ألماني <strong>Blitzer</strong> + طريق أوتوبان مفتوح!<br>
            ${ownsCar ? 'ربح المشوار السريع بسيارتك: <strong style="color:#4ade80;">+38 € · +26 XP</strong>' : 'اشترِ السيارة من متجر الهاتف لامتلاكها والربح منها، أو جرّبها الآن بدرس Fahrschule!'}
          </div>
          <button type="button" class="vd-btn vd-btn-gold" id="vd-drive-car" style="width:100%;">
            ${ownsCar ? '🚗 تشغيل سيارتك والانطلاق للأوتوبان (+38 €)' : '🚦 قيادة تجريبية (Fahrschule Probefahrt · مجاناً)'}
          </button>
        </div>
      `;

      box.querySelector('#vd-g-close')?.addEventListener('click', closeGarage);

      box.querySelector('#vd-ride-sc')?.addEventListener('click', () => launchDrive('scooter', false));
      box.querySelector('#vd-rent-sc')?.addEventListener('click', () => {
        const p = gameState.state.player;
        if ((p.money || 0) < 2) {
          eventBus.emit('ui:toast', '💸 تحتاج 2 € لاستئجار السكوتر');
          return;
        }
        p.money = Math.round(((p.money || 0) - 2) * 100) / 100;
        ausbildungSystem.addTransaction('🛴 إيجار E-Scooter', -2);
        eventBus.emit('hud:refresh');
        launchDrive('scooter', false);
      });

      box.querySelector('#vd-buy-sc')?.addEventListener('click', () => {
        const p = gameState.state.player;
        if ((p.money || 0) < 180) {
          eventBus.emit('ui:toast', '💸 تحتاج 180 € لشراء E-Scooter');
          return;
        }
        p.money = Math.round(((p.money || 0) - 180) * 100) / 100;
        ensureVehicleMeta().ownsScooter = true;
        ausbildungSystem.addTransaction('🛴 شراء E-Scooter شخصي', -180);
        eventBus.emit('hud:refresh');
        eventBus.emit('ui:toast', '🎉 مبروك! صار عندك E-Scooter شخصي!');
        render();
      });

      box.querySelector('#vd-drive-car')?.addEventListener('click', () => {
        launchDrive('car', !ownsCar);
      });
    };

    render();
  };

  const hostParent = renderer?.domElement?.parentElement?.parentElement || document.body;
  const streetBtn = document.createElement('button');
  streetBtn.type = 'button';
  streetBtn.className = 'vd-street-btn';
  streetBtn.dir = 'rtl';
  streetBtn.textContent = '🚗 قيادة / 🛴 سكوتر';
  streetBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  streetBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openGarageModal();
  });
  hostParent.appendChild(streetBtn);

  return {
    dispose() {
      closeGarage();
      if (activeDriveOverlay) {
        activeDriveOverlay.destroy();
        activeDriveOverlay = null;
      }
      streetBtn.remove();
    }
  };
}
