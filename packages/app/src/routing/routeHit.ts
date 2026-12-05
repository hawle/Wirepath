import type { Plan, RoutingResult } from "@wirepath/engine";
import { levelHeights, routeLines, type RouteLine } from "./routeLines.ts";
import type { RoutePick } from "./routePick.ts";

type Pt = { readonly x: number; readonly y: number };
type Marks = Pick<RoutingResult, "drillPoints" | "crossings">;

/**
 * What the 2D Routes layer draws on a Level besides the cables: the Drill points and the pieces
 * of Crossings on it, and its Room junction boxes. A Drill point or Crossing whose cables are all
 * in hidden Circuits is left out.
 */
export function levelMarks(
  plan: Plan,
  result: Marks | null,
  levelId: string,
  hiddenCircuits: readonly string[],
) {
  const hidden = new Set(plan.cables.filter((c) => hiddenCircuits.includes(c.circuitId)).map((c) => c.id));
  const stillShown = (cableIds: readonly string[]) => cableIds.some((id) => !hidden.has(id));
  const heights = levelHeights(plan, levelId);
  const onLevel = (z: number) => heights !== null && z >= heights.low && z < heights.high;
  const drills = (result?.drillPoints ?? [])
    .filter((d) => stillShown(d.cableIds))
    .filter((d) => (d.kind === "ceiling" ? d.surfaceId === levelId : onLevel(d.position.z)));
  const crossings = (result?.crossings ?? [])
    .filter((c) => stillShown(c.cableIds))
    .map((c) => ({ ...c, pieces: c.pieces.filter(([a]) => onLevel(a.z)) }))
    .filter((c) => c.pieces.length > 0);
  const levelOf = new Map(plan.spaces.map((s) => [s.id, s.levelId]));
  const boxes = plan.boxes.filter((b) => levelOf.get(b.spaceId) === levelId);
  return { drills, crossings, boxes };
}

/** How near (screen pixels) a click must be to pick each mark: about the size it is drawn. */
export const ROUTE_REACH_PX = { box: 7, drill: 6, crossing: 6, run: 5 } as const;

function distanceToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Which part of the Routes layer a click may pick: its **marks** (Room junction boxes and Drill
 * points, which win over Openings and corners) or its **lines** (Crossings and runs, which Openings
 * and corners win over); both when left out.
 */
export type RoutePart = "marks" | "lines";

/**
 * What a Select click at `point` (plan mm) picks on the Level's Routes layer, or null: a Room
 * junction box, then a Drill point, then a Crossing, then the nearest run (with every shown cable
 * side by side on it). `scale` is screen pixels per mm. The Select tool asks devices first, then
 * the marks, then Openings and corners, then the lines.
 */
export function routePickAt(
  plan: Plan,
  result: Marks | null,
  levelId: string,
  point: Pt,
  scale: number,
  hiddenCircuits: readonly string[],
  part?: RoutePart,
): RoutePick | null {
  const reach = (px: number) => px / scale;
  const { drills, crossings, boxes } = levelMarks(plan, result, levelId, hiddenCircuits);
  const nearest = <T>(items: readonly T[], distance: (item: T) => number, within: number): T | null => {
    let best: { item: T; d: number } | null = null;
    for (const item of items) {
      const d = distance(item);
      if (d <= within && (best === null || d < best.d)) best = { item, d };
    }
    return best?.item ?? null;
  };
  if (part !== "lines") {
    const box = nearest(
      boxes,
      (b) => Math.hypot(point.x - b.position.x, point.y - b.position.y),
      reach(ROUTE_REACH_PX.box),
    );
    if (box !== null) return { kind: "box", id: box.id };
    const drill = nearest(
      drills,
      (d) => Math.hypot(point.x - d.position.x, point.y - d.position.y),
      reach(ROUTE_REACH_PX.drill),
    );
    if (drill !== null) return { kind: "drill", id: drill.id };
  }
  if (part === "marks") return null;
  const crossing = nearest(
    crossings,
    (c) => Math.min(...c.pieces.map(([a, b]) => distanceToSegment(point, a, b))),
    reach(ROUTE_REACH_PX.crossing),
  );
  if (crossing !== null) return { kind: "crossing", id: crossing.id };

  const shown = new Set(plan.circuits.filter((c) => !hiddenCircuits.includes(c.id)).map((c) => c.id));
  const lines = routeLines(plan, levelId).filter((l) => shown.has(l.circuitId));
  const line = nearest(lines, (l) => distanceToSegment(point, l.a, l.b), reach(ROUTE_REACH_PX.run));
  if (line === null) return null;
  const onStretch = lines.filter((l) => l.stretch === line.stretch);
  return {
    kind: "run",
    segmentId: line.segmentId,
    a: { ...line.a, z: line.z },
    b: { ...line.b, z: line.z },
    cableIds: onStretch.map((l) => l.cableId),
  };
}

/** Screen pixels between two cables side by side (the Routes layer draws them this far apart). */
export const LANE_PX = 3;

/**
 * The one cable under the pointer on an attic or wall-zone run (Alt+drag, #190): the nearest
 * cable's own lane, not the whole run. Null when none is within reach.
 */
export function cableLineAt(
  plan: Plan,
  levelId: string,
  point: Pt,
  scale: number,
  hiddenCircuits: readonly string[],
): RouteLine | null {
  const kinds = new Map(plan.segments.map((s) => [s.id, s.kind]));
  let best: { line: RouteLine; d: number } | null = null;
  for (const line of routeLines(plan, levelId)) {
    if (hiddenCircuits.includes(line.circuitId)) continue;
    const kind = kinds.get(line.segmentId);
    if (kind !== "attic" && kind !== "wall-zone") continue;
    const dx = line.b.x - line.a.x;
    const dy = line.b.y - line.a.y;
    const length = Math.hypot(dx, dy) || 1;
    const off = ((line.slot - (line.count - 1) / 2) * LANE_PX) / scale;
    const a = { x: line.a.x - (dy / length) * off, y: line.a.y + (dx / length) * off };
    const b = { x: line.b.x - (dy / length) * off, y: line.b.y + (dx / length) * off };
    const d = distanceToSegment(point, a, b);
    if (d <= ROUTE_REACH_PX.run / scale && (best === null || d < best.d)) best = { line, d };
  }
  return best?.line ?? null;
}
