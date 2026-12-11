import type { FsDirectoryHandle } from "./directoryFolder.ts";
import { request } from "./indexedDb.ts";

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

const KEY = "project";

/**
 * The recent project in IndexedDB: a directory handle can be stored there, and keeps working after
 * a reload once its permission is asked for again. Private windows and blocked storage have no
 * recent project: every method then quietly does nothing.
 */
export const indexedDbRecent: RecentStore = {
  async load() {
    try {
      return await request<RecentProject | undefined>("recent", (s) => s.get(KEY), "readonly");
    } catch {
      return undefined;
    }
  },
  async save(recent) {
    try {
      await request(
        "recent",
        (s) => s.put({ handle: recent.handle, projectName: recent.projectName }, KEY),
        "readwrite",
      );
    } catch {
      // Not remembering is not a failure worth showing.
    }
  },
  async clear() {
    try {
      await request("recent", (s) => s.delete(KEY), "readwrite");
    } catch {
      // As above.
    }
  },
};
