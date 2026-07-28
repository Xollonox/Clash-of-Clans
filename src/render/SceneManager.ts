import { AmbientLight, Color, DirectionalLight, Fog, HemisphereLight, Scene } from 'three';

export type Quality = 'low' | 'medium' | 'high';

const SKY_VILLAGE = 0x9fd4ef;
const SKY_RAID = 0x6f8fb5;

/**
 * Scene, sky and lighting rig.
 *
 * Soft directional sunlight with a hemisphere fill for the village; a cooler, more contrasted
 * set-up for raids so the two contexts read differently at a glance.
 */
export class SceneManager {
  readonly scene = new Scene();
  private readonly sun: DirectionalLight;
  private readonly hemi: HemisphereLight;
  private readonly ambient: AmbientLight;
  private mood: 'village' | 'raid' = 'village';

  constructor() {
    this.scene.background = new Color(SKY_VILLAGE);
    this.scene.fog = new Fog(SKY_VILLAGE, 70, 190);

    this.sun = new DirectionalLight(0xfff2dd, 2.1);
    this.sun.position.set(26, 44, 18);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 140;
    this.sun.shadow.camera.left = -34;
    this.sun.shadow.camera.right = 34;
    this.sun.shadow.camera.top = 34;
    this.sun.shadow.camera.bottom = -34;
    this.sun.shadow.bias = -0.0012;
    this.sun.shadow.normalBias = 0.035;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.hemi = new HemisphereLight(0xd8f0ff, 0x4a5a3a, 1.15);
    this.scene.add(this.hemi);

    this.ambient = new AmbientLight(0xffffff, 0.35);
    this.scene.add(this.ambient);
  }

  setMood(mood: 'village' | 'raid'): void {
    if (this.mood === mood) return;
    this.mood = mood;
    const sky = mood === 'raid' ? SKY_RAID : SKY_VILLAGE;
    (this.scene.background as Color).setHex(sky);
    if (this.scene.fog instanceof Fog) {
      this.scene.fog.color.setHex(sky);
      this.scene.fog.near = mood === 'raid' ? 60 : 70;
      this.scene.fog.far = mood === 'raid' ? 170 : 190;
    }
    if (mood === 'raid') {
      this.sun.color.setHex(0xffe6c8);
      this.sun.intensity = 2.3;
      this.sun.position.set(-24, 40, 22);
      this.hemi.intensity = 0.9;
      this.ambient.intensity = 0.28;
    } else {
      this.sun.color.setHex(0xfff2dd);
      this.sun.intensity = 2.1;
      this.sun.position.set(26, 44, 18);
      this.hemi.intensity = 1.15;
      this.ambient.intensity = 0.35;
    }
  }

  /** Keeps the shadow frustum centred on what the player is looking at. */
  followTarget(x: number, z: number): void {
    this.sun.target.position.set(x, 0, z);
    const offset = this.mood === 'raid' ? { x: -24, z: 22 } : { x: 26, z: 18 };
    this.sun.position.set(x + offset.x, 44, z + offset.z);
    this.sun.target.updateMatrixWorld();
  }

  applyQuality(quality: Quality, shadows: 'off' | 'low' | 'high'): void {
    const enabled = shadows !== 'off' && quality !== 'low';
    this.sun.castShadow = enabled;
    if (enabled) {
      const size = shadows === 'high' && quality === 'high' ? 2048 : 1024;
      if (this.sun.shadow.mapSize.x !== size) {
        this.sun.shadow.mapSize.set(size, size);
        this.sun.shadow.map?.dispose();
        this.sun.shadow.map = null;
      }
    }
    this.ambient.intensity = enabled ? (this.mood === 'raid' ? 0.28 : 0.35) : 0.55;
  }

  dispose(): void {
    this.sun.shadow.map?.dispose();
    this.scene.clear();
  }
}
