/** Pluggable persistence back-ends. IndexedDB is preferred; localStorage is the fallback. */
export interface SaveStore {
  readonly name: string;
  available(): boolean;
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

const DB_NAME = 'clanforge';
const DB_VERSION = 1;
const STORE_NAME = 'saves';

export class IndexedDbStore implements SaveStore {
  readonly name = 'IndexedDB';
  private db: IDBDatabase | null = null;
  private failed = false;

  available(): boolean {
    return !this.failed && typeof indexedDB !== 'undefined';
  }

  private open(): Promise<IDBDatabase> {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      request.onsuccess = () => {
        this.db = request.result;
        resolve(request.result);
      };
      request.onerror = () => {
        this.failed = true;
        reject(request.error ?? new Error('IndexedDB open failed'));
      };
      request.onblocked = () => {
        this.failed = true;
        reject(new Error('IndexedDB blocked'));
      };
    });
  }

  private async transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.open();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      const request = run(tx.objectStore(STORE_NAME));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
    });
  }

  async read(key: string): Promise<string | null> {
    const value = await this.transact<unknown>('readonly', (store) => store.get(key) as IDBRequest<unknown>);
    return typeof value === 'string' ? value : null;
  }

  async write(key: string, value: string): Promise<void> {
    await this.transact('readwrite', (store) => store.put(value, key) as IDBRequest<IDBValidKey>);
  }

  async remove(key: string): Promise<void> {
    await this.transact('readwrite', (store) => store.delete(key) as IDBRequest<undefined>);
  }
}

export class LocalStorageStore implements SaveStore {
  readonly name = 'localStorage';

  available(): boolean {
    try {
      if (typeof localStorage === 'undefined') return false;
      const probe = '__clanforge_probe__';
      localStorage.setItem(probe, '1');
      localStorage.removeItem(probe);
      return true;
    } catch {
      return false;
    }
  }

  async read(key: string): Promise<string | null> {
    return localStorage.getItem(key);
  }

  async write(key: string, value: string): Promise<void> {
    localStorage.setItem(key, value);
  }

  async remove(key: string): Promise<void> {
    localStorage.removeItem(key);
  }
}

/** In-memory store used by tests and as a last resort when all storage is blocked. */
export class MemoryStore implements SaveStore {
  readonly name = 'memory';
  private readonly map = new Map<string, string>();

  available(): boolean {
    return true;
  }

  async read(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }

  async write(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }

  async remove(key: string): Promise<void> {
    this.map.delete(key);
  }
}
