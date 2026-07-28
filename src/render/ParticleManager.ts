import { Group, Mesh, SphereGeometry, BoxGeometry, RingGeometry, type BufferGeometry } from 'three';
import { Pool } from '../utils/pooling';
import { MaterialFactory } from './MaterialFactory';

export type ParticlePreset = 'spark' | 'blast' | 'arcane' | 'dust' | 'heal' | 'debris' | 'leaf' | 'mote';

interface Particle {
  mesh: Mesh;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  spin: number;
  startScale: number;
  endScale: number;
}

const PRESETS: Record<
  ParticlePreset,
  {
    count: [number, number];
    colour: number;
    speed: [number, number];
    life: [number, number];
    gravity: number;
    scale: [number, number];
    geometry: 'sphere' | 'box' | 'ring';
    additive: boolean;
  }
> = {
  spark: { count: [4, 7], colour: 0xffe8a8, speed: [2.2, 4.5], life: [0.16, 0.34], gravity: -4, scale: [0.09, 0], geometry: 'box', additive: true },
  blast: { count: [8, 13], colour: 0xffa444, speed: [2.6, 6], life: [0.28, 0.52], gravity: -5, scale: [0.22, 0.02], geometry: 'sphere', additive: true },
  arcane: { count: [7, 11], colour: 0xc39cff, speed: [1.6, 3.6], life: [0.32, 0.6], gravity: -0.6, scale: [0.17, 0.02], geometry: 'sphere', additive: true },
  dust: { count: [5, 9], colour: 0xbfae90, speed: [1.1, 2.6], life: [0.3, 0.6], gravity: -2.2, scale: [0.2, 0.34], geometry: 'sphere', additive: false },
  heal: { count: [5, 8], colour: 0x8ff0d4, speed: [0.7, 1.8], life: [0.4, 0.75], gravity: 1.6, scale: [0.12, 0.02], geometry: 'ring', additive: true },
  debris: { count: [7, 13], colour: 0x8b8478, speed: [2.4, 5.4], life: [0.55, 1.1], gravity: -11, scale: [0.19, 0.13], geometry: 'box', additive: false },
  leaf: { count: [3, 6], colour: 0x74b357, speed: [0.7, 1.7], life: [0.8, 1.5], gravity: -1.1, scale: [0.11, 0.08], geometry: 'box', additive: false },
  mote: { count: [2, 4], colour: 0x8fe6f2, speed: [0.4, 1.1], life: [0.7, 1.3], gravity: 0.8, scale: [0.08, 0.01], geometry: 'sphere', additive: true },
};

/**
 * Pooled particle bursts. Meshes are recycled rather than allocated per effect, and the total
 * live count is capped so a large battle cannot flood the scene.
 */
export class ParticleManager {
  readonly group = new Group();
  private readonly active: Particle[] = [];
  private readonly pools = new Map<string, Pool<Mesh>>();
  private readonly geometries = new Map<string, BufferGeometry>();
  private budget = 220;
  private intensity = 1;

  constructor(private readonly materials: MaterialFactory) {
    this.group.name = 'particles';
  }

  setQuality(particles: 'low' | 'medium' | 'high'): void {
    this.budget = particles === 'low' ? 70 : particles === 'medium' ? 180 : 340;
    this.intensity = particles === 'low' ? 0.45 : particles === 'medium' ? 0.75 : 1;
  }

  private geometryFor(kind: 'sphere' | 'box' | 'ring'): BufferGeometry {
    const existing = this.geometries.get(kind);
    if (existing) return existing;
    const created =
      kind === 'sphere'
        ? new SphereGeometry(1, 6, 4)
        : kind === 'ring'
          ? new RingGeometry(0.6, 1, 8)
          : new BoxGeometry(1, 1, 1);
    this.geometries.set(kind, created);
    return created;
  }

  private poolFor(preset: ParticlePreset): Pool<Mesh> {
    const existing = this.pools.get(preset);
    if (existing) return existing;
    const config = PRESETS[preset];
    const geometry = this.geometryFor(config.geometry);
    const material = config.additive
      ? this.materials.additive(config.colour, 0.95)
      : this.materials.flat(config.colour);
    const pool = new Pool<Mesh>(
      () => {
        const mesh = new Mesh(geometry, material);
        mesh.frustumCulled = false;
        return mesh;
      },
      (mesh) => {
        mesh.visible = false;
        this.group.remove(mesh);
      },
      6,
    );
    this.pools.set(preset, pool);
    return pool;
  }

  /** Fires a burst at a world position. Silently reduced or skipped when over budget. */
  burst(preset: ParticlePreset, x: number, y: number, z: number, scale = 1): void {
    const config = PRESETS[preset];
    if (this.active.length >= this.budget) return;
    const [minCount, maxCount] = config.count;
    const wanted = Math.max(1, Math.round((minCount + Math.random() * (maxCount - minCount)) * this.intensity));
    const room = Math.max(0, this.budget - this.active.length);
    const count = Math.min(wanted, room);
    const pool = this.poolFor(preset);

    for (let i = 0; i < count; i++) {
      const mesh = pool.acquire();
      mesh.visible = true;
      mesh.position.set(x, y, z);
      const speed = config.speed[0] + Math.random() * (config.speed[1] - config.speed[0]);
      const angle = Math.random() * Math.PI * 2;
      const upward = preset === 'heal' || preset === 'mote' ? Math.random() * 0.6 + 0.4 : Math.random() * 0.9;
      const life = config.life[0] + Math.random() * (config.life[1] - config.life[0]);
      const startScale = config.scale[0] * scale;
      mesh.scale.setScalar(startScale);
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      if (config.geometry === 'ring') mesh.rotation.set(-Math.PI / 2, 0, 0);
      this.group.add(mesh);
      this.active.push({
        mesh,
        life,
        maxLife: life,
        vx: Math.cos(angle) * speed * scale,
        vy: upward * speed * scale,
        vz: Math.sin(angle) * speed * scale,
        gravity: config.gravity,
        spin: (Math.random() - 0.5) * 8,
        startScale,
        endScale: config.scale[1] * scale,
      });
    }
  }

  update(dt: number): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const particle = this.active[i]!;
      particle.life -= dt;
      if (particle.life <= 0) {
        const preset = this.presetOf(particle.mesh);
        this.active.splice(i, 1);
        if (preset) this.poolFor(preset).release(particle.mesh);
        else {
          particle.mesh.visible = false;
          this.group.remove(particle.mesh);
        }
        continue;
      }
      particle.vy += particle.gravity * dt;
      particle.mesh.position.x += particle.vx * dt;
      particle.mesh.position.y += particle.vy * dt;
      particle.mesh.position.z += particle.vz * dt;
      if (particle.mesh.position.y < 0.02) {
        particle.mesh.position.y = 0.02;
        particle.vy *= -0.28;
        particle.vx *= 0.7;
        particle.vz *= 0.7;
      }
      particle.mesh.rotation.y += particle.spin * dt;
      const t = 1 - particle.life / particle.maxLife;
      particle.mesh.scale.setScalar(particle.startScale + (particle.endScale - particle.startScale) * t);
    }
  }

  private presetOf(mesh: Mesh): ParticlePreset | null {
    for (const [name, pool] of this.pools) {
      void pool;
      // Meshes are keyed by their material/geometry pairing; the first pool whose material
      // matches owns this mesh.
      const config = PRESETS[name as ParticlePreset];
      const material = config.additive
        ? this.materials.additive(config.colour, 0.95)
        : this.materials.flat(config.colour);
      if (mesh.material === material) return name as ParticlePreset;
    }
    return null;
  }

  clear(): void {
    for (const particle of this.active) {
      particle.mesh.visible = false;
      this.group.remove(particle.mesh);
    }
    this.active.length = 0;
  }

  get liveCount(): number {
    return this.active.length;
  }

  dispose(): void {
    this.clear();
    for (const pool of this.pools.values()) pool.drain((mesh) => this.group.remove(mesh));
    this.pools.clear();
    for (const geometry of this.geometries.values()) geometry.dispose();
    this.geometries.clear();
  }
}
