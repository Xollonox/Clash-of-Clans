import { PCFSoftShadowMap, WebGLRenderer, type Camera, type Scene } from 'three';
import type { Quality } from './SceneManager';

export interface RendererStats {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  programs: number;
}

/**
 * WebGL renderer lifecycle: creation, device-pixel-ratio capping, resize, context-loss recovery
 * and quality switching. Nothing here knows about gameplay.
 */
export class RendererApp {
  readonly renderer: WebGLRenderer;
  private readonly canvas: HTMLCanvasElement;
  private contextLost = false;
  private dprCap = 2;
  private frameTimes: number[] = [];
  private lastFrameStart = 0;
  private stats: RendererStats = { fps: 0, frameMs: 0, drawCalls: 0, triangles: 0, programs: 0 };

  onContextLost?: () => void;
  onContextRestored?: () => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setClearColor(0x9fd4ef, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.info.autoReset = false;

    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);
  }

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    this.onContextLost?.();
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.onContextRestored?.();
  };

  get isContextLost(): boolean {
    return this.contextLost;
  }

  /** Sizes the drawing buffer to the CSS size of the canvas, capped for mobile GPUs. */
  resize(width: number, height: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, this.dprCap);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)), false);
  }

  applyQuality(quality: Quality, shadows: 'off' | 'low' | 'high'): void {
    this.dprCap = quality === 'low' ? 1 : quality === 'medium' ? 1.5 : 2;
    this.renderer.shadowMap.enabled = shadows !== 'off' && quality !== 'low';
    this.resize(this.canvas.clientWidth, this.canvas.clientHeight);
  }

  render(scene: Scene, camera: Camera): void {
    if (this.contextLost) return;
    const start = performance.now();
    this.renderer.info.reset();
    this.renderer.render(scene, camera);
    const end = performance.now();
    this.frameTimes.push(end - (this.lastFrameStart || start));
    this.lastFrameStart = start;
    if (this.frameTimes.length > 60) this.frameTimes.shift();
    const average = this.frameTimes.reduce((a, b) => a + b, 0) / Math.max(1, this.frameTimes.length);
    this.stats = {
      fps: average > 0 ? Math.round(1000 / average) : 0,
      frameMs: Math.round((end - start) * 100) / 100,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      programs: this.renderer.info.programs?.length ?? 0,
    };
  }

  getStats(): RendererStats {
    return this.stats;
  }

  dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.renderer.dispose();
  }
}
