import type { FsDirectoryHandle } from "./directoryFolder.ts";
import { quietStore } from "./indexedDb.ts";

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
const table = quietStore<RecentProject>("recent");

/**
 * The recent project in IndexedDB: a directory handle can be stored there, and keeps working after
 * a reload once its permission is asked for again. Private windows and blocked storage have no
 * recent project: every method then quietly does nothing.
 */
export const indexedDbRecent: RecentStore = {
  load: () => table.get(KEY),
  save: (recent) => table.put(KEY, { handle: recent.handle, projectName: recent.projectName }),
  clear: () => table.delete(KEY),
};
