import * as THREE from 'three';
import './ui/styles.css';

import { eventBus } from './core/EventBus.js';
import { settingsSystem, FPS_OPTIONS, normalizeFpsLimit } from './systems/SettingsSystem.js';
import { i18n } from './systems/I18nSystem.js';
import { saveSystem } from './systems/SaveSystem.js';
import { gameState } from './core/GameState.js';
import { BedroomScene } from './scenes/BedroomScene.js';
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
import { germanEconomySystem } from './systems/GermanEconomySystem.js';
import { mailboxSystem } from './systems/MailboxSystem.js';
import { closeLaptopHubModal } from './systems/LaptopHubModule.js';
import { worldMemorySystem } from './systems/WorldMemorySystem.js';
import { socialGraphSystem } from './systems/SocialGraphSystem.js';
import { lifeCompassSystem } from './systems/LifeCompassSystem.js';
import { npcLifeLoopSystem } from './systems/NPCLifeLoopSystem.js';
import { innerLifeSystem } from './systems/InnerLifeSystem.js';
import { seasonAndCalendarSystem } from './systems/SeasonAndCalendarSystem.js';
import { opportunityWindowSystem } from './systems/OpportunityWindowSystem.js';
import { dynamicEconomyPulseSystem } from './systems/DynamicEconomyPulseSystem.js';
import { careerPathSystem } from './systems/CareerPathSystem.js';
import {
  getRendererThermalConfig,
  isFullScreenUIOverlayOpen,
  shouldRenderFrame
} from './systems/SmartThermalOptimizer.js';
import { FEATURE_FLAGS } from './core/FeatureFlags.js';

export { FEATURE_FLAGS };
if (typeof globalThis !== 'undefined') {
  globalThis.__FEATURE_FLAGS__ = FEATURE_FLAGS;
}

function isMobileDevice() {
  if (typeof navigator === 'undefined') return false;
  return (
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
    (navigator.maxTouchPoints || 0) > 1
  );
}

class App {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.uiRoot = document.getElementById('ui-root');

    const thermalCfg = getRendererThermalConfig();
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: thermalCfg.antialias,
      powerPreference: thermalCfg.powerPreference
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    this.activeScene = null;
    this.activeUI = null;
    this._currentScreen = 'menu';
    this._paused = false;
    this._pauseOverlayEl = null;
    this._pauseSettings = null;

    this._fpsLimit = 60;
    this._frameIntervalMs = 1000 / 60;
    this._lastTime = performance.now();
    this._lastRenderTime = this._lastTime;
    this._rafId = null;

    this._fpsEl = null;
    this._fpsFrames = 0;
    this._fpsLastUpdate = performance.now();
  }

  async init() {
    const loaded = await settingsSystem.load();
    const s = settingsSystem.settings || loaded || {
      language: 'ar',
      graphicsQuality: 'medium',
      fpsLimit: 60,
      showFps: false
    };
    i18n.setLanguage(s.language || 'ar');
    this._applyGraphicsSettings(s);

    window.addEventListener('resize', () => this._onResize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this._stopLoop();
      } else {
        this._startLoop();
      }
    });

    this._setPaused(false);
    eventBus.on('state:loaded', () => this._setPaused(this._paused));
    eventBus.on('state:reset', () => this._setPaused(false));

    eventBus.on('settings:changed', (next) => this._applyGraphicsSettings(next));

    eventBus.on('ui:navigate', ({ screen, returnTo }) => {
      this.navigate(screen, { returnTo });
    });

    eventBus.on('ui:pause', () => {
      this._openPauseMenu();
    });

    eventBus.on('ui:resume', () => {
      this._closePauseMenu();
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
    germanEconomySystem.ensure();
    mailboxSystem.ensure();
    if (FEATURE_FLAGS.worldMemorySystem) worldMemorySystem.ensure();
    if (FEATURE_FLAGS.socialGraphSystem) socialGraphSystem.ensure();
    if (FEATURE_FLAGS.lifeCompassSystem) lifeCompassSystem.ensure();
    if (FEATURE_FLAGS.npcLifeLoopSystem) npcLifeLoopSystem.ensure();
    if (FEATURE_FLAGS.innerLifeSystem) {
      innerLifeSystem.ensure();
      innerLifeSystem.applyVisualState();
    }
    if (FEATURE_FLAGS.seasonAndCalendarSystem) seasonAndCalendarSystem.ensure();
    if (FEATURE_FLAGS.opportunityWindowSystem) opportunityWindowSystem.ensure();
    if (FEATURE_FLAGS.dynamicEconomyPulseSystem) dynamicEconomyPulseSystem.ensure();
    if (FEATURE_FLAGS.careerPathSystem) careerPathSystem.ensure();

    this.navigate('menu');
    this._startLoop();
  }

  _applyGraphicsSettings(settings) {
    const s = settings || {};
    const thermalCfg = getRendererThermalConfig(s.graphicsQuality || 'medium', s.fpsLimit);
    this.renderer.setPixelRatio(thermalCfg.pixelRatio);
    this.renderer.shadowMap.enabled = thermalCfg.shadowsEnabled;

    this._fpsLimit = Math.min(normalizeFpsLimit(s.fpsLimit), 60);
    this._frameIntervalMs = Math.max(1000 / this._fpsLimit, 16.67);

    if (s.showFps) {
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

  _stopLoop() {
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  _startLoop() {
    if (this._rafId !== null || document.hidden || this._paused) return;
    const now = performance.now();
    this._lastTime = now;
    this._lastRenderTime = now;
    this._rafId = requestAnimationFrame((t) => this._loop(t));
  }

  _clearPauseOverlay() {
    if (this._pauseSettings) {
      this._pauseSettings.destroy();
      this._pauseSettings = null;
    }
    if (this._pauseOverlayEl) {
      this._pauseOverlayEl.remove();
      this._pauseOverlayEl = null;
    }
  }

  _setPaused(paused) {
    const next = Boolean(paused);
    this._paused = next;
    if (gameState.state?.meta) {
      gameState.state.meta.paused = next;
    }
  }

  _openPauseMenu() {
    if (this._currentScreen !== 'gameplay' || !this.activeScene) {
      this.navigate('menu');
      return;
    }
    if (this._paused) return;

    this.activeScene._savePosition?.();
    autoSave.save(true, true);

    this._setPaused(true);
    document.body.classList.add('azubi-menu-open');
    closeLaptopHubModal();
    mailboxSystem.closeModal();
    this._stopLoop();
    this._renderPauseOverlay();
  }

  _closePauseMenu() {
    this._clearPauseOverlay();
    document.body.classList.remove('azubi-menu-open');
    this._setPaused(false);
    this._startLoop();
  }

  _renderPauseOverlay() {
    this._clearPauseOverlay();

    const overlay = document.createElement('div');
    overlay.id = 'pause-overlay';
    overlay.className = 'pause-overlay';
    document.body.appendChild(overlay);
    this._pauseOverlayEl = overlay;

    const activeFps = normalizeFpsLimit(settingsSystem.settings?.fpsLimit);
    const fpsButtonsHtml = FPS_OPTIONS.map(
      (v) => `<button type="button" class="fps-opt ${activeFps === v ? 'active' : ''}" data-fps="${v}">${v}</button>`
    ).join('');

    overlay.innerHTML = `
      <div class="screen overlay-bg">
        <div class="card">
          <h2 class="title">${i18n.t('hud.menu')}</h2>

          <div class="field" style="margin-top: 10px;">
            <label>${i18n.t('settings.fpsLimit')}</label>
            <div class="fps-selector" id="pause-fps-limit">${fpsButtonsHtml}</div>
          </div>

          <div class="btn-stack" style="margin-top: 14px;">
            <button type="button" class="btn btn-primary" id="pause-continue">${i18n.t('menu.continue')}</button>
            <button type="button" class="btn" id="pause-save">${i18n.t('hud.save')}</button>
            <button type="button" class="btn" id="pause-settings">${i18n.t('menu.settings')}</button>
            <button type="button" class="btn btn-danger" id="pause-main-menu">${i18n.t('menu.exit')}</button>
          </div>
        </div>
      </div>
    `;

    overlay.querySelectorAll('#pause-fps-limit [data-fps]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const fps = Number(btn.getAttribute('data-fps'));
        overlay.querySelectorAll('#pause-fps-limit [data-fps]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        await settingsSystem.update({ fpsLimit: fps });
      });
    });

    overlay.querySelector('#pause-continue').addEventListener('click', () => {
      this._closePauseMenu();
    });

    overlay.querySelector('#pause-save').addEventListener('click', async () => {
      this.activeScene?._savePosition?.();
      const slot = gameState.state.meta?.saveSlot || 1;
      await saveSystem.save(slot);
      eventBus.emit('ui:toast', i18n.t('hud.saved'));
    });

    overlay.querySelector('#pause-settings').addEventListener('click', () => {
      this._pauseSettings = new SettingsScreen(overlay, 'gameplay', {
        onClose: () => {
          this._renderPauseOverlay();
        }
      });
    });

    overlay.querySelector('#pause-main-menu').addEventListener('click', async () => {
      this.activeScene?._savePosition?.();
      await autoSave.save(true, true);
      this._clearPauseOverlay();
      this._setPaused(false);
      this.navigate('menu');
      this._startLoop();
    });
  }

  _clearActive() {
    this._clearPauseOverlay();
    document.body.classList.remove('azubi-menu-open');
    this._setPaused(false);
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

    // If paused during active gameplay and returning to gameplay, resume without resetting!
    if (screen === 'gameplay' && this._paused && this._currentScreen === 'gameplay' && this.activeScene) {
      this._closePauseMenu();
      return;
    }

    const prevScreen = this._currentScreen;
    const reuseBackdrop =
      (prevScreen === 'menu' || prevScreen === 'settings') &&
      (screen === 'menu' || screen === 'settings') &&
      this.activeScene instanceof BedroomScene;

    if (reuseBackdrop) {
      this.activeUI?.destroy?.();
      this.activeUI = null;
      this.uiRoot.innerHTML = '';
      this._currentScreen = screen;
      if (screen === 'menu') {
        this.activeUI = new MainMenu(this.uiRoot);
        this.activeUI.render();
      } else {
        this.activeUI = new SettingsScreen(this.uiRoot, options.returnTo || 'menu');
      }
      this._startLoop();
      return;
    }

    this._clearActive();
    this._currentScreen = screen;

    if (screen === 'menu') {
      this.activeScene = new BedroomScene(this.renderer);
      this.activeUI = new MainMenu(this.uiRoot);
      this.activeUI.render();
    } else if (screen === 'settings') {
      this.activeScene = new BedroomScene(this.renderer);
      this.activeUI = new SettingsScreen(this.uiRoot, options.returnTo || 'menu');
    } else if (screen === 'creation') {
      this.activeUI = new CharacterCreation(this.uiRoot);
      this.activeScene = null;
      this.activeUI.render();
    } else if (screen === 'gameplay') {
      this.activeScene = new BedroomScene(this.renderer);
      this.activeUI = new HUD(this.uiRoot);
      this.activeUI.render();
    }

    this._startLoop();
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

  _loop(now = performance.now()) {
    if (document.hidden || this._paused) {
      this._stopLoop();
      return;
    }

    this._rafId = requestAnimationFrame((t) => this._loop(t));

    if (isFullScreenUIOverlayOpen()) {
      this._lastTime = now;
      return;
    }

    const elapsedSinceRender = now - this._lastRenderTime;
    const minFrameMs = this._fpsLimit <= 30 ? 31.5 : 15.0;
    if (this._lastRenderTime > 0 && (elapsedSinceRender < minFrameMs || !shouldRenderFrame(this._lastRenderTime, now, this._fpsLimit))) {
      return;
    }
    this._lastRenderTime = now;

    const dt = Math.min((now - this._lastTime) / 1000, 0.1);
    this._lastTime = now;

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
