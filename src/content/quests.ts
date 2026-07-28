import type { QuestDef } from './balanceTypes';

const CHAPTERS: readonly string[] = [
  'Restore the Outpost',
  'Secure the Valley',
  'Awaken the Forge',
  'Take to the Skies',
  'Crown the Citadel',
];

export function chapterTitle(chapter: number): string {
  return CHAPTERS[Math.max(1, Math.min(CHAPTERS.length, chapter)) - 1] ?? CHAPTERS[0]!;
}

function q(
  id: string,
  chapter: number,
  name: string,
  description: string,
  goal: QuestDef['goal'],
  rewards: QuestDef['rewards'],
  requiredCitadel = chapter,
): QuestDef {
  return { id, chapter, chapterTitle: chapterTitle(chapter), name, description, goal, rewards, requiredCitadel };
}

/** Chapter-ordered quest chain that walks the player through Citadel 1 to 5. */
export const QUESTS: readonly QuestDef[] = [
  // Chapter 1 - Restore the Outpost
  q('q1_collectGold', 1, 'Prime the Shafts', 'Collect 300 gold from your mines.', { kind: 'collectResource', resource: 'gold', amount: 300 }, { gold: 250, xp: 12 }),
  q('q1_buildMine', 1, 'Dig Deeper', 'Have 2 Gold Mines standing.', { kind: 'buildCount', buildingId: 'goldMine', count: 2 }, { gold: 300, xp: 15 }),
  q('q1_buildWell', 1, 'Tap the Vein', 'Have 2 Aether Wells standing.', { kind: 'buildCount', buildingId: 'aetherWell', count: 2 }, { aether: 250, xp: 15 }),
  q('q1_buildCannon', 1, 'First Guns', 'Have 2 Cannon Turrets standing.', { kind: 'buildCount', buildingId: 'cannonTurret', count: 2 }, { gold: 350, xp: 18 }),
  q('q1_walls', 1, 'Draw the Line', 'Place 12 rampart segments.', { kind: 'placeWalls', count: 12 }, { gold: 300, xp: 15 }),
  q('q1_train', 1, 'Muster', 'Train 10 troops of any kind.', { kind: 'trainTroops', count: 10 }, { aether: 300, xp: 20 }),
  q('q1_firstRaid', 1, 'First Blood', 'Win your first raid.', { kind: 'winRaids', count: 1 }, { gold: 500, aether: 300, xp: 40, crests: 1 }),
  q('q1_citadel2', 1, 'Raise the Crown', 'Upgrade the Citadel Core to level 2.', { kind: 'citadelLevel', level: 2 }, { gold: 800, xp: 60, crests: 1 }),

  // Chapter 2 - Secure the Valley
  q('q2_sanctum', 2, 'Open the Sanctum', 'Build a Research Sanctum.', { kind: 'buildCount', buildingId: 'researchSanctum', count: 1 }, { aether: 600, xp: 30 }),
  q('q2_research', 2, 'Sharpen the Blade', 'Complete 1 troop research.', { kind: 'researchTroop', count: 1 }, { aether: 700, xp: 35 }),
  q('q2_spire', 2, 'Eyes Above', 'Have 2 Archer Spires standing.', { kind: 'buildCount', buildingId: 'archerSpire', count: 2 }, { gold: 900, xp: 35 }),
  q('q2_snare', 2, 'Hidden Teeth', 'Place 2 Spring Snares.', { kind: 'buildCount', buildingId: 'springSnare', count: 2 }, { gold: 700, xp: 30 }),
  q('q2_army', 2, 'Standing Army', 'Reach 40 army capacity.', { kind: 'armyCapacity', capacity: 40 }, { aether: 800, xp: 40 }),
  q('q2_breakers', 2, 'Break the Gate', 'Train 6 Stonebreakers.', { kind: 'trainSpecificTroop', troopId: 'stonebreaker', count: 6 }, { aether: 600, xp: 35 }),
  q('q2_raids', 2, 'Valley Sweep', 'Win 4 raids.', { kind: 'winRaids', count: 4 }, { gold: 1500, aether: 900, xp: 70, crests: 2 }),
  q('q2_citadel3', 2, 'Fortify', 'Upgrade the Citadel Core to level 3.', { kind: 'citadelLevel', level: 3 }, { gold: 3000, xp: 120, crests: 2 }),

  // Chapter 3 - Awaken the Forge
  q('q3_mortar', 3, 'Artillery', 'Build a Blast Mortar.', { kind: 'buildCount', buildingId: 'blastMortar', count: 1 }, { gold: 2500, xp: 60 }),
  q('q3_forge', 3, 'Awaken the Forge', 'Build a Spell Forge.', { kind: 'buildCount', buildingId: 'spellForge', count: 1 }, { aether: 2000, xp: 60 }),
  q('q3_bombs', 3, 'Buried Surprise', 'Place 2 Bomb Traps.', { kind: 'buildCount', buildingId: 'bombTrap', count: 2 }, { gold: 2000, xp: 50 }),
  q('q3_defenceUpgrades', 3, 'Harden the Line', 'Upgrade defences 4 times.', { kind: 'upgradeRole', role: 'defence', count: 4 }, { gold: 3000, xp: 70 }),
  q('q3_mages', 3, 'Burn Bright', 'Train 4 Ember Mages.', { kind: 'trainSpecificTroop', troopId: 'emberMage', count: 4 }, { aether: 2200, xp: 60 }),
  q('q3_crests', 3, 'Crest Collector', 'Earn 15 victory crests.', { kind: 'earnCrests', count: 15 }, { gold: 4000, aether: 2000, xp: 100, crests: 3 }),
  q('q3_killDefences', 3, 'Silence the Guns', 'Destroy 25 enemy defences.', { kind: 'destroyRole', role: 'defence', count: 25 }, { gold: 5000, xp: 110 }),
  q('q3_citadel4', 3, 'Runed Battlements', 'Upgrade the Citadel Core to level 4.', { kind: 'citadelLevel', level: 4 }, { gold: 12_000, xp: 250, crests: 3 }),

  // Chapter 4 - Take to the Skies
  q('q4_ballista', 4, 'Skywatch', 'Build a Storm Ballista.', { kind: 'buildCount', buildingId: 'stormBallista', count: 1 }, { gold: 12_000, xp: 140 }),
  q('q4_arcane', 4, 'Arcane Ward', 'Build an Arcane Tower.', { kind: 'buildCount', buildingId: 'arcaneTower', count: 1 }, { gold: 14_000, xp: 140 }),
  q('q4_airTraps', 4, 'Flak Field', 'Place 2 Air Bombs.', { kind: 'buildCount', buildingId: 'airBomb', count: 2 }, { gold: 9000, xp: 110 }),
  q('q4_lancers', 4, 'Take Wing', 'Train 4 Sky Lancers.', { kind: 'trainSpecificTroop', troopId: 'skyLancer', count: 4 }, { aether: 6000, xp: 130 }),
  q('q4_army100', 4, 'Grand Host', 'Reach 100 army capacity.', { kind: 'armyCapacity', capacity: 100 }, { aether: 8000, xp: 150 }),
  q('q4_research5', 4, 'Doctrine', 'Complete 5 troop researches.', { kind: 'researchTroop', count: 5 }, { aether: 10_000, xp: 180 }),
  q('q4_raids12', 4, 'Sky Campaign', 'Win 12 raids.', { kind: 'winRaids', count: 12 }, { gold: 30_000, aether: 12_000, xp: 260, crests: 4 }),
  q('q4_citadel5', 4, 'Crown the Citadel', 'Upgrade the Citadel Core to level 5.', { kind: 'citadelLevel', level: 5 }, { gold: 60_000, xp: 600, crests: 5 }),

  // Chapter 5 - Crown the Citadel
  q('q5_bastion', 5, 'The Bastion', 'Build a Guardian Bastion.', { kind: 'buildCount', buildingId: 'guardianBastion', count: 1 }, { gold: 45_000, xp: 400 }),
  q('q5_clanhall', 5, 'Open the Hall', 'Build a Clan Hall.', { kind: 'buildCount', buildingId: 'clanHall', count: 1 }, { gold: 40_000, xp: 380 }),
  q('q5_seeker', 5, 'Seek and Strike', 'Place a Seeking Air Charge.', { kind: 'buildCount', buildingId: 'seekingAirCharge', count: 1 }, { gold: 35_000, xp: 350 }),
  q('q5_golem', 5, 'Wake the Golem', 'Train 2 Iron Golems.', { kind: 'trainSpecificTroop', troopId: 'ironGolem', count: 2 }, { aether: 20_000, xp: 400 }),
  q('q5_healer', 5, 'Field Mercy', 'Train 3 Battle Healers.', { kind: 'trainSpecificTroop', troopId: 'battleHealer', count: 3 }, { aether: 18_000, xp: 380 }),
  q('q5_army140', 5, 'Full Muster', 'Reach 140 army capacity.', { kind: 'armyCapacity', capacity: 140 }, { aether: 25_000, xp: 450 }),
  q('q5_crests', 5, 'Crested', 'Earn 40 victory crests.', { kind: 'earnCrests', count: 40 }, { gold: 80_000, aether: 30_000, xp: 700, crests: 8 }),
  q('q5_hollowCrown', 5, 'The Hollow Crown', 'Win 30 raids in total.', { kind: 'winRaids', count: 30 }, { gold: 120_000, aether: 40_000, xp: 900, crests: 10 }),
];

export const QUEST_MAP: Readonly<Record<string, QuestDef>> = Object.freeze(
  QUESTS.reduce<Record<string, QuestDef>>((acc, quest) => {
    acc[quest.id] = quest;
    return acc;
  }, {}),
);

export function getQuest(id: string): QuestDef {
  const quest = QUEST_MAP[id];
  if (!quest) throw new Error(`Unknown quest "${id}"`);
  return quest;
}

export const CHAPTER_COUNT = CHAPTERS.length;
