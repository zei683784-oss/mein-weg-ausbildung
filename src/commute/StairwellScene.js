import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { i18n } from '../systems/I18nSystem.js';
import { FPSHandsModule } from '../player/FPSHandsModule.js';
import { launchDoorCommute } from './WorkdayModule.js';

let activeStairwell = null;

export class StairwellScene {
  constructor(options = {}) {
    this.direction = options.direction || 'down'; // 'down' | 'up'
    this.onExitHome = options.onExitHome || (() => {});
    this.onBackHome = options.onBackHome || (() => {});

    this._active = true;
    this._textures = [];
    this._doorOpening = false;
    this._doorAngle = 0;
    this._doorTarget = 0;
    this._doorPivot = null;
    this._currentInteract = null;

    this._playerPos =
      this.direction === 'up'
        ? new THREE.Vector3(0, 1.65, -6.2)
        : new THREE.Vector3(0, 1.65, 6.2);
    this._yaw = this.direction === 'up' ? Math.PI : 0;
    this._pitch = -0.04;
    this._walkBob = 0;

    this._joyPointerId = null;
    this._lookPointerId = null;
    this._joyOrigin = { x: 0, y: 0 };
    this._joyVec = { x: 0, y: 0 };
    this._lastLook = { x: 0, y: 0 };
    this._keys = {};

    this._audioCtx = null;
    this._clock = new THREE.Clock();
    this._rafId = null;

    this._mount();
  }

  _lang() {
    const sample = String(i18n.t('creation.title') || '');
    if (/[\u0600-\u06FF]/.test(sample)) return 'ar';
    const raw = String(
      i18n.lang ||
      i18n.currentLang ||
      document.documentElement.lang ||
      gameState.state.settings?.language ||
      'ar'
    ).toLowerCase();
    if (raw.startsWith('ar') || document.documentElement.dir === 'rtl') return 'ar';
    if (raw.startsWith('de')) return 'de';
    return 'en';
  }

  _tr(ar, de, en) {
    const l = this._lang();
    return l === 'de' ? de : l === 'en' ? en : ar;
  }

  _sfx(type) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!this._audioCtx) this._audioCtx = new Ctx();
      if (this._audioCtx.state === 'suspended') this._audioCtx.resume();
      const ctx = this._audioCtx;
      const now = ctx.currentTime;

      const tone = (freq, dur, gainVal = 0.08, wave = 'sine', delay = 0) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + delay);
        g.gain.setValueAtTime(0.0001, now + delay);
        g.gain.exponentialRampToValueAtTime(gainVal, now + delay + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
        osc.connect(g).connect(ctx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + dur + 0.02);
      };

      if (type === 'click') {
        tone(920, 0.06, 0.07, 'triangle', 0);
      } else if (type === 'door') {
        const len = Math.floor(ctx.sampleRate * 0.42);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filt = ctx.createBiquadFilter();
        filt.type = 'bandpass';
        filt.frequency.value = 1600;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.07, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
        src.connect(filt).connect(g).connect(ctx.destination);
        src.start(now);
      }
    } catch {
      // Ignore audio errors
    }
  }

  _injectStyles() {
    document.getElementById('st-stairwell-styles')?.remove();
    const s = document.createElement('style');
    s.id = 'st-stairwell-styles';
    s.textContent = `
      .st-root {
        position: fixed;
        inset: 0;
        z-index: 9500;
        background: #0b1220;
        overflow: hidden;
        pointer-events: auto !important;
        user-select: none;
        -webkit-user-select: none;
        touch-action: none;
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
        color: #f8fafc;
      }
      .st-root * { box-sizing: border-box; }
      .st-canvas-wrap { position: absolute; inset: 0; z-index: 1; }
      .st-canvas-wrap canvas { width: 100% !important; height: 100% !important; display: block; }

      .st-hud-top {
        position: absolute;
        top: calc(10px + env(safe-area-inset-top, 0px));
        left: 12px;
        right: 12px;
        z-index: 5;
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 10px;
        pointer-events: none;
      }
      .st-chip {
        background: rgba(15, 23, 42, 0.82);
        border: 1px solid rgba(148, 163, 184, 0.28);
        backdrop-filter: blur(10px);
        padding: 7px 12px;
        border-radius: 12px;
        font-size: 0.78rem;
        font-weight: 700;
        pointer-events: auto;
      }
      .st-objective {
        background: rgba(15, 23, 42, 0.86);
        border: 1px solid rgba(56, 189, 248, 0.4);
        backdrop-filter: blur(10px);
        padding: 7px 14px;
        border-radius: 999px;
        font-size: 0.8rem;
        font-weight: 700;
        color: #e0f2fe;
        max-width: 60%;
      }
      .st-crosshair {
        position: absolute;
        top: 50%;
        left: 50%;
        width: 7px;
        height: 7px;
        margin: -3.5px 0 0 -3.5px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.8);
        z-index: 4;
        pointer-events: none;
      }
      .st-toast {
        position: absolute;
        top: calc(58px + env(safe-area-inset-top, 0px));
        left: 50%;
        transform: translateX(-50%);
        z-index: 12;
        background: rgba(15, 23, 42, 0.94);
        border: 1px solid rgba(56, 189, 248, 0.55);
        color: #f8fafc;
        padding: 8px 16px;
        border-radius: 999px;
        font-size: 0.82rem;
        font-weight: 700;
        opacity: 0;
        transition: opacity 0.25s ease;
        pointer-events: none;
        white-space: nowrap;
        max-width: 92vw;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .st-toast.show { opacity: 1; }

      .st-joy-zone {
        position: absolute;
        left: 18px;
        bottom: calc(18px + env(safe-area-inset-bottom, 0px));
        width: 118px;
        height: 118px;
        border-radius: 50%;
        background: rgba(15, 23, 42, 0.42);
        border: 2px solid rgba(255, 255, 255, 0.2);
        z-index: 6;
        display: flex;
        align-items: center;
        justify-content: center;
        pointer-events: auto !important;
        touch-action: none;
      }
      .st-joy-knob {
        width: 48px;
        height: 48px;
        border-radius: 50%;
        background: radial-gradient(circle at 35% 35%, #7dd3fc, #0284c7);
        border: 2px solid rgba(255, 255, 255, 0.7);
        pointer-events: none;
      }
      .st-interact-btn {
        display: none;
        position: absolute;
        right: 18px;
        bottom: calc(26px + env(safe-area-inset-bottom, 0px));
        z-index: 8;
        background: linear-gradient(135deg, #38bdf8, #0284c7);
        color: #020617;
        border: 2px solid rgba(255, 255, 255, 0.65);
        padding: 12px 18px;
        border-radius: 14px;
        font-size: 0.88rem;
        font-weight: 800;
        cursor: pointer;
        pointer-events: auto !important;
      }
      .st-interact-btn.visible { display: inline-flex; align-items: center; gap: 7px; }
    `;
    document.head.appendChild(s);
  }

  _mount() {
    this._injectStyles();
    const isRtl = this._lang() === 'ar';
    const objText =
      this.direction === 'up'
        ? this._tr('🏠 اصعد للدرج وافتح باب شقتك', '🏠 Geh hoch zur Wohnungstür', '🏠 Walk up to your apartment door')
        : this._tr('🚪 انزل للأسفل وافتح باب العمارة (Nr. 14)', '🚪 Geh runter zur Haustür (Nr. 14)', '🚪 Walk down to Building Door Nr. 14');

    this.root = document.createElement('div');
    this.root.className = 'st-root';
    this.root.innerHTML = `
      <div class="st-canvas-wrap" id="st-canvas-wrap"></div>
      <div class="st-crosshair"></div>
      <div class="st-hud-top" dir="${isRtl ? 'rtl' : 'ltr'}">
        <div class="st-chip">🕒 ${timeSystem.getFormattedTime()} · Treppenhaus</div>
        <div class="st-objective">${objText}</div>
      </div>
      <div class="st-toast" id="st-toast"></div>
      <div class="st-joy-zone" id="st-joy-zone">
        <div class="st-joy-knob" id="st-joy-knob"></div>
      </div>
      <button type="button" class="st-interact-btn" id="st-interact-btn"></button>
    `;
    document.body.appendChild(this.root);

    this._init3D();
    this._bindControls();
    this._clock.start();
    this._loop();
  }

  _toast(msg) {
    const el = this.root?.querySelector('#st-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  _canvasTex(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this._textures.push(t);
    return t;
  }

  _init3D() {
    const wrap = this.root.querySelector('#st-canvas-wrap');
    const w = Math.max(window.innerWidth, 320);
    const h = Math.max(window.innerHeight, 240);

    this._scene = new THREE.Scene();
    this._scene.background = new THREE.Color('#1e293b');
    this._scene.fog = new THREE.Fog('#1e293b', 10, 26);

    this._camera = new THREE.PerspectiveCamera(62, w / h, 0.1, 45);
    this._camera.rotation.order = 'YXZ';
    this._scene.add(this._camera);

    this._renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this._renderer.setSize(w, h);
    this._renderer.outputColorSpace = THREE.SRGBColorSpace;
    wrap.appendChild(this._renderer.domElement);

    this._hands = new FPSHandsModule(this._camera, this._scene);

    const hemi = new THREE.HemisphereLight('#fef3c7', '#334155', 0.85);
    this._scene.add(hemi);

    this._hallLight = new THREE.PointLight('#fde68a', 1.8, 18);
    this._hallLight.position.set(0, 3.1, 0);
    this._scene.add(this._hallLight);

    const wallMat = new THREE.MeshStandardMaterial({ color: '#d6cfc2', roughness: 0.9 });
    const floorMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.72 });
    const railMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.4 });

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 18), floorMat);
    floor.rotation.x = -Math.PI / 2;
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 18), wallMat);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = 3.6;

    const wallL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.6, 18), wallMat);
    wallL.position.set(-2.5, 1.8, 0);
    const wallR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.6, 18), wallMat);
    wallR.position.set(2.5, 1.8, 0);
    this._scene.add(floor, ceil, wallL, wallR);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 14), railMat);
    rail.position.set(2.22, 0.95, 0);
    this._scene.add(rail);

    const boardTex = this._canvasTex(512, 256, (ctx, bw, bh) => {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, bw, bh);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, bw - 16, bh - 16);
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText('SCHWARZES BRETT · HAUS 14', 32, 58);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '24px sans-serif';
      ctx.fillText('• Ruhezeit: 22:00 – 06:00 Uhr', 32, 118);
      ctx.fillText('• Linie 42 fährt alle 10 Min', 32, 165);
      ctx.fillText('• Gelber Sack: Dienstag 07:00', 32, 212);
    });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.9), new THREE.MeshBasicMaterial({ map: boardTex }));
    board.position.set(-2.38, 1.65, 1.2);
    board.rotation.y = Math.PI / 2;
    this._scene.add(board);

    const aptDoor = new THREE.Mesh(
      new THREE.BoxGeometry(1.25, 2.35, 0.14),
      new THREE.MeshStandardMaterial({ color: '#7c2d12', roughness: 0.75 })
    );
    aptDoor.position.set(0, 1.175, 8.6);
    this._scene.add(aptDoor);

    this._doorPivot = new THREE.Group();
    this._doorPivot.position.set(-0.62, 1.175, -8.6);
    const exitDoor = new THREE.Mesh(
      new RoundedBoxGeometry(1.25, 2.35, 0.14, 2, 0.03),
      new THREE.MeshStandardMaterial({ color: '#1e3a8a', roughness: 0.55 })
    );
    exitDoor.position.set(0.62, 0, 0);
    this._doorPivot.add(exitDoor);
    this._scene.add(this._doorPivot);
  }

  _bindControls() {
    const joyZone = this.root.querySelector('#st-joy-zone');
    const joyKnob = this.root.querySelector('#st-joy-knob');
    const canvasWrap = this.root.querySelector('#st-canvas-wrap');

    const onJoyDown = (e) => {
      if (this._doorOpening) return;
      e.stopPropagation();
      this._joyPointerId = e.pointerId;
      const r = joyZone.getBoundingClientRect();
      this._joyOrigin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      this._updateJoy(e.clientX, e.clientY, joyKnob);
    };
    const onPointerMove = (e) => {
      if (e.pointerId === this._joyPointerId) {
        this._updateJoy(e.clientX, e.clientY, joyKnob);
      } else if (e.pointerId === this._lookPointerId) {
        const dx = e.clientX - this._lastLook.x;
        const dy = e.clientY - this._lastLook.y;
        this._lastLook = { x: e.clientX, y: e.clientY };
        this._yaw -= dx * 0.0045;
        this._pitch = Math.max(-0.55, Math.min(0.45, this._pitch - dy * 0.0038));
      }
    };
    const onPointerUp = (e) => {
      if (e.pointerId === this._joyPointerId) {
        this._joyPointerId = null;
        this._joyVec = { x: 0, y: 0 };
        joyKnob.style.transform = 'translate(0px, 0px)';
      }
      if (e.pointerId === this._lookPointerId) this._lookPointerId = null;
    };
    const onLookDown = (e) => {
      if (e.target.closest('button') || e.target.closest('#st-joy-zone')) return;
      this._lookPointerId = e.pointerId;
      this._lastLook = { x: e.clientX, y: e.clientY };
    };

    joyZone.addEventListener('pointerdown', onJoyDown);
    canvasWrap.addEventListener('pointerdown', onLookDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    const onKeyDown = (e) => {
      this._keys[e.code] = true;
      if (e.code === 'KeyE' && this._currentInteract && !this._doorOpening) {
        this._triggerInteract(this._currentInteract.id);
      }
    };
    const onKeyUp = (e) => {
      this._keys[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      if (!this._renderer || !this._camera) return;
      this._camera.aspect = window.innerWidth / window.innerHeight;
      this._camera.updateProjectionMatrix();
      this._renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onResize);

    const btn = this.root.querySelector('#st-interact-btn');
    btn.addEventListener('click', () => {
      if (!this._currentInteract || this._doorOpening) return;
      this._triggerInteract(this._currentInteract.id);
    });

    this._unbind = () => {
      joyZone.removeEventListener('pointerdown', onJoyDown);
      canvasWrap.removeEventListener('pointerdown', onLookDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
    };
  }

  _updateJoy(cx, cy, knob) {
    const maxR = 38;
    let dx = cx - this._joyOrigin.x;
    let dy = cy - this._joyOrigin.y;
    const d = Math.hypot(dx, dy);
    if (d > maxR) {
      dx = (dx / d) * maxR;
      dy = (dy / d) * maxR;
    }
    this._joyVec = { x: dx / maxR, y: dy / maxR };
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  _checkInteractables() {
    const p = this._playerPos;
    let found = null;
    if (Math.hypot(p.x, p.z + 7.6) < 2.5) {
      found = { id: 'exitStreet', label: this._tr('🚪 افتح باب العمارة للشارع', '🚪 Haustür öffnen', '🚪 Open Door to Street') };
    } else if (Math.hypot(p.x, p.z - 7.6) < 2.5) {
      found = { id: 'enterApt', label: this._tr('🏠 ادخل شقتك', '🏠 Wohnung betreten', '🏠 Enter Apartment') };
    } else if (Math.hypot(p.x + 1.4, p.z - 1.2) < 2.6) {
      found = { id: 'board', label: this._tr('📋 اقرأ لوحة الإعلانات', '📋 Schwarzes Brett lesen', '📋 Read Notice Board') };
    }

    this._currentInteract = found;
    const btn = this.root?.querySelector('#st-interact-btn');
    if (btn) {
      if (found) {
        btn.textContent = found.label;
        btn.classList.add('visible');
      } else {
        btn.classList.remove('visible');
      }
    }
  }

  _triggerInteract(id) {
    if (id === 'board') {
      this._sfx('click');
      this._toast(this._tr('📋 Ruhezeit 22:00-06:00 · الباص 42 كل 10 دقائق', '📋 Ruhezeit 22:00-06:00 · Bus 42 alle 10 Min', '📋 Quiet hours 22:00-06:00 · Bus 42 every 10m'));
      return;
    }
    if (id === 'enterApt') {
      this._sfx('door');
      this.destroy();
      this.onBackHome();
      return;
    }
    if (id === 'exitStreet') {
      this._doorOpening = true;
      this._doorTarget = -1.25;
      this._sfx('door');
      setTimeout(() => {
        if (!this._active) return;
        const cb = this.onExitHome;
        this.destroy();
        launchDoorCommute({ onClose: cb });
      }, 650);
    }
  }

  _loop() {
    if (!this._active) return;
    this._rafId = requestAnimationFrame(() => this._loop());
    const dt = Math.min(this._clock.getDelta(), 0.05);

    if (this._doorPivot) {
      this._doorAngle += (this._doorTarget - this._doorAngle) * Math.min(1, dt * 6);
      this._doorPivot.rotation.y = this._doorAngle;
    }

    let moveX = this._doorOpening ? 0 : this._joyVec.x;
    let moveZ = this._doorOpening ? 0 : this._joyVec.y;
    if (!this._doorOpening) {
      if (this._keys.KeyW || this._keys.ArrowUp) moveZ -= 1;
      if (this._keys.KeyS || this._keys.ArrowDown) moveZ += 1;
      if (this._keys.KeyA || this._keys.ArrowLeft) moveX -= 1;
      if (this._keys.KeyD || this._keys.ArrowRight) moveX += 1;
    }

    const len = Math.hypot(moveX, moveZ);
    if (len > 0.08 && !this._doorOpening) {
      const normX = moveX / Math.max(1, len);
      const normZ = moveZ / Math.max(1, len);
      const spd = 3.8 * dt;
      const sin = Math.sin(this._yaw);
      const cos = Math.cos(this._yaw);
      const dx = (-sin * -normZ + cos * normX) * spd;
      const dz = (-cos * -normZ - sin * normX) * spd;
      this._playerPos.x = Math.max(-2.0, Math.min(2.0, this._playerPos.x + dx));
      this._playerPos.z = Math.max(-7.6, Math.min(7.6, this._playerPos.z + dz));
      this._walkBob += dt * 9;
    } else {
      this._walkBob = 0;
    }

    this._camera.position.set(
      this._playerPos.x,
      this._playerPos.y + (len > 0.08 && !this._doorOpening ? Math.sin(this._walkBob) * 0.035 : 0),
      this._playerPos.z
    );
    this._camera.rotation.y = this._yaw;
    this._camera.rotation.x = this._pitch;

    this._checkInteractables();
    this._hands?.update(dt, {
      moving: len > 0.08 && !this._doorOpening,
      speed: Math.min(1, len) * 3.8,
      bobTime: this._walkBob
    });
    this._renderer.render(this._scene, this._camera);
  }

  destroy() {
    this._active = false;
    if (activeStairwell === this) activeStairwell = null;
    if (this._rafId) cancelAnimationFrame(this._rafId);
    if (this._unbind) this._unbind();
    if (this._audioCtx) this._audioCtx.close().catch(() => {});
    this._hands?.dispose();
    if (this._scene) {
      this._scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => {
            if (m.map) m.map.dispose();
            m.dispose();
          });
        }
      });
    }
    this._textures.forEach((t) => t?.dispose());
    this._renderer?.dispose();
    this._renderer?.forceContextLoss();
    this.root?.remove();
    document.getElementById('st-stairwell-styles')?.remove();
  }
}

export function destroyStairwell() {
  if (activeStairwell) {
    activeStairwell.destroy();
    activeStairwell = null;
  }
}

export function launchStairwell(options = {}) {
  destroyStairwell();
  const opts = typeof options === 'function' ? { onClose: options } : (options || {});
  const fallbackClose = opts.onClose || opts.onReturn || opts.onComplete || (() => {});

  activeStairwell = new StairwellScene({
    ...opts,
    onBackHome: (res) => {
      activeStairwell = null;
      if (opts.onBackHome) opts.onBackHome(res);
      else if (opts.onReturnHome) opts.onReturnHome(res);
      else fallbackClose(res || { returnedHome: true });
    },
    onExitHome: (res) => {
      activeStairwell = null;
      if (opts.onExitHome) opts.onExitHome(res);
      else fallbackClose(res || { returnedHome: true });
    }
  });
  return activeStairwell;
}
