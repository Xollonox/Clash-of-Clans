import { getBuilding, getBuildingLevel } from '../content/buildings';
import { ECONOMY } from '../content/economy';
import { getEnemyBase } from '../content/enemyBases';
import type { EconomySystem } from './EconomySystem';
import type { SimContext } from './SimContext';
import type { BattleResultSummary } from './entities/BattleEntities';

/**
 * Loot bookkeeping and post-raid rewards.
 *
 * Loot is credited progressively while a raid runs: each building carries a share of the base's
 * total and releases it in proportion to the damage it has taken.
 */
export function lootForPlacement(buildingId: string, level: number): { gold: number; aether: number } {
  const def = getBuilding(buildingId);
  if (def.lootFraction <= 0) return { gold: 0, aether: 0 };
  const lv = getBuildingLevel(buildingId, level);
  const fill = 0.7;
  let gold = 0;
  let aether = 0;
  if (lv.production) {
    const amount = lv.production.capacity * fill * def.lootFraction;
    if (lv.production.resource === 'gold') gold += amount;
    else aether += amount;
  }
  if (lv.storage) {
    gold += lv.storage.gold * fill * def.lootFraction;
    aether += lv.storage.aether * fill * def.lootFraction;
  }
  return { gold: Math.round(gold), aether: Math.round(aether) };
}

export class RewardSystem {
  constructor(
    private readonly ctx: SimContext,
    private readonly economy: EconomySystem,
  ) {}

  /** Applies a finished raid to the persistent world: loot, records, XP and crest tokens. */
  applyBattleResult(summary: BattleResultSummary): BattleResultSummary {
    const { world } = this.ctx;
    const base = getEnemyBase(summary.baseId);

    const record = world.raidRecords[summary.baseId] ?? {
      crests: 0,
      bestDestructionPercent: 0,
      firstWinClaimed: false,
      wins: 0,
      attempts: 0,
    };
    world.raidRecords[summary.baseId] = record;

    record.attempts += 1;
    world.totals.raidsPlayed += 1;

    const won = summary.crests > 0;
    if (won) {
      record.wins += 1;
      world.totals.raidsWon += 1;
    }
    record.crests = Math.max(record.crests, summary.crests);
    record.bestDestructionPercent = Math.max(record.bestDestructionPercent, summary.destructionPercent);

    const firstWin = won && !record.firstWinClaimed;
    let crestTokens = 0;
    if (firstWin) {
      record.firstWinClaimed = true;
      crestTokens = base.firstWinCrestTokens;
    }

    const awarded = this.economy.award(summary.lootGold, summary.lootAether, crestTokens);
    world.totals.lootGold += awarded.gold;
    world.totals.lootAether += awarded.aether;
    world.totals.crestsEarned += summary.crests;

    for (const [role, count] of Object.entries(summary.destroyedByRole)) {
      world.totals.destroyedByRole[role] = (world.totals.destroyedByRole[role] ?? 0) + count;
    }

    const xp = summary.crests * ECONOMY.xpPerCrest + Math.round(summary.destructionPercent / 5);
    if (xp > 0) this.ctx.bus.emit('xp:gained', { amount: xp });

    if (!world.seenBases.includes(summary.baseId)) world.seenBases.push(summary.baseId);

    return { ...summary, firstWin, crestTokens, xp, lootGold: awarded.gold, lootAether: awarded.aether };
  }

  bestResultFor(baseId: string): { crests: number; destruction: number } | null {
    const record = this.ctx.world.raidRecords[baseId];
    if (!record || record.attempts === 0) return null;
    return { crests: record.crests, destruction: record.bestDestructionPercent };
  }
}
