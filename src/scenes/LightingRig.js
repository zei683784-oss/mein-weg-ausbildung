import * as THREE from 'three';

export class LightingRig {
  constructor(scene) {
    this.scene = scene;

    // Crisp neutral daylight hemisphere + clean floor bounce so walls/tiles stay true white
    this.hemiLight = new THREE.HemisphereLight('#f8faff', '#dde2e8', 1.06);
    this.hemiLight.position.set(0, 8, -3);
    this.scene.add(this.hemiLight);

    // Balanced ambient fill so indoor shadows never crush to pure #000000
    this.ambientLight = new THREE.AmbientLight('#f8faff', 0.4);
    this.scene.add(this.ambientLight);

    // Main directional sunlight coming from the North window (single shadow caster)
    this.sunLight = new THREE.DirectionalLight('#ffffff', 1.0);
    this.sunLight.position.set(1.4, 4.2, -5.0);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.near = 0.5;
    this.sunLight.shadow.camera.far = 16;
    this.sunLight.shadow.camera.left = -4.5;
    this.sunLight.shadow.camera.right = 4.5;
    this.sunLight.shadow.camera.top = 4.5;
    this.sunLight.shadow.camera.bottom = -4.5;
    this.sunLight.shadow.bias = -0.0009;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    // Neutral-soft indoor ceiling fill (no shadow map)
    this.lampLight = new THREE.PointLight('#f5f7fb', 0.4, 9.5, 1.5);
    this.lampLight.position.set(0.15, 2.45, 0.35);
    this.scene.add(this.lampLight);

    this._daySky = new THREE.Color('#dce8f5');
    this._morningSky = new THREE.Color('#ebeef2');
    this._sunsetSky = new THREE.Color('#e5b99d');
    this._nightSky = new THREE.Color('#1a2438');
    this._currentSky = new THREE.Color();
    this._sunColorTmp = new THREE.Color();
  }

  updateByTime(normalizedTime = 0.35) {
    const hour = normalizedTime * 24;
    const angle = (normalizedTime - 0.25) * Math.PI * 2;
    const sunHeight = Math.sin(angle);
    const sunFactor = Math.max(0, sunHeight);

    this.sunLight.position.set(
      Math.cos(angle) * 3.8,
      Math.max(2.2, 2.0 + sunFactor * 3.4),
      -4.6
    );

    if (hour >= 6 && hour < 10) {
      this._sunColorTmp.set('#fbfaf7');
      this.sunLight.intensity = 0.96;
      this.hemiLight.color.set('#f8faff');
      this.hemiLight.groundColor.set('#dde2e8');
      this.hemiLight.intensity = 1.06;
      this.ambientLight.intensity = 0.4;
      this.lampLight.color.set('#f6f8fc');
      this._currentSky.copy(this._morningSky);
    } else if (hour >= 10 && hour < 17) {
      this._sunColorTmp.set('#ffffff');
      this.sunLight.intensity = 1.04;
      this.hemiLight.color.set('#ffffff');
      this.hemiLight.groundColor.set('#dde2e8');
      this.hemiLight.intensity = 1.1;
      this.ambientLight.intensity = 0.42;
      this.lampLight.color.set('#f8faff');
      this._currentSky.copy(this._daySky);
    } else if (hour >= 17 && hour < 20.5) {
      this._sunColorTmp.set('#ffd2a6');
      this.sunLight.intensity = 0.82;
      this.hemiLight.color.set('#fff3e4');
      this.hemiLight.groundColor.set('#cfc5ba');
      this.hemiLight.intensity = 0.98;
      this.ambientLight.intensity = 0.38;
      this.lampLight.color.set('#ffdfb8');
      this._currentSky.copy(this._sunsetSky);
    } else {
      this._sunColorTmp.set('#93b4e0');
      this.sunLight.intensity = 0.34;
      this.hemiLight.color.set('#dce6f5');
      this.hemiLight.groundColor.set('#b8bec7');
      this.hemiLight.intensity = 0.92;
      this.ambientLight.intensity = 0.38;
      this.lampLight.color.set('#ffe0b8');
      this._currentSky.copy(this._nightSky);
    }
    this.sunLight.color.copy(this._sunColorTmp);

    // Subtle fill balances furniture & floors without bleaching walls
    this.lampLight.intensity = 0.32 + (1 - sunFactor) * 0.46;
    this.scene.background = this._currentSky;
  }

  dispose() {
    this.scene.remove(this.hemiLight, this.ambientLight, this.sunLight, this.lampLight);
  }
}
