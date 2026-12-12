import type { Plan } from "./schema.ts";

/*
 * Where an Opening is, from the Wall face it is stored on. An Opening is an offset and a width
 * along its face (measured from the face's `a`), never plan coordinates: whatever moves or
 * reshapes the face carries the Opening with it, and these functions read the face as it is now.
 */

type WallFace = Plan["wallFaces"][number];
type Opening = Plan["openings"][number];
interface Pt {
  x: number;
  y: number;
}

/** Overlaps shorter than this are rounding (a shared jamb, a partner projected onto a slanted face). */
const TOUCH_MM = 1;

export const faceLength = (face: WallFace): number => Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);

/** The point `mm` along a face from its `a`. */
export function pointAlongFace(face: WallFace, mm: number): Pt {
  const length = faceLength(face);
  if (length === 0) return { x: face.a.x, y: face.a.y };
  return {
    x: face.a.x + ((face.b.x - face.a.x) * mm) / length,
    y: face.a.y + ((face.b.y - face.a.y) * mm) / length,
  };
}

/** The distance along `face` (from its `a`) of the foot of the perpendicular from `point`. */
export function distanceAlongFace(face: WallFace, point: Pt): number {
  const length = faceLength(face);
  if (length === 0) return 0;
  return (
    ((point.x - face.a.x) * (face.b.x - face.a.x) + (point.y - face.a.y) * (face.b.y - face.a.y)) / length
  );
}

/** The two-face Walls a face is part of, as the other face, with that Wall's span on `faceId`. */
function partnersOf(plan: Plan, faceId: string) {
  return plan.walls.flatMap((wall) => {
    if (wall.faceIds.length !== 2) return [];
    const i = wall.faceIds.indexOf(faceId);
    if (i < 0) return [];
    return [{ faceId: wall.faceIds[1 - i]!, span: wall.spans[i]! }];
  });
}

/** The Opening's jambs on its own face, in plan mm. */
export function openingEnds(face: WallFace, opening: Opening): { start: Pt; end: Pt } {
  return {
    start: pointAlongFace(face, opening.offsetMm),
    end: pointAlongFace(face, opening.offsetMm + opening.widthMm),
  };
}

/**
 * The Opening in the plan: its jambs on its own face, and the cut it makes on the partner face of
 * the Wall it lies in (the same stretch, taken straight across), or null on an unpaired stretch.
 * When it lies in several Walls (a corner), the Wall it overlaps most gives the partner. Null when
 * the face is gone.
 */
export function openingPlacement(
  plan: Plan,
  opening: Opening,
): { own: { start: Pt; end: Pt }; partner: { faceId: string; start: Pt; end: Pt } | null } | null {
  const face = plan.wallFaces.find((f) => f.id === opening.wallFaceId);
  if (face === undefined) return null;
  const lo = opening.offsetMm;
  const hi = lo + opening.widthMm;
  let best: { faceId: string; overlap: number } | null = null;
  for (const p of partnersOf(plan, face.id)) {
    const overlap = Math.min(hi, p.span.toMm) - Math.max(lo, p.span.fromMm);
    if (overlap > TOUCH_MM && (best === null || overlap > best.overlap)) best = { faceId: p.faceId, overlap };
  }
  const own = openingEnds(face, opening);
  const partnerFace = best === null ? undefined : plan.wallFaces.find((f) => f.id === best.faceId);
  if (partnerFace === undefined) return { own, partner: null };
  // The partner face is parallel: the cut is the Opening's ends dropped onto its line.
  const foot = (p: Pt): Pt => pointAlongFace(partnerFace, distanceAlongFace(partnerFace, p));
  return { own, partner: { faceId: partnerFace.id, start: foot(own.start), end: foot(own.end) } };
}

/**
 * The first other Opening that overlaps the stretch `[offsetMm, offsetMm + widthMm]` of a face,
 * on that face or on a partner face of a Wall it lies in (the cut goes through the whole Wall).
 * Openings that only touch at a jamb do not overlap.
 */
export function overlappingOpening(
  plan: Plan,
  faceId: string,
  offsetMm: number,
  widthMm: number,
  ignoreId?: string,
): Opening | undefined {
  return openingsOverlapping(plan, faceId, offsetMm, widthMm, ignoreId)[0];
}

/** Every other Opening that overlaps the stretch (see `overlappingOpening`), in Plan order. */
export function openingsOverlapping(
  plan: Plan,
  faceId: string,
  offsetMm: number,
  widthMm: number,
  ignoreId?: string,
): Opening[] {
  const face = plan.wallFaces.find((f) => f.id === faceId);
  if (face === undefined) return [];
  const partners = new Set(partnersOf(plan, faceId).map((p) => p.faceId));
  const lo = offsetMm;
  const hi = offsetMm + widthMm;
  return plan.openings.filter((other) => {
    if (other.id === ignoreId) return false;
    const span = spanOnFace(plan, face, partners, other);
    return span !== null && Math.min(hi, span[1]) - Math.max(lo, span[0]) > TOUCH_MM;
  });
}

/**
 * The stretch of `face` (distances from its `a`) an Opening cuts, or null when it lies on neither
 * this face nor a partner face of a Wall (`partners`: the faces paired with `face`). An Opening on
 * a partner face is taken straight across.
 */
function spanOnFace(
  plan: Plan,
  face: WallFace,
  partners: ReadonlySet<string>,
  opening: Opening,
): [number, number] | null {
  if (opening.wallFaceId === face.id) return [opening.offsetMm, opening.offsetMm + opening.widthMm];
  if (!partners.has(opening.wallFaceId)) return null;
  const otherFace = plan.wallFaces.find((f) => f.id === opening.wallFaceId);
  if (otherFace === undefined) return null;
  const ends = openingEnds(otherFace, opening);
  const a = distanceAlongFace(face, ends.start);
  const b = distanceAlongFace(face, ends.end);
  return [Math.min(a, b), Math.max(a, b)];
}

/**
 * The Opening a point of a Wall face lies in: strictly inside its jambs along the face (an
 * Opening on the partner face of a Wall cuts the whole Wall, so counts too) and at a height from
 * its sill to its head. A point under a sill or at a jamb is not in it. Undefined when none.
 */
export function openingAt(
  plan: Plan,
  faceId: string,
  offsetMm: number,
  heightMm: number,
): Opening | undefined {
  const face = plan.wallFaces.find((f) => f.id === faceId);
  if (face === undefined) return undefined;
  const partners = new Set(partnersOf(plan, faceId).map((p) => p.faceId));
  return plan.openings.find((opening) => {
    const span = spanOnFace(plan, face, partners, opening);
    if (span === null || offsetMm <= span[0] + TOUCH_MM || offsetMm >= span[1] - TOUCH_MM) return false;
    return heightMm >= opening.sillMm && heightMm <= opening.sillMm + opening.heightMm;
  });
}

/**
 * The Plan with the Openings of the given faces pulled back onto them: an Opening that runs past
 * the end of its face moves back along it, and is narrowed when it is wider than the face. Returns
 * the same Plan when nothing needs it.
 *
 * Hook for the edits that shorten a face (the move / set-length edits of the Wall face tickets):
 * call it with the faces they changed. Clamping is quiet: the app tells the user once in the
 * status bar, and it is not a Warning.
 */
export function clampOpenings(plan: Plan, faceIds: readonly string[]): Plan {
  let changed = false;
  const openings = plan.openings.map((opening) => {
    if (!faceIds.includes(opening.wallFaceId)) return opening;
    const face = plan.wallFaces.find((f) => f.id === opening.wallFaceId);
    if (face === undefined) return opening;
    const length = Math.floor(faceLength(face));
    const widthMm = Math.min(opening.widthMm, Math.max(length, 1));
    const offsetMm = Math.max(0, Math.min(opening.offsetMm, length - widthMm));
    if (widthMm === opening.widthMm && offsetMm === opening.offsetMm) return opening;
    changed = true;
    return { ...opening, widthMm, offsetMm };
  });
  return changed ? { ...plan, openings } : plan;
}

/** A wall device placed over an Opening sits this far above its head (or below its sill), centre to edge. */
export const OPENING_CLEARANCE_MM = 200;
/** …and at least this far below the ceiling and above the floor. */
const OPENING_MARGIN_MM = 100;

/**
 * The height a wall device at `offsetMm` along a face takes so that it stands clear of any
 * Opening: `heightMm` itself where no Opening is; over a door or window, above its head (a light
 * over a door), or below a window's sill when the head is too close to the ceiling. Null when
 * neither fits between the floor and the ceiling.
 */
export function heightClearOfOpenings(
  plan: Plan,
  faceId: string,
  offsetMm: number,
  heightMm: number,
): number | null {
  const opening = openingAt(plan, faceId, offsetMm, heightMm);
  if (opening === undefined) return heightMm;
  const face = plan.wallFaces.find((f) => f.id === faceId);
  const ceilingMm = plan.levels.find((l) => l.id === face?.levelId)?.ceilingHeightMm ?? 0;
  const clear = (h: number) =>
    h >= OPENING_MARGIN_MM &&
    h <= ceilingMm - OPENING_MARGIN_MM &&
    openingAt(plan, faceId, offsetMm, h) === undefined;
  const above = opening.sillMm + opening.heightMm + OPENING_CLEARANCE_MM;
  if (clear(above)) return above;
  const below = opening.sillMm - OPENING_CLEARANCE_MM;
  return clear(below) ? below : null;
}
