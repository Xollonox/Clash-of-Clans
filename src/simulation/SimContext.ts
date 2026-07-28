import { DEFAULT_GAME_SPEED_MULTIPLIER } from '../content/economy';
import type { Clock } from '../utils/time';
import { systemClock } from '../utils/time';
import type { GameEventBus } from './events/GameEventBus';
import type { WorldState } from './WorldState';

/**
 * Everything the village systems need. Sharing one context object keeps the systems free of
 * hidden globals, which is what makes them testable with a `ManualClock`.
 */
export class SimContext {
  public world: WorldState;
  public readonly bus: GameEventBus;
  public clock: Clock;
  /**
   * Development timer multiplier. Durations are divided by it; stored timestamps stay absolute
   * so changing the multiplier never corrupts a save.
   */
  public speedMultiplier = DEFAULT_GAME_SPEED_MULTIPLIER;

  constructor(world: WorldState, bus: GameEventBus, clock: Clock = systemClock) {
    this.world = world;
    this.bus = bus;
    this.clock = clock;
  }

  now(): number {
    return this.clock.now();
  }

  /** Converts a content duration in seconds into wall-clock milliseconds. */
  durationMs(seconds: number): number {
    return Math.max(0, Math.round((seconds * 1000) / Math.max(0.01, this.speedMultiplier)));
  }

  setWorld(world: WorldState): void {
    this.world = world;
  }

  toast(message: string, tone: 'info' | 'good' | 'bad' = 'info'): void {
    this.bus.emit('toast', { message, tone });
  }
}
