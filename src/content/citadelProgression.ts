import type { CitadelLevelDef } from './balanceTypes';
import { BUILDING_LIST, getBuildingLevel } from './buildings';
import { TROOP_LIST } from './troops';

/** Buildings that first become available at the given Citadel level. */
function buildingsUnlockedAt(level: number): string[] {
  return BUILDING_LIST.filter((b) => b.requiredCitadel === level && b.category !== 'decorations').map(
    (b) => b.id,
  );
}

function troopsUnlockedAt(level: number): string[] {
  return TROOP_LIST.filter((t) => t.unlockCitadel === level).map((t) => t.id);
}

export const CITADEL_LEVELS: readonly CitadelLevelDef[] = [
  {
    level: 1,
    title: 'Restored Watch-Post',
    fantasy: 'A patched stone watch-post with a small crystal core, humming for the first time in an age.',
    costGold: getBuildingLevel('citadelCore', 1).costGold,
    buildSeconds: 0,
    buildableTiles: 32,
    armyCapacity: 20,
    builders: 1,
    unlockedBuildings: buildingsUnlockedAt(1),
    unlockedTroops: troopsUnlockedAt(1),
    unlockNotes: ['Gold Mines and Aether Wells', 'Cannon Turrets and Ramparts', 'Militia and Rangers'],
    xpReward: 0,
  },
  {
    level: 2,
    title: 'Timber Crown',
    fantasy: 'A timber upper floor, bronze trims, snapping banners and a brighter core.',
    costGold: getBuildingLevel('citadelCore', 2).costGold,
    buildSeconds: getBuildingLevel('citadelCore', 2).buildSeconds,
    buildableTiles: 34,
    armyCapacity: 40,
    builders: 2,
    unlockedBuildings: buildingsUnlockedAt(2),
    unlockedTroops: troopsUnlockedAt(2),
    unlockNotes: [
      'Research Sanctum and troop research',
      'Archer Spires and Spring Snares',
      'A second Builder Lodge',
    ],
    xpReward: getBuildingLevel('citadelCore', 2).xp,
  },
  {
    level: 3,
    title: 'Fortified Keep',
    fantasy: 'Stone stairs, corner towers and a slowly rotating ring of crystal shards.',
    costGold: getBuildingLevel('citadelCore', 3).costGold,
    buildSeconds: getBuildingLevel('citadelCore', 3).buildSeconds,
    buildableTiles: 36,
    armyCapacity: 70,
    builders: 2,
    unlockedBuildings: buildingsUnlockedAt(3),
    unlockedTroops: troopsUnlockedAt(3),
    unlockNotes: [
      'Blast Mortar and Bomb Traps',
      'Spell Forge and tactical sigils',
      'Reinforced rampart styling',
    ],
    xpReward: getBuildingLevel('citadelCore', 3).xp,
  },
  {
    level: 4,
    title: 'Runed Battlements',
    fantasy: 'Heavy battlements, a suspended aether orb, metal gates and glowing floor runes.',
    costGold: getBuildingLevel('citadelCore', 4).costGold,
    buildSeconds: getBuildingLevel('citadelCore', 4).buildSeconds,
    buildableTiles: 38,
    armyCapacity: 100,
    builders: 2,
    unlockedBuildings: buildingsUnlockedAt(4),
    unlockedTroops: troopsUnlockedAt(4),
    unlockNotes: [
      'Storm Ballista anti-air and Arcane Towers',
      'Heavy Mines and Air Bombs',
      'Sky Lancers and Bombardiers',
    ],
    xpReward: getBuildingLevel('citadelCore', 4).xp,
  },
  {
    level: 5,
    title: 'Sky Fortress',
    fantasy:
      'Layered towers, floating crystal shards, animated banners and magical conduits - unmistakable from any angle.',
    costGold: getBuildingLevel('citadelCore', 5).costGold,
    buildSeconds: getBuildingLevel('citadelCore', 5).buildSeconds,
    buildableTiles: 40,
    armyCapacity: 140,
    builders: 2,
    unlockedBuildings: buildingsUnlockedAt(5),
    unlockedTroops: troopsUnlockedAt(5),
    unlockNotes: [
      'Guardian Bastion and Clan Hall',
      'Seeking Air Charge',
      'Battle Healers and Iron Golems',
    ],
    xpReward: getBuildingLevel('citadelCore', 5).xp,
  },
];

export const MAX_CITADEL_LEVEL = CITADEL_LEVELS.length;

export function getCitadelLevel(level: number): CitadelLevelDef {
  const clamped = Math.max(1, Math.min(MAX_CITADEL_LEVEL, Math.floor(level)));
  const record = CITADEL_LEVELS[clamped - 1];
  if (!record) throw new Error(`No Citadel level ${level}`);
  return record;
}

/** Everything the player gains by moving from `from` to `from + 1`. */
export function citadelUnlockPreview(from: number): {
  buildings: string[];
  troops: string[];
  notes: readonly string[];
  buildableTiles: number;
  armyCapacity: number;
} {
  const next = getCitadelLevel(Math.min(MAX_CITADEL_LEVEL, from + 1));
  const higherLevelBuildings = BUILDING_LIST.filter((b) => {
    const before = b.maxLevelByCitadel[from - 1] ?? 0;
    const after = b.maxLevelByCitadel[next.level - 1] ?? 0;
    return before > 0 && after > before;
  }).map((b) => b.id);
  return {
    buildings: [...next.unlockedBuildings, ...higherLevelBuildings],
    troops: [...next.unlockedTroops],
    notes: next.unlockNotes,
    buildableTiles: next.buildableTiles,
    armyCapacity: next.armyCapacity,
  };
}
