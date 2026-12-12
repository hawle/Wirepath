import { outdoorAt, roomAt, type Plan } from "@wirepath/engine";
import { devicePose, devicesOnLevel } from "../devices/geometry.ts";
import { drawingPoint, groupsOnLevel, insideDrawing, shownGroupDrawing } from "../devices/groupDrawing.ts";
import type { SelectionItem } from "../session/selection.ts";
import type { Point } from "../view/matrix.ts";
import { insideRegion, wallBandPolygon } from "./geometry.ts";
import { openingShape } from "./openingShape.ts";

/** What lies under a point on the canvas. Pure; positions are plan millimetres. */

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function insideConvex(p: Point, ring: readonly Point[]): boolean {
  let sign = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (c === 0) continue;
    if (sign === 0) sign = Math.sign(c);
    else if (Math.sign(c) !== sign) return false;
  }
  return true;
}

/**
 * The ID of the Opening of the Level under `point`: inside its cut through the Wall, or within
 * `radiusMm` of its stretch on the face (an unpaired stretch has no cut). Null when none.
 */
export function openingAt(plan: Plan, levelId: string, point: Point, radiusMm: number): string | null {
  const onLevel = new Set(plan.wallFaces.filter((f) => f.levelId === levelId).map((f) => f.id));
  for (const opening of plan.openings) {
    if (!onLevel.has(opening.wallFaceId)) continue;
    const shape = openingShape(plan, opening);
    if (shape === null) continue;
    const near = distanceToSegment(point, shape.gap[0], shape.gap[1]) <= radiusMm;
    if (near || (shape.cut !== null && insideConvex(point, shape.cut))) return opening.id;
  }
  return null;
}

/** The ID of the Wall face of the Level nearest to `point` within `radiusMm`, or null. */
export function faceAt(
  faces: Plan["wallFaces"],
  levelId: string,
  point: Point,
  radiusMm: number,
): string | null {
  let best: { id: string; d: number } | null = null;
  for (const face of faces) {
    if (face.levelId !== levelId) continue;
    const d = distanceToSegment(point, face.a, face.b);
    if (d <= radiusMm && (best === null || d < best.d)) best = { id: face.id, d };
  }
  return best?.id ?? null;
}

/** A device symbol's reach in pixels: `deviceAt`'s radius is this many pixels at the current zoom. */
const DEVICE_REACH_PX = 11;
/** How far outside a Device group's outline a click still takes the group, in pixels. */
const GROUP_SLACK_PX = 2;

/**
 * The ID of the device of the Level whose symbol is under `point`: within `radiusMm` of its middle
 * (a wall symbol stands out from its face, so its middle is a little way along its facing). A
 * Device group is hit anywhere in its outline (`radiusMm` is an 11 px reach, which gives the zoom
 * its drawing is at), as drawn with `selection` selected (the selected group expanded), and gives
 * its first member. The nearest wins. Null when none.
 */
export function deviceAt(
  plan: Plan,
  levelId: string,
  point: Point,
  radiusMm: number,
  selection: readonly SelectionItem[] = [],
): string | null {
  let best: { id: string; d: number } | null = null;
  const scale = DEVICE_REACH_PX / radiusMm;
  const grouped = new Set<string>();
  for (const { group, members } of groupsOnLevel(plan, levelId)) {
    for (const m of members) grouped.add(m.id);
    const drawing = shownGroupDrawing(plan, group, members, selection);
    if (drawing === null || !insideDrawing(drawing, point, scale, GROUP_SLACK_PX)) continue;
    const { outline } = drawing;
    const middle = drawingPoint(
      drawing,
      outline.x + outline.width / 2,
      outline.y + outline.height / 2,
      scale,
    );
    const d = Math.hypot(point.x - middle.x, point.y - middle.y);
    if (best === null || d < best.d) best = { id: members[0]!.id, d };
  }
  for (const device of devicesOnLevel(plan, levelId)) {
    if (grouped.has(device.id)) continue;
    const pose = devicePose(plan, device);
    if (pose === null) continue;
    const radians = (pose.angleDeg * Math.PI) / 180;
    const out = device.mount === "ceiling" ? 0 : radiusMm * (7 / 11);
    const middle = { x: pose.at.x + Math.sin(radians) * out, y: pose.at.y - Math.cos(radians) * out };
    const d = Math.hypot(point.x - middle.x, point.y - middle.y);
    if (d <= radiusMm && (best === null || d < best.d)) best = { id: device.id, d };
  }
  return best?.id ?? null;
}

/** The Wall face end (a corner) of the Level nearest to `point` within `radiusMm`, or null. */
export function cornerAt(
  faces: Plan["wallFaces"],
  levelId: string,
  point: Point,
  radiusMm: number,
): Point | null {
  let best: { at: Point; d: number } | null = null;
  for (const face of faces) {
    if (face.levelId !== levelId) continue;
    for (const end of [face.a, face.b]) {
      const d = Math.hypot(point.x - end.x, point.y - end.y);
      if (d <= radiusMm && (best === null || d < best.d)) best = { at: end, d };
    }
  }
  return best?.at ?? null;
}

/** The Room divider corner (ends included) of the Level nearest to `point` within `radiusMm`, or null. */
export function dividerCornerAt(plan: Plan, levelId: string, point: Point, radiusMm: number): Point | null {
  let best: { at: Point; d: number } | null = null;
  for (const divider of plan.roomDividers) {
    if (divider.levelId !== levelId) continue;
    for (const corner of divider.polyline) {
      const d = Math.hypot(point.x - corner.x, point.y - corner.y);
      if (d <= radiusMm && (best === null || d < best.d)) best = { at: corner, d };
    }
  }
  return best?.at ?? null;
}

/** One kind of object a click can select: the ID of the one under `point`, or null. */
export interface HitTest {
  readonly kind: SelectionItem["kind"];
  at(plan: Plan, levelId: string, point: Point, radiusMm: number): string | null;
}

/** How much further than a line a device is hit from: its symbol is about 11 px against 6 px for a line. */
const DEVICE_REACH = 11 / 6;

const device: HitTest = {
  kind: "device",
  at: (plan, levelId, point, radiusMm) => deviceAt(plan, levelId, point, radiusMm * DEVICE_REACH),
};

const opening: HitTest = { kind: "opening", at: openingAt };

const divider: HitTest = {
  kind: "divider",
  at(plan, levelId, point, radiusMm) {
    let best: { id: string; d: number } | null = null;
    for (const d of plan.roomDividers) {
      if (d.levelId !== levelId) continue;
      for (let i = 1; i < d.polyline.length; i++) {
        const dist = distanceToSegment(point, d.polyline[i - 1]!, d.polyline[i]!);
        if (dist <= radiusMm && (best === null || dist < best.d)) best = { id: d.id, d: dist };
      }
    }
    return best?.id ?? null;
  },
};

const face: HitTest = {
  kind: "face",
  at: (plan, levelId, point, radiusMm) => faceAt(plan.wallFaces, levelId, point, radiusMm),
};

/** A Wall band: inside the strip between a Wall's two faces (a Wall of one face has none). */
const wallBand: HitTest = {
  kind: "wall",
  at(plan, levelId, point) {
    const faces = new Map(plan.wallFaces.filter((f) => f.levelId === levelId).map((f) => [f.id, f]));
    for (const wall of plan.walls) {
      const band = wallBandPolygon(wall, faces);
      if (band !== null && insideRegion({ outline: band, holes: [] }, point)) return wall.id;
    }
    return null;
  },
};

/** A room: inside its outline and outside its holes (so a room inside it is picked instead). */
const room: HitTest = { kind: "space", at: (plan, levelId, point) => roomAt(plan, levelId, point) };

/** The Level's Outdoor area: outside the building, once its outline closes. */
const outdoor: HitTest = { kind: "space", at: (plan, levelId, point) => outdoorAt(plan, levelId, point) };

/**
 * What a click selects, in this order: the first kind with an object under the point wins.
 * The order is device, opening, divider, face, Wall band, room, Outdoor area; a kind joins here
 * with the ticket that makes it selectable (devices first, the Outdoor area last).
 */
export const HIT_TESTS: readonly HitTest[] = [device, opening, divider, face, wallBand, room, outdoor];

/**
 * The object a click at `point` on the Level selects, or null. `radiusMm` is how near a line (a
 * face, a divider, an Opening) must be: a fixed number of pixels at the current zoom.
 */
export function hitAt(plan: Plan, levelId: string, point: Point, radiusMm: number): SelectionItem | null {
  for (const test of HIT_TESTS) {
    const id = test.at(plan, levelId, point, radiusMm);
    if (id !== null) return { kind: test.kind, id };
  }
  return null;
}
