import * as THREE from 'three';

export class LightingRig {
  constructor(scene) {
    this.scene = scene;

    // Cool window-side hemisphere light vs warm wood bounce for natural depth
    this.hemiLight = new THREE.HemisphereLight(0xcfe4ff, 0x7b654e, 0.72);
    this.hemiLight.position.set(0, 8, -3);
    this.scene.add(this.hemiLight);

    // Main directional sunlight coming from the North window (single shadow caster)
    this.sunLight = new THREE.DirectionalLight(0xfff4df, 1.15);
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

    // Gentle warm indoor ceiling fill (no shadow map)
    this.lampLight = new THREE.PointLight(0xffd29d, 0.42, 9.5, 1.5);
    this.lampLight.position.set(0.15, 2.45, 0.35);
    this.scene.add(this.lampLight);

    this._daySky = new THREE.Color(0xc8dcf0);
    this._morningSky = new THREE.Color(0xe6d6c3);
    this._sunsetSky = new THREE.Color(0xdc9972);
    this._nightSky = new THREE.Color(0x0b1220);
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
      this._sunColorTmp.set('#ffe4b5');
      this.sunLight.intensity = 1.05;
      this.hemiLight.intensity = 0.72;
      this._currentSky.copy(this._morningSky);
    } else if (hour >= 10 && hour < 17) {
      this._sunColorTmp.set('#fff8eb');
      this.sunLight.intensity = 1.28;
      this.hemiLight.intensity = 0.76;
      this._currentSky.copy(this._daySky);
    } else if (hour >= 17 && hour < 20.5) {
      this._sunColorTmp.set('#ffae6b');
      this.sunLight.intensity = 0.85;
      this.hemiLight.intensity = 0.56;
      this._currentSky.copy(this._sunsetSky);
    } else {
      this._sunColorTmp.set('#7aa7e0');
      this.sunLight.intensity = 0.22;
      this.hemiLight.intensity = 0.30;
      this._currentSky.copy(this._nightSky);
    }
    this.sunLight.color.copy(this._sunColorTmp);

    // Gentle warm indoor fill balances white cabinets & wood floors
    this.lampLight.intensity = 0.36 + (1 - sunFactor) * 0.78;
    this.scene.background = this._currentSky;
  }

  dispose() {
    this.scene.remove(this.hemiLight, this.sunLight, this.lampLight);
  }
}
