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
 * Two rules keep a traced corner where the cursor put it. The face under the cursor (the nearest
 * one in reach, between its ends) wins over an endpoint that isn't on it, such as the end of the
 * other face of a thin Wall. And with `tracing`, a line through the corner of a Wall far away, or
 * along its face's extension, doesn't pull a point along the face or angle line it is on.
 *
 * A tool picks its snaps with `snaps` and its targets with `faces`, `ignoreFaceIds` and `points`,
 * so corner drag, openings and attic areas reuse it as they are. With `along`, the point stays on
 * one line and snaps only where targets meet it (a corner sliding along its face, a face moved
 * across its normal).
 */

export type SnapKind =
  | "endpoint"
  | "face"
  | "extension"
  | "alignment"
  | "angle"
  // Along one face (`snapJamb`): another Opening's jamb, the edge of a wall gap in the Underlay
  // image, and a 5 cm step. A face end is an "endpoint".
  | "jamb"
  | "gap"
  | "step"
  // Named by the attic area tools (`attic/areaSnap.ts`), which rank their own targets.
  | "areaCorner"
  | "areaEdge"
  | "band"
  | "grid"
  // A ceiling device (`snapCeiling`): the middle of its room, level with another device, or on
  // one of the room's guides (½, ⅓ and ¼ of its width and depth).
  | "centre"
  | "lineup"
  | "roomGuide";

/** A line drawn to show why a point snapped: an extension, an alignment, an angle. */
export interface SnapGuide {
  readonly a: Point;
  readonly b: Point;
  /** A short name drawn near `a`, e.g. a room guide's fraction "⅓". */
  readonly label?: string;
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
  /** Targets in reach of a move but not taken (a room's other guides), drawn faintly; also when free. */
  readonly hints?: readonly SnapGuide[];
  /** The status bar's words when the kinds alone can't say it, e.g. "Vertical ⅓ · Horizontal ½". */
  readonly text?: string;
  /** For an angle snap counted from a face rather than from the plan's axes: "face". */
  readonly relativeTo?: "face";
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
  /** The direction the angle snap counts 0, 45 and 90° from, in radians; the plan's x axis when absent. */
  readonly angleBase?: number;
  /** Faces to leave out as targets, e.g. the ones being moved. */
  readonly ignoreFaceIds?: readonly string[];
  /** The snaps this tool uses; all of them when absent. */
  readonly snaps?: readonly SnapKind[];
  /** Alt is held: no snapping. */
  readonly off?: boolean;
  /**
   * Tracing over an Underlay image, which already shows where a point on a face or on the angle
   * line goes along it. There a line through a Wall's corner (alignment) or along a face's
   * extension pulls the point only from within NEAR_GUIDE_MM of that corner or face end: Walls
   * across the house that only nearly line up would pull it off the image. Lines through the
   * corners in `points` still do, and every line still places a point on neither. An endpoint
   * and a crossing also rank as equals (the nearer wins), so a corner a few cm along the face
   * doesn't beat the crossing under the cursor.
   */
  readonly tracing?: boolean;
  /**
   * Keep the point on this line (a corner sliding along a face's line): it lands where a target
   * meets the line near the cursor's foot on it, else on the foot itself. `dir` is a unit vector.
   */
  readonly along?: { readonly origin: Point; readonly dir: Point };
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
  /** An alignment through a corner of the shape being drawn (`points`), not another Wall's. */
  readonly own?: boolean;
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

const alignmentLines: Snapper = (_cursor, context) => {
  const through = (q: Point, own: boolean): LineTarget[] =>
    [
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ].map((dir) => ({
      type: "line",
      kind: "alignment",
      origin: q,
      dir,
      reach: context.radiusMm,
      own,
      guideFrom: () => q,
    }));
  return [
    ...levelFaces(context).flatMap((f) => [...through(f.a, false), ...through(f.b, false)]),
    ...(context.points ?? []).flatMap((q) => through(q, true)),
  ];
};

const angleLine: Snapper = (cursor, { from, radiusMm, angleBase = 0 }) => {
  if (from === undefined || distance(cursor, from) < 1) return [];
  const heading = Math.atan2(cursor.y - from.y, cursor.x - from.x) - angleBase;
  const step = Math.PI / 4;
  const k = Math.round(heading / step);
  if (Math.abs(heading - k * step) > ANGLE_TOLERANCE) return [];
  const direction = (((k % 4) + 4) % 4) * 45;
  return [
    {
      type: "line",
      kind: "angle",
      origin: from,
      dir: { x: Math.cos(k * step + angleBase), y: Math.sin(k * step + angleBase) },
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
const PRIMACY: readonly SnapKind[] = [
  "endpoint",
  "face",
  "extension",
  "alignment",
  "angle",
  "jamb",
  "gap",
  "step",
];

/** A snap that can be taken: a point, with the kinds that hold there. Lower `rank` wins. */
interface Candidate {
  readonly point: Point;
  readonly kinds: readonly SnapKind[];
  readonly rank: number;
  readonly angle: 0 | 45 | 90 | null;
  readonly guides: readonly SnapGuide[];
  readonly d: number;
}

const RANK: Record<SnapKind, number> = {
  endpoint: 0,
  face: 2,
  angle: 3,
  extension: 4,
  alignment: 5,
  // Not used by `snapPoint`; `snapJamb` ranks its own.
  jamb: 1,
  gap: 2,
  step: 3,
  // Not proposed here: the attic area tools rank these themselves.
  areaCorner: 0,
  areaEdge: 2,
  band: 2,
  grid: 9,
  // Not used by `snapPoint`; `snapCeiling` picks its own.
  centre: 1,
  lineup: 2,
  roomGuide: 2,
};
const PAIR_RANK = 1;
/**
 * While tracing, a crossing with a far Wall's alignment or extension: after a face and the angle
 * line (so it never pulls a point along them), before a lone extension or alignment.
 */
const FAR_PAIR_RANK = 3.5;
/**
 * While tracing, a guide counts as near when its corner (or its face's nearer end) is within this
 * many mm: the widest a Wall is (70 cm), so a corner of the same Wall or the one next to it.
 */
const NEAR_GUIDE_MM = 700;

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

/**
 * Is the line, at `p` of this kind, a guide from a Wall far away: a face's extension, or a line
 * through a Wall's corner (not one of the shape's own), whose corner or face end is not near `p`?
 */
const farGuide = (line: LineTarget, kind: SnapKind, p: Point) =>
  (kind === "extension" || (kind === "alignment" && line.own !== true)) &&
  distance(line.guideFrom(p), p) > NEAR_GUIDE_MM;

function pairCandidate(a: LineTarget, b: LineTarget, p: Point, cursor: Point, tracing: boolean): Candidate {
  const kinds = [kindAt(a, p), kindAt(b, p)];
  const far = farGuide(a, kinds[0]!, p) || farGuide(b, kinds[1]!, p);
  return {
    point: p,
    kinds: PRIMACY.filter((k) => kinds.includes(k)),
    rank: tracing && far ? FAR_PAIR_RANK : PAIR_RANK,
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

/** How near, in mm, a point must be to a line (the `along` line, a face) to count as on it. */
const ON_LINE_MM = 0.5;

function candidates(cursor: Point, context: SnapContext): Candidate[] {
  const enabled = (kind: SnapKind) => context.snaps === undefined || context.snaps.includes(kind);
  const reach = context.radiusMm;
  const out: Candidate[] = [];

  const targets = SNAPPERS.filter(({ serves }) => serves.some(enabled)).flatMap(({ snapper }) =>
    snapper(cursor, context),
  );

  // Lines near the cursor; a line whose kind at the nearest point is switched off is dropped.
  const lines = targets
    .filter((target): target is LineTarget => target.type === "line")
    .filter((line) => distance(onLine(line, cursor), cursor) <= line.reach)
    .filter((line) => enabled(kindAt(line, onLine(line, cursor))));

  // The face under the cursor: the nearest one in reach, between its ends.
  let under: { line: LineTarget; d: number } | null = null;
  for (const line of lines) {
    const foot = onLine(line, cursor);
    if (line.kind !== "face" || kindAt(line, foot) !== "face") continue;
    const d = distance(foot, cursor);
    if (under === null || d < under.d) under = { line, d };
  }
  const onUnder = (p: Point) =>
    under === null || (kindAt(under.line, p) === "face" && distance(onLine(under.line, p), p) <= ON_LINE_MM);

  for (const target of targets) {
    if (target.type !== "point" || !enabled(target.kind)) continue;
    const d = distance(target.point, cursor);
    // An endpoint off the face under the cursor (the other face of a thin Wall) doesn't beat it.
    // While tracing, an endpoint and a crossing are as precise as each other: the nearer wins.
    if (d <= reach && onUnder(target.point))
      out.push({
        point: target.point,
        kinds: [target.kind],
        rank: context.tracing === true ? PAIR_RANK : RANK[target.kind],
        angle: null,
        guides: [],
        d,
      });
  }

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
      out.push(pairCandidate(a, b, p, cursor, context.tracing === true));
    }
  }
  return out;
}

/** The snaps on the `along` line: where targets meet it near `foot` (the cursor's foot on it). */
function alongCandidates(foot: Point, context: SnapContext, constraint: LineTarget): Candidate[] {
  const enabled = (kind: SnapKind) => context.snaps === undefined || context.snaps.includes(kind);
  const reach = context.radiusMm;
  const out: Candidate[] = [];
  const targets = SNAPPERS.filter(({ serves }) => serves.some(enabled)).flatMap(({ snapper }) =>
    snapper(foot, context),
  );
  for (const target of targets) {
    if (target.type === "point") {
      if (!enabled(target.kind)) continue;
      if (distance(onLine(constraint, target.point), target.point) > ON_LINE_MM) continue;
      const d = distance(target.point, foot);
      if (d <= reach)
        out.push({
          point: target.point,
          kinds: [target.kind],
          rank: RANK[target.kind],
          angle: null,
          guides: [],
          d,
        });
      continue;
    }
    const denominator = cross(constraint.dir, target.dir);
    if (Math.abs(denominator) < 1e-3) continue;
    const offset = { x: target.origin.x - constraint.origin.x, y: target.origin.y - constraint.origin.y };
    const p = at(constraint, cross(offset, target.dir) / denominator);
    if (distance(p, foot) > reach || !enabled(kindAt(target, p))) continue;
    out.push(lineCandidate(target, p, foot));
  }
  return out;
}

export function snapPoint(cursor: Point, context: SnapContext): SnapResult {
  const constraint: LineTarget | null =
    context.along === undefined
      ? null
      : { type: "line", kind: "face", ...context.along, reach: Infinity, guideFrom: (p) => p };
  if (constraint !== null) cursor = onLine(constraint, cursor);
  if (context.off !== true) {
    let best: Candidate | null = null;
    const found =
      constraint === null ? candidates(cursor, context) : alongCandidates(cursor, context, constraint);
    for (const candidate of found) if (best === null || better(candidate, best)) best = candidate;
    if (best !== null) {
      const point = round(best.point);
      return {
        point,
        kind: best.kinds[0]!,
        also: best.kinds[1] ?? null,
        angle: best.kinds.includes("angle") ? best.angle : null,
        ...(best.kinds.includes("angle") && context.angleBase !== undefined
          ? { relativeTo: "face" as const }
          : {}),
        // Guides end on the point as placed (whole mm), not on the exact intersection.
        guides: best.guides.map((g) => ({ a: g.a, b: point })),
      };
    }
  }
  return { point: round(cursor), kind: null, also: null, angle: null, guides: [] };
}

/** What a jamb may snap to along one face, all as distances along it from its start `a`, in mm. */
export interface JambSnapContext {
  readonly faceLengthMm: number;
  /** How near a target must be, in mm (a fixed number of pixels at the current zoom). */
  readonly radiusMm: number;
  /** The jambs of other Openings on this face (or the Wall it is part of). */
  readonly jambsMm?: readonly number[];
  /** The edges of wall gaps found in the Underlay image along this face. */
  readonly gapsMm?: readonly number[];
  /** The step snap's grid; 50 mm (5 cm) unless given. */
  readonly stepMm?: number;
  /** The snaps this tool uses; all of them when absent. */
  readonly snaps?: readonly SnapKind[];
  /** Alt is held: no snapping. */
  readonly off?: boolean;
}

export interface JambSnap {
  /** Where the jamb lands, in whole mm along the face. */
  readonly mm: number;
  /** "endpoint" for a face end; null when the jamb is free. */
  readonly kind: SnapKind | null;
}

export const JAMB_STEP_MM = 50;

/** Best first: the face's ends, other jambs, wall gaps, then the 5 cm grid. */
const JAMB_ORDER = ["endpoint", "jamb", "gap", "step"] as const;
type JambKind = (typeof JAMB_ORDER)[number];

/**
 * Where a jamb at `mm` along a face lands: the best target within `radiusMm`, else the whole
 * millimetre. Kinds rank face end, other jamb, wall gap, 5 cm step (not by nearness: a step is
 * always near); the nearest of the same kind wins. Pure.
 */
export function snapJamb(mm: number, context: JambSnapContext): JambSnap {
  const free: JambSnap = { mm: Math.round(mm), kind: null };
  if (context.off === true) return free;
  const enabled = (kind: SnapKind) => context.snaps === undefined || context.snaps.includes(kind);
  const step = context.stepMm ?? JAMB_STEP_MM;
  const targets: Record<JambKind, readonly number[]> = {
    endpoint: [0, context.faceLengthMm],
    jamb: context.jambsMm ?? [],
    gap: context.gapsMm ?? [],
    step: [Math.round(mm / step) * step],
  };
  for (const kind of JAMB_ORDER) {
    if (!enabled(kind)) continue;
    let best: number | null = null;
    for (const target of targets[kind]) {
      if (Math.abs(target - mm) > context.radiusMm) continue;
      if (best === null || Math.abs(target - mm) < Math.abs(best - mm)) best = target;
    }
    if (best !== null) return { mm: Math.round(best), kind };
  }
  return free;
}

/** A snap of an Opening's jambs together: how far to shift them all, and what snapped. */
export interface JambsSnap extends JambSnap {
  /** Add this to every jamb position. */
  readonly shiftMm: number;
  /** Which jamb (index in the given positions) snapped. */
  readonly jamb: number;
}

/**
 * Snap a stretch that moves as one (an Opening slid along its face, or placed centred on the
 * cursor): each jamb looks for a target, the best snap of the lot wins (nearest on a tie) and
 * every jamb shifts by its amount. With nothing in reach, the shift is zero.
 */
export function snapJambs(positionsMm: readonly number[], context: JambSnapContext): JambsSnap {
  let best: (JambsSnap & { rank: number }) | null = null;
  positionsMm.forEach((position, jamb) => {
    const snap = snapJamb(position, context);
    if (snap.kind === null) return;
    const rank = JAMB_ORDER.indexOf(snap.kind as JambKind);
    const shiftMm = snap.mm - Math.round(position);
    if (
      best === null ||
      rank < best.rank ||
      (rank === best.rank && Math.abs(shiftMm) < Math.abs(best.shiftMm))
    )
      best = { ...snap, shiftMm, jamb, rank };
  });
  if (best === null) return { mm: Math.round(positionsMm[0] ?? 0), kind: null, shiftMm: 0, jamb: 0 };
  const { rank: _rank, ...result } = best as JambsSnap & { rank: number };
  return result;
}
