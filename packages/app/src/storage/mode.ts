import type { Project } from "@wirepath/engine";
import { downloadFile } from "./download.ts";
import type { ZipFolder } from "./zipFolder.ts";

/**
 * Where a project is kept, and what "save" means for it. The store runs the same steps for every
 * mode: `project.setPlan` with the top of the undo stack, `project.save()` into the Folder, then
 * `flush`. A mode only decides what happens after the Folder is written.
 *
 * Folder mode (File System Access, #53) joins as a second implementation: its Folder is the disk
 * itself, so its `flush` has nothing left to do, and it adds the autosave timer beside it.
 */
export interface StorageMode {
  readonly kind: "zip" | "folder";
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

/** Zip mode: the project lives in the tab, and saving hands the whole Folder to the browser as a .zip. */
export function zipStorage(
  folder: ZipFolder,
  download: (bytes: Uint8Array, fileName: string) => void = downloadFile,
): StorageMode {
  return {
    kind: "zip",
    async flush(project) {
      download(folder.toZip(), zipFileName(project.plan.name));
    },
  };
}
