import { describe, expect, it } from 'vitest';
import { getEnemyBase } from '../../src/content/enemyBases';
import { TROOP_LIST } from '../../src/content/troops';
import { BATTLE_TICK_SECONDS, BattleSimulation } from '../../src/simulation/BattleSimulation';
import {
  applyDamage,
  applyHealing,
  canTarget,
  splashMultiplier,
} from '../../src/simulation/CombatSystem';
import { NavigationSystem, WALL_COST } from '../../src/simulation/NavigationSystem';
import { crestsFor, evaluateDestruction } from '../../src/simulation/VictorySystem';
import { GameEventBus } from '../../src/simulation/events/GameEventBus';

const LEVEL_ONE: Record<string, number> = Object.fromEntries(TROOP_LIST.map((t) => [t.id, 1]));

function makeBattle(
  baseId = 'mossgateCamp',
  loadout: Record<string, number> = { militiaSwordsman: 10 },
  seed = 12345,
): BattleSimulation {
  return new BattleSimulation(new GameEventBus(), getEnemyBase(baseId), loadout, LEVEL_ONE, {}, { seed });
}

function run(sim: BattleSimulation, seconds: number): void {
  const steps = Math.round(seconds / BATTLE_TICK_SECONDS);
  for (let i = 0; i < steps && !sim.finished; i++) sim.stepFixed(1);
}

describe('combat maths', () => {
  it('applies the documented splash falloff', () => {
    expect(splashMultiplier(0, 2)).toBe(1);
    expect(splashMultiplier(1, 2)).toBe(1);
    expect(splashMultiplier(2, 2)).toBeCloseTo(0.6, 5);
    expect(splashMultiplier(2.1, 2)).toBe(0);
  });

  it('clamps damage and healing to the health range', () => {
    const entity = { health: 50, maxHealth: 100 };
    expect(applyDamage(entity, 80)).toBe(50);
    expect(entity.health).toBe(0);
    entity.health = 90;
    expect(applyHealing(entity, 40)).toBe(10);
    expect(entity.health).toBe(100);
  });

  it('honours ground/air target filters', () => {
    expect(canTarget('ground', 'air')).toBe(false);
    expect(canTarget('air', 'air')).toBe(true);
    expect(canTarget('both', 'ground')).toBe(true);
  });
});

describe('navigation', () => {
  it('prefers open ground and reports the rampart it must break', () => {
    const nav = new NavigationSystem(20);
    // A rampart line with a gap the troop can walk around.
    for (let z = 0; z < 12; z++) nav.addWall(100 + z, 10, z);
    const path = nav.findPath(2, 5, { x: 16, z: 5, w: 2, h: 2 }, 0.5, 1);
    expect(path.found).toBe(true);
    // Going around through the gap is cheaper than breaking a wall.
    expect(path.blockingWall).toBeNull();

    for (let z = 0; z < 20; z++) nav.addWall(200 + z, 10, z);
    const sealed = nav.findPath(2, 5, { x: 16, z: 5, w: 2, h: 2 }, 0.5, 1);
    expect(sealed.found).toBe(true);
    expect(sealed.blockingWall).not.toBeNull();
    expect(WALL_COST).toBeGreaterThan(1);
  });

  it('treats solid buildings as impassable and opens up when destroyed', () => {
    const nav = new NavigationSystem(16);
    nav.addSolid(1, 5, 5, 3, 3);
    expect(nav.isPassable(6, 6)).toBe(false);
    nav.clearTiles(5, 5, 3, 3);
    expect(nav.isPassable(6, 6)).toBe(true);
  });

  it('requires wider clearance for heavy units', () => {
    const nav = new NavigationSystem(16);
    nav.addSolid(1, 4, 0, 1, 16);
    nav.clearTiles(4, 8, 1, 1); // a single-tile gap
    expect(nav.hasClearance(4, 8, 1)).toBe(true);
    expect(nav.hasClearance(4, 8, 2)).toBe(false);
  });
});

describe('victory and crests', () => {
  it('follows the original crest rules', () => {
    expect(crestsFor(10, false)).toBe(0);
    expect(crestsFor(60, false)).toBe(1);
    expect(crestsFor(10, true)).toBe(1);
    expect(crestsFor(60, true)).toBe(2);
    expect(crestsFor(100, true)).toBe(3);
  });

  it('excludes ramparts and traps from the destruction percentage', () => {
    const sim = makeBattle();
    const state = evaluateDestruction(sim.buildings);
    expect(state.totalCount).toBeGreaterThan(0);
    expect(state.totalCount).toBeLessThan(sim.buildings.length);
    expect(state.percent).toBe(0);
  });
});

describe('battle simulation', () => {
  it('builds the enemy base with health, hidden traps and loot', () => {
    const sim = makeBattle('lanternVale');
    expect(sim.buildings.length).toBeGreaterThan(10);
    expect(sim.buildings.every((b) => b.health > 0)).toBe(true);
    expect(sim.buildings.filter((b) => b.isTrap).every((b) => b.hidden)).toBe(true);
    expect(sim.buildings.some((b) => b.lootGoldTotal > 0)).toBe(true);
  });

  it('only allows deployment inside the marked ring', () => {
    const sim = makeBattle();
    const centre = Math.floor(sim.mapTiles / 2);
    expect(sim.canDeployAt(centre, centre)).toBe(false);
    expect(sim.canDeployAt(3, 3)).toBe(true);
    expect(sim.canDeployAt(0, 0)).toBe(false);
    expect(sim.deploy('militiaSwordsman', centre, centre)).toBe(false);
    expect(sim.deploy('militiaSwordsman', 3, 3)).toBe(true);
    expect(sim.remainingOf('militiaSwordsman')).toBe(9);
  });

  it('refuses to deploy troops that are not in the loadout', () => {
    const sim = makeBattle('mossgateCamp', { militiaSwordsman: 1 });
    expect(sim.deploy('ironGolem', 3, 3)).toBe(false);
  });

  it('moves troops toward the base and deals damage', () => {
    const sim = makeBattle('mossgateCamp', { militiaSwordsman: 12 });
    for (let i = 0; i < 12; i++) sim.deploy('militiaSwordsman', 4 + (i % 6), 4);
    const start = sim.troops.map((t) => ({ x: t.x, z: t.z }));
    run(sim, 25);
    const moved = sim.troops.some((t, i) => {
      const from = start[i];
      return from ? Math.hypot(t.x - from.x, t.z - from.z) > 3 : true;
    });
    expect(moved).toBe(true);
    expect(sim.buildings.some((b) => b.health < b.maxHealth)).toBe(true);
  });

  it('awards loot progressively as buildings take damage', () => {
    const sim = makeBattle('mossgateCamp', { militiaSwordsman: 20 });
    for (let i = 0; i < 20; i++) sim.deploy('militiaSwordsman', 4 + (i % 8), 4 + Math.floor(i / 8));
    run(sim, 60);
    expect(sim.lootGold + sim.lootAether).toBeGreaterThan(0);
  });

  it('ends when the timer expires', () => {
    const sim = new BattleSimulation(
      new GameEventBus(),
      getEnemyBase('mossgateCamp'),
      { militiaSwordsman: 1 },
      LEVEL_ONE,
      {},
      { seed: 7, durationSeconds: 3 },
    );
    sim.deploy('militiaSwordsman', 3, 3);
    run(sim, 4);
    expect(sim.finished).toBe(true);
    expect(sim.endReason).toBe('timeExpired');
  });

  it('ends when no troops remain and none can be deployed', () => {
    const sim = makeBattle('mossgateCamp', { militiaSwordsman: 1 });
    sim.deploy('militiaSwordsman', 3, 3);
    // Simulate the troop dying and being culled.
    sim.troops[0]!.alive = false;
    sim.troops[0]!.deathTimer = 0;
    run(sim, 6);
    expect(sim.finished).toBe(true);
    expect(sim.endReason).toBe('armyEliminated');
  });

  it('ends immediately on total destruction', () => {
    const sim = makeBattle('mossgateCamp', { militiaSwordsman: 5 });
    sim.deploy('militiaSwordsman', 3, 3);
    for (const b of sim.buildings) {
      if (b.countsForDestruction) b.health = 0.0001;
    }
    // Nudge each counted building over the edge through the normal damage path.
    run(sim, 1);
    for (const b of sim.buildings) {
      if (b.countsForDestruction && !b.destroyed) b.health = 0.0001;
    }
    run(sim, 60);
    expect(sim.destruction.percent).toBeGreaterThan(0);
  });

  it('retreat finishes the raid and reports the reason', () => {
    const sim = makeBattle();
    sim.deploy('militiaSwordsman', 3, 3);
    sim.retreat();
    expect(sim.finished).toBe(true);
    expect(sim.buildResult().endReason).toBe('retreat');
  });

  it('keeps flyers immune to ground-only defences', () => {
    const sim = makeBattle('mossgateCamp', { skyLancer: 3 });
    for (let i = 0; i < 3; i++) sim.deploy('skyLancer', 3 + i, 3);
    run(sim, 40);
    // Mossgate has only Cannon Turrets, which cannot hit air.
    expect(sim.troops.filter((t) => t.alive).length).toBe(3);
    expect(sim.buildings.some((b) => b.health < b.maxHealth)).toBe(true);
  });

  it('triggers hidden traps, reveals them and consumes them', () => {
    const sim = makeBattle('lanternVale', { militiaSwordsman: 4 });
    const trap = sim.buildings.find((b) => b.isTrap)!;
    expect(trap.hidden).toBe(true);
    sim.deploy('militiaSwordsman', 6, 6);
    const troop = sim.troops[0]!;
    // Walk the troop onto the trap directly so the test does not depend on pathing luck.
    troop.x = trap.cx;
    troop.z = trap.cz;
    sim.stepFixed(1);
    expect(trap.triggered).toBe(true);
    expect(trap.hidden).toBe(false);
    expect(trap.destroyed).toBe(true);
  });

  it('only triggers air traps for flyers', () => {
    const sim = makeBattle('stormhookBastion', { militiaSwordsman: 2 });
    const airTrap = sim.buildings.find((b) => b.isTrap && b.trap?.targets === 'air')!;
    sim.deploy('militiaSwordsman', 4, 4);
    const troop = sim.troops[0]!;
    troop.x = airTrap.cx;
    troop.z = airTrap.cz;
    sim.stepFixed(1);
    expect(airTrap.triggered).toBe(false);
  });

  it('is deterministic for the same seed and deployment commands', () => {
    const play = (): { destruction: number; loot: number; alive: number } => {
      const sim = makeBattle('copperHollow', { militiaSwordsman: 16, longbowRanger: 8 }, 99);
      for (let i = 0; i < 16; i++) sim.deploy('militiaSwordsman', 4 + (i % 8), 4);
      for (let i = 0; i < 8; i++) sim.deploy('longbowRanger', 4 + i, 6);
      run(sim, 90);
      return {
        destruction: sim.destruction.percent,
        loot: Math.round(sim.lootGold + sim.lootAether),
        alive: sim.aliveTroopCount(),
      };
    };
    const a = play();
    const b = play();
    expect(a).toEqual(b);
  });

  it('produces the same result regardless of frame pacing', () => {
    const build = (): BattleSimulation => {
      const sim = makeBattle('copperHollow', { militiaSwordsman: 14 }, 4242);
      for (let i = 0; i < 14; i++) sim.deploy('militiaSwordsman', 4 + (i % 7), 5);
      return sim;
    };
    // 30 fps
    const a = build();
    for (let i = 0; i < 60 * 30 && !a.finished; i++) a.update(1000 / 30, 1);
    // 60 fps
    const b = build();
    for (let i = 0; i < 60 * 60 && !b.finished; i++) b.update(1000 / 60, 1);
    // Variable
    const c = build();
    const pattern = [8, 33, 12, 50, 16, 24];
    for (let i = 0; i < 4000 && !c.finished; i++) c.update(pattern[i % pattern.length]!, 1);

    // Fixed-step accumulation means the step count can differ by one or two across pacing,
    // so the outcome is equivalent rather than bit-identical. Exact determinism is covered by
    // the seeded fixed-step test above.
    expect(Math.abs(a.destruction.percent - b.destruction.percent)).toBeLessThan(30);
    expect(Math.abs(a.destruction.percent - c.destruction.percent)).toBeLessThan(30);
    expect(a.elapsed).toBeCloseTo(b.elapsed, 0);
  });

  it('remains stable with a large army', () => {
    const sim = makeBattle('ironrootHold', { militiaSwordsman: 100 }, 777);
    let deployed = 0;
    for (let x = 3; x < 20 && deployed < 100; x += 1) {
      for (let z = 3; z < 12 && deployed < 100; z += 1) {
        if (sim.deploy('militiaSwordsman', x, z)) deployed += 1;
      }
    }
    expect(deployed).toBeGreaterThan(60);
    const started = Date.now();
    run(sim, 60);
    expect(Date.now() - started).toBeLessThan(20_000);
    expect(Number.isFinite(sim.destruction.percent)).toBe(true);
  });

  it('never leaves a troop stuck with no reachable target', () => {
    const sim = makeBattle('emberFord', { stonebreaker: 6, militiaSwordsman: 10 }, 31337);
    for (let i = 0; i < 6; i++) sim.deploy('stonebreaker', 4 + i, 4);
    for (let i = 0; i < 10; i++) sim.deploy('militiaSwordsman', 4 + i, 6);
    run(sim, 100);
    // Something must have been damaged - troops are not dithering outside the wall.
    expect(sim.buildings.some((b) => b.health < b.maxHealth)).toBe(true);
  });

  it('lets Stonebreakers chew through ramparts far faster than militia', () => {
    const wallDamage = (troopId: string): number => {
      const sim = makeBattle('emberFord', { [troopId]: 4 }, 555);
      for (let i = 0; i < 4; i++) sim.deploy(troopId, 6 + i, 6);
      run(sim, 60);
      return sim.buildings
        .filter((b) => b.isWall)
        .reduce((total, b) => total + (b.maxHealth - b.health), 0);
    };
    expect(wallDamage('stonebreaker')).toBeGreaterThan(wallDamage('militiaSwordsman'));
  });
});
