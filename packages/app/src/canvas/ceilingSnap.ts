import { t } from "../messages/t.ts";
import type { Point } from "../view/matrix.ts";
import { guideLines, guideReaches, type RoomGuide } from "./roomGuides.ts";
import type { SnapGuide, SnapKind, SnapResult } from "./snapping.ts";

/**
 * What a ceiling device snaps to: the room's centre, the room's guides (½, ⅓ and ¼ of its width
 * and depth) and the x or y of the other devices.
 */
export interface CeilingTargets {
  /** The centre of the room the device is in, if it is in one. */
  readonly centre: Point | null;
  /** The guides of the room the device is in (`roomGuides`); empty outside the rooms. */
  readonly guides: readonly RoomGuide[];
  /** The plan positions of the other devices on the Level. */
  readonly others: readonly Point[];
  /** How near a target must be, in plan mm (a fixed number of pixels at the current zoom). */
  readonly radiusMm: number;
  /** Alt is held: no snapping. */
  readonly off: boolean;
}

/** What one axis snapped to: a room guide, or the device it lines up with. */
type AxisSnap = { readonly value: number } & (
  { readonly guide: RoomGuide; readonly other: null } | { readonly guide: null; readonly other: Point }
);

/**
 * The nearest target within `radius` along one axis ("x" moves the point left or right): a room
 * guide that runs through the room where the pointer is, else the other devices. Of two equally
 * near, a guide wins, and the simpler fraction.
 */
function snapAxis(
  axis: "x" | "y",
  point: Point,
  { guides, others, radiusMm }: CeilingTargets,
): AxisSnap | null {
  const v = point[axis];
  const across = axis === "x" ? point.y : point.x;
  let best: AxisSnap | null = null;
  let bestDistance = Infinity;
  for (const guide of guides) {
    const d = Math.abs(guide.at - v);
    if (guide.axis === axis && d <= radiusMm && d < bestDistance && guideReaches(guide, across)) {
      best = { value: guide.at, guide, other: null };
      bestDistance = d;
    }
  }
  for (const other of others) {
    const d = Math.abs(other[axis] - v);
    if (d <= radiusMm && d < bestDistance) {
      best = { value: other[axis], guide: null, other };
      bestDistance = d;
    }
  }
  return best;
}

const kindOf = (s: AxisSnap): SnapKind => (s.guide === null ? "lineup" : "roomGuide");

/** The status bar's words for one axis: "Vertical ⅓", "Horizontal ½", "In line with device". */
const nameOf = (axis: "x" | "y", s: AxisSnap): string =>
  s.guide === null
    ? t("snap.lineup")
    : t(axis === "x" ? "snap.roomVertical" : "snap.roomHorizontal", { fraction: s.guide.fraction });

/**
 * Where a ceiling device lands: on the room centre when the pointer is within reach of it, else
 * on a room guide and/or lined up with the x or y of another device, each axis on its own nearest
 * target (a dashed guide runs along the room guide, or through the device it lines up with), else
 * the pointer on whole millimetres. While snapping is on, the room's other guides are hints, drawn
 * faintly so the targets show before the pointer reaches them. Pure; plan mm.
 */
export function snapCeiling(point: Point, targets: CeilingTargets): SnapResult {
  const free: SnapResult = {
    point: { x: Math.round(point.x), y: Math.round(point.y) },
    kind: null,
    also: null,
    angle: null,
    guides: [],
  };
  if (targets.off) return free;
  const { centre } = targets;
  if (centre !== null && Math.hypot(point.x - centre.x, point.y - centre.y) <= targets.radiusMm) {
    return {
      ...free,
      point: { x: Math.round(centre.x), y: Math.round(centre.y) },
      kind: "centre",
      hints: targets.guides.flatMap(guideLines),
    };
  }
  const x = snapAxis("x", point, targets);
  const y = snapAxis("y", point, targets);
  const snappedGuides = [x?.guide, y?.guide];
  const hints = targets.guides.filter((g) => !snappedGuides.includes(g)).flatMap(guideLines);
  if (x === null && y === null) return { ...free, hints };

  const snapped = { x: Math.round(x?.value ?? point.x), y: Math.round(y?.value ?? point.y) };
  const lines = (s: AxisSnap | null): SnapGuide[] =>
    s === null ? [] : s.guide !== null ? guideLines(s.guide) : [{ a: s.other, b: snapped }];
  const guides = [...lines(x), ...lines(y)];
  const first = (x ?? y)!;
  const onGuide = x?.guide != null || y?.guide != null;
  if (!onGuide) return { ...free, point: snapped, kind: "lineup", guides, hints };

  const names = [x === null ? null : nameOf("x", x), y === null ? null : nameOf("y", y)].filter(
    (n): n is string => n !== null,
  );
  return {
    ...free,
    point: snapped,
    kind: kindOf(first),
    also: x !== null && y !== null ? kindOf(y) : null,
    guides,
    hints,
    text: names.length === 2 ? t("snap.both", { first: names[0]!, second: names[1]! }) : names[0]!,
  };
}
