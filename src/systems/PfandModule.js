import * as THREE from 'three';
import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';
import { germanEconomySystem } from './GermanEconomySystem.js';

const PFAND_VALUE = 0.25;
const AUTOMAT_POS = { x: -1, y: 0.14, z: 5.5 };
const INTERACT_DIST = 2.6;

class PfandModule {
  constructor() {
    this._initialized = false;
    this._scene = null;
    this._camera = null;
    this._group = null;
    this._fabEl = null;
    this._overlayEl = null;
    this._pollTimer = null;
    this._nearAutomat = false;
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;
    this._ensureStartingBottles();
    this._pollTimer = setInterval(() => this._pollScene(), 500);
  }

  _ensureStartingBottles() {
    if (!gameState.state.player.inventory) {
      gameState.state.player.inventory = [];
    }
    const inv = gameState.state.player.inventory;
    const existing = inv.find((it) => it.id === 'bottle' || it.id === 'pfand_bottle');
    if (existing) return;
    inv.push({
      id: 'bottle',
      icon: '🍾',
      name: 'قنينة فارغة',
      nameDe: 'Leergut',
      qty: 3
    });
    eventBus.emit('hud:refresh');
  }

  _getBottleCount() {
    const inv = gameState.state.player.inventory || [];
    const b = inv.find((it) => it.id === 'bottle' || it.id === 'pfand_bottle');
    return b ? b.qty : 0;
  }

  _removeBottles(count) {
    const inv = gameState.state.player.inventory || [];
    const idx = inv.findIndex((it) => it.id === 'bottle' || it.id === 'pfand_bottle');
    if (idx === -1) return;
    inv[idx].qty -= count;
    if (inv[idx].qty <= 0) inv.splice(idx, 1);
    eventBus.emit('hud:refresh');
  }

  _pollScene() {
    if (!this._initialized || (typeof document !== 'undefined' && document.hidden)) return;
    const gsRoot = document.querySelector('.gs-root');
    if (gsRoot && !this._scene) {
      this._attachToStreet();
    } else if (!gsRoot && this._scene) {
      this._detachFromStreet();
    }
    // Interaction on the street is handled cleanly by LifeEconomyModule (#gs-interact-btn + 3D deposit animation + XP).
  }

  _attachToStreet() {
    const atm = window.__atmosphere;
    if (!atm || atm._disposed || !atm.scene) return;

    this._scene = atm.scene;

    if (!this._camera) {
      this._scene.traverse((o) => {
        if (o.isCamera && !this._camera) this._camera = o;
      });
    }
    if (!this._camera) {
      this._scene = null;
      return;
    }

    this._group = this._buildPfandautomat();
    this._group.position.set(AUTOMAT_POS.x, AUTOMAT_POS.y, AUTOMAT_POS.z);
    // Rotate 180° so front screen & bottle slot face the street (-Z)
    this._group.rotation.y = Math.PI;
    this._scene.add(this._group);
  }

  _detachFromStreet() {
    if (this._group && this._group.parent) {
      this._group.parent.remove(this._group);
    }
    this._group?.traverse?.((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => {
          if (m.map) m.map.dispose();
          m.dispose();
        });
      }
    });
    this._group = null;
    this._scene = null;
    this._camera = null;
    this._nearAutomat = false;
    this._hideFab();
    this._closeOverlay();
  }

  _buildPfandautomat() {
    const g = new THREE.Group();

    const cabinet = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 1.9, 0.85),
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.55, metalness: 0.2 })
    );
    cabinet.position.y = 0.95;
    g.add(cabinet);

    const header = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.2, 0.9),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.5 })
    );
    header.position.y = 1.95;
    g.add(header);

    const headerTex = this._makeTextTexture('PFAND', '#0f172a', '#facc15', 512, 96);
    const headerPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.16),
      new THREE.MeshBasicMaterial({ map: headerTex })
    );
    headerPanel.position.set(0, 1.95, 0.46);
    g.add(headerPanel);

    const screenTex = this._makeTextTexture('Leergut\n0,25 €', '#0f172a', '#4ade80', 256, 192);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.4, 0.3),
      new THREE.MeshBasicMaterial({ map: screenTex })
    );
    screen.position.set(0, 1.55, 0.44);
    g.add(screen);

    const hole = new THREE.Mesh(
      new THREE.CircleGeometry(0.11, 20),
      new THREE.MeshBasicMaterial({ color: '#000000' })
    );
    hole.position.set(0, 1.2, 0.44);
    g.add(hole);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.12, 0.015, 8, 24),
      new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.4, metalness: 0.45 })
    );
    ring.position.set(0, 1.2, 0.44);
    g.add(ring);

    const flap = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.28, 0.03),
      new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.7 })
    );
    flap.position.set(0, 0.85, 0.43);
    g.add(flap);

    const sideLabel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.6, 1.2),
      new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.6 })
    );
    sideLabel.position.set(0.56, 1.1, 0);
    sideLabel.rotation.y = Math.PI / 2;
    g.add(sideLabel);

    return g;
  }

  _makeTextTexture(text, bgColor, fgColor, w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = fgColor;
    ctx.font = `bold ${Math.floor(h * 0.28)}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      ctx.fillText(line, w / 2, h * (0.3 + i * 0.4));
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  _checkProximity() {
    if (!this._camera) return;
    const cp = this._camera.position;
    const dist = Math.hypot(cp.x - AUTOMAT_POS.x, cp.z - AUTOMAT_POS.z);
    const near = dist < INTERACT_DIST;
    if (near && !this._nearAutomat) {
      this._nearAutomat = true;
      this._showFab();
    } else if (!near && this._nearAutomat) {
      this._nearAutomat = false;
      this._hideFab();
    }
  }

  _showFab() {
    if (this._fabEl) return;
    if (!document.getElementById('pfand-anim')) {
      const style = document.createElement('style');
      style.id = 'pfand-anim';
      style.textContent = `
        @keyframes pfandPulse {
          0%, 100% { transform: translateY(-50%) scale(1); }
          50% { transform: translateY(-50%) scale(1.05); }
        }
      `;
      document.head.appendChild(style);
    }
    const fab = document.createElement('button');
    fab.id = 'pfand-fab';
    fab.type = 'button';
    fab.style.cssText = `
      position: fixed;
      right: 18px;
      top: 50%;
      transform: translateY(-50%);
      background: linear-gradient(135deg, #16a34a, #15803d);
      color: #f8fafc;
      border: 2px solid rgba(255, 255, 255, 0.7);
      padding: 13px 14px;
      border-radius: 14px;
      font-size: 0.86rem;
      font-weight: 800;
      font-family: system-ui, sans-serif;
      box-shadow: 0 8px 24px rgba(22, 163, 74, 0.55);
      cursor: pointer;
      z-index: 9510;
      pointer-events: auto !important;
      animation: pfandPulse 1.4s infinite;
      text-align: center;
      line-height: 1.35;
      max-width: 88px;
    `;
    fab.innerHTML = `♻️<br>Pfand`;
    fab.addEventListener('click', (e) => {
      e.stopPropagation();
      this._openOverlay();
    });
    document.body.appendChild(fab);
    this._fabEl = fab;
  }

  _hideFab() {
    this._fabEl?.remove();
    this._fabEl = null;
  }

  _openOverlay() {
    if (this._overlayEl) return;
    this._injectStyles();
    const count = this._getBottleCount();
    const value = (count * PFAND_VALUE).toFixed(2).replace('.', ',');

    const overlay = document.createElement('div');
    overlay.className = 'pfand-overlay';
    overlay.innerHTML = `
      <div class="pfand-card">
        <h3 class="pfand-title">♻️ Pfandautomat</h3>
        <div class="pfand-info">
          <div class="pfand-row">
            <span>🍾 قناني فارغة</span>
            <strong>${count}</strong>
          </div>
          <div class="pfand-row">
            <span>💶 قيمة الإرجاع</span>
            <strong style="color:#4ade80;">${value} €</strong>
          </div>
          <div class="pfand-row" style="font-size:0.72rem; opacity:0.7;">
            <span>Satz pro Flasche</span>
            <span>0,25 €</span>
          </div>
        </div>
        <div class="pfand-hint">
          ${count > 0
            ? 'اضغط "Einlösen" لتحويل القناني إلى نقود'
            : 'ليس لديك قناني فارغة حالياً'}
        </div>
        <div class="pfand-actions">
          <button class="pfand-btn pfand-btn-sec" id="pfand-close" type="button">إغلاق</button>
          <button class="pfand-btn pfand-btn-pri" id="pfand-redeem" type="button" ${count === 0 ? 'disabled' : ''}>
            Einlösen (${value} €)
          </button>
        </div>
      </div>
    `;
    overlay.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.body.appendChild(overlay);
    this._overlayEl = overlay;

    overlay.querySelector('#pfand-close').addEventListener('click', (e) => {
      e.stopPropagation();
      this._closeOverlay();
    });

    overlay.querySelector('#pfand-redeem').addEventListener('click', (e) => {
      e.stopPropagation();
      if (count === 0) return;
      const total = count * PFAND_VALUE;
      gameState.state.player.money = Math.round(((gameState.state.player.money || 0) + total) * 100) / 100;
      germanEconomySystem.addTransaction(`♻️ Pfandbon (${count}×0,25 €)`, total);
      this._removeBottles(count);
      eventBus.emit('ui:toast', `♻️ +${total.toFixed(2).replace('.', ',')} € (${count} × 0,25 €)`);
      const needs = gameState.state.player.needs;
      if (needs) needs.mood = Math.min(100, (needs.mood ?? 80) + 5);
      eventBus.emit('hud:refresh');
      this._closeOverlay();
    });
  }

  _closeOverlay() {
    this._overlayEl?.remove();
    this._overlayEl = null;
  }

  _injectStyles() {
    if (document.getElementById('pfand-styles')) return;
    const s = document.createElement('style');
    s.id = 'pfand-styles';
    s.textContent = `
      .pfand-overlay {
        position: fixed; inset: 0; z-index: 9800;
        background: radial-gradient(circle at 50% 30%, rgba(15, 23, 42, 0.94), rgba(2, 6, 23, 0.98));
        backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
        display: flex; align-items: center; justify-content: center;
        padding: 14px; pointer-events: auto !important;
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
        color: #f8fafc; direction: rtl;
      }
      .pfand-overlay * { box-sizing: border-box; }
      .pfand-card {
        width: min(400px, 96vw);
        background: linear-gradient(160deg, #0f172a, #1e293b);
        border: 1px solid rgba(34, 197, 94, 0.5);
        border-radius: 20px; padding: 18px;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7);
      }
      .pfand-title { margin: 0 0 14px; font-size: 1.05rem; font-weight: 800; text-align: center; }
      .pfand-info {
        background: rgba(2, 6, 23, 0.55);
        border: 1px solid rgba(148, 163, 184, 0.2);
        border-radius: 12px; padding: 10px 12px; margin-bottom: 12px;
      }
      .pfand-row {
        display: flex; justify-content: space-between; align-items: center;
        padding: 4px 0; font-size: 0.84rem;
      }
      .pfand-hint {
        font-size: 0.78rem; color: #cbd5e1; text-align: center;
        padding: 6px 0; margin-bottom: 12px;
      }
      .pfand-actions { display: flex; gap: 10px; }
      .pfand-btn {
        flex: 1; border: none; border-radius: 12px; padding: 11px 14px;
        font-size: 0.86rem; font-weight: 800; cursor: pointer;
        pointer-events: auto !important; font-family: inherit;
      }
      .pfand-btn-sec {
        background: rgba(30, 41, 59, 0.9);
        border: 1px solid rgba(148, 163, 184, 0.3); color: #e2e8f0;
      }
      .pfand-btn-pri {
        background: linear-gradient(135deg, #22c55e, #16a34a);
        color: #022c22;
        box-shadow: 0 6px 20px rgba(34, 197, 94, 0.4);
      }
      .pfand-btn-pri:disabled {
        opacity: 0.4; cursor: not-allowed; box-shadow: none;
      }
    `;
    document.head.appendChild(s);
  }
}

export const pfandModule = new PfandModule();
