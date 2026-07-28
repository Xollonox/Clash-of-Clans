import { Vector3, type Camera } from 'three';

export type FloatingTone = 'damage' | 'heal' | 'gold' | 'aether' | 'info' | 'crest';

interface FloatingItem {
  element: HTMLElement;
  world: Vector3;
  life: number;
  maxLife: number;
  rise: number;
}

/**
 * Floating combat and economy numbers.
 *
 * Rendered as DOM elements projected from world space, which keeps the text crisp at any device
 * pixel ratio and lets it inherit the UI font. Elements are pooled and the live count is capped.
 */
export class FloatingTextManager {
  private readonly container: HTMLElement;
  private readonly items: FloatingItem[] = [];
  private readonly pool: HTMLElement[] = [];
  private readonly projected = new Vector3();
  private enabled = true;
  private maxItems = 40;

  constructor(parent: HTMLElement) {
    this.container = document.createElement('div');
    this.container.className = 'floating-layer';
    this.container.setAttribute('aria-hidden', 'true');
    parent.appendChild(this.container);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.clear();
  }

  setBudget(max: number): void {
    this.maxItems = max;
  }

  spawn(text: string, x: number, y: number, z: number, tone: FloatingTone = 'damage', life = 0.9): void {
    if (!this.enabled || this.items.length >= this.maxItems) return;
    const element = this.pool.pop() ?? document.createElement('div');
    element.className = `floating-text floating-${tone}`;
    element.textContent = text;
    element.style.opacity = '1';
    this.container.appendChild(element);
    this.items.push({
      element,
      world: new Vector3(x, y, z),
      life,
      maxLife: life,
      rise: tone === 'crest' ? 1.4 : 0.9,
    });
  }

  update(dt: number, camera: Camera, width: number, height: number): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i]!;
      item.life -= dt;
      if (item.life <= 0) {
        this.container.removeChild(item.element);
        if (this.pool.length < 60) this.pool.push(item.element);
        this.items.splice(i, 1);
        continue;
      }
      const t = 1 - item.life / item.maxLife;
      this.projected.copy(item.world);
      this.projected.y += item.rise * t;
      this.projected.project(camera);
      if (this.projected.z > 1) {
        item.element.style.opacity = '0';
        continue;
      }
      const screenX = (this.projected.x * 0.5 + 0.5) * width;
      const screenY = (-this.projected.y * 0.5 + 0.5) * height;
      item.element.style.transform = `translate(-50%, -50%) translate3d(${screenX.toFixed(1)}px, ${screenY.toFixed(1)}px, 0) scale(${(1 + 0.25 * (1 - t)).toFixed(2)})`;
      item.element.style.opacity = String(Math.min(1, (1 - t) * 2.2));
    }
  }

  clear(): void {
    for (const item of this.items) {
      if (item.element.parentElement) item.element.parentElement.removeChild(item.element);
    }
    this.items.length = 0;
  }

  dispose(): void {
    this.clear();
    this.container.remove();
  }
}
