import type { GameSettings } from '../app/Settings';
import type { GameEventBus } from '../simulation/events/GameEventBus';
import type { WorldState } from '../simulation/WorldState';
import { idCounter, seedIdCounter } from '../utils/ids';
import { migrateSave } from './SaveMigrations';
import { SAVE_BACKUP_KEY, SAVE_KEY, SAVE_VERSION, validateSave, type SaveFile } from './SaveSchema';
import { IndexedDbStore, LocalStorageStore, MemoryStore, type SaveStore } from './stores';

export interface LoadOutcome {
  status: 'loaded' | 'empty' | 'recovered' | 'corrupt';
  save?: SaveFile;
  message?: string;
}

/**
 * Save orchestration.
 *
 * Only plain simulation data is serialised - never Three.js objects, DOM nodes or physics
 * handles. Every successful write also keeps the previous value as a backup, and a corrupt
 * primary save falls back to that backup rather than starting the player over.
 */
export class SaveManager {
  private store: SaveStore;
  private readonly fallbacks: SaveStore[];
  private writing = false;
  private pending: SaveFile | null = null;
  private debounceHandle: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly bus: GameEventBus) {
    const candidates: SaveStore[] = [new IndexedDbStore(), new LocalStorageStore(), new MemoryStore()];
    this.fallbacks = candidates;
    this.store = candidates.find((s) => s.available()) ?? new MemoryStore();
  }

  get storeName(): string {
    return this.store.name;
  }

  private demoteStore(): void {
    const index = this.fallbacks.indexOf(this.store);
    const next = this.fallbacks.slice(index + 1).find((s) => s.available());
    if (next) {
      console.warn(`[save] ${this.store.name} failed, falling back to ${next.name}`);
      this.store = next;
    }
  }

  serialise(world: WorldState, settings: GameSettings, now: number): SaveFile {
    return {
      schemaVersion: SAVE_VERSION,
      savedAt: now,
      world: JSON.parse(JSON.stringify(world)) as WorldState,
      settings,
      idCounter: idCounter(),
    };
  }

  private loadStamp = Date.now();

  async load(now: number): Promise<LoadOutcome> {
    this.loadStamp = now;
    const primary = await this.readKey(SAVE_KEY);
    if (primary.status === 'loaded' && primary.save) {
      seedIdCounter(primary.save.idCounter);
      return primary;
    }
    const backup = await this.readKey(SAVE_BACKUP_KEY);
    if (backup.status === 'loaded' && backup.save) {
      seedIdCounter(backup.save.idCounter);
      return { status: 'recovered', save: backup.save, message: 'Recovered from the backup save.' };
    }
    if (primary.status === 'corrupt') {
      return { status: 'corrupt', message: primary.message ?? 'Save data could not be read.' };
    }
    return { status: 'empty' };
  }

  private async readKey(key: string): Promise<LoadOutcome> {
    let raw: string | null = null;
    try {
      raw = await this.store.read(key);
    } catch (error) {
      console.warn('[save] read failed', error);
      this.demoteStore();
      try {
        raw = await this.store.read(key);
      } catch {
        return { status: 'corrupt', message: 'Storage is unavailable.' };
      }
    }
    if (!raw) return { status: 'empty' };
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { status: 'corrupt', message: 'Save data was not valid JSON.' };
    }
    const outcome = validateSave(parsed, this.loadStamp);
    if (!outcome.ok) return { status: 'corrupt', message: outcome.reason };
    return { status: 'loaded', save: migrateSave(outcome.save) };
  }

  async hasSave(): Promise<boolean> {
    try {
      return (await this.store.read(SAVE_KEY)) !== null;
    } catch {
      return false;
    }
  }

  /** Immediate write. Keeps the previous save as a backup first. */
  async write(save: SaveFile): Promise<boolean> {
    if (this.writing) {
      this.pending = save;
      return false;
    }
    this.writing = true;
    try {
      const previous = await this.store.read(SAVE_KEY).catch(() => null);
      if (previous) await this.store.write(SAVE_BACKUP_KEY, previous).catch(() => undefined);
      await this.store.write(SAVE_KEY, JSON.stringify(save));
      this.bus.emit('save:written', { at: save.savedAt });
      return true;
    } catch (error) {
      console.warn('[save] write failed', error);
      this.demoteStore();
      try {
        await this.store.write(SAVE_KEY, JSON.stringify(save));
        this.bus.emit('save:written', { at: save.savedAt });
        return true;
      } catch {
        this.bus.emit('error', { message: 'Could not save your kingdom.', fatal: false });
        return false;
      }
    } finally {
      this.writing = false;
      const queued = this.pending;
      this.pending = null;
      if (queued) void this.write(queued);
    }
  }

  /** Debounced write used after routine actions. */
  requestWrite(save: SaveFile, delayMs = 1200): void {
    if (this.debounceHandle) clearTimeout(this.debounceHandle);
    this.debounceHandle = setTimeout(() => {
      this.debounceHandle = null;
      void this.write(save);
    }, delayMs);
  }

  flush(save: SaveFile): void {
    if (this.debounceHandle) {
      clearTimeout(this.debounceHandle);
      this.debounceHandle = null;
    }
    void this.write(save);
  }

  async reset(): Promise<void> {
    await this.store.remove(SAVE_KEY).catch(() => undefined);
    await this.store.remove(SAVE_BACKUP_KEY).catch(() => undefined);
  }

  exportToString(save: SaveFile): string {
    return JSON.stringify(save, null, 2);
  }

  importFromString(text: string): LoadOutcome {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { status: 'corrupt', message: 'That file was not valid JSON.' };
    }
    const outcome = validateSave(parsed, Date.now());
    if (!outcome.ok) return { status: 'corrupt', message: outcome.reason };
    const migrated = migrateSave(outcome.save);
    seedIdCounter(migrated.idCounter);
    return { status: 'loaded', save: migrated };
  }
}
