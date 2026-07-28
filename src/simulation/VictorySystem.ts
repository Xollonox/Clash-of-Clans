import { ECONOMY } from '../content/economy';
import type { BattleBuilding } from './entities/BattleEntities';

export interface DestructionState {
  percent: number;
  crests: number;
  citadelDestroyed: boolean;
  destroyedCount: number;
  totalCount: number;
}

/**
 * Destruction is measured over structures that count towards it - ramparts, traps and
 * decorations are excluded, so a base is judged on its real buildings.
 */
export function evaluateDestruction(buildings: readonly BattleBuilding[]): DestructionState {
  let total = 0;
  let destroyed = 0;
  let citadelDestroyed = false;
  for (const b of buildings) {
    if (b.role === 'citadel' && b.destroyed) citadelDestroyed = true;
    if (!b.countsForDestruction) continue;
    total += 1;
    if (b.destroyed) destroyed += 1;
  }
  const percent = total === 0 ? 0 : (destroyed / total) * 100;
  return {
    percent,
    crests: crestsFor(percent, citadelDestroyed),
    citadelDestroyed,
    destroyedCount: destroyed,
    totalCount: total,
  };
}

/**
 * Original crest rules:
 *   1 crest  - destroy the Citadel Core OR flatten at least half the village
 *   2 crests - do both
 *   3 crests - destroy everything
 */
export function crestsFor(destructionPercent: number, citadelDestroyed: boolean): number {
  const threshold = ECONOMY.crestThresholdPercent;
  if (destructionPercent >= 99.999) return 3;
  const halfDown = destructionPercent >= threshold;
  if (citadelDestroyed && halfDown) return 2;
  if (citadelDestroyed || halfDown) return 1;
  return 0;
}

export function crestDescription(index: number): string {
  switch (index) {
    case 1:
      return 'Citadel Core destroyed or 50% of the village flattened';
    case 2:
      return 'Citadel Core destroyed and 50% of the village flattened';
    case 3:
      return 'Every building destroyed';
    default:
      return '';
  }
}
