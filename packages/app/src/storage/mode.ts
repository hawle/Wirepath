import type { Project } from "@wirepath/engine";
import type { FsDirectoryHandle } from "./directoryFolder.ts";
import { downloadFile } from "./download.ts";
import type { ZipFolder } from "./zipFolder.ts";

/**
 * Where a project is kept, and what "save" means for it. The store runs the same steps for every
 * mode: `project.setPlan` with the top of the undo stack, `project.save()` into the Folder, then
 * `flush`. A mode only decides what happens around the Folder write.
 */
export type StorageMode = ZipStorage | FolderStorage;

/** Zip mode: the project lives in the tab, and saving hands the whole Folder to the browser as a .zip. */
export interface ZipStorage {
  readonly kind: "zip";
  /** The in-memory Folder holding the project's files (for moving the project to a folder); test doubles may leave it out. */
  readonly folder?: ZipFolder;
  /** Called once the Project has written its Folder. Throw to report "Not saved: <reason>". */
  flush(project: Project): Promise<void>;
  /**
   * Called after a Snapshot was taken or restored. The Project has then written the Snapshot file
   * and plan.json into its Folder. A mode whose Folder is already the permanent copy (folder mode)
   * implements this and the project counts as saved; zip mode leaves it out, so the project stays
   * unsaved until the .zip is downloaded. Throw to report "Not saved: <reason>".
   */
  afterSnapshotWrite?(project: Project): Promise<void>;
}

/**
 * Folder mode (File System Access): the Folder is the disk itself, so there is nothing to hand over
 * after the write. The store autosaves, and uses the rest of this for what can go wrong.
 */
export interface FolderStorage {
  readonly kind: "folder";
  /** The picked folder's name. */
  readonly name: string;
  /** The picked directory (kept in the recovery copy, to save into it again after a reload). */
  readonly handle: FsDirectoryHandle;
  /** Called once the Project has written plan.json: remembers its last-modified time. */
  flush(project: Project): Promise<void>;
  /** After a Snapshot was taken or restored (plan.json was written too): the project counts as saved. */
  afterSnapshotWrite(project: Project): Promise<void>;
  /** Called before every write. Throws DiskChangedError when plan.json changed behind the app's back. */
  beforeSave(): Promise<void>;
  /** Ask for write access to the folder again (call from a click). Throws when it is refused. */
  reauthorize(): Promise<void>;
  /** Read the project again from disk. */
  reload(): Promise<Project>;
  /** Accept what is on disk as the base, so the next save overwrites it ("Keep mine"). */
  keepMine(): Promise<void>;
  /** Hand the browser a .zip of the folder with the Project's current Plan as plan.json. */
  downloadZip(project: Project): Promise<void>;
}

/** The file name of a downloaded project: the project name as a slug, then `.zip`. */
export const zipFileName = (projectName: string): string => {
  const slug = projectName
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug === "" ? "wirepath" : slug}.zip`;
};

/** Zip mode storage for a ZipFolder. */
export function zipStorage(
  folder: ZipFolder,
  download: (bytes: Uint8Array, fileName: string) => void = downloadFile,
): ZipStorage {
  return {
    kind: "zip",
    folder,
    async flush(project) {
      download(folder.toZip(), zipFileName(project.plan.name));
    },
  };
}
