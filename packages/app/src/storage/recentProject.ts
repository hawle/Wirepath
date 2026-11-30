import type { FsDirectoryHandle } from "./directoryFolder.ts";

/** The one project the start screen offers to reopen. */
export interface RecentProject {
  readonly handle: FsDirectoryHandle;
  /** The project's name, as shown on the start screen. */
  readonly projectName: string;
}

/** Where the recent project is kept between visits. */
export interface RecentStore {
  load(): Promise<RecentProject | undefined>;
  save(recent: RecentProject): Promise<void>;
  clear(): Promise<void>;
}

const DB_NAME = "wirepath";
const STORE = "recent";
const KEY = "project";

/** One request on the database, as a promise. */
function request<T>(open: (store: IDBObjectStore) => IDBRequest<T>, mode: IDBTransactionMode): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(DB_NAME, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction(STORE, mode);
      const req = open(tx.objectStore(STORE));
      tx.oncomplete = () => {
        db.close();
        resolve(req.result);
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}

/**
 * The recent project in IndexedDB: a directory handle can be stored there, and keeps working after
 * a reload once its permission is asked for again. Private windows and blocked storage have no
 * recent project: every method then quietly does nothing.
 */
export const indexedDbRecent: RecentStore = {
  async load() {
    try {
      return await request<RecentProject | undefined>((s) => s.get(KEY), "readonly");
    } catch {
      return undefined;
    }
  },
  async save(recent) {
    try {
      await request(
        (s) => s.put({ handle: recent.handle, projectName: recent.projectName }, KEY),
        "readwrite",
      );
    } catch {
      // Not remembering is not a failure worth showing.
    }
  },
  async clear() {
    try {
      await request((s) => s.delete(KEY), "readwrite");
    } catch {
      // As above.
    }
  },
};
