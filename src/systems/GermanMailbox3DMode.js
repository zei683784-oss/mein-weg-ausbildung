import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { ausbildungSystem } from './AusbildungSystem.js';
import {
  getRendererThermalConfig,
  isFullScreenUIOverlayOpen,
  shouldRenderFrame
} from './SmartThermalOptimizer.js';

/* ============================================================================
 * GermanMailbox3DMode.js
 * True 3D Interactive German Briefkasten & Physical Envelope Opening:
 *  - Replaces the 2D HTML list modal while sharing 100% of save data
 *    (gameState.state.meta.mailOpened & mailHandled)
 *  - Step 0: Tap the 3D wall-mounted Briefkasten door -> metallic lock click
 *            -> hinged front flap swings open revealing stacked 3D envelopes!
 *  - Step 1: Tap any 3D Deutsche Post envelope inside -> slides right in front
 *            of the camera so you can inspect the 0,85 € stamp & sender
 *  - Step 2: Tap the sealed 3D envelope flap -> crisp paper-tear SFX -> flap
 *            flips open and the DIN-5008 official letter sheet slides upward!
 *  - Step 3: Tap your decision -> physical 3D green ERLEDIGT stamp imprints
 *            onto the paper with stamp thud SFX & awards money / XP / trust!
 *  - Uses class 'mb-backdrop' so SmartThermalOptimizer pauses background shadows.
 * ============================================================================ */

let activeMail3D = null;

const GERMAN_LETTERS = [
  {
    id: 'buergeramt_anmeldung',
    unlockDay: 1,
    senderDe: 'Bürgeramt Berlin-Mitte',
    subjectDe: 'Amtliche Meldebestätigung',
    subjectAr: 'تأكيد تسجيل السكن الرسمي (Anmeldung)',
    stampColor: '#1d4ed8',
    bodyLines: [
      'تم تسجيل عنوان سكنك بنجاح في Lindenstraße 14.',
      'هذه أهم ورقة رسمية لفتح الحساب البنكي واستلام',
      'الرقم الضريبي الألماني (Steuer-ID).'
    ],
    choices: [
      {
        label: '✅ حفظ الورقة وتفعيل Steuer-ID (+25 € · +20 XP)',
        money: 25,
        xp: 20,
        mood: 8,
        tx: '🏛️ تأكيد Anmeldung والرقم الضريبي'
      }
    ]
  },
  {
    id: 'tk_krankenkasse',
    unlockDay: 1,
    senderDe: 'Techniker Krankenkasse (TK)',
    subjectDe: 'Elektronische Gesundheitskarte',
    subjectAr: 'وصول بطاقة التأمين الصحي (TK)',
    stampColor: '#0284c7',
    bodyLines: [
      'وصلت بطاقة التأمين الصحي الألمانية بالبريد!',
      'فعّل برنامج المكافآت الصحي في TK لاستلام',
      'بونص فوري ورفع مزاجك اليومي.'
    ],
    choices: [
      {
        label: '💳 تفعيل البطاقة وبرنامج المكافآت (+15 € · +12 XP)',
        money: 15,
        xp: 12,
        mood: 10,
        tx: '🏥 بونص التأمين الصحي TK'
      }
    ]
  },
  {
    id: 'gez_rundfunk',
    unlockDay: 2,
    senderDe: 'ARD ZDF Beitragsservice',
    subjectDe: 'Rundfunkbeitrag (GEZ)',
    subjectAr: 'فاتورة التلفزيون والإذاعة الشهيرة (GEZ)',
    stampColor: '#dc2626',
    bodyLines: [
      'أشهر ظرف ألماني! الرسم الشهري 18,36 € للشقة.',
      'بما أنك ساكن في WG، يمكنك تقسيم الفاتورة بالنص',
      'مع زميل السكن لتوفير نصف المبلغ.'
    ],
    choices: [
      {
        label: '🤝 تقسيمها مع زميل الـ WG (-9,18 € · +15 XP)',
        money: -9.18,
        xp: 15,
        mood: 4,
        tx: '📺 حصة Rundfunkbeitrag (WG)'
      },
      {
        label: '💶 دفع الفاتورة كاملة (-18,36 € · +10 XP)',
        money: -18.36,
        xp: 10,
        mood: 0,
        tx: '📺 فاتورة Rundfunkbeitrag كاملة'
      }
    ]
  },
  {
    id: 'technova_praise',
    unlockDay: 3,
    senderDe: 'TechNova IT GmbH',
    subjectDe: 'Zwischenfeedback & Prämie',
    subjectAr: 'تقييم ومكافأة أداء من Herr Schneider',
    stampColor: '#15803d',
    bodyLines: [
      'مديرك Herr Schneider أشاد بشغلك بالشبكات',
      'وصيانة الـ PC، وبعتلك عرض توثيق إضافي مقابل',
      'مكافأة مالية فورية وثقة أعلى بالشركة.'
    ],
    choices: [
      {
        label: '⚡ قبول التوثيق الإضافي (+55 € · +25 XP · +6% ثقة)',
        money: 55,
        xp: 25,
        trust: 6,
        energy: -10,
        tx: '🏢 مكافأة أداء TechNova IT'
      },
      {
        label: '🙏 شكر المدير والراحة (+20 € · +10 طاقة)',
        money: 20,
        xp: 10,
        trust: 2,
        energy: 10,
        tx: '🏢 تقدير TechNova IT'
      }
    ]
  },
  {
    id: 'finanzamt_tax',
    unlockDay: 5,
    senderDe: 'Finanzamt Berlin',
    subjectDe: 'Steuerbescheid Rückerstattung',
    subjectAr: 'استرجاع ضريبي من Finanzamt!',
    stampColor: '#7c3aed',
    bodyLines: [
      'تم قبول إقرارك الضريبي (Steuererklärung) بنجاح!',
      'احتُسبت مصاريف تجهيزات الـ IT والتنقل وسيتم',
      'تحويل مبلغ الاسترجاع لحسابك فوراً.'
    ],
    dynamicBonus: () => {
      const ups = gameState.state.career?.upgrades?.length || 0;
      return 125 + Math.min(85, ups * 25);
    },
    choices: [
      {
        label: '🏦 استلام الاسترجاع الضريبي فوراً (+35 XP)',
        useDynamicMoney: true,
        xp: 35,
        mood: 14,
        tx: '💶 استرجاع ضريبي Finanzamt'
      }
    ]
  },
  {
    id: 'strom_rebate',
    unlockDay: 7,
    senderDe: 'Vattenfall Strom Berlin',
    subjectDe: 'Guthaben Jahresabrechnung',
    subjectAr: 'رصيد مسترجع من شركة الكهرباء',
    stampColor: '#0f766e',
    bodyLines: [
      'استهلاكك للكهرباء بالشقة كان منظماً واقتصادياً.',
      'شركة الكهرباء أرجعت لك فرق الفاتورة كرصيد',
      'مباشر لحسابك البنكي.'
    ],
    choices: [
      {
        label: '💰 استلام رصيد الكهرباء (+48 € · +12 XP)',
        money: 48,
        xp: 12,
        mood: 8,
        tx: '⚡ استرجاع فاتورة الكهرباء'
      }
    ]
  },
  {
    id: 'ihk_letter',
    unlockDay: 9,
    senderDe: 'IHK Berlin',
    subjectDe: 'Ausbildungsnachweis Bestätigung',
    subjectAr: 'رسالة رسمية من غرفة IHK',
    stampColor: '#b45309',
    bodyLines: [
      'أكدت غرفة التجارة والصناعة IHK ملف تدريبك',
      'وأرسلت حزمة نماذج تدريبية رسمية تساعدك على',
      'التفوّق في الامتحان النهائي.'
    ],
    choices: [
      {
        label: '📘 دراسة حزمة IHK الرسمية (+45 XP · +5% ثقة)',
        money: 0,
        xp: 45,
        trust: 5,
        mood: 10,
        tx: ''
      }
    ]
  }
];

function ensureMailState() {
  const meta = (gameState.state.meta = gameState.state.meta || {});
  if (!Array.isArray(meta.mailOpened)) meta.mailOpened = [];
  if (!Array.isArray(meta.mailHandled)) meta.mailHandled = [];
  return meta;
}

function getUnlockedLetters() {
  const day = Number(gameState.state.time?.day) || 1;
  return GERMAN_LETTERS.filter((l) => day >= l.unlockDay);
}

export function getUnreadMailCount() {
  const meta = ensureMailState();
  const handled = new Set(meta.mailHandled);
  return getUnlockedLetters().filter((l) => !handled.has(l.id)).length;
}

function injectMail3DStyles() {
  if (document.getElementById('azubi-mb3d-styles')) return;
  const s = document.createElement('style');
  s.id = 'azubi-mb3d-styles';
  s.textContent = `
    .mb3d-root {
      position: fixed;
      inset: 0;
      z-index: 9758;
      background: #090d16;
      overflow: hidden;
      pointer-events: auto !important;
      user-select: none;
      -webkit-user-select: none;
      touch-action: none;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #f8fafc;
    }
    .mb3d-canvas { position: absolute; inset: 0; z-index: 1; }
    .mb3d-canvas canvas { width: 100% !important; height: 100% !important; display: block; }

    .mb3d-top {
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
    .mb3d-pill {
      background: rgba(10, 15, 28, 0.88);
      border: 1px solid rgba(250, 204, 21, 0.5);
      border-radius: 12px;
      padding: 6px 12px;
      font-size: 0.76rem;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      pointer-events: auto;
    }
    .mb3d-btn {
      border: 1px solid rgba(148, 163, 184, 0.42);
      background: rgba(15, 23, 42, 0.92);
      color: #f8fafc;
      border-radius: 11px;
      padding: 7px 12px;
      font-size: 0.76rem;
      font-weight: 800;
      cursor: pointer;
      pointer-events: auto;
      touch-action: manipulation;
    }
    .mb3d-btn:active { transform: scale(0.95); }
    .mb3d-btn.danger {
      background: rgba(185, 28, 28, 0.84);
      border-color: rgba(248, 113, 113, 0.65);
    }

    .mb3d-bottom {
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
      width: min(540px, 94vw);
    }
    .mb3d-hint {
      background: rgba(8, 13, 24, 0.90);
      border: 1.5px solid rgba(250, 204, 21, 0.58);
      border-radius: 999px;
      padding: 6px 15px;
      font-size: 0.77rem;
      font-weight: 800;
      text-align: center;
      box-shadow: 0 8px 22px rgba(0, 0, 0, 0.55);
    }
    .mb3d-choices {
      display: none;
      flex-wrap: wrap;
      justify-content: center;
      gap: 7px;
      pointer-events: auto;
      width: 100%;
    }
    .mb3d-choices.show { display: flex; }
    .mb3d-choice-btn {
      border: 1.5px solid rgba(56, 189, 248, 0.75);
      background: linear-gradient(135deg, #0284c7, #0369a1);
      color: #ffffff;
      border-radius: 12px;
      padding: 9px 14px;
      font-size: 0.78rem;
      font-weight: 900;
      cursor: pointer;
      touch-action: manipulation;
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.5);
    }
    .mb3d-choice-btn:active { transform: scale(0.96); }
    .mb3d-choice-btn.sec {
      background: rgba(15, 23, 42, 0.92);
      border-color: rgba(148, 163, 184, 0.5);
      color: #e2e8f0;
    }
  `;
  document.head.appendChild(s);
}

class GermanMailbox3DSession {
  constructor({ onClose = () => {} } = {}) {
    this.onClose = onClose;
    this._active = true;
    this._geos = [];
    this._mats = [];
    this._texs = [];

    // State: 'closed' | 'open_box' | 'envelope' | 'reading' | 'stamped'
    this._stage = 'closed';
    this._doorAngle = 0;
    this._flapAngle = 0;
    this._sheetSlide = 0;
    this._activeLetter = null;

    this._yaw = 0.0;
    this._pitch = 0.04;
    this._dist = 1.22;
    this._targetYaw = 0.0;
    this._targetPitch = 0.04;
    this._targetDist = 1.22;
    this._lookAt = new THREE.Vector3(0, 0.02, 0);
    this._targetLookAt = new THREE.Vector3(0, 0.02, 0);

    this._interactables = [];
    this._stackEnvelopes = [];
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

      if (type === 'unlock') {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'square';
        o.frequency.setValueAtTime(620, now);
        o.frequency.exponentialRampToValueAtTime(280, now + 0.09);
        g.gain.setValueAtTime(0.08, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        o.connect(g).connect(ctx.destination);
        o.start(now); o.stop(now + 0.12);
      } else if (type === 'tear') {
        const len = Math.floor(ctx.sampleRate * 0.22);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const flt = ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.setValueAtTime(1850, now);
        flt.frequency.exponentialRampToValueAtTime(3400, now + 0.2);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.09, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        src.connect(flt).connect(g).connect(ctx.destination);
        src.start(now);
      } else if (type === 'stamp') {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(240, now);
        o.frequency.exponentialRampToValueAtTime(85, now + 0.11);
        g.gain.setValueAtTime(0.12, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        o.connect(g).connect(ctx.destination);
        o.start(now); o.stop(now + 0.14);

        const o2 = ctx.createOscillator();
        const g2 = ctx.createGain();
        o2.type = 'triangle';
        o2.frequency.setValueAtTime(587, now + 0.08);
        o2.frequency.exponentialRampToValueAtTime(880, now + 0.22);
        g2.gain.setValueAtTime(0.07, now + 0.08);
        g2.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        o2.connect(g2).connect(ctx.destination);
        o2.start(now + 0.08); o2.stop(now + 0.26);
      }
    } catch {
      // Ignore audio errors
    }
  }

  _getPendingLetters() {
    const meta = ensureMailState();
    const handled = new Set(meta.mailHandled);
    return getUnlockedLetters().filter((l) => !handled.has(l.id));
  }

  _mount() {
    injectMail3DStyles();
    ausbildungSystem.ensure();

    this.root = document.createElement('div');
    // Includes 'mb-backdrop' so SmartThermalOptimizer pauses background shadows
    this.root.className = 'mb3d-root mb-backdrop';
    this.root.dir = 'rtl';
    this.root.innerHTML = `
      <div class="mb3d-canvas" id="mb3d-canvas"></div>

      <div class="mb3d-top">
        <div class="mb3d-pill">
          <span style="color:#fde047;">📬 صندوق البريد الألماني</span>
          <span>·</span>
          <span id="mb3d-count"></span>
        </div>
        <button type="button" class="mb3d-btn danger" id="mb3d-exit">✕ خروج</button>
      </div>

      <div class="mb3d-bottom">
        <div class="mb3d-hint" id="mb3d-hint"></div>
        <div class="mb3d-choices" id="mb3d-choices"></div>
      </div>
    `;
    document.body.appendChild(this.root);

    this._init3D();
    this._bindEvents();
    this._refreshStackAndUI();

    this._clock.start();
    this._loop();
  }

  _init3D() {
    const wrap = this.root.querySelector('#mb3d-canvas');
    const w = Math.max(window.innerWidth, 320);
    const h = Math.max(window.innerHeight, 240);

    this._scene = new THREE.Scene();
    this._scene.background = new THREE.Color('#131926');
    this._scene.fog = new THREE.Fog('#131926', 2.8, 7.2);

    this._camera = new THREE.PerspectiveCamera(44, w / h, 0.04, 18);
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
    this._renderer.toneMappingExposure = 1.06;
    wrap.appendChild(this._renderer.domElement);

    const amb = new THREE.AmbientLight('#e2e8f0', 0.68);
    const hemi = new THREE.HemisphereLight('#fef3c7', '#1e293b', 0.58);
    const key = new THREE.DirectionalLight('#fff8eb', 1.38);
    key.position.set(1.2, 1.8, 2.2);
    const fill = new THREE.DirectionalLight('#bae6fd', 0.55);
    fill.position.set(-1.6, 0.8, 1.4);
    this._scene.add(amb, hemi, key, fill);

    this._buildWallAndBriefkasten();
    this._buildInspectEnvelopeRig();
  }

  _buildWallAndBriefkasten() {
    // Altbau hallway stucco wall behind the Briefkasten
    const mWall = this._m({ color: '#d8d2c5', roughness: 0.92 });
    const mDoorTrim = this._m({ color: '#7c4a26', roughness: 0.7 });
    this._put(new THREE.PlaneGeometry(4.2, 3.2), mWall, 0, 0, -0.26, this._scene);
    this._put(new THREE.BoxGeometry(0.18, 3.2, 0.06), mDoorTrim, -0.82, 0, -0.23, this._scene);

    // 3D Wall-Mounted German Briefkasten Cabinet
    this._boxRoot = new THREE.Group();
    this._boxRoot.position.set(0, 0.02, -0.14);
    this._scene.add(this._boxRoot);

    const mBody = this._m({ color: '#1e293b', roughness: 0.4, metalness: 0.6 });
    const mInside = this._m({ color: '#0b1120', roughness: 0.8 });
    const mPostYellow = this._m({ color: '#facc15', roughness: 0.34, metalness: 0.2 });
    const mChrome = this._m({ color: '#cbd5e1', roughness: 0.22, metalness: 0.88 });

    // Hollow cabinet back, top, bottom, left, right so stacked envelopes sit visibly INSIDE!
    this._put(new THREE.BoxGeometry(0.56, 0.66, 0.024), mInside, 0, 0, -0.11, this._boxRoot);
    this._put(new RoundedBoxGeometry(0.58, 0.036, 0.24, 2, 0.008), mBody, 0, 0.33, 0, this._boxRoot);
    this._put(new RoundedBoxGeometry(0.58, 0.032, 0.24, 2, 0.008), mBody, 0, -0.33, 0, this._boxRoot);
    this._put(new RoundedBoxGeometry(0.032, 0.66, 0.24, 2, 0.008), mBody, -0.28, 0, 0, this._boxRoot);
    this._put(new RoundedBoxGeometry(0.032, 0.66, 0.24, 2, 0.008), mBody, 0.28, 0, 0, this._boxRoot);
    // Top rain hood + mail slot flap
    this._put(new RoundedBoxGeometry(0.60, 0.045, 0.27, 2, 0.01), mPostYellow, 0, 0.355, 0.015, this._boxRoot, [0.10, 0, 0]);

    // Hinged Front Mailbox Door (pivots at bottom edge y = -0.31!)
    this._doorPivot = new THREE.Group();
    this._doorPivot.position.set(0, -0.31, 0.115);
    this._boxRoot.add(this._doorPivot);

    this._put(new RoundedBoxGeometry(0.55, 0.62, 0.022, 2, 0.006), mBody, 0, 0.31, 0, this._doorPivot);
    // Yellow Deutsche Post header stripe + metallic keyhole cylinder
    this._put(new THREE.BoxGeometry(0.49, 0.09, 0.012), mPostYellow, 0, 0.52, 0.012, this._doorPivot);
    this._put(new THREE.CylinderGeometry(0.024, 0.024, 0.018, 16), mChrome, 0.19, 0.42, 0.014, this._doorPivot, [Math.PI / 2, 0, 0]);
    this._put(new THREE.BoxGeometry(0.006, 0.022, 0.022), mInside, 0.19, 0.42, 0.016, this._doorPivot);

    // Nameplate on door ("Lindenstraße 14 · WG")
    const pName = gameState.state.player?.name || 'Azubi IT';
    const plateTex = this._makeTex(320, 96, (g, w, h) => {
      g.fillStyle = '#f8fafc'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#334155'; g.lineWidth = 5; g.strokeRect(4, 4, w - 8, h - 8);
      g.fillStyle = '#0f172a'; g.font = 'bold 28px sans-serif'; g.textAlign = 'center';
      g.fillText(pName, w / 2, 42);
      g.fillStyle = '#475569'; g.font = 'bold 20px sans-serif';
      g.fillText('Lindenstraße 14 · WG', w / 2, 76);
    });
    this._put(new THREE.PlaneGeometry(0.32, 0.095), this._bm({ map: plateTex }), -0.04, 0.25, 0.014, this._doorPivot);

    this._boxLedMat = this._m({ color: '#f97316', emissive: '#f97316', emissiveIntensity: 0 });
    this._put(new THREE.SphereGeometry(0.022, 10, 8), this._boxLedMat, 0.19, 0.16, 0.018, this._doorPivot);

    // Door touch hitbox
    const doorHit = this._put(new THREE.BoxGeometry(0.58, 0.64, 0.08), this._bm({ visible: false }), 0, 0.31, 0.03, this._doorPivot);
    this._tagHit(doorHit, { kind: 'door' });

    // Container for physical stacked 3D envelopes resting INSIDE the cabinet
    this._stackGroup = new THREE.Group();
    this._stackGroup.position.set(0, -0.22, -0.02);
    this._boxRoot.add(this._stackGroup);
  }

  _buildInspectEnvelopeRig() {
    // Physical 3D Sealed Envelope + Sliding Official Paper Sheet held right in front of the camera!
    this._inspectGroup = new THREE.Group();
    this._inspectGroup.position.set(0, -0.04, 0.42);
    this._inspectGroup.visible = false;
    this._scene.add(this._inspectGroup);

    this._envFrontCanvas = document.createElement('canvas');
    this._envFrontCanvas.width = 512;
    this._envFrontCanvas.height = 300;
    this._envFrontTex = new THREE.CanvasTexture(this._envFrontCanvas);
    this._envFrontTex.colorSpace = THREE.SRGBColorSpace;
    this._texs.push(this._envFrontTex);

    const mPaperEnv = this._m({ color: '#f1f5f9', roughness: 0.82 });
    const mEnvFront = this._m({ map: this._envFrontTex, roughness: 0.78 });

    // Envelope pocket body
    this._put(new RoundedBoxGeometry(0.56, 0.33, 0.016, 2, 0.004), mPaperEnv, 0, 0, 0, this._inspectGroup);
    this._put(new THREE.PlaneGeometry(0.55, 0.32), mEnvFront, 0, 0, 0.0095, this._inspectGroup);

    // Hinged Sealed Top Envelope Flap (flips open upward on tap!)
    this._flapPivot = new THREE.Group();
    this._flapPivot.position.set(0, 0.162, 0.009);
    this._inspectGroup.add(this._flapPivot);

    const flapShape = new THREE.Shape();
    flapShape.moveTo(-0.275, 0);
    flapShape.lineTo(0.275, 0);
    flapShape.lineTo(0, -0.145);
    flapShape.closePath();
    const flapGeo = new THREE.ShapeGeometry(flapShape);
    this._flapMat = this._m({ color: '#e2e8f0', roughness: 0.78, side: THREE.DoubleSide });
    this._put(flapGeo, this._flapMat, 0, 0, 0.002, this._flapPivot);

    // Red wax / peel seal dot on flap tip
    this._sealMat = this._m({ color: '#dc2626', emissive: '#ef4444', emissiveIntensity: 0.45, roughness: 0.35 });
    this._put(new THREE.CylinderGeometry(0.022, 0.022, 0.008, 16), this._sealMat, 0, -0.115, 0.006, this._flapPivot, [Math.PI / 2, 0, 0]);

    // Generous envelope tap hitbox
    const envHit = this._put(new THREE.BoxGeometry(0.60, 0.38, 0.09), this._bm({ visible: false }), 0, 0, 0.03, this._inspectGroup);
    this._tagHit(envHit, { kind: 'envelope_open' });

    // Official DIN-5008 3D Paper Letter Sheet that slides UP out of the opened envelope!
    this._sheetCanvas = document.createElement('canvas');
    this._sheetCanvas.width = 640;
    this._sheetCanvas.height = 512;
    this._sheetTex = new THREE.CanvasTexture(this._sheetCanvas);
    this._sheetTex.colorSpace = THREE.SRGBColorSpace;
    this._texs.push(this._sheetTex);

    this._sheetMesh = this._put(
      new THREE.BoxGeometry(0.52, 0.42, 0.005),
      this._m({ map: this._sheetTex, roughness: 0.85 }),
      0, 0.0, 0.004, this._inspectGroup
    );
    this._sheetMesh.visible = false;
  }

  _drawEnvelopeTexture(letter) {
    const g = this._envFrontCanvas.getContext('2d');
    const w = 512, h = 300;
    const pName = gameState.state.player?.name || 'Azubi IT';

    g.fillStyle = '#f8fafc'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#cbd5e1'; g.lineWidth = 6; g.strokeRect(4, 4, w - 8, h - 8);

    // Deutsche Post Stamp top-right
    g.fillStyle = letter.stampColor || '#1d4ed8';
    g.fillRect(364, 22, 122, 82);
    g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.setLineDash([6, 4]);
    g.strokeRect(370, 28, 110, 70); g.setLineDash([]);
    g.fillStyle = '#ffffff'; g.font = 'bold 16px sans-serif'; g.textAlign = 'center';
    g.fillText('DEUTSCHE POST', 425, 56);
    g.font = 'bold 26px sans-serif';
    g.fillText('0,85 €', 425, 88);

    // Sender top-left
    g.textAlign = 'left';
    g.fillStyle = '#475569'; g.font = 'bold 18px sans-serif';
    g.fillText(`Absender: ${letter.senderDe}`, 26, 48);

    // Transparent address window box
    g.fillStyle = '#ffffff'; g.fillRect(26, 152, 320, 112);
    g.strokeStyle = '#94a3b8'; g.lineWidth = 2; g.strokeRect(26, 152, 320, 112);
    g.fillStyle = '#0f172a'; g.font = 'bold 24px sans-serif';
    g.fillText(pName, 42, 192);
    g.font = '20px sans-serif';
    g.fillText('Lindenstraße 14 (WG)', 42, 224);
    g.fillText('10115 Berlin · Germany', 42, 250);

    this._envFrontTex.needsUpdate = true;
  }

  _drawLetterSheetTexture(letter, stamped = false) {
    const g = this._sheetCanvas.getContext('2d');
    const w = 640, h = 512;

    g.fillStyle = '#fffdf7'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#cbd5e1'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);

    // Official DIN-5008 Top Header Bar
    g.fillStyle = letter.stampColor || '#1e3a8a';
    g.fillRect(22, 22, w - 44, 68);
    g.fillStyle = '#ffffff';
    g.textAlign = 'left';
    g.font = 'bold 24px sans-serif';
    g.fillText(letter.senderDe, 38, 56);
    g.font = '18px sans-serif';
    g.fillStyle = 'rgba(255,255,255,0.88)';
    g.fillText(letter.subjectDe, 38, 80);

    // Arabic Title & Body (Right-aligned for crystal-clear reading on mobile!)
    g.textAlign = 'right';
    g.fillStyle = '#0f172a';
    g.font = 'bold 28px sans-serif';
    g.fillText(letter.subjectAr, w - 34, 145);

    g.strokeStyle = '#cbd5e1'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(34, 166); g.lineTo(w - 34, 166); g.stroke();

    g.fillStyle = '#334155';
    g.font = 'bold 24px sans-serif';
    (letter.bodyLines || []).forEach((line, i) => {
      g.fillText(line, w - 34, 218 + i * 44);
    });

    if (typeof letter.dynamicBonus === 'function') {
      const amt = letter.dynamicBonus();
      g.fillStyle = '#15803d';
      g.font = 'bold 28px sans-serif';
      g.fillText(`مبلغ الاسترجاع المحتسب لك: +${amt} €`, w - 34, 376);
    }

    // German footer line
    g.textAlign = 'left';
    g.fillStyle = '#64748b';
    g.font = '17px monospace';
    g.fillText('Mit freundlichen Grüßen · Lindenstraße 14, Berlin', 34, h - 32);

    // Physical Stamped Ink Mark when completed!
    if (stamped) {
      g.save();
      g.translate(w * 0.34, h * 0.68);
      g.rotate(-0.22);
      g.strokeStyle = '#16a34a';
      g.lineWidth = 8;
      g.strokeRect(-122, -40, 244, 80);
      g.fillStyle = '#16a34a';
      g.font = '900 38px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('ERLEDIGT ✓', 0, 2);
      g.restore();
    }

    this._sheetTex.needsUpdate = true;
  }

  _rebuildInsideStack() {
    // Clear previous inside envelopes & their hitboxes
    while (this._stackGroup.children.length > 0) {
      this._stackGroup.remove(this._stackGroup.children[0]);
    }
    this._interactables = this._interactables.filter((m) => m.userData?.hit?.kind !== 'stack_env');
    this._stackEnvelopes.length = 0;

    const pending = this._getPendingLetters();
    pending.slice(0, 4).forEach((letter, i) => {
      const mEnv = this._m({ color: '#f8fafc', roughness: 0.78 });
      const mStripe = this._m({ color: letter.stampColor || '#1d4ed8', roughness: 0.5 });

      const grp = new THREE.Group();
      grp.position.set((i - 1) * 0.03, i * 0.032, -0.02 + i * 0.025);
      grp.rotation.set(-0.25, (i % 2 === 0 ? 1 : -1) * 0.08, 0);
      this._stackGroup.add(grp);

      this._put(new RoundedBoxGeometry(0.38, 0.22, 0.014, 2, 0.003), mEnv, 0, 0.11, 0, grp);
      this._put(new THREE.BoxGeometry(0.10, 0.06, 0.016), mStripe, 0.11, 0.16, 0.002, grp);

      const hit = this._put(new THREE.BoxGeometry(0.42, 0.26, 0.08), this._bm({ visible: false }), 0, 0.11, 0.03, grp);
      this._tagHit(hit, { kind: 'stack_env', letter });
      this._stackEnvelopes.push(grp);
    });
  }

  _refreshStackAndUI() {
    this._rebuildInsideStack();
    const pending = this._getPendingLetters();
    const cntEl = this.root.querySelector('#mb3d-count');
    const hintEl = this.root.querySelector('#mb3d-hint');
    const chEl = this.root.querySelector('#mb3d-choices');

    if (cntEl) {
      cntEl.innerHTML = pending.length > 0
        ? `رسائل جديدة: <strong style="color:#f87171;">${pending.length}</strong>`
        : `<strong style="color:#4ade80;">لا توجد رسائل جديدة</strong>`;
    }

    if (chEl) {
      chEl.innerHTML = '';
      chEl.classList.remove('show');
    }

    if (this._stage === 'closed') {
      this._inspectGroup.visible = false;
      this._targetDist = 1.24; this._targetYaw = 0.0; this._targetPitch = 0.05;
      this._targetLookAt.set(0, 0.02, -0.08);
      if (hintEl) {
        hintEl.textContent = pending.length > 0
          ? '1️⃣ اضغط على باب صندوق البريد لفتحه وتفقّد الظروف'
          : '📭 صندوق البريد فارغ حالياً — تفقّده في الأيام القادمة!';
      }
    } else if (this._stage === 'open_box') {
      this._inspectGroup.visible = false;
      this._flapPivot.visible = true;
      this._sheetMesh.position.z = 0.004;
      this._targetDist = 1.02; this._targetYaw = 0.0; this._targetPitch = 0.14;
      this._targetLookAt.set(0, -0.06, -0.06);
      if (hintEl) {
        hintEl.textContent = pending.length > 0
          ? `2️⃣ اضغط على أي ظرف بريد داخل الصندوق لسحبه (${pending.length} متبقي)`
          : '✅ تم التعامل مع جميع رسائل اليوم — يمكنك إغلاق الصندوق!';
      }
    } else if (this._stage === 'envelope' && this._activeLetter) {
      this._inspectGroup.visible = true;
      this._flapPivot.visible = true;
      this._sheetMesh.visible = false;
      this._sheetMesh.position.z = 0.004;
      this._targetDist = 0.92; this._targetYaw = 0.0; this._targetPitch = 0.0;
      this._targetLookAt.set(0, -0.02, 0.42);
      if (hintEl) hintEl.textContent = '3️⃣ اضغط على لسان الظرف لتمزيقه وسحب الرسالة الرسمية';
    } else if ((this._stage === 'reading' || this._stage === 'stamped') && this._activeLetter) {
      this._inspectGroup.visible = true;
      this._sheetMesh.visible = true;
      this._targetDist = 0.98; this._targetYaw = 0.0; this._targetPitch = 0.02;
      this._targetLookAt.set(0, 0.18, 0.48);

      if (this._stage === 'reading') {
        if (hintEl) hintEl.textContent = `📄 ${this._activeLetter.senderDe} — اختر الإجراء المناسب للختم:`;
        if (chEl) {
          const letter = this._activeLetter;
          const dynAmt = typeof letter.dynamicBonus === 'function' ? letter.dynamicBonus() : null;
          letter.choices.forEach((ch, ci) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'mb3d-choice-btn';
            btn.textContent = ch.useDynamicMoney && dynAmt
              ? `🏦 استلام الاسترجاع الضريبي (+${dynAmt} € · +${ch.xp} XP)`
              : ch.label;
            btn.addEventListener('click', () => this._applyLetterChoice(letter, ci));
            chEl.appendChild(btn);
          });
          chEl.classList.add('show');
        }
      } else {
        if (hintEl) hintEl.textContent = '✅ تم ختم الرسالة الرسمية بنجاح (ERLEDIGT)!';
        if (chEl) {
          const left = this._getPendingLetters().length;
          const nextBtn = document.createElement('button');
          nextBtn.type = 'button';
          nextBtn.className = left > 0 ? 'mb3d-choice-btn' : 'mb3d-choice-btn sec';
          nextBtn.textContent = left > 0 ? `📬 العودة للصندوق (${left} رسائل متبقية)` : '✅ إغلاق صندوق البريد';
          nextBtn.addEventListener('click', () => {
            if (left > 0) {
              this._stage = 'open_box';
              this._activeLetter = null;
              this._flapAngle = 0;
              this._flapPivot.visible = true;
              this._sheetSlide = 0;
              this._sheetMesh.position.z = 0.004;
              this._refreshStackAndUI();
            } else {
              this.destroy();
            }
          });
          chEl.appendChild(nextBtn);
          chEl.classList.add('show');
        }
      }
    }
  }

  _applyLetterChoice(letter, choiceIdx) {
    const ch = letter.choices[choiceIdx];
    if (!ch) return;

    const meta = ensureMailState();
    if (meta.mailHandled.includes(letter.id)) return;

    const p = gameState.state.player;
    const c = ausbildungSystem.ensure();
    const deltaMoney = ch.useDynamicMoney && typeof letter.dynamicBonus === 'function'
      ? letter.dynamicBonus()
      : Number(ch.money) || 0;

    if (deltaMoney < 0 && (p.money || 0) < Math.abs(deltaMoney)) {
      eventBus.emit('ui:toast', `💸 تحتاج ${Math.abs(deltaMoney).toFixed(2)} € لدفع هذه الفاتورة`);
      return;
    }

    meta.mailHandled.push(letter.id);
    if (deltaMoney !== 0) {
      p.money = Math.round(((p.money || 0) + deltaMoney) * 100) / 100;
      if (ch.tx) ausbildungSystem.addTransaction(ch.tx, deltaMoney);
    }
    if (ch.xp) {
      c.xp += ch.xp;
      meta.ausbildungXp = c.xp;
    }
    if (ch.trust) {
      c.trust = Math.max(0, Math.min(100, c.trust + ch.trust));
    }
    if (p.needs) {
      if (ch.mood) p.needs.mood = Math.max(0, Math.min(100, (p.needs.mood ?? 75) + ch.mood));
      if (ch.energy) p.needs.energy = Math.max(5, Math.min(100, (p.needs.energy ?? 80) + ch.energy));
    }

    this._sfx('stamp');
    this._stage = 'stamped';
    this._drawLetterSheetTexture(letter, true);

    eventBus.emit('hud:refresh');
    eventBus.emit('phone:badge');
    const moneyTxt = deltaMoney > 0 ? `+${deltaMoney} €` : deltaMoney < 0 ? `${deltaMoney} €` : '';
    const xpTxt = ch.xp ? `+${ch.xp} XP` : '';
    eventBus.emit('ui:toast', `📬 تمت معالجة رسالة ${letter.senderDe} (${[moneyTxt, xpTxt].filter(Boolean).join(' · ')})`);
    this._refreshStackAndUI();
  }

  _handleHit(hit) {
    if (!hit) return;

    if (hit.kind === 'door' && this._stage === 'closed') {
      this._sfx('unlock');
      this._stage = 'open_box';
      this._refreshStackAndUI();
    } else if (hit.kind === 'stack_env' && this._stage === 'open_box') {
      this._activeLetter = hit.letter;
      this._stage = 'envelope';
      this._flapAngle = 0;
      this._sheetSlide = 0;
      this._drawEnvelopeTexture(hit.letter);
      this._drawLetterSheetTexture(hit.letter, false);
      this._sfx('unlock');
      this._refreshStackAndUI();
    } else if (hit.kind === 'envelope_open' && this._stage === 'envelope' && this._activeLetter) {
      const meta = ensureMailState();
      if (!meta.mailOpened.includes(this._activeLetter.id)) {
        meta.mailOpened.push(this._activeLetter.id);
      }
      this._sfx('tear');
      this._stage = 'reading';
      this._refreshStackAndUI();
    }
  }

  _bindEvents() {
    const dom = this._renderer.domElement;
    let pointerDown = false;
    let downX = 0, downY = 0, lastX = 0, lastY = 0;
    let moved = false;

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
        this._targetYaw = THREE.MathUtils.clamp(this._targetYaw - dx * 0.005, -0.45, 0.45);
        this._targetPitch = THREE.MathUtils.clamp(this._targetPitch + dy * 0.004, -0.15, 0.35);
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

      // Prioritize stage-appropriate hitbox so opened door never blocks inside envelopes
      const want =
        this._stage === 'closed' ? 'door' :
        this._stage === 'open_box' ? 'stack_env' :
        this._stage === 'envelope' ? 'envelope_open' : '';

      const matched = hits.find((h) => h.object?.userData?.hit?.kind === want);
      if (matched) this._handleHit(matched.object.userData.hit);
    };

    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);

    const onExit = () => this.destroy();
    const onResize = () => {
      if (!this._renderer || !this._camera) return;
      const w = Math.max(window.innerWidth, 320);
      const h = Math.max(window.innerHeight, 240);
      this._camera.aspect = w / h;
      this._camera.updateProjectionMatrix();
      this._renderer.setSize(w, h);
    };

    this.root.querySelector('#mb3d-exit')?.addEventListener('click', onExit);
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

    // 1. Smooth Camera Framing
    const lf = Math.min(1, dt * 7.5);
    this._yaw += (this._targetYaw - this._yaw) * lf;
    this._pitch += (this._targetPitch - this._pitch) * lf;
    this._dist += (this._targetDist - this._dist) * lf;
    this._lookAt.lerp(this._targetLookAt, lf);

    const cx = this._lookAt.x + Math.sin(this._yaw) * Math.cos(this._pitch) * this._dist;
    const cy = this._lookAt.y + Math.sin(this._pitch) * this._dist;
    const cz = this._lookAt.z + Math.cos(this._yaw) * Math.cos(this._pitch) * this._dist;
    this._camera.position.set(cx, cy, cz);
    this._camera.lookAt(this._lookAt);

    // 2. Smooth 3D Mailbox Door Swing & Status LED
    const targetDoor = this._stage === 'closed' ? 0 : 1.72;
    this._doorAngle += (targetDoor - this._doorAngle) * Math.min(1, dt * 8.5);
    this._doorPivot.rotation.x = this._doorAngle;

    const unread = this._getPendingLetters().length;
    this._boxLedMat.emissiveIntensity = unread > 0 ? 1.2 + Math.sin(t * 6) * 0.7 : 0;

    // 3. Smooth 3D Envelope Flap Tear & Official Letter Slide-Out
    const opening = this._stage === 'reading' || this._stage === 'stamped';
    const targetFlap = opening ? 2.65 : 0;
    this._flapAngle += (targetFlap - this._flapAngle) * Math.min(1, dt * 10);
    this._flapPivot.rotation.x = this._flapAngle;
    this._flapPivot.visible = !(opening && this._flapAngle > 1.25);

    const targetSlide = opening ? 0.23 : 0;
    this._sheetSlide += (targetSlide - this._sheetSlide) * Math.min(1, dt * 8.5);
    this._sheetMesh.position.y = this._sheetSlide;
    const targetSheetZ = opening ? 0.065 : 0.004;
    this._sheetMesh.position.z += (targetSheetZ - this._sheetMesh.position.z) * Math.min(1, dt * 10);

    // Subtle floating breath on the active envelope/paper
    if (this._inspectGroup.visible) {
      this._inspectGroup.rotation.y = Math.sin(t * 1.4) * 0.035;
      this._sealMat.emissiveIntensity = this._stage === 'envelope' ? 0.6 + Math.sin(t * 6) * 0.5 : 0.0;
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
    if (activeMail3D === this) activeMail3D = null;
    this.onClose?.();
  }
}

export function closeMailbox3D() {
  if (activeMail3D) {
    activeMail3D.destroy();
    activeMail3D = null;
  }
}

export function openMailbox3D(opts = {}) {
  closeMailbox3D();
  activeMail3D = new GermanMailbox3DSession(opts);
  return activeMail3D;
}
