import { SCHEMA_VERSION, openProject, type Folder, type Plan, type Project } from "@wirepath/engine";
import { createDirectoryFolder, ensureReadWrite, type FsDirectoryHandle } from "./directoryFolder.ts";
import { folderStorage } from "./folderStorage.ts";
import type { FolderStorage } from "./mode.ts";
import { indexedDbRecent, type RecentStore } from "./recentProject.ts";
import type { ZipFolder } from "./zipFolder.ts";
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

/**
 * Move a zip project into a picked, empty folder: the Plan on screen is saved into the project's
 * zip Folder, every file (Underlay images, Snapshots) is copied into the folder, and the project
 * is opened from there. Throws FolderNotEmptyError (nothing is written) when the folder holds
 * files. The caller swaps the returned Project and storage into the session.
 */
export async function moveZipProjectToFolder(
  handle: FsDirectoryHandle,
  zip: ZipFolder,
  project: Project,
  plan: Plan,
): Promise<{ project: Project; storage: FolderStorage }> {
  await ensureReadWrite(handle);
  const target = createDirectoryFolder(handle);
  if ((await target.list("")).some((path) => !path.split("/").some((part) => part.startsWith(".")))) {
    throw new FolderNotEmptyError();
  }
  project.setPlan(plan);
  await project.save();
  for (const path of await zip.list("")) {
    const bytes = await zip.read(path);
    if (bytes !== undefined) await target.write(path, bytes);
  }
  const moved = await openProject(target);
  moved.setPlan(plan);
  return { project: moved, storage: await folderStorage(handle, target) };
}

/** How moving a zip project into a picked folder ended. */
export type MoveResult =
  | { readonly kind: "moved"; readonly project: Project; readonly storage: FolderStorage }
  | { readonly kind: "notEmpty" }
  | { readonly kind: "error"; readonly error: unknown };

/**
 * `moveZipProjectToFolder` for the two places that offer it (the project menu and the start
 * screen's recovery offer): failures come back as a result, and the folder is remembered as the
 * recent project once the move worked.
 */
export async function moveToFolder(
  handle: FsDirectoryHandle,
  zip: ZipFolder,
  project: Project,
  plan: Plan,
  recent: RecentStore = indexedDbRecent,
): Promise<MoveResult> {
  try {
    const moved = await moveZipProjectToFolder(handle, zip, project, plan);
    void recent.save({ handle, projectName: plan.name });
    return { kind: "moved", ...moved };
  } catch (error) {
    return error instanceof FolderNotEmptyError ? { kind: "notEmpty" } : { kind: "error", error };
  }
}
