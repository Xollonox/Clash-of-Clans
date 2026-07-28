import type { EnemyBaseDef } from '../content/balanceTypes';
import { getBuilding, getBuildingLevel } from '../content/buildings';
import { ECONOMY } from '../content/economy';
import { baseBounds } from '../content/enemyBases';
import { PROJECTILES } from '../content/projectiles';
import { getSpell } from '../content/spells';
import { getTroop, getTroopLevel } from '../content/troops';
import { MAP_TILES, inMapBounds, type TileRect } from '../utils/grid';
import { clamp, moveTowardsAngle } from '../utils/math';
import {
  applyDamage,
  applyHealing,
  canTarget,
  distanceToFootprint,
  splashMultiplier,
  troopDamageTakenMultiplier,
} from './CombatSystem';
import type { GameEventBus } from './events/GameEventBus';
import { NavigationSystem } from './NavigationSystem';
import { Random, hashStringToSeed } from './Random';
import { evaluateDestruction, type DestructionState } from './VictorySystem';
import { lootForPlacement } from './RewardSystem';
import type {
  BattleBuilding,
  BattleEndReason,
  BattleProjectile,
  BattleResultSummary,
  BattleTroop,
} from './entities/BattleEntities';

/** Fixed simulation step. Rendering interpolates between steps. */
export const BATTLE_TICK_SECONDS = 1 / 30;
const MAX_STEPS_PER_FRAME = 8;
const CRUISE_ALTITUDE = 2.2;

export interface DeploymentZone {
  /** Outer playable bound (map inset). */
  outer: TileRect;
  /** Forbidden inner rectangle - the enemy base plus a one-tile buffer. */
  inner: TileRect;
}

export interface SpellZone {
  spellId: string;
  x: number;
  z: number;
  radius: number;
  remaining: number;
  effect: 'rally' | 'mend';
  magnitude: number;
}

export interface BattleOptions {
  readonly seed?: number;
  readonly durationSeconds?: number;
  readonly mapTiles?: number;
}

/**
 * Deterministic, fixed-step raid simulation.
 *
 * Nothing in here touches Three.js, the DOM or `Math.random`. Rendering observes the entity
 * arrays and the event bus, which is what allows the same seed and the same deployment commands
 * to reproduce a battle exactly regardless of frame rate.
 */
export class BattleSimulation {
  readonly baseId: string;
  readonly nav: NavigationSystem;
  readonly buildings: BattleBuilding[] = [];
  readonly troops: BattleTroop[] = [];
  readonly projectiles: BattleProjectile[] = [];
  readonly spellZones: SpellZone[] = [];
  readonly zone: DeploymentZone;
  readonly mapTiles: number;
  readonly durationSeconds: number;

  /** troopId -> troops still waiting to be deployed. */
  reserve: Record<string, number> = {};
  deployedCount: Record<string, number> = {};
  spellsAvailable: Record<string, number> = {};

  elapsed = 0;
  timeLeft: number;
  paused = false;
  finished = false;
  endReason: BattleEndReason = 'none';

  lootGold = 0;
  lootAether = 0;
  destruction: DestructionState;
  destroyedByRole: Record<string, number> = {};

  private readonly bus: GameEventBus;
  private readonly random: Random;
  private readonly troopLevels: Record<string, number>;
  private accumulator = 0;
  private nextEntityId = 1;
  private readonly byId = new Map<number, BattleBuilding>();
  private readonly troopById = new Map<number, BattleTroop>();
  /** Spatial hash of living troops, rebuilt each step. Cell size is 3 tiles. */
  private readonly troopCells = new Map<number, BattleTroop[]>();
  private lastCountdownAnnounced = -1;

  constructor(
    bus: GameEventBus,
    base: EnemyBaseDef,
    loadout: Readonly<Record<string, number>>,
    troopLevels: Readonly<Record<string, number>>,
    spells: Readonly<Record<string, number>> = {},
    options: BattleOptions = {},
  ) {
    this.bus = bus;
    this.baseId = base.id;
    this.mapTiles = options.mapTiles ?? MAP_TILES;
    this.durationSeconds = options.durationSeconds ?? ECONOMY.battleDurationSeconds;
    this.timeLeft = this.durationSeconds;
    this.random = new Random(options.seed ?? hashStringToSeed(base.id));
    this.troopLevels = { ...troopLevels };
    this.nav = new NavigationSystem(this.mapTiles);

    for (const [troopId, count] of Object.entries(loadout)) {
      if (count > 0) this.reserve[troopId] = count;
    }
    this.spellsAvailable = { ...spells };

    this.buildBase(base);
    this.zone = this.computeZone(base);
    this.destruction = evaluateDestruction(this.buildings);
    this.bus.emit('battle:started', { baseId: base.id });
  }

  /* ----------------------------------------------------------------------------------------- *
   * Setup
   * ----------------------------------------------------------------------------------------- */

  private buildBase(base: EnemyBaseDef): void {
    for (const placement of base.placements) {
      const def = getBuilding(placement.buildingId);
      if (def.role === 'decoration') continue; // decor is cosmetic only, rendered separately
      const level = getBuildingLevel(placement.buildingId, placement.level);
      const w = placement.rotation % 2 === 0 ? def.footprint.w : def.footprint.h;
      const h = placement.rotation % 2 === 0 ? def.footprint.h : def.footprint.w;
      const rect: TileRect = { x: placement.tileX, z: placement.tileZ, w, h };
      const loot = lootForPlacement(placement.buildingId, placement.level);
      const isWall = def.role === 'wall';
      const isTrap = def.role === 'trap';
      const entity: BattleBuilding = {
        entityId: this.nextEntityId++,
        typeId: placement.buildingId,
        level: placement.level,
        rect,
        cx: rect.x + rect.w / 2,
        cz: rect.z + rect.h / 2,
        role: def.role,
        isWall,
        isTrap,
        countsForDestruction: def.countsForDestruction,
        maxHealth: level.health,
        health: level.health,
        destroyed: false,
        hidden: isTrap,
        triggered: false,
        attack: level.attack,
        trap: level.trap,
        cooldown: this.random.range(0, level.attack?.attackInterval ?? 0.5),
        targetEntity: null,
        aim: 0,
        stancePhase: this.random.range(0, 6),
        shielded: false,
        lootGoldTotal: loot.gold,
        lootAetherTotal: loot.aether,
        lootGoldAwarded: 0,
        lootAetherAwarded: 0,
        stunnedFor: 0,
      };
      this.buildings.push(entity);
      this.byId.set(entity.entityId, entity);
      if (isWall) this.nav.addWall(entity.entityId, rect.x, rect.z);
      else if (!isTrap) this.nav.addSolid(entity.entityId, rect.x, rect.z, rect.w, rect.h);
    }
  }

  private computeZone(base: EnemyBaseDef): DeploymentZone {
    const bounds = baseBounds(base);
    const inset = 2;
    const outer: TileRect = {
      x: inset,
      z: inset,
      w: this.mapTiles - inset * 2,
      h: this.mapTiles - inset * 2,
    };
    const pad = 1;
    const inner: TileRect = {
      x: Math.max(0, bounds.minX - pad),
      z: Math.max(0, bounds.minZ - pad),
      w: bounds.maxX - bounds.minX + pad * 2,
      h: bounds.maxZ - bounds.minZ + pad * 2,
    };
    return { outer, inner };
  }

  /* ----------------------------------------------------------------------------------------- *
   * Public commands
   * ----------------------------------------------------------------------------------------- */

  /** True when a tile is inside the marked deployment ring. */
  canDeployAt(tileX: number, tileZ: number): boolean {
    if (this.finished) return false;
    const { outer, inner } = this.zone;
    if (tileX < outer.x || tileZ < outer.z || tileX >= outer.x + outer.w || tileZ >= outer.z + outer.h) {
      return false;
    }
    const insideBase =
      tileX >= inner.x && tileX < inner.x + inner.w && tileZ >= inner.z && tileZ < inner.z + inner.h;
    if (insideBase) return false;
    return inMapBounds(tileX, tileZ, this.mapTiles);
  }

  remainingOf(troopId: string): number {
    return this.reserve[troopId] ?? 0;
  }

  totalRemainingHousing(): number {
    let housing = 0;
    for (const [troopId, count] of Object.entries(this.reserve)) {
      if (count > 0) housing += getTroop(troopId).housing * count;
    }
    return housing;
  }

  /** Deploys one troop at a tile. Returns false when the tile or the reserve is invalid. */
  deploy(troopId: string, tileX: number, tileZ: number): boolean {
    if (this.finished) return false;
    if ((this.reserve[troopId] ?? 0) <= 0) return false;
    if (!this.canDeployAt(tileX, tileZ)) return false;

    const def = getTroop(troopId);
    const level = clamp(this.troopLevels[troopId] ?? 1, 1, def.levels.length);
    const stats = getTroopLevel(troopId, level);
    // Slight deterministic scatter so a rapid multi-tap does not stack units exactly.
    const jitter = 0.34;
    const x = tileX + 0.5 + this.random.range(-jitter, jitter);
    const z = tileZ + 0.5 + this.random.range(-jitter, jitter);

    const troop: BattleTroop = {
      entityId: this.nextEntityId++,
      troopId,
      level,
      movement: def.movement,
      housing: def.housing,
      special: def.special,
      damageType: def.damageType,
      projectile: def.projectile,
      splashRadius: def.splashRadius,
      attackRange: def.attackRange,
      minRange: def.minRange,
      attackInterval: def.attackInterval,
      baseSpeed: def.speed,
      clearance: def.steering.clearance,
      separation: def.steering.separation,
      wallDamageMultiplier: def.steering.wallDamageMultiplier,
      targetCommitment: def.steering.targetCommitment,
      maxHealth: stats.health,
      damage: stats.damage,
      heal: stats.heal ?? 0,
      x,
      z,
      y: def.movement === 'air' ? CRUISE_ALTITUDE : 0,
      facing: 0,
      health: stats.health,
      alive: true,
      state: 'moving',
      targetEntity: null,
      blockingWallEntity: null,
      commitUntil: 0,
      attackCooldown: this.random.range(0, 0.25),
      attackCount: 0,
      path: [],
      pathIndex: 0,
      repathAt: 0,
      stuckTimer: 0,
      lastDistanceToGoal: Number.POSITIVE_INFINITY,
      speedBoostUntil: 0,
      tauntCooldown: 4,
      animPhase: this.random.range(0, Math.PI * 2),
      deathTimer: 0,
    };
    this.troops.push(troop);
    this.troopById.set(troop.entityId, troop);
    this.reserve[troopId] = (this.reserve[troopId] ?? 0) - 1;
    this.deployedCount[troopId] = (this.deployedCount[troopId] ?? 0) + 1;
    this.bus.emit('battle:troopDeployed', { troopId, x, z });
    return true;
  }

  castSpell(spellId: string, tileX: number, tileZ: number): boolean {
    if (this.finished) return false;
    if ((this.spellsAvailable[spellId] ?? 0) <= 0) return false;
    const spell = getSpell(spellId);
    this.spellsAvailable[spellId] = (this.spellsAvailable[spellId] ?? 0) - 1;
    this.spellZones.push({
      spellId,
      x: tileX + 0.5,
      z: tileZ + 0.5,
      radius: spell.radius,
      remaining: spell.durationSeconds,
      effect: spell.effect,
      magnitude: spell.magnitude,
    });
    this.bus.emit('battle:impact', {
      kind: spell.effect === 'rally' ? 'arcane' : 'heal',
      x: tileX + 0.5,
      y: 0.2,
      z: tileZ + 0.5,
      radius: spell.radius,
    });
    return true;
  }

  retreat(): void {
    if (this.finished) return;
    this.end('retreat');
  }

  /** Advances the simulation. `speed` is the player-facing 1x/2x battle speed control. */
  update(deltaMs: number, speed = 1): void {
    if (this.finished || this.paused) return;
    const dt = (deltaMs / 1000) * clamp(speed, 0.1, 4);
    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= BATTLE_TICK_SECONDS && steps < MAX_STEPS_PER_FRAME && !this.finished) {
      this.step(BATTLE_TICK_SECONDS);
      this.accumulator -= BATTLE_TICK_SECONDS;
      steps += 1;
    }
    if (steps === MAX_STEPS_PER_FRAME) this.accumulator = 0;
  }

  /** Exposed for deterministic tests: run exactly N fixed steps. */
  stepFixed(count = 1): void {
    for (let i = 0; i < count && !this.finished; i++) this.step(BATTLE_TICK_SECONDS);
  }

  /* ----------------------------------------------------------------------------------------- *
   * Fixed step
   * ----------------------------------------------------------------------------------------- */

  private step(dt: number): void {
    this.elapsed += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.nav.beginTick(12);
    this.rebuildTroopCells();
    this.updateSpellZones(dt);
    this.updateTraps();
    this.updateTroops(dt);
    this.updateDefences(dt);
    this.updateProjectiles(dt);
    this.cullDead(dt);
    this.announceCountdown();
    this.evaluateEnd();
  }

  private announceCountdown(): void {
    const secondsLeft = Math.ceil(this.timeLeft);
    if (secondsLeft <= 10 && secondsLeft !== this.lastCountdownAnnounced) {
      this.lastCountdownAnnounced = secondsLeft;
      this.bus.emit('battle:countdown', { secondsLeft });
    }
  }

  private cellKey(x: number, z: number): number {
    return (Math.floor(z / 3) + 64) * 4096 + (Math.floor(x / 3) + 64);
  }

  private rebuildTroopCells(): void {
    this.troopCells.clear();
    for (const troop of this.troops) {
      if (!troop.alive) continue;
      const key = this.cellKey(troop.x, troop.z);
      const bucket = this.troopCells.get(key);
      if (bucket) bucket.push(troop);
      else this.troopCells.set(key, [troop]);
    }
  }

  private nearbyTroops(x: number, z: number, radius: number): BattleTroop[] {
    const out: BattleTroop[] = [];
    const cells = Math.ceil(radius / 3);
    for (let dz = -cells; dz <= cells; dz++) {
      for (let dx = -cells; dx <= cells; dx++) {
        const bucket = this.troopCells.get(this.cellKey(x + dx * 3, z + dz * 3));
        if (!bucket) continue;
        for (const troop of bucket) {
          if (!troop.alive) continue;
          if (Math.hypot(troop.x - x, troop.z - z) <= radius) out.push(troop);
        }
      }
    }
    return out;
  }

  /* ----------------------------------------------------------------------------------------- *
   * Spells
   * ----------------------------------------------------------------------------------------- */

  private updateSpellZones(dt: number): void {
    for (let i = this.spellZones.length - 1; i >= 0; i--) {
      const zone = this.spellZones[i]!;
      zone.remaining -= dt;
      const affected = this.nearbyTroops(zone.x, zone.z, zone.radius);
      for (const troop of affected) {
        if (zone.effect === 'rally') {
          troop.speedBoostUntil = Math.max(troop.speedBoostUntil, this.elapsed + 0.2);
        } else if (troop.movement === 'ground') {
          const healed = applyHealing(troop, zone.magnitude * dt);
          if (healed > 0.5) {
            this.bus.emit('battle:heal', { entityId: troop.entityId, amount: healed, x: troop.x, z: troop.z });
          }
        }
      }
      if (zone.remaining <= 0) this.spellZones.splice(i, 1);
    }
  }

  /* ----------------------------------------------------------------------------------------- *
   * Traps
   * ----------------------------------------------------------------------------------------- */

  private updateTraps(): void {
    for (const trap of this.buildings) {
      if (!trap.isTrap || trap.triggered || trap.destroyed || !trap.trap) continue;
      const profile = trap.trap;
      const layer = profile.targets === 'air' ? 'air' : 'ground';
      const candidates = this.nearbyTroops(trap.cx, trap.cz, profile.triggerRadius).filter(
        (troop) => canTarget(profile.targets, troop.movement) && troop.movement === layer,
      );
      if (candidates.length === 0) continue;

      trap.triggered = true;
      trap.hidden = false;
      this.bus.emit('battle:trapTriggered', {
        entityId: trap.entityId,
        typeId: trap.typeId,
        x: trap.cx,
        z: trap.cz,
      });
      this.bus.emit('battle:impact', {
        kind: profile.effect === 'launch' ? 'dust' : 'blast',
        x: trap.cx,
        y: 0.3,
        z: trap.cz,
        radius: profile.radius,
      });

      if (profile.effect === 'launch') {
        const limit = profile.maxHousingRemoved ?? 2;
        for (const troop of this.nearbyTroops(trap.cx, trap.cz, profile.radius)) {
          if (troop.movement !== 'ground') continue;
          if (troop.housing <= limit) this.killTroop(troop);
          else applyDamage(troop, profile.damage);
        }
      } else if (profile.effect === 'pierce' || profile.effect === 'seek') {
        const pool = this.nearbyTroops(trap.cx, trap.cz, Math.max(profile.radius, profile.triggerRadius));
        const eligible = pool.filter((t) => canTarget(profile.targets, t.movement));
        // Prefer the heaviest unit, which is what these charges are built for.
        eligible.sort((a, b) => b.housing - a.housing || a.entityId - b.entityId);
        const victim = eligible[0];
        if (victim) {
          this.damageTroop(victim, profile.damage, false);
        }
      } else {
        for (const troop of this.nearbyTroops(trap.cx, trap.cz, profile.radius)) {
          if (!canTarget(profile.targets, troop.movement)) continue;
          const distance = Math.hypot(troop.x - trap.cx, troop.z - trap.cz);
          this.damageTroop(troop, profile.damage * splashMultiplier(distance, profile.radius), false);
        }
      }

      trap.destroyed = true;
      trap.health = 0;
    }
  }

  /* ----------------------------------------------------------------------------------------- *
   * Troops
   * ----------------------------------------------------------------------------------------- */

  private updateTroops(dt: number): void {
    for (const troop of this.troops) {
      if (!troop.alive) continue;
      troop.animPhase += dt;
      if (troop.attackCooldown > 0) troop.attackCooldown -= dt;
      if (troop.tauntCooldown > 0) troop.tauntCooldown -= dt;

      if (troop.special === 'taunt' && troop.tauntCooldown <= 0) {
        troop.tauntCooldown = 5;
        this.applyTaunt(troop);
      }

      if (troop.special === 'healPulse') {
        this.updateHealer(troop, dt);
        continue;
      }

      const target = this.resolveTroopTarget(troop);
      if (!target) {
        troop.state = 'moving';
        this.wander(troop, dt);
        continue;
      }

      const distance = distanceToFootprint(troop.x, troop.z, target.rect);
      const minRange = troop.minRange ?? 0;

      if (minRange > 0 && distance < minRange - 0.05) {
        // Bombardiers back away until their mortar can be used again.
        this.stepAwayFrom(troop, target.cx, target.cz, dt);
        troop.state = 'moving';
        continue;
      }

      if (distance <= troop.attackRange) {
        troop.state = 'attacking';
        this.faceTowards(troop, target.cx, target.cz, dt);
        this.separate(troop, dt * 0.4);
        if (troop.attackCooldown <= 0) this.performTroopAttack(troop, target);
        continue;
      }

      troop.state = 'moving';
      this.advanceTowards(troop, target, dt);
    }
  }

  private applyTaunt(troop: BattleTroop): void {
    for (const b of this.buildings) {
      if (b.destroyed || !b.attack || b.isTrap) continue;
      if (!canTarget(b.attack.targets, troop.movement)) continue;
      const distance = distanceToFootprint(troop.x, troop.z, b.rect);
      if (distance <= Math.min(6, b.attack.range)) b.targetEntity = troop.entityId;
    }
  }

  private updateHealer(troop: BattleTroop, dt: number): void {
    const allies = this.nearbyTroops(troop.x, troop.z, 12).filter(
      (t) => t.entityId !== troop.entityId && t.movement === 'ground' && t.alive,
    );
    const wounded = allies.filter((t) => t.health < t.maxHealth);
    // Healers cannot fully sustain each other, which prevents immortal healer clumps.
    const pickPool = wounded.length > 0 ? wounded : allies;
    let best: BattleTroop | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const ally of pickPool) {
      const distance = Math.hypot(ally.x - troop.x, ally.z - troop.z);
      const penalty = ally.special === 'healPulse' ? 6 : 0;
      const score = distance + penalty;
      if (score < bestScore) {
        bestScore = score;
        best = ally;
      }
    }

    if (!best) {
      // No allies at all - fall back to a weak attack on the nearest structure.
      const structure = this.resolveTroopTarget(troop);
      if (structure) {
        const distance = distanceToFootprint(troop.x, troop.z, structure.rect);
        if (distance <= troop.attackRange) {
          this.faceTowards(troop, structure.cx, structure.cz, dt);
          if (troop.attackCooldown <= 0) this.performTroopAttack(troop, structure);
        } else {
          this.advanceTowards(troop, structure, dt);
        }
      } else {
        this.wander(troop, dt);
      }
      return;
    }

    const distance = Math.hypot(best.x - troop.x, best.z - troop.z);
    if (distance > troop.attackRange * 0.8) {
      this.stepTowards(troop, best.x, best.z, dt);
      troop.state = 'moving';
      return;
    }
    troop.state = 'attacking';
    this.faceTowards(troop, best.x, best.z, dt);
    this.separate(troop, dt * 0.5);
    if (troop.attackCooldown <= 0 && best.health < best.maxHealth) {
      troop.attackCooldown = this.effectiveAttackInterval(troop);
      troop.attackCount += 1;
      const multiplier = best.special === 'healPulse' ? 0.5 : 1;
      const healed = applyHealing(best, troop.heal * multiplier);
      this.spawnProjectile(troop, best.x, best.z, best.y, 0, true, best.entityId, 0);
      if (healed > 0) {
        this.bus.emit('battle:heal', { entityId: best.entityId, amount: healed, x: best.x, z: best.z });
      }
    }
  }

  /** Returns the structure the troop should be hitting, re-targeting only when needed. */
  private resolveTroopTarget(troop: BattleTroop): BattleBuilding | null {
    const blocking = troop.blockingWallEntity !== null ? this.byId.get(troop.blockingWallEntity) : undefined;
    if (blocking && !blocking.destroyed) {
      // Only commit to the rampart once we are actually next to it.
      if (distanceToFootprint(troop.x, troop.z, blocking.rect) <= troop.attackRange + 0.35) {
        return blocking;
      }
    } else if (blocking && blocking.destroyed) {
      troop.blockingWallEntity = null;
      troop.path = [];
      troop.repathAt = 0;
    }

    const current = troop.targetEntity !== null ? this.byId.get(troop.targetEntity) : undefined;
    if (current && !current.destroyed && this.elapsed < troop.commitUntil) return current;

    const candidate = this.pickTarget(troop);
    if (!candidate) {
      if (current && !current.destroyed) return current;
      troop.targetEntity = null;
      return null;
    }
    if (!current || current.destroyed || candidate.entityId !== current.entityId) {
      if (current && !current.destroyed && candidate.entityId !== current.entityId) {
        // Hysteresis: only switch when the new target is clearly better.
        const currentScore = this.scoreTarget(troop, current);
        const candidateScore = this.scoreTarget(troop, candidate);
        if (candidateScore < currentScore * 1.35) {
          troop.commitUntil = this.elapsed + troop.targetCommitment;
          return current;
        }
      }
      troop.targetEntity = candidate.entityId;
      troop.path = [];
      troop.pathIndex = 0;
      troop.repathAt = 0;
      troop.blockingWallEntity = null;
      troop.lastDistanceToGoal = Number.POSITIVE_INFINITY;
    }
    troop.commitUntil = this.elapsed + troop.targetCommitment;
    return candidate;
  }

  private isTargetable(b: BattleBuilding): boolean {
    return !b.destroyed && !b.isTrap && b.role !== 'decoration';
  }

  private preferenceWeight(troop: BattleTroop, b: BattleBuilding): number {
    switch (getTroop(troop.troopId).targetPreference) {
      case 'walls':
        return b.isWall ? 6 : 1;
      case 'resources':
        return b.role === 'producer' || b.role === 'storage' ? 6 : 1;
      case 'defences':
        return b.role === 'defence' ? 5 : 1;
      default:
        return 1;
    }
  }

  private scoreTarget(troop: BattleTroop, b: BattleBuilding): number {
    const distance = distanceToFootprint(troop.x, troop.z, b.rect);
    const weight = this.preferenceWeight(troop, b);
    return weight / (1 + distance * 0.35);
  }

  private pickTarget(troop: BattleTroop): BattleBuilding | null {
    let best: BattleBuilding | null = null;
    let bestScore = -1;
    const preference = getTroop(troop.troopId).targetPreference;
    for (const b of this.buildings) {
      if (!this.isTargetable(b)) continue;
      // Wall specialists ignore ramparts entirely once none are left standing.
      if (preference === 'walls' && !b.isWall && this.buildings.some((o) => o.isWall && !o.destroyed)) {
        continue;
      }
      if (troop.movement === 'ground' && b.isWall && preference !== 'walls') continue;
      const score = this.scoreTarget(troop, b);
      if (score > bestScore) {
        bestScore = score;
        best = b;
      }
    }
    if (best) return best;
    // Fall back to anything at all, including ramparts, so troops never idle forever.
    for (const b of this.buildings) {
      if (!this.isTargetable(b)) continue;
      const score = this.scoreTarget(troop, b);
      if (score > bestScore) {
        bestScore = score;
        best = b;
      }
    }
    return best;
  }

  /* ----------------------------------------------------------------------------------------- *
   * Movement
   * ----------------------------------------------------------------------------------------- */

  private effectiveSpeed(troop: BattleTroop): number {
    const boosted = this.elapsed < troop.speedBoostUntil ? 1.5 : 1;
    return troop.baseSpeed * boosted;
  }

  private effectiveAttackInterval(troop: BattleTroop): number {
    const boosted = this.elapsed < troop.speedBoostUntil ? 1 / 1.5 : 1;
    return troop.attackInterval * boosted;
  }

  private advanceTowards(troop: BattleTroop, target: BattleBuilding, dt: number): void {
    if (troop.movement === 'air') {
      // Flyers ignore ramparts and hold a readable cruise altitude.
      this.stepTowards(troop, target.cx, target.cz, dt);
      troop.y += (CRUISE_ALTITUDE - troop.y) * Math.min(1, dt * 3);
      return;
    }

    const goalDistance = distanceToFootprint(troop.x, troop.z, target.rect);
    if (goalDistance < troop.lastDistanceToGoal - 0.04) {
      troop.lastDistanceToGoal = goalDistance;
      troop.stuckTimer = 0;
    } else {
      troop.stuckTimer += dt;
    }

    const needsPath =
      troop.path.length === 0 || troop.pathIndex >= troop.path.length || this.elapsed >= troop.repathAt;

    if (needsPath && this.nav.hasBudget()) {
      const stop = Math.max(0.35, troop.attackRange - 0.2);
      const result = this.nav.findPath(
        Math.floor(troop.x),
        Math.floor(troop.z),
        target.rect,
        stop,
        troop.clearance,
      );
      troop.repathAt = this.elapsed + 1.4 + this.random.range(0, 0.6);
      if (result.found) {
        troop.path = result.waypoints;
        troop.pathIndex = Math.min(1, result.waypoints.length - 1);
        troop.blockingWallEntity = result.blockingWall
          ? this.nav.wallEntityAt(result.blockingWall.x, result.blockingWall.z)
          : null;
        if (troop.blockingWallEntity === -1) troop.blockingWallEntity = null;
      } else {
        // No route at all: break the nearest rampart instead of dithering.
        const wall = this.nearestWall(troop);
        troop.blockingWallEntity = wall ? wall.entityId : null;
        troop.path = [];
      }
    }

    if (troop.stuckTimer > 2.5) {
      troop.stuckTimer = 0;
      troop.repathAt = 0;
      troop.lastDistanceToGoal = Number.POSITIVE_INFINITY;
      const wall = this.nearestWall(troop);
      if (wall && distanceToFootprint(troop.x, troop.z, wall.rect) < 2.5) {
        troop.blockingWallEntity = wall.entityId;
      } else if (!this.nav.isPassable(Math.floor(troop.x), Math.floor(troop.z))) {
        const open = this.nav.nearestOpenTile(Math.floor(troop.x), Math.floor(troop.z));
        if (open) {
          troop.x = open.x + 0.5;
          troop.z = open.z + 0.5;
        }
      }
    }

    const waypoint = troop.path[troop.pathIndex];
    if (waypoint) {
      const wx = waypoint.x + 0.5;
      const wz = waypoint.z + 0.5;
      if (Math.hypot(wx - troop.x, wz - troop.z) < 0.35) {
        troop.pathIndex += 1;
      }
      this.stepTowards(troop, wx, wz, dt);
    } else {
      this.stepTowards(troop, target.cx, target.cz, dt);
    }
  }

  private nearestWall(troop: BattleTroop): BattleBuilding | null {
    let best: BattleBuilding | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const b of this.buildings) {
      if (b.destroyed || !b.isWall) continue;
      const distance = distanceToFootprint(troop.x, troop.z, b.rect);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = b;
      }
    }
    return best;
  }

  private stepTowards(troop: BattleTroop, tx: number, tz: number, dt: number): void {
    const dx = tx - troop.x;
    const dz = tz - troop.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 1e-4) return;
    const speed = this.effectiveSpeed(troop);
    const move = Math.min(distance, speed * dt);
    let nx = troop.x + (dx / distance) * move;
    let nz = troop.z + (dz / distance) * move;

    if (troop.movement === 'ground') {
      // Do not walk into solid structures; slide along them instead.
      if (!this.nav.isPassable(Math.floor(nx), Math.floor(nz))) {
        if (this.nav.isPassable(Math.floor(nx), Math.floor(troop.z))) nz = troop.z;
        else if (this.nav.isPassable(Math.floor(troop.x), Math.floor(nz))) nx = troop.x;
        else {
          nx = troop.x;
          nz = troop.z;
        }
      }
    }
    troop.x = clamp(nx, 0.5, this.mapTiles - 0.5);
    troop.z = clamp(nz, 0.5, this.mapTiles - 0.5);
    troop.facing = Math.atan2(dx, dz);
    this.separate(troop, dt);
  }

  private stepAwayFrom(troop: BattleTroop, tx: number, tz: number, dt: number): void {
    this.stepTowards(troop, troop.x * 2 - tx, troop.z * 2 - tz, dt);
  }

  private wander(troop: BattleTroop, dt: number): void {
    // Nothing left to attack: drift towards the centre so the camera keeps them in frame.
    this.stepTowards(troop, this.mapTiles / 2, this.mapTiles / 2, dt * 0.4);
  }

  /** Local separation so units never occupy the exact same point. Never overrides the path. */
  private separate(troop: BattleTroop, dt: number): void {
    const neighbours = this.nearbyTroops(troop.x, troop.z, troop.separation * 2);
    let px = 0;
    let pz = 0;
    let count = 0;
    for (const other of neighbours) {
      if (other.entityId === troop.entityId) continue;
      if (other.movement !== troop.movement) continue;
      const dx = troop.x - other.x;
      const dz = troop.z - other.z;
      const distance = Math.hypot(dx, dz);
      const minimum = troop.separation + other.separation;
      if (distance > minimum || distance < 1e-5) continue;
      const push = (minimum - distance) / minimum;
      px += (dx / distance) * push;
      pz += (dz / distance) * push;
      count += 1;
    }
    if (count === 0) return;
    const strength = Math.min(1.6, this.effectiveSpeed(troop)) * dt;
    let nx = troop.x + px * strength;
    let nz = troop.z + pz * strength;
    if (troop.movement === 'ground' && !this.nav.isPassable(Math.floor(nx), Math.floor(nz))) {
      nx = troop.x;
      nz = troop.z;
    }
    troop.x = clamp(nx, 0.5, this.mapTiles - 0.5);
    troop.z = clamp(nz, 0.5, this.mapTiles - 0.5);
  }

  private faceTowards(troop: BattleTroop, tx: number, tz: number, dt: number): void {
    troop.facing = moveTowardsAngle(troop.facing, Math.atan2(tx - troop.x, tz - troop.z), dt * 10);
  }

  /* ----------------------------------------------------------------------------------------- *
   * Attacks
   * ----------------------------------------------------------------------------------------- */

  private performTroopAttack(troop: BattleTroop, target: BattleBuilding): void {
    troop.attackCooldown = this.effectiveAttackInterval(troop);
    troop.attackCount += 1;

    let damage = troop.damage;
    if (target.isWall) damage *= troop.wallDamageMultiplier;

    if (troop.projectile) {
      this.spawnProjectile(
        troop,
        target.cx,
        target.cz,
        0.6,
        damage,
        false,
        target.entityId,
        troop.splashRadius ?? 0,
      );
    } else {
      this.damageBuilding(target, damage, troop);
      this.bus.emit('battle:impact', {
        kind: troop.damageType === 'arcane' ? 'arcane' : 'dust',
        x: target.cx,
        y: 0.5,
        z: target.cz,
        radius: 0.6,
      });
    }

    // Iron Golem shockwave: every third swing also hits neighbouring structures.
    if (troop.special === 'shockwave' && troop.attackCount % 3 === 0) {
      this.splashBuildings(target.cx, target.cz, 1.8, damage * 0.5, troop);
      this.bus.emit('battle:impact', { kind: 'blast', x: target.cx, y: 0.4, z: target.cz, radius: 1.8 });
    }
  }

  private spawnProjectile(
    troop: BattleTroop,
    tx: number,
    tz: number,
    ty: number,
    damage: number,
    heal: boolean,
    targetEntity: number | null,
    splashRadius: number,
  ): void {
    const defId = troop.projectile ?? 'arrow';
    const def = PROJECTILES[defId];
    const sy = troop.movement === 'air' ? troop.y : 0.7;
    const distance = Math.hypot(tx - troop.x, tz - troop.z);
    const projectile: BattleProjectile = {
      entityId: this.nextEntityId++,
      defId,
      sx: troop.x,
      sy,
      sz: troop.z,
      tx,
      ty,
      tz,
      x: troop.x,
      y: sy,
      z: troop.z,
      elapsed: 0,
      duration: Math.max(0.05, distance / def.speed),
      arc: def.arc * distance * 0.35,
      damage,
      splashRadius,
      damageType: troop.damageType,
      fromTroop: true,
      targetEntity,
      heal,
      alive: true,
    };
    this.projectiles.push(projectile);
    this.bus.emit('battle:projectileFired', {
      projectileId: defId,
      fromX: troop.x,
      fromZ: troop.z,
      toX: tx,
      toZ: tz,
    });
  }

  private updateDefences(dt: number): void {
    for (const b of this.buildings) {
      if (b.destroyed || b.isTrap || !b.attack) continue;
      if (b.stunnedFor > 0) {
        b.stunnedFor -= dt;
        continue;
      }

      // Guardian Bastion alternates a shielded stance with a firing stance.
      if (b.typeId === 'guardianBastion') {
        b.stancePhase = (b.stancePhase + dt) % 6;
        b.shielded = b.stancePhase < 2.4;
      }

      b.cooldown -= dt;

      let target = b.targetEntity !== null ? this.troopById.get(b.targetEntity) : undefined;
      const valid =
        target &&
        target.alive &&
        canTarget(b.attack.targets, target.movement) &&
        this.withinFiringEnvelope(b, target);
      if (!valid) {
        target = this.pickDefenceTarget(b) ?? undefined;
        b.targetEntity = target ? target.entityId : null;
      }
      if (!target) continue;

      const desired = Math.atan2(target.x - b.cx, target.z - b.cz);
      b.aim = moveTowardsAngle(b.aim, desired, b.attack.aimSpeed * dt);
      if (b.shielded) continue;
      if (b.cooldown > 0) continue;
      // Wait until roughly on target so the visual and the shot agree.
      if (Math.abs(((desired - b.aim + Math.PI) % (Math.PI * 2)) - Math.PI) > 0.35) continue;

      b.cooldown = b.attack.attackInterval;
      this.fireDefence(b, target);
    }
  }

  private withinFiringEnvelope(b: BattleBuilding, troop: BattleTroop): boolean {
    if (!b.attack) return false;
    const distance = distanceToFootprint(troop.x, troop.z, b.rect);
    if (distance > b.attack.range) return false;
    if (b.attack.minRange !== undefined && distance < b.attack.minRange) return false;
    return true;
  }

  private pickDefenceTarget(b: BattleBuilding): BattleTroop | null {
    if (!b.attack) return null;
    let best: BattleTroop | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const troop of this.nearbyTroops(b.cx, b.cz, b.attack.range + 3)) {
      if (!canTarget(b.attack.targets, troop.movement)) continue;
      if (!this.withinFiringEnvelope(b, troop)) continue;
      const distance = distanceToFootprint(troop.x, troop.z, b.rect);
      // Slight preference for the closest threat; taunters are handled by applyTaunt.
      const score = distance;
      if (score < bestScore) {
        bestScore = score;
        best = troop;
      }
    }
    return best;
  }

  private fireDefence(b: BattleBuilding, troop: BattleTroop): void {
    if (!b.attack) return;
    const def = PROJECTILES[b.attack.projectile];
    // Lead slow projectiles slightly so mortars are not trivially dodged.
    const distance = Math.hypot(troop.x - b.cx, troop.z - b.cz);
    const travel = distance / def.speed;
    const leadFactor = def.speed < 12 ? 0.8 : 0.25;
    const predictX = troop.x + Math.sin(troop.facing) * troop.baseSpeed * travel * leadFactor;
    const predictZ = troop.z + Math.cos(troop.facing) * troop.baseSpeed * travel * leadFactor;

    const projectile: BattleProjectile = {
      entityId: this.nextEntityId++,
      defId: b.attack.projectile,
      sx: b.cx,
      sy: 1.1,
      sz: b.cz,
      tx: predictX,
      ty: troop.movement === 'air' ? troop.y : 0.35,
      tz: predictZ,
      x: b.cx,
      y: 1.1,
      z: b.cz,
      elapsed: 0,
      duration: Math.max(0.05, travel),
      arc: def.arc * distance * 0.35,
      damage: b.attack.damage,
      splashRadius: b.attack.splashRadius ?? 0,
      damageType: b.attack.damageType,
      fromTroop: false,
      targetEntity: troop.entityId,
      heal: false,
      alive: true,
    };
    this.projectiles.push(projectile);
    this.bus.emit('battle:projectileFired', {
      projectileId: b.attack.projectile,
      fromX: b.cx,
      fromZ: b.cz,
      toX: predictX,
      toZ: predictZ,
    });
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i]!;
      p.elapsed += dt;
      const t = clamp(p.elapsed / p.duration, 0, 1);
      p.x = p.sx + (p.tx - p.sx) * t;
      p.z = p.sz + (p.tz - p.sz) * t;
      p.y = p.sy + (p.ty - p.sy) * t + Math.sin(Math.PI * t) * p.arc;
      if (t < 1) continue;

      // Impact. A projectile resolves exactly once.
      p.alive = false;
      this.projectiles.splice(i, 1);
      this.resolveImpact(p);
    }
  }

  private resolveImpact(p: BattleProjectile): void {
    const def = PROJECTILES[p.defId];
    if (p.heal) {
      this.bus.emit('battle:impact', { kind: 'heal', x: p.tx, y: p.ty, z: p.tz, radius: 0.5 });
      return;
    }

    if (p.fromTroop) {
      if (p.splashRadius > 0) {
        this.splashBuildings(p.tx, p.tz, p.splashRadius, p.damage, null);
      } else {
        const target = p.targetEntity !== null ? this.byId.get(p.targetEntity) : undefined;
        if (target && !target.destroyed) this.damageBuilding(target, p.damage, null);
      }
    } else if (p.splashRadius > 0) {
      for (const troop of this.nearbyTroops(p.tx, p.tz, p.splashRadius)) {
        const distance = Math.hypot(troop.x - p.tx, troop.z - p.tz);
        this.damageTroop(troop, p.damage * splashMultiplier(distance, p.splashRadius), true);
      }
    } else {
      const target = p.targetEntity !== null ? this.troopById.get(p.targetEntity) : undefined;
      if (target && target.alive) {
        // A direct shot still needs the target to be roughly where it was aimed.
        if (Math.hypot(target.x - p.tx, target.z - p.tz) <= 1.4) this.damageTroop(target, p.damage, true);
      }
    }

    this.bus.emit('battle:impact', {
      kind: def.impact,
      x: p.tx,
      y: Math.max(0.1, p.ty),
      z: p.tz,
      radius: Math.max(0.4, p.splashRadius),
    });
  }

  private splashBuildings(x: number, z: number, radius: number, damage: number, source: BattleTroop | null): void {
    for (const b of this.buildings) {
      if (b.destroyed || b.isTrap) continue;
      const distance = distanceToFootprint(x, z, b.rect);
      if (distance > radius) continue;
      let amount = damage * splashMultiplier(distance, radius);
      if (b.isWall && source) amount *= source.wallDamageMultiplier;
      this.damageBuilding(b, amount, source);
    }
  }

  /* ----------------------------------------------------------------------------------------- *
   * Damage application
   * ----------------------------------------------------------------------------------------- */

  private damageBuilding(b: BattleBuilding, amount: number, source: BattleTroop | null): void {
    if (b.destroyed || amount <= 0) return;
    const scaled = b.shielded ? amount * 0.5 : amount;
    const dealt = applyDamage(b, scaled);
    if (dealt <= 0) return;

    this.awardProgressiveLoot(b);
    this.bus.emit('battle:buildingDamaged', {
      entityId: b.entityId,
      typeId: b.typeId,
      healthFraction: b.health / b.maxHealth,
      x: b.cx,
      z: b.cz,
    });

    if (b.health <= 0) this.destroyBuilding(b, source);
  }

  /** Loot is released in proportion to the damage a building has taken. */
  private awardProgressiveLoot(b: BattleBuilding): void {
    const damageFraction = 1 - b.health / b.maxHealth;
    const goldTarget = Math.floor(b.lootGoldTotal * damageFraction);
    const aetherTarget = Math.floor(b.lootAetherTotal * damageFraction);
    const gold = Math.max(0, goldTarget - b.lootGoldAwarded);
    const aether = Math.max(0, aetherTarget - b.lootAetherAwarded);
    if (gold === 0 && aether === 0) return;
    b.lootGoldAwarded += gold;
    b.lootAetherAwarded += aether;
    this.lootGold += gold;
    this.lootAether += aether;
    this.bus.emit('battle:lootChanged', { gold: this.lootGold, aether: this.lootAether });
  }

  private destroyBuilding(b: BattleBuilding, source: BattleTroop | null): void {
    if (b.destroyed) return;
    b.destroyed = true;
    b.health = 0;
    b.targetEntity = null;
    this.awardProgressiveLoot(b);
    this.nav.clearTiles(b.rect.x, b.rect.z, b.rect.w, b.rect.h);
    this.destroyedByRole[b.role] = (this.destroyedByRole[b.role] ?? 0) + 1;
    this.bus.emit('battle:buildingDestroyed', {
      entityId: b.entityId,
      typeId: b.typeId,
      x: b.cx,
      z: b.cz,
      role: b.role,
    });

    // Shadow Runners get a burst of speed after cracking a resource building.
    if (source && source.special === 'lootRush' && (b.role === 'producer' || b.role === 'storage')) {
      source.speedBoostUntil = this.elapsed + 3;
    }

    this.recomputeDestruction();
  }

  private damageTroop(troop: BattleTroop, amount: number, fromProjectile: boolean): void {
    if (!troop.alive || amount <= 0) return;
    const multiplier = troopDamageTakenMultiplier(troop.special, fromProjectile);
    applyDamage(troop, amount * multiplier);
    if (troop.health <= 0) this.killTroop(troop);
  }

  private killTroop(troop: BattleTroop): void {
    if (!troop.alive) return;
    troop.alive = false;
    troop.health = 0;
    troop.state = 'dying';
    troop.deathTimer = 0.9;
    this.bus.emit('battle:troopDied', {
      entityId: troop.entityId,
      troopId: troop.troopId,
      x: troop.x,
      z: troop.z,
    });

    // Iron Golem death pulse: a brief stun on nearby defences instead of spawning copies.
    if (troop.special === 'shockwave') {
      for (const b of this.buildings) {
        if (b.destroyed || !b.attack) continue;
        if (distanceToFootprint(troop.x, troop.z, b.rect) <= 3) {
          b.stunnedFor = Math.max(b.stunnedFor, 1.5);
          this.damageBuilding(b, troop.damage * 0.25, null);
        }
      }
      this.bus.emit('battle:impact', { kind: 'arcane', x: troop.x, y: 0.4, z: troop.z, radius: 3 });
    }
  }

  private cullDead(dt: number): void {
    for (let i = this.troops.length - 1; i >= 0; i--) {
      const troop = this.troops[i]!;
      if (troop.alive) continue;
      troop.deathTimer -= dt;
      if (troop.deathTimer <= 0) {
        this.troopById.delete(troop.entityId);
        this.troops.splice(i, 1);
      }
    }
  }

  private recomputeDestruction(): void {
    const next = evaluateDestruction(this.buildings);
    const changed = next.percent !== this.destruction.percent || next.crests !== this.destruction.crests;
    this.destruction = next;
    if (changed) {
      this.bus.emit('battle:destructionChanged', { percent: next.percent, crests: next.crests });
    }
  }

  /* ----------------------------------------------------------------------------------------- *
   * End conditions
   * ----------------------------------------------------------------------------------------- */

  private evaluateEnd(): void {
    if (this.finished) return;
    if (this.destruction.percent >= 99.999) {
      this.end('totalDestruction');
      return;
    }
    if (this.timeLeft <= 0) {
      this.end('timeExpired');
      return;
    }
    const aliveTroops = this.troops.some((t) => t.alive);
    const reserveLeft = this.totalRemainingHousing() > 0;
    if (!aliveTroops && !reserveLeft && this.projectiles.length === 0 && this.elapsed > 1.5) {
      this.end('armyEliminated');
    }
  }

  private end(reason: BattleEndReason): void {
    if (this.finished) return;
    this.finished = true;
    this.endReason = reason;
    this.recomputeDestruction();
    this.bus.emit('battle:ended', { reason });
  }

  /* ----------------------------------------------------------------------------------------- *
   * Reporting
   * ----------------------------------------------------------------------------------------- */

  troopsDeployedTotal(): number {
    return Object.values(this.deployedCount).reduce((n, v) => n + v, 0);
  }

  troopsUnusedTotal(): number {
    return Object.values(this.reserve).reduce((n, v) => n + Math.max(0, v), 0);
  }

  /** Undeployed troops that should be handed back to the player's army camps. */
  survivingReserve(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [troopId, count] of Object.entries(this.reserve)) {
      if (count > 0) out[troopId] = count;
    }
    return out;
  }

  buildResult(): BattleResultSummary {
    return {
      baseId: this.baseId,
      crests: this.destruction.crests,
      destructionPercent: Math.round(this.destruction.percent * 10) / 10,
      citadelDestroyed: this.destruction.citadelDestroyed,
      lootGold: Math.floor(this.lootGold),
      lootAether: Math.floor(this.lootAether),
      troopsDeployed: this.troopsDeployedTotal(),
      troopsUnused: this.troopsUnusedTotal(),
      durationSeconds: Math.round(this.elapsed),
      endReason: this.endReason,
      firstWin: false,
      crestTokens: 0,
      xp: 0,
      destroyedByRole: { ...this.destroyedByRole },
    };
  }

  getBuilding(entityId: number): BattleBuilding | undefined {
    return this.byId.get(entityId);
  }

  aliveTroopCount(): number {
    return this.troops.reduce((n, t) => (t.alive ? n + 1 : n), 0);
  }
}
