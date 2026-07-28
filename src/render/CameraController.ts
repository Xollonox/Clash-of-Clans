import { OrthographicCamera, Plane, Raycaster, Vector2, Vector3 } from 'three';
import { clamp, damp, lerpAngle } from '../utils/math';
import { MAP_TILES, worldToTileSpace } from '../utils/grid';

const PITCH = Math.atan(1 / Math.SQRT2) + 0.22; // elevated three-quarter view
const CAMERA_DISTANCE = 60;

export interface CameraLimits {
  /** Half-extent, in world units, that the camera target may travel from the origin. */
  panRadius: number;
  minZoom: number;
  maxZoom: number;
}

/**
 * Orthographic isometric camera with smooth pan, zoom, 90-degree rotation, focus and reset.
 *
 * The camera is driven entirely by a target point plus yaw and zoom, so touch gestures, mouse
 * input and the on-screen buttons all manipulate the same three values.
 */
export class CameraController {
  readonly camera: OrthographicCamera;
  private readonly groundPlane = new Plane(new Vector3(0, 1, 0), 0);
  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();
  private readonly hit = new Vector3();

  private target = new Vector3(0, 0, 0);
  private desiredTarget = new Vector3(0, 0, 0);
  private yaw = Math.PI / 4;
  private desiredYaw = Math.PI / 4;
  private zoom = 12;
  private desiredZoom = 12;
  private aspect = 1;
  private shakeAmount = 0;
  private shakeTime = 0;

  limits: CameraLimits = { panRadius: MAP_TILES * 0.42, minZoom: 6, maxZoom: 30 };
  sensitivity = 1;
  smoothing = true;

  constructor() {
    this.camera = new OrthographicCamera(-10, 10, 10, -10, 0.1, 400);
    this.applyImmediate();
  }

  setViewport(width: number, height: number): void {
    this.aspect = height === 0 ? 1 : width / height;
    this.updateProjection();
  }

  private updateProjection(): void {
    // `zoom` is a guaranteed half-extent on *both* axes. On a narrow portrait phone, framing by
    // height alone would show only a sliver of the island, so the frustum grows vertically
    // instead of shrinking horizontally.
    let halfHeight = this.zoom;
    let halfWidth = halfHeight * this.aspect;
    if (halfWidth < this.zoom) {
      halfWidth = this.zoom;
      halfHeight = this.zoom / Math.max(0.2, this.aspect);
    }
    this.camera.left = -halfWidth;
    this.camera.right = halfWidth;
    this.camera.top = halfHeight;
    this.camera.bottom = -halfHeight;
    this.camera.updateProjectionMatrix();
  }

  /** Frames the whole island. Called on entering the village and by the reset button. */
  reset(zoom = 12): void {
    this.desiredTarget.set(0, 0, 0);
    this.desiredYaw = Math.PI / 4;
    this.desiredZoom = clamp(zoom, this.limits.minZoom, this.limits.maxZoom);
    this.applyImmediate();
  }

  focusOn(x: number, z: number, zoom?: number): void {
    this.desiredTarget.set(x, 0, z);
    this.clampTarget(this.desiredTarget);
    if (zoom !== undefined) this.desiredZoom = clamp(zoom, this.limits.minZoom, this.limits.maxZoom);
  }

  snapTo(x: number, z: number, zoom?: number, yaw?: number): void {
    this.focusOn(x, z, zoom);
    if (yaw !== undefined) this.desiredYaw = yaw;
    this.applyImmediate();
  }

  /** Pan by a screen-space delta in pixels. */
  panByScreen(dxPixels: number, dyPixels: number, viewportHeight: number): void {
    const halfHeight = Math.max(this.zoom, this.zoom / Math.max(0.2, this.aspect) * (this.aspect < 1 ? 1 : 0));
    const effectiveHalfHeight = this.aspect < 1 ? this.zoom / Math.max(0.2, this.aspect) : this.zoom;
    void halfHeight;
    const worldPerPixel = (effectiveHalfHeight * 2) / Math.max(1, viewportHeight);
    const scale = worldPerPixel * this.sensitivity;
    const right = new Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const forward = new Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.desiredTarget.addScaledVector(right, -dxPixels * scale);
    this.desiredTarget.addScaledVector(forward, -dyPixels * scale);
    this.clampTarget(this.desiredTarget);
  }

  /** Pan by world units, used by keyboard arrows. */
  panByWorld(dx: number, dz: number): void {
    const right = new Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const forward = new Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.desiredTarget.addScaledVector(right, dx);
    this.desiredTarget.addScaledVector(forward, dz);
    this.clampTarget(this.desiredTarget);
  }

  /** Multiplicative zoom, so pinch and wheel feel the same at every scale. */
  zoomBy(factor: number): void {
    this.desiredZoom = clamp(this.desiredZoom * factor, this.limits.minZoom, this.limits.maxZoom);
  }

  setZoom(value: number): void {
    this.desiredZoom = clamp(value, this.limits.minZoom, this.limits.maxZoom);
  }

  get currentZoom(): number {
    return this.zoom;
  }

  get zoomFraction(): number {
    return (this.zoom - this.limits.minZoom) / (this.limits.maxZoom - this.limits.minZoom);
  }

  rotateBy(radians: number): void {
    this.desiredYaw += radians;
  }

  /** Rotates to the nearest quarter turn in the given direction. */
  rotateQuarter(direction: number): void {
    const step = Math.PI / 2;
    const current = Math.round((this.desiredYaw - Math.PI / 4) / step);
    this.desiredYaw = Math.PI / 4 + (current + Math.sign(direction)) * step;
  }

  /** The point the camera is looking at, on the ground plane. */
  get targetPosition(): { x: number; z: number } {
    return { x: this.target.x, z: this.target.z };
  }

  get yawAngle(): number {
    return this.yaw;
  }

  shake(amount: number): void {
    this.shakeAmount = Math.max(this.shakeAmount, amount);
  }

  private clampTarget(vector: Vector3): void {
    const radius = this.limits.panRadius;
    vector.x = clamp(vector.x, -radius, radius);
    vector.z = clamp(vector.z, -radius, radius);
    vector.y = 0;
  }

  update(dt: number): void {
    if (this.smoothing) {
      const smoothing = 0.0005;
      this.target.x = damp(this.target.x, this.desiredTarget.x, smoothing, dt);
      this.target.z = damp(this.target.z, this.desiredTarget.z, smoothing, dt);
      this.yaw = lerpAngle(this.yaw, this.desiredYaw, 1 - Math.pow(0.0008, dt));
      this.zoom = damp(this.zoom, this.desiredZoom, 0.0009, dt);
    } else {
      this.target.copy(this.desiredTarget);
      this.yaw = this.desiredYaw;
      this.zoom = this.desiredZoom;
    }
    if (this.shakeAmount > 0.0005) {
      this.shakeTime += dt * 34;
      this.shakeAmount *= Math.pow(0.02, dt);
    } else {
      this.shakeAmount = 0;
    }
    this.updateProjection();
    this.applyTransform();
  }

  private applyImmediate(): void {
    this.target.copy(this.desiredTarget);
    this.yaw = this.desiredYaw;
    this.zoom = this.desiredZoom;
    this.updateProjection();
    this.applyTransform();
  }

  private applyTransform(): void {
    const horizontal = Math.cos(PITCH) * CAMERA_DISTANCE;
    const vertical = Math.sin(PITCH) * CAMERA_DISTANCE;
    const shakeX = this.shakeAmount * Math.sin(this.shakeTime * 1.7);
    const shakeY = this.shakeAmount * Math.cos(this.shakeTime * 2.3);
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * horizontal + shakeX,
      vertical + shakeY,
      this.target.z + Math.cos(this.yaw) * horizontal,
    );
    this.camera.lookAt(this.target.x, 0, this.target.z);
    this.camera.updateMatrixWorld();
  }

  /** Screen pixel to ground-plane world position. Returns null when the ray misses. */
  screenToGround(clientX: number, clientY: number, rect: DOMRect): Vector3 | null {
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -(((clientY - rect.top) / rect.height) * 2 - 1),
    );
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const point = this.raycaster.ray.intersectPlane(this.groundPlane, this.hit);
    return point ? point.clone() : null;
  }

  /** Screen pixel to tile coordinates, or null when off the map. */
  screenToTile(clientX: number, clientY: number, rect: DOMRect): { x: number; z: number } | null {
    const ground = this.screenToGround(clientX, clientY, rect);
    if (!ground) return null;
    const tileSpace = worldToTileSpace(ground.x, ground.z, MAP_TILES);
    return { x: Math.floor(tileSpace.x), z: Math.floor(tileSpace.z) };
  }

  raycasterFor(clientX: number, clientY: number, rect: DOMRect): Raycaster {
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -(((clientY - rect.top) / rect.height) * 2 - 1),
    );
    this.raycaster.setFromCamera(this.ndc, this.camera);
    return this.raycaster;
  }
}
