import type { QuestDef, QuestGoal } from '../content/balanceTypes';
import { getBuilding } from '../content/buildings';
import { QUESTS } from '../content/quests';
import type { EconomySystem } from './EconomySystem';
import type { ProgressionSystem } from './ProgressionSystem';
import type { SimContext } from './SimContext';
import { armyCapacity, type WorldState } from './WorldState';

export interface QuestView {
  def: QuestDef;
  progress: number;
  target: number;
  complete: boolean;
  claimed: boolean;
}

function goalTarget(goal: QuestGoal): number {
  switch (goal.kind) {
    case 'buildCount':
      return goal.count;
    case 'buildRole':
      return goal.count;
    case 'collectResource':
      return goal.amount;
    case 'upgradeRole':
      return goal.count;
    case 'trainTroops':
      return goal.count;
    case 'trainSpecificTroop':
      return goal.count;
    case 'armyCapacity':
      return goal.capacity;
    case 'winRaids':
      return goal.count;
    case 'earnCrests':
      return goal.count;
    case 'researchTroop':
      return goal.count;
    case 'citadelLevel':
      return goal.level;
    case 'placeWalls':
      return goal.count;
    case 'destroyRole':
      return goal.count;
    default:
      return 1;
  }
}

/**
 * Quest progress is *derived* from world state rather than incremented by callers, so it can
 * never drift out of sync with the thing it measures - including across a save/load cycle.
 */
function goalProgress(world: WorldState, goal: QuestGoal): number {
  switch (goal.kind) {
    case 'buildCount':
      return world.buildings.filter((b) => b.typeId === goal.buildingId && b.state === 'complete').length;
    case 'buildRole':
      return world.buildings.filter((b) => getBuilding(b.typeId).role === goal.role && b.state === 'complete')
        .length;
    case 'collectResource':
      return goal.resource === 'gold' ? world.totals.goldCollected : world.totals.aetherCollected;
    case 'upgradeRole':
      return world.totals.buildingUpgradesByRole[goal.role] ?? 0;
    case 'trainTroops':
      return world.totals.troopsTrained;
    case 'trainSpecificTroop':
      return world.totals.troopsTrainedById[goal.troopId] ?? 0;
    case 'armyCapacity':
      return armyCapacity(world);
    case 'winRaids':
      return world.totals.raidsWon;
    case 'earnCrests':
      return world.totals.crestsEarned;
    case 'researchTroop':
      return world.totals.researchCompleted;
    case 'citadelLevel':
      return world.citadelLevel;
    case 'placeWalls':
      return world.totals.wallsPlaced;
    case 'destroyRole':
      return world.totals.destroyedByRole[goal.role] ?? 0;
    default:
      return 0;
  }
}

export class QuestSystem {
  constructor(
    private readonly ctx: SimContext,
    private readonly economy: EconomySystem,
    private readonly progression: ProgressionSystem,
  ) {}

  /** Quests that are visible right now: unlocked by Citadel level and not yet claimed. */
  activeQuests(): QuestView[] {
    const { world } = this.ctx;
    return QUESTS.filter((quest) => quest.requiredCitadel <= world.citadelLevel)
      .map((quest) => this.view(quest))
      .filter((view) => !view.claimed);
  }

  allQuests(): QuestView[] {
    return QUESTS.map((quest) => this.view(quest));
  }

  view(quest: QuestDef): QuestView {
    const { world } = this.ctx;
    const record = world.quests[quest.id] ?? { progress: 0, claimed: false };
    const target = goalTarget(quest.goal);
    const progress = Math.min(target, goalProgress(world, quest.goal));
    return {
      def: quest,
      progress,
      target,
      complete: progress >= target,
      claimed: record.claimed,
    };
  }

  /** Refreshes cached progress and emits completion events once per quest. */
  tick(): void {
    const { world, bus } = this.ctx;
    for (const quest of QUESTS) {
      if (quest.requiredCitadel > world.citadelLevel) continue;
      const record = world.quests[quest.id] ?? { progress: 0, claimed: false };
      world.quests[quest.id] = record;
      const view = this.view(quest);
      if (view.progress !== record.progress) {
        record.progress = view.progress;
        bus.emit('quest:progress', { questId: quest.id, progress: view.progress, target: view.target });
        if (view.complete && !record.claimed) bus.emit('quest:completed', { questId: quest.id });
      }
    }
  }

  claimableCount(): number {
    return this.activeQuests().filter((view) => view.complete && !view.claimed).length;
  }

  claim(questId: string): { ok: boolean; reason?: string } {
    const { world, bus } = this.ctx;
    const quest = QUESTS.find((q) => q.id === questId);
    if (!quest) return { ok: false, reason: 'Unknown quest' };
    const record = world.quests[questId] ?? { progress: 0, claimed: false };
    world.quests[questId] = record;
    if (record.claimed) return { ok: false, reason: 'Already claimed' };
    const view = this.view(quest);
    if (!view.complete) return { ok: false, reason: 'Not finished yet' };

    record.claimed = true;
    this.economy.award(quest.rewards.gold ?? 0, quest.rewards.aether ?? 0, quest.rewards.crests ?? 0);
    if (quest.rewards.xp) this.progression.addXp(quest.rewards.xp);
    bus.emit('quest:claimed', { questId });
    return { ok: true };
  }

  claimAll(): number {
    let claimed = 0;
    for (const view of this.activeQuests()) {
      if (view.complete && !view.claimed && this.claim(view.def.id).ok) claimed += 1;
    }
    return claimed;
  }
}
