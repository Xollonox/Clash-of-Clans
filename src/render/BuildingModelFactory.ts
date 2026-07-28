import type { BufferGeometry } from 'three';
import { getBuilding, getBuildingLevel, wallStyleForLevel } from '../content/buildings';
import { MeshBuilder } from './MeshBuilder';
import { PALETTE, shade } from './MaterialFactory';

/**
 * A structure's renderable form: a static shell, an optional unlit glow shell, and an optional
 * turret that the renderer rotates to match the defence's aim.
 */
export interface BuildingModel {
  solid: BufferGeometry | null;
  glow: BufferGeometry | null;
  turretSolid: BufferGeometry | null;
  turretGlow: BufferGeometry | null;
  turretPivotY: number;
  /** Approximate visual height, used to place health bars and floating text. */
  height: number;
}

interface Assembler {
  s: MeshBuilder;
  g: MeshBuilder;
  t: MeshBuilder;
  tg: MeshBuilder;
}

const TAU = Math.PI * 2;

/**
 * Procedural low-poly building models.
 *
 * Every structure is assembled from primitives with baked vertex colours: roofs, doors, trims,
 * banners, crystals and machinery, with a visibly different silhouette at each level tier. No
 * unstyled cubes ship in this game.
 */
export class BuildingModelFactory {
  private readonly cache = new Map<string, BuildingModel>();

  get(typeId: string, level: number): BuildingModel {
    const def = getBuilding(typeId);
    const levelDef = getBuildingLevel(typeId, level);
    const tier = typeId === 'wall' ? level : levelDef.visualTier;
    const key = `${typeId}:${tier}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const a: Assembler = { s: new MeshBuilder(), g: new MeshBuilder(), t: new MeshBuilder(), tg: new MeshBuilder() };
    const built = this.assemble(a, typeId, tier, def.footprint.w, def.footprint.h);
    const model: BuildingModel = {
      solid: a.s.build(),
      glow: a.g.build(),
      turretSolid: a.t.build(),
      turretGlow: a.tg.build(),
      turretPivotY: built.turretPivotY,
      height: built.height,
    };
    this.cache.set(key, model);
    return model;
  }

  private assemble(
    a: Assembler,
    typeId: string,
    tier: number,
    w: number,
    d: number,
  ): { height: number; turretPivotY: number } {
    switch (typeId) {
      case 'citadelCore':
        return this.citadel(a, tier);
      case 'builderLodge':
        return this.builderLodge(a, tier);
      case 'clanHall':
        return this.clanHall(a, tier);
      case 'goldMine':
        return this.goldMine(a, tier);
      case 'aetherWell':
        return this.aetherWell(a, tier);
      case 'goldVault':
        return this.goldVault(a, tier);
      case 'aetherReservoir':
        return this.aetherReservoir(a, tier);
      case 'trainingHall':
        return this.trainingHall(a, tier);
      case 'armyCamp':
        return this.armyCamp(a, tier);
      case 'researchSanctum':
        return this.researchSanctum(a, tier);
      case 'spellForge':
        return this.spellForge(a, tier);
      case 'cannonTurret':
        return this.cannon(a, tier);
      case 'archerSpire':
        return this.archerSpire(a, tier);
      case 'blastMortar':
        return this.blastMortar(a, tier);
      case 'stormBallista':
        return this.stormBallista(a, tier);
      case 'arcaneTower':
        return this.arcaneTower(a, tier);
      case 'guardianBastion':
        return this.guardianBastion(a, tier);
      case 'wall':
        return this.wall(a, tier);
      case 'decoTree':
        return this.tree(a);
      case 'decoShrub':
        return this.shrub(a);
      case 'decoBanner':
        return this.banner(a);
      case 'decoLantern':
        return this.lantern(a);
      case 'decoPillar':
        return this.pillar(a);
      case 'decoFlowers':
        return this.flowers(a);
      case 'decoDummy':
        return this.dummy(a);
      default:
        if (typeId.startsWith('spring') || typeId.endsWith('Trap') || typeId.endsWith('Mine') ||
            typeId === 'airBomb' || typeId === 'seekingAirCharge' || typeId === 'bombTrap' ||
            typeId === 'heavyMine' || typeId === 'springSnare') {
          return this.trap(a, typeId);
        }
        return this.fallback(a, w, d);
    }
  }

  /* --------------------------------------------------------------------------------------- *
   * Shared pieces
   * --------------------------------------------------------------------------------------- */

  /** Stone foundation slab that every structure sits on. */
  private base(a: Assembler, w: number, d: number, colour: number = PALETTE.stoneDark, height = 0.22): void {
    // Slightly inset and darker than the structure above it, so the silhouette stays readable.
    const inset = 0.88;
    a.s.taperedBox(w * inset, height, d * inset, 0.9, shade(colour, -0.12), [0, height / 2, 0]);
    a.s.box(w * inset * 0.94, 0.05, d * inset * 0.94, colour, [0, height + 0.02, 0]);
  }

  private bannerPole(a: Assembler, x: number, z: number, height: number, cloth: number): void {
    a.s.cylinder(0.045, 0.045, height, 6, PALETTE.timberDark, [x, height / 2, z]);
    a.s.box(0.32, 0.5, 0.03, cloth, [x + 0.17, height - 0.35, z]);
    a.s.box(0.06, 0.06, 0.06, PALETTE.bronze, [x, height + 0.04, z]);
  }

  /* --------------------------------------------------------------------------------------- *
   * Core buildings
   * --------------------------------------------------------------------------------------- */

  private citadel(a: Assembler, tier: number): { height: number; turretPivotY: number } {
    const t = Math.max(1, Math.min(5, tier));
    this.base(a, 3.8, 3.8, PALETTE.stoneDark, 0.3);

    // Main keep grows a storey per Citadel level.
    const storeys = 1 + Math.floor(t / 2);
    let y = 0.3;
    const baseWidth = 2.5;
    for (let i = 0; i < storeys; i++) {
      const w = baseWidth - i * 0.35;
      const h = 0.75 + (i === 0 ? 0.15 : 0);
      const colour = i === 0 ? PALETTE.stone : t >= 2 ? PALETTE.timber : PALETTE.stoneLight;
      a.s.taperedBox(w, h, w, 0.94, colour, [0, y + h / 2, 0]);
      // Bronze trim between storeys.
      a.s.box(w + 0.12, 0.09, w + 0.12, PALETTE.bronze, [0, y + h, 0]);
      y += h;
    }

    // Doorway and windows.
    a.s.box(0.5, 0.6, 0.1, PALETTE.timberDark, [0, 0.6, baseWidth / 2 + 0.02]);
    a.g.box(0.16, 0.22, 0.06, PALETTE.crystal, [-0.55, 0.95, baseWidth / 2 + 0.02]);
    a.g.box(0.16, 0.22, 0.06, PALETTE.crystal, [0.55, 0.95, baseWidth / 2 + 0.02]);

    // Roof and the crystal core.
    const roofY = y;
    a.s.roof(1.15 - t * 0.03, 0.7, t >= 3 ? PALETTE.iron : PALETTE.clothRed, [0, roofY + 0.35, 0]);
    const coreY = roofY + 0.78 + t * 0.06;
    a.g.crystal(0.2 + t * 0.035, 0.5 + t * 0.12, PALETTE.crystal, [0, coreY, 0]);
    a.s.ring(0.3 + t * 0.03, 0.035, PALETTE.bronze, [0, coreY - 0.1, 0]);

    if (t >= 2) {
      this.bannerPole(a, -1.5, -1.5, 1.5, PALETTE.cloth);
      this.bannerPole(a, 1.5, -1.5, 1.5, PALETTE.cloth);
      a.s.box(3.9, 0.16, 0.2, PALETTE.stoneLight, [0, 0.42, 1.85]);
    }

    if (t >= 3) {
      // Corner towers with conical caps.
      for (const [x, z] of [
        [-1.45, 1.45],
        [1.45, 1.45],
        [-1.45, -1.45],
        [1.45, -1.45],
      ] as [number, number][]) {
        a.s.cylinder(0.3, 0.34, 1.5, 8, PALETTE.stone, [x, 0.3 + 0.75, z]);
        a.s.cone(0.36, 0.45, 8, PALETTE.iron, [x, 0.3 + 1.5 + 0.22, z]);
        a.g.sphere(0.08, PALETTE.crystal, [x, 0.3 + 1.5 + 0.5, z], 6);
      }
      // Rotating shard ring around the core.
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * TAU;
        a.g.crystal(0.075, 0.22, PALETTE.crystalDeep, [
          Math.cos(angle) * 0.72,
          coreY - 0.05,
          Math.sin(angle) * 0.72,
        ]);
      }
    }

    if (t >= 4) {
      // Heavy battlements plus a suspended aether orb.
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * TAU;
        a.s.box(0.22, 0.26, 0.22, PALETTE.stoneLight, [
          Math.cos(angle) * 1.75,
          0.62,
          Math.sin(angle) * 1.75,
        ]);
      }
      a.g.sphere(0.24, PALETTE.aether, [0, coreY + 0.62, 0], 8);
      a.s.ring(0.34, 0.03, PALETTE.bronzeDark, [0, coreY + 0.62, 0], [0, 0, Math.PI / 2]);
      for (const x of [-1.9, 1.9]) a.g.box(1.4, 0.03, 0.12, PALETTE.magicViolet, [x * 0.5, 0.36, 0]);
    }

    if (t >= 5) {
      // Sky-fortress silhouette: outer spires and free-floating shards.
      for (const [x, z] of [
        [-1.75, 0],
        [1.75, 0],
        [0, -1.75],
      ] as [number, number][]) {
        a.s.cylinder(0.16, 0.2, 2.1, 6, PALETTE.stoneLight, [x, 0.3 + 1.05, z]);
        a.s.cone(0.24, 0.5, 6, PALETTE.bronze, [x, 0.3 + 2.1 + 0.25, z]);
        a.g.crystal(0.1, 0.3, PALETTE.magicViolet, [x, 0.3 + 2.1 + 0.72, z]);
      }
      for (let i = 0; i < 4; i++) {
        const angle = (i / 4) * TAU + 0.4;
        a.g.crystal(0.11, 0.34, PALETTE.crystal, [
          Math.cos(angle) * 1.15,
          coreY + 1.15,
          Math.sin(angle) * 1.15,
        ]);
      }
      this.bannerPole(a, -1.5, 1.5, 1.9, PALETTE.magicViolet);
      this.bannerPole(a, 1.5, 1.5, 1.9, PALETTE.magicViolet);
    }

    return { height: coreY + (t >= 5 ? 1.7 : 0.9), turretPivotY: 0 };
  }

  private builderLodge(a: Assembler, tier: number): { height: number; turretPivotY: number } {
    this.base(a, 1.8, 1.8, PALETTE.stoneDark, 0.18);
    a.s.box(1.3, 0.75, 1.1, PALETTE.timber, [0, 0.55, 0]);
    a.s.roof(0.95, 0.5, PALETTE.clothRed, [0, 1.15, 0]);
    a.s.box(0.32, 0.42, 0.07, PALETTE.timberDark, [0, 0.4, 0.57]);
    // Scaffold and tools.
    a.s.cylinder(0.05, 0.05, 1.1, 5, PALETTE.timberLight, [0.72, 0.73, -0.55]);
    a.s.cylinder(0.05, 0.05, 1.1, 5, PALETTE.timberLight, [0.72, 0.73, 0.35]);
    a.s.box(0.12, 0.05, 1.0, PALETTE.timberLight, [0.72, 1.2, -0.1]);
    a.s.box(0.2, 0.2, 0.2, PALETTE.stone, [-0.7, 0.28, 0.6]);
    if (tier >= 2) {
      a.s.box(0.26, 0.1, 0.26, PALETTE.bronze, [0, 1.42, 0]);
      this.bannerPole(a, -0.75, -0.7, 1.1, PALETTE.bronze);
    }
    return { height: 1.5, turretPivotY: 0 };
  }

  private clanHall(a: Assembler, tier: number): { height: number; turretPivotY: number } {
    this.base(a, 2.8, 2.8, PALETTE.stoneDark, 0.24);
    a.s.taperedBox(2.2, 1.0, 1.9, 0.95, PALETTE.stone, [0, 0.74, 0]);
    a.s.box(2.35, 0.1, 2.05, PALETTE.bronze, [0, 1.26, 0]);
    a.s.roof(1.5, 0.72, PALETTE.clothPurple, [0, 1.65, 0]);
    a.s.box(0.6, 0.72, 0.1, PALETTE.timberDark, [0, 0.6, 0.97]);
    a.g.crystal(0.14, 0.4, PALETTE.magicViolet, [0, 2.2, 0]);
    this.bannerPole(a, -1.1, 1.15, 1.5, PALETTE.clothPurple);
    this.bannerPole(a, 1.1, 1.15, 1.5, PALETTE.clothPurple);
    if (tier >= 2) {
      for (const x of [-1.15, 1.15]) {
        a.s.cylinder(0.2, 0.24, 1.4, 8, PALETTE.stoneLight, [x, 0.94, -1.1]);
        a.s.cone(0.26, 0.36, 8, PALETTE.iron, [x, 1.82, -1.1]);
      }
    }
    return { height: 2.4, turretPivotY: 0 };
  }

  /* --------------------------------------------------------------------------------------- *
   * Resource buildings
   * --------------------------------------------------------------------------------------- */

  private goldMine(a: Assembler, tier: number): { height: number; turretPivotY: number } {
    this.base(a, 2.8, 2.8, PALETTE.soil, 0.2);
    // Shaft mouth.
    a.s.box(1.1, 0.12, 1.1, PALETTE.soilDark, [-0.4, 0.24, 0.3]);
    a.s.box(0.95, 0.06, 0.95, 0x2c2318, [-0.4, 0.3, 0.3]);
    // Timber headframe.
    a.s.box(0.13, 1.5, 0.13, PALETTE.timberDark, [-0.95, 0.95, -0.2]);
    a.s.box(0.13, 1.5, 0.13, PALETTE.timberDark, [0.15, 0.95, -0.2]);
    a.s.box(1.3, 0.13, 0.13, PALETTE.timber, [-0.4, 1.68, -0.2]);
    a.s.box(0.1, 1.1, 0.1, PALETTE.timber, [-0.4, 0.9, -0.2], [0, 0, 0.5]);
    // Winding wheel.
    a.s.ring(0.3, 0.05, PALETTE.iron, [-0.4, 1.68, -0.2], [0, 0, 0]);
    a.s.cylinder(0.06, 0.06, 0.12, 6, PALETTE.ironLight, [-0.4, 1.68, -0.2], [Math.PI / 2, 0, 0]);
    // Ore cart on rails.
    a.s.box(1.9, 0.05, 0.08, PALETTE.ironLight, [0.2, 0.26, 1.0]);
    a.s.box(0.5, 0.3, 0.4, PALETTE.timberDark, [0.7, 0.42, 1.0]);
    a.g.box(0.36, 0.1, 0.28, PALETTE.gold, [0.7, 0.58, 1.0]);
    // Gold pile that grows with the tier.
    const heap = 0.16 + tier * 0.05;
    a.g.rock(heap, PALETTE.gold, [0.95, 0.24 + heap * 0.5, -0.85]);
    a.s.rock(heap * 0.7, PALETTE.goldDark, [0.55, 0.24 + heap * 0.4, -1.05]);
    if (tier >= 3) {
      a.s.cylinder(0.22, 0.26, 0.5, 8, PALETTE.iron, [1.0, 0.5, 0.3]);
      a.s.cylinder(0.07, 0.07, 0.6, 6, PALETTE.ironLight, [1.0, 1.02, 0.3]);
    }
    if (tier >= 4) this.bannerPole(a, -1.15, 1.15, 1.2, PALETTE.gold);
    return { height: 1.9, turretPivotY: 0 };
  }

  private aetherWell(a: Assembler, tier: number): { height: number; turretPivotY: number } {
    this.base(a, 2.8, 2.8, PALETTE.stoneDark, 0.2);
    // Stone rim with glowing liquid.
    a.s.cylinder(0.85, 0.9, 0.42, 12, PALETTE.stone, [0, 0.41, 0]);
    a.s.ring(0.86, 0.07, PALETTE.stoneLight, [0, 0.62, 0]);
    a.g.disc(0.78, PALETTE.aether, [0, 0.6, 0], 14);
    // Pump frame.
    for (const x of [-0.72, 0.72]) a.s.box(0.12, 1.3, 0.12, PALETTE.bronzeDark, [x, 0.85, 0]);
    a.s.box(1.7, 0.14, 0.16, PALETTE.bronze, [0, 1.5, 0]);
    a.g.crystal(0.16 + tier * 0.02, 0.44 + tier * 0.06, PALETTE.crystal, [0, 1.85, 0]);
    // Aether motes rising out of the well.
    for (let i = 0; i < 3 + tier; i++) {
      const angle = (i / (3 + tier)) * TAU;
      a.g.sphere(0.05, PALETTE.crystal, [Math.cos(angle) * 0.5, 0.9 + (i % 3) * 0.22, Math.sin(angle) * 0.5], 5);
    }
    if (tier >= 3) {
      for (let i = 0; i < 4; i++) {
        const angle = (i / 4) * TAU + 0.4;
        a.s.cylinder(0.09, 0.11, 0.7, 6, PALETTE.stoneLight, [Math.cos(angle) * 1.1, 0.55, Math.sin(angle) * 1.1]);
        a.g.crystal(0.07, 0.2, PALETTE.crystalDeep, [Math.cos(angle) * 1.1, 1.03, Math.sin(angle) * 1.1]);
      }
    }
    return { height: 2.1, turretPivotY: 0 };
  }

  private goldVault(a: Assembler, tier: number): { height: number; turretPivotY: number } {
    this.base(a, 2.8, 2.8, PALETTE.stoneDark, 0.2);
    a.s.taperedBox(2.1, 0.95, 2.1, 0.96, PALETTE.stone, [0, 0.68, 0]);
    // Bronze banding.
    for (const z of [-0.6, 0, 0.6]) a.s.box(2.2, 0.11, 0.13, PALETTE.bronze, [0, 0.85, z]);
    a.s.box(0.85, 0.85, 0.1, PALETTE.bronzeDark, [0, 0.6, 1.06]);
    a.s.ring(0.22, 0.05, PALETTE.gold, [0, 0.62, 1.12], [0, 0, 0]);
    a.s.roof(1.35, 0.45, PALETTE.iron, [0, 1.38, 0]);
    // Crates and coins stacked higher with each tier.
    const stacks = Math.min(4, 1 + tier);
    for (let i = 0; i < stacks; i++) {
      const x = -0.8 + (i % 2) * 1.6;
      const z = -0.85 + Math.floor(i / 2) * 1.7;
      a.s.box(0.42, 0.34, 0.42, PALETTE.timberDark, [x, 0.37, z]);
      a.g.box(0.3, 0.08, 0.3, PALETTE.gold, [x, 0.58, z]);
    }
    return { height: 1.8, turretPivotY: 0 };
  }

  private aetherReservoir(a: Assembler, tier: number): { height: number; turretPivotY: number } {
    this.base(a, 2.8, 2.8, PALETTE.stoneDark, 0.2);
    const tanks = Math.min(4, 1 + tier);
    for (let i = 0; i < tanks; i++) {
      const angle = (i / tanks) * TAU + 0.3;
      const x = Math.cos(angle) * 0.62;
      const z = Math.sin(angle) * 0.62;
      a.s.cylinder(0.32, 0.36, 1.1, 10, PALETTE.stoneLight, [x, 0.75, z]);
      a.s.ring(0.35, 0.05, PALETTE.bronze, [x, 1.24, z]);
      a.g.cylinder(0.27, 0.3, 0.85, 10, PALETTE.aether, [x, 0.68, z]);
      a.g.crystal(0.1, 0.26, PALETTE.crystal, [x, 1.45, z]);
    }
    a.s.cylinder(0.2, 0.24, 0.5, 8, PALETTE.bronzeDark, [0, 0.45, 0]);
    if (tier >= 3) a.s.ring(1.05, 0.06, PALETTE.bronze, [0, 0.3, 0]);
    return { height: 1.8, turretPivotY: 0 };
  }

  /* --------------------------------------------------------------------------------------- *
   * Army buildings
   * --------------------------------------------------------------------------------------- */

  private trainingHall(a: Assembler, tier: number): { height: number; turretPivotY: number } {
    this.base(a, 2.8, 2.8, PALETTE.stoneDark, 0.2);
    a.s.taperedBox(2.1, 0.9, 1.7, 0.96, PALETTE.timber, [0, 0.65, -0.15]);
    a.s.box(2.25, 0.09, 1.85, PALETTE.timberDark, [0, 1.12, -0.15]);
    a.s.roof(1.45, 0.62, PALETTE.clothRed, [0, 1.45, -0.15]);
    a.s.box(0.55, 0.68, 0.1, PALETTE.timberDark, [0, 0.54, 0.72]);
    // Weapon rack and practice ring.
    a.s.box(1.3, 0.08, 0.1, PALETTE.timberLight, [0, 0.62, 1.1]);
    for (let i = 0; i < 4; i++) {
      a.s.box(0.05, 0.55, 0.05, PALETTE.ironLight, [-0.5 + i * 0.33, 0.48, 1.1]);
      a.s.box(0.13, 0.06, 0.06, PALETTE.bronze, [-0.5 + i * 0.33, 0.74, 1.1]);
    }
    a.s.disc(0.5, PALETTE.sand, [0.95, 0.22, 0.95], 10);
    if (tier >= 2) this.bannerPole(a, -1.15, 1.15, 1.35, PALETTE.clothRed);
    if (tier >= 3) {
      a.s.cylinder(0.24, 0.28, 1.2, 8, PALETTE.stone, [-1.05, 0.8, -1.0]);
      a.s.cone(0.3, 0.4, 8, PALETTE.iron, [-1.05, 1.6, -1.0]);
    }
    if (tier >= 4) a.g.crystal(0.11, 0.3, PALETTE.crystal, [0, 2.02, -0.15]);
    return { height: 2.0, turretPivotY: 0 };
  }

  private armyCamp(a: Assembler, tier: number): { height: number; turretPivotY: number } {
    // Trampled ground rather than a stone platform - it is a camp, not a building.
    a.s.disc(1.85, PALETTE.sand, [0, 0.03, 0], 16);
    const tents = Math.min(4, 2 + Math.floor(tier / 2));
    const colours: number[] = [PALETTE.cloth, PALETTE.clothGreen, PALETTE.clothRed, PALETTE.clothPurple];
    for (let i = 0; i < tents; i++) {
      const angle = (i / tents) * TAU + 0.5;
      const x = Math.cos(angle) * 1.15;
      const z = Math.sin(angle) * 1.15;
      a.s.cone(0.52, 0.85, 6, colours[i % colours.length]!, [x, 0.45, z]);
      a.s.cylinder(0.03, 0.03, 0.25, 5, PALETTE.timberDark, [x, 0.98, z]);
      a.s.box(0.16, 0.2, 0.03, PALETTE.parchment, [x, 1.0, z]);
      a.s.box(0.26, 0.3, 0.04, shade(colours[i % colours.length]!, -0.3), [x, 0.2, z + 0.5]);
    }
    // Campfire in the middle.
    a.s.rock(0.3, PALETTE.rockDark, [0, 0.1, 0], 0);
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * TAU;
      a.s.cylinder(0.04, 0.05, 0.4, 5, PALETTE.timberDark, [
        Math.cos(angle) * 0.12,
        0.24,
        Math.sin(angle) * 0.12,
      ], [Math.cos(angle) * 0.5, 0, Math.sin(angle) * 0.5]);
    }
    a.g.cone(0.16, 0.34, 6, PALETTE.ember, [0, 0.42, 0]);
    // Stacked supplies.
    a.s.box(0.32, 0.26, 0.32, PALETTE.timberDark, [-1.55, 0.16, 1.4]);
    a.s.box(0.28, 0.22, 0.28, PALETTE.timber, [1.5, 0.14, -1.45]);
    if (tier >= 4) this.bannerPole(a, 1.6, 1.6, 1.5, PALETTE.bronze);
    return { height: 1.4, turretPivotY: 0 };
  }

  private researchSanctum(a: Assembler, tier: number): { height: number; turretPivotY: number } {
    this.base(a, 2.8, 2.8, PALETTE.stoneDark, 0.22);
    a.s.cylinder(0.85, 0.95, 1.35, 10, PALETTE.stoneLight, [0, 0.9, 0]);
    a.s.ring(0.92, 0.07, PALETTE.bronze, [0, 1.55, 0]);
    a.s.sphere(0.8, PALETTE.cloth, [0, 1.72, 0], 10);
    a.s.box(0.45, 0.6, 0.1, PALETTE.timberDark, [0, 0.52, 0.93]);
    // Floating tome and motes.
    a.s.box(0.34, 0.08, 0.26, PALETTE.parchment, [0, 2.45, 0]);
    a.g.crystal(0.12, 0.32, PALETTE.magicViolet, [0, 2.75, 0]);
    for (let i = 0; i < 3 + tier; i++) {
      const angle = (i / (3 + tier)) * TAU;
      a.g.sphere(0.045, PALETTE.magicViolet, [Math.cos(angle) * 0.95, 1.4 + (i % 3) * 0.3, Math.sin(angle) * 0.95], 5);
    }
    if (tier >= 3) {
      for (let i = 0; i < 4; i++) {
        const angle = (i / 4) * TAU + 0.6;
        a.s.cylinder(0.08, 0.1, 0.9, 6, PALETTE.stone, [Math.cos(angle) * 1.15, 0.67, Math.sin(angle) * 1.15]);
        a.g.sphere(0.08, PALETTE.crystal, [Math.cos(angle) * 1.15, 1.2, Math.sin(angle) * 1.15], 6);
      }
    }
    return { height: 2.9, turretPivotY: 0 };
  }

  private spellForge(a: Assembler, tier: number): { height: number; turretPivotY: number } {
    this.base(a, 2.8, 2.8, PALETTE.stoneDark, 0.22);
    a.s.taperedBox(1.9, 0.9, 1.6, 0.94, PALETTE.stone, [0, 0.67, -0.2]);
    a.s.roof(1.35, 0.5, PALETTE.iron, [0, 1.32, -0.2]);
    // Chimney with ember glow.
    a.s.box(0.36, 0.9, 0.36, PALETTE.stoneDark, [0.62, 1.35, -0.7]);
    a.g.box(0.24, 0.12, 0.24, PALETTE.ember, [0.62, 1.84, -0.7]);
    // Cauldron.
    a.s.cylinder(0.42, 0.34, 0.42, 10, PALETTE.iron, [-0.15, 0.42, 0.95]);
    a.g.disc(0.36, PALETTE.magicViolet, [-0.15, 0.64, 0.95], 12);
    for (let i = 0; i < 3; i++) {
      a.g.sphere(0.05, PALETTE.magicViolet, [-0.15 + (i - 1) * 0.12, 0.8 + i * 0.14, 0.95], 5);
    }
    // Anvil.
    a.s.box(0.34, 0.16, 0.22, PALETTE.ironLight, [0.85, 0.32, 0.85]);
    a.s.box(0.16, 0.16, 0.16, PALETTE.iron, [0.85, 0.16, 0.85]);
    if (tier >= 2) a.g.crystal(0.12, 0.34, PALETTE.magicViolet, [0, 1.85, -0.2]);
    if (tier >= 3) {
      a.s.ring(1.15, 0.06, PALETTE.bronze, [0, 0.28, 0]);
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * TAU;
        a.g.box(0.1, 0.02, 0.1, PALETTE.magicViolet, [Math.cos(angle) * 1.15, 0.3, Math.sin(angle) * 1.15]);
      }
    }
    return { height: 2.2, turretPivotY: 0 };
  }

  /* --------------------------------------------------------------------------------------- *
   * Defences - the turret builder is rotated by the renderer to match the aim
   * --------------------------------------------------------------------------------------- */

  private cannon(a: Assembler, tier: number): { height: number; turretPivotY: number } {
    this.base(a, 2.6, 2.6, PALETTE.stoneDark, 0.24);
    a.s.cylinder(0.68, 0.82, 0.55, 10, PALETTE.stone, [0, 0.5, 0]);
    a.s.ring(0.7, 0.06, PALETTE.bronze, [0, 0.78, 0]);
    // Sandbags / rubble detail.
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * TAU + 0.7;
      a.s.rock(0.16, PALETTE.rock, [Math.cos(angle) * 1.0, 0.3, Math.sin(angle) * 1.0], 0);
    }

    const barrelLength = 0.85 + tier * 0.1;
    a.t.box(0.42, 0.3, 0.5, PALETTE.iron, [0, 0.16, -0.1]);
    a.t.cylinder(0.16, 0.2, barrelLength, 10, PALETTE.bronzeDark, [0, 0.22, barrelLength / 2], [Math.PI / 2, 0, 0]);
    a.t.ring(0.2, 0.045, PALETTE.bronze, [0, 0.22, barrelLength - 0.05], [Math.PI / 2, 0, 0]);
    if (tier >= 3) {
      a.t.box(0.55, 0.12, 0.28, PALETTE.ironLight, [0, 0.34, -0.2]);
      a.t.cylinder(0.09, 0.11, barrelLength * 0.6, 8, PALETTE.bronzeDark, [0.22, 0.34, barrelLength * 0.35], [Math.PI / 2, 0, 0]);
      a.t.cylinder(0.09, 0.11, barrelLength * 0.6, 8, PALETTE.bronzeDark, [-0.22, 0.34, barrelLength * 0.35], [Math.PI / 2, 0, 0]);
    }
    if (tier >= 4) a.tg.box(0.14, 0.1, 0.14, PALETTE.ember, [0, 0.42, -0.28]);
    return { height: 1.3, turretPivotY: 0.78 };
  }

  private archerSpire(a: Assembler, tier: number): { height: number; turretPivotY: number } {
    this.base(a, 2.4, 2.4, PALETTE.stoneDark, 0.22);
    const height = 2.0 + tier * 0.22;
    a.s.cylinder(0.42, 0.6, height, 8, PALETTE.stoneLight, [0, 0.22 + height / 2, 0]);
    // Stone rungs spiralling up the shaft.
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * TAU;
      a.s.box(0.22, 0.1, 0.22, PALETTE.stone, [
        Math.cos(angle) * 0.5,
        0.5 + i * (height / 5),
        Math.sin(angle) * 0.5,
      ]);
    }
    const topY = 0.22 + height;
    a.s.cylinder(0.62, 0.5, 0.16, 8, PALETTE.stone, [0, topY + 0.08, 0]);
    // Crenellations.
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * TAU;
      a.s.box(0.13, 0.2, 0.13, PALETTE.stoneLight, [Math.cos(angle) * 0.5, topY + 0.26, Math.sin(angle) * 0.5]);
    }

    // Rotating archer platform with a bow.
    a.t.cylinder(0.2, 0.24, 0.4, 6, PALETTE.cloth, [0, 0.2, 0]);
    a.t.sphere(0.15, PALETTE.parchment, [0, 0.48, 0], 6);
    a.t.cone(0.2, 0.26, 6, PALETTE.clothGreen, [0, 0.58, -0.02]);
    a.t.ring(0.2, 0.03, PALETTE.timberLight, [0, 0.28, 0.24], [0, Math.PI / 2, 0], 8);
    if (tier >= 3) {
      a.t.box(0.08, 0.4, 0.08, PALETTE.timberDark, [0.24, 0.3, 0]);
      a.t.box(0.08, 0.4, 0.08, PALETTE.timberDark, [-0.24, 0.3, 0]);
    }
    if (tier >= 4) a.tg.crystal(0.07, 0.2, PALETTE.crystal, [0, 0.85, 0]);
    return { height: topY + 0.9, turretPivotY: topY + 0.16 };
  }

  private blastMortar(a: Assembler, tier: number): { height: number; turretPivotY: number } {
    this.base(a, 2.7, 2.7, PALETTE.stoneDark, 0.26);
    a.s.cylinder(0.9, 1.0, 0.5, 12, PALETTE.stone, [0, 0.5, 0]);
    a.s.ring(0.92, 0.08, PALETTE.bronzeDark, [0, 0.74, 0]);
    // Shell rack.
    for (let i = 0; i < 3; i++) {
      a.s.sphere(0.13, PALETTE.iron, [-1.0 + i * 0.28, 0.35, 1.0], 6);
    }
    a.s.box(0.95, 0.1, 0.3, PALETTE.timberDark, [-0.72, 0.28, 1.0]);

    // Wide short barrel pointing up.
    a.t.cylinder(0.34, 0.4, 0.75, 12, PALETTE.iron, [0, 0.42, 0.1], [0.55, 0, 0]);
    a.t.ring(0.34, 0.06, PALETTE.bronze, [0, 0.72, 0.28], [0.55 + Math.PI / 2, 0, 0]);
    a.t.box(0.7, 0.16, 0.5, PALETTE.ironLight, [0, 0.14, -0.12]);
    if (tier >= 2) {
      a.t.box(0.12, 0.3, 0.12, PALETTE.bronzeDark, [0.4, 0.28, -0.1]);
      a.t.box(0.12, 0.3, 0.12, PALETTE.bronzeDark, [-0.4, 0.28, -0.1]);
    }
    if (tier >= 3) a.tg.disc(0.24, PALETTE.ember, [0, 0.78, 0.34], 10);
    return { height: 1.6, turretPivotY: 0.74 };
  }

  private stormBallista(a: Assembler, tier: number): { height: number; turretPivotY: number } {
    this.base(a, 2.7, 2.7, PALETTE.stoneDark, 0.24);
    a.s.box(1.5, 0.6, 1.5, PALETTE.stone, [0, 0.52, 0]);
    a.s.box(1.62, 0.09, 1.62, PALETTE.bronze, [0, 0.84, 0]);
    for (const [x, z] of [
      [-0.9, -0.9],
      [0.9, -0.9],
      [-0.9, 0.9],
      [0.9, 0.9],
    ] as [number, number][]) {
      a.s.cylinder(0.11, 0.13, 0.6, 6, PALETTE.iron, [x, 0.54, z]);
      a.g.sphere(0.07, PALETTE.crystal, [x, 0.9, z], 6);
    }

    // Rotating lightning tether.
    a.t.box(0.5, 0.3, 0.7, PALETTE.ironLight, [0, 0.2, 0]);
    a.t.cylinder(0.09, 0.11, 1.5, 8, PALETTE.iron, [0, 0.5, 0.35], [1.15, 0, 0]);
    a.t.box(1.5, 0.09, 0.12, PALETTE.timberDark, [0, 0.62, 0.1], [0, 0, 0.25]);
    a.t.box(1.5, 0.09, 0.12, PALETTE.timberDark, [0, 0.62, 0.1], [0, 0, -0.25]);
    a.tg.crystal(0.14, 0.4, PALETTE.crystal, [0, 1.1, 0.62]);
    if (tier >= 2) {
      a.t.ring(0.32, 0.05, PALETTE.bronze, [0, 0.72, 0.3], [1.15 + Math.PI / 2, 0, 0]);
      a.tg.sphere(0.09, PALETTE.aether, [0, 0.4, -0.28], 6);
    }
    return { height: 1.9, turretPivotY: 0.84 };
  }

  private arcaneTower(a: Assembler, tier: number): { height: number; turretPivotY: number } {
    this.base(a, 2.5, 2.5, PALETTE.stoneDark, 0.24);
    const height = 1.5 + tier * 0.12;
    a.s.cylinder(0.5, 0.68, height, 10, PALETTE.stoneLight, [0, 0.24 + height / 2, 0]);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * TAU;
      a.g.box(0.08, 0.35, 0.03, PALETTE.magicViolet, [
        Math.cos(angle) * 0.53,
        0.24 + height * 0.55,
        Math.sin(angle) * 0.53,
      ], [0, -angle, 0]);
    }
    const topY = 0.24 + height;
    a.s.cylinder(0.72, 0.55, 0.2, 10, PALETTE.stone, [0, topY + 0.1, 0]);

    // Rotating rune ring and floating focus.
    a.t.ring(0.52, 0.06, PALETTE.bronze, [0, 0.3, 0]);
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * TAU;
      a.tg.crystal(0.1, 0.28, PALETTE.magicViolet, [Math.cos(angle) * 0.52, 0.3, Math.sin(angle) * 0.52]);
    }
    a.tg.sphere(0.19, PALETTE.magicViolet, [0, 0.52, 0], 8);
    if (tier >= 2) {
      a.t.ring(0.34, 0.04, PALETTE.bronzeDark, [0, 0.52, 0], [0, 0, Math.PI / 2]);
    }
    return { height: topY + 0.9, turretPivotY: topY + 0.2 };
  }

  private guardianBastion(a: Assembler, tier: number): { height: number; turretPivotY: number } {
    this.base(a, 2.8, 2.8, PALETTE.stoneDark, 0.3);
    a.s.taperedBox(2.0, 0.85, 2.0, 0.88, PALETTE.iron, [0, 0.72, 0]);
    a.s.box(2.15, 0.1, 2.15, PALETTE.bronzeDark, [0, 1.18, 0]);
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * TAU;
      a.s.box(0.2, 0.24, 0.2, PALETTE.ironLight, [Math.cos(angle) * 0.85, 1.33, Math.sin(angle) * 0.85]);
    }
    a.g.box(1.2, 0.05, 0.14, PALETTE.crystal, [0, 0.35, 1.0]);

    // Rotating shield-and-gun assembly.
    a.t.cylinder(0.42, 0.5, 0.4, 8, PALETTE.iron, [0, 0.2, 0]);
    a.t.box(1.05, 0.75, 0.16, PALETTE.ironLight, [0, 0.5, 0.42]);
    a.t.box(1.05, 0.09, 0.2, PALETTE.bronze, [0, 0.88, 0.42]);
    a.tg.box(0.3, 0.3, 0.06, PALETTE.crystal, [0, 0.5, 0.52]);
    a.t.cylinder(0.14, 0.16, 0.8, 8, PALETTE.bronzeDark, [0.3, 0.34, 0.5], [Math.PI / 2, 0, 0]);
    a.t.cylinder(0.14, 0.16, 0.8, 8, PALETTE.bronzeDark, [-0.3, 0.34, 0.5], [Math.PI / 2, 0, 0]);
    if (tier >= 2) {
      a.tg.crystal(0.12, 0.32, PALETTE.crystal, [0, 1.05, 0]);
      a.t.ring(0.5, 0.05, PALETTE.bronze, [0, 0.06, 0]);
    }
    return { height: 2.1, turretPivotY: 1.28 };
  }

  /* --------------------------------------------------------------------------------------- *
   * Walls, traps and decorations
   * --------------------------------------------------------------------------------------- */

  private wall(a: Assembler, level: number): { height: number; turretPivotY: number } {
    const style = wallStyleForLevel(level);
    if (style === 'wood') {
      a.s.box(0.98, 0.2, 0.98, PALETTE.soilDark, [0, 0.1, 0]);
      for (let i = 0; i < 3; i++) {
        a.s.cylinder(0.13, 0.15, 0.85, 6, i % 2 === 0 ? PALETTE.timber : PALETTE.timberDark, [
          -0.3 + i * 0.3,
          0.6,
          0,
        ]);
        a.s.cone(0.13, 0.16, 6, PALETTE.timberLight, [-0.3 + i * 0.3, 1.08, 0]);
      }
      a.s.box(0.95, 0.09, 0.12, PALETTE.timberDark, [0, 0.78, 0]);
      return { height: 1.15, turretPivotY: 0 };
    }
    if (style === 'reinforced') {
      a.s.taperedBox(0.98, 0.95, 0.98, 0.9, PALETTE.stone, [0, 0.47, 0]);
      a.s.box(1.0, 0.12, 1.0, PALETTE.stoneLight, [0, 0.98, 0]);
      a.s.box(0.28, 0.2, 1.02, PALETTE.ironLight, [0, 0.62, 0]);
      a.s.box(1.02, 0.2, 0.28, PALETTE.ironLight, [0, 0.62, 0]);
      // Battlement notches.
      a.s.box(0.28, 0.18, 0.28, PALETTE.stoneLight, [-0.3, 1.12, -0.3]);
      a.s.box(0.28, 0.18, 0.28, PALETTE.stoneLight, [0.3, 1.12, 0.3]);
      return { height: 1.3, turretPivotY: 0 };
    }
    a.s.taperedBox(0.98, 1.05, 0.98, 0.9, PALETTE.stoneLight, [0, 0.52, 0]);
    a.s.box(1.02, 0.13, 1.02, PALETTE.stone, [0, 1.08, 0]);
    a.g.box(0.72, 0.06, 0.1, PALETTE.magicViolet, [0, 0.68, 0.46]);
    a.g.box(0.72, 0.06, 0.1, PALETTE.magicViolet, [0, 0.68, -0.46]);
    a.g.box(0.1, 0.06, 0.72, PALETTE.magicViolet, [0.46, 0.68, 0]);
    a.g.box(0.1, 0.06, 0.72, PALETTE.magicViolet, [-0.46, 0.68, 0]);
    a.g.crystal(0.08, 0.2, PALETTE.crystal, [0, 1.28, 0]);
    return { height: 1.45, turretPivotY: 0 };
  }

  private trap(a: Assembler, typeId: string): { height: number; turretPivotY: number } {
    // Traps are visually understated at home and hidden entirely from attackers.
    a.s.disc(0.42, PALETTE.soilDark, [0, 0.03, 0], 10);
    a.s.ring(0.34, 0.05, PALETTE.ironLight, [0, 0.05, 0]);
    const accent =
      typeId === 'springSnare'
        ? PALETTE.bronze
        : typeId === 'bombTrap'
          ? PALETTE.ember
          : typeId === 'heavyMine'
            ? PALETTE.clothRed
            : typeId === 'airBomb'
              ? PALETTE.crystal
              : PALETTE.magicViolet;
    a.s.cylinder(0.18, 0.22, 0.14, 8, PALETTE.iron, [0, 0.1, 0]);
    a.g.disc(0.13, accent, [0, 0.18, 0], 8);
    if (typeId === 'springSnare') {
      for (let i = 0; i < 3; i++) a.s.ring(0.13 + i * 0.03, 0.02, PALETTE.bronzeDark, [0, 0.12 + i * 0.03, 0]);
    }
    if (typeId === 'seekingAirCharge' || typeId === 'airBomb') {
      a.s.cone(0.1, 0.2, 6, PALETTE.ironLight, [0, 0.26, 0]);
      a.g.sphere(0.05, accent, [0, 0.38, 0], 5);
    }
    return { height: 0.45, turretPivotY: 0 };
  }

  private tree(a: Assembler): { height: number; turretPivotY: number } {
    a.s.cylinder(0.1, 0.15, 0.75, 6, PALETTE.timberDark, [0, 0.37, 0]);
    a.s.cone(0.52, 0.85, 7, PALETTE.grassDark, [0, 0.95, 0]);
    a.s.cone(0.4, 0.7, 7, PALETTE.grass, [0, 1.4, 0]);
    a.s.cone(0.26, 0.5, 7, PALETTE.grassLight, [0, 1.8, 0]);
    return { height: 2.1, turretPivotY: 0 };
  }

  private shrub(a: Assembler): { height: number; turretPivotY: number } {
    a.s.sphere(0.3, PALETTE.grassDark, [0, 0.24, 0], 7);
    a.s.sphere(0.22, PALETTE.grass, [0.18, 0.34, 0.1], 7);
    a.s.sphere(0.18, PALETTE.grassLight, [-0.16, 0.3, -0.12], 7);
    return { height: 0.6, turretPivotY: 0 };
  }

  private banner(a: Assembler): { height: number; turretPivotY: number } {
    a.s.disc(0.3, PALETTE.stone, [0, 0.03, 0], 8);
    this.bannerPole(a, 0, 0, 1.6, PALETTE.cloth);
    return { height: 1.8, turretPivotY: 0 };
  }

  private lantern(a: Assembler): { height: number; turretPivotY: number } {
    a.s.box(0.3, 0.16, 0.3, PALETTE.stoneDark, [0, 0.08, 0]);
    a.s.cylinder(0.09, 0.11, 0.75, 6, PALETTE.stone, [0, 0.5, 0]);
    a.s.box(0.26, 0.28, 0.26, PALETTE.stoneLight, [0, 1.0, 0]);
    a.g.box(0.18, 0.2, 0.18, PALETTE.gold, [0, 1.0, 0]);
    a.s.roof(0.24, 0.18, PALETTE.bronze, [0, 1.22, 0]);
    return { height: 1.4, turretPivotY: 0 };
  }

  private pillar(a: Assembler): { height: number; turretPivotY: number } {
    a.s.box(0.6, 0.14, 0.6, PALETTE.stoneDark, [0, 0.07, 0]);
    a.s.cylinder(0.19, 0.23, 1.1, 8, PALETTE.stoneLight, [0, 0.65, 0], [0.06, 0, 0.05]);
    a.s.cylinder(0.17, 0.19, 0.35, 8, PALETTE.stone, [0.08, 1.35, 0.05], [0.22, 0, 0.14]);
    a.s.rock(0.16, PALETTE.rock, [0.42, 0.18, -0.3], 0);
    return { height: 1.6, turretPivotY: 0 };
  }

  private flowers(a: Assembler): { height: number; turretPivotY: number } {
    a.s.disc(0.42, PALETTE.grassDark, [0, 0.02, 0], 10);
    const spots: [number, number][] = [
      [0, 0],
      [0.2, 0.15],
      [-0.18, 0.2],
      [0.14, -0.2],
      [-0.22, -0.14],
    ];
    for (const [x, z] of spots) {
      a.s.cylinder(0.015, 0.02, 0.18, 4, PALETTE.grass, [x, 0.11, z]);
      a.g.sphere(0.06, PALETTE.ember, [x, 0.22, z], 5);
    }
    return { height: 0.35, turretPivotY: 0 };
  }

  private dummy(a: Assembler): { height: number; turretPivotY: number } {
    a.s.disc(0.32, PALETTE.sand, [0, 0.02, 0], 8);
    a.s.cylinder(0.07, 0.09, 0.9, 6, PALETTE.timberDark, [0, 0.45, 0]);
    a.s.box(0.62, 0.08, 0.08, PALETTE.timber, [0, 0.72, 0]);
    a.s.sphere(0.18, PALETTE.parchment, [0, 0.98, 0], 7);
    a.s.box(0.3, 0.34, 0.22, PALETTE.sand, [0, 0.68, 0]);
    return { height: 1.2, turretPivotY: 0 };
  }

  private fallback(a: Assembler, w: number, d: number): { height: number; turretPivotY: number } {
    // Deliberately still styled - a stone plinth with a marker crystal, never a bare cube.
    this.base(a, w * 0.9, d * 0.9, PALETTE.stoneDark, 0.2);
    a.s.taperedBox(w * 0.6, 0.6, d * 0.6, 0.9, PALETTE.stone, [0, 0.5, 0]);
    a.g.crystal(0.14, 0.4, PALETTE.crystal, [0, 1.05, 0]);
    return { height: 1.4, turretPivotY: 0 };
  }

  dispose(): void {
    for (const model of this.cache.values()) {
      model.solid?.dispose();
      model.glow?.dispose();
      model.turretSolid?.dispose();
      model.turretGlow?.dispose();
    }
    this.cache.clear();
  }
}
