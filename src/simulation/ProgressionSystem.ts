import { getBuildingLevel } from '../content/buildings';
import { MAX_CITADEL_LEVEL, citadelUnlockPreview, getCitadelLevel } from '../content/citadelProgression';
import type { ConstructionSystem } from './ConstructionSystem';
import type { SimContext } from './SimContext';
import { citadel, kingdomLevelForXp } from './WorldState';

export interface CitadelUpgradeInfo {
  fromLevel: number;
  toLevel: number;
  costGold: number;
  seconds: number;
  unlocks: ReturnType<typeof citadelUnlockPreview>;
  blockReason: string | null;
}

/** Kingdom experience, kingdom levels and Citadel progression. */
export class ProgressionSystem {
  constructor(
    private readonly ctx: SimContext,
    private readonly construction: ConstructionSystem,
  ) {}

  addXp(amount: number): void {
    if (amount <= 0) return;
    const { world, bus } = this.ctx;
    const before = kingdomLevelForXp(world.profile.xp);
    world.profile.xp += amount;
    const after = kingdomLevelForXp(world.profile.xp);
    world.profile.kingdomLevel = after;
    if (after > before) bus.emit('kingdom:levelUp', { level: after });
  }

  citadelUpgradeInfo(): CitadelUpgradeInfo | null {
    const { world } = this.ctx;
    const core = citadel(world);
    if (!core) return null;
    if (core.level >= MAX_CITADEL_LEVEL) {
      return {
        fromLevel: core.level,
        toLevel: core.level,
        costGold: 0,
        seconds: 0,
        unlocks: citadelUnlockPreview(core.level),
        blockReason: 'The Citadel is fully restored',
      };
    }
    const next = getBuildingLevel('citadelCore', core.level + 1);
    return {
      fromLevel: core.level,
      toLevel: core.level + 1,
      costGold: next.costGold,
      seconds: next.buildSeconds,
      unlocks: citadelUnlockPreview(core.level),
      blockReason: this.construction.upgradeBlockReason(core.id),
    };
  }

  startCitadelUpgrade(): { ok: boolean; reason?: string } {
    const { world } = this.ctx;
    const core = citadel(world);
    if (!core) return { ok: false, reason: 'No Citadel Core' };
    return this.construction.startUpgrade(core.id);
  }

  /** Dev helper used by the debug panel and tests. */
  forceCitadelLevel(level: number): void {
    const { world, bus } = this.ctx;
    const core = citadel(world);
    const clamped = Math.max(1, Math.min(MAX_CITADEL_LEVEL, Math.floor(level)));
    if (core) {
      core.level = clamped;
      core.state = 'complete';
      core.timerStartMs = 0;
      core.timerEndMs = 0;
    }
    world.citadelLevel = clamped;
    bus.emit('citadel:upgraded', { level: clamped });
  }

  currentChapter(): number {
    return Math.min(MAX_CITADEL_LEVEL, this.ctx.world.citadelLevel);
  }

  citadelSummary(): { level: number; title: string; fantasy: string } {
    const def = getCitadelLevel(this.ctx.world.citadelLevel);
    return { level: def.level, title: def.title, fantasy: def.fantasy };
  }
}
