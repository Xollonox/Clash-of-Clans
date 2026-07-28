import type { GameEventMap, GameEventName } from './GameEvents';

type Handler<K extends GameEventName> = (payload: GameEventMap[K]) => void;

/**
 * Tiny typed pub/sub. Handlers are copied before dispatch so a listener may unsubscribe (or
 * subscribe) during its own callback without corrupting the iteration.
 */
export class GameEventBus {
  private readonly handlers = new Map<GameEventName, Set<(payload: never) => void>>();
  private depth = 0;

  on<K extends GameEventName>(event: K, handler: Handler<K>): () => void {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    set.add(handler as (payload: never) => void);
    return () => this.off(event, handler);
  }

  once<K extends GameEventName>(event: K, handler: Handler<K>): () => void {
    const dispose = this.on(event, (payload) => {
      dispose();
      handler(payload);
    });
    return dispose;
  }

  off<K extends GameEventName>(event: K, handler: Handler<K>): void {
    this.handlers.get(event)?.delete(handler as (payload: never) => void);
  }

  emit<K extends GameEventName>(event: K, payload: GameEventMap[K]): void {
    const set = this.handlers.get(event);
    if (!set || set.size === 0) return;
    if (this.depth > 32) {
      console.warn(`[events] recursion guard tripped on "${String(event)}"`);
      return;
    }
    this.depth += 1;
    try {
      for (const handler of Array.from(set)) {
        try {
          (handler as Handler<K>)(payload);
        } catch (error) {
          console.error(`[events] handler for "${String(event)}" threw`, error);
        }
      }
    } finally {
      this.depth -= 1;
    }
  }

  clear(): void {
    this.handlers.clear();
  }
}
