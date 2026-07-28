import { ContentError } from '../utils/assert';
import { MAP_TILES, inMapBounds } from '../utils/grid';
import type { BuildingDef, EnemyBaseDef, TroopDef } from './balanceTypes';
import { BUILDING_LIST, getBuilding, getBuildingLevel } from './buildings';
import { CITADEL_LEVELS, MAX_CITADEL_LEVEL } from './citadelProgression';
import { ECONOMY } from './economy';
import { ENEMY_BASES } from './enemyBases';
import { PROJECTILES } from './projectiles';
import { QUESTS } from './quests';
import { SPELLS } from './spells';
import { TROOP_LIST, TROOPS } from './troops';

/**
 * Startup + build-time content validation. Any issue here is a content authoring bug, so the
 * game refuses to boot into an inconsistent state and the unit tests fail the build.
 */

function validateBuilding(def: BuildingDef, issues: string[]): void {
  const where = `building "${def.id}"`;
  const maxLevel = Math.max(...def.maxLevelByCitadel);

  if (!def.name.trim()) issues.push(`${where}: missing display name`);
  if (!def.icon.trim()) issues.push(`${where}: missing icon key`);
  if (def.footprint.w < 1 || def.footprint.h < 1) issues.push(`${where}: invalid footprint`);
  if (def.footprint.w > 4 || def.footprint.h > 4) issues.push(`${where}: footprint larger than 4 tiles`);
  if (def.levels.length !== maxLevel) {
    issues.push(`${where}: has ${def.levels.length} level records but Citadel caps allow ${maxLevel}`);
  }
  if (maxLevel < 1) issues.push(`${where}: never reachable (all Citadel caps are 0)`);

  for (let i = 1; i < def.limits.length; i++) {
    if ((def.limits[i] ?? 0) < (def.limits[i - 1] ?? 0)) {
      issues.push(`${where}: build limit decreases from Citadel ${i} to ${i + 1}`);
    }
    if ((def.maxLevelByCitadel[i] ?? 0) < (def.maxLevelByCitadel[i - 1] ?? 0)) {
      issues.push(`${where}: max level decreases from Citadel ${i} to ${i + 1}`);
    }
  }

  const firstAvailable = def.limits.findIndex((l) => l > 0) + 1;
  if (firstAvailable === 0) issues.push(`${where}: build limit is 0 at every Citadel level`);
  else if (firstAvailable !== def.requiredCitadel) {
    issues.push(
      `${where}: requiredCitadel ${def.requiredCitadel} does not match first non-zero build limit (${firstAvailable})`,
    );
  }

  let previousCost = -1;
  def.levels.forEach((lv, index) => {
    const at = `${where} level ${lv.level}`;
    if (lv.level !== index + 1) issues.push(`${at}: level index mismatch`);
    if (!Number.isFinite(lv.health) || lv.health <= 0) issues.push(`${at}: invalid health ${lv.health}`);
    if (lv.costGold < 0 || lv.costAether < 0) issues.push(`${at}: negative cost`);
    if (!Number.isFinite(lv.buildSeconds) || lv.buildSeconds < 0) issues.push(`${at}: invalid buildSeconds`);
    if (lv.requiredCitadel < 1 || lv.requiredCitadel > MAX_CITADEL_LEVEL) {
      issues.push(`${at}: requiredCitadel ${lv.requiredCitadel} out of range`);
    }
    if (lv.xp < 0) issues.push(`${at}: negative xp`);
    const cost = lv.costGold + lv.costAether;
    if (lv.level > 1 && cost < previousCost) {
      issues.push(`${at}: total cost ${cost} is lower than level ${lv.level - 1} (${previousCost})`);
    }
    previousCost = cost;

    if (def.role === 'defence') {
      if (!lv.attack) issues.push(`${at}: defence is missing an attack profile`);
      else {
        if (lv.attack.damage <= 0) issues.push(`${at}: attack damage must be positive`);
        if (lv.attack.attackInterval <= 0) issues.push(`${at}: attackInterval must be positive`);
        if (lv.attack.range <= 0) issues.push(`${at}: range must be positive`);
        if (lv.attack.minRange !== undefined && lv.attack.minRange >= lv.attack.range) {
          issues.push(`${at}: minRange must be smaller than range`);
        }
        if (!['ground', 'air', 'both'].includes(lv.attack.targets)) {
          issues.push(`${at}: invalid target class "${lv.attack.targets}"`);
        }
        if (!PROJECTILES[lv.attack.projectile]) {
          issues.push(`${at}: unknown projectile "${lv.attack.projectile}"`);
        }
      }
    }
    if (def.role === 'trap') {
      if (!lv.trap) issues.push(`${at}: trap is missing a trap profile`);
      else {
        if (lv.trap.triggerRadius <= 0) issues.push(`${at}: triggerRadius must be positive`);
        if (lv.trap.radius <= 0) issues.push(`${at}: radius must be positive`);
      }
      if (!def.hidden) issues.push(`${where}: traps must be hidden`);
    }
    if (def.role === 'producer') {
      if (!lv.production) issues.push(`${at}: producer is missing a production profile`);
      else {
        if (lv.production.perHour <= 0) issues.push(`${at}: production rate must be positive`);
        if (lv.production.capacity <= 0) issues.push(`${at}: production capacity must be positive`);
      }
    }
    if (def.role === 'storage' && !lv.storage) issues.push(`${at}: storage building is missing a storage profile`);
    if (def.role === 'camp' && (lv.housing ?? 0) <= 0) issues.push(`${at}: army camp needs positive housing`);
    if (def.role === 'barracks' && (lv.queueSlots ?? 0) <= 0) issues.push(`${at}: barracks needs queue slots`);
    if (def.role === 'research' && (lv.troopLevelCap ?? 0) <= 0) issues.push(`${at}: sanctum needs a troop level cap`);
    if (def.upgradesInto && !BUILDING_LIST.some((b) => b.id === def.upgradesInto)) {
      issues.push(`${where}: upgradesInto references unknown building "${def.upgradesInto}"`);
    }
  });
}

function validateTroop(def: TroopDef, issues: string[]): void {
  const where = `troop "${def.id}"`;
  const maxLevel = Math.max(...def.maxLevelByCitadel);

  if (def.levels.length !== maxLevel) {
    issues.push(`${where}: has ${def.levels.length} level records but caps allow ${maxLevel}`);
  }
  if (def.housing <= 0) issues.push(`${where}: housing must be positive`);
  if (def.trainCostAether <= 0) issues.push(`${where}: training cost must be positive`);
  if (def.trainSeconds <= 0) issues.push(`${where}: training time must be positive`);
  if (def.speed <= 0) issues.push(`${where}: speed must be positive`);
  if (def.attackInterval <= 0) issues.push(`${where}: attack interval must be positive`);
  if (def.attackRange <= 0) issues.push(`${where}: attack range must be positive`);
  if (def.minRange !== undefined && def.minRange >= def.attackRange) {
    issues.push(`${where}: minRange must be smaller than attackRange`);
  }
  if (def.projectile && !PROJECTILES[def.projectile]) {
    issues.push(`${where}: unknown projectile "${def.projectile}"`);
  }
  if (def.attackRange > 1.2 && !def.projectile) {
    issues.push(`${where}: ranged troop needs a projectile`);
  }
  if (def.unlockCitadel < 1 || def.unlockCitadel > MAX_CITADEL_LEVEL) {
    issues.push(`${where}: unlockCitadel out of range`);
  }
  if (def.unlockTrainingHall < 1) issues.push(`${where}: unlockTrainingHall must be at least 1`);

  const trainingHallCapAtUnlock = getBuilding('trainingHall').maxLevelByCitadel[def.unlockCitadel - 1] ?? 0;
  if (def.unlockTrainingHall > trainingHallCapAtUnlock) {
    issues.push(
      `${where}: needs Training Hall ${def.unlockTrainingHall} but Citadel ${def.unlockCitadel} only allows ${trainingHallCapAtUnlock}`,
    );
  }

  const firstUnlockedTier = def.maxLevelByCitadel.findIndex((l) => l > 0) + 1;
  if (firstUnlockedTier !== def.unlockCitadel) {
    issues.push(
      `${where}: unlockCitadel ${def.unlockCitadel} does not match first non-zero level cap (${firstUnlockedTier})`,
    );
  }

  // The maximum troop level must actually be reachable at Citadel 5 with a maxed Sanctum.
  const sanctumCap = getBuilding('researchSanctum').maxLevelByCitadel[MAX_CITADEL_LEVEL - 1] ?? 0;
  const sanctumTroopCap = getBuildingLevel('researchSanctum', sanctumCap).troopLevelCap ?? 0;
  const citadelCap = def.maxLevelByCitadel[MAX_CITADEL_LEVEL - 1] ?? 0;
  if (Math.min(sanctumTroopCap, citadelCap) < maxLevel) {
    issues.push(
      `${where}: max level ${maxLevel} unreachable at Citadel 5 (Sanctum cap ${sanctumTroopCap}, Citadel cap ${citadelCap})`,
    );
  }

  let previousResearch = -1;
  def.levels.forEach((lv, index) => {
    const at = `${where} level ${lv.level}`;
    if (lv.level !== index + 1) issues.push(`${at}: level index mismatch`);
    if (!Number.isFinite(lv.health) || lv.health <= 0) issues.push(`${at}: invalid health`);
    if (!Number.isFinite(lv.damage) || lv.damage <= 0) issues.push(`${at}: invalid damage`);
    if (def.special === 'healPulse' && (!lv.heal || lv.heal <= 0)) issues.push(`${at}: healer needs heal value`);
    if (lv.researchAether < 0 || lv.researchSeconds < 0) issues.push(`${at}: negative research values`);
    if (lv.level > 1) {
      if (lv.researchAether <= 0) issues.push(`${at}: research cost must be positive above level 1`);
      if (lv.researchAether < previousResearch) issues.push(`${at}: research cost decreased`);
      if (lv.health <= (def.levels[index - 1]?.health ?? 0)) issues.push(`${at}: health did not increase`);
    }
    previousResearch = lv.researchAether;
  });

  if (def.steering.separation <= 0) issues.push(`${where}: separation must be positive`);
  if (def.steering.wallDamageMultiplier <= 0) issues.push(`${where}: wall damage multiplier must be positive`);
  if (def.movement === 'air' && def.steering.clearance > 0) {
    issues.push(`${where}: air troops should not require ground clearance`);
  }
}

function validateEnemyBase(base: EnemyBaseDef, issues: string[]): void {
  const where = `enemy base "${base.id}"`;
  const occupied = new Map<number, string>();

  if (base.placements.length === 0) issues.push(`${where}: has no placements`);
  let hasCitadel = false;

  for (const p of base.placements) {
    const def = BUILDING_LIST.find((b) => b.id === p.buildingId);
    if (!def) {
      issues.push(`${where}: unknown building "${p.buildingId}"`);
      continue;
    }
    if (def.role === 'citadel') hasCitadel = true;
    if (def.requiredCitadel > base.citadelLevel) {
      issues.push(`${where}: contains ${def.id} which requires Citadel ${def.requiredCitadel}`);
    }
    const cap = def.maxLevelByCitadel[base.citadelLevel - 1] ?? 0;
    if (p.level < 1 || p.level > cap) {
      issues.push(`${where}: ${def.id} level ${p.level} exceeds Citadel ${base.citadelLevel} cap of ${cap}`);
    }
    const w = p.rotation % 2 === 0 ? def.footprint.w : def.footprint.h;
    const h = p.rotation % 2 === 0 ? def.footprint.h : def.footprint.w;
    for (let z = p.tileZ; z < p.tileZ + h; z++) {
      for (let x = p.tileX; x < p.tileX + w; x++) {
        if (!inMapBounds(x, z, MAP_TILES)) {
          issues.push(`${where}: ${def.id} at ${p.tileX},${p.tileZ} leaves the map`);
          continue;
        }
        const key = z * MAP_TILES + x;
        const existing = occupied.get(key);
        if (existing) {
          issues.push(`${where}: ${def.id} at ${p.tileX},${p.tileZ} overlaps ${existing} on tile ${x},${z}`);
        } else {
          occupied.set(key, `${def.id}@${p.tileX},${p.tileZ}`);
        }
      }
    }
  }

  if (!hasCitadel) issues.push(`${where}: has no Citadel Core`);
  if (base.requiredCitadel < 1 || base.requiredCitadel > MAX_CITADEL_LEVEL) {
    issues.push(`${where}: requiredCitadel out of range`);
  }
  if (base.suggestedArmy <= 0) issues.push(`${where}: suggestedArmy must be positive`);
  if (base.firstWinCrestTokens <= 0) issues.push(`${where}: firstWinCrestTokens must be positive`);
  if (base.loot.gold < 0 || base.loot.aether < 0) issues.push(`${where}: negative loot`);
}

function validateQuests(issues: string[]): void {
  const seen = new Set<string>();
  for (const quest of QUESTS) {
    if (seen.has(quest.id)) issues.push(`duplicate quest id "${quest.id}"`);
    seen.add(quest.id);
    if (quest.requiredCitadel < 1 || quest.requiredCitadel > MAX_CITADEL_LEVEL) {
      issues.push(`quest "${quest.id}": requiredCitadel out of range`);
    }
    const rewardTotal =
      (quest.rewards.gold ?? 0) + (quest.rewards.aether ?? 0) + (quest.rewards.xp ?? 0) + (quest.rewards.crests ?? 0);
    if (rewardTotal <= 0) issues.push(`quest "${quest.id}": has no reward`);
    const goal = quest.goal;
    if (goal.kind === 'buildCount' && !BUILDING_LIST.some((b) => b.id === goal.buildingId)) {
      issues.push(`quest "${quest.id}": unknown building "${goal.buildingId}"`);
    }
    if (goal.kind === 'trainSpecificTroop' && !TROOPS[goal.troopId]) {
      issues.push(`quest "${quest.id}": unknown troop "${goal.troopId}"`);
    }
    if (goal.kind === 'citadelLevel' && (goal.level < 2 || goal.level > MAX_CITADEL_LEVEL)) {
      issues.push(`quest "${quest.id}": citadel goal out of range`);
    }
  }
}

function validateProgression(issues: string[]): void {
  if (CITADEL_LEVELS.length !== MAX_CITADEL_LEVEL) issues.push('Citadel progression must have 5 levels');
  let previousTiles = 0;
  for (const level of CITADEL_LEVELS) {
    const where = `Citadel ${level.level}`;
    if (level.buildableTiles <= previousTiles) issues.push(`${where}: buildable area did not grow`);
    if (level.buildableTiles > MAP_TILES) issues.push(`${where}: buildable area larger than the map`);
    previousTiles = level.buildableTiles;
    if (level.level > 1 && level.costGold <= 0) issues.push(`${where}: needs a gold cost`);
    if (level.level > 1 && level.buildSeconds <= 0) issues.push(`${where}: needs a build duration`);
    if (level.armyCapacity <= 0) issues.push(`${where}: army capacity must be positive`);
  }

  // Every building/troop must be introduced by Citadel 5.
  for (const def of BUILDING_LIST) {
    if (def.requiredCitadel > MAX_CITADEL_LEVEL) issues.push(`building "${def.id}" is never unlocked`);
  }
  for (const troop of TROOP_LIST) {
    if (troop.unlockCitadel > MAX_CITADEL_LEVEL) issues.push(`troop "${troop.id}" is never unlocked`);
  }
  if (TROOP_LIST.length !== 10) issues.push(`expected 10 troop classes, found ${TROOP_LIST.length}`);
  if (ENEMY_BASES.length < 15) issues.push(`expected at least 15 enemy bases, found ${ENEMY_BASES.length}`);

  for (const spell of SPELLS) {
    if (spell.unlockCitadel < 3) issues.push(`spell "${spell.id}": Spell Forge unlocks at Citadel 3`);
    if (spell.costAether <= 0) issues.push(`spell "${spell.id}": needs an aether cost`);
  }

  if (ECONOMY.startingGold <= 0 || ECONOMY.startingAether <= 0) issues.push('starting resources must be positive');
  if (ECONOMY.trainingRefundFraction < 0 || ECONOMY.trainingRefundFraction > 1) {
    issues.push('training refund fraction must be between 0 and 1');
  }
  if (ECONOMY.xpCurve.some((v, i) => i > 0 && v <= (ECONOMY.xpCurve[i - 1] ?? 0))) {
    issues.push('xp curve must be strictly increasing');
  }
}

/** Returns every content problem found. An empty array means the content is coherent. */
export function collectContentIssues(): string[] {
  const issues: string[] = [];

  const seenBuildings = new Set<string>();
  for (const def of BUILDING_LIST) {
    if (seenBuildings.has(def.id)) issues.push(`duplicate building id "${def.id}"`);
    seenBuildings.add(def.id);
    validateBuilding(def, issues);
  }

  const seenTroops = new Set<string>();
  for (const def of TROOP_LIST) {
    if (seenTroops.has(def.id)) issues.push(`duplicate troop id "${def.id}"`);
    seenTroops.add(def.id);
    validateTroop(def, issues);
  }

  const seenBases = new Set<string>();
  for (const base of ENEMY_BASES) {
    if (seenBases.has(base.id)) issues.push(`duplicate enemy base id "${base.id}"`);
    seenBases.add(base.id);
    validateEnemyBase(base, issues);
  }

  validateQuests(issues);
  validateProgression(issues);
  return issues;
}

/** Throws a `ContentError` if the content tables are inconsistent. Called during BOOT. */
export function validateContent(): void {
  const issues = collectContentIssues();
  if (issues.length > 0) {
    throw new ContentError(`Content validation failed with ${issues.length} issue(s)`, issues);
  }
}
