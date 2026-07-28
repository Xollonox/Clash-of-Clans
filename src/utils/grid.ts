import { rectsOverlap } from './math';

/**
 * Tile-grid helpers. One logical tile equals one world unit; the island is centred on the
 * world origin so tile (0,0) is the north-west corner of the map.
 */
export const TILE_SIZE = 1;

/**
 * Full map allocation, shared by the home village and every raid map so tile-to-world
 * conversion is identical in both scenes. The buildable area is a centred sub-rectangle that
 * grows with the Citadel; the remaining ring is unbuildable ground used for raid deployment.
 */
export const MAP_TILES = 52;

export interface TileRect {
  x: number;
  z: number;
  w: number;
  h: number;
}

export interface Vec2 {
  x: number;
  z: number;
}

/** Converts a tile coordinate to the world position of that tile's centre. */
export function tileToWorld(tileX: number, tileZ: number, mapTiles = MAP_TILES): Vec2 {
  const half = (mapTiles * TILE_SIZE) / 2;
  return { x: tileX * TILE_SIZE - half + TILE_SIZE / 2, z: tileZ * TILE_SIZE - half + TILE_SIZE / 2 };
}

/** Converts a continuous tile-space position (may be fractional) to world space. */
export function tileSpaceToWorld(tx: number, tz: number, mapTiles = MAP_TILES): Vec2 {
  const half = (mapTiles * TILE_SIZE) / 2;
  return { x: tx * TILE_SIZE - half, z: tz * TILE_SIZE - half };
}

export function worldToTileSpace(x: number, z: number, mapTiles = MAP_TILES): Vec2 {
  const half = (mapTiles * TILE_SIZE) / 2;
  return { x: (x + half) / TILE_SIZE, z: (z + half) / TILE_SIZE };
}

export function worldToTile(x: number, z: number, mapTiles = MAP_TILES): Vec2 {
  const s = worldToTileSpace(x, z, mapTiles);
  return { x: Math.floor(s.x), z: Math.floor(s.z) };
}

/** Centre of a footprint expressed in continuous tile space. */
export function footprintCentre(rect: TileRect): Vec2 {
  return { x: rect.x + rect.w / 2, z: rect.z + rect.h / 2 };
}

/** World position of the centre of a footprint. */
export function footprintWorldCentre(rect: TileRect, mapTiles = MAP_TILES): Vec2 {
  const c = footprintCentre(rect);
  return tileSpaceToWorld(c.x, c.z, mapTiles);
}

/** Footprint after applying a quarter-turn rotation (0..3). */
export function rotatedFootprint(w: number, h: number, rotation: number): { w: number; h: number } {
  return rotation % 2 === 0 ? { w, h } : { w: h, h: w };
}

/** Centred buildable rectangle for a given buildable side length. */
export function buildableRect(buildableTiles: number, mapTiles = MAP_TILES): TileRect {
  const offset = Math.floor((mapTiles - buildableTiles) / 2);
  return { x: offset, z: offset, w: buildableTiles, h: buildableTiles };
}

export function rectContainsRect(outer: TileRect, inner: TileRect): boolean {
  return (
    inner.x >= outer.x &&
    inner.z >= outer.z &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.z + inner.h <= outer.z + outer.h
  );
}

export function rectsIntersect(a: TileRect, b: TileRect): boolean {
  return rectsOverlap(a.x, a.z, a.w, a.h, b.x, b.z, b.w, b.h);
}

export function* iterateRect(rect: TileRect): Generator<Vec2> {
  for (let z = rect.z; z < rect.z + rect.h; z++) {
    for (let x = rect.x; x < rect.x + rect.w; x++) {
      yield { x, z };
    }
  }
}

export function tileIndex(x: number, z: number, mapTiles = MAP_TILES): number {
  return z * mapTiles + x;
}

export function inMapBounds(x: number, z: number, mapTiles = MAP_TILES): boolean {
  return x >= 0 && z >= 0 && x < mapTiles && z < mapTiles;
}
