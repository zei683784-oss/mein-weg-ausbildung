import * as THREE from 'three';
import { eventBus } from './EventBus.js';

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    this.activeScene = null;
    this.isRunning = false;
    this._rafId = null;
    this._lastTime = 0;

    // FPS tracking
    this._fpsEl = document.getElementById('fps-counter');
    this._fpsFrames = 0;
    this._fpsTimer = 0;
    this._showFps = false;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false
    });

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this._quality = 'medium';
    this._applyQuality(this._quality);
    this._resize();

    window.addEventListener('resize', () => this._resize());
    eventBus.on('settings:changed', (settings) => this._onSettingsChanged(settings));
  }

  _onSettingsChanged(settings) {
    if (!settings) return;
    if (settings.graphicsQuality && settings.graphicsQuality !== this._quality) {
      this._applyQuality(settings.graphicsQuality);
    }
    if (typeof settings.showFps === 'boolean') {
      this._showFps = settings.showFps;
      if (this._fpsEl) {
        this._fpsEl.classList.toggle('hidden', !this._showFps);
      }
    }
  }

  _applyQuality(quality) {
    this._quality = quality;
    const dpr = window.devicePixelRatio || 1;

    if (quality === 'low') {
      this.renderer.setPixelRatio(Math.min(dpr, 1));
      this.renderer.shadowMap.enabled = false;
    } else if (quality === 'high') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.25));
      this.renderer.shadowMap.enabled = true;
    } else {
      // medium
      this.renderer.setPixelRatio(Math.min(dpr, 1.25));
      this.renderer.shadowMap.enabled = true;
    }
    this._resize();
  }

  _resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setSize(width, height, false);
    if (this.activeScene && typeof this.activeScene.onResize === 'function') {
      this.activeScene.onResize(width, height);
    }
  }

  setScene(sceneController) {
    if (this.activeScene && typeof this.activeScene.dispose === 'function') {
      this.activeScene.dispose();
    }
    this.activeScene = sceneController;
    if (this.activeScene && typeof this.activeScene.onResize === 'function') {
      this.activeScene.onResize(window.innerWidth, window.innerHeight);
    }
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this._lastTime = performance.now();
    this._loop(this._lastTime);
  }

  stop() {
    this.isRunning = false;
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  _loop(now) {
    if (!this.isRunning) return;
    this._rafId = requestAnimationFrame((t) => this._loop(t));

    if (document.hidden) return;
    if (now - this._lastTime < 16.67) return;

    const dt = Math.min((now - this._lastTime) / 1000, 0.1);
    this._lastTime = now;

    if (this.activeScene) {
      if (typeof this.activeScene.update === 'function') {
        this.activeScene.update(dt);
      }
      if (this.activeScene.scene && this.activeScene.camera) {
        this.renderer.render(this.activeScene.scene, this.activeScene.camera);
      }
    }

    if (this._showFps && this._fpsEl) {
      this._fpsFrames++;
      this._fpsTimer += dt;
      if (this._fpsTimer >= 0.5) {
        const fps = Math.round(this._fpsFrames / this._fpsTimer);
        this._fpsEl.textContent = `${fps} FPS`;
        this._fpsFrames = 0;
        this._fpsTimer = 0;
      }
    }
  }
}
