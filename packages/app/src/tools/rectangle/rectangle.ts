import type { Edit } from "@wirepath/engine";
import { parseLength, type LengthUnit } from "../../units/length.ts";
import type { Point } from "../../view/matrix.ts";
import type { RectangleDraft } from "./rectangleState.ts";

/** A rectangle's corners, x0 <= x1 and y0 <= y1, in whole mm. */
export interface Rect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/**
 * The rectangle a drag makes: from `start` toward `corner` (the snapped cursor), each side
 * replaced by its typed length when one is typed, growing toward the cursor's side. `rect` is
 * null when it has no area or a typed value is not a length (`bad` then holds that text).
 */
export function rectangleOf(
  draft: Pick<RectangleDraft, "start" | "width" | "height">,
  corner: Point,
  unit: LengthUnit,
): { rect: Rect | null; bad: string | null } {
  const { start } = draft;
  if (start === null) return { rect: null, bad: null };
  const side = (typed: string, from: number, to: number) => {
    if (typed === "") return { end: to, bad: false };
    const length = parseLength(typed, unit);
    if (length === null || length <= 0) return { end: to, bad: true };
    return { end: from + (to < from ? -length : length), bad: false };
  };
  const w = side(draft.width, start.x, corner.x);
  const h = side(draft.height, start.y, corner.y);
  const bad = w.bad ? draft.width : h.bad ? draft.height : null;
  const rect = {
    x0: Math.min(start.x, w.end),
    x1: Math.max(start.x, w.end),
    y0: Math.min(start.y, h.end),
    y1: Math.max(start.y, h.end),
  };
  return { rect: bad !== null || rect.x0 === rect.x1 || rect.y0 === rect.y1 ? null : rect, bad };
}

/** The four inner faces of the rectangle, clockwise on screen. */
export function rectangleFaces({ x0, y0, x1, y1 }: Rect): { a: Point; b: Point }[] {
  const p = (x: number, y: number) => ({ x, y });
  return [
    { a: p(x0, y0), b: p(x1, y0) },
    { a: p(x1, y0), b: p(x1, y1) },
    { a: p(x1, y1), b: p(x0, y1) },
    { a: p(x0, y1), b: p(x0, y0) },
  ];
}

export const addFacesEdit = (levelId: string, rect: Rect): Edit => ({
  type: "addWallFaces",
  levelId,
  faces: rectangleFaces(rect),
  refuseOnFaces: true,
});

export const centerOf = ({ x0, y0, x1, y1 }: Rect): Point => ({
  x: Math.round((x0 + x1) / 2),
  y: Math.round((y0 + y1) / 2),
});
