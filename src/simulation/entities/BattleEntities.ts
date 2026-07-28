import type {
  AttackProfile,
  BuildingRole,
  DamageType,
  MovementLayer,
  ProjectileId,
  TrapProfile,
  TroopSpecial,
} from '../../content/balanceTypes';
import type { TileRect } from '../../utils/grid';

/** A structure inside a raid. Positions are in continuous tile space. */
export interface BattleBuilding {
  readonly entityId: number;
  readonly typeId: string;
  readonly level: number;
  readonly rect: TileRect;
  /** Footprint centre in tile space. */
  readonly cx: number;
  readonly cz: number;
  readonly role: BuildingRole;
  readonly isWall: boolean;
  readonly isTrap: boolean;
  readonly countsForDestruction: boolean;
  readonly maxHealth: number;
  health: number;
  destroyed: boolean;
  /** Traps stay hidden from the attacker until they trigger. */
  hidden: boolean;
  triggered: boolean;
  readonly attack?: AttackProfile;
  readonly trap?: TrapProfile;
  /** Seconds until this defence may fire again. */
  cooldown: number;
  targetEntity: number | null;
  /** Turret facing in radians. */
  aim: number;
  /** Guardian Bastion cycles between a shielded and a firing stance. */
  stancePhase: number;
  shielded: boolean;
  lootGoldTotal: number;
  lootAetherTotal: number;
  lootGoldAwarded: number;
  lootAetherAwarded: number;
  /** Set when a trap or death pulse briefly disables the defence. */
  stunnedFor: number;
}

export interface BattleTroop {
  readonly entityId: number;
  readonly troopId: string;
  readonly level: number;
  readonly movement: MovementLayer;
  readonly housing: number;
  readonly special: TroopSpecial;
  readonly damageType: DamageType;
  readonly projectile?: ProjectileId;
  readonly splashRadius?: number;
  readonly attackRange: number;
  readonly minRange?: number;
  readonly attackInterval: number;
  readonly baseSpeed: number;
  readonly clearance: number;
  readonly separation: number;
  readonly wallDamageMultiplier: number;
  readonly targetCommitment: number;
  readonly maxHealth: number;
  readonly damage: number;
  readonly heal: number;
  x: number;
  z: number;
  /** Render altitude in world units; flyers hold a fixed cruise height. */
  y: number;
  facing: number;
  health: number;
  alive: boolean;
  state: 'moving' | 'attacking' | 'dying';
  targetEntity: number | null;
  /** Entity id of a rampart the troop must break to continue. */
  blockingWallEntity: number | null;
  commitUntil: number;
  attackCooldown: number;
  /** Counts attacks for periodic specials such as the Iron Golem shockwave. */
  attackCount: number;
  path: { x: number; z: number }[];
  pathIndex: number;
  repathAt: number;
  stuckTimer: number;
  lastDistanceToGoal: number;
  speedBoostUntil: number;
  tauntCooldown: number;
  /** Purely cosmetic animation phase, advanced by the simulation so replays stay identical. */
  animPhase: number;
  deathTimer: number;
}

export interface BattleProjectile {
  entityId: number;
  readonly defId: ProjectileId;
  sx: number;
  sy: number;
  sz: number;
  tx: number;
  ty: number;
  tz: number;
  x: number;
  y: number;
  z: number;
  elapsed: number;
  duration: number;
  arc: number;
  damage: number;
  splashRadius: number;
  damageType: DamageType;
  /** True when a troop fired it (so it damages buildings), false for defences. */
  fromTroop: boolean;
  targetEntity: number | null;
  heal: boolean;
  alive: boolean;
}

export type BattleEndReason =
  | 'totalDestruction'
  | 'timeExpired'
  | 'armyEliminated'
  | 'retreat'
  | 'none';

export interface BattleResultSummary {
  baseId: string;
  crests: number;
  destructionPercent: number;
  citadelDestroyed: boolean;
  lootGold: number;
  lootAether: number;
  troopsDeployed: number;
  troopsUnused: number;
  durationSeconds: number;
  endReason: BattleEndReason;
  firstWin: boolean;
  crestTokens: number;
  xp: number;
  destroyedByRole: Record<string, number>;
}
