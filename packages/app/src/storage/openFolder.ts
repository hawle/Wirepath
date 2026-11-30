import { SCHEMA_VERSION, openProject, type Folder, type Project } from "@wirepath/engine";
import { createDirectoryFolder, ensureReadWrite, type FsDirectoryHandle } from "./directoryFolder.ts";
import { folderStorage } from "./folderStorage.ts";
import type { FolderStorage } from "./mode.ts";
import { schemaVersionOf, type OpenedProject } from "./openZip.ts";

type DirectoryPicker = (options: { mode: "readwrite" }) => Promise<FsDirectoryHandle>;

const picker = (): DirectoryPicker | undefined =>
  (window as unknown as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker;

/** Folder projects need File System Access: Chromium only. */
export const folderPickerSupported = (): boolean => typeof picker() === "function";

/** Let the user pick a folder; undefined when they cancel. */
export async function pickDirectory(): Promise<FsDirectoryHandle | undefined> {
  try {
    return await picker()!({ mode: "readwrite" });
  } catch (e) {
    if ((e as { name?: unknown } | null)?.name === "AbortError") return undefined;
    throw e;
  }
}

/**
 * Open the project in a picked folder. Needs write access (asked for if it has lapsed, so call it
 * from a click). Throws what the engine throws, like `openZipProject`.
 *
 * An older plan.json opens migrated and is saved at once: the engine then writes the original as
 * a Snapshot first, so the notice "the original is kept as a Snapshot" is true from the start.
 */
export async function openFolderProject(handle: FsDirectoryHandle): Promise<OpenedProject> {
  await ensureReadWrite(handle);
  const folder = createDirectoryFolder(handle);
  const version = schemaVersionOf(await folder.read("plan.json"));
  const project = await openProject(folder);
  const upgraded = version !== undefined && version < SCHEMA_VERSION;
  if (upgraded) await project.save();
  return { project, storage: await folderStorage(handle, folder), upgraded };
}

/** The folder picked for a new project already holds files. */
export class FolderNotEmptyError extends Error {
  constructor() {
    super("The folder is not empty");
    this.name = "FolderNotEmptyError";
  }
}

/**
 * Create a new project in a picked, empty folder (hidden files such as .DS_Store don't count).
 * `create` builds the project in the Folder it is given.
 */
export async function createFolderProject(
  handle: FsDirectoryHandle,
  create: (folder: Folder) => Promise<Project>,
): Promise<{ project: Project; storage: FolderStorage }> {
  await ensureReadWrite(handle);
  const folder = createDirectoryFolder(handle);
  if ((await folder.list("")).some((path) => !path.split("/").some((part) => part.startsWith(".")))) {
    throw new FolderNotEmptyError();
  }
  const project = await create(folder);
  return { project, storage: await folderStorage(handle, folder) };
}
