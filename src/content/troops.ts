import type { TroopDef, TroopLevelDef } from './balanceTypes';

/* ------------------------------------------------------------------------------------------- *
 * Ten original troop classes.
 *
 * Every troop has a distinct silhouette key, colour block, movement layer, target preference
 * and special behaviour so roles stay readable at isometric zoom.
 * ------------------------------------------------------------------------------------------- */

interface TroopSpec extends Omit<TroopDef, 'levels'> {
  readonly growth: {
    readonly health: number;
    readonly damage: number;
    readonly heal?: number;
    readonly baseHealth: number;
    readonly baseDamage: number;
    readonly baseHeal?: number;
    readonly researchBase: number;
    readonly researchFactor: number;
    readonly researchSecondsBase: number;
    readonly researchSecondsFactor: number;
  };
}

function makeLevels(spec: TroopSpec): TroopLevelDef[] {
  const maxLevel = Math.max(...spec.maxLevelByCitadel);
  const g = spec.growth;
  const levels: TroopLevelDef[] = [];
  for (let level = 1; level <= maxLevel; level++) {
    const step = level - 1;
    const health = Math.round(g.baseHealth * Math.pow(1 + g.health, step));
    const damage = Math.round(g.baseDamage * Math.pow(1 + g.damage, step) * 10) / 10;
    const researchAether =
      level === 1 ? 0 : Math.round((g.researchBase * Math.pow(g.researchFactor, step - 1)) / 10) * 10;
    const researchSeconds =
      level === 1 ? 0 : Math.round(g.researchSecondsBase * Math.pow(g.researchSecondsFactor, step - 1));
    const record: TroopLevelDef = {
      level,
      health,
      damage,
      researchAether,
      researchSeconds,
      xp: level === 1 ? 0 : Math.max(1, Math.round(Math.sqrt(researchSeconds) * 1.6)),
    };
    if (g.baseHeal !== undefined) {
      levels.push({
        ...record,
        heal: Math.round(g.baseHeal * Math.pow(1 + (g.heal ?? 0.1), step)),
      });
    } else {
      levels.push(record);
    }
  }
  return levels;
}

function troop(spec: TroopSpec): TroopDef {
  const { growth: _growth, ...rest } = spec;
  return { ...rest, levels: makeLevels(spec) };
}

const militiaSwordsman = troop({
  id: 'militiaSwordsman',
  name: 'Militia Swordsman',
  lore: 'Farmhands and dock crews who picked up a shield and never put it down.',
  role: 'Cheap all-round ground melee',
  unlockCitadel: 1,
  unlockTrainingHall: 1,
  housing: 1,
  trainCostAether: 25,
  trainSeconds: 12,
  movement: 'ground',
  speed: 1.5,
  attackInterval: 1,
  attackRange: 0.7,
  targetPreference: 'nearest',
  damageType: 'physical',
  special: 'shieldGuard',
  deathEffect: 'puff',
  audio: { deploy: 'troopDeploy', attack: 'swordSwing', death: 'troopDeath' },
  maxLevelByCitadel: [2, 4, 6, 8, 10],
  steering: { separation: 0.45, clearance: 1, wallDamageMultiplier: 1, targetCommitment: 1.2 },
  visual: { primary: 0x3f6fb0, secondary: 0xd9c39a, accent: 0xb8863c, scale: 1, silhouette: 'swordsman' },
  icon: 'sword',
  growth: {
    baseHealth: 92,
    health: 0.11,
    baseDamage: 11,
    damage: 0.1,
    researchBase: 900,
    researchFactor: 1.55,
    researchSecondsBase: 240,
    researchSecondsFactor: 1.5,
  },
});

const longbowRanger = troop({
  id: 'longbowRanger',
  name: 'Longbow Ranger',
  lore: 'Hooded scouts from the Lantern Vale who can hit a coin at forty paces.',
  role: 'Fragile ranged ground damage',
  unlockCitadel: 1,
  unlockTrainingHall: 1,
  housing: 1,
  trainCostAether: 40,
  trainSeconds: 18,
  movement: 'ground',
  speed: 1.9,
  attackInterval: 0.85,
  attackRange: 4.2,
  targetPreference: 'nearest',
  damageType: 'physical',
  projectile: 'rangerArrow',
  special: 'none',
  deathEffect: 'puff',
  audio: { deploy: 'troopDeploy', attack: 'bowRelease', death: 'troopDeath' },
  maxLevelByCitadel: [2, 4, 6, 8, 10],
  steering: { separation: 0.5, clearance: 1, wallDamageMultiplier: 1, targetCommitment: 1.2 },
  visual: { primary: 0x2f8f7a, secondary: 0xe6dcc0, accent: 0x6b4a2a, scale: 0.95, silhouette: 'archer' },
  icon: 'bow',
  growth: {
    baseHealth: 58,
    health: 0.1,
    baseDamage: 14,
    damage: 0.11,
    researchBase: 1100,
    researchFactor: 1.55,
    researchSecondsBase: 300,
    researchSecondsFactor: 1.5,
  },
});

const stonebreaker = troop({
  id: 'stonebreaker',
  name: 'Stonebreaker',
  lore: 'Quarry crews who treat a rampart as an unusually rude wall of rock.',
  role: 'Wall specialist',
  unlockCitadel: 2,
  unlockTrainingHall: 2,
  housing: 2,
  trainCostAether: 90,
  trainSeconds: 30,
  movement: 'ground',
  speed: 1.35,
  attackInterval: 1.4,
  attackRange: 0.75,
  targetPreference: 'walls',
  damageType: 'physical',
  special: 'wallBreaker',
  deathEffect: 'shatter',
  audio: { deploy: 'troopDeploy', attack: 'hammerHit', death: 'troopDeath' },
  maxLevelByCitadel: [0, 3, 5, 7, 9],
  steering: { separation: 0.5, clearance: 1, wallDamageMultiplier: 8, targetCommitment: 2 },
  visual: { primary: 0xd07a2a, secondary: 0x8a8f96, accent: 0x4a3a2a, scale: 1.1, silhouette: 'breaker' },
  icon: 'hammer',
  growth: {
    baseHealth: 130,
    health: 0.12,
    baseDamage: 20,
    damage: 0.12,
    researchBase: 2000,
    researchFactor: 1.55,
    researchSecondsBase: 600,
    researchSecondsFactor: 1.5,
  },
});

const shadowRunner = troop({
  id: 'shadowRunner',
  name: 'Shadow Runner',
  lore: 'Masked couriers turned raiders. They know exactly where the coin is kept.',
  role: 'Fast resource raider',
  unlockCitadel: 2,
  unlockTrainingHall: 3,
  housing: 2,
  trainCostAether: 110,
  trainSeconds: 32,
  movement: 'ground',
  speed: 2.8,
  attackInterval: 0.7,
  attackRange: 0.7,
  targetPreference: 'resources',
  damageType: 'physical',
  special: 'lootRush',
  deathEffect: 'puff',
  audio: { deploy: 'troopDeploy', attack: 'daggerSlash', death: 'troopDeath' },
  maxLevelByCitadel: [0, 3, 5, 7, 9],
  steering: { separation: 0.4, clearance: 1, wallDamageMultiplier: 1, targetCommitment: 1.6 },
  visual: { primary: 0x6b46b0, secondary: 0x2a2340, accent: 0xc9a8ff, scale: 0.95, silhouette: 'runner' },
  icon: 'dagger',
  growth: {
    baseHealth: 96,
    health: 0.11,
    baseDamage: 26,
    damage: 0.12,
    researchBase: 2400,
    researchFactor: 1.55,
    researchSecondsBase: 720,
    researchSecondsFactor: 1.5,
  },
});

const shieldbearer = troop({
  id: 'shieldbearer',
  name: 'Shieldbearer',
  lore: 'Tower-shield veterans who volunteer to be shot at so nobody else is.',
  role: 'Tank that draws defensive fire',
  unlockCitadel: 3,
  unlockTrainingHall: 4,
  housing: 4,
  trainCostAether: 220,
  trainSeconds: 60,
  movement: 'ground',
  speed: 1.15,
  attackInterval: 1.6,
  attackRange: 0.8,
  targetPreference: 'defences',
  damageType: 'physical',
  special: 'taunt',
  deathEffect: 'puff',
  audio: { deploy: 'troopDeploy', attack: 'shieldBash', death: 'troopDeath' },
  maxLevelByCitadel: [0, 0, 4, 6, 8],
  steering: { separation: 0.6, clearance: 1, wallDamageMultiplier: 1, targetCommitment: 2.4 },
  visual: { primary: 0xb0483c, secondary: 0xc98f42, accent: 0xe8e0c8, scale: 1.2, silhouette: 'shield' },
  icon: 'shield',
  growth: {
    baseHealth: 620,
    health: 0.13,
    baseDamage: 24,
    damage: 0.09,
    researchBase: 5000,
    researchFactor: 1.55,
    researchSecondsBase: 1200,
    researchSecondsFactor: 1.45,
  },
});

const emberMage = troop({
  id: 'emberMage',
  name: 'Ember Mage',
  lore: 'Sanctum dropouts who found the loud chapter of the book first.',
  role: 'Ranged splash damage',
  unlockCitadel: 3,
  unlockTrainingHall: 5,
  housing: 4,
  trainCostAether: 260,
  trainSeconds: 70,
  movement: 'ground',
  speed: 1.5,
  attackInterval: 1.5,
  attackRange: 3.4,
  targetPreference: 'nearest',
  damageType: 'arcane',
  splashRadius: 1.6,
  projectile: 'emberOrb',
  special: 'emberSplash',
  deathEffect: 'ember',
  audio: { deploy: 'troopDeploy', attack: 'emberCast', death: 'troopDeath' },
  maxLevelByCitadel: [0, 0, 4, 6, 8],
  steering: { separation: 0.55, clearance: 1, wallDamageMultiplier: 1, targetCommitment: 1.4 },
  visual: { primary: 0x2b2436, secondary: 0xff8a2a, accent: 0xffd08a, scale: 0.9, silhouette: 'mage' },
  icon: 'ember',
  growth: {
    baseHealth: 150,
    health: 0.1,
    baseDamage: 42,
    damage: 0.12,
    researchBase: 6000,
    researchFactor: 1.55,
    researchSecondsBase: 1500,
    researchSecondsFactor: 1.45,
  },
});

const skyLancer = troop({
  id: 'skyLancer',
  name: 'Sky Lancer',
  lore: 'Drake riders who ignore walls entirely and think that is very funny.',
  role: 'Fast single-target flyer',
  unlockCitadel: 4,
  unlockTrainingHall: 6,
  housing: 5,
  trainCostAether: 380,
  trainSeconds: 90,
  movement: 'air',
  speed: 2.5,
  attackInterval: 1,
  attackRange: 2.6,
  targetPreference: 'defences',
  damageType: 'physical',
  projectile: 'lanceSpark',
  special: 'skyStrike',
  deathEffect: 'sparkle',
  audio: { deploy: 'troopDeploy', attack: 'lanceStrike', death: 'troopDeath' },
  maxLevelByCitadel: [0, 0, 0, 4, 7],
  steering: { separation: 0.7, clearance: 0, wallDamageMultiplier: 1, targetCommitment: 2 },
  visual: { primary: 0x3fa8c8, secondary: 0xe8f4ff, accent: 0xffd45a, scale: 1.05, silhouette: 'flyer' },
  icon: 'lance',
  growth: {
    baseHealth: 420,
    health: 0.12,
    baseDamage: 78,
    damage: 0.12,
    researchBase: 9000,
    researchFactor: 1.5,
    researchSecondsBase: 2400,
    researchSecondsFactor: 1.4,
  },
});

const bombardier = troop({
  id: 'bombardier',
  name: 'Bombardier',
  lore: 'Engineers with a crystal mortar strapped on and a very patient attitude.',
  role: 'Slow long-range siege',
  unlockCitadel: 4,
  unlockTrainingHall: 7,
  housing: 5,
  trainCostAether: 420,
  trainSeconds: 100,
  movement: 'ground',
  speed: 1.05,
  attackInterval: 3.2,
  attackRange: 7.5,
  minRange: 2.4,
  targetPreference: 'defences',
  damageType: 'physical',
  splashRadius: 2,
  projectile: 'bombardShell',
  special: 'siegeLob',
  deathEffect: 'ember',
  audio: { deploy: 'troopDeploy', attack: 'mortarFire', death: 'troopDeath' },
  maxLevelByCitadel: [0, 0, 0, 4, 7],
  steering: { separation: 0.6, clearance: 1, wallDamageMultiplier: 1, targetCommitment: 2.6 },
  visual: { primary: 0x5a4a7a, secondary: 0xb0a8c8, accent: 0x8ef0ff, scale: 1.05, silhouette: 'bomber' },
  icon: 'mortar',
  growth: {
    baseHealth: 300,
    health: 0.11,
    baseDamage: 150,
    damage: 0.12,
    researchBase: 11_000,
    researchFactor: 1.5,
    researchSecondsBase: 3000,
    researchSecondsFactor: 1.4,
  },
});

const battleHealer = troop({
  id: 'battleHealer',
  name: 'Battle Healer',
  lore: 'Field menders in turquoise plate. They arrive late and leave last.',
  role: 'Support - heals nearby ground allies',
  unlockCitadel: 5,
  unlockTrainingHall: 8,
  housing: 6,
  trainCostAether: 520,
  trainSeconds: 110,
  movement: 'ground',
  speed: 1.45,
  attackInterval: 1.8,
  attackRange: 3.2,
  targetPreference: 'friendlyDamaged',
  damageType: 'arcane',
  projectile: 'healBeam',
  special: 'healPulse',
  deathEffect: 'sparkle',
  audio: { deploy: 'troopDeploy', attack: 'healPulse', death: 'troopDeath' },
  maxLevelByCitadel: [0, 0, 0, 0, 5],
  steering: { separation: 0.6, clearance: 1, wallDamageMultiplier: 1, targetCommitment: 1.2 },
  visual: { primary: 0xe8f4f0, secondary: 0x3fc8b0, accent: 0xffe89a, scale: 1, silhouette: 'healer' },
  icon: 'heal',
  growth: {
    baseHealth: 500,
    health: 0.12,
    baseDamage: 12,
    damage: 0.08,
    baseHeal: 44,
    heal: 0.1,
    researchBase: 16_000,
    researchFactor: 1.5,
    researchSecondsBase: 3600,
    researchSecondsFactor: 1.4,
  },
});

const ironGolem = troop({
  id: 'ironGolem',
  name: 'Iron Golem',
  lore: 'A Skywright construct woken with a cyan core and a short list of instructions.',
  role: 'Late-game tank and structure crusher',
  unlockCitadel: 5,
  unlockTrainingHall: 9,
  housing: 10,
  trainCostAether: 900,
  trainSeconds: 150,
  movement: 'ground',
  speed: 0.85,
  attackInterval: 2.2,
  attackRange: 0.95,
  targetPreference: 'defences',
  damageType: 'physical',
  special: 'shockwave',
  deathEffect: 'stunPulse',
  audio: { deploy: 'troopDeploy', attack: 'golemSmash', death: 'golemBreak' },
  maxLevelByCitadel: [0, 0, 0, 0, 5],
  steering: { separation: 0.9, clearance: 2, wallDamageMultiplier: 1.5, targetCommitment: 3 },
  visual: { primary: 0x6a6f78, secondary: 0x3a3f48, accent: 0x59e0ea, scale: 1.6, silhouette: 'golem' },
  icon: 'golem',
  growth: {
    baseHealth: 2600,
    health: 0.13,
    baseDamage: 180,
    damage: 0.11,
    researchBase: 24_000,
    researchFactor: 1.5,
    researchSecondsBase: 5400,
    researchSecondsFactor: 1.4,
  },
});

const ALL: readonly TroopDef[] = [
  militiaSwordsman,
  longbowRanger,
  stonebreaker,
  shadowRunner,
  shieldbearer,
  emberMage,
  skyLancer,
  bombardier,
  battleHealer,
  ironGolem,
];

export const TROOPS: Readonly<Record<string, TroopDef>> = Object.freeze(
  ALL.reduce<Record<string, TroopDef>>((acc, def) => {
    acc[def.id] = def;
    return acc;
  }, {}),
);

export const TROOP_LIST: readonly TroopDef[] = ALL;
export const TROOP_IDS: readonly string[] = ALL.map((t) => t.id);

export function getTroop(id: string): TroopDef {
  const def = TROOPS[id];
  if (!def) throw new Error(`Unknown troop id "${id}"`);
  return def;
}

export function getTroopLevel(id: string, level: number): TroopLevelDef {
  const def = getTroop(id);
  const clamped = Math.max(1, Math.min(def.levels.length, Math.floor(level)));
  const record = def.levels[clamped - 1];
  if (!record) throw new Error(`Troop "${id}" has no level ${level}`);
  return record;
}

export function troopMaxLevelForCitadel(id: string, citadelLevel: number): number {
  const def = getTroop(id);
  const idx = Math.max(1, Math.min(5, Math.floor(citadelLevel))) - 1;
  return def.maxLevelByCitadel[idx] ?? 0;
}

/** Damage per second shown in the UI. */
export function troopDps(id: string, level: number): number {
  const def = getTroop(id);
  const lv = getTroopLevel(id, level);
  return Math.round((lv.damage / def.attackInterval) * 10) / 10;
}

export function isMelee(def: TroopDef): boolean {
  return def.attackRange <= 1;
}
