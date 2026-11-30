import type { Project } from "@wirepath/engine";

export type ImageMime = "image/png" | "image/jpeg" | "image/webp";

/** The image type from the first bytes of a file (not from its name), or null when it is none of PNG, JPEG, WebP. */
export function sniffImage(bytes: Uint8Array): ImageMime | null {
  const starts = (...signature: number[]) => signature.every((b, i) => bytes[i] === b);
  if (starts(0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  // RIFF, four size bytes, then WEBP.
  if (
    starts(0x52, 0x49, 0x46, 0x46) &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

const EXTENSION: Record<ImageMime, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/** A file name that stays inside the project folder: no path separators, never empty. */
export function imageFileName(name: string, mime: ImageMime): string {
  const clean = name.replace(/[/\\]/g, "_").trim();
  if (clean === "" || clean === "." || clean === "..") return `floorplan.${EXTENSION[mime]}`;
  return clean;
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * The name to store an image under: its own name, unless the folder has another image by that
 * name (an undo must still find the old one), then `name-2.ext`, `name-3.ext` and so on.
 */
export async function uniqueImageName(project: Project, name: string, bytes: Uint8Array): Promise<string> {
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : "";
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? name : `${stem}-${n}${extension}`;
    const existing = await project.readImage(candidate);
    if (existing === undefined || sameBytes(existing, bytes)) return candidate;
  }
}

/** A decoded image ready to draw: an object URL for the browser and the size in pixels. */
export interface ImageInfo {
  readonly url: string;
  readonly width: number;
  readonly height: number;
}

/** Decode image bytes in the browser. */
export function describeImage(bytes: Uint8Array, mime: ImageMime): Promise<ImageInfo> {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ url, width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("The browser cannot read this image"));
    };
    image.src = url;
  });
}

const known = new WeakMap<Project, Map<string, Promise<ImageInfo | null>>>();

function cacheOf(project: Project) {
  let cache = known.get(project);
  if (cache === undefined) known.set(project, (cache = new Map()));
  return cache;
}

/** Remember an image the app has just stored, so drawing it needs no second read. */
export function rememberImage(project: Project, file: string, info: ImageInfo): void {
  cacheOf(project).set(file, Promise.resolve(info));
}

/** The decoded image of a project file, read once per project; null when the file is missing or not an image. */
export function projectImage(project: Project, file: string): Promise<ImageInfo | null> {
  const cache = cacheOf(project);
  let info = cache.get(file);
  if (info === undefined) {
    info = project.readImage(file).then(async (bytes) => {
      const mime = bytes === undefined ? null : sniffImage(bytes);
      if (bytes === undefined || mime === null) return null;
      return describeImage(bytes, mime).catch(() => null);
    });
    cache.set(file, info);
  }
  return info;
}
