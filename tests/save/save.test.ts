import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/app/Settings';
import { fillDefaults, migrateSave } from '../../src/save/SaveMigrations';
import { SAVE_VERSION, validateSave, type SaveFile } from '../../src/save/SaveSchema';
import { MemoryStore } from '../../src/save/stores';
import { SimContext } from '../../src/simulation/SimContext';
import { VillageSimulation } from '../../src/simulation/VillageSimulation';
import { createWorldState, type WorldState } from '../../src/simulation/WorldState';
import { GameEventBus } from '../../src/simulation/events/GameEventBus';
import { HOUR_MS, ManualClock } from '../../src/utils/time';
import { resetIdCounter } from '../../src/utils/ids';

function newSave(now = 1_000_000): SaveFile {
  resetIdCounter();
  return {
    schemaVersion: SAVE_VERSION,
    savedAt: now,
    world: createWorldState(now),
    settings: { ...DEFAULT_SETTINGS },
    idCounter: 40,
  };
}

function roundTrip(save: SaveFile): SaveFile {
  const outcome = validateSave(JSON.parse(JSON.stringify(save)), save.savedAt);
  expect(outcome.ok).toBe(true);
  if (!outcome.ok) throw new Error(outcome.reason);
  return migrateSave(outcome.save);
}

describe('save schema', () => {
  it('round-trips a new kingdom without losing anything', () => {
    const save = newSave();
    save.world.resources.gold = 4321;
    save.world.army.militiaSwordsman = 7;
    save.world.troopLevels.militiaSwordsman = 2;
    const restored = roundTrip(save);
    expect(restored.world.resources.gold).toBe(4321);
    expect(restored.world.army.militiaSwordsman).toBe(7);
    expect(restored.world.troopLevels.militiaSwordsman).toBe(2);
    expect(restored.world.buildings.length).toBe(save.world.buildings.length);
    expect(restored.schemaVersion).toBe(SAVE_VERSION);
  });

  it('preserves an in-flight upgrade, training queue and research', () => {
    const clock = new ManualClock(1_000_000);
    const bus = new GameEventBus();
    const world = createWorldState(clock.now());
    const ctx = new SimContext(world, bus, clock);
    const sim = new VillageSimulation(ctx);
    sim.progression.forceCitadelLevel(2);
    sim.economy.award(1_000_000, 1_000_000);
    // Build the Sanctum first so a builder is free, then start research and leave a mine in flight.
    sim.construction.place('researchSanctum', 13, 30);
    sim.construction.completeExpiredTimers(clock.now() + HOUR_MS);
    sim.research.start('militiaSwordsman');
    sim.economy.award(1_000_000, 1_000_000);
    sim.construction.place('goldMine', 12, 12);
    sim.training.queue('militiaSwordsman', 2);

    const save: SaveFile = {
      schemaVersion: SAVE_VERSION,
      savedAt: clock.now(),
      world,
      settings: { ...DEFAULT_SETTINGS },
      idCounter: 99,
    };
    const restored = roundTrip(save);
    expect(restored.world.trainingQueue).toHaveLength(2);
    expect(restored.world.research?.troopId).toBe('militiaSwordsman');
    expect(restored.world.buildings.some((b) => b.state !== 'complete')).toBe(true);

    // Loading later resolves the timers against absolute timestamps.
    const laterClock = new ManualClock(clock.now() + HOUR_MS * 12);
    const laterCtx = new SimContext(restored.world, new GameEventBus(), laterClock);
    const laterSim = new VillageSimulation(laterCtx);
    const summary = laterSim.applyOfflineProgress();
    expect(summary.anything).toBe(true);
    expect(restored.world.trainingQueue.length).toBeLessThan(2);
    expect(restored.world.research).toBeNull();
  });

  it('rejects a save with no world or no Citadel', () => {
    expect(validateSave({}, 0).ok).toBe(false);
    expect(validateSave({ world: {} }, 0).ok).toBe(false);
    expect(validateSave({ world: { buildings: [] } }, 0).ok).toBe(false);
    expect(validateSave({ world: { buildings: [{ typeId: 'goldMine' }] } }, 0).ok).toBe(false);
  });

  it('refuses a save from a newer schema version', () => {
    const save = newSave();
    const outcome = validateSave({ ...save, schemaVersion: SAVE_VERSION + 5 }, 0);
    expect(outcome.ok).toBe(false);
  });

  it('repairs missing optional fields instead of wiping the kingdom', () => {
    const save = newSave();
    const broken = JSON.parse(JSON.stringify(save)) as Record<string, unknown>;
    const world = broken.world as Record<string, unknown>;
    delete world.quests;
    delete world.totals;
    delete world.troopLevels;
    delete world.tutorial;
    delete world.spells;
    delete world.seenBases;
    world.resources = { gold: -50, aether: Number.NaN, crests: 3 };

    const outcome = validateSave(broken, save.savedAt);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const repaired = fillDefaults(outcome.save);
    expect(repaired.world.resources.gold).toBe(0);
    expect(repaired.world.resources.aether).toBe(0);
    expect(repaired.world.resources.crests).toBe(3);
    expect(Object.keys(repaired.world.quests).length).toBeGreaterThan(0);
    expect(repaired.world.totals.raidsWon).toBe(0);
    expect(repaired.world.troopLevels.ironGolem).toBe(1);
    expect(repaired.world.tutorial.step).toBe(0);
    expect(repaired.world.buildings.length).toBe(save.world.buildings.length);
  });

  it('migrates a version 1 save forward', () => {
    const save = newSave();
    const legacy = JSON.parse(JSON.stringify(save)) as SaveFile;
    legacy.schemaVersion = 1;
    const totals = legacy.world.totals as unknown as Record<string, unknown>;
    delete totals.troopsTrainedById;
    const legacyWorld = legacy.world as unknown as Record<string, unknown>;
    delete legacyWorld.spells;
    delete legacyWorld.seenBases;

    const migrated = migrateSave(legacy);
    expect(migrated.schemaVersion).toBe(SAVE_VERSION);
    expect(migrated.world.totals.troopsTrainedById).toEqual({});
    expect(migrated.world.spells).toEqual({});
    expect(migrated.world.seenBases).toEqual([]);
  });

  it('clamps troop levels above the current maximum', () => {
    const save = newSave();
    (save.world.troopLevels as Record<string, number>).militiaSwordsman = 99;
    const repaired = fillDefaults(save);
    expect(repaired.world.troopLevels.militiaSwordsman).toBe(10);
  });
});

describe('save stores', () => {
  it('reads back what it writes', async () => {
    const store = new MemoryStore();
    expect(store.available()).toBe(true);
    expect(await store.read('missing')).toBeNull();
    await store.write('key', 'value');
    expect(await store.read('key')).toBe('value');
    await store.remove('key');
    expect(await store.read('key')).toBeNull();
  });
});

describe('world reset', () => {
  it('creates an identical fresh kingdom every time', () => {
    resetIdCounter();
    const a = createWorldState(0);
    resetIdCounter();
    const b = createWorldState(0);
    const strip = (w: WorldState): unknown =>
      JSON.parse(JSON.stringify({ ...w, buildings: w.buildings.map((x) => ({ ...x, id: '' })) }));
    expect(strip(a)).toEqual(strip(b));
  });
});
