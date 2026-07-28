import { DEFAULT_SETTINGS, sanitiseSettings, type GameSettings } from '../app/Settings';
import { QUESTS } from '../content/quests';
import { TROOP_LIST } from '../content/troops';
import type { WorldState } from '../simulation/WorldState';
import { SAVE_VERSION, type SaveFile } from './SaveSchema';

type AnyRecord = Record<string, unknown>;

/**
 * Forward-only migrations. Each step upgrades one schema version, and `fillDefaults` runs
 * afterwards so a save from any version ends up with every field the current code expects.
 */
const MIGRATIONS: Readonly<Record<number, (save: SaveFile) => SaveFile>> = {
  // v1 -> v2: per-troop training counters were added for quest tracking.
  1: (save) => {
    const totals = save.world.totals as unknown as AnyRecord;
    if (!totals.troopsTrainedById) totals.troopsTrainedById = {};
    return { ...save, schemaVersion: 2 };
  },
  // v2 -> v3: brewed spells and the seen-bases list were added.
  2: (save) => {
    const world = save.world as unknown as AnyRecord;
    if (!world.spells) world.spells = {};
    if (!Array.isArray(world.seenBases)) world.seenBases = [];
    return { ...save, schemaVersion: 3 };
  },
};

export function migrateSave(input: SaveFile): SaveFile {
  let save = input;
  let guard = 0;
  while (save.schemaVersion < SAVE_VERSION && guard++ < 32) {
    const step = MIGRATIONS[save.schemaVersion];
    if (!step) {
      save = { ...save, schemaVersion: save.schemaVersion + 1 };
      continue;
    }
    save = step(save);
  }
  return { ...fillDefaults(save), schemaVersion: SAVE_VERSION };
}

/** Repairs a loaded save so no optional field can crash the game. */
export function fillDefaults(save: SaveFile): SaveFile {
  const world = save.world as Partial<WorldState> & AnyRecord;

  world.profile = {
    name: typeof world.profile?.name === 'string' ? world.profile.name : 'Skywright',
    kingdomLevel: Number.isFinite(world.profile?.kingdomLevel) ? world.profile!.kingdomLevel : 1,
    xp: Number.isFinite(world.profile?.xp) ? world.profile!.xp : 0,
  };
  world.resources = {
    gold: Math.max(0, Number(world.resources?.gold) || 0),
    aether: Math.max(0, Number(world.resources?.aether) || 0),
    crests: Math.max(0, Number(world.resources?.crests) || 0),
  };
  world.citadelLevel = Math.min(5, Math.max(1, Math.floor(Number(world.citadelLevel) || 1)));
  world.army = isRecordOfNumbers(world.army) ? world.army : {};
  world.lastArmy = isRecordOfNumbers(world.lastArmy) ? world.lastArmy : {};
  world.spells = isRecordOfNumbers(world.spells) ? world.spells : {};
  world.trainingQueue = Array.isArray(world.trainingQueue) ? world.trainingQueue : [];
  world.research = world.research ?? null;
  world.raidRecords = (world.raidRecords ?? {}) as WorldState['raidRecords'];
  world.seenBases = Array.isArray(world.seenBases) ? world.seenBases : [];
  world.tutorial = {
    step: Math.max(0, Math.floor(Number(world.tutorial?.step) || 0)),
    completed: Boolean(world.tutorial?.completed),
    skipped: Boolean(world.tutorial?.skipped),
  };

  const troopLevels: Record<string, number> = {};
  for (const troop of TROOP_LIST) {
    const raw = Number((world.troopLevels as AnyRecord | undefined)?.[troop.id]);
    troopLevels[troop.id] = Math.min(troop.levels.length, Math.max(1, Math.floor(raw) || 1));
  }
  world.troopLevels = troopLevels;

  const quests: WorldState['quests'] = {};
  const existingQuests = (world.quests ?? {}) as Record<string, { progress?: number; claimed?: boolean }>;
  for (const quest of QUESTS) {
    const record = existingQuests[quest.id];
    quests[quest.id] = {
      progress: Math.max(0, Number(record?.progress) || 0),
      claimed: Boolean(record?.claimed),
    };
  }
  world.quests = quests;

  const totals = (world.totals ?? {}) as AnyRecord;
  world.totals = {
    raidsPlayed: numberOr(totals.raidsPlayed),
    raidsWon: numberOr(totals.raidsWon),
    crestsEarned: numberOr(totals.crestsEarned),
    troopsTrained: numberOr(totals.troopsTrained),
    troopsTrainedById: isRecordOfNumbers(totals.troopsTrainedById) ? totals.troopsTrainedById : {},
    researchCompleted: numberOr(totals.researchCompleted),
    goldCollected: numberOr(totals.goldCollected),
    aetherCollected: numberOr(totals.aetherCollected),
    aetherSpentOnTroops: numberOr(totals.aetherSpentOnTroops),
    wallsPlaced: numberOr(totals.wallsPlaced),
    buildingUpgradesByRole: isRecordOfNumbers(totals.buildingUpgradesByRole)
      ? totals.buildingUpgradesByRole
      : {},
    destroyedByRole: isRecordOfNumbers(totals.destroyedByRole) ? totals.destroyedByRole : {},
    lootGold: numberOr(totals.lootGold),
    lootAether: numberOr(totals.lootAether),
  };

  world.createdMs = Number(world.createdMs) || save.savedAt;
  world.lastActiveMs = Number(world.lastActiveMs) || save.savedAt;

  const settings: GameSettings = sanitiseSettings({ ...DEFAULT_SETTINGS, ...(save.settings ?? {}) });

  return { ...save, world: world as WorldState, settings };
}

function numberOr(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function isRecordOfNumbers(value: unknown): value is Record<string, number> {
  if (typeof value !== 'object' || value === null) return false;
  return Object.values(value as AnyRecord).every((v) => typeof v === 'number' && Number.isFinite(v));
}
