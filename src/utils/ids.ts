let counter = 0;

/** Monotonic, human-debuggable id generator. Deterministic per session per prefix. */
export function nextId(prefix: string): string {
  counter += 1;
  return `${prefix}_${counter.toString(36)}`;
}

/** Restores the counter after loading a save so ids never collide with persisted ones. */
export function seedIdCounter(value: number): void {
  counter = Math.max(counter, value);
}

export function idCounter(): number {
  return counter;
}

export function resetIdCounter(): void {
  counter = 0;
}
