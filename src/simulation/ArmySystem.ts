import { getBuildingLevel } from '../content/buildings';
import { getTroop } from '../content/troops';
import type { SimContext } from './SimContext';
import { armyCapacity, armyHousingUsed, type WorldState } from './WorldState';

export interface ArmyEntry {
  troopId: string;
  count: number;
  housing: number;
  level: number;
}

/**
 * The standing army and the raid loadout.
 *
 * Rule the game commits to (and states in the UI): **troops you deploy are spent; troops you
 * bring home unused go straight back into your camps.** That keeps the training loop meaningful
 * without punishing the player for over-preparing.
 */
export class ArmySystem {
  constructor(private readonly ctx: SimContext) {}

  entries(): ArmyEntry[] {
    const { world } = this.ctx;
    return Object.entries(world.army)
      .filter(([, count]) => count > 0)
      .map(([troopId, count]) => ({
        troopId,
        count,
        housing: getTroop(troopId).housing * count,
        level: world.troopLevels[troopId] ?? 1,
      }))
      .sort((a, b) => a.troopId.localeCompare(b.troopId));
  }

  totalTroops(): number {
    return Object.values(this.ctx.world.army).reduce((n, v) => n + v, 0);
  }

  housingUsed(): number {
    return armyHousingUsed(this.ctx.world);
  }

  capacity(): number {
    return armyCapacity(this.ctx.world);
  }

  isEmpty(): boolean {
    return this.totalTroops() <= 0;
  }

  /** Extra troops contributed by the Clan Hall, if one is built. */
  reinforcements(): ArmyEntry[] {
    const { world } = this.ctx;
    const hall = world.buildings.find((b) => b.typeId === 'clanHall' && b.state === 'complete');
    if (!hall) return [];
    const housing = getBuildingLevel('clanHall', hall.level).reinforcementHousing ?? 0;
    if (housing <= 0) return [];
    // Fills the hall with the strongest unlocked troop that fits, then tops up with militia.
    const unlocked = Object.keys(world.army).length > 0 ? Object.keys(world.troopLevels) : [];
    const affordable = unlocked
      .filter((id) => world.citadelLevel >= getTroop(id).unlockCitadel)
      .sort((a, b) => getTroop(b).housing - getTroop(a).housing);
    const out: ArmyEntry[] = [];
    let budget = housing;
    for (const troopId of affordable) {
      const troop = getTroop(troopId);
      const count = Math.floor(budget / troop.housing);
      if (count <= 0) continue;
      out.push({ troopId, count, housing: troop.housing * count, level: world.troopLevels[troopId] ?? 1 });
      budget -= count * troop.housing;
      if (budget <= 0) break;
    }
    return out;
  }

  /** The full set of troops taken into a raid, army plus reinforcements. */
  buildLoadout(includeReinforcements = true): Record<string, number> {
    const loadout: Record<string, number> = {};
    for (const entry of this.entries()) loadout[entry.troopId] = entry.count;
    if (includeReinforcements) {
      for (const entry of this.reinforcements()) {
        loadout[entry.troopId] = (loadout[entry.troopId] ?? 0) + entry.count;
      }
    }
    return loadout;
  }

  /** Called when a raid starts: the army leaves the camps and the composition is remembered. */
  commitToRaid(loadout: Readonly<Record<string, number>>): void {
    const { world } = this.ctx;
    world.lastArmy = { ...this.recordableComposition() };
    world.army = {};
    void loadout;
    this.emitChanged();
  }

  private recordableComposition(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const entry of this.entries()) out[entry.troopId] = entry.count;
    return out;
  }

  /** Called when a raid ends: undeployed troops rejoin the army, clamped to housing. */
  returnUnused(reserve: Readonly<Record<string, number>>): Record<string, number> {
    const { world } = this.ctx;
    const returned: Record<string, number> = {};
    const capacityLeft = () => armyCapacity(world) - armyHousingUsed(world);
    const ordered = Object.entries(reserve).sort(
      (a, b) => getTroop(b[0]).housing - getTroop(a[0]).housing,
    );
    for (const [troopId, count] of ordered) {
      const troop = getTroop(troopId);
      let added = 0;
      for (let i = 0; i < count; i++) {
        if (capacityLeft() < troop.housing) break;
        world.army[troopId] = (world.army[troopId] ?? 0) + 1;
        added += 1;
      }
      if (added > 0) returned[troopId] = added;
    }
    this.emitChanged();
    return returned;
  }

  clearAll(): void {
    this.ctx.world.army = {};
    this.emitChanged();
  }

  static composition(world: WorldState): string {
    return Object.entries(world.army)
      .filter(([, count]) => count > 0)
      .map(([id, count]) => `${count}x ${getTroop(id).name}`)
      .join(', ');
  }

  private emitChanged(): void {
    this.ctx.bus.emit('army:changed', {
      used: armyHousingUsed(this.ctx.world),
      capacity: armyCapacity(this.ctx.world),
    });
  }
}
