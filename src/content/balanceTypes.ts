/**
 * Content contracts for Clanforge Kingdoms.
 *
 * Every balancing number in the game lives in a data record that satisfies one of these
 * interfaces. Systems read the records; they never hard-code stats. All records are validated
 * on startup by `content/validateContent.ts`.
 */

export type ResourceKind = 'gold' | 'aether';
export type CurrencyKind = ResourceKind | 'crests';

export type BuildingCategory = 'core' | 'resources' | 'army' | 'defences' | 'walls' | 'traps' | 'decorations';

/**
 * Functional role. Drives troop target preferences, loot, destruction weighting and UI grouping.
 */
export type BuildingRole =
  | 'citadel'
  | 'builder'
  | 'clanhall'
  | 'producer'
  | 'storage'
  | 'barracks'
  | 'camp'
  | 'research'
  | 'spellforge'
  | 'defence'
  | 'wall'
  | 'trap'
  | 'decoration';

export type TargetClass = 'ground' | 'air' | 'both';
export type MovementLayer = 'ground' | 'air';
export type DamageType = 'physical' | 'arcane';

export type ProjectileId =
  | 'cannonball'
  | 'arrow'
  | 'mortarShell'
  | 'stormBolt'
  | 'arcanePulse'
  | 'bastionSlug'
  | 'rangerArrow'
  | 'emberOrb'
  | 'lanceSpark'
  | 'bombardShell'
  | 'healBeam';

export interface ProjectileDef {
  readonly id: ProjectileId;
  /** Tiles per second. */
  readonly speed: number;
  /** 0 = flat trajectory, higher = more lob. */
  readonly arc: number;
  readonly radius: number;
  readonly colour: number;
  readonly emissive: number;
  readonly trail: boolean;
  /** Impact particle preset key. */
  readonly impact: 'spark' | 'blast' | 'arcane' | 'dust' | 'heal';
}

export interface AttackProfile {
  readonly damage: number;
  /** Seconds between attacks. */
  readonly attackInterval: number;
  /** Tiles, measured from the edge of the attacker's footprint. */
  readonly range: number;
  /** Optional dead zone; the Blast Mortar cannot hit anything closer than this. */
  readonly minRange?: number;
  readonly targets: TargetClass;
  readonly damageType: DamageType;
  /** Tiles. Full damage inside `splashRadius * 0.5`, 60% out to `splashRadius`. */
  readonly splashRadius?: number;
  readonly projectile: ProjectileId;
  /** Radians per second the turret can rotate. */
  readonly aimSpeed: number;
}

export interface ProductionProfile {
  readonly resource: ResourceKind;
  readonly perHour: number;
  /** Internal storage; production halts when full until the player collects. */
  readonly capacity: number;
}

export interface StorageProfile {
  readonly gold: number;
  readonly aether: number;
}

export interface TrapProfile {
  readonly damage: number;
  /** Tiles. */
  readonly radius: number;
  readonly targets: TargetClass;
  /** Tiles from the trap centre that triggers it. */
  readonly triggerRadius: number;
  readonly damageType: DamageType;
  /** Spring Snare only removes units whose housing is at or below this value. */
  readonly maxHousingRemoved?: number;
  /** Heavy Mine / Seeking Air Charge prefer units at or above this housing. */
  readonly preferredHousing?: number;
  readonly effect: 'launch' | 'blast' | 'pierce' | 'airblast' | 'seek';
}

export interface BuildingLevelDef {
  readonly level: number;
  readonly health: number;
  readonly costGold: number;
  readonly costAether: number;
  /** Seconds of build/upgrade time at 1x speed. */
  readonly buildSeconds: number;
  readonly xp: number;
  /** Minimum Citadel level required to reach this level. */
  readonly requiredCitadel: number;
  readonly production?: ProductionProfile;
  readonly storage?: StorageProfile;
  /** Army Camp troop housing contribution. */
  readonly housing?: number;
  /** Training Hall parallel queue length. */
  readonly queueSlots?: number;
  /** Research Sanctum troop level cap. */
  readonly troopLevelCap?: number;
  /** Spell Forge capacity. */
  readonly spellSlots?: number;
  /** Clan Hall reinforcement housing. */
  readonly reinforcementHousing?: number;
  readonly attack?: AttackProfile;
  readonly trap?: TrapProfile;
  /** Visual variant index used by the procedural model factory. */
  readonly visualTier: number;
}

export interface BuildingDef {
  readonly id: string;
  readonly name: string;
  readonly category: BuildingCategory;
  readonly role: BuildingRole;
  readonly description: string;
  readonly lore: string;
  /** Footprint in tiles at rotation 0. */
  readonly footprint: { readonly w: number; readonly h: number };
  readonly requiredCitadel: number;
  /** Build limit per Citadel level, index 0 = Citadel 1. `0` means not yet available. */
  readonly limits: readonly [number, number, number, number, number];
  /** Maximum building level per Citadel level, index 0 = Citadel 1. `0` means locked. */
  readonly maxLevelByCitadel: readonly [number, number, number, number, number];
  readonly levels: readonly BuildingLevelDef[];
  /** Hidden from attackers until triggered. */
  readonly hidden?: boolean;
  /** Can the player relocate it? Decorations and walls can, the Citadel can too. */
  readonly movable: boolean;
  /** Counts towards the raid destruction percentage. */
  readonly countsForDestruction: boolean;
  /** Icon glyph used by the DOM UI (original SVG symbol key). */
  readonly icon: string;
  /** Accessible label prefix, e.g. "Cannon Turret, level 3". */
  readonly accessibleName: string;
  /** Fraction of stored resources lootable in a raid. */
  readonly lootFraction: number;
  /** Wall style tier mapping - only for walls. */
  readonly wallStyle?: 'wood' | 'reinforced' | 'runic';
  /** Upgrading swaps this building into another definition (wall style progression). */
  readonly upgradesInto?: string;
}

export type TargetPreference =
  | 'nearest'
  | 'walls'
  | 'resources'
  | 'defences'
  | 'friendlyDamaged';

export type TroopSpecial =
  | 'none'
  | 'shieldGuard'
  | 'wallBreaker'
  | 'lootRush'
  | 'taunt'
  | 'emberSplash'
  | 'skyStrike'
  | 'siegeLob'
  | 'healPulse'
  | 'shockwave';

export interface TroopLevelDef {
  readonly level: number;
  readonly health: number;
  readonly damage: number;
  /** Healing per pulse for the Battle Healer. */
  readonly heal?: number;
  /** Aether cost of researching *into* this level. Level 1 costs 0. */
  readonly researchAether: number;
  readonly researchSeconds: number;
  readonly xp: number;
}

export interface TroopDef {
  readonly id: string;
  readonly name: string;
  readonly lore: string;
  readonly role: string;
  readonly unlockCitadel: number;
  readonly unlockTrainingHall: number;
  readonly housing: number;
  readonly trainCostAether: number;
  readonly trainSeconds: number;
  readonly movement: MovementLayer;
  /** Tiles per second. */
  readonly speed: number;
  readonly attackInterval: number;
  /** Tiles, edge-to-edge. <= 0.85 counts as melee. */
  readonly attackRange: number;
  readonly minRange?: number;
  readonly targetPreference: TargetPreference;
  readonly damageType: DamageType;
  readonly splashRadius?: number;
  readonly projectile?: ProjectileId;
  readonly special: TroopSpecial;
  readonly deathEffect: 'puff' | 'shatter' | 'ember' | 'sparkle' | 'stunPulse';
  readonly audio: {
    readonly deploy: string;
    readonly attack: string;
    readonly death: string;
  };
  readonly maxLevelByCitadel: readonly [number, number, number, number, number];
  readonly levels: readonly TroopLevelDef[];
  readonly steering: {
    /** Tiles - personal space radius used by local separation. */
    readonly separation: number;
    /** Tiles - required corridor width; the Iron Golem needs more. */
    readonly clearance: number;
    /** Damage multiplier when hitting walls. */
    readonly wallDamageMultiplier: number;
    /** Seconds a troop stays committed to a target before it may reconsider. */
    readonly targetCommitment: number;
  };
  readonly visual: {
    readonly primary: number;
    readonly secondary: number;
    readonly accent: number;
    readonly scale: number;
    readonly silhouette: 'swordsman' | 'archer' | 'breaker' | 'runner' | 'shield' | 'mage' | 'flyer' | 'bomber' | 'healer' | 'golem';
  };
  readonly icon: string;
}

export interface CitadelLevelDef {
  readonly level: number;
  readonly title: string;
  readonly fantasy: string;
  readonly costGold: number;
  readonly buildSeconds: number;
  /** Side length of the buildable island area. */
  readonly buildableTiles: number;
  readonly armyCapacity: number;
  readonly builders: number;
  readonly unlockedBuildings: readonly string[];
  readonly unlockedTroops: readonly string[];
  readonly unlockNotes: readonly string[];
  readonly xpReward: number;
}

export interface SpellDef {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly unlockCitadel: number;
  readonly costAether: number;
  readonly brewSeconds: number;
  readonly radius: number;
  readonly durationSeconds: number;
  readonly effect: 'rally' | 'mend';
  readonly magnitude: number;
  readonly icon: string;
}

export interface QuestDef {
  readonly id: string;
  readonly chapter: number;
  readonly chapterTitle: string;
  readonly name: string;
  readonly description: string;
  readonly goal: QuestGoal;
  readonly rewards: { readonly gold?: number; readonly aether?: number; readonly xp?: number; readonly crests?: number };
  readonly requiredCitadel: number;
}

export type QuestGoal =
  | { readonly kind: 'buildCount'; readonly buildingId: string; readonly count: number }
  | { readonly kind: 'buildRole'; readonly role: BuildingRole; readonly count: number }
  | { readonly kind: 'collectResource'; readonly resource: ResourceKind; readonly amount: number }
  | { readonly kind: 'upgradeRole'; readonly role: BuildingRole; readonly count: number }
  | { readonly kind: 'trainTroops'; readonly count: number }
  | { readonly kind: 'trainSpecificTroop'; readonly troopId: string; readonly count: number }
  | { readonly kind: 'armyCapacity'; readonly capacity: number }
  | { readonly kind: 'winRaids'; readonly count: number }
  | { readonly kind: 'earnCrests'; readonly count: number }
  | { readonly kind: 'researchTroop'; readonly count: number }
  | { readonly kind: 'citadelLevel'; readonly level: number }
  | { readonly kind: 'placeWalls'; readonly count: number }
  | { readonly kind: 'destroyRole'; readonly role: BuildingRole; readonly count: number };

export type Difficulty = 'Easy' | 'Balanced' | 'Hard';

export interface EnemyBasePlacement {
  readonly buildingId: string;
  readonly tileX: number;
  readonly tileZ: number;
  readonly level: number;
  readonly rotation: number;
}

export interface EnemyBaseDef {
  readonly id: string;
  readonly name: string;
  readonly flavour: string;
  readonly citadelLevel: number;
  readonly difficulty: Difficulty;
  readonly requiredCitadel: number;
  readonly suggestedArmy: number;
  readonly firstWinCrestTokens: number;
  readonly loot: { readonly gold: number; readonly aether: number };
  readonly placements: readonly EnemyBasePlacement[];
  readonly previewCamera: { readonly zoom: number; readonly yaw: number };
  readonly tier: number;
}

export interface EconomyConfig {
  readonly startingGold: number;
  readonly startingAether: number;
  readonly startingBuilders: number;
  readonly baseStorageGold: number;
  readonly baseStorageAether: number;
  readonly trainingRefundFraction: number;
  readonly offlineCapHours: number;
  readonly battleDurationSeconds: number;
  readonly lootDestroyedBonus: number;
  readonly crestThresholdPercent: number;
  readonly builderUnlockCitadel: number;
  readonly deployMarginTiles: number;
  readonly xpPerCrest: number;
  readonly xpCurve: readonly number[];
}
