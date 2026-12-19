import * as THREE from 'three';

export class LightingRig {
  constructor(scene) {
    this.scene = scene;

    // Ambient base light
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.35);
    this.scene.add(this.ambientLight);

    // Hemisphere light (sky vs ground bounce)
    this.hemiLight = new THREE.HemisphereLight(0xbad7ff, 0x3b3228, 0.45);
    this.hemiLight.position.set(0, 10, 0);
    this.scene.add(this.hemiLight);

    // Main directional sunlight coming through window
    this.sunLight = new THREE.DirectionalLight(0xfff4e0, 1.2);
    this.sunLight.position.set(4, 6, 3);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.near = 0.5;
    this.sunLight.shadow.camera.far = 20;
    this.sunLight.shadow.camera.left = -5;
    this.sunLight.shadow.camera.right = 5;
    this.sunLight.shadow.camera.top = 5;
    this.sunLight.shadow.camera.bottom = -5;
    this.sunLight.shadow.bias = -0.001;
    this.scene.add(this.sunLight);

    // Warm indoor desk/room lamp for evening & night
    this.lampLight = new THREE.PointLight(0xffc98b, 0.2, 10, 1.5);
    this.lampLight.position.set(0, 2.4, 0);
    this.scene.add(this.lampLight);

    this._daySky = new THREE.Color(0x87b5e8);
    this._sunsetSky = new THREE.Color(0xd97b59);
    this._nightSky = new THREE.Color(0x0b1220);
    this._currentSky = new THREE.Color();
  }

  updateByTime(normalizedTime = 0.35) {
    // normalizedTime: 0.0 = 00:00, 0.5 = 12:00, 1.0 = 24:00
    const angle = (normalizedTime - 0.25) * Math.PI * 2;
    const sunHeight = Math.sin(angle); // -1 at midnight, +1 at noon
    const sunFactor = Math.max(0, sunHeight);

    // Move sun across the sky
    this.sunLight.position.set(
      Math.cos(angle) * 6,
      Math.max(1.5, sunHeight * 7),
      3
    );

    // Intensities
    this.sunLight.intensity = 0.15 + sunFactor * 1.35;
    this.ambientLight.intensity = 0.22 + sunFactor * 0.28;
    this.hemiLight.intensity = 0.2 + sunFactor * 0.4;

    // Turn indoor lamp up at night
    this.lampLight.intensity = 0.25 + (1 - sunFactor) * 1.1;

    // Sky / background color transition
    if (sunHeight > 0.2) {
      this._currentSky.copy(this._daySky);
    } else if (sunHeight > -0.1) {
      const t = (sunHeight + 0.1) / 0.3;
      this._currentSky.lerpColors(this._sunsetSky, this._daySky, t);
    } else {
      const t = Math.max(0, (sunHeight + 0.4) / 0.3);
      this._currentSky.lerpColors(this._nightSky, this._sunsetSky, t);
    }

    this.scene.background = this._currentSky;
  }

  dispose() {
    this.scene.remove(this.ambientLight, this.hemiLight, this.sunLight, this.lampLight);
  }
}
