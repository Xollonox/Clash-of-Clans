import type { GameSettings } from '../app/Settings';
import type { WorldState } from '../simulation/WorldState';

export const SAVE_VERSION = 3;
export const SAVE_KEY = 'clanforge.save.v1';
export const SAVE_BACKUP_KEY = 'clanforge.save.backup.v1';

export interface SaveFile {
  schemaVersion: number;
  savedAt: number;
  world: WorldState;
  settings: GameSettings;
  /** Highest id counter used, so restored ids never collide with newly minted ones. */
  idCounter: number;
}

export type ValidationOutcome = { ok: true; save: SaveFile } | { ok: false; reason: string };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * Structural validation with tolerant repair.
 *
 * A save is only rejected when something load-bearing is missing (no world, no buildings, no
 * Citadel). Every optional field is defaulted instead, so one missing key can never wipe a
 * player's kingdom.
 */
export function validateSave(raw: unknown, now: number): ValidationOutcome {
  if (!isObject(raw)) return { ok: false, reason: 'Save is not an object' };
  if (!isObject(raw.world)) return { ok: false, reason: 'Save has no world state' };
  const world = raw.world as Partial<WorldState>;
  if (!Array.isArray(world.buildings) || world.buildings.length === 0) {
    return { ok: false, reason: 'Save has no buildings' };
  }
  if (!world.buildings.some((b) => isObject(b) && (b as { typeId?: string }).typeId === 'citadelCore')) {
    return { ok: false, reason: 'Save has no Citadel Core' };
  }
  const schemaVersion = num(raw.schemaVersion, 1);
  if (schemaVersion > SAVE_VERSION) {
    return { ok: false, reason: `Save was written by a newer version (${schemaVersion})` };
  }
  return {
    ok: true,
    save: {
      schemaVersion,
      savedAt: num(raw.savedAt, now),
      world: world as WorldState,
      settings: (raw.settings ?? {}) as GameSettings,
      idCounter: num(raw.idCounter, 0),
    },
  };
}
