import type { Plan } from "@wirepath/engine";
import type { Point } from "../view/matrix.ts";

/**
 * Where a drawn point lands: the best snap target within reach of the cursor, else the cursor on
 * whole millimetres. Pure; positions are plan millimetres, and every reach is derived from
 * `radiusMm` (the caller turns a fixed number of pixels into mm with the view scale).
 *
 * The snaps, best first:
 *  - endpoint: a corner of a Wall face (or of the shape being drawn);
 *  - two lines at once (an intersection): where two of the lines below cross near the cursor,
 *    e.g. the 45° line from the previous point meeting a face;
 *  - face: on a Wall face between its ends;
 *  - angle: 0, 45 or 90° from the previous point (`from`), within 5° of one;
 *  - face extension: on the line of a face beyond its end;
 *  - alignment: level with, or directly above or below, another corner.
 *
 * Each snapper proposes targets (points, or lines the point may sit on); `snapPoint` ranks them.
 * A tool picks its snaps with `snaps` and its targets with `faces`, `ignoreFaceIds` and `points`,
 * so corner drag, openings and attic areas reuse it as they are.
 */

export type SnapKind = "endpoint" | "face" | "extension" | "alignment" | "angle";

/** A line drawn to show why a point snapped: an extension, an alignment, an angle. */
export interface SnapGuide {
  readonly a: Point;
  readonly b: Point;
}

export interface SnapResult {
  readonly point: Point;
  /** What it snapped to; null when the point is free. */
  readonly kind: SnapKind | null;
  /** A second snap that holds at the same time (an intersection), if any. */
  readonly also: SnapKind | null;
  /** For an angle snap: 0 (horizontal), 90 (vertical) or 45 (either diagonal); else null. */
  readonly angle: 0 | 45 | 90 | null;
  /** Lines that show the snap; empty when none needs one. */
  readonly guides: readonly SnapGuide[];
}

export interface SnapContext {
  /** The Wall faces to snap to; only those of `levelId` count. */
  readonly faces: Plan["wallFaces"];
  readonly levelId: string;
  /** How near a target must be, in plan mm (a fixed number of pixels at the current zoom). */
  readonly radiusMm: number;
  /** More points to snap to, e.g. the corners of the shape being drawn. */
  readonly points?: readonly Point[];
  /** The point the segment being drawn starts from, for the angle snap. */
  readonly from?: Point;
  /** Faces to leave out as targets, e.g. the ones being moved. */
  readonly ignoreFaceIds?: readonly string[];
  /** The snaps this tool uses; all of them when absent. */
  readonly snaps?: readonly SnapKind[];
  /** Alt is held: no snapping. */
  readonly off?: boolean;
}

/** A point the cursor may land on. */
interface PointTarget {
  readonly type: "point";
  readonly kind: "endpoint";
  readonly point: Point;
}

/** A straight line the cursor may land on, anywhere along it within `reach`. */
interface LineTarget {
  readonly type: "line";
  readonly kind: "face" | "alignment" | "angle";
  readonly origin: Point;
  /** Unit direction. */
  readonly dir: Point;
  /** How near the cursor must be to the line, in mm. */
  readonly reach: number;
  /** A face: the length along `dir` it covers, from `origin`. */
  readonly length?: number;
  readonly angle?: 0 | 45 | 90;
  /** Where the guide for a point on this line starts. */
  guideFrom(point: Point): Point;
}

type Target = PointTarget | LineTarget;
type Snapper = (cursor: Point, context: SnapContext) => Target[];

const ANGLE_TOLERANCE = (5 * Math.PI) / 180;
/** The angle snap reaches this many radii (it is a looser pull than a face). */
const ANGLE_REACH = 1.6;
/** Two lines meet at a snap when the crossing is within this many radii of the cursor. */
const CROSSING_REACH = 2;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const round = (p: Point): Point => ({ x: Math.round(p.x), y: Math.round(p.y) });
const along = (line: LineTarget, p: Point) =>
  (p.x - line.origin.x) * line.dir.x + (p.y - line.origin.y) * line.dir.y;
const at = (line: LineTarget, t: number): Point => ({
  x: line.origin.x + line.dir.x * t,
  y: line.origin.y + line.dir.y * t,
});
const onLine = (line: LineTarget, p: Point) => at(line, along(line, p));
const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;

const levelFaces = ({ faces, levelId, ignoreFaceIds = [] }: SnapContext) =>
  faces.filter((f) => f.levelId === levelId && !ignoreFaceIds.includes(f.id));

/** Every corner another point can line up with or land on. */
const corners = (context: SnapContext): Point[] => [
  ...levelFaces(context).flatMap((f) => [f.a, f.b]),
  ...(context.points ?? []),
];

const endpoints: Snapper = (_cursor, context) =>
  corners(context).map((point) => ({ type: "point", kind: "endpoint", point }));

const faceLines: Snapper = (_cursor, context) =>
  levelFaces(context).flatMap((f): LineTarget[] => {
    const length = distance(f.a, f.b);
    if (length === 0) return [];
    const line: LineTarget = {
      type: "line",
      kind: "face",
      origin: f.a,
      dir: { x: (f.b.x - f.a.x) / length, y: (f.b.y - f.a.y) / length },
      reach: context.radiusMm,
      length,
      guideFrom: (p) => (distance(p, f.a) <= distance(p, f.b) ? f.a : f.b),
    };
    return [line];
  });

const alignmentLines: Snapper = (_cursor, context) =>
  corners(context).flatMap((q): LineTarget[] => [
    {
      type: "line",
      kind: "alignment",
      origin: q,
      dir: { x: 1, y: 0 },
      reach: context.radiusMm,
      guideFrom: () => q,
    },
    {
      type: "line",
      kind: "alignment",
      origin: q,
      dir: { x: 0, y: 1 },
      reach: context.radiusMm,
      guideFrom: () => q,
    },
  ]);

const angleLine: Snapper = (cursor, { from, radiusMm }) => {
  if (from === undefined || distance(cursor, from) < 1) return [];
  const heading = Math.atan2(cursor.y - from.y, cursor.x - from.x);
  const step = Math.PI / 4;
  const k = Math.round(heading / step);
  if (Math.abs(heading - k * step) > ANGLE_TOLERANCE) return [];
  const direction = (((k % 4) + 4) % 4) * 45;
  return [
    {
      type: "line",
      kind: "angle",
      origin: from,
      dir: { x: Math.cos(k * step), y: Math.sin(k * step) },
      reach: radiusMm * ANGLE_REACH,
      angle: direction === 0 ? 0 : direction === 90 ? 90 : 45,
      guideFrom: () => from,
    },
  ];
};

/** The snappers, which snap kinds each serves, in no particular order: rank and distance decide. */
const SNAPPERS: readonly { readonly snapper: Snapper; readonly serves: readonly SnapKind[] }[] = [
  { snapper: endpoints, serves: ["endpoint"] },
  { snapper: faceLines, serves: ["face", "extension"] },
  { snapper: alignmentLines, serves: ["alignment"] },
  { snapper: angleLine, serves: ["angle"] },
];

/** Which kind to name first when several hold at once, and the tie-break between equal snaps. */
const PRIMACY: readonly SnapKind[] = ["endpoint", "face", "extension", "alignment", "angle"];

/** A snap that can be taken: a point, with the kinds that hold there. Lower `rank` wins. */
interface Candidate {
  readonly point: Point;
  readonly kinds: readonly SnapKind[];
  readonly rank: number;
  readonly angle: 0 | 45 | 90 | null;
  readonly guides: readonly SnapGuide[];
  readonly d: number;
}

const RANK: Record<SnapKind, number> = { endpoint: 0, face: 2, angle: 3, extension: 4, alignment: 5 };
const PAIR_RANK = 1;

/** What a line target is at a point: a face is an extension beyond its ends. */
function kindAt(line: LineTarget, p: Point): SnapKind {
  if (line.kind !== "face") return line.kind;
  const t = along(line, p);
  return t >= -0.5 && t <= (line.length ?? 0) + 0.5 ? "face" : "extension";
}

/** The guide a line contributes for a point on it: only lines that go beyond something need one. */
function guideFor(line: LineTarget, kind: SnapKind, p: Point): SnapGuide[] {
  if (kind === "face") return [];
  return [{ a: line.guideFrom(p), b: p }];
}

function lineCandidate(line: LineTarget, p: Point, cursor: Point): Candidate {
  const kind = kindAt(line, p);
  return {
    point: p,
    kinds: [kind],
    rank: RANK[kind],
    angle: line.angle ?? null,
    guides: guideFor(line, kind, p),
    d: distance(p, cursor),
  };
}

function pairCandidate(a: LineTarget, b: LineTarget, p: Point, cursor: Point): Candidate {
  const kinds = [kindAt(a, p), kindAt(b, p)];
  return {
    point: p,
    kinds: PRIMACY.filter((k) => kinds.includes(k)),
    rank: PAIR_RANK,
    angle: a.angle ?? b.angle ?? null,
    guides: [...guideFor(a, kinds[0]!, p), ...guideFor(b, kinds[1]!, p)],
    d: distance(p, cursor),
  };
}

const primacy = (c: Candidate) => PRIMACY.indexOf(c.kinds[0]!);

/** Is `a` a better snap than `b`? Rank first, then nearness, then which kind is named first. */
function better(a: Candidate, b: Candidate): boolean {
  if (a.rank !== b.rank) return a.rank < b.rank;
  if (Math.abs(a.d - b.d) > 0.01) return a.d < b.d;
  return primacy(a) < primacy(b);
}

function candidates(cursor: Point, context: SnapContext): Candidate[] {
  const enabled = (kind: SnapKind) => context.snaps === undefined || context.snaps.includes(kind);
  const reach = context.radiusMm;
  const out: Candidate[] = [];

  const targets = SNAPPERS.filter(({ serves }) => serves.some(enabled)).flatMap(({ snapper }) =>
    snapper(cursor, context),
  );

  for (const target of targets) {
    if (target.type !== "point" || !enabled(target.kind)) continue;
    const d = distance(target.point, cursor);
    if (d <= reach)
      out.push({
        point: target.point,
        kinds: [target.kind],
        rank: RANK[target.kind],
        angle: null,
        guides: [],
        d,
      });
  }

  // Lines near the cursor; a line whose kind at the nearest point is switched off is dropped.
  const lines = targets
    .filter((target): target is LineTarget => target.type === "line")
    .filter((line) => distance(onLine(line, cursor), cursor) <= line.reach)
    .filter((line) => enabled(kindAt(line, onLine(line, cursor))));

  for (const line of lines) out.push(lineCandidate(line, onLine(line, cursor), cursor));

  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const a = lines[i]!;
      const b = lines[j]!;
      const denominator = cross(a.dir, b.dir);
      if (Math.abs(denominator) < 1e-3) continue;
      const t = cross({ x: b.origin.x - a.origin.x, y: b.origin.y - a.origin.y }, b.dir) / denominator;
      const p = at(a, t);
      if (distance(p, cursor) > reach * CROSSING_REACH) continue;
      if (!enabled(kindAt(a, p)) || !enabled(kindAt(b, p))) continue;
      out.push(pairCandidate(a, b, p, cursor));
    }
  }
  return out;
}

export function snapPoint(cursor: Point, context: SnapContext): SnapResult {
  if (context.off !== true) {
    let best: Candidate | null = null;
    for (const candidate of candidates(cursor, context))
      if (best === null || better(candidate, best)) best = candidate;
    if (best !== null) {
      const point = round(best.point);
      return {
        point,
        kind: best.kinds[0]!,
        also: best.kinds[1] ?? null,
        angle: best.kinds.includes("angle") ? best.angle : null,
        // Guides end on the point as placed (whole mm), not on the exact intersection.
        guides: best.guides.map((g) => ({ a: g.a, b: point })),
      };
    }
  }
  return { point: round(cursor), kind: null, also: null, angle: null, guides: [] };
}
