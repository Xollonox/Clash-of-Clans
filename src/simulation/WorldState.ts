import type { BuildingDef, BuildingRole, ResourceKind } from '../content/balanceTypes';
import { BUILDING_LIST, buildLimitFor, getBuilding, getBuildingLevel, maxLevelFor } from '../content/buildings';
import { MAX_CITADEL_LEVEL, getCitadelLevel } from '../content/citadelProgression';
import { ECONOMY } from '../content/economy';
import { QUESTS } from '../content/quests';
import { TROOP_LIST } from '../content/troops';
import { nextId } from '../utils/ids';
import {
  MAP_TILES,
  buildableRect,
  rectContainsRect,
  rectsIntersect,
  rotatedFootprint,
  type TileRect,
} from '../utils/grid';

export type BuildingState = 'complete' | 'constructing' | 'upgrading';

export interface BuildingInstance {
  id: string;
  typeId: string;
  level: number;
  tileX: number;
  tileZ: number;
  rotation: number;
  state: BuildingState;
  /** Absolute epoch milliseconds. `0` when idle. */
  timerStartMs: number;
  timerEndMs: number;
  storedGold: number;
  storedAether: number;
  /** Last moment production was accounted for. */
  lastProductionMs: number;
}

export interface TrainingQueueItem {
  id: string;
  troopId: string;
  /** Null until this item reaches the front of its hall's queue. */
  startedMs: number | null;
  endMs: number | null;
  /** Index of the Training Hall that owns this item. */
  hallIndex: number;
}

export interface ResearchProject {
  troopId: string;
  toLevel: number;
  startMs: number;
  endMs: number;
}

export interface RaidRecord {
  crests: number;
  bestDestructionPercent: number;
  firstWinClaimed: boolean;
  wins: number;
  attempts: number;
}

export interface QuestProgress {
  progress: number;
  claimed: boolean;
}

export interface WorldTotals {
  raidsPlayed: number;
  raidsWon: number;
  crestsEarned: number;
  troopsTrained: number;
  troopsTrainedById: Record<string, number>;
  researchCompleted: number;
  goldCollected: number;
  aetherCollected: number;
  aetherSpentOnTroops: number;
  wallsPlaced: number;
  buildingUpgradesByRole: Record<string, number>;
  destroyedByRole: Record<string, number>;
  lootGold: number;
  lootAether: number;
}

export interface TutorialState {
  step: number;
  completed: boolean;
  skipped: boolean;
}

export interface WorldState {
  createdMs: number;
  lastActiveMs: number;
  profile: { name: string; kingdomLevel: number; xp: number };
  citadelLevel: number;
  resources: { gold: number; aether: number; crests: number };
  buildings: BuildingInstance[];
  /** troopId -> count sitting in the army camps. */
  army: Record<string, number>;
  lastArmy: Record<string, number>;
  troopLevels: Record<string, number>;
  trainingQueue: TrainingQueueItem[];
  research: ResearchProject | null;
  /** Brewed spells available for the next raid. */
  spells: Record<string, number>;
  raidRecords: Record<string, RaidRecord>;
  quests: Record<string, QuestProgress>;
  totals: WorldTotals;
  tutorial: TutorialState;
  /** Enemy bases unlocked/seen, for the raid map UI. */
  seenBases: string[];
}

/* ------------------------------------------------------------------------------------------- *
 * Construction of a fresh kingdom
 * ------------------------------------------------------------------------------------------- */

function emptyTotals(): WorldTotals {
  return {
    raidsPlayed: 0,
    raidsWon: 0,
    crestsEarned: 0,
    troopsTrained: 0,
    troopsTrainedById: {},
    researchCompleted: 0,
    goldCollected: 0,
    aetherCollected: 0,
    aetherSpentOnTroops: 0,
    wallsPlaced: 0,
    buildingUpgradesByRole: {},
    destroyedByRole: {},
    lootGold: 0,
    lootAether: 0,
  };
}

function instance(
  typeId: string,
  tileX: number,
  tileZ: number,
  level: number,
  now: number,
  rotation = 0,
): BuildingInstance {
  return {
    id: nextId('b'),
    typeId,
    level,
    tileX,
    tileZ,
    rotation,
    state: 'complete',
    timerStartMs: 0,
    timerEndMs: 0,
    storedGold: 0,
    storedAether: 0,
    lastProductionMs: now,
  };
}

/**
 * The starter village. Deliberately sparse so the tutorial has room to place its own buildings,
 * and centred on the island so the opening camera framing reads well.
 */
export function createStarterBuildings(now: number): BuildingInstance[] {
  const c = Math.floor(MAP_TILES / 2); // 26
  return [
    instance('citadelCore', c - 2, c - 2, 1, now),
    instance('goldMine', c - 8, c - 6, 1, now),
    instance('aetherWell', c + 5, c - 6, 1, now),
    instance('trainingHall', c - 8, c + 3, 1, now),
    instance('armyCamp', c + 4, c + 3, 1, now),
    instance('builderLodge', c - 1, c + 5, 1, now),
    instance('cannonTurret', c - 8, c - 1, 1, now),
    instance('decoTree', c - 11, c - 10, 1, now),
    instance('decoTree', c + 9, c + 8, 1, now),
    instance('decoShrub', c + 10, c - 9, 1, now),
    instance('decoFlowers', c - 11, c + 8, 1, now),
    instance('decoLantern', c - 3, c + 4, 1, now),
    instance('decoLantern', c + 3, c + 4, 1, now),
  ];
}

export function createWorldState(now: number): WorldState {
  const troopLevels: Record<string, number> = {};
  for (const troop of TROOP_LIST) troopLevels[troop.id] = 1;

  const quests: Record<string, QuestProgress> = {};
  for (const quest of QUESTS) quests[quest.id] = { progress: 0, claimed: false };

  return {
    createdMs: now,
    lastActiveMs: now,
    profile: { name: 'Skywright', kingdomLevel: 1, xp: 0 },
    citadelLevel: 1,
    resources: { gold: ECONOMY.startingGold, aether: ECONOMY.startingAether, crests: 0 },
    buildings: createStarterBuildings(now),
    army: {},
    lastArmy: {},
    troopLevels,
    trainingQueue: [],
    research: null,
    spells: {},
    raidRecords: {},
    quests,
    totals: emptyTotals(),
    tutorial: { step: 0, completed: false, skipped: false },
    seenBases: [],
  };
}

/* ------------------------------------------------------------------------------------------- *
 * Queries
 * ------------------------------------------------------------------------------------------- */

export function footprintOf(inst: BuildingInstance): TileRect {
  const def = getBuilding(inst.typeId);
  const { w, h } = rotatedFootprint(def.footprint.w, def.footprint.h, inst.rotation);
  return { x: inst.tileX, z: inst.tileZ, w, h };
}

export function footprintFor(typeId: string, tileX: number, tileZ: number, rotation: number): TileRect {
  const def = getBuilding(typeId);
  const { w, h } = rotatedFootprint(def.footprint.w, def.footprint.h, rotation);
  return { x: tileX, z: tileZ, w, h };
}

export function findBuilding(world: WorldState, id: string): BuildingInstance | undefined {
  return world.buildings.find((b) => b.id === id);
}

export function buildingsOfType(world: WorldState, typeId: string): BuildingInstance[] {
  return world.buildings.filter((b) => b.typeId === typeId);
}

export function buildingsWithRole(world: WorldState, role: BuildingRole): BuildingInstance[] {
  return world.buildings.filter((b) => getBuilding(b.typeId).role === role);
}

export function citadel(world: WorldState): BuildingInstance | undefined {
  return world.buildings.find((b) => b.typeId === 'citadelCore');
}

export function buildableArea(world: WorldState): TileRect {
  return buildableRect(getCitadelLevel(world.citadelLevel).buildableTiles, MAP_TILES);
}

/** Total builders owned = number of completed Builder Lodges. */
export function totalBuilders(world: WorldState): number {
  return world.buildings.filter((b) => b.typeId === 'builderLodge' && b.state === 'complete').length;
}

export function busyBuilders(world: WorldState): number {
  return world.buildings.filter((b) => b.state === 'constructing' || b.state === 'upgrading').length;
}

export function freeBuilders(world: WorldState): number {
  return Math.max(0, totalBuilders(world) - busyBuilders(world));
}

/** Global storage capacity = Citadel base + every completed vault/reservoir. */
export function storageCapacity(world: WorldState): { gold: number; aether: number } {
  let gold = 0;
  let aether = 0;
  for (const b of world.buildings) {
    if (b.state !== 'complete') continue;
    const lv = getBuildingLevel(b.typeId, b.level);
    if (lv.storage) {
      gold += lv.storage.gold;
      aether += lv.storage.aether;
    }
  }
  // A brand new kingdom always has somewhere to put its starting resources.
  return {
    gold: Math.max(gold, ECONOMY.baseStorageGold),
    aether: Math.max(aether, ECONOMY.baseStorageAether),
  };
}

export function armyCapacity(world: WorldState): number {
  let housing = 0;
  for (const b of world.buildings) {
    if (b.state !== 'complete') continue;
    const lv = getBuildingLevel(b.typeId, b.level);
    housing += lv.housing ?? 0;
  }
  return housing;
}

export function armyHousingUsed(world: WorldState): number {
  let used = 0;
  for (const [troopId, count] of Object.entries(world.army)) {
    const troop = TROOP_LIST.find((t) => t.id === troopId);
    if (!troop) continue;
    used += troop.housing * count;
  }
  return used;
}

/** Housing already promised to troops still in the training queue. */
export function queuedHousing(world: WorldState): number {
  let used = 0;
  for (const item of world.trainingQueue) {
    const troop = TROOP_LIST.find((t) => t.id === item.troopId);
    if (troop) used += troop.housing;
  }
  return used;
}

export function trainingHalls(world: WorldState): BuildingInstance[] {
  return world.buildings.filter((b) => b.typeId === 'trainingHall' && b.state === 'complete');
}

export function researchSanctum(world: WorldState): BuildingInstance | undefined {
  return world.buildings.find((b) => b.typeId === 'researchSanctum' && b.state === 'complete');
}

/** Highest troop level the player can currently research, considering Citadel and Sanctum. */
export function troopLevelCap(world: WorldState, troopId: string): number {
  const troop = TROOP_LIST.find((t) => t.id === troopId);
  if (!troop) return 0;
  const citadelCap = troop.maxLevelByCitadel[world.citadelLevel - 1] ?? 0;
  const sanctum = researchSanctum(world);
  if (!sanctum) return Math.min(citadelCap, 1);
  const sanctumCap = getBuildingLevel('researchSanctum', sanctum.level).troopLevelCap ?? 1;
  return Math.max(1, Math.min(citadelCap, sanctumCap));
}

export function highestTrainingHallLevel(world: WorldState): number {
  return trainingHalls(world).reduce((max, hall) => Math.max(max, hall.level), 0);
}

export function isTroopUnlocked(world: WorldState, troopId: string): boolean {
  const troop = TROOP_LIST.find((t) => t.id === troopId);
  if (!troop) return false;
  return (
    world.citadelLevel >= troop.unlockCitadel && highestTrainingHallLevel(world) >= troop.unlockTrainingHall
  );
}

export function unlockedTroops(world: WorldState): string[] {
  return TROOP_LIST.filter((t) => isTroopUnlocked(world, t.id)).map((t) => t.id);
}

export function countOfType(world: WorldState, typeId: string): number {
  return world.buildings.reduce((n, b) => (b.typeId === typeId ? n + 1 : n), 0);
}

export interface PlacementCheck {
  ok: boolean;
  reason?: string;
}

/**
 * Placement rules: inside the buildable area, no overlap with another structure, and within
 * the build limit for the current Citadel level.
 */
export function canPlace(
  world: WorldState,
  typeId: string,
  tileX: number,
  tileZ: number,
  rotation: number,
  ignoreInstanceId?: string,
): PlacementCheck {
  const def = getBuilding(typeId);
  if (def.requiredCitadel > world.citadelLevel) {
    return { ok: false, reason: `Requires Citadel ${def.requiredCitadel}` };
  }
  const rect = footprintFor(typeId, tileX, tileZ, rotation);
  const area = buildableArea(world);
  if (!rectContainsRect(area, rect)) {
    return { ok: false, reason: 'Outside the buildable island' };
  }
  for (const other of world.buildings) {
    if (other.id === ignoreInstanceId) continue;
    if (rectsIntersect(rect, footprintOf(other))) {
      return { ok: false, reason: `Blocked by ${getBuilding(other.typeId).name}` };
    }
  }
  if (!ignoreInstanceId) {
    const limit = buildLimitFor(typeId, world.citadelLevel);
    if (countOfType(world, typeId) >= limit) {
      return { ok: false, reason: `Limit ${limit} at Citadel ${world.citadelLevel}` };
    }
  }
  return { ok: true };
}

/** Buildings the player may currently open the build menu on. */
export function availableBuildings(world: WorldState): BuildingDef[] {
  return BUILDING_LIST.filter((def) => def.requiredCitadel <= world.citadelLevel && buildLimitFor(def.id, world.citadelLevel) > 0);
}

export function nextLevelFor(world: WorldState, inst: BuildingInstance): number | null {
  const cap = maxLevelFor(inst.typeId, world.citadelLevel);
  if (inst.level >= cap) return null;
  return inst.level + 1;
}

export function resourceAmount(world: WorldState, resource: ResourceKind): number {
  return resource === 'gold' ? world.resources.gold : world.resources.aether;
}

export function kingdomLevelForXp(xp: number): number {
  let level = 1;
  for (const threshold of ECONOMY.xpCurve) {
    if (xp >= threshold) level += 1;
    else break;
  }
  return level;
}

export function xpProgress(xp: number): { level: number; into: number; needed: number } {
  const level = kingdomLevelForXp(xp);
  const previous = level >= 2 ? (ECONOMY.xpCurve[level - 2] ?? 0) : 0;
  const next = ECONOMY.xpCurve[level - 1];
  if (next === undefined) return { level, into: 1, needed: 1 };
  return { level, into: xp - previous, needed: next - previous };
}

export function isMaxCitadel(world: WorldState): boolean {
  return world.citadelLevel >= MAX_CITADEL_LEVEL;
}
