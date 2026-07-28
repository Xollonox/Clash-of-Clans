import { MAP_TILES, inMapBounds } from '../utils/grid';

export interface PathNode {
  x: number;
  z: number;
}

export interface PathResult {
  /** Waypoints in tile space (tile centres). Empty when no route exists. */
  waypoints: PathNode[];
  /** First rampart tile the route passes through, if any. */
  blockingWall: PathNode | null;
  found: boolean;
}

const SQRT2 = Math.SQRT2;

/** Neighbour offsets: 4 cardinals first so straight routes win ties. */
const NEIGHBOURS: readonly { dx: number; dz: number; cost: number }[] = [
  { dx: 1, dz: 0, cost: 1 },
  { dx: -1, dz: 0, cost: 1 },
  { dx: 0, dz: 1, cost: 1 },
  { dx: 0, dz: -1, cost: 1 },
  { dx: 1, dz: 1, cost: SQRT2 },
  { dx: 1, dz: -1, cost: SQRT2 },
  { dx: -1, dz: 1, cost: SQRT2 },
  { dx: -1, dz: -1, cost: SQRT2 },
];

export const IMPASSABLE = -1;
/**
 * Traversal cost of a rampart tile. High enough that ground troops always prefer an open gate,
 * but finite so a fully walled base still produces a route - the troop then breaks the wall it
 * would have to walk through, which is exactly the behaviour we want.
 */
export const WALL_COST = 28;

/**
 * Grid navigation for ground troops.
 *
 * A* over a 1-tile grid where solid buildings are impassable and ramparts are expensive but
 * traversable. Paths are cached per (start, goal-building) and only recomputed when something
 * invalidates them, with a per-tick budget so a mass deployment cannot spike the frame.
 */
export class NavigationSystem {
  readonly size: number;
  /** Per-tile traversal cost. `IMPASSABLE` for solid structures. */
  private readonly cost: Float32Array;
  /** Entity id of the wall occupying a tile, or -1. */
  private readonly wallAt: Int32Array;
  /** Entity id of the solid building occupying a tile, or -1. */
  private readonly solidAt: Int32Array;
  /** True when this tile and its +x/+z neighbours are all passable (2-wide clearance). */
  private readonly wideOpen: Uint8Array;
  private wideDirty = true;

  // A* scratch buffers, reused between searches to avoid per-request allocation.
  private readonly gScore: Float32Array;
  private readonly fScore: Float32Array;
  private readonly cameFrom: Int32Array;
  private readonly visitMark: Int32Array;
  private visitToken = 1;
  private readonly openHeap: number[] = [];

  private requestsThisTick = 0;
  private budgetPerTick = 10;
  public totalRequests = 0;

  constructor(size = MAP_TILES) {
    this.size = size;
    const cells = size * size;
    this.cost = new Float32Array(cells).fill(1);
    this.wallAt = new Int32Array(cells).fill(-1);
    this.solidAt = new Int32Array(cells).fill(-1);
    this.wideOpen = new Uint8Array(cells);
    this.gScore = new Float32Array(cells);
    this.fScore = new Float32Array(cells);
    this.cameFrom = new Int32Array(cells);
    this.visitMark = new Int32Array(cells);
  }

  private index(x: number, z: number): number {
    return z * this.size + x;
  }

  reset(): void {
    this.cost.fill(1);
    this.wallAt.fill(-1);
    this.solidAt.fill(-1);
    this.wideDirty = true;
  }

  /** Marks a solid structure. Ground troops cannot enter these tiles. */
  addSolid(entityId: number, x: number, z: number, w: number, h: number): void {
    for (let tz = z; tz < z + h; tz++) {
      for (let tx = x; tx < x + w; tx++) {
        if (!inMapBounds(tx, tz, this.size)) continue;
        const i = this.index(tx, tz);
        this.cost[i] = IMPASSABLE;
        this.solidAt[i] = entityId;
      }
    }
    this.wideDirty = true;
  }

  /** Marks a rampart tile: passable but expensive, and attackable when it blocks a route. */
  addWall(entityId: number, x: number, z: number): void {
    if (!inMapBounds(x, z, this.size)) return;
    const i = this.index(x, z);
    this.cost[i] = WALL_COST;
    this.wallAt[i] = entityId;
    this.wideDirty = true;
  }

  /** Called when a structure is destroyed so routes open up. */
  clearTiles(x: number, z: number, w: number, h: number): void {
    for (let tz = z; tz < z + h; tz++) {
      for (let tx = x; tx < x + w; tx++) {
        if (!inMapBounds(tx, tz, this.size)) continue;
        const i = this.index(tx, tz);
        this.cost[i] = 1;
        this.wallAt[i] = -1;
        this.solidAt[i] = -1;
      }
    }
    this.wideDirty = true;
  }

  isWall(x: number, z: number): boolean {
    if (!inMapBounds(x, z, this.size)) return false;
    return this.wallAt[this.index(x, z)] !== -1;
  }

  wallEntityAt(x: number, z: number): number {
    if (!inMapBounds(x, z, this.size)) return -1;
    return this.wallAt[this.index(x, z)]!;
  }

  solidEntityAt(x: number, z: number): number {
    if (!inMapBounds(x, z, this.size)) return -1;
    return this.solidAt[this.index(x, z)]!;
  }

  isPassable(x: number, z: number): boolean {
    if (!inMapBounds(x, z, this.size)) return false;
    return this.cost[this.index(x, z)] !== IMPASSABLE;
  }

  isOpenGround(x: number, z: number): boolean {
    if (!inMapBounds(x, z, this.size)) return false;
    return this.cost[this.index(x, z)] === 1;
  }

  private rebuildWide(): void {
    const { size } = this;
    for (let z = 0; z < size; z++) {
      for (let x = 0; x < size; x++) {
        const ok =
          this.isPassable(x, z) &&
          this.isPassable(x + 1, z) &&
          this.isPassable(x, z + 1) &&
          this.isPassable(x + 1, z + 1);
        this.wideOpen[this.index(x, z)] = ok ? 1 : 0;
      }
    }
    this.wideDirty = false;
  }

  hasClearance(x: number, z: number, clearance: number): boolean {
    if (clearance <= 1) return this.isPassable(x, z);
    if (this.wideDirty) this.rebuildWide();
    if (!inMapBounds(x, z, this.size)) return false;
    return this.wideOpen[this.index(x, z)] === 1;
  }

  beginTick(budget = 10): void {
    this.requestsThisTick = 0;
    this.budgetPerTick = budget;
  }

  hasBudget(): boolean {
    return this.requestsThisTick < this.budgetPerTick;
  }

  /**
   * A* from a start tile to any tile within `stopDistance` of the goal rectangle.
   *
   * The goal rectangle's own tiles are treated as reachable so a troop can path to a building
   * that is itself solid. Returns the first rampart on the route so the caller can decide to
   * break it instead of walking through it.
   */
  findPath(
    startX: number,
    startZ: number,
    goal: { x: number; z: number; w: number; h: number },
    stopDistance: number,
    clearance = 1,
  ): PathResult {
    this.requestsThisTick += 1;
    this.totalRequests += 1;

    const empty: PathResult = { waypoints: [], blockingWall: null, found: false };
    if (!inMapBounds(startX, startZ, this.size)) return empty;

    const token = ++this.visitToken;
    const startIndex = this.index(startX, startZ);
    this.gScore[startIndex] = 0;
    this.fScore[startIndex] = this.heuristic(startX, startZ, goal);
    this.cameFrom[startIndex] = -1;
    this.visitMark[startIndex] = token;

    const heap = this.openHeap;
    heap.length = 0;
    heap.push(startIndex);

    let goalIndex = -1;
    let expansions = 0;
    // Ramparts are expensive, so the search may exhaust every cheap cell before committing to
    // one. Allow several passes over the grid so a fully walled base still yields a route.
    const maxExpansions = this.size * this.size * 4;

    while (heap.length > 0 && expansions < maxExpansions) {
      const currentIndex = this.popLowest(heap);
      if (currentIndex < 0) break;
      expansions += 1;
      const cx = currentIndex % this.size;
      const cz = (currentIndex - cx) / this.size;

      if (this.distanceToRect(cx, cz, goal) <= stopDistance) {
        goalIndex = currentIndex;
        break;
      }

      for (const n of NEIGHBOURS) {
        const nx = cx + n.dx;
        const nz = cz + n.dz;
        if (!inMapBounds(nx, nz, this.size)) continue;
        const ni = this.index(nx, nz);
        const insideGoal = nx >= goal.x && nx < goal.x + goal.w && nz >= goal.z && nz < goal.z + goal.h;
        let tileCost = this.cost[ni]!;
        if (tileCost === IMPASSABLE) {
          if (!insideGoal) continue;
          tileCost = 1;
        }
        if (clearance > 1 && !insideGoal && !this.hasClearance(nx, nz, clearance)) continue;
        // No diagonal corner cutting through solid tiles.
        if (n.dx !== 0 && n.dz !== 0) {
          if (!this.isPassable(cx + n.dx, cz) && !this.isPassable(cx, cz + n.dz)) continue;
        }
        const tentative = this.gScore[currentIndex]! + n.cost * tileCost;
        if (this.visitMark[ni] !== token || tentative < this.gScore[ni]!) {
          this.visitMark[ni] = token;
          this.gScore[ni] = tentative;
          this.fScore[ni] = tentative + this.heuristic(nx, nz, goal);
          this.cameFrom[ni] = currentIndex;
          heap.push(ni);
        }
      }
    }

    if (goalIndex < 0) return empty;

    // Reconstruct, then simplify to the tiles where direction changes.
    const reversed: PathNode[] = [];
    let cursor = goalIndex;
    let guard = 0;
    while (cursor !== -1 && guard++ < maxExpansions) {
      const x = cursor % this.size;
      const z = (cursor - x) / this.size;
      reversed.push({ x, z });
      cursor = this.cameFrom[cursor]!;
    }
    reversed.reverse();

    let blockingWall: PathNode | null = null;
    for (const node of reversed) {
      if (this.isWall(node.x, node.z)) {
        blockingWall = node;
        break;
      }
    }

    return { waypoints: simplify(reversed), blockingWall, found: true };
  }

  private heuristic(x: number, z: number, goal: { x: number; z: number; w: number; h: number }): number {
    return this.distanceToRect(x, z, goal);
  }

  private distanceToRect(x: number, z: number, rect: { x: number; z: number; w: number; h: number }): number {
    const dx = Math.max(rect.x - x, 0, x - (rect.x + rect.w - 1));
    const dz = Math.max(rect.z - z, 0, z - (rect.z + rect.h - 1));
    return Math.hypot(dx, dz);
  }

  /** Linear scan pop - the open set stays small for 52x52 maps and this keeps it allocation-free. */
  private popLowest(heap: number[]): number {
    if (heap.length === 0) return -1;
    let bestSlot = 0;
    let bestScore = this.fScore[heap[0]!]!;
    for (let i = 1; i < heap.length; i++) {
      const score = this.fScore[heap[i]!]!;
      if (score < bestScore) {
        bestScore = score;
        bestSlot = i;
      }
    }
    const value = heap[bestSlot]!;
    heap[bestSlot] = heap[heap.length - 1]!;
    heap.pop();
    return value;
  }

  /** Nearest open ground tile to a position, used to unstick troops. */
  nearestOpenTile(x: number, z: number, maxRadius = 6): PathNode | null {
    if (this.isPassable(x, z)) return { x, z };
    for (let r = 1; r <= maxRadius; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const nx = x + dx;
          const nz = z + dz;
          if (this.isPassable(nx, nz)) return { x: nx, z: nz };
        }
      }
    }
    return null;
  }

  /** Debug view of the grid for the navigation overlay. */
  debugSnapshot(): { size: number; cost: Float32Array } {
    return { size: this.size, cost: this.cost };
  }
}

/** Removes collinear waypoints so troops walk in long straight lines. */
function simplify(nodes: readonly PathNode[]): PathNode[] {
  if (nodes.length <= 2) return [...nodes];
  const out: PathNode[] = [nodes[0]!];
  for (let i = 1; i < nodes.length - 1; i++) {
    const prev = nodes[i - 1]!;
    const current = nodes[i]!;
    const next = nodes[i + 1]!;
    const d1x = Math.sign(current.x - prev.x);
    const d1z = Math.sign(current.z - prev.z);
    const d2x = Math.sign(next.x - current.x);
    const d2z = Math.sign(next.z - current.z);
    if (d1x !== d2x || d1z !== d2z) out.push(current);
  }
  out.push(nodes[nodes.length - 1]!);
  return out;
}
