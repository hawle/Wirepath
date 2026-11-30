import type {
  FsDirectoryHandle,
  FsFileHandle,
  FsPermissionState,
  FsWritable,
} from "../storage/directoryFolder.ts";

/**
 * An in-memory directory that behaves like a File System Access directory handle, with switches a
 * test flips to make the disk misbehave. Unit tests only; the e2e stub lives in e2e/helpers.ts.
 */
export interface FakeDirectory extends FsDirectoryHandle {
  /** The text of a file, or undefined when it does not exist. */
  text(path: string): string | undefined;
  /** Create or replace a file the way another program would: its last-modified time moves on. */
  edit(path: string, text: string): void;
  paths(): string[];
  /** Every write fails with this error, until set back to null. */
  failWrites: Error | null;
  permission: FsPermissionState;
  /** How often `requestPermission` was called. */
  requests: number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function fakeDirectory(name = "my-house"): FakeDirectory {
  const files = new Map<string, { bytes: Uint8Array; lastModified: number }>();
  let clock = 1_000;
  const state = { failWrites: null as Error | null, permission: "granted" as FsPermissionState, requests: 0 };
  const put = (path: string, bytes: Uint8Array) => files.set(path, { bytes, lastModified: ++clock });
  const notFound = (path: string) => new DOMException(`${path} does not exist`, "NotFoundError");

  function fileHandle(path: string): FsFileHandle {
    return {
      kind: "file",
      name: path.split("/").pop()!,
      async getFile() {
        const file = files.get(path);
        if (file === undefined) throw notFound(path);
        return { lastModified: file.lastModified, arrayBuffer: async () => file.bytes.slice().buffer };
      },
      async createWritable(): Promise<FsWritable> {
        if (state.failWrites !== null) throw state.failWrites;
        let bytes = new Uint8Array(0);
        return {
          async write(data) {
            bytes = new Uint8Array(data);
          },
          async close() {
            put(path, bytes);
          },
        };
      },
    };
  }

  function directoryHandle(base: string, dirName: string): FsDirectoryHandle {
    return {
      kind: "directory",
      name: dirName,
      async getDirectoryHandle(child, options) {
        const path = `${base}${child}/`;
        if (options?.create !== true && ![...files.keys()].some((p) => p.startsWith(path))) {
          throw notFound(path);
        }
        return directoryHandle(path, child);
      },
      async getFileHandle(child, options) {
        const path = base + child;
        if (!files.has(path)) {
          if (options?.create !== true) throw notFound(path);
          if (state.failWrites !== null) throw state.failWrites;
          put(path, new Uint8Array(0));
        }
        return fileHandle(path);
      },
      async *entries() {
        const seen = new Set<string>();
        for (const path of [...files.keys()].sort()) {
          if (!path.startsWith(base)) continue;
          const [first, ...rest] = path.slice(base.length).split("/");
          if (first === undefined || seen.has(first)) continue;
          seen.add(first);
          yield rest.length === 0
            ? ([first, fileHandle(path)] as [string, FsFileHandle])
            : ([first, directoryHandle(`${base}${first}/`, first)] as [string, FsDirectoryHandle]);
        }
      },
      async queryPermission() {
        return state.permission;
      },
      async requestPermission() {
        state.requests++;
        if (state.permission === "prompt") state.permission = "granted";
        return state.permission;
      },
    };
  }

  const root = directoryHandle("", name);
  return Object.defineProperties({ ...root } as FakeDirectory, {
    text: { value: (path: string) => (files.has(path) ? decoder.decode(files.get(path)!.bytes) : undefined) },
    edit: { value: (path: string, text: string) => put(path, encoder.encode(text)) },
    paths: { value: () => [...files.keys()].sort() },
    failWrites: { get: () => state.failWrites, set: (v: Error | null) => (state.failWrites = v) },
    permission: { get: () => state.permission, set: (v: FsPermissionState) => (state.permission = v) },
    requests: { get: () => state.requests },
  });
}
