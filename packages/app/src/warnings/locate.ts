import { underlayId, type Plan } from "@wirepath/engine";
import { labelPoint } from "../canvas/geometry.ts";
import type { SelectionItem } from "../session/selection.ts";
import { imageToPlan, placementOf } from "../underlay/geometry.ts";
import type { Point } from "../view/matrix.ts";

/** Where a Plan object is: its Level, what selecting it means, and a point on it. */
export interface Located {
  readonly levelId: string | null;
  /** The selection kind; absent for a Level, which is not selectable. */
  readonly kind?: SelectionItem["kind"];
  readonly at: Point | null;
}

type Face = Plan["wallFaces"][number];

const faceLength = (face: Face) => Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);

/** The point `mm` along a face from its `a`. */
export function pointOnFace(face: Face, mm: number): Point {
  const length = faceLength(face);
  if (length === 0) return face.a;
  return {
    x: face.a.x + ((face.b.x - face.a.x) * mm) / length,
    y: face.a.y + ((face.b.y - face.a.y) * mm) / length,
  };
}

const mean = (points: readonly Point[]): Point => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
});

/**
 * A lookup from an object ID in a Warning's `objectIds` to where it is. Knows Levels, rooms and the
 * Outdoor area, Wall faces, Walls, Room dividers, Openings, devices and Attic areas; null for an
 * ID it does not know. A rule that names another kind of object (the Underlay) extends this.
 */
export function createLocator(plan: Plan): (id: string) => Located | null {
  const byId = new Map<string, Located>();
  const faces = new Map(plan.wallFaces.map((f) => [f.id, f]));
  const spaces = new Map(plan.spaces.map((s) => [s.id, s]));

  for (const level of plan.levels) byId.set(level.id, { levelId: level.id, at: null });
  for (const space of plan.spaces) {
    byId.set(space.id, {
      levelId: space.levelId,
      kind: "space",
      at: space.kind === "outdoor" ? null : labelPoint(space.polygon),
    });
  }
  for (const face of plan.wallFaces) {
    byId.set(face.id, { levelId: face.levelId, kind: "face", at: pointOnFace(face, faceLength(face) / 2) });
  }
  for (const wall of plan.walls) {
    const face = faces.get(wall.faceIds[0]);
    if (face === undefined) continue;
    const span = wall.spans[0];
    byId.set(wall.id, {
      levelId: face.levelId,
      kind: "wall",
      at: pointOnFace(face, (span.fromMm + span.toMm) / 2),
    });
  }
  for (const divider of plan.roomDividers) {
    byId.set(divider.id, { levelId: divider.levelId, kind: "divider", at: mean(divider.polyline) });
  }
  for (const opening of plan.openings) {
    const face = faces.get(opening.wallFaceId);
    if (face === undefined) continue;
    byId.set(opening.id, {
      levelId: face.levelId,
      kind: "opening",
      at: pointOnFace(face, opening.offsetMm + opening.widthMm / 2),
    });
  }
  for (const device of plan.devices) {
    if (device.mount === "ceiling") {
      byId.set(device.id, {
        levelId: spaces.get(device.spaceId)?.levelId ?? null,
        kind: "device",
        at: device.position,
      });
      continue;
    }
    const face = faces.get(device.wallFaceId);
    if (face === undefined) continue;
    byId.set(device.id, { levelId: face.levelId, kind: "device", at: pointOnFace(face, device.offsetMm) });
  }
  for (const area of plan.atticAreas) {
    byId.set(area.id, { levelId: area.levelId, kind: "attic-area", at: mean(area.polygon) });
  }
  // An Underlay is named by its Level (`underlayId`); it is not selectable, so it has no kind.
  for (const underlay of plan.underlays) {
    const check = underlay.checkMeasurement;
    const middle =
      check === undefined ? null : imageToPlan(placementOf(underlay), mean([check.pointA, check.pointB]));
    byId.set(underlayId(underlay.levelId), { levelId: underlay.levelId, at: middle });
  }
  // Boxes are not selectable yet; a routing Warning on one ("Box in the attic") pans to it.
  for (const box of plan.boxes) {
    byId.set(box.id, { levelId: spaces.get(box.spaceId)?.levelId ?? null, at: box.position });
  }
  // A cable ("No route found") is found by its far end: the device it feeds, else its box.
  for (const cable of plan.cables) {
    const end = byId.get(cable.to) ?? byId.get(cable.from);
    if (end !== undefined) byId.set(cable.id, end);
  }
  // A Waypoint (#190) is picked on the Routes layer, not selected: it has a Level and a place only.
  const levels = [...plan.levels].sort((a, b) => b.elevationMm - a.elevationMm);
  for (const w of plan.waypoints) {
    const level = levels.find((l) => w.position.z >= l.elevationMm) ?? levels.at(-1);
    byId.set(w.id, { levelId: level?.id ?? null, at: w.position });
  }

  return (id) => byId.get(id) ?? null;
}
