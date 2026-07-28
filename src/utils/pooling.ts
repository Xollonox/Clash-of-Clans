/** Minimal object pool used for projectiles, particles and floating text. */
export class Pool<T> {
  private readonly free: T[] = [];
  private readonly factory: () => T;
  private readonly reset: (item: T) => void;
  private created = 0;

  constructor(factory: () => T, reset: (item: T) => void, prewarm = 0) {
    this.factory = factory;
    this.reset = reset;
    for (let i = 0; i < prewarm; i++) this.free.push(this.create());
  }

  private create(): T {
    this.created += 1;
    return this.factory();
  }

  acquire(): T {
    const item = this.free.pop();
    return item ?? this.create();
  }

  release(item: T): void {
    this.reset(item);
    this.free.push(item);
  }

  get size(): number {
    return this.created;
  }

  get available(): number {
    return this.free.length;
  }

  drain(dispose: (item: T) => void): void {
    while (this.free.length) {
      const item = this.free.pop();
      if (item) dispose(item);
    }
  }
}
