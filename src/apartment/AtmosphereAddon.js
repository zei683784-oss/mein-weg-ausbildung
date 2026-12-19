import * as THREE from 'three';
import { eventBus } from '../core/EventBus.js';
import { timeSystem } from '../systems/TimeSystem.js';

export class AtmosphereAddon {
  constructor(apartment) {
    this.apt = apartment;
    this.scene = apartment.scene;
    this.group = new THREE.Group();
    this.group.userData.dynamic = true;
    this.scene.add(this.group);

    this._lastPhase = null;
    this._lastAutoNight = null;
    this._unsubs = [];

    this._buildStreetBackdrop();
    this._buildCeilingPointLights();
    this._hookApartmentMethods();
    this._sync(true);

    this._unsubs.push(
      eventBus.on('time:tick', () => this._sync(false)),
      eventBus.on('state:loaded', () => this._sync(true)),
      eventBus.on('state:reset', () => this._sync(true))
    );
  }

  _buildStreetBackdrop() {
    this._canvas = document.createElement('canvas');
    this._canvas.width = 512;
    this._canvas.height = 320;
    this._ctx = this._canvas.getContext('2d');

    this._streetTex = new THREE.CanvasTexture(this._canvas);
    this._streetTex.colorSpace = THREE.SRGBColorSpace;

    this._streetGeo = new THREE.PlaneGeometry(7.6, 4.6);
    this._streetMat = new THREE.MeshBasicMaterial({ map: this._streetTex });
    this._streetMesh = new THREE.Mesh(this._streetGeo, this._streetMat);
    this._streetMesh.position.set(0, 1.85, -5.8);
    this.group.add(this._streetMesh);
  }

  _buildCeilingPointLights() {
    // Main room + Kitchen warm lights (no shadow maps to keep 60 FPS on mobile)
    this._roomLight = new THREE.PointLight('#ffedd5', 0, 7.5, 1.6);
    this._roomLight.position.set(0, 2.55, -0.8);
    this.group.add(this._roomLight);

    this._kitchenLight = new THREE.PointLight('#fef3c7', 0, 6.2, 1.6);
    this._kitchenLight.position.set(2.1, 2.55, 1.7);
    this.group.add(this._kitchenLight);
  }

  _hookApartmentMethods() {
    if (typeof this.apt.toggleLamp === 'function') {
      const origToggle = this.apt.toggleLamp.bind(this.apt);
      this.apt.toggleLamp = () => {
        const isOn = origToggle();
        this.applyLights(Boolean(isOn));
        return isOn;
      };
    }

    if (typeof this.apt.dispose === 'function') {
      const origDispose = this.apt.dispose.bind(this.apt);
      this.apt.dispose = () => {
        this.dispose();
        origDispose();
      };
    }
  }

  _drawStreet(phase) {
    const ctx = this._ctx;
    if (!ctx) return;

    const skies = {
      morning: ['#7dd3fc', '#fef3c7'],
      noon: ['#38bdf8', '#e0f2fe'],
      sunset: ['#4c1d95', '#fb923c'],
      night: ['#020617', '#1e293b']
    };
    const [topCol, botCol] = skies[phase] || skies.noon;
    const grad = ctx.createLinearGradient(0, 0, 0, 215);
    grad.addColorStop(0, topCol);
    grad.addColorStop(1, botCol);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 320);

    if (phase === 'night') {
      ctx.fillStyle = '#f8fafc';
      [
        [38, 30], [115, 52], [198, 24], [295, 44],
        [385, 26], [462, 58], [158, 78], [342, 72]
      ].forEach(([sx, sy]) => ctx.fillRect(sx, sy, 2, 2));

      // Crescent moon
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(430, 56, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(437, 52, 14, 0, Math.PI * 2);
      ctx.fill();
    } else if (phase === 'morning' || phase === 'sunset') {
      ctx.fillStyle = phase === 'sunset' ? '#fdba74' : '#fef08a';
      ctx.beginPath();
      ctx.arc(phase === 'sunset' ? 115 : 405, 86, 24, 0, Math.PI * 2);
      ctx.fill();
    }

    const buildings = [
      { x: 0, w: 126, h: 192, day: '#e6ccb2', night: '#1e293b', roof: '#9a3412' },
      { x: 126, w: 138, h: 214, day: '#f3d5b5', night: '#172554', roof: '#7f1d1d' },
      { x: 264, w: 120, h: 180, day: '#d6ccc2', night: '#1f2937', roof: '#57534e' },
      { x: 384, w: 128, h: 204, day: '#e9d8a6', night: '#1e293b', roof: '#9a3412' }
    ];

    buildings.forEach((b, bi) => {
      const topY = 320 - b.h;
      ctx.fillStyle = phase === 'night' ? b.night : phase === 'sunset' ? '#c28b70' : b.day;
      ctx.fillRect(b.x, topY, b.w, b.h);

      ctx.fillStyle = phase === 'night' ? '#0f172a' : b.roof;
      ctx.fillRect(b.x, topY - 18, b.w, 18);

      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 3; c++) {
          const wx = b.x + 14 + c * 36;
          const wy = topY + 18 + r * 38;
          const isLit = (bi + r * 2 + c) % 3 !== 0;

          if (phase === 'night') {
            ctx.fillStyle = isLit ? '#fde047' : '#0f172a';
          } else if (phase === 'sunset') {
            ctx.fillStyle = isLit ? '#fed7aa' : '#475569';
          } else {
            ctx.fillStyle = '#64748b';
          }
          ctx.fillRect(wx, wy, 20, 26);
        }
      }
    });

    // Trees
    ctx.fillStyle = phase === 'night' ? '#052e16' : '#4d7c0f';
    ctx.beginPath();
    ctx.arc(82, 296, 48, 0, Math.PI * 2);
    ctx.arc(432, 300, 44, 0, Math.PI * 2);
    ctx.fill();

    // Warm streetlamp glow at night
    if (phase === 'night') {
      [145, 365].forEach((lx) => {
        const glow = ctx.createRadialGradient(lx, 278, 2, lx, 278, 26);
        glow.addColorStop(0, 'rgba(254, 240, 138, 0.9)');
        glow.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(lx, 278, 26, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    this._streetTex.needsUpdate = true;
  }

  applyLights(on) {
    this._roomLight.intensity = on ? 1.3 : 0;
    this._kitchenLight.intensity = on ? 1.05 : 0;

    if (this.apt._lampLight) {
      this.apt._lampLight.intensity = on ? 0.95 : 0.12;
    }
    if (this.apt._mats?.led) {
      this.apt._mats.led.emissiveIntensity = on ? 1.35 : 0.12;
    }
    if (this.apt._mats?.bulb) {
      this.apt._mats.bulb.emissiveIntensity = on ? 1.35 : 0.1;
    }
  }

  _sync(force = false) {
    const hour = timeSystem.getNormalizedDayTime() * 24;

    let phase = 'night';
    if (hour >= 6 && hour < 10) phase = 'morning';
    else if (hour >= 10 && hour < 17) phase = 'noon';
    else if (hour >= 17 && hour < 20) phase = 'sunset';

    if (force || phase !== this._lastPhase) {
      this._lastPhase = phase;
      this._drawStreet(phase);
      const bgMap = {
        morning: '#dbeafe',
        noon: '#cfd8e3',
        sunset: '#e9c7a8',
        night: '#090d1a'
      };
      this.scene.background = new THREE.Color(bgMap[phase]);
    }

    const isEveningOrNight = hour >= 18 || hour < 6.5;
    if (force || isEveningOrNight !== this._lastAutoNight) {
      this._lastAutoNight = isEveningOrNight;
      this.apt.lampOn = isEveningOrNight;
      this.applyLights(isEveningOrNight);
    }
  }

  dispose() {
    this._unsubs.forEach((u) => u && u());
    this._unsubs = [];
    this._streetGeo?.dispose();
    this._streetMat?.dispose();
    this._streetTex?.dispose();
    this.scene.remove(this.group);
  }
}
