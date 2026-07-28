export interface FrameInfo {
  /** Seconds since the previous frame, clamped so a backgrounded tab cannot jump the sim. */
  dt: number;
  /** Milliseconds since the previous frame. */
  dtMs: number;
  elapsed: number;
  frame: number;
}

const MAX_FRAME_SECONDS = 1 / 12;

/**
 * requestAnimationFrame driver.
 *
 * Rendering is frame-based; the simulations are fixed-step internally. Frame deltas are clamped
 * so returning to a backgrounded tab never produces one enormous step.
 */
export class GameClock {
  private handle: number | null = null;
  private last = 0;
  private elapsed = 0;
  private frame = 0;
  private running = false;
  private renderPaused = false;

  constructor(private readonly onFrame: (info: FrameInfo) => void) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.schedule();
  }

  stop(): void {
    this.running = false;
    if (this.handle !== null) {
      cancelAnimationFrame(this.handle);
      this.handle = null;
    }
  }

  /** Used when the tab is hidden: keep timers honest but stop drawing. */
  setRenderPaused(paused: boolean): void {
    this.renderPaused = paused;
    if (!paused) this.last = performance.now();
  }

  get isRenderPaused(): boolean {
    return this.renderPaused;
  }

  private schedule(): void {
    this.handle = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    if (!this.running) return;
    const rawDt = (now - this.last) / 1000;
    this.last = now;
    const dt = Math.min(MAX_FRAME_SECONDS, Math.max(0, rawDt));
    this.elapsed += dt;
    this.frame += 1;
    try {
      this.onFrame({ dt, dtMs: dt * 1000, elapsed: this.elapsed, frame: this.frame });
    } catch (error) {
      console.error('[clock] frame handler threw', error);
    }
    this.schedule();
  };
}
