/**
 * Centralised combat maths. Every damage, healing and splash calculation in the game goes
 * through these pure functions so the numbers shown in the UI always match what the simulation
 * actually does.
 */

/** Full damage within half the radius, tapering to 60% at the edge, nothing beyond. */
export const SPLASH_INNER_FRACTION = 0.5;
export const SPLASH_OUTER_MULTIPLIER = 0.6;

export function splashMultiplier(distance: number, radius: number): number {
  if (radius <= 0) return distance <= 0 ? 1 : 0;
  if (distance > radius) return 0;
  const inner = radius * SPLASH_INNER_FRACTION;
  if (distance <= inner) return 1;
  const t = (distance - inner) / (radius - inner);
  return 1 + (SPLASH_OUTER_MULTIPLIER - 1) * t;
}

/** Damage per second as displayed in the UI. */
export function dps(damage: number, attackInterval: number): number {
  if (attackInterval <= 0) return 0;
  return Math.round((damage / attackInterval) * 10) / 10;
}

export interface Damageable {
  health: number;
  readonly maxHealth: number;
}

/** Applies damage, never taking health below zero. Returns damage actually dealt. */
export function applyDamage(target: Damageable, amount: number): number {
  if (amount <= 0 || target.health <= 0) return 0;
  const dealt = Math.min(target.health, amount);
  target.health -= dealt;
  if (target.health < 0) target.health = 0;
  return dealt;
}

/** Applies healing, never taking health above the maximum. Returns healing actually applied. */
export function applyHealing(target: Damageable, amount: number): number {
  if (amount <= 0 || target.health <= 0) return 0;
  const healed = Math.min(target.maxHealth - target.health, amount);
  target.health += healed;
  return Math.max(0, healed);
}

/**
 * Incoming-damage multiplier for a troop. Only the Shieldbearer has a resistance, and only
 * against projectiles, keeping the damage model to two readable tags.
 */
export function troopDamageTakenMultiplier(special: string, fromProjectile: boolean): number {
  if (special === 'taunt' && fromProjectile) return 0.75;
  return 1;
}

/** Edge-to-edge distance between a point and an axis-aligned footprint. */
export function distanceToFootprint(
  px: number,
  pz: number,
  rect: { x: number; z: number; w: number; h: number },
): number {
  const dx = Math.max(rect.x - px, 0, px - (rect.x + rect.w));
  const dz = Math.max(rect.z - pz, 0, pz - (rect.z + rect.h));
  return Math.hypot(dx, dz);
}

/** Whether an attack profile may engage a given movement layer. */
export function canTarget(targets: 'ground' | 'air' | 'both', layer: 'ground' | 'air'): boolean {
  return targets === 'both' || targets === layer;
}
