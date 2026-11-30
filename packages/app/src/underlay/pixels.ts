import type { Plan, Project } from "@wirepath/engine";
import { projectImage } from "./imageFile.ts";
import { placementOf, type Placement } from "./geometry.ts";
import type { PixelGrid } from "./wallEdges.ts";

type Underlay = Plan["underlays"][number];

/**
 * The Underlay's pixels for tools that read the image (Wall-pair partner edges, and opening
 * snaps later). Decoded once per image file, off to the side of drawing: a tool asks with
 * `prepareImagePixels` and uses `imagePixels` once they are there.
 */

/** Images are read at most this many pixels on the long side; a bigger one is scaled down. */
const MAX_SIDE_PX = 4096;

export interface ImagePixels {
  readonly grid: PixelGrid;
  /** Where the grid's pixels lie on the plan (scaled when the image was read smaller). */
  readonly placement: Placement;
}

/** The decoded pixels of an image file, and how much smaller than the image they are read. */
interface Decoded {
  readonly grid: PixelGrid;
  readonly shrink: number;
}

const decoded = new WeakMap<Project, Map<string, Decoded | null | "loading">>();

const cacheOf = (project: Project) => {
  let cache = decoded.get(project);
  if (cache === undefined) decoded.set(project, (cache = new Map()));
  return cache;
};

/** Seed the pixels of an image the app already has (and tests with a synthetic image). */
export function rememberImagePixels(project: Project, file: string, grid: PixelGrid, shrink = 1): void {
  cacheOf(project).set(file, { grid, shrink });
}

/** The pixels of the Level's image with their placement, once read; null before that or when unreadable. */
export function imagePixels(project: Project, underlay: Underlay): ImagePixels | null {
  const entry = cacheOf(project).get(underlay.file);
  if (entry === undefined || entry === null || entry === "loading") return null;
  const placement = placementOf(underlay);
  return { grid: entry.grid, placement: { ...placement, mmPerPx: placement.mmPerPx * entry.shrink } };
}

/** Start reading the image's pixels if that has not begun. */
export function prepareImagePixels(project: Project, underlay: Underlay): void {
  const cache = cacheOf(project);
  if (cache.has(underlay.file)) return;
  cache.set(underlay.file, "loading");
  void readPixels(project, underlay.file).then((result) => cache.set(underlay.file, result));
}

async function readPixels(project: Project, file: string): Promise<Decoded | null> {
  try {
    const info = await projectImage(project, file);
    if (info === null) return null;
    const image = new Image();
    image.src = info.url;
    await image.decode();
    const shrink = Math.max(1, Math.max(info.width, info.height) / MAX_SIDE_PX);
    const width = Math.max(1, Math.round(info.width / shrink));
    const height = Math.max(1, Math.round(info.height / shrink));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (context === null) return null;
    context.drawImage(image, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    return { grid: { width, height, data }, shrink: info.width / width };
  } catch {
    return null;
  }
}
