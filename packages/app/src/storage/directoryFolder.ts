import type { Folder } from "@wirepath/engine";

/**
 * The slice of the File System Access API the app uses, written as plain interfaces so a test can
 * hand in an in-memory directory. A real FileSystemDirectoryHandle satisfies it (cast at the one
 * place a handle comes from the browser: `pickDirectory`).
 */
export interface FsWritable {
  write(data: Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort?(): Promise<void>;
}

export interface FsFileHandle {
  readonly kind: "file";
  readonly name: string;
  getFile(): Promise<{ readonly lastModified: number; arrayBuffer(): Promise<ArrayBuffer> }>;
  createWritable(): Promise<FsWritable>;
}

export type FsPermissionState = "granted" | "denied" | "prompt";

export interface FsDirectoryHandle {
  readonly kind: "directory";
  readonly name: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FsDirectoryHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FsFileHandle>;
  entries(): AsyncIterable<[string, FsFileHandle | FsDirectoryHandle]>;
  queryPermission?(descriptor: { mode: "readwrite" }): Promise<FsPermissionState>;
  requestPermission?(descriptor: { mode: "readwrite" }): Promise<FsPermissionState>;
}

/** A project Folder on disk, which can also tell when a file was last changed. */
export interface DirectoryFolder extends Folder {
  /** The file's last-modified time in ms, or undefined when it does not exist. */
  lastModified(path: string): Promise<number | undefined>;
}

/** What the browser throws for a missing file, or a path segment that is not a directory. */
const isMissing = (e: unknown): boolean => {
  const name = (e as { name?: unknown } | null)?.name;
  return name === "NotFoundError" || name === "TypeMismatchError";
};

/** The Folder of a directory the user picked (File System Access). Paths are '/'-separated. */
export function createDirectoryFolder(root: FsDirectoryHandle): DirectoryFolder {
  /** The directory at `segments` below the root, or undefined when it does not exist. */
  async function directory(segments: string[], create: boolean): Promise<FsDirectoryHandle | undefined> {
    let dir = root;
    for (const segment of segments) {
      try {
        dir = await dir.getDirectoryHandle(segment, { create });
      } catch (e) {
        if (!create && isMissing(e)) return undefined;
        throw e;
      }
    }
    return dir;
  }

  async function file(path: string, create: boolean): Promise<FsFileHandle | undefined> {
    const segments = path.split("/");
    const name = segments.pop()!;
    const dir = await directory(segments, create);
    if (dir === undefined) return undefined;
    try {
      return await dir.getFileHandle(name, { create });
    } catch (e) {
      if (!create && isMissing(e)) return undefined;
      throw e;
    }
  }

  async function* walk(dir: FsDirectoryHandle, base: string): AsyncGenerator<string> {
    for await (const [name, handle] of dir.entries()) {
      if (handle.kind === "file") yield base + name;
      else yield* walk(handle, `${base}${name}/`);
    }
  }

  return {
    async read(path) {
      const handle = await file(path, false);
      if (handle === undefined) return undefined;
      return new Uint8Array(await (await handle.getFile()).arrayBuffer());
    },
    async write(path, content) {
      const writable = await (await file(path, true))!.createWritable();
      try {
        await writable.write(content);
        await writable.close();
      } catch (e) {
        // The browser writes to a temporary copy and swaps it in on close: aborting keeps the old file.
        await writable.abort?.().catch(() => {});
        throw e;
      }
    },
    async list(prefix) {
      const base = prefix.slice(0, prefix.lastIndexOf("/") + 1);
      const dir = await directory(base === "" ? [] : base.slice(0, -1).split("/"), false);
      if (dir === undefined) return [];
      const paths: string[] = [];
      for await (const path of walk(dir, base)) if (path.startsWith(prefix)) paths.push(path);
      return paths.sort();
    },
    async lastModified(path) {
      const handle = await file(path, false);
      return handle === undefined ? undefined : (await handle.getFile()).lastModified;
    },
  };
}

/**
 * Make sure the app may write to the directory. Call it from a click: a lapsed permission can only
 * be asked for again there. Throws a NotAllowedError when the user says no.
 */
export async function ensureReadWrite(handle: FsDirectoryHandle): Promise<void> {
  const mode = { mode: "readwrite" } as const;
  if (((await handle.queryPermission?.(mode)) ?? "granted") === "granted") return;
  if ((await handle.requestPermission?.(mode)) === "granted") return;
  throw new DOMException("Permission to use the folder was not given.", "NotAllowedError");
}
