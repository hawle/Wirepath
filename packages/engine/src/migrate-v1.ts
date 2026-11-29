/*
 * Schema v1 (Milestone 1) to v2 (the 2D editor), on raw JSON. The input is not validated yet:
 * what this step cannot make sense of it leaves alone, for v2 validation to report.
 */

interface P {
  x: number;
  y: number;
}

const length = (a: P, b: P) => Math.hypot(b.x - a.x, b.y - a.y);

/** Issue the next never-reused `<type>-<n>` ID. */
function issue(counters: Record<string, number>, type: string): string {
  counters[type] = (counters[type] ?? 0) + 1;
  return `${type}-${counters[type]}`;
}

/**
 * A v1 Wall face is a polyline; a v2 face is one straight segment. The first segment keeps the
 * face's ID, every further segment gets a new one. Openings move to the segment holding their centre.
 */
function splitWallFaces(plan: any, counters: Record<string, number>): Map<string, any[]> {
  const segmentsOf = new Map<string, any[]>();
  plan.wallFaces = (plan.wallFaces ?? []).flatMap((face: any) => {
    const points: P[] = face.polyline ?? [];
    const segments = points.slice(1).map((b, i) => ({
      id: i === 0 ? face.id : issue(counters, "wall-face"),
      levelId: face.levelId,
      a: points[i],
      b,
    }));
    segmentsOf.set(face.id, segments);
    return segments;
  });
  for (const opening of plan.openings ?? []) {
    const segments = segmentsOf.get(opening.wallFaceId);
    if (segments === undefined || segments.length < 2) continue;
    const centre = opening.offsetMm + opening.widthMm / 2;
    let start = 0;
    for (const [i, s] of segments.entries()) {
      const end = start + length(s.a, s.b);
      if (centre <= end || i === segments.length - 1) {
        opening.wallFaceId = s.id;
        opening.offsetMm = Math.max(0, Math.round(opening.offsetMm - start));
        break;
      }
      start = end;
    }
  }
  return segmentsOf;
}

/**
 * Every Level gets exactly one Outdoor Space. v1 drew outdoor areas as rooms of room type `outdoor`
 * (the sample's Terrace and Carport); a Level's first one becomes its Outdoor Space, the others merge
 * into it (their devices and boxes move over). A Level without one gets a new Outdoor Space.
 * Rooms get their polygon as an outline with no holes.
 */
function makeOutdoorSpaces(plan: any, counters: Record<string, number>): void {
  const spaces: any[] = plan.spaces ?? [];
  const mergedInto = new Map<string, string>();
  const outdoor: any[] = [];
  for (const level of plan.levels ?? []) {
    const [first, ...rest] = spaces.filter((s) => s.levelId === level.id && s.roomType === "outdoor");
    const id = first?.id ?? issue(counters, "space");
    for (const s of rest) mergedInto.set(s.id, id);
    outdoor.push({ id, levelId: level.id, kind: "outdoor", roomType: "outdoor", name: "Outdoor" });
  }
  const outdoorIds = new Set([...outdoor.map((s) => s.id), ...mergedInto.keys()]);
  plan.spaces = [
    ...spaces
      .filter((s) => !outdoorIds.has(s.id))
      .map((s) => ({ ...s, polygon: { outline: s.polygon, holes: [] } })),
    ...outdoor,
  ];
  for (const item of [...(plan.devices ?? []), ...(plan.boxes ?? [])]) {
    item.spaceId = mergedInto.get(item.spaceId) ?? item.spaceId;
  }
}

export function v1ToV2(v1: any): unknown {
  const plan = structuredClone(v1);
  const counters: Record<string, number> = { ...plan.counters };
  splitWallFaces(plan, counters);
  makeOutdoorSpaces(plan, counters);
  return { ...plan, schemaVersion: 2, counters };
}
