import type { Folder } from "@wirepath/engine";
import { unzipSync, zipSync, type Zippable } from "fflate";

/** A project Folder that lives in memory and leaves as one .zip. */
export interface ZipFolder extends Folder {
  /** Every file of the folder as a .zip, Snapshots and the Underlay images included. */
  toZip(): Uint8Array;
}

/** Fixed, so the same files always make the same zip. */
const ZIP_TIME = new Date("2000-01-01T00:00:00Z");

/** Archive entries that are not project files: folders, and the resource forks macOS adds. */
const isJunk = (path: string) =>
  path.endsWith("/") || path.startsWith("__MACOSX/") || path.endsWith(".DS_Store");

/**
 * Files made by zipping a folder (rather than its contents) sit under one wrapping folder.
 * That folder's name is dropped, so `house/plan.json` opens like `plan.json`.
 */
function unwrap(files: Map<string, Uint8Array>): Map<string, Uint8Array> {
  if (files.has("plan.json")) return files;
  const roots = new Set([...files.keys()].map((p) => p.split("/")[0]));
  const [root] = roots;
  if (roots.size !== 1 || root === undefined || !files.has(`${root}/plan.json`)) return files;
  return new Map([...files].map(([path, content]) => [path.slice(root.length + 1), content]));
}

/** Files as one .zip: the same files always make the same zip. */
export function zipFiles(files: ReadonlyMap<string, Uint8Array>): Uint8Array {
  const entries: Zippable = {};
  for (const path of [...files.keys()].sort()) {
    // Images are compressed already; only the JSON is worth deflating.
    entries[path] = [files.get(path)!, { level: path.endsWith(".json") ? 6 : 0, mtime: ZIP_TIME }];
  }
  return zipSync(entries);
}

/**
 * The Folder of a .zip: `bytes` are an opened .zip, or omitted for an empty project. Throws when
 * the bytes are not a zip.
 */
export function createZipFolder(bytes?: Uint8Array): ZipFolder {
  let files = new Map<string, Uint8Array>();
  if (bytes !== undefined) {
    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipSync(bytes);
    } catch {
      throw new Error("The file is not a valid .zip.");
    }
    files = unwrap(new Map(Object.entries(entries).filter(([path]) => !isJunk(path))));
  }

  return {
    async read(path) {
      const content = files.get(path);
      return content && new Uint8Array(content);
    },
    async write(path, content) {
      files.set(path, new Uint8Array(content));
    },
    async list(prefix) {
      return [...files.keys()].filter((p) => p.startsWith(prefix)).sort();
    },
    toZip: () => zipFiles(files),
  };
}
