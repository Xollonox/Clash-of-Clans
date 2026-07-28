/**
 * Deterministic PRNG (mulberry32). The battle simulation only ever uses this - never
 * `Math.random` - so the same seed plus the same deployment commands always produce the same
 * outcome, which is what makes the replay tests meaningful.
 */
export class Random {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0 || 0x9e3779b9;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  int(min: number, maxExclusive: number): number {
    return Math.floor(this.range(min, maxExclusive));
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Random.pick on empty array');
    return items[this.int(0, items.length)] as T;
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }

  /** Unit vector, useful for scatter offsets. */
  direction(): { x: number; z: number } {
    const angle = this.next() * Math.PI * 2;
    return { x: Math.cos(angle), z: Math.sin(angle) };
  }

  snapshot(): number {
    return this.state;
  }

  restore(state: number): void {
    this.state = state >>> 0;
  }
}

export function hashStringToSeed(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
