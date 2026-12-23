import * as THREE from 'three';
import { LightingRig } from './LightingRig.js';
import { ApartmentModule } from '../apartment/ApartmentModule.js';
import { gameState } from '../core/GameState.js';
import { timeSystem } from '../systems/TimeSystem.js';
import { i18n } from '../systems/I18nSystem.js';
import { eventBus } from '../core/EventBus.js';
import { audioAndPhone } from '../systems/AudioAndPhone.js';
import { launchDoorCommute, destroyDoorCommute } from '../commute/WorkdayModule.js';
import { launchStairwell, destroyStairwell } from '../commute/StairwellScene.js';
import { FPSHandsModule } from '../player/FPSHandsModule.js';
import { openFridgeModal, closeLifeEconomyModals } from '../systems/LifeEconomyModule.js';
import { openLaptopHubModal, closeLaptopHubModal } from '../systems/LaptopHubModule.js';
import { HeldItemRig, ApartmentPropsManager } from '../systems/HeldItemAndPropsModule.js';
import { applyVisualUpgrade } from '../systems/VisualUpgradePipeline.js';
import { pickCrosshairTarget, createCrosshairHUD } from '../systems/CrosshairAimSystem.js';

const ROOM_AIM_PROFILE = {
  bed:      { y: 0.56, hitRadius: 1.05, minDot: 0.85, accent: '#a78bfa' },
  laptop:   { y: 0.94, hitRadius: 0.72, minDot: 0.88, accent: '#38bdf8' },
  fridge:   { y: 1.18, hitRadius: 0.78, minDot: 0.87, accent: '#4ade80' },
  espresso: { y: 1.08, hitRadius: 0.64, minDot: 0.88, accent: '#facc15' },
  shower:   { y: 1.35, hitRadius: 0.85, minDot: 0.85, accent: '#38bdf8' },
  toilet:   { y: 0.58, hitRadius: 0.65, minDot: 0.86, accent: '#94a3b8' },
  sink:     { y: 0.94, hitRadius: 0.65, minDot: 0.87, accent: '#38bdf8' },
  window:   { y: 1.82, hitRadius: 0.55, minDot: 0.91, accent: '#7dd3fc' },
  wardrobe: { y: 1.28, hitRadius: 0.88, minDot: 0.85, accent: '#f59e0b' },
  trash:    { y: 0.45, hitRadius: 0.55, minDot: 0.88, accent: '#4ade80' },
  door:     { y: 1.25, hitRadius: 0.88, minDot: 0.84, accent: '#4ade80' }
};

export class BedroomScene {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#cfd8e3');

    this.camera = new THREE.PerspectiveCamera(
      65,
      window.innerWidth / window.innerHeight,
      0.1,
      60
    );

    this._playerRoot = new THREE.Group();
    this._playerRoot.position.set(0.0, 0, 1.15);
    this._playerRoot.visible = true;
    this.scene.add(this._playerRoot);

    this._moveInput = { x: 0, y: 0 };
    this._velocity = new THREE.Vector2(0, 0);
    this._baseMoveSpeed = 2.2;
    this._playerRadius = 0.32;

    this._eyeHeight = 1.56;
    this._camYaw = -0.25;
    this._camPitch = -0.12;
    this._bobTime = 0;
    this._isDragging = false;
    this._dragPointerId = null;
    this._lastPointer = { x: 0, y: 0 };

    this._activeInteractId = null;
    this._lastInteractLabel = '';
    this._modalOpen = false;
    this._doorTransition = false;
    this._roomTemp = 20;
    this._needsDecayAccum = 0;
    this._lowEnergyWarned = false;
    this._sleeping = false;
    this._heldClearTimer = null;

    this._active = false;
    this._extrasMounted = false;
    this._routineBox = null;
    this._crosshairHud = null;

    this._dailyTasks = {
      wake: true,
      shower: false,
      breakfast: false,
      work: false,
      dinner: false,
      sleep: false
    };

    this._textures = [];
    this._lighting = new LightingRig(this.scene);

    this._setupLighting();
    this._apartment = new ApartmentModule(this.scene, this._textures);
    this._props = new ApartmentPropsManager(this.scene, this._apartment);
    this._visualUpgrade = applyVisualUpgrade(this.scene, null, { preset: 'interior' });
    this._hands = new FPSHandsModule(this.camera, this.scene);
    this._heldItem = new HeldItemRig(this.camera);

    this._ensureNeedsState();
    this._updateCamera();
    this._lighting.updateByTime(timeSystem.getNormalizedDayTime());
    this._updateAtmosphere();

    this._bindEvents();
  }

  _setCrosshairVisible(v) {
    if (!this._crosshairHud) return;
    if (!v) this._crosshairHud.setTarget('');
    this._crosshairHud.setVisible(v);
  }

  _activate() {
    this._active = true;

    const p = gameState.state.player;
    const pos = p.pos;
    if (pos && typeof pos.x === 'number' && typeof pos.z === 'number') {
      if (pos.z < 3.4 && this._apartment.canMoveTo(pos.x, pos.z, this._playerRadius)) {
        this._playerRoot.position.set(pos.x, 0, pos.z);
      }
      if (typeof pos.yaw === 'number') this._camYaw = pos.yaw;
      if (typeof pos.pitch === 'number') this._camPitch = pos.pitch;
    }

    const meta = (gameState.state.meta = gameState.state.meta || {});
    if (meta.dailyTasks && typeof meta.dailyTasks === 'object') {
      this._dailyTasks = { ...this._dailyTasks, ...meta.dailyTasks };
    }
    meta.dailyTasks = this._dailyTasks;

    this._crosshairHud?.destroy();
    this._crosshairHud = createCrosshairHUD({ parent: document.body, zIndex: 48 });
    this._setCrosshairVisible(true);

    this._props?.sync();
    this._visualUpgrade?.refreshMaterials?.();
    this._mountRoutineWidget();
    audioAndPhone.mount();
    this._extrasMounted = true;
    this._lighting.updateByTime(timeSystem.getNormalizedDayTime());
    this._updateAtmosphere();
  }

  _savePosition() {
    const p = gameState.state.player;
    if (!p) return;
    p.pos = {
      x: this._playerRoot.position.x,
      z: Math.min(3.15, this._playerRoot.position.z),
      yaw: this._camYaw,
      pitch: this._camPitch
    };
    if (gameState.state.meta) gameState.state.meta.dailyTasks = this._dailyTasks;
  }

  _ensureNeedsState() {
    const p = gameState.state.player;
    if (!p.needs) {
      p.needs = {
        hunger: 80,
        energy: 90,
        hygiene: 85,
        stress: 15,
        focus: 75,
        mood: 80,
        bladder: 85
      };
    } else {
      p.needs.mood = p.needs.mood ?? 80;
      p.needs.bladder = p.needs.bladder ?? 85;
    }
    if (typeof p.money !== 'number') {
      p.money = 850;
    }
  }

  _setupLighting() {
    this._sunLight = new THREE.DirectionalLight('#fff2d6', 1.35);
    this._sunLight.position.set(1.2, 3.4, -5.2);
    this._sunLight.target.position.set(0, 0.2, 0.8);
    this._sunLight.castShadow = true;
    this._sunLight.shadow.mapSize.set(1024, 1024);
    this._sunLight.shadow.bias = -0.0008;
    this.scene.add(this._sunLight);
    this.scene.add(this._sunLight.target);

    const fillLight = new THREE.HemisphereLight('#fffaf0', '#b89f82', 0.65);
    this.scene.add(fillLight);
  }

  _holdTempCoffee() {
    if (!this._heldItem) return;
    clearTimeout(this._heldClearTimer);
    this._heldItem.setItem('coffee');
    this._heldItem.playAction('drink', 0.78);
    this._heldClearTimer = setTimeout(() => {
      if (this._heldItem?.getItem() === 'coffee') this._heldItem.clear();
    }, 6500);
  }

  _mountRoutineWidget() {
    document.getElementById('azubi-routine-box')?.remove();
    const box = document.createElement('div');
    box.id = 'azubi-routine-box';
    box.style.cssText = `
      position: fixed;
      top: 72px;
      right: 14px;
      z-index: 38;
      background: rgba(15, 23, 42, 0.82);
      border: 1px solid rgba(148, 163, 184, 0.28);
      border-radius: 12px;
      padding: 8px 10px;
      color: #f8fafc;
      font-size: 0.75rem;
      backdrop-filter: blur(8px);
      pointer-events: auto;
      min-width: 155px;
    `;
    document.body.appendChild(box);
    this._routineBox = box;
    this._renderRoutineWidget();
  }

  _renderRoutineWidget() {
    if (!this._routineBox) return;
    const speed = gameState.state.meta?.timeSpeed || 1;
    const items = [
      ['wake', '☀️ الاستيقاظ'],
      ['shower', '🚿 الاستحمام'],
      ['breakfast', '🍳 الفطور'],
      ['work', '💻 مهمة/تقرير'],
      ['dinner', '🍝 العشاء'],
      ['sleep', '🛏️ النوم']
    ];

    this._routineBox.innerHTML = `
      <div style="display:flex; gap:4px; margin-bottom:6px; justify-content:space-between;">
        ${[1, 2, 5].map((s) => `
          <button data-speed="${s}" style="
            flex:1; padding:3px 0; border-radius:6px; border:none; cursor:pointer;
            font-weight:700; font-size:0.72rem;
            background:${speed === s ? '#0284c7' : '#1e293b'}; color:#fff;
          ">${s}x</button>
        `).join('')}
      </div>
      <div style="display:flex; flex-direction:column; gap:2px;">
        ${items.map(([k, lbl]) => `
          <div style="opacity:${this._dailyTasks[k] ? '0.55' : '1'}; text-decoration:${this._dailyTasks[k] ? 'line-through' : 'none'};">
            ${this._dailyTasks[k] ? '✅' : '⬜'} ${lbl}
          </div>
        `).join('')}
      </div>
    `;

    this._routineBox.querySelectorAll('[data-speed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextSpeed = Number(btn.dataset.speed);
        gameState.state.meta = gameState.state.meta || {};
        gameState.state.meta.timeSpeed = nextSpeed;
        timeSystem._tickMs = Math.max(200, Math.round(1000 / nextSpeed));
        if (timeSystem._timer) {
          timeSystem.stop();
          timeSystem.start();
        }
        this._renderRoutineWidget();
        eventBus.emit('ui:toast', `⏱️ سرعة الوقت ${nextSpeed}x`);
      });
    });
  }

  _updateAtmosphere() {
    const t = timeSystem.getNormalizedDayTime();
    const hour = t * 24;
    const lampActive = this._apartment?.lampOn ?? true;

    if (hour >= 6 && hour < 10) {
      this._sunLight.color.set('#fde68a');
      this._sunLight.intensity = 1.25;
    } else if (hour >= 10 && hour < 17) {
      this._sunLight.color.set('#fffbeb');
      this._sunLight.intensity = 1.6;
    } else if (hour >= 17 && hour < 20.5) {
      this._sunLight.color.set('#fb923c');
      this._sunLight.intensity = 0.85;
    } else {
      this._sunLight.color.set('#3b82f6');
      this._sunLight.intensity = lampActive ? 0.25 : 0.08;
    }
  }

  _updateNeedsLive(dt) {
    const needs = gameState.state.player?.needs;
    if (!needs) return;

    this._needsDecayAccum += dt * (gameState.state.meta?.timeSpeed || 1);
    if (this._needsDecayAccum < 12) return;
    this._needsDecayAccum = 0;

    needs.hunger = Math.max(0, (needs.hunger ?? 80) - 0.8);
    needs.energy = Math.max(0, (needs.energy ?? 90) - 0.7);
    needs.hygiene = Math.max(0, (needs.hygiene ?? 85) - 0.5);
    needs.bladder = Math.max(0, (needs.bladder ?? 85) - 0.6);

    if (this._apartment?.windowOpen) {
      this._roomTemp = Math.max(12, this._roomTemp - 0.6);
      needs.stress = Math.min(100, (needs.stress ?? 15) + 0.4);
    } else {
      this._roomTemp = Math.min(20, this._roomTemp + 0.4);
    }

    if ((needs.hunger ?? 80) < 20 || (needs.hygiene ?? 85) < 20) {
      needs.mood = Math.max(0, (needs.mood ?? 80) - 1);
    }

    if (needs.energy < 20) {
      if (!this._lowEnergyWarned) {
        this._lowEnergyWarned = true;
        eventBus.emit('ui:toast', '😴 طاقتك منخفضة جداً! المشي أبطأ والرؤية مشوشة');
      }
    } else if (needs.energy >= 30) {
      this._lowEnergyWarned = false;
    }

    if (needs.stress > 80) {
      needs.focus = Math.max(0, (needs.focus ?? 75) - 1.5);
    }
  }

  _crossfadeSwap(fn) {
    const veil = document.createElement('div');
    veil.style.cssText = `
      position: fixed; inset: 0; z-index: 9999;
      background: #0b0e13; opacity: 0; pointer-events: none;
      transition: opacity 0.14s ease;
    `;
    document.body.appendChild(veil);
    requestAnimationFrame(() => { veil.style.opacity = '0.65'; });
    setTimeout(() => {
      fn();
      veil.style.opacity = '0';
      setTimeout(() => veil.remove(), 180);
    }, 140);
  }

  _updateMovement(dt) {
    const needs = gameState.state.player?.needs;
    const lowEnergyFactor = (needs?.energy ?? 90) < 20 ? 0.58 : 1;
    const speed = this._baseMoveSpeed * lowEnergyFactor;

    const smooth = 1 - Math.exp(-12 * dt);
    this._velocity.x = THREE.MathUtils.lerp(this._velocity.x, this._moveInput.x, smooth);
    this._velocity.y = THREE.MathUtils.lerp(this._velocity.y, this._moveInput.y, smooth);

    const speedMag = Math.hypot(this._velocity.x, this._velocity.y);
    if (speedMag > 0.04) {
      const sinY = Math.sin(this._camYaw);
      const cosY = Math.cos(this._camYaw);

      const forwardX = -sinY;
      const forwardZ = -cosY;
      const rightX = cosY;
      const rightZ = -sinY;

      const moveX = (rightX * this._velocity.x + forwardX * -this._velocity.y) * speed * dt;
      const moveZ = (rightZ * this._velocity.x + forwardZ * -this._velocity.y) * speed * dt;

      const nextX = this._playerRoot.position.x + moveX;
      const nextZ = this._playerRoot.position.z + moveZ;

      if (this._apartment.canMoveTo(nextX, this._playerRoot.position.z, this._playerRadius)) {
        this._playerRoot.position.x = nextX;
      }
      if (this._apartment.canMoveTo(this._playerRoot.position.x, nextZ, this._playerRadius)) {
        this._playerRoot.position.z = nextZ;
      }

      this._bobTime += dt * 9.5 * Math.min(speedMag, 1);
    } else {
      this._bobTime = 0;
    }

    if (
      this._apartment?.frontDoorOpen &&
      !this._doorTransition &&
      this._playerRoot.position.z > 4.05
    ) {
      this._doorTransition = true;
      this._modalOpen = true;
      this._setCrosshairVisible(false);
      this._moveInput.x = 0;
      this._moveInput.y = 0;
      const handedYaw = this._camYaw - Math.PI;
      const handedPitch = this._camPitch;
      this._crossfadeSwap(() => {
        this._openStairwell('top', null, handedYaw, handedPitch);
      });
    }
  }

  _updateCamera() {
    const cx = THREE.MathUtils.clamp(this._playerRoot.position.x, -3.1, 3.1);
    const maxZ = this._apartment?.frontDoorOpen ? 4.85 : 3.25;
    const cz = THREE.MathUtils.clamp(this._playerRoot.position.z, -3.0, maxZ);
    const bobOffset = this._bobTime > 0 ? Math.sin(this._bobTime) * 0.032 : 0;

    const needs = gameState.state.player?.needs;
    const blurPx = this._active && (needs?.energy ?? 90) < 20 ? 1.8 : 0;
    const canvasEl = document.querySelector('#app canvas');
    if (canvasEl) {
      canvasEl.style.filter = blurPx ? `blur(${blurPx}px)` : 'none';
    }

    this.camera.position.set(cx, this._eyeHeight + bobOffset, cz);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this._camYaw;
    this.camera.rotation.x = this._camPitch;
    this.camera.updateMatrixWorld();
  }

  _checkInteractions() {
    if (this._modalOpen || this._sleeping) {
      if (this._activeInteractId !== null) {
        this._activeInteractId = null;
        this._lastInteractLabel = '';
        eventBus.emit('interaction:available', null);
      }
      this._crosshairHud?.setTarget('');
      return;
    }

    const px = this._playerRoot.position.x;
    const pz = this._playerRoot.position.z;
    const inKitchen = px > 0.75 && pz > 0.25;
    const inBathroom = px < -0.90 && pz > 0.65;

    const candidates = [];
    for (const item of this._apartment.interactables) {
      if (!item || item.id === 'radiator') continue;

      if ((item.id === 'trash' || item.id === 'fridge' || item.id === 'espresso') && !inKitchen) continue;
      if ((item.id === 'shower' || item.id === 'toilet' || item.id === 'sink') && !inBathroom) continue;
      if (item.id === 'door' && (inKitchen || inBathroom)) continue;

      const prof = ROOM_AIM_PROFILE[item.id] || { y: 1.05, hitRadius: 0.78, minDot: 0.86, accent: '#38bdf8' };

      let label = i18n.t(item.key) !== item.key ? i18n.t(item.key) : item.fallback;
      if (item.id === 'door') {
        label = this._apartment.frontDoorOpen
          ? '🚪 إغلاق باب الشقة'
          : '🚪 فتح باب الشقة (للدرج)';
      }

      candidates.push({
        ...item,
        y: prof.y,
        maxDist: Math.max(Number(item.radius) || 1.6, 2.1),
        hitRadius: prof.hitRadius,
        minDot: prof.minDot,
        accent: prof.accent,
        label
      });
    }

    const best = pickCrosshairTarget(this.camera, candidates);

    const nextId = best ? best.id : null;
    const nextLabel = best ? best.label : '';
    if (nextId !== this._activeInteractId || nextLabel !== this._lastInteractLabel) {
      this._activeInteractId = nextId;
      this._lastInteractLabel = nextLabel;
      eventBus.emit('interaction:available', best);
    }

    this._crosshairHud?.setTarget('');
  }

  _sleep() {
    if (this._sleeping) return;
    const needs = gameState.state.player.needs;
    const hour = timeSystem.getNormalizedDayTime() * 24;
    const isDaytime = hour >= 7 && hour < 21;

    if ((needs.energy ?? 90) > 85 && isDaytime) {
      eventBus.emit('ui:toast', '😌 لست متعباً الآن');
      return;
    }

    this._sleeping = true;
    this._setCrosshairVisible(false);
    this._moveInput.x = 0;
    this._moveInput.y = 0;

    const fade = document.createElement('div');
    fade.style.cssText = `
      position: fixed; inset: 0; background: #000; opacity: 0;
      z-index: 90; pointer-events: none; transition: opacity 0.9s ease;
    `;
    document.body.appendChild(fade);
    requestAnimationFrame(() => { fade.style.opacity = '1'; });

    setTimeout(() => {
      if (typeof timeSystem.advanceHours === 'function') {
        timeSystem.advanceHours(8);
      }

      needs.energy = 100;
      needs.stress = Math.max(0, (needs.stress ?? 15) - 20);
      needs.hunger = Math.max(0, (needs.hunger ?? 80) - 15);
      needs.bladder = Math.max(0, (needs.bladder ?? 85) - 20);
      needs.mood = Math.min(100, (needs.mood ?? 80) + 5);

      this._dailyTasks.sleep = true;
      this._lowEnergyWarned = false;
      this._renderRoutineWidget();
      this._lighting.updateByTime(timeSystem.getNormalizedDayTime());
      this._updateAtmosphere();
      eventBus.emit('hud:refresh');

      fade.style.opacity = '0';
      setTimeout(() => {
        fade.remove();
        this._sleeping = false;
        this._setCrosshairVisible(true);
        eventBus.emit('ui:toast', '🛏️ نمت جيداً! الطاقة 100%');
      }, 900);
    }, 1000);
  }

  _openStairwell(startAt, onBackToApartmentCb, initialYaw = null, initialPitch = null) {
    this._setCrosshairVisible(false);
    launchStairwell({
      startAt,
      initialYaw,
      initialPitch,
      onBackToApartment: (ret = {}) => {
        this._modalOpen = false;
        this._doorTransition = false;
        this._playerRoot.position.set(-0.15, 0, 3.02);
        this._camYaw = typeof ret.yaw === 'number' ? ret.yaw : 0;
        this._camPitch = typeof ret.pitch === 'number' ? ret.pitch : -0.05;
        this._apartment?.setFrontDoorOpen?.(true, true);
        setTimeout(() => this._apartment?.setFrontDoorOpen?.(false), 180);
        this._props?.sync();
        this._updateCamera();
        this._setCrosshairVisible(true);
        eventBus.emit('hud:refresh');
        if (typeof onBackToApartmentCb === 'function') onBackToApartmentCb();
      },
      onReachStreet: (exitInfo = {}) => {
        this._apartment?.setFrontDoorOpen?.(false, true);
        launchDoorCommute({
          initialYaw: exitInfo.yaw,
          initialPitch: exitInfo.pitch,
          onClose: (result = {}) => {
            if (result.worked) {
              this._dailyTasks.work = true;
            }
            this._props?.sync();
            this._renderRoutineWidget();
            this._lighting.updateByTime(timeSystem.getNormalizedDayTime());
            this._updateAtmosphere();
            eventBus.emit('hud:refresh');
            if (typeof timeSystem.triggerAutoSave === 'function') {
              timeSystem.triggerAutoSave();
            }

            if (result.returnedHome) {
              this._modalOpen = true;
              this._openStairwell('bottom');
            } else {
              this._modalOpen = false;
              this._doorTransition = false;
              this._setCrosshairVisible(true);
            }
          }
        });
      }
    });
  }

  _handleRoomAction(targetId) {
    const player = gameState.state.player;
    const needs = player.needs;

    if (targetId === 'bed') {
      this._sleep();
      return;
    }

    if (targetId === 'espresso') {
      const today = Number(gameState.state.time?.day) || 1;
      const meta = (gameState.state.meta = gameState.state.meta || {});
      if (meta.lastEspressoDay === today) {
        this._holdTempCoffee();
        eventBus.emit('ui:toast', '☕ شربت إسبريسو اليوم — الفنجان القادم غداً صباحاً!');
        return;
      }
      meta.lastEspressoDay = today;
      needs.energy = Math.min(100, (needs.energy ?? 75) + 24);
      needs.focus = Math.min(100, (needs.focus ?? 70) + 15);
      needs.mood = Math.min(100, (needs.mood ?? 75) + 6);
      this._holdTempCoffee();
      audioAndPhone.playTone('cash');
      eventBus.emit('hud:refresh');
      eventBus.emit('ui:toast', '☕ حضرت إسبريسو طازج من ماكينتك! (+24 طاقة · +15 تركيز)');
      return;
    }

    if (targetId === 'laptop') {
      this._modalOpen = true;
      this._setCrosshairVisible(false);
      this._moveInput.x = 0;
      this._moveInput.y = 0;
      audioAndPhone.playTone('typing');

      openLaptopHubModal({
        onTaskCompleted: () => {
          this._dailyTasks.work = true;
          this._renderRoutineWidget();
        },
        onOpenShop: () => {
          this._modalOpen = false;
          this._setCrosshairVisible(true);
          audioAndPhone.openModal('shop');
        },
        onClose: () => {
          this._modalOpen = false;
          this._setCrosshairVisible(true);
          this._props?.sync();
          this._renderRoutineWidget();
          eventBus.emit('hud:refresh');
        }
      });
      return;
    }

    if (targetId === 'fridge') {
      if (!this._apartment.fridgeOpen) this._apartment.toggleFridge();
      this._props?.sync();
      this._modalOpen = true;
      this._setCrosshairVisible(false);
      this._moveInput.x = 0;
      this._moveInput.y = 0;

      openFridgeModal({
        onMealEaten: () => {
          this._props?.sync();
          if (timeSystem.getNormalizedDayTime() * 24 < 12) {
            this._dailyTasks.breakfast = true;
          } else {
            this._dailyTasks.dinner = true;
          }
          this._renderRoutineWidget();
        },
        onEspressoBrewed: () => {
          this._holdTempCoffee();
        },
        onClose: () => {
          if (this._apartment?.fridgeOpen) this._apartment.toggleFridge();
          this._modalOpen = false;
          this._setCrosshairVisible(true);
          this._renderRoutineWidget();
          eventBus.emit('hud:refresh');
        }
      });
      return;
    }

    if (targetId === 'shower') {
      needs.hygiene = 100;
      needs.stress = Math.max(0, (needs.stress ?? 15) - 10);
      this._dailyTasks.shower = true;
      this._renderRoutineWidget();
      eventBus.emit('hud:refresh');
      eventBus.emit('ui:toast', '🚿 استحمام منعش! النظافة 100%');
      return;
    }

    if (targetId === 'toilet') {
      needs.bladder = 100;
      eventBus.emit('hud:refresh');
      eventBus.emit('ui:toast', '🚽 تم');
      return;
    }

    if (targetId === 'sink') {
      needs.hygiene = Math.min(100, (needs.hygiene ?? 85) + 12);
      eventBus.emit('hud:refresh');
      eventBus.emit('ui:toast', '🪥 تم تفريش الأسنان');
      return;
    }

    if (targetId === 'window') {
      const open = this._apartment.toggleWindow();
      eventBus.emit('ui:toast', open ? '🪟 فتحت النافذة (هواء نقي)' : '🪟 أغلقت النافذة');
      return;
    }

    if (targetId === 'wardrobe') {
      this._apartment.toggleLamp();
      needs.mood = Math.min(100, (needs.mood ?? 80) + 5);
      this._updateAtmosphere();
      eventBus.emit('ui:toast', '👔 غيّرت ملابسك وضبطت الإضاءة');
      return;
    }

    if (targetId === 'trash') {
      needs.mood = Math.min(100, (needs.mood ?? 80) + 8);
      needs.hygiene = Math.min(100, (needs.hygiene ?? 85) + 5);
      eventBus.emit('hud:refresh');
      eventBus.emit('ui:toast', '♻️ أخرجت النفايات (Mülltrennung)');
      return;
    }

    if (targetId === 'door') {
      if (this._doorTransition) return;
      const isOpen = this._apartment.toggleFrontDoor();
      if (isOpen) {
        eventBus.emit('ui:toast', '🚪 الباب مفتوح — امشِ للخارج نحو الدرج');
      } else {
        eventBus.emit('ui:toast', '🚪 أغلقت باب الشقة');
      }
    }
  }

  _bindEvents() {
    this._unsubTime = eventBus.on('time:tick', () => {
      this._lighting.updateByTime(timeSystem.getNormalizedDayTime());
      this._updateAtmosphere();
    });

    this._unsubNewDay = eventBus.on('time:newDay', () => {
      this._dailyTasks = {
        wake: true,
        shower: false,
        breakfast: false,
        work: false,
        dinner: false,
        sleep: false
      };
      if (gameState.state.meta) gameState.state.meta.dailyTasks = this._dailyTasks;
      this._renderRoutineWidget();
    });

    this._unsubUpgrades = eventBus.on('upgrades:changed', () => {
      this._props?.sync();
      this._visualUpgrade?.refreshMaterials?.();
    });

    this._unsubHudRefresh = eventBus.on('hud:refresh', () => {
      this._props?.sync();
    });

    this._unsubMove = eventBus.on('input:move', ({ x, y }) => {
      if (this._modalOpen || this._sleeping) return;
      this._moveInput.x = x || 0;
      this._moveInput.y = y || 0;
    });

    this._unsubTrigger = eventBus.on('interaction:trigger', (target) => {
      if (!this._active || !target || this._modalOpen || this._sleeping) return;
      if (target.id === 'radiator') return;
      this._handleRoomAction(target.id);
    });

    this._unsubLaptopClose = eventBus.on('laptop:close', () => {
      this._modalOpen = false;
      this._setCrosshairVisible(true);
      this._renderRoutineWidget();
    });

    this._onPointerDown = (e) => {
      if (this._modalOpen) return;
      if (e.target.closest('button, #joy-base, .hud-pill, #azubi-routine-box, #azubi-gta-phone')) return;
      if (this._isDragging) return;
      this._isDragging = true;
      this._dragPointerId = e.pointerId;
      this._lastPointer = { x: e.clientX, y: e.clientY };
    };

    this._onPointerMove = (e) => {
      if (this._modalOpen) return;
      if (!this._isDragging || e.pointerId !== this._dragPointerId) return;
      const dx = e.clientX - this._lastPointer.x;
      const dy = e.clientY - this._lastPointer.y;
      this._lastPointer = { x: e.clientX, y: e.clientY };

      this._camYaw -= dx * 0.0055;
      this._camPitch = THREE.MathUtils.clamp(this._camPitch - dy * 0.0045, -1.05, 1.05);
    };

    this._onPointerUp = (e) => {
      if (e.pointerId !== this._dragPointerId) return;
      this._isDragging = false;
      this._dragPointerId = null;
    };

    window.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
  }

  update(dt = 0.016) {
    const safeDt = Math.min(dt, 0.05);
    this._apartment?.update?.(safeDt);
    this._props?.update?.(safeDt);

    if (!this._active && document.getElementById('hud-interact-btn')) {
      this._activate();
    }

    if (this._modalOpen) return;

    if (!this._active) {
      this._updateCamera();
      return;
    }

    this._updateMovement(safeDt);
    this._updateCamera();

    const spd = Math.hypot(this._velocity.x, this._velocity.y);
    const moving = spd > 0.05;
    this._hands?.update(safeDt, {
      moving,
      speed: spd * this._baseMoveSpeed,
      bobTime: this._bobTime
    });
    this._heldItem?.update(safeDt, { moving, bobTime: this._bobTime });

    this._checkInteractions();
    this._updateNeedsLive(safeDt);
    this._savePosition();
  }

  resize(width, height) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  onResize(width, height) {
    this.resize(width, height);
  }

  destroy() {
    clearTimeout(this._heldClearTimer);
    this._crosshairHud?.destroy();
    this._crosshairHud = null;
    closeLaptopHubModal();
    closeLifeEconomyModals();
    destroyStairwell();
    destroyDoorCommute();
    this._heldItem?.dispose();
    this._hands?.dispose();
    this._props?.dispose();
    this._visualUpgrade?.dispose();
    if (this._active) this._savePosition();
    if (this._extrasMounted) audioAndPhone.unmount();
    if (this._unsubTime) this._unsubTime();
    if (this._unsubNewDay) this._unsubNewDay();
    if (this._unsubUpgrades) this._unsubUpgrades();
    if (this._unsubHudRefresh) this._unsubHudRefresh();
    if (this._unsubMove) this._unsubMove();
    if (this._unsubTrigger) this._unsubTrigger();
    if (this._unsubLaptopClose) this._unsubLaptopClose();
    window.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    const canvasEl = document.querySelector('#app canvas');
    if (canvasEl) canvasEl.style.filter = 'none';
    this._routineBox?.remove();
    this._apartment?.dispose();
    this._textures.forEach((t) => t.dispose());
  }

  dispose() {
    this.destroy();
  }
}
