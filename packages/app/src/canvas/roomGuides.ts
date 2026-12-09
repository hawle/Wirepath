import { spansAt, spansAtX, type Region } from "./geometry.ts";
import type { SnapGuide } from "./snapping.ts";

/**
 * A room guide: a line across a room at ½, ⅓, ⅔, ¼ or ¾ of its width (a vertical line, axis "x")
 * or of its depth (a horizontal line, axis "y"), counted on the room's bounding box from its left
 * or top side. A ceiling device snaps to them. Pure; plan mm.
 */
export interface RoomGuide {
  readonly axis: "x" | "y";
  /** The x of a vertical guide, the y of a horizontal one. */
  readonly at: number;
  /** "½", "⅓", "⅔", "¼" or "¾". */
  readonly fraction: string;
  /** Where the line runs inside the room: y ranges of a vertical guide, x ranges of a horizontal one. */
  readonly spans: readonly (readonly [number, number])[];
}

/** The fractions, simplest first: of two guides equally near, the simpler one wins. */
const FRACTIONS = [
  [1, 2, "½"],
  [1, 3, "⅓"],
  [2, 3, "⅔"],
  [1, 4, "¼"],
  [3, 4, "¾"],
] as const;

/**
 * The guides of a room, simplest fraction first. In an L-shaped room a line runs only where it
 * is inside the room; one that misses the room entirely is left out.
 */
export function roomGuides(region: Region): RoomGuide[] {
  const xs = region.outline.map((p) => p.x);
  const ys = region.outline.map((p) => p.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const depth = Math.max(...ys) - top;
  const guides: RoomGuide[] = [];
  for (const [n, d, fraction] of FRACTIONS) {
    const x = left + (width * n) / d;
    const y = top + (depth * n) / d;
    const down = spansAtX(region, x);
    const across = spansAt(region, y);
    if (down.length > 0) guides.push({ axis: "x", at: x, fraction, spans: down });
    if (across.length > 0) guides.push({ axis: "y", at: y, fraction, spans: across });
  }
  return guides;
}

/** Whether the guide runs through the room where the pointer is, across its line. */
export function guideReaches(guide: RoomGuide, across: number): boolean {
  return guide.spans.some(([from, to]) => across >= from && across <= to);
}

/** A guide as lines to draw, one per stretch inside the room; the first carries the fraction. */
export function guideLines(guide: RoomGuide): SnapGuide[] {
  return guide.spans.map(([from, to], i) => {
    const line =
      guide.axis === "x"
        ? { a: { x: guide.at, y: from }, b: { x: guide.at, y: to } }
        : { a: { x: from, y: guide.at }, b: { x: to, y: guide.at } };
    return i === 0 ? { ...line, label: guide.fraction } : line;
  });
}
