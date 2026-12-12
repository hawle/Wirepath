const DB_NAME = "wirepath";
const STORES = ["recent", "recovery"] as const;
export type StoreName = (typeof STORES)[number];

/** One request on one of Wirepath's IndexedDB object stores, as a promise. Rejects when storage is blocked. */
export function request<T>(
  storeName: StoreName,
  open: (store: IDBObjectStore) => IDBRequest<T>,
  mode: IDBTransactionMode,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(DB_NAME, 2);
    opening.onupgradeneeded = () => {
      for (const name of STORES) {
        if (!opening.result.objectStoreNames.contains(name)) opening.result.createObjectStore(name);
      }
    };
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      try {
        const tx = db.transaction(storeName, mode);
        const req = open(tx.objectStore(storeName));
        tx.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        tx.onerror = tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      } catch (e) {
        db.close();
        reject(e);
      }
    };
  });
}

/**
 * One of the object stores as a plain key-value table. Private windows and blocked or full storage
 * have nothing: reads then come back empty and writes quietly do nothing, so using the app never breaks.
 */
export function quietStore<T>(storeName: StoreName) {
  return {
    async get(key: string): Promise<T | undefined> {
      try {
        return await request<T | undefined>(storeName, (s) => s.get(key), "readonly");
      } catch {
        return undefined;
      }
    },
    async all(): Promise<T[]> {
      try {
        return await request<T[]>(storeName, (s) => s.getAll(), "readonly");
      } catch {
        return [];
      }
    },
    async put(key: string, value: T): Promise<void> {
      try {
        await request(storeName, (s) => s.put(value, key), "readwrite");
      } catch {
        // Not keeping it is not a failure worth showing.
      }
    },
    async delete(key: string): Promise<void> {
      try {
        await request(storeName, (s) => s.delete(key), "readwrite");
      } catch {
        // As above.
      }
    },
  };
}
