import { getTroop, getTroopLevel, troopDps } from '../content/troops';
import type { EconomySystem } from './EconomySystem';
import type { SimContext } from './SimContext';
import { researchSanctum, troopLevelCap } from './WorldState';

export interface ResearchPreview {
  troopId: string;
  fromLevel: number;
  toLevel: number;
  fromHealth: number;
  toHealth: number;
  fromDps: number;
  toDps: number;
  fromHeal?: number;
  toHeal?: number;
  costAether: number;
  seconds: number;
}

/**
 * Troop research. One project at a time, gated by both the Citadel level and the Research
 * Sanctum's own level. Completed research applies immediately to troops already in the camps
 * because combat reads the troop level from world state at deploy time.
 */
export class ResearchSystem {
  constructor(
    private readonly ctx: SimContext,
    private readonly economy: EconomySystem,
  ) {}

  currentLevel(troopId: string): number {
    return this.ctx.world.troopLevels[troopId] ?? 1;
  }

  preview(troopId: string): ResearchPreview | null {
    const { world } = this.ctx;
    const from = this.currentLevel(troopId);
    const cap = troopLevelCap(world, troopId);
    if (from >= cap) return null;
    const troop = getTroop(troopId);
    const current = getTroopLevel(troopId, from);
    const next = getTroopLevel(troopId, from + 1);
    const preview: ResearchPreview = {
      troopId,
      fromLevel: from,
      toLevel: from + 1,
      fromHealth: current.health,
      toHealth: next.health,
      fromDps: troopDps(troopId, from),
      toDps: troopDps(troopId, from + 1),
      costAether: next.researchAether,
      seconds: next.researchSeconds,
    };
    if (troop.special === 'healPulse') {
      return { ...preview, fromHeal: current.heal, toHeal: next.heal };
    }
    return preview;
  }

  blockReason(troopId: string): string | null {
    const { world } = this.ctx;
    if (!researchSanctum(world)) return 'Build a Research Sanctum first';
    if (world.research) return 'The Sanctum is already busy';
    const preview = this.preview(troopId);
    if (!preview) return 'Max level for this Citadel and Sanctum';
    if (!this.economy.storageAllows(0, preview.costAether)) return 'Aether storage cannot hold the cost yet';
    if (!this.economy.canAfford(0, preview.costAether)) return 'Not enough aether';
    return null;
  }

  start(troopId: string): { ok: boolean; reason?: string } {
    const { world, bus } = this.ctx;
    const blocked = this.blockReason(troopId);
    if (blocked) return { ok: false, reason: blocked };
    const preview = this.preview(troopId)!;
    if (!this.economy.spend(0, preview.costAether)) return { ok: false, reason: 'Not enough aether' };
    const now = this.ctx.now();
    world.research = {
      troopId,
      toLevel: preview.toLevel,
      startMs: now,
      endMs: now + this.ctx.durationMs(preview.seconds),
    };
    bus.emit('research:started', { troopId, toLevel: preview.toLevel, endMs: world.research.endMs });
    return { ok: true };
  }

  tick(now: number): void {
    const { world, bus } = this.ctx;
    const project = world.research;
    if (!project) return;
    if (project.endMs > now) return;
    world.troopLevels[project.troopId] = project.toLevel;
    world.totals.researchCompleted += 1;
    world.research = null;
    const xp = getTroopLevel(project.troopId, project.toLevel).xp;
    bus.emit('research:completed', { troopId: project.troopId, level: project.toLevel });
    if (xp > 0) bus.emit('xp:gained', { amount: xp });
  }

  finishNow(): boolean {
    const { world } = this.ctx;
    if (!world.research) return false;
    world.research.endMs = this.ctx.now();
    this.tick(this.ctx.now());
    return true;
  }

  remainingMs(now: number): number {
    const project = this.ctx.world.research;
    if (!project) return 0;
    return Math.max(0, project.endMs - now);
  }

  progressFraction(now: number): number {
    const project = this.ctx.world.research;
    if (!project) return 0;
    const span = project.endMs - project.startMs;
    if (span <= 0) return 1;
    return Math.max(0, Math.min(1, (now - project.startMs) / span));
  }
}
