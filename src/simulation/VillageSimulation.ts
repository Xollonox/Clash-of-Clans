import { getBuilding } from '../content/buildings';
import { ECONOMY } from '../content/economy';
import { getTroop } from '../content/troops';
import { HOUR_MS } from '../utils/time';
import { clamp } from '../utils/math';
import { ConstructionSystem } from './ConstructionSystem';
import { EconomySystem } from './EconomySystem';
import { ProgressionSystem } from './ProgressionSystem';
import { QuestSystem } from './QuestSystem';
import { ResearchSystem } from './ResearchSystem';
import type { SimContext } from './SimContext';
import { TrainingSystem } from './TrainingSystem';
import { armyCapacity, armyHousingUsed, type WorldState } from './WorldState';

export interface OfflineSummary {
  elapsedMs: number;
  cappedMs: number;
  goldProduced: number;
  aetherProduced: number;
  buildingsCompleted: string[];
  researchCompleted: string | null;
  troopsTrained: number;
  anything: boolean;
}

/**
 * The village-side simulation facade. It owns the sub-systems, drives their timers from a
 * single tick, and is the only thing the UI talks to for village commands.
 */
export class VillageSimulation {
  readonly economy: EconomySystem;
  readonly construction: ConstructionSystem;
  readonly training: TrainingSystem;
  readonly research: ResearchSystem;
  readonly progression: ProgressionSystem;
  readonly quests: QuestSystem;

  private accumulatorMs = 0;

  constructor(private readonly ctx: SimContext) {
    this.economy = new EconomySystem(ctx);
    this.construction = new ConstructionSystem(ctx, this.economy);
    this.training = new TrainingSystem(ctx, this.economy);
    this.research = new ResearchSystem(ctx, this.economy);
    this.progression = new ProgressionSystem(ctx, this.construction);
    this.quests = new QuestSystem(ctx, this.economy, this.progression);

    // XP awarded by any system funnels through progression.
    ctx.bus.on('xp:gained', ({ amount }) => this.progression.addXp(amount));
  }

  get world(): WorldState {
    return this.ctx.world;
  }

  get context(): SimContext {
    return this.ctx;
  }

  /**
   * Village tick. Timers are absolute so this is safe to call at any cadence; the throttle
   * simply avoids doing storage maths sixty times a second.
   */
  update(deltaMs: number): void {
    this.accumulatorMs += deltaMs;
    if (this.accumulatorMs < 200) return;
    this.accumulatorMs = 0;
    const now = this.ctx.now();
    this.economy.advanceProduction(now);
    this.construction.completeExpiredTimers(now);
    this.training.tick(now);
    this.research.tick(now);
    this.quests.tick();
    this.ctx.world.lastActiveMs = now;
  }

  /** Forces a full recalculation, used right after load and after a battle. */
  syncNow(): void {
    const now = this.ctx.now();
    this.economy.advanceProduction(now);
    this.construction.completeExpiredTimers(now);
    this.training.tick(now);
    this.research.tick(now);
    this.quests.tick();
    this.economy.emitChanged();
    this.ctx.bus.emit('army:changed', {
      used: armyHousingUsed(this.ctx.world),
      capacity: armyCapacity(this.ctx.world),
    });
  }

  /**
   * Catches a returning player up. Production is capped at 8 hours; construction, research and
   * training simply resolve against their absolute timestamps.
   */
  applyOfflineProgress(): OfflineSummary {
    const { world } = this.ctx;
    const now = this.ctx.now();
    const rawElapsed = now - world.lastActiveMs;
    const elapsed = Number.isFinite(rawElapsed) ? Math.max(0, rawElapsed) : 0;
    const capped = clamp(elapsed, 0, ECONOMY.offlineCapHours * HOUR_MS);

    const goldBefore = world.resources.gold + this.storedTotal('gold');
    const aetherBefore = world.resources.aether + this.storedTotal('aether');
    const pendingBefore = world.buildings
      .filter((b) => b.state !== 'complete')
      .map((b) => ({ id: b.id, typeId: b.typeId }));
    const researchBefore = world.research ? world.research.troopId : null;
    const trainedBefore = world.totals.troopsTrained;

    this.economy.advanceProduction(now, capped);
    this.construction.completeExpiredTimers(now);
    this.training.tick(now);
    this.research.tick(now);
    this.quests.tick();
    world.lastActiveMs = now;

    const goldAfter = world.resources.gold + this.storedTotal('gold');
    const aetherAfter = world.resources.aether + this.storedTotal('aether');
    const stillPending = new Set(world.buildings.filter((b) => b.state !== 'complete').map((b) => b.id));
    const completed = pendingBefore
      .filter((entry) => !stillPending.has(entry.id))
      .map((entry) => getBuilding(entry.typeId).name);
    const researchDone = researchBefore && !world.research ? getTroop(researchBefore).name : null;

    const summary: OfflineSummary = {
      elapsedMs: elapsed,
      cappedMs: capped,
      goldProduced: Math.max(0, Math.floor(goldAfter - goldBefore)),
      aetherProduced: Math.max(0, Math.floor(aetherAfter - aetherBefore)),
      buildingsCompleted: completed,
      researchCompleted: researchDone,
      troopsTrained: Math.max(0, world.totals.troopsTrained - trainedBefore),
      anything: false,
    };
    summary.anything =
      summary.goldProduced > 0 ||
      summary.aetherProduced > 0 ||
      summary.buildingsCompleted.length > 0 ||
      summary.researchCompleted !== null ||
      summary.troopsTrained > 0;
    return summary;
  }

  private storedTotal(resource: 'gold' | 'aether'): number {
    let total = 0;
    for (const b of this.ctx.world.buildings) {
      total += resource === 'gold' ? b.storedGold : b.storedAether;
    }
    return total;
  }

  /** Dev helper: finish every running timer at once. */
  completeAllTimers(): void {
    const now = this.ctx.now();
    for (const b of this.ctx.world.buildings) {
      if (b.state !== 'complete') b.timerEndMs = now;
    }
    for (const item of this.ctx.world.trainingQueue) {
      if (item.endMs !== null) item.endMs = now;
    }
    if (this.ctx.world.research) this.ctx.world.research.endMs = now;
    this.syncNow();
  }
}
