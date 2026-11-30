import { openProject, serializePlan, type Project } from "@wirepath/engine";
import { downloadFile } from "./download.ts";
import {
  createDirectoryFolder,
  ensureReadWrite,
  type DirectoryFolder,
  type FsDirectoryHandle,
} from "./directoryFolder.ts";
import { zipFileName, type FolderStorage } from "./mode.ts";
import { zipFiles } from "./zipFolder.ts";

const PLAN_PATH = "plan.json";

/** plan.json is not what the app last wrote: another program changed it. */
export class DiskChangedError extends Error {
  constructor() {
    super("plan.json changed on disk");
    this.name = "DiskChangedError";
  }
}

/**
 * Folder mode for a picked directory. Build it once the project is open (and, for an older
 * project, upgraded): that is when plan.json's last-modified time becomes the base to compare with.
 */
export async function folderStorage(
  handle: FsDirectoryHandle,
  folder: DirectoryFolder = createDirectoryFolder(handle),
  download: (bytes: Uint8Array, fileName: string) => void = downloadFile,
): Promise<FolderStorage> {
  /** plan.json's last-modified time when the app last wrote or read it. */
  let known = await folder.lastModified(PLAN_PATH);
  const remember = async () => {
    known = await folder.lastModified(PLAN_PATH);
  };

  return {
    kind: "folder",
    name: handle.name,
    flush: remember,
    afterSnapshotWrite: remember,
    keepMine: remember,
    async beforeSave() {
      if ((await folder.lastModified(PLAN_PATH)) !== known) throw new DiskChangedError();
    },
    reauthorize: () => ensureReadWrite(handle),
    async reload() {
      const project = await openProject(folder);
      await remember();
      return project;
    },
    async downloadZip(project) {
      const files = new Map<string, Uint8Array>();
      try {
        for (const path of await folder.list("")) {
          if (path.endsWith(".DS_Store")) continue;
          const bytes = await folder.read(path);
          if (bytes !== undefined) files.set(path, bytes);
        }
      } catch {
        // The disk may be what failed: the .zip then holds the Plan alone, which is the point of it.
      }
      files.set(PLAN_PATH, new TextEncoder().encode(serializePlan(project.plan)));
      download(zipFiles(files), zipFileName(project.plan.name));
    },
  };
}
