import {
  PlanInvalidError,
  PlanVersionError,
  SCHEMA_VERSION,
  openProject,
  type Project,
} from "@wirepath/engine";
import { zipStorage, type StorageMode } from "./mode.ts";
import { createZipFolder } from "./zipFolder.ts";

export interface OpenedProject {
  readonly project: Project;
  readonly storage: StorageMode;
  /** The plan.json was an older schema: it is migrated, and the original is kept as a Snapshot. */
  readonly upgraded: boolean;
}

/** The schema version written in a plan.json, or undefined when it can't be read. */
export function schemaVersionOf(bytes: Uint8Array | undefined): number | undefined {
  if (bytes === undefined) return undefined;
  try {
    const version = (JSON.parse(new TextDecoder().decode(bytes)) as { schemaVersion?: unknown } | null)
      ?.schemaVersion;
    return typeof version === "number" ? version : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Open the project in a .zip. Throws what the engine throws (PlanInvalidError, PlanVersionError)
 * or an Error for a file that is not a project; `describeOpenFailure` turns any of them into text
 * for the error page.
 *
 * An older plan.json opens migrated. The engine keeps the original as a Snapshot, but only when
 * it first writes, so that is done here at once: the notice "the original is kept as a Snapshot"
 * is then true from the start. The upgraded project is unsaved until it is downloaded.
 */
export async function openZipProject(bytes: Uint8Array): Promise<OpenedProject> {
  const folder = createZipFolder(bytes);
  const version = schemaVersionOf(await folder.read("plan.json"));
  const project = await openProject(folder);
  const upgraded = version !== undefined && version < SCHEMA_VERSION;
  if (upgraded) await project.save();
  return { project, storage: zipStorage(folder), upgraded };
}

/** Why a project did not open, in the shape the error page shows. */
export type OpenFailure =
  /** plan.json is not a valid plan: every error, each starting with its JSON path. */
  | { kind: "invalid"; errors: readonly string[] }
  /** plan.json was written by a newer Wirepath. */
  | { kind: "newer"; fileVersion: number; supportedVersion: number }
  /** Anything else: not a zip, no plan.json, the file could not be read. */
  | { kind: "other"; message: string };

export function describeOpenFailure(error: unknown): OpenFailure {
  if (error instanceof PlanInvalidError) return { kind: "invalid", errors: error.errors };
  if (error instanceof PlanVersionError) {
    return { kind: "newer", fileVersion: error.fileVersion, supportedVersion: error.supportedVersion };
  }
  return { kind: "other", message: error instanceof Error ? error.message : String(error) };
}
