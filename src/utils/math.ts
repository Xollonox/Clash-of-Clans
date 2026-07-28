/** Small dependency-free maths helpers used by both simulation and rendering. */

export const EPS = 1e-6;

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function inverseLerp(a: number, b: number, v: number): number {
  if (Math.abs(b - a) < EPS) return 0;
  return (v - a) / (b - a);
}

/** Frame-rate independent exponential smoothing. */
export function damp(current: number, target: number, smoothing: number, dt: number): number {
  return lerp(current, target, 1 - Math.pow(smoothing, dt));
}

export function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export function moveTowardsAngle(current: number, target: number, maxDelta: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  if (Math.abs(diff) <= maxDelta) return target;
  return current + Math.sign(diff) * maxDelta;
}

export function distance2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(bx - ax, bz - az);
}

export function distanceSq2D(ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  return dx * dx + dz * dz;
}

export function roundTo(value: number, decimals = 0): number {
  const f = Math.pow(10, decimals);
  return Math.round(value * f) / f;
}

/** Grow a base value by a compounding percentage; always returns an integer >= 1. */
export function growth(base: number, perLevel: number, level: number): number {
  return Math.max(1, Math.round(base * Math.pow(1 + perLevel, Math.max(0, level - 1))));
}

/** Smoothly rising cost curve, rounded to a readable step. */
export function curveCost(base: number, factor: number, level: number, step = 10): number {
  const raw = base * Math.pow(factor, Math.max(0, level - 1));
  return Math.max(step, Math.round(raw / step) * step);
}

export function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function sum(values: readonly number[]): number {
  let total = 0;
  for (const v of values) total += v;
  return total;
}

/** Rectangle overlap test on the tile grid (integer coordinates, exclusive max). */
export function rectsOverlap(
  ax: number,
  az: number,
  aw: number,
  ah: number,
  bx: number,
  bz: number,
  bw: number,
  bh: number,
): boolean {
  return ax < bx + bw && bx < ax + aw && az < bz + bh && bz < az + ah;
}

/** Shortest distance from a point to an axis-aligned rectangle. */
export function pointToRectDistance(
  px: number,
  pz: number,
  rx: number,
  rz: number,
  rw: number,
  rh: number,
): number {
  const dx = Math.max(rx - px, 0, px - (rx + rw));
  const dz = Math.max(rz - pz, 0, pz - (rz + rh));
  return Math.hypot(dx, dz);
}
