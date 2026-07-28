import { describe, expect, it } from 'vitest';
import { BUILDING_LIST, getBuilding, getBuildingLevel, maxLevelFor, wallNameForLevel } from '../../src/content/buildings';
import { CITADEL_LEVELS, citadelUnlockPreview } from '../../src/content/citadelProgression';
import { ENEMY_BASES, baseBounds } from '../../src/content/enemyBases';
import { TROOP_LIST, troopDps, troopMaxLevelForCitadel } from '../../src/content/troops';
import { collectContentIssues } from '../../src/content/validateContent';
import { MAP_TILES } from '../../src/utils/grid';

describe('content validation', () => {
  it('reports no content issues', () => {
    const issues = collectContentIssues();
    expect(issues).toEqual([]);
  });

  it('defines exactly ten troop classes with unique ids', () => {
    expect(TROOP_LIST).toHaveLength(10);
    expect(new Set(TROOP_LIST.map((t) => t.id)).size).toBe(10);
  });

  it('defines all catalogued building types', () => {
    const required = [
      'citadelCore',
      'builderLodge',
      'clanHall',
      'goldMine',
      'aetherWell',
      'goldVault',
      'aetherReservoir',
      'trainingHall',
      'armyCamp',
      'researchSanctum',
      'spellForge',
      'cannonTurret',
      'archerSpire',
      'blastMortar',
      'stormBallista',
      'arcaneTower',
      'guardianBastion',
      'wall',
      'springSnare',
      'bombTrap',
      'heavyMine',
      'airBomb',
      'seekingAirCharge',
    ];
    for (const id of required) {
      expect(BUILDING_LIST.some((b) => b.id === id), `missing ${id}`).toBe(true);
    }
  });

  it('names all three wall styles across the level range', () => {
    expect(wallNameForLevel(1)).toBe('Wooden Wall');
    expect(wallNameForLevel(4)).toBe('Reinforced Wall');
    expect(wallNameForLevel(9)).toBe('Runic Wall');
  });

  it('keeps at least 15 playable enemy bases inside the map', () => {
    expect(ENEMY_BASES.length).toBeGreaterThanOrEqual(15);
    for (const base of ENEMY_BASES) {
      const bounds = baseBounds(base);
      expect(bounds.minX).toBeGreaterThanOrEqual(0);
      expect(bounds.minZ).toBeGreaterThanOrEqual(0);
      expect(bounds.maxX).toBeLessThanOrEqual(MAP_TILES);
      expect(bounds.maxZ).toBeLessThanOrEqual(MAP_TILES);
      expect(base.loot.gold).toBeGreaterThan(0);
    }
  });

  it('provides three enemy bases per Citadel tier', () => {
    for (let tier = 1; tier <= 5; tier++) {
      const count = ENEMY_BASES.filter((b) => b.requiredCitadel === tier).length;
      expect(count, `tier ${tier}`).toBeGreaterThanOrEqual(3);
    }
  });

  it('reaches every troop max level by Citadel 5', () => {
    for (const troop of TROOP_LIST) {
      const cap = troopMaxLevelForCitadel(troop.id, 5);
      expect(cap).toBe(troop.levels.length);
      expect(troopDps(troop.id, cap)).toBeGreaterThan(0);
    }
  });

  it('grows building level caps monotonically', () => {
    for (const def of BUILDING_LIST) {
      // The Citadel Core is deliberately exempt: it sets the Citadel level rather than obeying it.
      if (def.role === 'citadel') continue;
      for (let citadel = 1; citadel <= 5; citadel++) {
        const cap = maxLevelFor(def.id, citadel);
        expect(cap).toBeLessThanOrEqual(def.levels.length);
        if (cap > 0) {
          const lv = getBuildingLevel(def.id, cap);
          expect(lv.requiredCitadel).toBeLessThanOrEqual(citadel);
        }
      }
    }
  });

  it('lets the Citadel Core reach level 5 regardless of the current Citadel level', () => {
    expect(maxLevelFor('citadelCore', 1)).toBe(5);
    expect(getBuildingLevel('citadelCore', 2).costGold).toBeGreaterThan(0);
  });

  it('exposes an unlock preview for each Citadel step', () => {
    for (let level = 1; level < CITADEL_LEVELS.length; level++) {
      const preview = citadelUnlockPreview(level);
      expect(preview.buildableTiles).toBeGreaterThan(0);
      expect(preview.armyCapacity).toBeGreaterThan(0);
      expect(preview.buildings.length + preview.troops.length).toBeGreaterThan(0);
    }
  });

  it('keeps the Citadel Core the largest health pool at each tier', () => {
    for (let level = 1; level <= 5; level++) {
      const citadelHealth = getBuildingLevel('citadelCore', level).health;
      expect(citadelHealth).toBeGreaterThan(getBuildingLevel('cannonTurret', maxLevelFor('cannonTurret', level)).health);
    }
  });

  it('gives the Blast Mortar a dead zone and ground-only targeting', () => {
    const lv = getBuildingLevel('blastMortar', 1);
    expect(lv.attack?.minRange).toBeGreaterThan(0);
    expect(lv.attack?.targets).toBe('ground');
    expect(getBuildingLevel('stormBallista', 1).attack?.targets).toBe('air');
    expect(getBuildingLevel('archerSpire', 1).attack?.targets).toBe('both');
    expect(getBuilding('springSnare').hidden).toBe(true);
  });
});
