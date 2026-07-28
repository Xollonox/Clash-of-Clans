import type { BufferGeometry } from 'three';
import { getTroop } from '../content/troops';
import { MeshBuilder } from './MeshBuilder';
import { PALETTE, shade } from './MaterialFactory';

/**
 * A troop's renderable form. The body carries the contact shadow; the arm is a separate mesh so
 * the renderer can swing it for attack anticipation and recovery.
 */
export interface TroopModel {
  body: BufferGeometry | null;
  bodyGlow: BufferGeometry | null;
  arm: BufferGeometry | null;
  armGlow: BufferGeometry | null;
  armPivot: [number, number, number];
  height: number;
  scale: number;
}

interface Rig {
  b: MeshBuilder;
  bg: MeshBuilder;
  a: MeshBuilder;
  ag: MeshBuilder;
}

/**
 * Procedural troop models.
 *
 * Ten deliberately different silhouettes: compact, tall, broad, slim, winged, bulky. Colour
 * blocks come from each troop's data record so the army bar icons and the battlefield agree.
 */
export class TroopModelFactory {
  private readonly cache = new Map<string, TroopModel>();

  get(troopId: string): TroopModel {
    const cached = this.cache.get(troopId);
    if (cached) return cached;
    const def = getTroop(troopId);
    const rig: Rig = { b: new MeshBuilder(), bg: new MeshBuilder(), a: new MeshBuilder(), ag: new MeshBuilder() };
    const built = this.assemble(rig, def.visual.silhouette, def.visual);
    const model: TroopModel = {
      body: rig.b.build(),
      bodyGlow: rig.bg.build(),
      arm: rig.a.build(),
      armGlow: rig.ag.build(),
      armPivot: built.armPivot,
      height: built.height,
      scale: def.visual.scale,
    };
    this.cache.set(troopId, model);
    return model;
  }

  private assemble(
    r: Rig,
    silhouette: string,
    visual: { primary: number; secondary: number; accent: number },
  ): { armPivot: [number, number, number]; height: number } {
    // Every troop gets a soft contact shadow baked into the body mesh.
    r.b.disc(0.3, PALETTE.shadow, [0, 0.012, 0], 10);
    switch (silhouette) {
      case 'swordsman':
        return this.swordsman(r, visual);
      case 'archer':
        return this.archer(r, visual);
      case 'breaker':
        return this.breaker(r, visual);
      case 'runner':
        return this.runner(r, visual);
      case 'shield':
        return this.shieldbearer(r, visual);
      case 'mage':
        return this.mage(r, visual);
      case 'flyer':
        return this.flyer(r, visual);
      case 'bomber':
        return this.bomber(r, visual);
      case 'healer':
        return this.healer(r, visual);
      case 'golem':
        return this.golem(r, visual);
      default:
        return this.swordsman(r, visual);
    }
  }

  private legs(r: Rig, colour: number, height: number, spread = 0.1): void {
    r.b.box(0.11, height, 0.13, colour, [-spread, height / 2, 0]);
    r.b.box(0.11, height, 0.13, colour, [spread, height / 2, 0]);
    r.b.box(0.14, 0.06, 0.19, shade(colour, -0.3), [-spread, 0.03, 0.03]);
    r.b.box(0.14, 0.06, 0.19, shade(colour, -0.3), [spread, 0.03, 0.03]);
  }

  private head(r: Rig, colour: number, y: number, radius = 0.11): void {
    r.b.sphere(radius, colour, [0, y, 0], 7);
  }

  /* --------------------------------------------------------------------------------------- *
   * 1. Militia Swordsman - compact fighter, round shield, short sword
   * --------------------------------------------------------------------------------------- */
  private swordsman(r: Rig, v: { primary: number; secondary: number; accent: number }): {
    armPivot: [number, number, number];
    height: number;
  } {
    this.legs(r, PALETTE.timberDark, 0.22);
    r.b.taperedBox(0.3, 0.3, 0.22, 0.9, v.primary, [0, 0.37, 0]);
    r.b.box(0.34, 0.07, 0.25, v.accent, [0, 0.5, 0]);
    this.head(r, v.secondary, 0.63, 0.1);
    r.b.cylinder(0.115, 0.12, 0.09, 8, PALETTE.iron, [0, 0.68, 0]);
    // Round shield on the left arm.
    r.b.cylinder(0.15, 0.15, 0.05, 10, v.accent, [-0.2, 0.38, 0.03], [Math.PI / 2, 0, 0.25]);
    r.b.sphere(0.05, PALETTE.bronze, [-0.2, 0.38, 0.06], 6);

    r.a.box(0.08, 0.2, 0.08, v.secondary, [0, -0.08, 0]);
    r.a.box(0.05, 0.34, 0.09, PALETTE.ironLight, [0, -0.32, 0.03]);
    r.a.box(0.12, 0.05, 0.05, PALETTE.bronze, [0, -0.16, 0.03]);
    return { armPivot: [0.19, 0.44, 0.02], height: 0.78 };
  }

  /* --------------------------------------------------------------------------------------- *
   * 2. Longbow Ranger - hooded, slim, tall bow
   * --------------------------------------------------------------------------------------- */
  private archer(r: Rig, v: { primary: number; secondary: number; accent: number }): {
    armPivot: [number, number, number];
    height: number;
  } {
    this.legs(r, v.accent, 0.24, 0.08);
    r.b.taperedBox(0.24, 0.3, 0.18, 0.92, v.primary, [0, 0.38, 0]);
    // Cape.
    r.b.box(0.26, 0.36, 0.05, shade(v.primary, -0.25), [0, 0.36, -0.11]);
    this.head(r, v.secondary, 0.63, 0.095);
    // Hood.
    r.b.cone(0.14, 0.24, 6, v.primary, [0, 0.7, -0.02]);
    r.b.box(0.1, 0.06, 0.06, shade(v.secondary, -0.2), [0, 0.62, 0.09]);
    // Quiver.
    r.b.cylinder(0.05, 0.055, 0.24, 6, PALETTE.timberDark, [0.12, 0.42, -0.12], [0.25, 0, 0.2]);
    for (let i = 0; i < 3; i++) {
      r.b.box(0.015, 0.14, 0.015, PALETTE.parchment, [0.1 + i * 0.03, 0.6, -0.14]);
    }

    r.a.box(0.07, 0.18, 0.07, v.secondary, [0, -0.07, 0]);
    // Longbow.
    r.a.ring(0.19, 0.02, PALETTE.timberLight, [0, -0.2, 0.06], [0, Math.PI / 2, 0], 10);
    r.a.box(0.01, 0.36, 0.01, PALETTE.parchment, [0, -0.2, 0.06]);
    return { armPivot: [0.16, 0.44, 0.02], height: 0.8 };
  }

  /* --------------------------------------------------------------------------------------- *
   * 3. Stonebreaker - broad, stone shoulder, two-handed hammer
   * --------------------------------------------------------------------------------------- */
  private breaker(r: Rig, v: { primary: number; secondary: number; accent: number }): {
    armPivot: [number, number, number];
    height: number;
  } {
    this.legs(r, v.accent, 0.22, 0.14);
    r.b.taperedBox(0.44, 0.32, 0.3, 0.88, v.primary, [0, 0.38, 0]);
    r.b.box(0.48, 0.08, 0.32, shade(v.primary, -0.3), [0, 0.52, 0]);
    // Stone shoulder guard.
    r.b.rock(0.15, v.secondary, [-0.24, 0.52, 0], 0);
    r.b.rock(0.1, shade(v.secondary, -0.2), [0.24, 0.5, 0], 0);
    this.head(r, PALETTE.parchment, 0.64, 0.11);
    r.b.box(0.24, 0.06, 0.2, v.accent, [0, 0.7, 0]);
    r.b.box(0.07, 0.1, 0.07, PALETTE.timberDark, [0.06, 0.6, 0.09]);

    // Two-handed rune hammer.
    r.a.box(0.09, 0.22, 0.09, PALETTE.timberDark, [0, -0.08, 0]);
    r.a.cylinder(0.035, 0.04, 0.42, 6, PALETTE.timberDark, [0, -0.3, 0.04]);
    r.a.box(0.2, 0.18, 0.24, PALETTE.rock, [0, -0.52, 0.06]);
    r.a.box(0.22, 0.06, 0.26, PALETTE.ironLight, [0, -0.52, 0.06]);
    r.ag.box(0.06, 0.06, 0.28, PALETTE.ember, [0, -0.52, 0.06]);
    return { armPivot: [0.24, 0.46, 0.03], height: 0.82 };
  }

  /* --------------------------------------------------------------------------------------- *
   * 4. Shadow Runner - slim, masked, twin daggers
   * --------------------------------------------------------------------------------------- */
  private runner(r: Rig, v: { primary: number; secondary: number; accent: number }): {
    armPivot: [number, number, number];
    height: number;
  } {
    this.legs(r, v.secondary, 0.26, 0.07);
    r.b.taperedBox(0.21, 0.28, 0.16, 0.9, v.primary, [0, 0.4, 0]);
    // Scarf trailing behind.
    r.b.box(0.16, 0.06, 0.3, v.accent, [0, 0.5, -0.16], [0.3, 0, 0]);
    this.head(r, v.secondary, 0.63, 0.09);
    r.b.box(0.19, 0.07, 0.05, v.accent, [0, 0.64, 0.07]);
    r.b.cone(0.1, 0.16, 5, v.primary, [0, 0.72, -0.02]);
    // Off-hand dagger.
    r.b.box(0.03, 0.2, 0.05, PALETTE.ironLight, [-0.15, 0.36, 0.05], [0.4, 0, 0]);

    r.a.box(0.06, 0.18, 0.06, v.secondary, [0, -0.07, 0]);
    r.a.box(0.035, 0.24, 0.06, PALETTE.ironLight, [0, -0.26, 0.04]);
    r.ag.box(0.02, 0.16, 0.02, v.accent, [0, -0.28, 0.06]);
    return { armPivot: [0.14, 0.46, 0.02], height: 0.8 };
  }

  /* --------------------------------------------------------------------------------------- *
   * 5. Shieldbearer - tall, tower shield, red plume
   * --------------------------------------------------------------------------------------- */
  private shieldbearer(r: Rig, v: { primary: number; secondary: number; accent: number }): {
    armPivot: [number, number, number];
    height: number;
  } {
    this.legs(r, PALETTE.iron, 0.28, 0.12);
    r.b.taperedBox(0.36, 0.4, 0.26, 0.9, v.secondary, [0, 0.48, 0]);
    r.b.box(0.4, 0.08, 0.28, PALETTE.bronze, [0, 0.68, 0]);
    r.b.box(0.14, 0.12, 0.14, PALETTE.bronzeDark, [-0.22, 0.66, 0]);
    r.b.box(0.14, 0.12, 0.14, PALETTE.bronzeDark, [0.22, 0.66, 0]);
    this.head(r, v.accent, 0.82, 0.105);
    // Helmet with plume.
    r.b.cylinder(0.12, 0.13, 0.14, 8, v.secondary, [0, 0.86, 0]);
    r.b.box(0.05, 0.22, 0.16, v.primary, [0, 1.0, -0.02]);
    r.b.box(0.14, 0.05, 0.05, PALETTE.iron, [0, 0.8, 0.1]);

    // Tower shield on the leading arm.
    r.a.box(0.08, 0.2, 0.08, v.secondary, [0, -0.08, 0]);
    r.a.taperedBox(0.34, 0.62, 0.08, 0.9, v.primary, [0.02, -0.24, 0.14]);
    r.a.box(0.36, 0.08, 0.1, PALETTE.bronze, [0.02, -0.02, 0.14]);
    r.a.box(0.08, 0.5, 0.11, PALETTE.bronze, [0.02, -0.24, 0.16]);
    r.ag.box(0.1, 0.1, 0.03, PALETTE.crystal, [0.02, -0.24, 0.2]);
    return { armPivot: [0.22, 0.6, 0.02], height: 1.1 };
  }

  /* --------------------------------------------------------------------------------------- *
   * 6. Ember Mage - small, robed, floating ember orb
   * --------------------------------------------------------------------------------------- */
  private mage(r: Rig, v: { primary: number; secondary: number; accent: number }): {
    armPivot: [number, number, number];
    height: number;
  } {
    // Robe hides the legs entirely - a very different silhouette from the other ground troops.
    r.b.cone(0.22, 0.44, 8, v.primary, [0, 0.22, 0]);
    r.b.box(0.26, 0.2, 0.2, v.primary, [0, 0.48, 0]);
    r.b.box(0.3, 0.06, 0.22, v.secondary, [0, 0.56, 0]);
    this.head(r, PALETTE.parchment, 0.66, 0.085);
    // Wide hood.
    r.b.cone(0.16, 0.26, 6, shade(v.primary, 0.1), [0, 0.72, -0.02]);
    r.bg.box(0.08, 0.03, 0.04, v.secondary, [0, 0.65, 0.08]);
    // Floating ember orb at the shoulder.
    r.bg.sphere(0.07, v.secondary, [-0.2, 0.6, 0.05], 6);
    r.bg.sphere(0.035, v.accent, [-0.2, 0.72, 0.05], 5);

    r.a.box(0.06, 0.16, 0.06, v.primary, [0, -0.06, 0]);
    r.a.cylinder(0.025, 0.03, 0.5, 6, PALETTE.timberDark, [0, -0.22, 0.03]);
    r.ag.sphere(0.09, v.secondary, [0, -0.48, 0.04], 7);
    r.ag.ring(0.13, 0.015, v.accent, [0, -0.48, 0.04], [0, 0, 0], 10);
    return { armPivot: [0.16, 0.5, 0.02], height: 0.85 };
  }

  /* --------------------------------------------------------------------------------------- *
   * 7. Sky Lancer - rider on a winged sky drake
   * --------------------------------------------------------------------------------------- */
  private flyer(r: Rig, v: { primary: number; secondary: number; accent: number }): {
    armPivot: [number, number, number];
    height: number;
  } {
    // Drake body, nose forward (+Z).
    r.b.taperedBox(0.26, 0.2, 0.62, 0.7, v.primary, [0, 0.18, 0]);
    r.b.cone(0.13, 0.3, 6, shade(v.primary, 0.15), [0, 0.18, 0.44], [Math.PI / 2, 0, 0]);
    r.b.box(0.07, 0.07, 0.34, v.primary, [0, 0.2, -0.42]);
    r.b.cone(0.09, 0.18, 5, v.accent, [0, 0.2, -0.62], [-Math.PI / 2, 0, 0]);
    // Wings.
    for (const side of [-1, 1]) {
      r.b.box(0.5, 0.035, 0.3, v.secondary, [side * 0.36, 0.3, -0.02], [0, 0, side * 0.22]);
      r.b.box(0.34, 0.03, 0.16, shade(v.secondary, -0.15), [side * 0.6, 0.36, -0.12], [0, 0, side * 0.3]);
    }
    // Rider.
    r.b.box(0.16, 0.2, 0.14, PALETTE.iron, [0, 0.38, -0.02]);
    r.b.sphere(0.085, PALETTE.parchment, [0, 0.54, -0.02], 6);
    r.b.cylinder(0.095, 0.1, 0.08, 8, v.accent, [0, 0.58, -0.02]);
    r.bg.sphere(0.05, PALETTE.crystal, [0, 0.2, 0.2], 5);

    // Lightning lance held forward.
    r.a.box(0.05, 0.14, 0.05, PALETTE.iron, [0, -0.05, 0]);
    r.a.cylinder(0.02, 0.025, 0.6, 6, PALETTE.ironLight, [0, -0.1, 0.28], [Math.PI / 2, 0, 0]);
    r.ag.cone(0.05, 0.16, 6, PALETTE.crystal, [0, -0.1, 0.6], [Math.PI / 2, 0, 0]);
    return { armPivot: [0.14, 0.42, 0.02], height: 0.7 };
  }

  /* --------------------------------------------------------------------------------------- *
   * 8. Bombardier - stocky engineer with a crystal mortar backpack
   * --------------------------------------------------------------------------------------- */
  private bomber(r: Rig, v: { primary: number; secondary: number; accent: number }): {
    armPivot: [number, number, number];
    height: number;
  } {
    this.legs(r, PALETTE.iron, 0.2, 0.13);
    r.b.taperedBox(0.38, 0.28, 0.28, 0.9, v.primary, [0, 0.34, 0]);
    r.b.box(0.42, 0.07, 0.3, v.secondary, [0, 0.46, 0]);
    this.head(r, PALETTE.parchment, 0.58, 0.1);
    // Goggles and helmet.
    r.b.box(0.21, 0.06, 0.05, PALETTE.iron, [0, 0.6, 0.09]);
    r.bg.box(0.055, 0.045, 0.02, v.accent, [-0.055, 0.6, 0.11]);
    r.bg.box(0.055, 0.045, 0.02, v.accent, [0.055, 0.6, 0.11]);
    r.b.cylinder(0.11, 0.12, 0.07, 8, v.secondary, [0, 0.66, 0]);
    // Mortar backpack.
    r.b.box(0.26, 0.3, 0.16, PALETTE.iron, [0, 0.4, -0.2]);
    r.b.cylinder(0.09, 0.11, 0.4, 8, PALETTE.bronzeDark, [0, 0.62, -0.24], [-0.5, 0, 0]);
    r.bg.crystal(0.07, 0.18, v.accent, [0, 0.56, -0.32]);

    r.a.box(0.08, 0.18, 0.08, v.primary, [0, -0.07, 0]);
    r.a.cylinder(0.075, 0.085, 0.26, 8, PALETTE.iron, [0, -0.24, 0.06], [0.4, 0, 0]);
    r.ag.disc(0.06, v.accent, [0, -0.12, 0.14], 8);
    return { armPivot: [0.21, 0.42, 0.02], height: 0.78 };
  }

  /* --------------------------------------------------------------------------------------- *
   * 9. Battle Healer - white and turquoise plate, ringed staff
   * --------------------------------------------------------------------------------------- */
  private healer(r: Rig, v: { primary: number; secondary: number; accent: number }): {
    armPivot: [number, number, number];
    height: number;
  } {
    this.legs(r, v.secondary, 0.24, 0.1);
    r.b.taperedBox(0.28, 0.32, 0.22, 0.9, v.primary, [0, 0.4, 0]);
    r.b.box(0.32, 0.07, 0.24, v.secondary, [0, 0.55, 0]);
    // Shoulder wings.
    for (const side of [-1, 1]) {
      r.b.box(0.16, 0.05, 0.14, v.primary, [side * 0.21, 0.56, -0.02], [0, 0, side * -0.4]);
    }
    this.head(r, PALETTE.parchment, 0.68, 0.095);
    r.b.cylinder(0.105, 0.11, 0.1, 8, v.primary, [0, 0.72, 0]);
    r.bg.box(0.05, 0.12, 0.04, v.accent, [0, 0.82, 0]);

    // Staff with rotating heal rings.
    r.a.box(0.07, 0.18, 0.07, v.primary, [0, -0.07, 0]);
    r.a.cylinder(0.025, 0.03, 0.56, 6, PALETTE.stoneLight, [0, -0.24, 0.03]);
    r.ag.ring(0.11, 0.018, v.secondary, [0, -0.52, 0.04], [0, 0, 0], 12);
    r.ag.ring(0.075, 0.015, v.accent, [0, -0.52, 0.04], [Math.PI / 2, 0, 0], 12);
    r.ag.sphere(0.045, PALETTE.white, [0, -0.52, 0.04], 6);
    return { armPivot: [0.17, 0.5, 0.02], height: 0.9 };
  }

  /* --------------------------------------------------------------------------------------- *
   * 10. Iron Golem - massive stone-and-iron construct with a cyan core
   * --------------------------------------------------------------------------------------- */
  private golem(r: Rig, v: { primary: number; secondary: number; accent: number }): {
    armPivot: [number, number, number];
    height: number;
  } {
    r.b.box(0.2, 0.26, 0.24, v.secondary, [-0.17, 0.13, 0]);
    r.b.box(0.2, 0.26, 0.24, v.secondary, [0.17, 0.13, 0]);
    r.b.box(0.26, 0.08, 0.3, PALETTE.iron, [-0.17, 0.04, 0.03]);
    r.b.box(0.26, 0.08, 0.3, PALETTE.iron, [0.17, 0.04, 0.03]);
    // Bulky torso.
    r.b.taperedBox(0.56, 0.42, 0.38, 0.85, v.primary, [0, 0.47, 0]);
    r.b.box(0.6, 0.1, 0.4, v.secondary, [0, 0.68, 0]);
    r.bg.crystal(0.11, 0.28, v.accent, [0, 0.5, 0.2]);
    r.bg.ring(0.15, 0.02, v.accent, [0, 0.5, 0.21], [0, 0, 0], 10);
    // Shoulders and small head.
    r.b.rock(0.19, v.secondary, [-0.34, 0.66, 0], 0);
    r.b.rock(0.19, v.secondary, [0.34, 0.66, 0], 0);
    r.b.box(0.22, 0.18, 0.2, v.primary, [0, 0.8, 0]);
    r.bg.box(0.16, 0.045, 0.03, v.accent, [0, 0.82, 0.1]);
    r.b.box(0.06, 0.14, 0.06, PALETTE.iron, [-0.09, 0.94, 0]);
    r.b.box(0.06, 0.14, 0.06, PALETTE.iron, [0.09, 0.94, 0]);

    // Enormous fist.
    r.a.box(0.18, 0.34, 0.18, v.primary, [0, -0.14, 0]);
    r.a.box(0.28, 0.26, 0.28, v.secondary, [0, -0.4, 0.02]);
    r.a.rock(0.12, PALETTE.iron, [0, -0.5, 0.1], 0);
    r.ag.box(0.06, 0.06, 0.3, v.accent, [0, -0.4, 0.02]);
    return { armPivot: [0.34, 0.62, 0.02], height: 1.1 };
  }

  dispose(): void {
    for (const model of this.cache.values()) {
      model.body?.dispose();
      model.bodyGlow?.dispose();
      model.arm?.dispose();
      model.armGlow?.dispose();
    }
    this.cache.clear();
  }
}

/** Distinct icon shape hints used by the DOM UI so troop buttons are readable without art. */
export const TROOP_ICON_PATHS: Readonly<Record<string, string>> = {
  sword: 'M12 2l3 4-3 12-3-12z',
  bow: 'M6 3c8 2 8 16 0 18M6 12h12',
  hammer: 'M4 20l8-8M14 4h6v6h-6z',
  dagger: 'M12 2l2 5-2 10-2-10zM8 17h8',
  shield: 'M12 2l8 4v6c0 5-4 8-8 10-4-2-8-5-8-10V6z',
  ember: 'M12 2c4 5 6 7 6 11a6 6 0 11-12 0c0-4 2-6 6-11z',
  lance: 'M3 21L21 3M15 3h6v6',
  mortar: 'M4 18h16l-2-6H6zM12 12V4l4 2',
  heal: 'M12 4v16M4 12h16',
  golem: 'M6 8h12v10H6zM9 4h6v4H9z',
};
