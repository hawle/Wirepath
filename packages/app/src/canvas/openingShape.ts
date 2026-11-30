import { openingPlacement, type Plan } from "@wirepath/engine";
import type { Point } from "../view/matrix.ts";

/** How an Opening is drawn, in plan mm. Pure: the Opening's place comes from the engine. */

type Opening = Plan["openings"][number];
export type Segment = readonly [Point, Point];

export interface OpeningShape {
  /** The cut through the Wall: the quadrilateral between the Opening's stretch on both faces. Null on an unpaired stretch. */
  readonly cut: readonly Point[] | null;
  /** The stretch of the face the Opening opens up, to break the face line (unpaired stretches). */
  readonly gap: Segment;
  /** The two jamb lines across the Wall (empty on an unpaired stretch). */
  readonly jambs: readonly Segment[];
  /** A window's glass line, midway across the Wall. */
  readonly glass: Segment | null;
  /** A hinged door's leaf, open at a right angle. */
  readonly leaf: Segment | null;
  /** The quarter arc the leaf (or sash) sweeps: from the free jamb to the leaf's tip. */
  readonly arc: {
    readonly from: Point;
    readonly to: Point;
    readonly radius: number;
    readonly sweep: 0 | 1;
  } | null;
}

const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
const mul = (a: Point, k: number): Point => ({ x: a.x * k, y: a.y * k });
const mid = (a: Point, b: Point): Point => mul(add(a, b), 0.5);
const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;

/**
 * The shape of an Opening, or null when its face is gone.
 *
 * Seen from the side its face is on, `hinge` names the jamb the leaf turns on, and `swing: "face"`
 * opens toward that side, `"partner"` toward the other. The face's side is the one away from the
 * partner face; with no partner (an unpaired stretch) it is the left of the face's direction a to b
 * as drawn on screen. The leaf and arc are drawn on the face the Opening swings away from.
 */
export function openingShape(plan: Plan, opening: Opening): OpeningShape | null {
  const placement = openingPlacement(plan, opening);
  const face = plan.wallFaces.find((f) => f.id === opening.wallFaceId);
  if (placement === null || face === undefined) return null;
  const { own, partner } = placement;

  const length = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y) || 1;
  const u: Point = { x: (face.b.x - face.a.x) / length, y: (face.b.y - face.a.y) / length };
  let normal: Point = { x: u.y, y: -u.x };
  if (partner !== null) {
    const toPartner = sub(mid(partner.start, partner.end), mid(own.start, own.end));
    if (normal.x * toPartner.x + normal.y * toPartner.y > 0) normal = mul(normal, -1);
  }

  const window = opening.kind === "window";
  const gap: Segment = [own.start, own.end];
  const jambs: Segment[] =
    partner === null
      ? []
      : [
          [own.start, partner.start],
          [own.end, partner.end],
        ];
  const cut = partner === null ? null : [own.start, own.end, partner.end, partner.start];
  const glass: Segment | null = window
    ? partner === null
      ? gap
      : [mid(own.start, partner.start), mid(own.end, partner.end)]
    : null;
  if (opening.hinge === "none") return { cut, gap, jambs, glass, leaf: null, arc: null };

  const towardFace = opening.swing === "face";
  const side = towardFace ? normal : mul(normal, -1);
  const base = !towardFace && partner !== null ? partner : own;
  // The viewer stands on the face's side looking at the Wall; their left, on screen, is
  // (-normal.y, normal.x), which lies along `u` toward the face's end b or away from it.
  const leftIsEnd = -normal.y * u.x + normal.x * u.y > 0;
  const hinge = (opening.hinge === "left") === leftIsEnd ? base.end : base.start;
  const free = hinge === base.end ? base.start : base.end;
  const radius = opening.widthMm;
  const tip = add(hinge, mul(side, radius));
  return {
    cut,
    gap,
    jambs,
    glass,
    leaf: window ? null : [hinge, tip],
    arc: {
      from: free,
      to: tip,
      radius,
      sweep: cross(sub(free, hinge), sub(tip, hinge)) > 0 ? 1 : 0,
    },
  };
}
