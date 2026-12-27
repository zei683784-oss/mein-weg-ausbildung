import * as THREE from 'three';
import { timeSystem } from '../systems/TimeSystem.js';
import { eventBus } from '../core/EventBus.js';
import { getUiLang, tr } from '../systems/I18nSystem.js';

// مكان المعيّن فوق كل غرض (x, y, z) حسب مجسمات الشقة
const MARKERS = {
  laptop: [2.67, 1.15, -1.6],
  bed: [-2.15, 0.95, -2.0],
  window: [0, 2.15, -3.3],
  wardrobe: [2.7, 2.3, -2.55],
  fridge: [3.03, 2.1, 1.6],
  trash: [1.31, 0.75, 3.3],
  shower: [-2.9, 2.2, 1.2],
  toilet: [-3.0, 0.8, 2.35],
  sink: [-1.65, 1.1, 3.37],
  door: [-0.15, 2.35, 3.5]
};

class Polish {
  constructor() {
    this._started = false;
    this._scene = null;
    this._group = null;
    this._target = null;
    this._t = 0;
    this._placed = false;
    this._wakeTimer = null;
  }

  start() {
    if (this._started) return;
    this._started = true;
    this._injectStyle();

    eventBus.on('interaction:available', (t) => {
      this._target = t && MARKERS[t.id] ? t.id : null;
    });
    eventBus.on('ui:navigate', () => {
      this._target = null;
    });
    // عرض بطاقة الصباح عند اكتمال النوم الفعلي
    eventBus.on('sleep:completed', () => {
      this._showWake();
    });
  }

  /* ---------------- 3D marker ---------------- */

  _build(scene) {
    this._disposeGroup();
    const g = new THREE.Group();
    g.visible = false;

    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.08, 0),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.95, depthTest: true })
    );
    const halo = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.13, 0),
      new THREE.MeshBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.28, wireframe: true, depthTest: true })
    );
    core.renderOrder = 999;
    halo.renderOrder = 998;
    g.add(core, halo);
    this._core = core;
    this._halo = halo;

    scene.scene.add(g);
    this._group = g;
    this._scene = scene;
    this._placed = false;
  }

  _disposeGroup() {
    if (!this._group) return;
    this._group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    if (this._group.parent) this._group.parent.remove(this._group);
    this._group = null;
  }

  update(scene, dt = 0.016) {
    if (!scene || !scene.scene || !scene.camera) return;
    if (scene !== this._scene) this._build(scene);
    if (!this._group) return;

    if (!this._target) {
      this._group.visible = false;
      this._placed = false;
      return;
    }

    this._t += dt;
    const [x, y, z] = MARKERS[this._target];
    const by = y + Math.sin(this._t * 3) * 0.04;

    if (!this._placed) {
      this._group.position.set(x, by, z);
      this._placed = true;
    } else {
      const k = 1 - Math.exp(-12 * dt);
      this._group.position.x += (x - this._group.position.x) * k;
      this._group.position.y += (by - this._group.position.y) * k;
      this._group.position.z += (z - this._group.position.z) * k;
    }

    // كبّر المعيّن شوي كل ما بعدت الكاميرا عشان يضل واضح
    const d = scene.camera.position.distanceTo(this._group.position);
    const s = Math.max(0.9, Math.min(2.2, d * 0.28));
    this._group.scale.setScalar(s);
    this._core.rotation.y += dt * 2.2;
    this._halo.rotation.y -= dt * 1.4;
    this._halo.rotation.x += dt * 0.8;
    this._group.visible = true;
  }

  /* ---------------- wake-up card ---------------- */

  _injectStyle() {
    if (document.getElementById('polish-style')) return;
    const st = document.createElement('style');
    st.id = 'polish-style';
    st.textContent = `
      @keyframes pl-wake {
        0% { opacity: 0; transform: translate(-50%, -46%) scale(0.96); }
        18% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
        78% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
        100% { opacity: 0; transform: translate(-50%, -54%) scale(1); }
      }
      .pl-wake {
        position: fixed; top: 38%; left: 50%;
        min-width: 220px; padding: 16px 26px; text-align: center;
        border-radius: 18px; z-index: 9850; pointer-events: none;
        color: #f8fafc;
        background: linear-gradient(135deg, rgba(15, 23, 42, 0.94), rgba(30, 41, 59, 0.94));
        border: 1px solid rgba(251, 191, 36, 0.55);
        box-shadow: 0 10px 40px rgba(0, 0, 0, 0.5), 0 0 24px rgba(251, 191, 36, 0.18);
        animation: pl-wake 2.8s ease-out forwards;
      }
      .pl-wake .t1 { font-size: 1.35rem; font-weight: 800; }
      .pl-wake .t2 { margin-top: 6px; font-size: 0.95rem; color: #fcd34d; }
    `;
    document.head.appendChild(st);
  }

  _showWake() {
    document.querySelectorAll('.pl-wake').forEach((n) => n.remove());
    clearTimeout(this._wakeTimer);

    const lang = getUiLang();
    const isRtl = lang === 'ar';
    const locale = lang === 'de' ? 'de-DE' : lang === 'en' ? 'en-US' : 'ar';

    const dateStr = String(timeSystem.getFormattedDate());
    let line = `<span dir="ltr" style="unicode-bidi:isolate;">${dateStr}</span>`;
    const m = dateStr.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
    if (m) {
      try {
        const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
        const wd = d.toLocaleDateString(locale, { weekday: 'long' });
        line = `${wd} • <span dir="ltr" style="unicode-bidi:isolate;">${dateStr}</span>`;
      } catch {
        // fallback to raw date string
      }
    }

    const title = tr('☀️ صباح الخير', '☀️ Guten Morgen', '☀️ Good Morning');
    const el = document.createElement('div');
    el.className = 'pl-wake';
    el.setAttribute('dir', isRtl ? 'rtl' : 'ltr');
    el.innerHTML = `<div class="t1">${title}</div><div class="t2">${line}</div>`;
    document.body.appendChild(el);
    this._wakeTimer = setTimeout(() => el.remove(), 2900);
  }
}

export const polish = new Polish();
