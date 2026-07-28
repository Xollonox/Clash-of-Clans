import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  IcosahedronGeometry,
  Matrix4,
  OctahedronGeometry,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Builds a single flat-shaded, vertex-coloured BufferGeometry out of primitives.
 *
 * Everything the game renders is assembled here and merged, so a whole building or troop is one
 * draw call instead of a dozen. Geometries are cached by key upstream, so the merge cost is paid
 * once per model variant rather than per instance.
 */
export class MeshBuilder {
  private readonly parts: BufferGeometry[] = [];
  private readonly scratchMatrix = new Matrix4();
  private readonly scratchQuat = new Quaternion();
  private readonly scratchEuler = new Euler();
  private readonly scratchPos = new Vector3();
  private readonly scratchScale = new Vector3();

  get isEmpty(): boolean {
    return this.parts.length === 0;
  }

  /** Adds a primitive with a solid vertex colour and an optional transform. */
  add(
    geometry: BufferGeometry,
    colour: number,
    position: [number, number, number] = [0, 0, 0],
    rotation: [number, number, number] = [0, 0, 0],
    scale: [number, number, number] | number = 1,
  ): this {
    const geo = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (geometry.index) geometry.dispose();

    const scaleVec = typeof scale === 'number' ? [scale, scale, scale] : scale;
    this.scratchPos.set(position[0], position[1], position[2]);
    this.scratchEuler.set(rotation[0], rotation[1], rotation[2]);
    this.scratchQuat.setFromEuler(this.scratchEuler);
    this.scratchScale.set(scaleVec[0], scaleVec[1], scaleVec[2]);
    this.scratchMatrix.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
    geo.applyMatrix4(this.scratchMatrix);

    const count = geo.getAttribute('position').count;
    const colours = new Float32Array(count * 3);
    const r = ((colour >> 16) & 0xff) / 255;
    const g = ((colour >> 8) & 0xff) / 255;
    const b = (colour & 0xff) / 255;
    for (let i = 0; i < count; i++) {
      colours[i * 3] = r;
      colours[i * 3 + 1] = g;
      colours[i * 3 + 2] = b;
    }
    geo.setAttribute('color', new Float32BufferAttribute(colours, 3));
    // Drop attributes we never sample so the merge stays cheap and consistent.
    geo.deleteAttribute('uv');
    if (geo.hasAttribute('uv1')) geo.deleteAttribute('uv1');
    this.parts.push(geo);
    return this;
  }

  box(
    w: number,
    h: number,
    d: number,
    colour: number,
    position: [number, number, number],
    rotation?: [number, number, number],
  ): this {
    return this.add(new BoxGeometry(w, h, d), colour, position, rotation);
  }

  /** A box with a slightly smaller top face, which reads as a bevelled block. */
  taperedBox(
    w: number,
    h: number,
    d: number,
    taper: number,
    colour: number,
    position: [number, number, number],
    rotation?: [number, number, number],
  ): this {
    const geo = new BoxGeometry(w, h, d);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > 0) {
        pos.setX(i, pos.getX(i) * taper);
        pos.setZ(i, pos.getZ(i) * taper);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return this.add(geo, colour, position, rotation);
  }

  cylinder(
    rTop: number,
    rBottom: number,
    h: number,
    segments: number,
    colour: number,
    position: [number, number, number],
    rotation?: [number, number, number],
  ): this {
    return this.add(new CylinderGeometry(rTop, rBottom, h, segments), colour, position, rotation);
  }

  cone(
    r: number,
    h: number,
    segments: number,
    colour: number,
    position: [number, number, number],
    rotation?: [number, number, number],
  ): this {
    return this.add(new ConeGeometry(r, h, segments), colour, position, rotation);
  }

  sphere(
    r: number,
    colour: number,
    position: [number, number, number],
    segments = 8,
  ): this {
    return this.add(new SphereGeometry(r, segments, Math.max(4, Math.floor(segments / 2))), colour, position);
  }

  rock(r: number, colour: number, position: [number, number, number], detail = 0): this {
    return this.add(new IcosahedronGeometry(r, detail), colour, position);
  }

  crystal(r: number, h: number, colour: number, position: [number, number, number]): this {
    return this.add(new OctahedronGeometry(r, 0), colour, position, [0, 0, 0], [1, h / r, 1]);
  }

  ring(
    radius: number,
    thickness: number,
    colour: number,
    position: [number, number, number],
    rotation: [number, number, number] = [Math.PI / 2, 0, 0],
    segments = 12,
  ): this {
    return this.add(new TorusGeometry(radius, thickness, 6, segments), colour, position, rotation);
  }

  disc(radius: number, colour: number, position: [number, number, number], segments = 12): this {
    return this.add(new CircleGeometry(radius, segments), colour, position, [-Math.PI / 2, 0, 0]);
  }

  /** A four-sided pyramid roof. */
  roof(w: number, h: number, colour: number, position: [number, number, number], rotation = Math.PI / 4): this {
    return this.add(new ConeGeometry(w, h, 4), colour, position, [0, rotation, 0]);
  }

  /** Merges everything added so far. Returns null when nothing was added. */
  build(): BufferGeometry | null {
    if (this.parts.length === 0) return null;
    const merged = this.parts.length === 1 ? this.parts[0]!.clone() : mergeGeometries(this.parts, false);
    for (const part of this.parts) part.dispose();
    this.parts.length = 0;
    if (!merged) return null;
    merged.computeVertexNormals();
    merged.computeBoundingSphere();
    return merged;
  }
}

/** A model is a solid shell plus an optional unlit "glow" shell for crystals and runes. */
export interface ProceduralModel {
  solid: BufferGeometry | null;
  glow: BufferGeometry | null;
}

export class ModelAssembler {
  readonly solid = new MeshBuilder();
  readonly glow = new MeshBuilder();

  finish(): ProceduralModel {
    return { solid: this.solid.build(), glow: this.glow.build() };
  }
}
