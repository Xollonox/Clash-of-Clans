import { beforeEach, describe, expect, it } from 'vitest';
import { getBuildingLevel } from '../../src/content/buildings';
import { ECONOMY } from '../../src/content/economy';
import { getTroop } from '../../src/content/troops';
import { ArmySystem } from '../../src/simulation/ArmySystem';
import { SimContext } from '../../src/simulation/SimContext';
import { VillageSimulation } from '../../src/simulation/VillageSimulation';
import {
  armyCapacity,
  armyHousingUsed,
  busyBuilders,
  citadel,
  countOfType,
  createWorldState,
  freeBuilders,
  storageCapacity,
  totalBuilders,
  type WorldState,
} from '../../src/simulation/WorldState';
import { GameEventBus } from '../../src/simulation/events/GameEventBus';
import { HOUR_MS, ManualClock, MINUTE_MS } from '../../src/utils/time';
import { resetIdCounter } from '../../src/utils/ids';

function harness(speed = 1): {
  world: WorldState;
  sim: VillageSimulation;
  clock: ManualClock;
  ctx: SimContext;
  bus: GameEventBus;
} {
  resetIdCounter();
  const clock = new ManualClock(1_000_000);
  const bus = new GameEventBus();
  const world = createWorldState(clock.now());
  const ctx = new SimContext(world, bus, clock);
  ctx.speedMultiplier = speed;
  const sim = new VillageSimulation(ctx);
  return { world, sim, clock, ctx, bus };
}

describe('economy', () => {
  it('starts a new kingdom with the documented resources', () => {
    const { world } = harness();
    expect(world.resources.gold).toBe(ECONOMY.startingGold);
    expect(world.resources.aether).toBe(ECONOMY.startingAether);
    expect(totalBuilders(world)).toBe(ECONOMY.startingBuilders);
    expect(world.citadelLevel).toBe(1);
    expect(citadel(world)).toBeDefined();
  });

  it('generates resources over elapsed real time', () => {
    const { world, sim, clock } = harness();
    const mine = world.buildings.find((b) => b.typeId === 'goldMine')!;
    const rate = getBuildingLevel('goldMine', 1).production!.perHour;
    clock.advance(HOUR_MS);
    sim.economy.advanceProduction(clock.now());
    expect(mine.storedGold).toBeCloseTo(rate, 0);
  });

  it('stops producing when the internal store is full', () => {
    const { world, sim, clock } = harness();
    const mine = world.buildings.find((b) => b.typeId === 'goldMine')!;
    const capacity = getBuildingLevel('goldMine', 1).production!.capacity;
    clock.advance(HOUR_MS * 40);
    sim.economy.advanceProduction(clock.now());
    expect(mine.storedGold).toBeLessThanOrEqual(capacity);
    expect(mine.storedGold).toBeCloseTo(capacity, 0);
  });

  it('collects into global storage and respects the cap', () => {
    const { world, sim, clock } = harness();
    const mine = world.buildings.find((b) => b.typeId === 'goldMine')!;
    clock.advance(HOUR_MS * 3);
    sim.economy.advanceProduction(clock.now());
    const before = world.resources.gold;
    const result = sim.economy.collectFrom(mine.id);
    expect(result.gold).toBeGreaterThan(0);
    expect(world.resources.gold).toBe(before + result.gold);
    expect(world.resources.gold).toBeLessThanOrEqual(storageCapacity(world).gold);
    expect(world.totals.goldCollected).toBe(result.gold);
  });

  it('never awards resources when the clock jumps backwards', () => {
    const { world, sim, clock } = harness();
    const mine = world.buildings.find((b) => b.typeId === 'goldMine')!;
    clock.set(clock.now() - HOUR_MS * 5);
    sim.economy.advanceProduction(clock.now());
    expect(mine.storedGold).toBe(0);
    expect(world.resources.gold).toBe(ECONOMY.startingGold);
  });

  it('spends atomically and never goes negative', () => {
    const { world, sim } = harness();
    expect(sim.economy.spend(999_999, 0)).toBe(false);
    expect(world.resources.gold).toBe(ECONOMY.startingGold);
    expect(sim.economy.spend(500, 0)).toBe(true);
    expect(world.resources.gold).toBe(ECONOMY.startingGold - 500);
  });
});

describe('construction and builders', () => {
  it('reserves a builder while building and releases it on completion', () => {
    const { world, sim, clock } = harness();
    const result = sim.construction.place('goldMine', 12, 12);
    expect(result.ok).toBe(true);
    expect(busyBuilders(world)).toBe(1);
    expect(freeBuilders(world)).toBe(0);

    const second = sim.construction.place('cannonTurret', 12, 16);
    expect(second.ok).toBe(false);
    expect(second.reason).toContain('builders');

    clock.advance(HOUR_MS);
    sim.construction.completeExpiredTimers(clock.now());
    expect(busyBuilders(world)).toBe(0);
    expect(countOfType(world, 'goldMine')).toBe(2);
  });

  it('rejects overlapping and out-of-bounds placements', () => {
    const { world, sim } = harness();
    const mine = world.buildings.find((b) => b.typeId === 'goldMine')!;
    const overlap = sim.construction.place('cannonTurret', mine.tileX, mine.tileZ);
    expect(overlap.ok).toBe(false);
    const outside = sim.construction.place('cannonTurret', 0, 0);
    expect(outside.ok).toBe(false);
    expect(outside.reason).toContain('buildable');
  });

  it('enforces the per-Citadel build limit', () => {
    const { world, sim } = harness();
    sim.economy.award(1_000_000, 1_000_000);
    // Citadel 1 allows two Gold Mines and one already exists.
    sim.construction.place('goldMine', 12, 12);
    sim.construction.completeExpiredTimers(Number.MAX_SAFE_INTEGER);
    const third = sim.construction.place('goldMine', 12, 16);
    expect(third.ok).toBe(false);
    expect(third.reason).toContain('Limit');
    expect(countOfType(world, 'goldMine')).toBe(2);
  });

  it('places ramparts instantly without a builder and tracks the total', () => {
    const { world, sim } = harness();
    sim.economy.award(100_000, 0);
    const run = sim.construction.placeWallRun({ x: 14, z: 14 }, { x: 20, z: 14 });
    expect(run.placed).toBe(7);
    expect(busyBuilders(world)).toBe(0);
    expect(world.totals.wallsPlaced).toBe(7);
    expect(world.buildings.filter((b) => b.typeId === 'wall').every((b) => b.state === 'complete')).toBe(true);
  });

  it('keeps the original tile reserved until a move is confirmed', () => {
    const { world, sim } = harness();
    const mine = world.buildings.find((b) => b.typeId === 'goldMine')!;
    const origin = { x: mine.tileX, z: mine.tileZ };
    const blocked = sim.construction.place('cannonTurret', origin.x, origin.z);
    expect(blocked.ok).toBe(false);
    expect(sim.construction.move(mine.id, 20, 20).ok).toBe(true);
    expect(mine.tileX).toBe(20);
    void world;
  });

  it('applies the timer speed multiplier to durations only', () => {
    const { sim, ctx } = harness(20);
    const cost = sim.construction.placementCost('goldMine');
    expect(ctx.durationMs(cost.seconds)).toBe(Math.round((cost.seconds * 1000) / 20));
  });
});

describe('upgrades and Citadel progression', () => {
  it('upgrades the Citadel and unlocks new content', () => {
    const { world, sim, clock } = harness();
    // Citadel 2 costs more gold than the Core alone can hold, so a Gold Vault comes first.
    sim.economy.award(1_000_000, 1_000_000);
    sim.construction.place('goldVault', 12, 12);
    sim.construction.completeExpiredTimers(Number.MAX_SAFE_INTEGER);
    sim.economy.award(1_000_000, 1_000_000);
    const core = citadel(world)!;
    expect(sim.progression.citadelUpgradeInfo()?.toLevel).toBe(2);
    expect(sim.progression.startCitadelUpgrade().ok).toBe(true);
    clock.advance(HOUR_MS);
    sim.construction.completeExpiredTimers(clock.now());
    expect(core.level).toBe(2);
    expect(world.citadelLevel).toBe(2);
    sim.economy.award(1_000_000, 1_000_000);
    // Research Sanctum becomes placeable only at Citadel 2.
    expect(sim.construction.place('researchSanctum', 13, 30).ok).toBe(true);
  });

  it('refuses to exceed the level cap for the current Citadel', () => {
    const { world, sim, clock } = harness();
    sim.economy.award(5_000_000, 5_000_000);
    const cannon = world.buildings.find((b) => b.typeId === 'cannonTurret')!;
    // Cap at Citadel 1 is level 2.
    expect(sim.construction.startUpgrade(cannon.id).ok).toBe(true);
    clock.advance(HOUR_MS);
    sim.construction.completeExpiredTimers(clock.now());
    expect(cannon.level).toBe(2);
    const blocked = sim.construction.startUpgrade(cannon.id);
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toContain('Max level');
  });
});

describe('training and housing', () => {
  it('queues troops, charges aether and delivers them to the camps', () => {
    const { world, sim, clock } = harness();
    const before = world.resources.aether;
    const result = sim.training.queue('militiaSwordsman', 3);
    expect(result.queued).toBe(3);
    expect(world.resources.aether).toBe(before - getTroop('militiaSwordsman').trainCostAether * 3);

    // Two training slots at Training Hall level 1, so the third troop starts after the first pair.
    clock.advance(MINUTE_MS * 5);
    sim.training.tick(clock.now());
    clock.advance(MINUTE_MS * 5);
    sim.training.tick(clock.now());
    expect(world.army.militiaSwordsman).toBe(3);
    expect(world.trainingQueue).toHaveLength(0);
    expect(armyHousingUsed(world)).toBe(3);
  });

  it('never lets the queue plus army exceed housing', () => {
    const { world, sim } = harness();
    sim.economy.award(0, 1_000_000);
    const capacity = armyCapacity(world);
    const result = sim.training.queue('militiaSwordsman', capacity + 20);
    expect(result.queued).toBe(capacity);
    const extra = sim.training.queue('militiaSwordsman', 1);
    expect(extra.ok).toBe(false);
    expect(extra.reason).toContain('housing');
  });

  it('refunds the configured fraction when cancelling', () => {
    const { world, sim } = harness();
    sim.training.queue('militiaSwordsman', 1);
    const afterQueue = world.resources.aether;
    const item = world.trainingQueue[0]!;
    const cancel = sim.training.cancel(item.id);
    expect(cancel.ok).toBe(true);
    const cost = getTroop('militiaSwordsman').trainCostAether;
    expect(cancel.refund).toBe(Math.floor(cost * ECONOMY.trainingRefundFraction));
    expect(world.resources.aether).toBe(afterQueue + cancel.refund);
  });

  it('returns undeployed troops and spends deployed ones', () => {
    const { world, sim, ctx } = harness();
    const army = new ArmySystem(ctx);
    sim.economy.award(0, 100_000);
    world.army.militiaSwordsman = 6;
    const loadout = army.buildLoadout(false);
    expect(loadout.militiaSwordsman).toBe(6);
    army.commitToRaid(loadout);
    expect(world.army.militiaSwordsman).toBeUndefined();
    expect(world.lastArmy.militiaSwordsman).toBe(6);
    army.returnUnused({ militiaSwordsman: 2 });
    expect(world.army.militiaSwordsman).toBe(2);
  });
});

describe('research', () => {
  beforeEach(() => resetIdCounter());

  it('requires a Sanctum, then raises the troop level for troops already trained', () => {
    const { world, sim, clock } = harness();
    expect(sim.research.blockReason('militiaSwordsman')).toContain('Research Sanctum');

    sim.progression.forceCitadelLevel(2);
    sim.economy.award(1_000_000, 1_000_000);
    sim.construction.place('researchSanctum', 13, 30);
    sim.construction.completeExpiredTimers(Number.MAX_SAFE_INTEGER);

    world.army.militiaSwordsman = 4;
    expect(sim.research.start('militiaSwordsman').ok).toBe(true);
    expect(world.research).not.toBeNull();
    clock.advance(HOUR_MS * 4);
    sim.research.tick(clock.now());
    expect(world.troopLevels.militiaSwordsman).toBe(2);
    expect(world.army.militiaSwordsman).toBe(4);
    expect(world.totals.researchCompleted).toBe(1);
  });

  it('allows only one project at a time', () => {
    const { sim } = harness();
    sim.progression.forceCitadelLevel(2);
    sim.economy.award(1_000_000, 1_000_000);
    sim.construction.place('researchSanctum', 13, 30);
    sim.construction.completeExpiredTimers(Number.MAX_SAFE_INTEGER);
    expect(sim.research.start('militiaSwordsman').ok).toBe(true);
    const second = sim.research.start('longbowRanger');
    expect(second.ok).toBe(false);
    expect(second.reason).toContain('busy');
  });
});

describe('offline progress', () => {
  it('advances production, finishes timers and caps at eight hours', () => {
    const { world, sim, clock } = harness();
    sim.construction.place('goldMine', 12, 12);
    clock.advance(HOUR_MS * 30);
    const summary = sim.applyOfflineProgress();
    expect(summary.cappedMs).toBe(ECONOMY.offlineCapHours * HOUR_MS);
    expect(summary.goldProduced).toBeGreaterThan(0);
    expect(summary.buildingsCompleted.length).toBe(1);
    expect(world.buildings.every((b) => b.state === 'complete')).toBe(true);
    expect(summary.anything).toBe(true);
  });

  it('does nothing for a zero or negative elapsed time', () => {
    const { sim } = harness();
    const summary = sim.applyOfflineProgress();
    expect(summary.goldProduced).toBe(0);
    expect(summary.anything).toBe(false);
  });
});

describe('quests', () => {
  it('derives progress from world state and pays out once', () => {
    const { world, sim } = harness();
    const quest = sim.quests.allQuests().find((q) => q.def.id === 'q1_buildMine')!;
    expect(quest.progress).toBe(1);

    sim.economy.award(100_000, 0);
    sim.construction.place('goldMine', 12, 12);
    sim.construction.completeExpiredTimers(Number.MAX_SAFE_INTEGER);
    sim.quests.tick();
    const updated = sim.quests.view(quest.def);
    expect(updated.complete).toBe(true);

    const goldBefore = world.resources.gold;
    expect(sim.quests.claim('q1_buildMine').ok).toBe(true);
    expect(world.resources.gold).toBeGreaterThan(goldBefore);
    expect(sim.quests.claim('q1_buildMine').ok).toBe(false);
  });
});
