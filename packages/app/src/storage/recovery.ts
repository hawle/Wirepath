import type { FsDirectoryHandle } from "./directoryFolder.ts";
import { quietStore } from "./indexedDb.ts";

/**
 * The background copy of a project with unsaved changes, kept in the browser's storage so that a
 * reload, a crash or a closed tab doesn't lose them. One copy per project.
 */
export interface Recovery {
  /** The identity of the project, stable while it is open (and kept when it moves to a folder). */
  readonly id: string;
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

/** Where the recovery copies are kept: one per project, keyed by the project's identity. */
export interface RecoveryStore {
  /** Every waiting copy, newest first. */
  list(): Promise<Recovery[]>;
  save(recovery: Recovery): Promise<void>;
  /** Removes the copy of this one project only. */
  clear(id: string): Promise<void>;
}

const table = quietStore<Recovery>("recovery");

/** The recovery copies in IndexedDB. Private windows and blocked or full storage have none. */
export const indexedDbRecovery: RecoveryStore = {
  async list() {
    return (await table.all()).sort((a, b) => b.savedAt - a.savedAt);
  },
  save: (recovery) => table.put(recovery.id, recovery),
  clear: (id) => table.delete(id),
};
