import { AdditiveBlending, DoubleSide, Material, MeshBasicMaterial, MeshLambertMaterial } from 'three';

/**
 * The Clanforge palette. Warm stone and painted timber for structures, bronze trim, and a
 * magic accent colour per faction. Kept in one place so every model stays visually coherent.
 */
export const PALETTE = {
  grass: 0x5f9e4a,
  grassDark: 0x4a8039,
  grassLight: 0x7cb85f,
  soil: 0x6b5236,
  soilDark: 0x4e3c28,
  rock: 0x7d7a72,
  rockDark: 0x5c5a55,
  sand: 0xc9b78d,
  stone: 0x9a978c,
  stoneDark: 0x736f66,
  stoneLight: 0xb8b4a6,
  timber: 0xa9743c,
  timberDark: 0x7c5228,
  timberLight: 0xc9924f,
  bronze: 0xc9913f,
  bronzeDark: 0x8f6524,
  iron: 0x4c525a,
  ironLight: 0x6d747d,
  cloth: 0x3f6fb0,
  clothRed: 0xb0483c,
  clothGreen: 0x2f8f7a,
  clothPurple: 0x6b46b0,
  parchment: 0xe3d6b0,
  crystal: 0x59e0ea,
  crystalDeep: 0x2b8fa8,
  magicViolet: 0xb98bff,
  ember: 0xff8a2a,
  gold: 0xf0c650,
  goldDark: 0xb08830,
  aether: 0x59e0ea,
  white: 0xf2efe6,
  shadow: 0x1b2430,
  enemyCloth: 0x8a4a4a,
  enemyTrim: 0x6a6a72,
} as const;

/**
 * Shared materials. Only a handful exist for the whole game: geometry carries its colour in a
 * vertex attribute, so one lit material draws every structure and troop.
 */
export class MaterialFactory {
  private readonly cache = new Map<string, Material>();

  /** Lit, flat-shaded material for all solid geometry. */
  solid(): MeshLambertMaterial {
    return this.get('solid', () => new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  }

  /** Unlit material for crystals, runes and other self-lit details. */
  glow(): MeshBasicMaterial {
    return this.get('glow', () => new MeshBasicMaterial({ vertexColors: true }));
  }

  /** Semi-transparent version of the solid material, used by the placement ghost. */
  ghost(): MeshLambertMaterial {
    return this.get(
      'ghost',
      () =>
        new MeshLambertMaterial({
          vertexColors: true,
          flatShading: true,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        }),
    );
  }

  /** Flat coloured overlay for footprint tints, deployment rings and selection markers. */
  overlay(colour: number, opacity = 0.4): MeshBasicMaterial {
    return this.get(
      `overlay:${colour.toString(16)}:${opacity}`,
      () =>
        new MeshBasicMaterial({
          color: colour,
          transparent: true,
          opacity,
          depthWrite: false,
          side: DoubleSide,
        }),
    );
  }

  /** Additive material for particles and magical flashes. */
  additive(colour: number, opacity = 0.9): MeshBasicMaterial {
    return this.get(
      `additive:${colour.toString(16)}:${opacity}`,
      () =>
        new MeshBasicMaterial({
          color: colour,
          transparent: true,
          opacity,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
    );
  }

  flat(colour: number): MeshBasicMaterial {
    return this.get(`flat:${colour.toString(16)}`, () => new MeshBasicMaterial({ color: colour }));
  }

  private get<T extends Material>(key: string, create: () => T): T {
    const existing = this.cache.get(key);
    if (existing) return existing as T;
    const created = create();
    this.cache.set(key, created);
    return created;
  }

  dispose(): void {
    for (const material of this.cache.values()) material.dispose();
    this.cache.clear();
  }
}

/** Nudges a colour towards white or black; used for level tiers and enemy recolouring. */
export function shade(colour: number, amount: number): number {
  const r = (colour >> 16) & 0xff;
  const g = (colour >> 8) & 0xff;
  const b = colour & 0xff;
  const mix = (channel: number): number => {
    const target = amount > 0 ? 255 : 0;
    const t = Math.abs(amount);
    return Math.round(channel + (target - channel) * t);
  };
  return (mix(r) << 16) | (mix(g) << 8) | mix(b);
}
