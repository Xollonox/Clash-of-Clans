import { Group, Mesh, type BufferGeometry } from 'three';
import { Random } from '../simulation/Random';
import { MeshBuilder } from './MeshBuilder';
import { MaterialFactory, PALETTE, shade } from './MaterialFactory';

export interface EnvironmentOptions {
  /** Side length of the island top surface, in world units. */
  size: number;
  /** Deterministic seed so the scenery is stable between reloads. */
  seed: number;
  mood: 'village' | 'raid';
  quality: 'low' | 'medium' | 'high';
}

/**
 * The floating island and its surroundings: grass plateau, rocky underside, cliff rim, clouds,
 * distant peaks, ruined sky bridges and drifting airships.
 *
 * All static scenery merges into two meshes (lit + unlit), so the entire environment is two draw
 * calls regardless of how much detail it contains.
 */
export class EnvironmentRenderer {
  readonly group = new Group();
  private readonly drifting: { mesh: Mesh; speed: number; radius: number; phase: number; y: number }[] = [];
  private readonly owned: BufferGeometry[] = [];
  private elapsed = 0;

  constructor(
    private readonly materials: MaterialFactory,
    options: EnvironmentOptions,
  ) {
    this.group.name = 'environment';
    this.build(options);
  }

  private build(options: EnvironmentOptions): void {
    const { size, mood, quality } = options;
    const random = new Random(options.seed);
    const solid = new MeshBuilder();
    const glow = new MeshBuilder();

    const grass = mood === 'raid' ? shade(PALETTE.grass, -0.12) : PALETTE.grass;
    const half = size / 2;

    // Grass plateau. The top face sits exactly at y = 0 so tiles line up with the grid.
    solid.taperedBox(size, 0.6, size, 1, grass, [0, -0.3, 0]);
    // Soil and rock band under the lip.
    solid.taperedBox(size * 0.99, 0.7, size * 0.99, 0.88, PALETTE.soil, [0, -0.85, 0]);
    solid.taperedBox(size * 0.86, 1.3, size * 0.86, 0.7, PALETTE.rockDark, [0, -1.85, 0]);
    // Hanging root spike.
    solid.cone(size * 0.3, size * 0.42, 7, shade(PALETTE.rockDark, -0.15), [0, -2.5 - size * 0.21, 0], [Math.PI, 0, 0]);

    // A soil lip just inside the cliff edge, which reads as a rim from above.
    const lip = 0.45;
    solid.box(size, 0.08, lip, PALETTE.soilDark, [0, 0.02, -half + lip / 2]);
    solid.box(size, 0.08, lip, PALETTE.soilDark, [0, 0.02, half - lip / 2]);
    solid.box(lip, 0.08, size, PALETTE.soilDark, [-half + lip / 2, 0.02, 0]);
    solid.box(lip, 0.08, size, PALETTE.soilDark, [half - lip / 2, 0.02, 0]);

    // Subtle grass tone variation so the ground is not a flat colour.
    const patches = quality === 'low' ? 16 : 34;
    for (let i = 0; i < patches; i++) {
      const x = random.range(-half + 2, half - 2);
      const z = random.range(-half + 2, half - 2);
      const r = random.range(0.9, 2.4);
      solid.disc(r, random.chance(0.55) ? PALETTE.grassDark : PALETTE.grassLight, [x, 0.014, z], 12);
    }

    // Cliff rocks distributed along the four square edges rather than on a circle.
    const perEdge = quality === 'low' ? 5 : 9;
    for (let edge = 0; edge < 4; edge++) {
      for (let i = 0; i < perEdge; i++) {
        const along = random.range(-half + 1.5, half - 1.5);
        const inset = half - random.range(0.2, 1.1);
        const x = edge === 0 ? along : edge === 1 ? along : edge === 2 ? -inset : inset;
        const z = edge === 0 ? -inset : edge === 1 ? inset : along;
        const r = random.range(0.45, 1.15);
        solid.rock(r, random.chance(0.5) ? PALETTE.rock : PALETTE.rockDark, [
          x,
          random.range(-0.45, -0.05),
          z,
        ], 0);
      }
    }

    // Two waterfalls spilling off opposite corners.
    for (const sign of [-1, 1]) {
      const x = sign * half * 0.62;
      const z = -half * 0.86;
      solid.box(2.2, 0.3, 1.2, PALETTE.rock, [x, -0.2, z]);
      glow.box(1.5, 6.5, 0.5, 0x9fdcf0, [x, -3.4, z - 0.4]);
      glow.disc(1.1, 0xbfeaf5, [x, -0.02, z - 0.1], 10);
    }

    // Ruined sky bridges trailing away from the island and sinking as they go.
    for (const sign of [-1, 1]) {
      const baseX = sign * (half + 2.2);
      for (let i = 0; i < 4; i++) {
        const drop = 1.1 + i * 0.9;
        const scale = 1 - i * 0.15;
        solid.box(1.5 * scale, 0.3, 1.9 * scale, PALETTE.stoneDark, [
          baseX + sign * i * 2.4,
          -drop,
          half * 0.35,
        ]);
        solid.cylinder(0.1, 0.13, 0.8, 5, PALETTE.stone, [
          baseX + sign * i * 2.4,
          -drop - 0.55,
          half * 0.35,
        ]);
      }
    }

    // Distant peaks on a wide ring, plus a low cloud shelf.
    const peaks = quality === 'low' ? 10 : 18;
    for (let i = 0; i < peaks; i++) {
      const angle = (i / peaks) * Math.PI * 2 + random.range(-0.1, 0.1);
      const distance = size * random.range(1.5, 2.2);
      const height = random.range(6, 16);
      const radius = random.range(4, 9);
      const baseY = -14;
      solid.cone(radius, height, 5, shade(PALETTE.rockDark, 0.12), [
        Math.cos(angle) * distance,
        baseY + height / 2,
        Math.sin(angle) * distance,
      ]);
      solid.cone(radius * 0.36, height * 0.3, 5, PALETTE.white, [
        Math.cos(angle) * distance,
        baseY + height - height * 0.13,
        Math.sin(angle) * distance,
      ]);
    }

    const solidGeometry = solid.build();
    if (solidGeometry) {
      this.owned.push(solidGeometry);
      const mesh = new Mesh(solidGeometry, this.materials.solid());
      mesh.receiveShadow = true;
      mesh.name = 'island';
      this.group.add(mesh);
    }
    const glowGeometry = glow.build();
    if (glowGeometry) {
      this.owned.push(glowGeometry);
      const mesh = new Mesh(glowGeometry, this.materials.glow());
      mesh.name = 'island-glow';
      this.group.add(mesh);
    }

    // Drifting clouds and airships are separate so they can move.
    const cloudCount = quality === 'low' ? 6 : quality === 'medium' ? 10 : 14;
    for (let i = 0; i < cloudCount; i++) {
      const builder = new MeshBuilder();
      const lumps = random.int(3, 6);
      for (let j = 0; j < lumps; j++) {
        builder.sphere(
          random.range(1.1, 2.4),
          j % 2 === 0 ? 0xffffff : 0xe6eef5,
          [random.range(-1.8, 1.8), random.range(-0.4, 0.4), random.range(-1.2, 1.2)],
          6,
        );
      }
      const geometry = builder.build();
      if (!geometry) continue;
      this.owned.push(geometry);
      const mesh = new Mesh(geometry, this.materials.glow());
      const radius = size * random.range(0.8, 1.7);
      const y = random.range(-9, -2.5);
      mesh.position.set(radius, y, 0);
      this.group.add(mesh);
      this.drifting.push({ mesh, speed: random.range(0.012, 0.035), radius, phase: random.range(0, Math.PI * 2), y });
    }

    if (quality !== 'low') {
      for (let i = 0; i < 2; i++) {
        const builder = new MeshBuilder();
        builder.taperedBox(2.6, 0.7, 1.1, 0.6, PALETTE.timber, [0, 0, 0]);
        builder.box(2.2, 0.12, 0.9, PALETTE.timberDark, [0, 0.35, 0]);
        builder.cylinder(0.05, 0.05, 1.4, 5, PALETTE.timberDark, [0, 1.0, 0]);
        builder.box(0.9, 0.7, 0.03, PALETTE.parchment, [0.3, 1.2, 0]);
        builder.sphere(1.0, 0xe8e2d0, [0, 1.4, 0], 7);
        const geometry = builder.build();
        if (!geometry) continue;
        this.owned.push(geometry);
        const mesh = new Mesh(geometry, this.materials.solid());
        const radius = size * (0.9 + i * 0.3);
        const y = 7 + i * 4;
        mesh.position.set(radius, y, 0);
        this.group.add(mesh);
        this.drifting.push({ mesh, speed: (i === 0 ? 0.05 : -0.038), radius, phase: i * 2.1, y });
      }
    }
  }

  update(dt: number): void {
    this.elapsed += dt;
    for (const item of this.drifting) {
      const angle = item.phase + this.elapsed * item.speed;
      item.mesh.position.set(
        Math.cos(angle) * item.radius,
        item.y + Math.sin(angle * 1.7) * 0.35,
        Math.sin(angle) * item.radius,
      );
      item.mesh.rotation.y = -angle + Math.PI / 2;
    }
  }

  dispose(): void {
    for (const geometry of this.owned) geometry.dispose();
    this.owned.length = 0;
    this.group.clear();
    this.drifting.length = 0;
  }
}
