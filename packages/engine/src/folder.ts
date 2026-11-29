/** The abstract project folder. Browser folder, zip and Node file system implement this later. */
export interface Folder {
  /** File content, or undefined when the file does not exist. Paths are relative, '/'-separated. */
  read(path: string): Promise<Uint8Array | undefined>;
  write(path: string, content: Uint8Array): Promise<void>;
  /** Paths of all files under a prefix (e.g. "snapshots/"), sorted. */
  list(prefix: string): Promise<string[]>;
}

export function createMemoryFolder(): Folder {
  const files = new Map<string, Uint8Array>();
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
  };
}
