import type {
  AttackProfile,
  BuildingDef,
  BuildingLevelDef,
  ProductionProfile,
  StorageProfile,
  TrapProfile,
} from './balanceTypes';

/* ------------------------------------------------------------------------------------------- *
 * Curve helpers
 *
 * Level tables are generated from explicit named curves rather than typed out by hand. The
 * generated records are still plain data: systems only ever read `BUILDINGS[id].levels[n]`.
 * ------------------------------------------------------------------------------------------- */

interface Curve {
  readonly base: number;
  readonly factor: number;
  /** Rounding step for readability. */
  readonly step?: number;
  readonly max?: number;
}

function curveAt(c: Curve, level: number): number {
  const raw = c.base * Math.pow(c.factor, Math.max(0, level - 1));
  const step = c.step ?? 1;
  const rounded = Math.max(step, Math.round(raw / step) * step);
  return c.max !== undefined ? Math.min(c.max, rounded) : rounded;
}

const MAX_BUILD_SECONDS = 8 * 3600;

function xpFor(buildSeconds: number): number {
  return Math.max(1, Math.round(Math.sqrt(Math.max(1, buildSeconds)) * 1.4));
}

/** First Citadel level whose cap allows the given building level. */
function requiredCitadelFor(caps: readonly number[], level: number): number {
  for (let i = 0; i < caps.length; i++) {
    if ((caps[i] ?? 0) >= level) return i + 1;
  }
  return caps.length;
}

function visualTierFor(level: number, maxLevel: number, tiers = 4): number {
  if (maxLevel <= 1) return 1;
  const span = Math.ceil(maxLevel / tiers);
  return Math.min(tiers, 1 + Math.floor((level - 1) / span));
}

interface BuildingSpec {
  readonly id: string;
  readonly name: string;
  readonly category: BuildingDef['category'];
  readonly role: BuildingDef['role'];
  readonly description: string;
  readonly lore: string;
  readonly footprint: { readonly w: number; readonly h: number };
  readonly limits: BuildingDef['limits'];
  readonly maxLevelByCitadel: BuildingDef['maxLevelByCitadel'];
  readonly icon: string;
  readonly movable?: boolean;
  readonly countsForDestruction?: boolean;
  readonly lootFraction?: number;
  readonly hidden?: boolean;
  readonly wallStyle?: BuildingDef['wallStyle'];
  readonly health: Curve;
  readonly costGold?: Curve;
  readonly costAether?: Curve;
  readonly buildSeconds: Curve;
  /** Extra per-level fields (production, storage, attack, trap, housing...). */
  readonly extra?: (level: number, maxLevel: number) => Partial<BuildingLevelDef>;
  /** Explicit overrides keyed by level, applied last. */
  readonly overrides?: Readonly<Record<number, Partial<BuildingLevelDef>>>;
}

function buildDef(spec: BuildingSpec): BuildingDef {
  const maxLevel = Math.max(...spec.maxLevelByCitadel);
  const levels: BuildingLevelDef[] = [];
  for (let level = 1; level <= maxLevel; level++) {
    const buildSeconds = Math.min(MAX_BUILD_SECONDS, curveAt(spec.buildSeconds, level));
    const base: BuildingLevelDef = {
      level,
      health: curveAt(spec.health, level),
      costGold: spec.costGold ? curveAt(spec.costGold, level) : 0,
      costAether: spec.costAether ? curveAt(spec.costAether, level) : 0,
      buildSeconds,
      xp: xpFor(buildSeconds),
      requiredCitadel: requiredCitadelFor(spec.maxLevelByCitadel, level),
      visualTier: visualTierFor(level, maxLevel),
      ...(spec.extra ? spec.extra(level, maxLevel) : {}),
    };
    levels.push({ ...base, ...(spec.overrides?.[level] ?? {}) });
  }
  const requiredCitadel = requiredCitadelFor(spec.maxLevelByCitadel, 1);
  return {
    id: spec.id,
    name: spec.name,
    category: spec.category,
    role: spec.role,
    description: spec.description,
    lore: spec.lore,
    footprint: spec.footprint,
    requiredCitadel,
    limits: spec.limits,
    maxLevelByCitadel: spec.maxLevelByCitadel,
    levels,
    hidden: spec.hidden ?? false,
    movable: spec.movable ?? true,
    countsForDestruction: spec.countsForDestruction ?? true,
    icon: spec.icon,
    accessibleName: spec.name,
    lootFraction: spec.lootFraction ?? 0,
    wallStyle: spec.wallStyle,
  };
}

/* ------------------------------------------------------------------------------------------- *
 * Shared profile factories
 * ------------------------------------------------------------------------------------------- */

function production(resource: ProductionProfile['resource'], perHour: Curve, level: number): ProductionProfile {
  const rate = curveAt(perHour, level);
  return { resource, perHour: rate, capacity: Math.round(rate * 3) };
}

function storage(gold: Curve | null, aether: Curve | null, level: number): StorageProfile {
  return {
    gold: gold ? curveAt(gold, level) : 0,
    aether: aether ? curveAt(aether, level) : 0,
  };
}

interface AttackSpec extends Omit<AttackProfile, 'damage'> {
  readonly damage: Curve;
}

function attack(spec: AttackSpec, level: number): AttackProfile {
  const { damage, ...rest } = spec;
  return { ...rest, damage: curveAt(damage, level) };
}

interface TrapSpec extends Omit<TrapProfile, 'damage' | 'maxHousingRemoved'> {
  readonly damage: Curve;
  readonly housingPerLevel?: number;
  readonly housingBase?: number;
}

function trap(spec: TrapSpec, level: number): TrapProfile {
  const { damage, housingPerLevel, housingBase, ...rest } = spec;
  const profile: TrapProfile = { ...rest, damage: curveAt(damage, level) };
  if (housingPerLevel !== undefined) {
    return { ...profile, maxHousingRemoved: (housingBase ?? 1) + housingPerLevel * level };
  }
  return profile;
}

/* ------------------------------------------------------------------------------------------- *
 * A. Core buildings
 * ------------------------------------------------------------------------------------------- */

const CITADEL_STORAGE: readonly StorageProfile[] = [
  { gold: 2600, aether: 1600 },
  { gold: 3500, aether: 2600 },
  { gold: 6000, aether: 4200 },
  { gold: 11_000, aether: 7800 },
  { gold: 20_000, aether: 14_000 },
];

const CITADEL_COST_GOLD: readonly number[] = [0, 4000, 18_000, 75_000, 250_000];
const CITADEL_BUILD_SECONDS: readonly number[] = [0, 300, 1200, 3600, 14_400];
const CITADEL_HEALTH: readonly number[] = [1400, 2100, 3100, 4400, 6200];

const citadelCore = buildDef({
  id: 'citadelCore',
  name: 'Citadel Core',
  category: 'core',
  role: 'citadel',
  description: 'The heart of the kingdom. Its crystal core powers every rune on the island.',
  lore: 'Forged by the Skywrights before the Sundering, the Core still remembers the old songs.',
  footprint: { w: 4, h: 4 },
  limits: [1, 1, 1, 1, 1],
  maxLevelByCitadel: [1, 2, 3, 4, 5],
  icon: 'citadel',
  lootFraction: 0.25,
  health: { base: 1400, factor: 1.45 },
  buildSeconds: { base: 300, factor: 3 },
  costGold: { base: 4000, factor: 4 },
  extra: (level) => ({
    health: CITADEL_HEALTH[level - 1] ?? 6200,
    costGold: CITADEL_COST_GOLD[level - 1] ?? 0,
    buildSeconds: CITADEL_BUILD_SECONDS[level - 1] ?? 0,
    storage: CITADEL_STORAGE[level - 1] ?? CITADEL_STORAGE[4],
    requiredCitadel: level,
    visualTier: level,
    xp: level === 1 ? 0 : xpFor(CITADEL_BUILD_SECONDS[level - 1] ?? 300) * 4,
  }),
});

const builderLodge = buildDef({
  id: 'builderLodge',
  name: 'Builder Lodge',
  category: 'core',
  role: 'builder',
  description: 'Houses one builder. Each completed lodge lets you run one more project at a time.',
  lore: 'Lodge crews trade stories and stone dust in equal measure.',
  footprint: { w: 2, h: 2 },
  limits: [1, 2, 2, 2, 2],
  maxLevelByCitadel: [1, 2, 3, 4, 5],
  icon: 'builder',
  health: { base: 500, factor: 1.3 },
  costGold: { base: 2500, factor: 2.4, step: 50 },
  buildSeconds: { base: 60, factor: 2.2 },
  overrides: { 1: { costGold: 0, buildSeconds: 15 } },
});

const clanHall = buildDef({
  id: 'clanHall',
  name: 'Clan Hall',
  category: 'core',
  role: 'clanhall',
  description: 'Stores a reinforcement squad you can pick before a raid.',
  lore: 'Allies of the Clanforge banner leave a few of their own behind to help.',
  footprint: { w: 3, h: 3 },
  limits: [0, 0, 0, 0, 1],
  maxLevelByCitadel: [0, 0, 0, 0, 2],
  icon: 'clanhall',
  health: { base: 1200, factor: 1.3 },
  costGold: { base: 60_000, factor: 1.8, step: 500 },
  buildSeconds: { base: 3600, factor: 2 },
  extra: (level) => ({ reinforcementHousing: 10 + level * 5 }),
});

/* ------------------------------------------------------------------------------------------- *
 * B. Resource buildings
 * ------------------------------------------------------------------------------------------- */

const goldMine = buildDef({
  id: 'goldMine',
  name: 'Gold Mine',
  category: 'resources',
  role: 'producer',
  description: 'Digs gold from the island root. Tap to collect once its cart is full.',
  lore: 'The deeper shafts hum with the same note as the Core.',
  footprint: { w: 3, h: 3 },
  limits: [2, 3, 4, 5, 6],
  maxLevelByCitadel: [2, 4, 6, 8, 10],
  icon: 'gold',
  lootFraction: 1,
  health: { base: 420, factor: 1.22 },
  costGold: { base: 300, factor: 1.62, step: 10 },
  buildSeconds: { base: 30, factor: 1.78 },
  extra: (level) => ({ production: production('gold', { base: 210, factor: 1.28, step: 5 }, level) }),
});

const aetherWell = buildDef({
  id: 'aetherWell',
  name: 'Aether Well',
  category: 'resources',
  role: 'producer',
  description: 'Draws raw aether from a cloud vein. Powers troops and research.',
  lore: 'Well-tenders claim the aether tastes faintly of thunderstorms.',
  footprint: { w: 3, h: 3 },
  limits: [2, 3, 4, 5, 6],
  maxLevelByCitadel: [2, 4, 6, 8, 10],
  icon: 'aether',
  lootFraction: 1,
  health: { base: 420, factor: 1.22 },
  costGold: { base: 340, factor: 1.62, step: 10 },
  buildSeconds: { base: 35, factor: 1.78 },
  extra: (level) => ({ production: production('aether', { base: 160, factor: 1.28, step: 5 }, level) }),
});

const goldVault = buildDef({
  id: 'goldVault',
  name: 'Gold Vault',
  category: 'resources',
  role: 'storage',
  description: 'Raises how much gold your kingdom can hold.',
  lore: 'Bronze-banded crates stacked to the rafters, each stamped with the Clanforge sigil.',
  footprint: { w: 3, h: 3 },
  limits: [1, 1, 2, 2, 3],
  maxLevelByCitadel: [1, 3, 6, 8, 10],
  icon: 'vault',
  lootFraction: 0.6,
  health: { base: 500, factor: 1.24 },
  costGold: { base: 500, factor: 1.68, step: 10 },
  buildSeconds: { base: 45, factor: 1.8 },
  extra: (level) => ({ storage: storage({ base: 2500, factor: 1.55, step: 50 }, null, level) }),
});

const aetherReservoir = buildDef({
  id: 'aetherReservoir',
  name: 'Aether Reservoir',
  category: 'resources',
  role: 'storage',
  description: 'Raises how much aether your kingdom can hold.',
  lore: 'Crystal tanks that brighten as they fill, casting cyan light across the yard.',
  footprint: { w: 3, h: 3 },
  limits: [1, 1, 2, 2, 3],
  maxLevelByCitadel: [1, 3, 6, 8, 10],
  icon: 'reservoir',
  lootFraction: 0.6,
  health: { base: 500, factor: 1.24 },
  costGold: { base: 520, factor: 1.68, step: 10 },
  buildSeconds: { base: 45, factor: 1.8 },
  extra: (level) => ({ storage: storage(null, { base: 1900, factor: 1.52, step: 50 }, level) }),
});

/* ------------------------------------------------------------------------------------------- *
 * C. Army buildings
 * ------------------------------------------------------------------------------------------- */

const trainingHall = buildDef({
  id: 'trainingHall',
  name: 'Training Hall',
  category: 'army',
  role: 'barracks',
  description: 'Trains troops. Higher levels unlock more troop classes and longer queues.',
  lore: 'Sawdust, sweat and the steady clack of practice blades.',
  footprint: { w: 3, h: 3 },
  limits: [1, 1, 2, 2, 2],
  maxLevelByCitadel: [2, 4, 6, 8, 10],
  icon: 'barracks',
  health: { base: 480, factor: 1.22 },
  costGold: { base: 600, factor: 1.66, step: 10 },
  buildSeconds: { base: 40, factor: 1.76 },
  extra: (level) => ({ queueSlots: 2 + Math.floor((level - 1) / 3) }),
});

const armyCamp = buildDef({
  id: 'armyCamp',
  name: 'Army Camp',
  category: 'army',
  role: 'camp',
  description: 'Houses your standing army. Total housing across all camps is your army capacity.',
  lore: 'Canvas, cookfires and the low grumble of soldiers waiting for orders.',
  footprint: { w: 4, h: 4 },
  limits: [1, 2, 2, 3, 3],
  maxLevelByCitadel: [1, 3, 5, 7, 9],
  icon: 'camp',
  health: { base: 320, factor: 1.2 },
  costAether: { base: 800, factor: 1.7, step: 10 },
  buildSeconds: { base: 60, factor: 1.75 },
  extra: (level) => ({ housing: [20, 24, 28, 32, 36, 40, 44, 48, 52][level - 1] ?? 52 }),
});

const researchSanctum = buildDef({
  id: 'researchSanctum',
  name: 'Research Sanctum',
  category: 'army',
  role: 'research',
  description: 'Researches troop levels. One project at a time; the level cap rises with the Sanctum.',
  lore: 'Chalk diagrams cover every surface, including two of the scholars.',
  footprint: { w: 3, h: 3 },
  limits: [0, 1, 1, 1, 1],
  maxLevelByCitadel: [0, 2, 4, 6, 8],
  icon: 'research',
  health: { base: 620, factor: 1.22 },
  costAether: { base: 1200, factor: 1.72, step: 10 },
  buildSeconds: { base: 120, factor: 1.72 },
  extra: (level) => ({ troopLevelCap: Math.min(10, level + 2) }),
});

const spellForge = buildDef({
  id: 'spellForge',
  name: 'Spell Forge',
  category: 'army',
  role: 'spellforge',
  description: 'Brews tactical sigils you can cast during a raid.',
  lore: 'Every sigil is a promise written in aether and paid for in sleep.',
  footprint: { w: 3, h: 3 },
  limits: [0, 0, 1, 1, 1],
  maxLevelByCitadel: [0, 0, 2, 4, 6],
  icon: 'spell',
  health: { base: 700, factor: 1.22 },
  costAether: { base: 3000, factor: 1.7, step: 50 },
  buildSeconds: { base: 300, factor: 1.7 },
  extra: (level) => ({ spellSlots: Math.min(2, 1 + Math.floor((level - 1) / 3)) }),
});

/* ------------------------------------------------------------------------------------------- *
 * D. Defences
 * ------------------------------------------------------------------------------------------- */

const cannonTurret = buildDef({
  id: 'cannonTurret',
  name: 'Cannon Turret',
  category: 'defences',
  role: 'defence',
  description: 'Reliable single-target ground defence. Cannot hit flyers.',
  lore: 'Bronze barrel, iron nerve.',
  footprint: { w: 3, h: 3 },
  limits: [2, 3, 4, 5, 6],
  maxLevelByCitadel: [2, 4, 6, 8, 10],
  icon: 'cannon',
  health: { base: 460, factor: 1.2 },
  costGold: { base: 250, factor: 1.64, step: 10 },
  buildSeconds: { base: 25, factor: 1.76 },
  extra: (level) => ({
    attack: attack(
      {
        damage: { base: 22, factor: 1.14 },
        attackInterval: 0.8,
        range: 7.5,
        targets: 'ground',
        damageType: 'physical',
        projectile: 'cannonball',
        aimSpeed: 3,
      },
      level,
    ),
  }),
});

const archerSpire = buildDef({
  id: 'archerSpire',
  name: 'Archer Spire',
  category: 'defences',
  role: 'defence',
  description: 'Tall tower with fast arrows. Hits ground and air.',
  lore: 'Spire wardens count their arrows in dozens, never singles.',
  footprint: { w: 3, h: 3 },
  limits: [0, 2, 3, 4, 5],
  maxLevelByCitadel: [0, 3, 5, 7, 9],
  icon: 'spire',
  health: { base: 400, factor: 1.2 },
  costGold: { base: 900, factor: 1.6, step: 10 },
  buildSeconds: { base: 60, factor: 1.72 },
  extra: (level) => ({
    attack: attack(
      {
        damage: { base: 13, factor: 1.13 },
        attackInterval: 0.45,
        range: 9,
        targets: 'both',
        damageType: 'physical',
        projectile: 'arrow',
        aimSpeed: 6,
      },
      level,
    ),
  }),
});

const blastMortar = buildDef({
  id: 'blastMortar',
  name: 'Blast Mortar',
  category: 'defences',
  role: 'defence',
  description: 'Long-range splash artillery with a dead zone up close. Ground only.',
  lore: 'It lobs a shell so slowly you can watch your mistakes arrive.',
  footprint: { w: 3, h: 3 },
  limits: [0, 0, 1, 2, 2],
  maxLevelByCitadel: [0, 0, 3, 5, 7],
  icon: 'mortar',
  health: { base: 520, factor: 1.2 },
  costGold: { base: 4000, factor: 1.58, step: 50 },
  buildSeconds: { base: 300, factor: 1.7 },
  extra: (level) => ({
    attack: attack(
      {
        damage: { base: 42, factor: 1.15 },
        attackInterval: 4,
        range: 11.5,
        minRange: 3.5,
        targets: 'ground',
        damageType: 'physical',
        splashRadius: 2.2,
        projectile: 'mortarShell',
        aimSpeed: 1.2,
      },
      level,
    ),
  }),
});

const stormBallista = buildDef({
  id: 'stormBallista',
  name: 'Storm Ballista',
  category: 'defences',
  role: 'defence',
  description: 'Dedicated anti-air. Heavy lightning bolt, slow reload.',
  lore: 'Its tether hums before it fires. Flyers have learned to fear the hum.',
  footprint: { w: 3, h: 3 },
  limits: [0, 0, 0, 1, 2],
  maxLevelByCitadel: [0, 0, 0, 3, 5],
  icon: 'ballista',
  health: { base: 620, factor: 1.2 },
  costGold: { base: 20_000, factor: 1.5, step: 100 },
  buildSeconds: { base: 900, factor: 1.6 },
  extra: (level) => ({
    attack: attack(
      {
        damage: { base: 120, factor: 1.16 },
        attackInterval: 2.4,
        range: 10,
        targets: 'air',
        damageType: 'physical',
        projectile: 'stormBolt',
        aimSpeed: 2,
      },
      level,
    ),
  }),
});

const arcaneTower = buildDef({
  id: 'arcaneTower',
  name: 'Arcane Tower',
  category: 'defences',
  role: 'defence',
  description: 'Short-range splash magic. Excellent against packed light troops, air or ground.',
  lore: 'The rune ring turns whether or not anyone is watching.',
  footprint: { w: 3, h: 3 },
  limits: [0, 0, 0, 1, 2],
  maxLevelByCitadel: [0, 0, 0, 3, 5],
  icon: 'arcane',
  health: { base: 700, factor: 1.2 },
  costGold: { base: 25_000, factor: 1.5, step: 100 },
  buildSeconds: { base: 1200, factor: 1.6 },
  extra: (level) => ({
    attack: attack(
      {
        damage: { base: 28, factor: 1.14 },
        attackInterval: 1.3,
        range: 7,
        targets: 'both',
        damageType: 'arcane',
        splashRadius: 1.7,
        projectile: 'arcanePulse',
        aimSpeed: 4,
      },
      level,
    ),
  }),
});

const guardianBastion = buildDef({
  id: 'guardianBastion',
  name: 'Guardian Bastion',
  category: 'defences',
  role: 'defence',
  description:
    'Durable short-range emplacement. Alternates between a shielded stance and a firing stance.',
  lore: 'Bastion crews sleep in shifts and never fully wake.',
  footprint: { w: 3, h: 3 },
  limits: [0, 0, 0, 0, 1],
  maxLevelByCitadel: [0, 0, 0, 0, 3],
  icon: 'bastion',
  health: { base: 2200, factor: 1.22 },
  costGold: { base: 90_000, factor: 1.4, step: 500 },
  buildSeconds: { base: 5400, factor: 1.5 },
  extra: (level) => ({
    attack: attack(
      {
        damage: { base: 65, factor: 1.16 },
        attackInterval: 1.6,
        range: 4.5,
        targets: 'ground',
        damageType: 'physical',
        projectile: 'bastionSlug',
        aimSpeed: 3,
      },
      level,
    ),
  }),
});

/* ------------------------------------------------------------------------------------------- *
 * E. Walls
 *
 * Ramparts are one placeable structure with nine levels. The visual style advances through
 * three named tiers - Wooden Wall (1-2), Reinforced Wall (3-7) and Runic Wall (8-9) - so
 * upgrading never invalidates an existing placement or a connected wall run.
 * ------------------------------------------------------------------------------------------- */

export const WALL_STYLE_TIERS: readonly { readonly minLevel: number; readonly name: string; readonly style: 'wood' | 'reinforced' | 'runic' }[] = [
  { minLevel: 8, name: 'Runic Wall', style: 'runic' },
  { minLevel: 3, name: 'Reinforced Wall', style: 'reinforced' },
  { minLevel: 1, name: 'Wooden Wall', style: 'wood' },
];

export function wallStyleForLevel(level: number): 'wood' | 'reinforced' | 'runic' {
  for (const tier of WALL_STYLE_TIERS) if (level >= tier.minLevel) return tier.style;
  return 'wood';
}

export function wallNameForLevel(level: number): string {
  for (const tier of WALL_STYLE_TIERS) if (level >= tier.minLevel) return tier.name;
  return 'Wooden Wall';
}

const wall = buildDef({
  id: 'wall',
  name: 'Rampart',
  category: 'walls',
  role: 'wall',
  description:
    'Blocks ground troops and forces attackers to break through. Style advances from timber to runic stone as you upgrade.',
  lore: 'Every stone was carried up the sky stair by hand. Twice.',
  footprint: { w: 1, h: 1 },
  limits: [25, 50, 75, 100, 125],
  maxLevelByCitadel: [2, 3, 5, 7, 9],
  icon: 'wall',
  countsForDestruction: false,
  health: { base: 420, factor: 1.42, step: 5 },
  costGold: { base: 60, factor: 1.75, step: 5 },
  buildSeconds: { base: 12, factor: 1.85 },
  extra: (level) => ({ visualTier: level }),
});

/* ------------------------------------------------------------------------------------------- *
 * F. Traps
 * ------------------------------------------------------------------------------------------- */

const springSnare = buildDef({
  id: 'springSnare',
  name: 'Spring Snare',
  category: 'traps',
  role: 'trap',
  description: 'Hidden coil that flings light ground troops off the island.',
  lore: 'Rearming one is a two-person job and a one-person joke.',
  footprint: { w: 1, h: 1 },
  limits: [0, 2, 3, 4, 5],
  maxLevelByCitadel: [0, 2, 3, 4, 5],
  icon: 'snare',
  hidden: true,
  countsForDestruction: false,
  health: { base: 60, factor: 1.1 },
  costGold: { base: 400, factor: 1.6, step: 10 },
  buildSeconds: { base: 60, factor: 1.6 },
  extra: (level) => ({
    trap: trap(
      {
        damage: { base: 1, factor: 1 },
        radius: 1.4,
        triggerRadius: 1.2,
        targets: 'ground',
        damageType: 'physical',
        effect: 'launch',
        housingPerLevel: 1,
        housingBase: 1,
      },
      level,
    ),
  }),
});

const bombTrap = buildDef({
  id: 'bombTrap',
  name: 'Bomb Trap',
  category: 'traps',
  role: 'trap',
  description: 'Hidden charge that deals splash damage to ground troops.',
  lore: 'A short fuse and a shorter apology.',
  footprint: { w: 1, h: 1 },
  limits: [0, 0, 2, 3, 4],
  maxLevelByCitadel: [0, 0, 2, 3, 4],
  icon: 'bomb',
  hidden: true,
  countsForDestruction: false,
  health: { base: 60, factor: 1.1 },
  costGold: { base: 1200, factor: 1.55, step: 10 },
  buildSeconds: { base: 120, factor: 1.55 },
  extra: (level) => ({
    trap: trap(
      {
        damage: { base: 95, factor: 1.3, step: 5 },
        radius: 2,
        triggerRadius: 1.3,
        targets: 'ground',
        damageType: 'physical',
        effect: 'blast',
      },
      level,
    ),
  }),
});

const heavyMine = buildDef({
  id: 'heavyMine',
  name: 'Heavy Mine',
  category: 'traps',
  role: 'trap',
  description: 'Hidden shaped charge. Enormous single-target damage, prefers heavy ground units.',
  lore: 'Reserved for whatever is loud enough to shake the pins loose.',
  footprint: { w: 1, h: 1 },
  limits: [0, 0, 0, 2, 3],
  maxLevelByCitadel: [0, 0, 0, 2, 3],
  icon: 'mine',
  hidden: true,
  countsForDestruction: false,
  health: { base: 60, factor: 1.1 },
  costGold: { base: 8000, factor: 1.5, step: 100 },
  buildSeconds: { base: 600, factor: 1.5 },
  extra: (level) => ({
    trap: trap(
      {
        damage: { base: 520, factor: 1.3, step: 10 },
        radius: 0.9,
        triggerRadius: 1.2,
        targets: 'ground',
        damageType: 'physical',
        effect: 'pierce',
        preferredHousing: 5,
      },
      level,
    ),
  }),
});

const airBomb = buildDef({
  id: 'airBomb',
  name: 'Air Bomb',
  category: 'traps',
  role: 'trap',
  description: 'Hidden flak charge. Splash damage to flying troops only.',
  lore: 'Set high, tuned to the beat of wings.',
  footprint: { w: 1, h: 1 },
  limits: [0, 0, 0, 2, 3],
  maxLevelByCitadel: [0, 0, 0, 2, 3],
  icon: 'airbomb',
  hidden: true,
  countsForDestruction: false,
  health: { base: 60, factor: 1.1 },
  costGold: { base: 6000, factor: 1.5, step: 100 },
  buildSeconds: { base: 480, factor: 1.5 },
  extra: (level) => ({
    trap: trap(
      {
        damage: { base: 160, factor: 1.3, step: 5 },
        radius: 2.4,
        triggerRadius: 1.5,
        targets: 'air',
        damageType: 'physical',
        effect: 'airblast',
      },
      level,
    ),
  }),
});

const seekingAirCharge = buildDef({
  id: 'seekingAirCharge',
  name: 'Seeking Air Charge',
  category: 'traps',
  role: 'trap',
  description: 'Hidden homing charge. Devastating single-target damage against large flyers.',
  lore: 'It waits, then it decides, then there is no more deciding.',
  footprint: { w: 1, h: 1 },
  limits: [0, 0, 0, 0, 1],
  maxLevelByCitadel: [0, 0, 0, 0, 2],
  icon: 'seeker',
  hidden: true,
  countsForDestruction: false,
  health: { base: 60, factor: 1.1 },
  costGold: { base: 30_000, factor: 1.5, step: 500 },
  buildSeconds: { base: 1800, factor: 1.5 },
  extra: (level) => ({
    trap: trap(
      {
        damage: { base: 950, factor: 1.3, step: 10 },
        radius: 0.7,
        triggerRadius: 4,
        targets: 'air',
        damageType: 'physical',
        effect: 'seek',
        preferredHousing: 5,
      },
      level,
    ),
  }),
});

/* ------------------------------------------------------------------------------------------- *
 * G. Decorations - cosmetic only, never block a tutorial step.
 * ------------------------------------------------------------------------------------------- */

interface DecoSpec {
  id: string;
  name: string;
  cost: number;
  w?: number;
  h?: number;
  icon: string;
  description: string;
}

const DECO_SPECS: readonly DecoSpec[] = [
  { id: 'decoTree', name: 'Sky Pine', cost: 80, icon: 'tree', description: 'A hardy pine that leans towards the wind.' },
  { id: 'decoShrub', name: 'Cloud Shrub', cost: 40, icon: 'shrub', description: 'Round, stubborn and faintly sweet-smelling.' },
  { id: 'decoBanner', name: 'Clan Banner', cost: 150, icon: 'banner', description: 'Snaps smartly in the updraught.' },
  { id: 'decoLantern', name: 'Stone Lantern', cost: 120, icon: 'lantern', description: 'Burns a pale gold all night.' },
  { id: 'decoPillar', name: 'Ruined Pillar', cost: 200, icon: 'pillar', description: 'Older than the Citadel. Nobody moves it far.' },
  { id: 'decoFlowers', name: 'Ember Blooms', cost: 60, icon: 'flower', description: 'Orange petals that glow at dusk.' },
  { id: 'decoDummy', name: 'Training Dummy', cost: 100, icon: 'dummy', description: 'Takes a beating so recruits do not have to.' },
];

const decorations: BuildingDef[] = DECO_SPECS.map((spec) =>
  buildDef({
    id: spec.id,
    name: spec.name,
    category: 'decorations',
    role: 'decoration',
    description: spec.description,
    lore: spec.description,
    footprint: { w: spec.w ?? 1, h: spec.h ?? 1 },
    limits: [12, 16, 20, 24, 30],
    maxLevelByCitadel: [1, 1, 1, 1, 1],
    icon: spec.icon,
    countsForDestruction: false,
    health: { base: 100, factor: 1 },
    costGold: { base: spec.cost, factor: 1, step: 5 },
    buildSeconds: { base: 1, factor: 1 },
  }),
);

/* ------------------------------------------------------------------------------------------- *
 * Registry
 * ------------------------------------------------------------------------------------------- */

const ALL: readonly BuildingDef[] = [
  citadelCore,
  builderLodge,
  clanHall,
  goldMine,
  aetherWell,
  goldVault,
  aetherReservoir,
  trainingHall,
  armyCamp,
  researchSanctum,
  spellForge,
  cannonTurret,
  archerSpire,
  blastMortar,
  stormBallista,
  arcaneTower,
  guardianBastion,
  wall,
  springSnare,
  bombTrap,
  heavyMine,
  airBomb,
  seekingAirCharge,
  ...decorations,
];

export const BUILDINGS: Readonly<Record<string, BuildingDef>> = Object.freeze(
  ALL.reduce<Record<string, BuildingDef>>((acc, def) => {
    acc[def.id] = def;
    return acc;
  }, {}),
);

export const BUILDING_LIST: readonly BuildingDef[] = ALL;

export const BUILDING_IDS = ALL.map((b) => b.id);

export function getBuilding(id: string): BuildingDef {
  const def = BUILDINGS[id];
  if (!def) throw new Error(`Unknown building id "${id}"`);
  return def;
}

export function getBuildingLevel(id: string, level: number): BuildingLevelDef {
  const def = getBuilding(id);
  const clamped = Math.max(1, Math.min(def.levels.length, Math.floor(level)));
  const record = def.levels[clamped - 1];
  if (!record) throw new Error(`Building "${id}" has no level ${level}`);
  return record;
}

export function maxLevelFor(id: string, citadelLevel: number): number {
  const def = getBuilding(id);
  // The Citadel Core is what *sets* the Citadel level, so it cannot be gated by it - otherwise
  // the kingdom could never progress past level 1.
  if (def.role === 'citadel') return def.levels.length;
  const idx = Math.max(1, Math.min(5, Math.floor(citadelLevel))) - 1;
  return def.maxLevelByCitadel[idx] ?? 0;
}

export function buildLimitFor(id: string, citadelLevel: number): number {
  const def = getBuilding(id);
  const idx = Math.max(1, Math.min(5, Math.floor(citadelLevel))) - 1;
  return def.limits[idx] ?? 0;
}

export function displayNameFor(id: string, level: number): string {
  if (id === 'wall') return wallNameForLevel(level);
  return getBuilding(id).name;
}

/** Buildings that shoot back during a raid. */
export const DEFENCE_IDS = ALL.filter((b) => b.role === 'defence').map((b) => b.id);
export const TRAP_IDS = ALL.filter((b) => b.role === 'trap').map((b) => b.id);
export const PRODUCER_IDS = ALL.filter((b) => b.role === 'producer').map((b) => b.id);
export const DECORATION_IDS = decorations.map((b) => b.id);
