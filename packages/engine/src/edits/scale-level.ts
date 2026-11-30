import type { Plan } from "../schema.ts";

/**
 * Scale the positions of everything on one Level by `factor` about the plan origin, as when its
 * Underlay is recalibrated with "Scale plan with image". Positions and lengths along the floor
 * only: heights (z, sills, device heights, Wall heights, the Level itself) never change. IDs,
 * counters and everything on other Levels are left as they are.
 *
 * Wall faces, Room dividers, room outlines, Attic areas, ceiling devices and Boxes are scaled by
 * their coordinates; Openings, wall-mounted devices and Wall spans by their distance along the
 * face; a Wall's thickness with the faces. Routes are scaled too, by the Level their point is on
 * (by z), though they are recalculated by routing anyway.
 */
export function scaleLevel(plan: Plan, levelId: string, factor: number): Plan {
  const k = (mm: number) => Math.round(mm * factor);
  const point = <P extends { x: number; y: number }>(p: P): P => ({ ...p, x: k(p.x), y: k(p.y) });

  const faceIds = new Set(plan.wallFaces.filter((f) => f.levelId === levelId).map((f) => f.id));
  const spaceIds = new Set(plan.spaces.filter((s) => s.levelId === levelId).map((s) => s.id));

  // A 3D point belongs to the Level whose floor is the highest one at or below it.
  const floors = plan.levels.map((l) => l.elevationMm).sort((a, b) => a - b);
  const elevation = plan.levels.find((l) => l.id === levelId)?.elevationMm ?? 0;
  const lowest = floors[0] === elevation;
  const above = floors.find((e) => e > elevation) ?? Infinity;
  const onLevel = (z: number) => (z >= elevation || lowest) && z < above;
  const point3 = <P extends { x: number; y: number; z: number }>(p: P): P => (onLevel(p.z) ? point(p) : p);

  const mapWhere = <T>(items: readonly T[], isOn: (item: T) => boolean, scale: (item: T) => T): T[] =>
    items.map((item) => (isOn(item) ? scale(item) : item));

  return {
    ...plan,
    wallFaces: mapWhere(
      plan.wallFaces,
      (f) => f.levelId === levelId,
      (f) => ({ ...f, a: point(f.a), b: point(f.b) }),
    ),
    roomDividers: mapWhere(
      plan.roomDividers,
      (d) => d.levelId === levelId,
      (d) => ({ ...d, polyline: d.polyline.map(point) }),
    ),
    spaces: mapWhere(
      plan.spaces,
      (s) => s.levelId === levelId,
      (s) =>
        s.kind === "outdoor"
          ? s
          : {
              ...s,
              polygon: {
                outline: s.polygon.outline.map(point),
                holes: s.polygon.holes.map((h) => h.map(point)),
              },
            },
    ),
    atticAreas: mapWhere(
      plan.atticAreas,
      (a) => a.levelId === levelId,
      (a) => ({ ...a, polygon: a.polygon.map(point) }),
    ),
    openings: mapWhere(
      plan.openings,
      (o) => faceIds.has(o.wallFaceId),
      (o) => ({ ...o, offsetMm: k(o.offsetMm), widthMm: Math.max(1, k(o.widthMm)) }),
    ),
    devices: mapWhere(
      plan.devices,
      (d) => (d.mount === "ceiling" ? spaceIds.has(d.spaceId) : faceIds.has(d.wallFaceId)),
      (d) =>
        d.mount === "ceiling" ? { ...d, position: point(d.position) } : { ...d, offsetMm: k(d.offsetMm) },
    ),
    walls: mapWhere(
      plan.walls,
      (w) => faceIds.has(w.faceIds[0]),
      (w) => {
        const span = ({ fromMm, toMm }: { fromMm: number; toMm: number }) => ({
          fromMm: k(fromMm),
          toMm: k(toMm),
        });
        const spans: Plan["walls"][number]["spans"] =
          w.spans.length === 1 ? [span(w.spans[0])] : [span(w.spans[0]), span(w.spans[1])];
        return { ...w, spans, thicknessMm: Math.max(1, k(w.thicknessMm)) };
      },
    ),
    boxes: mapWhere(
      plan.boxes,
      (b) => spaceIds.has(b.spaceId),
      (b) => ({ ...b, position: point(b.position) }),
    ),
    waypoints: plan.waypoints.map((w) => ({ ...w, position: point3(w.position) })),
    segments: plan.segments.map((s) => ({
      ...s,
      path: s.path.map(point3),
      drillPoints: s.drillPoints.map(point3),
    })),
  };
}
