import { InstancedMesh, Matrix4, Object3D, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';

/**
 * A growable InstancedMesh wrapper.
 *
 * Ramparts are by far the most numerous structure - a Citadel 5 base can field well over a
 * hundred - so they are drawn as instances instead of individual meshes. Hidden slots collapse to
 * zero scale rather than being removed, which keeps slot indices stable.
 */
export class InstancedBatch {
  mesh: InstancedMesh;
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly quaternion = new Quaternion();
  private readonly scale = new Vector3();
  private readonly free: number[] = [];
  private used = 0;
  private capacity: number;
  private dirty = false;

  constructor(
    private readonly geometry: BufferGeometry,
    private readonly material: Material,
    capacity = 64,
    private readonly castShadow = true,
  ) {
    this.capacity = Math.max(8, capacity);
    this.mesh = this.createMesh(this.capacity);
  }

  private createMesh(capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(this.geometry, this.material, capacity);
    mesh.castShadow = this.castShadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.count = capacity;
    // Start every slot hidden.
    const zero = new Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < capacity; i++) mesh.setMatrixAt(i, zero);
    mesh.instanceMatrix.needsUpdate = true;
    return mesh;
  }

  /** Reserves a slot, growing the buffer when necessary. Returns the slot index. */
  acquire(): number {
    const reused = this.free.pop();
    if (reused !== undefined) return reused;
    if (this.used >= this.capacity) this.grow();
    return this.used++;
  }

  private grow(): void {
    const parent = this.mesh.parent;
    const nextCapacity = this.capacity * 2;
    const previous = this.mesh;
    const next = this.createMesh(nextCapacity);
    // Copy existing transforms across.
    for (let i = 0; i < this.capacity; i++) {
      previous.getMatrixAt(i, this.matrix);
      next.setMatrixAt(i, this.matrix);
    }
    next.instanceMatrix.needsUpdate = true;
    if (parent) {
      parent.remove(previous);
      parent.add(next);
    }
    previous.dispose();
    this.mesh = next;
    this.capacity = nextCapacity;
  }

  set(slot: number, x: number, y: number, z: number, rotationY = 0, scale = 1): void {
    if (slot < 0 || slot >= this.capacity) return;
    this.position.set(x, y, z);
    this.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), rotationY);
    this.scale.setScalar(scale);
    this.matrix.compose(this.position, this.quaternion, this.scale);
    this.mesh.setMatrixAt(slot, this.matrix);
    this.dirty = true;
  }

  hide(slot: number): void {
    if (slot < 0 || slot >= this.capacity) return;
    this.matrix.makeScale(0, 0, 0);
    this.mesh.setMatrixAt(slot, this.matrix);
    this.dirty = true;
  }

  release(slot: number): void {
    this.hide(slot);
    this.free.push(slot);
  }

  commit(): void {
    if (!this.dirty) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.dirty = false;
  }

  reset(): void {
    this.free.length = 0;
    this.used = 0;
    const zero = new Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.capacity; i++) this.mesh.setMatrixAt(i, zero);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.dispose();
  }
}

/** Keeps one batch per model key, attached to a shared parent object. */
export class BatchRegistry {
  private readonly batches = new Map<string, InstancedBatch>();

  constructor(private readonly parent: Object3D) {}

  get(
    key: string,
    geometry: BufferGeometry,
    material: Material,
    capacity = 64,
    castShadow = true,
  ): InstancedBatch {
    const existing = this.batches.get(key);
    if (existing) return existing;
    const batch = new InstancedBatch(geometry, material, capacity, castShadow);
    this.parent.add(batch.mesh);
    this.batches.set(key, batch);
    return batch;
  }

  commit(): void {
    for (const batch of this.batches.values()) batch.commit();
  }

  reset(): void {
    for (const batch of this.batches.values()) batch.reset();
  }

  dispose(): void {
    for (const batch of this.batches.values()) {
      this.parent.remove(batch.mesh);
      batch.dispose();
    }
    this.batches.clear();
  }
}
