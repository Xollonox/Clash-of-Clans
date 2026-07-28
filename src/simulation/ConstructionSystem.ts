import { getBuilding, getBuildingLevel, maxLevelFor } from '../content/buildings';
import { nextId } from '../utils/ids';
import type { EconomySystem } from './EconomySystem';
import type { SimContext } from './SimContext';
import {
  canPlace,
  findBuilding,
  freeBuilders,
  type BuildingInstance,
} from './WorldState';

export interface ActionResult {
  ok: boolean;
  reason?: string;
  instanceId?: string;
}

/** Walls and decorations are placed by hand, not by a builder crew, so they finish instantly. */
export function requiresBuilder(typeId: string): boolean {
  const category = getBuilding(typeId).category;
  return category !== 'walls' && category !== 'decorations';
}

export class ConstructionSystem {
  constructor(
    private readonly ctx: SimContext,
    private readonly economy: EconomySystem,
  ) {}

  /** Cost preview for placing a fresh building. */
  placementCost(typeId: string): { gold: number; aether: number; seconds: number } {
    const lv = getBuildingLevel(typeId, 1);
    return { gold: lv.costGold, aether: lv.costAether, seconds: lv.buildSeconds };
  }

  upgradeCost(inst: BuildingInstance): { gold: number; aether: number; seconds: number } | null {
    const cap = maxLevelFor(inst.typeId, this.ctx.world.citadelLevel);
    if (inst.level >= cap) return null;
    const lv = getBuildingLevel(inst.typeId, inst.level + 1);
    return { gold: lv.costGold, aether: lv.costAether, seconds: lv.buildSeconds };
  }

  /** Explains why a placement would fail, or null when it is allowed. */
  placementBlockReason(typeId: string, tileX: number, tileZ: number, rotation: number): string | null {
    const check = canPlace(this.ctx.world, typeId, tileX, tileZ, rotation);
    if (!check.ok) return check.reason ?? 'Blocked';
    const cost = this.placementCost(typeId);
    if (!this.economy.canAfford(cost.gold, cost.aether)) {
      return `Not enough ${this.economy.missingResourceLabel(cost.gold, cost.aether) ?? 'resources'}`;
    }
    if (requiresBuilder(typeId) && freeBuilders(this.ctx.world) <= 0) return 'All builders are busy';
    return null;
  }

  place(typeId: string, tileX: number, tileZ: number, rotation = 0): ActionResult {
    const { world, bus } = this.ctx;
    const blocked = this.placementBlockReason(typeId, tileX, tileZ, rotation);
    if (blocked) return { ok: false, reason: blocked };

    const cost = this.placementCost(typeId);
    if (!this.economy.spend(cost.gold, cost.aether)) return { ok: false, reason: 'Not enough resources' };

    const now = this.ctx.now();
    const needsBuilder = requiresBuilder(typeId);
    const durationMs = needsBuilder ? this.ctx.durationMs(cost.seconds) : 0;
    const inst: BuildingInstance = {
      id: nextId('b'),
      typeId,
      level: 1,
      tileX,
      tileZ,
      rotation,
      state: durationMs > 0 ? 'constructing' : 'complete',
      timerStartMs: durationMs > 0 ? now : 0,
      timerEndMs: durationMs > 0 ? now + durationMs : 0,
      storedGold: 0,
      storedAether: 0,
      lastProductionMs: now,
    };
    world.buildings.push(inst);
    if (getBuilding(typeId).role === 'wall') world.totals.wallsPlaced += 1;

    bus.emit('building:placed', { instanceId: inst.id, typeId });
    if (inst.state === 'constructing') {
      bus.emit('building:constructionStarted', { instanceId: inst.id, typeId, endMs: inst.timerEndMs });
    } else {
      bus.emit('building:constructionFinished', { instanceId: inst.id, typeId, level: 1 });
    }
    return { ok: true, instanceId: inst.id };
  }

  /** Places a straight run of ramparts. Charges only for segments that actually fit. */
  placeWallRun(
    from: { x: number; z: number },
    to: { x: number; z: number },
  ): { placed: number; cost: number; reason?: string } {
    const tiles = wallRunTiles(from, to);
    const unit = this.placementCost('wall');
    let placed = 0;
    let spent = 0;
    for (const tile of tiles) {
      const blocked = this.placementBlockReason('wall', tile.x, tile.z, 0);
      if (blocked) continue;
      const result = this.place('wall', tile.x, tile.z, 0);
      if (result.ok) {
        placed += 1;
        spent += unit.gold;
      }
    }
    if (placed === 0) return { placed: 0, cost: 0, reason: 'No valid rampart tiles in that run' };
    return { placed, cost: spent };
  }

  /** Preview for the wall drag UI: which tiles are valid and what the run would cost. */
  previewWallRun(from: { x: number; z: number }, to: { x: number; z: number }): {
    valid: { x: number; z: number }[];
    invalid: { x: number; z: number }[];
    cost: number;
  } {
    const tiles = wallRunTiles(from, to);
    const unit = this.placementCost('wall');
    const valid: { x: number; z: number }[] = [];
    const invalid: { x: number; z: number }[] = [];
    const { world } = this.ctx;
    const limit = getBuilding('wall').limits[world.citadelLevel - 1] ?? 0;
    let owned = world.buildings.reduce((n, b) => (b.typeId === 'wall' ? n + 1 : n), 0);
    let budget = world.resources.gold;
    for (const tile of tiles) {
      const check = canPlace(world, 'wall', tile.x, tile.z, 0);
      if (check.ok && owned < limit && budget >= unit.gold) {
        valid.push(tile);
        owned += 1;
        budget -= unit.gold;
      } else {
        invalid.push(tile);
      }
    }
    return { valid, invalid, cost: valid.length * unit.gold };
  }

  upgradeBlockReason(instanceId: string): string | null {
    const { world } = this.ctx;
    const inst = findBuilding(world, instanceId);
    if (!inst) return 'Building not found';
    if (inst.state !== 'complete') return 'Already working';
    const cost = this.upgradeCost(inst);
    if (!cost) return `Max level for Citadel ${world.citadelLevel}`;
    if (!this.economy.storageAllows(cost.gold, cost.aether)) return 'Storage cannot hold the cost yet';
    if (!this.economy.canAfford(cost.gold, cost.aether)) {
      return `Not enough ${this.economy.missingResourceLabel(cost.gold, cost.aether) ?? 'resources'}`;
    }
    if (requiresBuilder(inst.typeId) && freeBuilders(world) <= 0) return 'All builders are busy';
    return null;
  }

  startUpgrade(instanceId: string): ActionResult {
    const { world, bus } = this.ctx;
    const inst = findBuilding(world, instanceId);
    if (!inst) return { ok: false, reason: 'Building not found' };
    const blocked = this.upgradeBlockReason(instanceId);
    if (blocked) return { ok: false, reason: blocked };
    const cost = this.upgradeCost(inst);
    if (!cost) return { ok: false, reason: 'Max level' };
    if (!this.economy.spend(cost.gold, cost.aether)) return { ok: false, reason: 'Not enough resources' };

    const now = this.ctx.now();
    const durationMs = requiresBuilder(inst.typeId) ? this.ctx.durationMs(cost.seconds) : 0;
    if (durationMs <= 0) {
      inst.level += 1;
      this.onUpgradeFinished(inst);
      return { ok: true, instanceId };
    }
    inst.state = 'upgrading';
    inst.timerStartMs = now;
    inst.timerEndMs = now + durationMs;
    bus.emit('building:upgradeStarted', {
      instanceId,
      typeId: inst.typeId,
      toLevel: inst.level + 1,
      endMs: inst.timerEndMs,
    });
    return { ok: true, instanceId };
  }

  /** Relocation. The original tile stays reserved until the new position is confirmed. */
  move(instanceId: string, tileX: number, tileZ: number, rotation?: number): ActionResult {
    const { world, bus } = this.ctx;
    const inst = findBuilding(world, instanceId);
    if (!inst) return { ok: false, reason: 'Building not found' };
    if (!getBuilding(inst.typeId).movable) return { ok: false, reason: 'This structure cannot be moved' };
    const nextRotation = rotation ?? inst.rotation;
    const check = canPlace(world, inst.typeId, tileX, tileZ, nextRotation, inst.id);
    if (!check.ok) return { ok: false, reason: check.reason };
    inst.tileX = tileX;
    inst.tileZ = tileZ;
    inst.rotation = nextRotation;
    bus.emit('building:moved', { instanceId });
    return { ok: true, instanceId };
  }

  canRemove(instanceId: string): boolean {
    const inst = findBuilding(this.ctx.world, instanceId);
    if (!inst) return false;
    const def = getBuilding(inst.typeId);
    return def.category === 'decorations' || def.category === 'walls';
  }

  /** Removes a wall or decoration and refunds half the placement cost. */
  remove(instanceId: string): ActionResult {
    const { world, bus } = this.ctx;
    const inst = findBuilding(world, instanceId);
    if (!inst) return { ok: false, reason: 'Building not found' };
    if (!this.canRemove(instanceId)) return { ok: false, reason: 'Only ramparts and decor can be removed' };
    const lv = getBuildingLevel(inst.typeId, inst.level);
    world.buildings = world.buildings.filter((b) => b.id !== instanceId);
    this.economy.refund(Math.floor(lv.costGold * 0.5), Math.floor(lv.costAether * 0.5));
    bus.emit('building:removed', { instanceId });
    return { ok: true };
  }

  /** Completes any construction or upgrade whose timer has expired. */
  completeExpiredTimers(now: number): number {
    let completed = 0;
    for (const inst of this.ctx.world.buildings) {
      if (inst.state === 'complete') continue;
      if (inst.timerEndMs > now) continue;
      if (inst.state === 'upgrading') inst.level += 1;
      this.onUpgradeFinished(inst);
      completed += 1;
    }
    return completed;
  }

  /** Debug/dev helper: finish one project immediately without corrupting the save. */
  finishNow(instanceId: string): ActionResult {
    const inst = findBuilding(this.ctx.world, instanceId);
    if (!inst || inst.state === 'complete') return { ok: false, reason: 'Nothing in progress' };
    inst.timerEndMs = this.ctx.now();
    this.completeExpiredTimers(this.ctx.now());
    return { ok: true };
  }

  remainingMs(inst: BuildingInstance, now: number): number {
    if (inst.state === 'complete') return 0;
    return Math.max(0, inst.timerEndMs - now);
  }

  progressFraction(inst: BuildingInstance, now: number): number {
    if (inst.state === 'complete') return 1;
    const span = inst.timerEndMs - inst.timerStartMs;
    if (span <= 0) return 1;
    return Math.max(0, Math.min(1, (now - inst.timerStartMs) / span));
  }

  private onUpgradeFinished(inst: BuildingInstance): void {
    const { world, bus } = this.ctx;
    const wasUpgrade = inst.state === 'upgrading';
    inst.state = 'complete';
    inst.timerStartMs = 0;
    inst.timerEndMs = 0;
    inst.lastProductionMs = this.ctx.now();

    const def = getBuilding(inst.typeId);
    const lv = getBuildingLevel(inst.typeId, inst.level);
    if (wasUpgrade) {
      const key = def.role;
      world.totals.buildingUpgradesByRole[key] = (world.totals.buildingUpgradesByRole[key] ?? 0) + 1;
    }
    bus.emit('building:constructionFinished', {
      instanceId: inst.id,
      typeId: inst.typeId,
      level: inst.level,
    });
    if (lv.xp > 0) bus.emit('xp:gained', { amount: lv.xp });
    if (inst.typeId === 'citadelCore' && inst.level > world.citadelLevel) {
      world.citadelLevel = inst.level;
      bus.emit('citadel:upgraded', { level: inst.level });
    }
  }
}

/** Tiles covered by a straight (or L-free) rampart drag. Diagonals snap to the longer axis. */
export function wallRunTiles(
  from: { x: number; z: number },
  to: { x: number; z: number },
): { x: number; z: number }[] {
  const dx = Math.abs(to.x - from.x);
  const dz = Math.abs(to.z - from.z);
  const tiles: { x: number; z: number }[] = [];
  if (dx >= dz) {
    const step = to.x >= from.x ? 1 : -1;
    for (let x = from.x; x !== to.x + step; x += step) tiles.push({ x, z: from.z });
  } else {
    const step = to.z >= from.z ? 1 : -1;
    for (let z = from.z; z !== to.z + step; z += step) tiles.push({ x: from.x, z });
  }
  return tiles;
}
