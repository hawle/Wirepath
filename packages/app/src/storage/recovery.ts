import type { FsDirectoryHandle } from "./directoryFolder.ts";
import { request } from "./indexedDb.ts";

/**
 * The background copy of a project with unsaved changes, kept in the browser's storage so that a
 * reload, a crash or a closed tab doesn't lose them. One slot: the project edited last.
 */
export interface Recovery {
  readonly projectName: string;
  /** When the last change was copied (ms since the epoch). */
  readonly savedAt: number;
  readonly source: RecoverySource;
}

export type RecoverySource =
  /** A zip project: every project file (plan.json, Underlay images, Snapshots) as one .zip. */
  | { readonly kind: "zip"; readonly zip: Uint8Array }
  /** A folder project: its Plan as plan.json text. The images and Snapshots are in the folder itself. */
  | { readonly kind: "folder"; readonly handle: FsDirectoryHandle; readonly plan: string };

/** Where the recovery copy is kept. */
export interface RecoveryStore {
  load(): Promise<Recovery | undefined>;
  save(recovery: Recovery): Promise<void>;
  clear(): Promise<void>;
}

const KEY = "copy";

/**
 * The recovery copy in IndexedDB. Private windows and blocked or full storage have no copy: every
 * method then quietly does nothing, so editing never breaks.
 */
export const indexedDbRecovery: RecoveryStore = {
  async load() {
    try {
      return await request<Recovery | undefined>("recovery", (s) => s.get(KEY), "readonly");
    } catch {
      return undefined;
    }
  },
  async save(recovery) {
    try {
      await request("recovery", (s) => s.put(recovery, KEY), "readwrite");
    } catch {
      // Not keeping a copy is not a failure worth showing.
    }
  },
  async clear() {
    try {
      await request("recovery", (s) => s.delete(KEY), "readwrite");
    } catch {
      // As above.
    }
  },
};
