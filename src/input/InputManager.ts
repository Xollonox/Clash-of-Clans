import type { CameraController } from '../render/CameraController';

/**
 * Which interaction rules are active. Opening a DOM modal switches to `ui`, which stops camera
 * gestures dead so the world never slides around underneath a panel.
 */
export type InputContext = 'world' | 'placement' | 'wallDrag' | 'battle' | 'ui' | 'locked';

export interface InputHandlers {
  /** A deliberate tap or click on the canvas. */
  onTap?: (clientX: number, clientY: number) => void;
  /** Pointer moved while no gesture is in progress - used to follow the placement ghost. */
  onHover?: (clientX: number, clientY: number) => void;
  /** Long press on the canvas (600 ms without moving). */
  onLongPress?: (clientX: number, clientY: number) => void;
  /** Rampart drag: reports the start tile and the current tile. */
  onDrag?: (
    phase: 'start' | 'move' | 'end' | 'cancel',
    from: { clientX: number; clientY: number },
    to: { clientX: number; clientY: number },
  ) => void;
  onEscape?: () => void;
  onConfirmKey?: () => void;
  /** Any interaction at all; used to unlock the audio context. */
  onAnyInteraction?: () => void;
}

const TAP_MOVE_TOLERANCE = 12; // CSS pixels
const TAP_MAX_DURATION = 450;
const LONG_PRESS_DURATION = 600;

interface ActivePointer {
  id: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  startTime: number;
  moved: boolean;
  button: number;
  type: string;
}

/**
 * Unified pointer, touch, wheel and keyboard input.
 *
 * Touch is the primary target: one finger pans, two fingers pinch to zoom and twist to rotate,
 * and a tap selects or deploys. The same code path serves mouse and pen, so desktop gets drag
 * panning and wheel zoom for free.
 */
export class InputManager {
  context: InputContext = 'world';
  handlers: InputHandlers = {};

  private readonly pointers = new Map<number, ActivePointer>();
  private pinchStartDistance = 0;
  private pinchStartZoom = 0;
  private twistStartAngle = 0;
  private twistApplied = 0;
  private gesture: 'none' | 'pan' | 'pinch' | 'drag' = 'none';
  private longPressTimer: ReturnType<typeof setTimeout> | null = null;
  private dragOrigin: { clientX: number; clientY: number } | null = null;
  private readonly keysDown = new Set<string>();
  private disposed = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly camera: CameraController,
  ) {
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerCancel);
    canvas.addEventListener('pointerleave', this.onPointerCancel);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  /** True when the current context allows the camera to be moved by gestures. */
  private get cameraEnabled(): boolean {
    return this.context !== 'ui' && this.context !== 'locked';
  }

  private clearLongPress(): void {
    if (this.longPressTimer !== null) {
      clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  private onContextMenu = (event: Event): void => {
    event.preventDefault();
  };

  private onPointerDown = (event: PointerEvent): void => {
    if (this.context === 'locked') return;
    this.handlers.onAnyInteraction?.();
    // Capture so a finger that slides off the canvas still reports moves.
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      /* capture is best-effort */
    }
    this.pointers.set(event.pointerId, {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      startTime: performance.now(),
      moved: false,
      button: event.button,
      type: event.pointerType,
    });

    if (this.pointers.size === 2) {
      this.beginPinch();
      this.clearLongPress();
      return;
    }
    if (this.pointers.size > 2) return;

    if (this.context === 'wallDrag') {
      this.gesture = 'drag';
      this.dragOrigin = { clientX: event.clientX, clientY: event.clientY };
      this.handlers.onDrag?.('start', this.dragOrigin, this.dragOrigin);
      return;
    }

    this.gesture = 'none';
    if (this.handlers.onLongPress) {
      this.longPressTimer = setTimeout(() => {
        this.longPressTimer = null;
        const pointer = this.pointers.get(event.pointerId);
        if (pointer && !pointer.moved) this.handlers.onLongPress?.(pointer.x, pointer.y);
      }, LONG_PRESS_DURATION);
    }
  };

  private beginPinch(): void {
    const [a, b] = Array.from(this.pointers.values());
    if (!a || !b) return;
    this.gesture = 'pinch';
    this.pinchStartDistance = Math.hypot(b.x - a.x, b.y - a.y);
    this.pinchStartZoom = this.camera.currentZoom;
    this.twistStartAngle = Math.atan2(b.y - a.y, b.x - a.x);
    this.twistApplied = 0;
  }

  private onPointerMove = (event: PointerEvent): void => {
    const pointer = this.pointers.get(event.pointerId);
    if (!pointer) {
      if (this.context === 'placement' || this.context === 'world') {
        this.handlers.onHover?.(event.clientX, event.clientY);
      }
      return;
    }

    const previousX = pointer.x;
    const previousY = pointer.y;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    const travelled = Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY);
    if (travelled > TAP_MOVE_TOLERANCE) {
      pointer.moved = true;
      this.clearLongPress();
    }

    if (this.gesture === 'pinch' && this.pointers.size >= 2) {
      const [a, b] = Array.from(this.pointers.values());
      if (!a || !b) return;
      const distance = Math.hypot(b.x - a.x, b.y - a.y);
      if (this.pinchStartDistance > 8 && distance > 8) {
        const ratio = this.pinchStartDistance / distance;
        this.camera.setZoom(this.pinchStartZoom * ratio);
      }
      // Two-finger twist rotates, but only past a deadzone so pinching does not spin the view.
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      let delta = angle - this.twistStartAngle - this.twistApplied;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      if (Math.abs(delta) > 0.22) {
        this.camera.rotateBy(delta * 0.85);
        this.twistApplied += delta;
      }
      return;
    }

    if (this.gesture === 'drag' && this.dragOrigin) {
      this.handlers.onDrag?.('move', this.dragOrigin, { clientX: pointer.x, clientY: pointer.y });
      return;
    }

    if (!pointer.moved) {
      if (this.context === 'placement') this.handlers.onHover?.(pointer.x, pointer.y);
      return;
    }

    // One finger (or a held mouse button) pans the camera.
    if (this.cameraEnabled && this.pointers.size === 1) {
      this.gesture = 'pan';
      this.camera.panByScreen(pointer.x - previousX, pointer.y - previousY, this.canvas.clientHeight);
    }
    if (this.context === 'placement') this.handlers.onHover?.(pointer.x, pointer.y);
  };

  private onPointerUp = (event: PointerEvent): void => {
    const pointer = this.pointers.get(event.pointerId);
    this.pointers.delete(event.pointerId);
    try {
      this.canvas.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    this.clearLongPress();

    if (!pointer) {
      if (this.pointers.size < 2 && this.gesture === 'pinch') this.gesture = 'none';
      return;
    }

    if (this.gesture === 'drag' && this.dragOrigin) {
      this.handlers.onDrag?.('end', this.dragOrigin, { clientX: pointer.x, clientY: pointer.y });
      this.dragOrigin = null;
      this.gesture = 'none';
      return;
    }

    if (this.gesture === 'pinch') {
      // Lifting one finger of a pinch should not fire a tap.
      if (this.pointers.size < 2) this.gesture = this.pointers.size === 1 ? 'pan' : 'none';
      return;
    }

    const duration = performance.now() - pointer.startTime;
    const isTap = !pointer.moved && duration < TAP_MAX_DURATION && pointer.button !== 1 && pointer.button !== 2;
    if (isTap) this.handlers.onTap?.(pointer.x, pointer.y);
    if (this.pointers.size === 0) this.gesture = 'none';
  };

  private onPointerCancel = (event: PointerEvent): void => {
    if (!this.pointers.has(event.pointerId)) return;
    this.pointers.delete(event.pointerId);
    this.clearLongPress();
    if (this.gesture === 'drag' && this.dragOrigin) {
      this.handlers.onDrag?.('cancel', this.dragOrigin, this.dragOrigin);
      this.dragOrigin = null;
    }
    if (this.pointers.size === 0) this.gesture = 'none';
  };

  private onWheel = (event: WheelEvent): void => {
    if (!this.cameraEnabled) return;
    event.preventDefault();
    this.handlers.onAnyInteraction?.();
    const factor = Math.exp(event.deltaY * 0.0012 * this.camera.sensitivity);
    this.camera.zoomBy(factor);
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    // Never hijack typing in a text field.
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
      return;
    }
    this.keysDown.add(event.key.toLowerCase());
    this.handlers.onAnyInteraction?.();

    switch (event.key) {
      case 'Escape':
        this.handlers.onEscape?.();
        event.preventDefault();
        return;
      case 'Enter':
        this.handlers.onConfirmKey?.();
        return;
      default:
        break;
    }
    if (!this.cameraEnabled) return;
    const key = event.key.toLowerCase();
    if (key === 'q') this.camera.rotateQuarter(-1);
    if (key === 'e') this.camera.rotateQuarter(1);
    if (key === 'r') this.camera.reset();
    if (key === '+' || key === '=') this.camera.zoomBy(0.85);
    if (key === '-' || key === '_') this.camera.zoomBy(1.18);
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keysDown.delete(event.key.toLowerCase());
  };

  private onBlur = (): void => {
    this.keysDown.clear();
    this.pointers.clear();
    this.gesture = 'none';
    this.clearLongPress();
  };

  isKeyDown(key: string): boolean {
    return this.keysDown.has(key.toLowerCase());
  }

  /** Called once per frame so arrow/WASD panning is frame-rate independent. */
  update(dt: number): void {
    if (!this.cameraEnabled) return;
    const speed = 14 * dt * this.camera.sensitivity;
    let dx = 0;
    let dz = 0;
    if (this.isKeyDown('arrowleft') || this.isKeyDown('a')) dx -= speed;
    if (this.isKeyDown('arrowright') || this.isKeyDown('d')) dx += speed;
    if (this.isKeyDown('arrowup') || this.isKeyDown('w')) dz -= speed;
    if (this.isKeyDown('arrowdown') || this.isKeyDown('s')) dz += speed;
    if (dx !== 0 || dz !== 0) this.camera.panByWorld(dx, dz);
  }

  get canvasRect(): DOMRect {
    return this.canvas.getBoundingClientRect();
  }

  get isGesturing(): boolean {
    return this.gesture !== 'none';
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerCancel);
    this.canvas.removeEventListener('pointerleave', this.onPointerCancel);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.clearLongPress();
  }
}
