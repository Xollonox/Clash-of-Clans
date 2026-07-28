import type { ResourceKind } from '../content/balanceTypes';
import { getBuilding, getBuildingLevel } from '../content/buildings';
import { OFFLINE_CAP_MS } from '../utils/time';
import { clamp } from '../utils/math';
import type { SimContext } from './SimContext';
import { findBuilding, storageCapacity, type BuildingInstance, type WorldState } from './WorldState';

export interface CollectResult {
  gold: number;
  aether: number;
  wasted: number;
}

/**
 * Resource production, storage caps and spending.
 *
 * Production is accounted per building against absolute timestamps, so it behaves identically
 * whether the tab was open, backgrounded, or closed for hours.
 */
export class EconomySystem {
  constructor(private readonly ctx: SimContext) {}

  /**
   * Advances every producer up to `now`. Elapsed time is clamped so a clock jumped backwards
   * (or a wildly future timestamp) can never mint or destroy resources.
   */
  advanceProduction(now: number, maxElapsedMs = OFFLINE_CAP_MS): void {
    const { world } = this.ctx;
    for (const b of world.buildings) {
      if (b.state !== 'complete') {
        b.lastProductionMs = now;
        continue;
      }
      const level = getBuildingLevel(b.typeId, b.level);
      const production = level.production;
      if (!production) {
        b.lastProductionMs = now;
        continue;
      }
      if (!Number.isFinite(b.lastProductionMs) || b.lastProductionMs > now) {
        // Clock went backwards or the save was tampered with - resynchronise, award nothing.
        b.lastProductionMs = now;
        continue;
      }
      const elapsed = clamp(now - b.lastProductionMs, 0, maxElapsedMs);
      if (elapsed <= 0) continue;
      const scaled = elapsed * this.ctx.speedMultiplier;
      const produced = (production.perHour * scaled) / 3_600_000;
      const stored = production.resource === 'gold' ? b.storedGold : b.storedAether;
      const next = Math.min(production.capacity, stored + produced);
      if (production.resource === 'gold') b.storedGold = next;
      else b.storedAether = next;
      b.lastProductionMs = now;
    }
  }

  /** Fraction of a producer's internal storage that is full (0..1). */
  fillFraction(b: BuildingInstance): number {
    const level = getBuildingLevel(b.typeId, b.level);
    if (!level.production) return 0;
    const stored = level.production.resource === 'gold' ? b.storedGold : b.storedAether;
    return clamp(stored / level.production.capacity, 0, 1);
  }

  hasCollectable(b: BuildingInstance): boolean {
    return b.state === 'complete' && Math.floor(b.storedGold + b.storedAether) >= 1;
  }

  /** Moves one building's stored production into the kingdom's global storage. */
  collectFrom(buildingId: string): CollectResult {
    const { world, bus } = this.ctx;
    const b = findBuilding(world, buildingId);
    const result: CollectResult = { gold: 0, aether: 0, wasted: 0 };
    if (!b || b.state !== 'complete') return result;
    const caps = storageCapacity(world);

    if (b.storedGold >= 1) {
      const room = Math.max(0, caps.gold - world.resources.gold);
      const moved = Math.min(Math.floor(b.storedGold), room);
      result.gold = moved;
      result.wasted += Math.floor(b.storedGold) - moved;
      world.resources.gold += moved;
      b.storedGold -= moved;
      if (moved > 0) {
        world.totals.goldCollected += moved;
        bus.emit('resources:collected', { buildingId, resource: 'gold', amount: moved });
      }
    }
    if (b.storedAether >= 1) {
      const room = Math.max(0, caps.aether - world.resources.aether);
      const moved = Math.min(Math.floor(b.storedAether), room);
      result.aether = moved;
      result.wasted += Math.floor(b.storedAether) - moved;
      world.resources.aether += moved;
      b.storedAether -= moved;
      if (moved > 0) {
        world.totals.aetherCollected += moved;
        bus.emit('resources:collected', { buildingId, resource: 'aether', amount: moved });
      }
    }
    if (result.gold > 0 || result.aether > 0) this.emitChanged();
    else if (result.wasted > 0) bus.emit('resources:blocked', { reason: 'Storage is full' });
    return result;
  }

  /** Collects from every producer that has something waiting. */
  collectAll(): CollectResult {
    const total: CollectResult = { gold: 0, aether: 0, wasted: 0 };
    for (const b of [...this.ctx.world.buildings]) {
      if (!this.hasCollectable(b)) continue;
      const result = this.collectFrom(b.id);
      total.gold += result.gold;
      total.aether += result.aether;
      total.wasted += result.wasted;
    }
    return total;
  }

  canAfford(gold: number, aether: number): boolean {
    const { resources } = this.ctx.world;
    return resources.gold >= gold && resources.aether >= aether;
  }

  /** Storage must be able to *hold* a cost before an upgrade may start. */
  storageAllows(gold: number, aether: number): boolean {
    const caps = storageCapacity(this.ctx.world);
    return caps.gold >= gold && caps.aether >= aether;
  }

  /** Atomic spend. Returns false and changes nothing when the player cannot pay. */
  spend(gold: number, aether: number): boolean {
    if (gold < 0 || aether < 0) return false;
    if (!this.canAfford(gold, aether)) return false;
    const { resources } = this.ctx.world;
    resources.gold -= gold;
    resources.aether -= aether;
    // Defensive: resources must never go negative even with floating point drift.
    resources.gold = Math.max(0, resources.gold);
    resources.aether = Math.max(0, resources.aether);
    this.emitChanged();
    return true;
  }

  /** Awards resources, clamped to storage. Returns what actually landed. */
  award(gold: number, aether: number, crests = 0): { gold: number; aether: number; crests: number } {
    const { world } = this.ctx;
    const caps = storageCapacity(world);
    const goldGained = Math.max(0, Math.min(gold, caps.gold - world.resources.gold));
    const aetherGained = Math.max(0, Math.min(aether, caps.aether - world.resources.aether));
    world.resources.gold += goldGained;
    world.resources.aether += aetherGained;
    world.resources.crests += Math.max(0, crests);
    if (goldGained > 0 || aetherGained > 0 || crests > 0) this.emitChanged();
    return { gold: goldGained, aether: aetherGained, crests: Math.max(0, crests) };
  }

  refund(gold: number, aether: number): void {
    this.award(gold, aether, 0);
  }

  missingResourceLabel(gold: number, aether: number): string | null {
    const { resources } = this.ctx.world;
    if (resources.gold < gold) return 'gold';
    if (resources.aether < aether) return 'aether';
    return null;
  }

  emitChanged(): void {
    const { resources } = this.ctx.world;
    this.ctx.bus.emit('resources:changed', {
      gold: Math.floor(resources.gold),
      aether: Math.floor(resources.aether),
      crests: Math.floor(resources.crests),
    });
  }

  /** Total resources a raid could theoretically strip from this village. */
  static lootableFrom(world: WorldState): { gold: number; aether: number } {
    let gold = 0;
    let aether = 0;
    for (const b of world.buildings) {
      const def = getBuilding(b.typeId);
      if (def.lootFraction <= 0) continue;
      gold += b.storedGold * def.lootFraction;
      aether += b.storedAether * def.lootFraction;
    }
    return { gold: Math.round(gold), aether: Math.round(aether) };
  }

  resourceLabel(resource: ResourceKind): string {
    return resource === 'gold' ? 'Gold' : 'Aether';
  }
}
