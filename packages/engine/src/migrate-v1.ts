/*
 * Schema v1 (Milestone 1) to v2 (the 2D editor), on raw JSON. The input is not validated yet:
 * what this step cannot make sense of it leaves alone, for v2 validation to report.
 */

/*
 * The v2 catalog values this step adds. Copied here rather than read from defaults.ts, so the
 * migration keeps giving the same result when the built-in catalog changes later.
 */
const ALL_MOUNTS = ["wall", "ceiling", "exterior-wall"];
/** Built-in device type ID: allowed mounts and default wall height. */
const V2_MOUNTS: Record<string, [string[], number | undefined]> = {
  board: [["wall"], 1400],
  "light-ceiling": [["ceiling"], undefined],
  "light-wall": [["wall", "exterior-wall"], 2000],
  socket: [["wall", "exterior-wall"], 300],
  switch: [["wall"], 1050],
  cooktop: [["wall"], 800],
  oven: [["wall"], 600],
  dishwasher: [["wall"], 300],
  "washing-machine": [["wall"], 500],
};
/** Default wall height of a user-added device type, by kind. */
const V2_KIND_WALL_HEIGHT: Record<string, number> = {
  board: 1400,
  light: 2000,
  socket: 300,
  switch: 1050,
  appliance: 800,
};

const hinged = (id: string, name: string, kind: string, widthMm: number, heightMm: number, sillMm: number) => ({
  id,
  name,
  kind,
  widthMm,
  heightMm,
  sillMm,
  hinge: "left",
  swing: "face",
});
/** The built-in Opening types of schema v2. */
const V2_OPENING_TYPES: Record<string, any>[] = [
  hinged("door-90", "Door 90", "door", 900, 2100, 0),
  hinged("door-80", "Door 80", "door", 800, 2100, 0),
  { id: "passage", name: "Passage", kind: "door", widthMm: 900, heightMm: 2100, sillMm: 0, hinge: "none" },
  hinged("window-120", "Window 120", "window", 1200, 1200, 900),
  hinged("window-60", "Window 60", "window", 600, 1200, 900),
  hinged("patio-door", "Patio door", "window", 900, 2100, 0),
  {
    id: "fixed-glazing",
    name: "Fixed glazing",
    kind: "window",
    widthMm: 1200,
    heightMm: 1200,
    sillMm: 900,
    hinge: "none",
  },
];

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
function makeOutdoorSpaces(plan: any, counters: Record<string, number>): Map<string, string> {
  const spaces: any[] = plan.spaces ?? [];
  const mergedInto = new Map<string, string>();
  const outdoor: any[] = [];
  const outdoorOf = new Map<string, string>();
  for (const level of plan.levels ?? []) {
    const [first, ...rest] = spaces.filter((s) => s.levelId === level.id && s.roomType === "outdoor");
    const id = first?.id ?? issue(counters, "space");
    for (const s of rest) mergedInto.set(s.id, id);
    outdoor.push({ id, levelId: level.id, kind: "outdoor", roomType: "outdoor", name: "Outdoor" });
    outdoorOf.set(level.id, id);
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
  return outdoorOf;
}

/** The point of segment a–b nearest to p: its distance from p and from a. */
function project(p: P, a: P, b: P): { distance: number; along: number } {
  const len = length(a, b);
  const t = len === 0 ? 0 : ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (len * len);
  const along = Math.min(len, Math.max(0, t * len));
  const at = { x: a.x + ((b.x - a.x) * along) / (len || 1), y: a.y + ((b.y - a.y) * along) / (len || 1) };
  return { distance: length(p, at), along };
}

/**
 * v1 devices stood at an absolute 3D position. A wall or exterior-wall device now hangs on the
 * nearest Wall face of its Level, at an offset along it and a height above the Level's floor; an
 * exterior-wall device belongs to its Level's Outdoor Space. A ceiling device keeps its plan
 * position only: it always sits at the Level's ceiling.
 */
function attachDevices(plan: any, levelOfSpace: Map<string, any>, outdoorOf: Map<string, string>): void {
  plan.devices = (plan.devices ?? []).map((device: any) => {
    const { position, ...rest } = device;
    const level = levelOfSpace.get(device.spaceId);
    if (position === undefined || level === undefined) return device;
    if (device.mount === "ceiling") return { ...rest, position: { x: position.x, y: position.y } };
    const nearest = plan.wallFaces
      .filter((f: any) => f.levelId === level.id)
      .map((f: any) => ({ face: f, ...project(position, f.a, f.b) }))
      .reduce((best: any, c: any) => (best === undefined || c.distance < best.distance ? c : best), undefined);
    if (nearest === undefined) return device;
    return {
      ...rest,
      spaceId: device.mount === "exterior-wall" ? (outdoorOf.get(level.id) ?? device.spaceId) : device.spaceId,
      wallFaceId: nearest.face.id,
      offsetMm: Math.round(nearest.along),
      heightMm: position.z - level.elevationMm,
    };
  });
}

/**
 * Device types gain the mounts they allow and a default wall height. A type the built-in catalog
 * also has takes its values; a type the user added allows every mount, with the wall height of the
 * built-in types of its kind.
 */
function addDeviceTypeMounts(catalog: any): void {
  catalog.deviceTypes = catalog.deviceTypes.map((type: any) => {
    if (type.mounts !== undefined) return type;
    const [mounts, wallHeightMm] = V2_MOUNTS[type.id] ?? [ALL_MOUNTS, V2_KIND_WALL_HEIGHT[type.kind]];
    return wallHeightMm === undefined ? { ...type, mounts } : { ...type, mounts, wallHeightMm };
  });
}

/**
 * The catalog gains the Opening types. Each Opening gets the first hinged type of its kind and
 * width (else the first hinged type of its kind) and that type's hinge and swing; it keeps its own
 * sizes, which now override the type's.
 */
function addOpeningTypes(plan: any): void {
  if (plan.catalog !== undefined && plan.catalog.openingTypes === undefined) {
    plan.catalog.openingTypes = structuredClone(V2_OPENING_TYPES);
  }
  const candidates = V2_OPENING_TYPES.filter((t) => t.hinge !== "none");
  plan.openings = (plan.openings ?? []).map((o: any) => {
    const type =
      candidates.find((t) => t.kind === o.kind && t.widthMm === o.widthMm) ??
      candidates.find((t) => t.kind === o.kind);
    if (type === undefined) return o;
    const { wallFaceId, ...rest } = o;
    return { id: o.id, wallFaceId, type: type.id, ...rest, hinge: type.hinge, swing: type.swing };
  });
}

/**
 * A v2 Wall stores its stretch along each face. A one-face Wall spans its whole face; a two-face
 * Wall spans, on each face, the part the other face overlaps. A Wall on a polyline face that was
 * split cannot say which segment it meant, so it is dropped (Walls are re-paired by the next edit
 * of their faces).
 */
function addWallSpans(plan: any, segmentsOf: Map<string, any[]>): void {
  const faces = new Map<string, any>(plan.wallFaces.map((f: any) => [f.id, f]));
  plan.walls = (plan.walls ?? []).flatMap((wall: any) => {
    const ids: string[] = wall.faceIds ?? [];
    if (ids.some((id) => (segmentsOf.get(id)?.length ?? 1) !== 1 || !faces.has(id))) return [];
    const [first, second] = ids.map((id) => faces.get(id));
    const spanOn = (face: any, other: any) => {
      if (other === undefined) return { fromMm: 0, toMm: Math.round(length(face.a, face.b)) };
      const [from, to] = [other.a, other.b].map((p) => project(p, face.a, face.b).along).sort((x, y) => x - y);
      return { fromMm: Math.round(from!), toMm: Math.round(to!) };
    };
    const spans = second === undefined ? [spanOn(first, undefined)] : [spanOn(first, second), spanOn(second, first)];
    const { faceIds, ...rest } = wall;
    return [{ id: wall.id, faceIds, spans, ...rest }];
  });
}

/** The Knee wall height a v1 roof gets; v1 had none. */
const V2_KNEE_WALL_MM = 300;

/**
 * A v1 roof was one gable whose ridge ran along the x or y axis. Its eaves are the Level's
 * outermost Wall faces running along the ridge: those at the smallest and the largest coordinate
 * across it. A flat roof has no Eave faces. A missing attic cable plane goes 250 mm above the ceiling.
 */
function convertLevels(plan: any): void {
  plan.levels = (plan.levels ?? []).map((level: any) => {
    const atticCablePlaneMm = level.atticCablePlaneMm ?? level.ceilingHeightMm + 250;
    if (level.roof === undefined) return { ...level, atticCablePlaneMm };
    const { ridgeAxis, ridgeOffsetMm: _offset, ...roof } = level.roof;
    const across = ridgeAxis === "y" ? "x" : "y";
    const faces: any[] = plan.wallFaces.filter((f: any) => f.levelId === level.id);
    const coords = faces.flatMap((f) => [f.a[across], f.b[across]]);
    const edges = [Math.min(...coords), Math.max(...coords)];
    const eaveWallFaceIds =
      roof.kind === "flat"
        ? []
        : faces
            .filter((f) => f.a[across] === f.b[across] && edges.includes(f.a[across]))
            .map((f) => f.id);
    return { ...level, roof: { ...roof, kneeWallMm: V2_KNEE_WALL_MM, eaveWallFaceIds }, atticCablePlaneMm };
  });
}

/**
 * v1 had one Underlay for the whole plan, and calibration point A was the plan origin. It moves
 * onto the lowest Level (dropped when there is no Level), placed so point A stays at the origin.
 */
function moveUnderlay(plan: any): void {
  const underlay = plan.underlay;
  delete plan.underlay;
  plan.underlays = [];
  const lowest = [...(plan.levels ?? [])].sort((a: any, b: any) => a.elevationMm - b.elevationMm)[0];
  if (underlay == null || lowest === undefined) return;
  const { file, calibration, opacity } = underlay;
  const { pointA, pointB, realLengthMm } = calibration;
  const mmPerPx = realLengthMm / length(pointA, pointB);
  const offset = { x: Math.round(-pointA.x * mmPerPx) || 0, y: Math.round(-pointA.y * mmPerPx) || 0 };
  plan.underlays.push({ levelId: lowest.id, file, calibration, offset, opacity });
}

export function v1ToV2(v1: any): unknown {
  const plan = structuredClone(v1);
  const counters: Record<string, number> = { ...plan.counters };
  const levelOfSpace = new Map<string, any>(
    (plan.spaces ?? []).map((s: any) => [s.id, plan.levels?.find((l: any) => l.id === s.levelId)]),
  );
  const segmentsOf = splitWallFaces(plan, counters);
  addWallSpans(plan, segmentsOf);
  const outdoorOf = makeOutdoorSpaces(plan, counters);
  attachDevices(plan, levelOfSpace, outdoorOf);
  if (Array.isArray(plan.catalog?.deviceTypes)) addDeviceTypeMounts(plan.catalog);
  addOpeningTypes(plan);
  convertLevels(plan);
  moveUnderlay(plan);
  plan.preferences = { ...plan.preferences, lengthUnit: "mm" };
  return { ...plan, schemaVersion: 2, counters };
}
