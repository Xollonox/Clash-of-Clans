import { getBuildingLevel } from '../content/buildings';
import { ECONOMY } from '../content/economy';
import { getTroop } from '../content/troops';
import { nextId } from '../utils/ids';
import type { EconomySystem } from './EconomySystem';
import type { SimContext } from './SimContext';
import {
  armyCapacity,
  armyHousingUsed,
  isTroopUnlocked,
  queuedHousing,
  trainingHalls,
  type TrainingQueueItem,
} from './WorldState';

export interface QueueResult {
  ok: boolean;
  queued: number;
  reason?: string;
}

/**
 * Troop training.
 *
 * One shared queue is fed by every completed Training Hall; the number of items training
 * simultaneously equals the sum of the halls' queue slots. Housing is reserved the moment a
 * troop is queued, which is what keeps the queue, the army and the raid loadout in agreement.
 */
export class TrainingSystem {
  constructor(
    private readonly ctx: SimContext,
    private readonly economy: EconomySystem,
  ) {}

  parallelSlots(): number {
    return trainingHalls(this.ctx.world).reduce(
      (n, hall) => n + (getBuildingLevel('trainingHall', hall.level).queueSlots ?? 0),
      0,
    );
  }

  housingAvailable(): number {
    const { world } = this.ctx;
    return armyCapacity(world) - armyHousingUsed(world) - queuedHousing(world);
  }

  queueBlockReason(troopId: string, count = 1): string | null {
    const { world } = this.ctx;
    if (!isTroopUnlocked(world, troopId)) return 'Troop not unlocked yet';
    if (this.parallelSlots() <= 0) return 'Build a Training Hall first';
    const troop = getTroop(troopId);
    if (this.housingAvailable() < troop.housing * count) return 'Not enough army housing';
    if (!this.economy.canAfford(0, troop.trainCostAether * count)) return 'Not enough aether';
    return null;
  }

  /** Queues up to `count` troops, stopping cleanly when housing or aether runs out. */
  queue(troopId: string, count = 1): QueueResult {
    const { world, bus } = this.ctx;
    const troop = getTroop(troopId);
    if (!isTroopUnlocked(world, troopId)) return { ok: false, queued: 0, reason: 'Troop not unlocked yet' };
    if (this.parallelSlots() <= 0) return { ok: false, queued: 0, reason: 'Build a Training Hall first' };

    let queued = 0;
    for (let i = 0; i < count; i++) {
      if (this.housingAvailable() < troop.housing) break;
      if (!this.economy.spend(0, troop.trainCostAether)) break;
      const item: TrainingQueueItem = {
        id: nextId('t'),
        troopId,
        startedMs: null,
        endMs: null,
        hallIndex: 0,
      };
      world.trainingQueue.push(item);
      world.totals.aetherSpentOnTroops += troop.trainCostAether;
      queued += 1;
    }
    if (queued === 0) {
      const reason = this.queueBlockReason(troopId, 1) ?? 'Cannot train right now';
      return { ok: false, queued: 0, reason };
    }
    this.assignSlots(this.ctx.now());
    bus.emit('training:queued', { troopId, count: queued });
    this.emitArmyChanged();
    return { ok: true, queued };
  }

  /** Cancels one queued troop and refunds the configured fraction of its aether. */
  cancel(itemId: string): { ok: boolean; refund: number; reason?: string } {
    const { world, bus } = this.ctx;
    const index = world.trainingQueue.findIndex((item) => item.id === itemId);
    if (index < 0) return { ok: false, refund: 0, reason: 'Not in the queue' };
    const item = world.trainingQueue[index]!;
    const troop = getTroop(item.troopId);
    const refund = Math.floor(troop.trainCostAether * ECONOMY.trainingRefundFraction);
    world.trainingQueue.splice(index, 1);
    this.economy.refund(0, refund);
    this.assignSlots(this.ctx.now());
    bus.emit('training:cancelled', { troopId: item.troopId, refund });
    this.emitArmyChanged();
    return { ok: true, refund };
  }

  /** Cancels every queued copy of a troop (used by the "-" button held down). */
  cancelLastOf(troopId: string): { ok: boolean; refund: number } {
    const { world } = this.ctx;
    for (let i = world.trainingQueue.length - 1; i >= 0; i--) {
      if (world.trainingQueue[i]!.troopId === troopId) {
        return this.cancel(world.trainingQueue[i]!.id) as { ok: boolean; refund: number };
      }
    }
    return { ok: false, refund: 0 };
  }

  /** Assigns start/end timestamps to the items currently occupying a training slot. */
  private assignSlots(now: number): void {
    const slots = this.parallelSlots();
    const { world } = this.ctx;
    world.trainingQueue.forEach((item, index) => {
      if (index < slots) {
        if (item.startedMs === null) {
          const troop = getTroop(item.troopId);
          item.startedMs = now;
          item.endMs = now + this.ctx.durationMs(troop.trainSeconds);
        }
      } else {
        item.startedMs = null;
        item.endMs = null;
      }
    });
  }

  /** Completes finished troops and moves them into the army camps. */
  tick(now: number): void {
    const { world, bus } = this.ctx;
    this.assignSlots(now);
    let paused = false;
    let changed = false;

    for (let guard = 0; guard < 512; guard++) {
      const index = world.trainingQueue.findIndex(
        (item) => item.endMs !== null && item.endMs <= now,
      );
      if (index < 0) break;
      const item = world.trainingQueue[index]!;
      const troop = getTroop(item.troopId);
      // Housing was reserved at queue time; this guard only matters if capacity shrank.
      if (armyHousingUsed(world) + troop.housing > armyCapacity(world)) {
        paused = true;
        break;
      }
      world.trainingQueue.splice(index, 1);
      world.army[item.troopId] = (world.army[item.troopId] ?? 0) + 1;
      world.totals.troopsTrained += 1;
      world.totals.troopsTrainedById[item.troopId] =
        (world.totals.troopsTrainedById[item.troopId] ?? 0) + 1;
      changed = true;
      bus.emit('training:completed', { troopId: item.troopId });
      this.assignSlots(now);
    }

    if (paused) bus.emit('training:paused', { reason: 'Army camps are full' });
    if (changed) this.emitArmyChanged();
  }

  /** Re-queues the composition used for the previous raid, as far as resources allow. */
  trainLastArmy(): QueueResult {
    const { world } = this.ctx;
    const wanted = world.lastArmy;
    if (!wanted || Object.keys(wanted).length === 0) {
      return { ok: false, queued: 0, reason: 'No previous army recorded' };
    }
    let queued = 0;
    for (const [troopId, target] of Object.entries(wanted)) {
      const have = world.army[troopId] ?? 0;
      const inQueue = world.trainingQueue.filter((i) => i.troopId === troopId).length;
      const missing = Math.max(0, target - have - inQueue);
      if (missing <= 0) continue;
      const result = this.queue(troopId, missing);
      queued += result.queued;
    }
    if (queued === 0) return { ok: false, queued: 0, reason: 'Nothing left to train' };
    return { ok: true, queued };
  }

  /** Disbands the standing army. Aether is deliberately not refunded. */
  clearArmy(): void {
    const { world } = this.ctx;
    world.army = {};
    this.emitArmyChanged();
  }

  /** Cancels the whole queue with refunds. */
  clearQueue(): number {
    const { world } = this.ctx;
    let refunded = 0;
    while (world.trainingQueue.length > 0) {
      const item = world.trainingQueue[world.trainingQueue.length - 1]!;
      refunded += this.cancel(item.id).refund;
    }
    return refunded;
  }

  activeItems(): TrainingQueueItem[] {
    const slots = this.parallelSlots();
    return this.ctx.world.trainingQueue.slice(0, slots);
  }

  remainingMs(item: TrainingQueueItem, now: number): number {
    if (item.endMs === null) return Number.POSITIVE_INFINITY;
    return Math.max(0, item.endMs - now);
  }

  private emitArmyChanged(): void {
    const { world, bus } = this.ctx;
    bus.emit('army:changed', { used: armyHousingUsed(world), capacity: armyCapacity(world) });
  }
}
