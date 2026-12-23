import * as THREE from 'three';
import './ui/styles.css';

import { eventBus } from './core/EventBus.js';
import { settingsSystem } from './systems/SettingsSystem.js';
import { i18n } from './systems/I18nSystem.js';
import { BedroomScene } from './scenes/BedroomScene.js';
import { CharacterPreviewScene } from './scenes/CharacterPreviewScene.js';
import { MainMenu } from './ui/MainMenu.js';
import { SettingsScreen } from './ui/SettingsScreen.js';
import { CharacterCreation } from './ui/CharacterCreation.js';
import { HUD } from './ui/HUD.js';
import { feedback } from './ui/Feedback.js';
import { polish } from './ui/Polish.js';
import { autoSave } from './ui/AutoSave.js';
import { muellTrennung } from './systems/MuellTrennungModule.js';
import { pfandModule } from './systems/PfandModule.js';
import { germanLifeModule } from './systems/GermanLifeModule.js';

class App {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.uiRoot = document.getElementById('ui-root');

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    this.activeScene = null;
    this.activeUI = null;
    this._lastTime = performance.now();
    this._rafId = null;

    this._fpsEl = null;
    this._fpsFrames = 0;
    this._fpsLastUpdate = performance.now();
  }

  async init() {
    const loaded = await settingsSystem.load();
    const s = settingsSystem.settings || loaded || { language: 'de', graphicsQuality: 'medium', showFps: false };
    i18n.setLanguage(s.language || 'de');
    this._applyGraphicsSettings(s);

    window.addEventListener('resize', () => this._onResize());

    eventBus.on('settings:changed', (s) => this._applyGraphicsSettings(s));

    eventBus.on('ui:navigate', ({ screen, returnTo }) => {
      this.navigate(screen, { returnTo });
    });

    eventBus.on('creation:appearanceChanged', (appearance) => {
      if (this.activeScene && typeof this.activeScene.updateAppearance === 'function') {
        this.activeScene.updateAppearance(appearance);
      }
    });

    feedback.start();
    polish.start();
    autoSave.start();
    muellTrennung.init();
    pfandModule.init();
    germanLifeModule.init();

    this.navigate('menu');
    this._loop();
  }

  _applyGraphicsSettings(settings) {
    const quality = settings.graphicsQuality || 'medium';
    const dpr = window.devicePixelRatio || 1;
    const maxDpr = quality === 'low' ? 1 : quality === 'high' ? Math.min(dpr, 1.75) : Math.min(dpr, 1.5);
    this.renderer.setPixelRatio(maxDpr);
    this.renderer.shadowMap.enabled = quality !== 'low';

    if (settings.showFps) {
      if (!this._fpsEl) {
        this._fpsEl = document.createElement('div');
        this._fpsEl.className = 'fps-badge';
        this._fpsEl.textContent = 'FPS: --';
        document.body.appendChild(this._fpsEl);
      }
    } else if (this._fpsEl) {
      this._fpsEl.remove();
      this._fpsEl = null;
    }
  }

  _clearActive() {
    if (this.activeUI) {
      this.activeUI.destroy();
      this.activeUI = null;
    }
    if (this.activeScene) {
      this.activeScene.dispose();
      this.activeScene = null;
    }
  }

  navigate(screen, options = {}) {
    const aliases = { game: 'gameplay', play: 'gameplay', continue: 'gameplay', newgame: 'creation' };
    screen = aliases[screen] || screen;

    if (!['menu', 'settings', 'creation', 'gameplay'].includes(screen)) {
      console.error('[App] Unknown screen:', screen);
      screen = 'menu';
    }

    this._clearActive();

    if (screen === 'menu') {
      this.activeScene = new BedroomScene(this.renderer);
      this.activeUI = new MainMenu(this.uiRoot);
      this.activeUI.render();
    } else if (screen === 'settings') {
      this.activeScene = new BedroomScene(this.renderer);
      this.activeUI = new SettingsScreen(this.uiRoot, options.returnTo || 'menu');
      this.activeUI.render();
    } else if (screen === 'creation') {
      this.activeUI = new CharacterCreation(this.uiRoot);
      this.activeScene = new CharacterPreviewScene(this.activeUI.getAppearance());
      this.activeUI.render();
    } else if (screen === 'gameplay') {
      this.activeScene = new BedroomScene(this.renderer);
      this.activeUI = new HUD(this.uiRoot);
      this.activeUI.render();
    }
  }

  _onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    if (this.activeScene) {
      this.activeScene.onResize(w, h);
    }
  }

  _isOverlayWebGLActive() {
    return Boolean(
      document.getElementById('cc-studio-root') ||
      document.querySelector(
        '.gs-root, .st-root, .wi-root, .ed-root, .vd-drive-root, .pc3d-root, .sp3d-root, .kc3d-root, .mb3d-root'
      )
    );
  }

  _loop() {
    this._rafId = requestAnimationFrame(() => this._loop());

    const now = performance.now();
    const dt = Math.min((now - this._lastTime) / 1000, 0.1);
    this._lastTime = now;

    if (document.hidden) return;

    if (this.activeScene && !this._isOverlayWebGLActive()) {
      this.activeScene.update(dt);
      polish.update(this.activeScene, dt);
      this.renderer.render(this.activeScene.scene, this.activeScene.camera);
    }

    if (this._fpsEl) {
      this._fpsFrames++;
      if (now - this._fpsLastUpdate >= 500) {
        const fps = Math.round((this._fpsFrames * 1000) / (now - this._fpsLastUpdate));
        this._fpsEl.textContent = `FPS: ${fps}`;
        this._fpsFrames = 0;
        this._fpsLastUpdate = now;
      }
    }
  }
}

const app = new App();
app.init();
