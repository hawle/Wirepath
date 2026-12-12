import { cableWaypoints } from "../waypoints.ts";
import { buildingFootprint } from "../building.ts";
import { deriveId } from "../derived-ids.ts";
import { CRAWL_BELOW_MM, NO_ACCESS_BELOW_MM } from "../headroom.ts";
import { compareIds } from "../ids.ts";
import { levelsByElevation } from "../levels.ts";
import { distanceAlongFace, faceLength, openingPlacement, pointAlongFace } from "../openings.ts";
import { levelRoof } from "../roof.ts";
import type { CableKind, Plan, RoutingWeights, WallZoneMode } from "../schema.ts";

/*
 * The plain routing input (spec "Routing model"): what `route` reads, built from a Plan with no
 * Underlays, Snapshots or catalog. Every value is plain JSON (integer mm, absolute z), so the app
 * can post it to the routing Worker as it is. All the Plan geometry the router needs (room faces,
 * Openings on them, the building outline, Headroom) is worked out here once, so `route` itself
 * only reads integers and never calls `Math.tan` or `Math.hypot`.
 */

export interface P2 {
  x: number;
  y: number;
}
export interface P3 extends P2 {
  z: number;
}

/** An Opening cut into a room face stretch: from / to along the stretch (mm from its `a`), bottom / top absolute. */
export interface RoutingOpening {
  id: string;
  fromMm: number;
  toMm: number;
  bottomMm: number;
  topMm: number;
}

/** A Wall a stretch lies in, over part of it (mm along the stretch), and its other face when it has one. */
export interface RoutingWall {
  id: string;
  thicknessMm: number;
  fromMm: number;
  toMm: number;
  partnerFaceId: string | null;
}

/**
 * A room face: the part of a room's outline edge that lies on a Wall face, the only place Wall
 * zones exist. `a` → `b` follows the room outline; `cornerA` / `cornerB` say whether that end is
 * a corner of the room (vertical zones sit 20 cm beside corners and Opening jambs).
 */
export interface RoutingStretch {
  /** `stretch:<space id>:<n>`, the nth room face along the room outline. */
  id: string;
  roomId: string;
  levelId: string;
  faceId: string;
  a: P2;
  b: P2;
  cornerA: boolean;
  cornerB: boolean;
  wallZoneMode: WallZoneMode;
  openings: RoutingOpening[];
  walls: RoutingWall[];
}

export interface RoutingLevel {
  id: string;
  floorMm: number;
  ceilingMm: number;
  /** The attic cable plane, absolute. Only the top Level has an attic over it. */
  planeMm: number;
  top: boolean;
  faces: { id: string; a: P2; b: P2 }[];
}

export interface RoutingArea {
  id: string;
  kind: "trunk" | "avoid" | "keep-out";
  polygon: P2[];
}

/**
 * Headroom over the attic, as distances from the nearest Eave face (integer mm, rounded once here):
 * closer than `noAccessWithinMm` it is under 0.5 m, closer than `crawlWithinMm` under 1.2 m. A flat
 * roof (or a gable at 0°) has no eaves and one band everywhere.
 */
export type RoutingHeadroom =
  | { kind: "eaves"; eaves: { a: P2; b: P2 }[]; noAccessWithinMm: number; crawlWithinMm: number }
  | { kind: "flat"; band: "none" | "crawl" | "walk" };

export interface RoutingAttic {
  levelId: string;
  planeMm: number;
  /** The building on the top Level (rooms and paired Wall bands): the lattice is clipped to it. */
  footprint: P2[][];
  areas: RoutingArea[];
  headroom: RoutingHeadroom | null;
}

/**
 * A cable end. `stretchId` / `alongMm` place a wall device or a box on a room face. A ceiling
 * device has `mount: "ceiling"`; anything else that is on no room face is `free` (reached
 * straight up through the ceiling, or from where it is when it is in the attic). An outdoor device
 * or box on an outer face is reached from the room side through its Wall (`through`).
 */
export interface RoutingTerminal {
  id: string;
  kind: "device" | "box";
  levelId: string;
  at: P3;
  mount: "ceiling" | "wall" | "free";
  stretchId?: string;
  alongMm?: number;
  /** The room a ceiling device is in; on a Level under another one its Ceiling runs start from this room's faces. */
  roomId?: string;
  /**
   * An outdoor device or box on an outer face: the Wall crossed, through a Drill point, from the
   * room face behind it (`stretchId` / `alongMm`) to the device. `inside` and `outside` are where
   * the cable passes the room face and the outer face.
   */
  through?: { wallId: string; inside: P3; outside: P3 };
  board?: boolean;
}

export interface RoutingWaypoint {
  id: string;
  at: P3;
  end?: "from" | "to";
}

export interface RoutingCable {
  id: string;
  circuitId: string;
  kind: CableKind;
  from: string;
  to: string;
  /** In the order the route passes them. */
  waypoints: RoutingWaypoint[];
}

export interface RoutingInput {
  weights: RoutingWeights;
  /** The project's Wall-zone mode (each stretch carries the mode in force); changing it routes everything again (#188). */
  wallZoneDefault: WallZoneMode;
  levels: RoutingLevel[];
  attic: RoutingAttic | null;
  stretches: RoutingStretch[];
  terminals: RoutingTerminal[];
  cables: RoutingCable[];
}

type Space = Plan["spaces"][number];
type Room = Extract<Space, { kind: "room" | "attic" }>;
type Face = Plan["wallFaces"][number];

/** Whole mm (`+ 0` turns a rounded -0 into 0). */
const round = (p: P2): P2 => ({ x: Math.round(p.x) + 0, y: Math.round(p.y) + 0 });
const byId = <T extends { id: string }>(a: T, b: T) => compareIds(a.id, b.id);
/** A face end this close to a room's outline edge line lies on it. */
const ON_LINE_MM = 10;
/** A box this close (in plan) to a room face sits on it (the Box tool puts one 16 cm out from the face). */
const BOX_ON_FACE_MM = 200;
/** An outdoor box this close (in plan) to an outer face hangs on it. */
const OUTDOOR_BOX_FROM_FACE_MM = 300;

const planLength = (a: P2, b: P2) => Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2);
/** Signed distance of p from the line a→b (left positive), and how far along it from a. */
function lineCoords(p: P2, a: P2, b: P2) {
  const l = planLength(a, b);
  const ux = (b.x - a.x) / l;
  const uy = (b.y - a.y) / l;
  return { along: (p.x - a.x) * ux + (p.y - a.y) * uy, off: -(p.x - a.x) * uy + (p.y - a.y) * ux, length: l };
}

/** The room faces of one room: each outline edge's overlap with each collinear Wall face of its Level. */
function roomStretches(plan: Plan, room: Room, mode: WallZoneMode): RoutingStretch[] {
  const faces = plan.wallFaces.filter((f) => f.levelId === room.levelId);
  const ring = room.polygon.outline;
  const out: RoutingStretch[] = [];
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    const l = planLength(p, q);
    if (l === 0) return;
    for (const face of faces) {
      const ca = lineCoords(face.a, p, q);
      const cb = lineCoords(face.b, p, q);
      if (Math.abs(ca.off) > ON_LINE_MM || Math.abs(cb.off) > ON_LINE_MM) continue;
      const lo = Math.max(0, Math.min(ca.along, cb.along));
      const hi = Math.min(l, Math.max(ca.along, cb.along));
      if (hi - lo < 1) continue;
      const at = (s: number) => round({ x: p.x + ((q.x - p.x) * s) / l, y: p.y + ((q.y - p.y) * s) / l });
      const a = at(lo);
      const b = at(hi);
      const stretch: RoutingStretch = {
        id: deriveId("stretch", room.id, out.length + 1),
        roomId: room.id,
        levelId: room.levelId,
        faceId: face.id,
        a,
        b,
        cornerA: lo <= ON_LINE_MM,
        cornerB: hi >= l - ON_LINE_MM,
        wallZoneMode: mode,
        openings: [],
        walls: [],
      };
      stretch.openings = stretchOpenings(plan, face, stretch);
      stretch.walls = stretchWalls(plan, face, stretch);
      out.push(stretch);
    }
  });
  return out;
}

/** The interval a stretch covers of two plan points dropped onto it, clamped to the stretch. */
function onStretch(stretch: { a: P2; b: P2 }, p: P2, q: P2): [number, number] {
  const l = planLength(stretch.a, stretch.b);
  const s = lineCoords(p, stretch.a, stretch.b).along;
  const t = lineCoords(q, stretch.a, stretch.b).along;
  return [Math.max(0, Math.min(s, t)), Math.min(l, Math.max(s, t))];
}

function stretchOpenings(plan: Plan, face: Face, stretch: RoutingStretch): RoutingOpening[] {
  const level = plan.levels.find((l) => l.id === face.levelId)!;
  const out: RoutingOpening[] = [];
  for (const opening of [...plan.openings].sort(byId)) {
    const placement = openingPlacement(plan, opening);
    if (placement === null) continue;
    const cut =
      opening.wallFaceId === face.id
        ? placement.own
        : placement.partner?.faceId === face.id
          ? placement.partner
          : null;
    if (cut === null) continue;
    const [fromMm, toMm] = onStretch(stretch, cut.start, cut.end);
    if (toMm - fromMm < 1) continue;
    out.push({
      id: opening.id,
      fromMm: Math.round(fromMm),
      toMm: Math.round(toMm),
      bottomMm: level.elevationMm + opening.sillMm,
      topMm: level.elevationMm + opening.sillMm + opening.heightMm,
    });
  }
  return out;
}

function stretchWalls(plan: Plan, face: Face, stretch: RoutingStretch): RoutingWall[] {
  const out: RoutingWall[] = [];
  for (const wall of [...plan.walls].sort(byId)) {
    const i = wall.faceIds.indexOf(face.id);
    if (i < 0) continue;
    const span = wall.spans[i]!;
    const [fromMm, toMm] = onStretch(
      stretch,
      pointAlongFace(face, span.fromMm),
      pointAlongFace(face, span.toMm),
    );
    if (toMm - fromMm < 1) continue;
    out.push({
      id: wall.id,
      thicknessMm: wall.thicknessMm,
      fromMm: Math.round(fromMm),
      toMm: Math.round(toMm),
      partnerFaceId: wall.faceIds.length === 2 ? wall.faceIds[1 - i]! : null,
    });
  }
  return out;
}

/** Where along a stretch a plan point falls, when it lies on it (within `tolerance` mm). */
function placeOn(stretch: RoutingStretch, p: P2, tolerance: number): number | null {
  const c = lineCoords(p, stretch.a, stretch.b);
  if (Math.abs(c.off) > tolerance || c.along < -tolerance || c.along > c.length + tolerance) return null;
  return Math.round(Math.max(0, Math.min(c.length, c.along)));
}

/** The nearest stretch (of the given ones) a plan point lies on. */
function nearestStretch(stretches: RoutingStretch[], p: P2, tolerance: number) {
  let best: { stretch: RoutingStretch; alongMm: number; off: number } | null = null;
  for (const stretch of stretches) {
    const alongMm = placeOn(stretch, p, tolerance);
    if (alongMm === null) continue;
    const off = Math.abs(lineCoords(p, stretch.a, stretch.b).off);
    if (best === null || off < best.off) best = { stretch, alongMm, off };
  }
  return best;
}

function headroomOf(plan: Plan, level: Plan["levels"][number]): RoutingHeadroom | null {
  const roof = levelRoof(plan, level.id);
  if (roof === null) return null;
  const bandOf = (h: number) => (h < NO_ACCESS_BELOW_MM ? "none" : h < CRAWL_BELOW_MM ? "crawl" : "walk");
  const tan = roof.kind === "gable" ? Math.tan((roof.pitchDegrees * Math.PI) / 180) : 0;
  if (roof.kind === "flat" || tan <= 0) return { kind: "flat", band: bandOf(roof.kneeWallMm) };
  const ids = new Set(roof.eaveWallFaceIds);
  const eaves = plan.wallFaces
    .filter((f) => f.levelId === level.id && ids.has(f.id))
    .sort(byId)
    .map((f) => ({ a: round(f.a), b: round(f.b) }));
  if (eaves.length === 0) return null;
  const within = (h: number) => Math.max(0, Math.round((h - roof.kneeWallMm) / tan));
  return {
    kind: "eaves",
    eaves,
    noAccessWithinMm: within(NO_ACCESS_BELOW_MM),
    crawlWithinMm: within(CRAWL_BELOW_MM),
  };
}

const inputs = new WeakMap<Plan, RoutingInput>();

/**
 * `buildRoutingInput(plan)`, built once per Plan value and shared (the routing run, the BOM's
 * Segments and Drill points read the same one): treat it as read-only.
 */
export function routingInputOf(plan: Plan): RoutingInput {
  let input = inputs.get(plan);
  if (input === undefined) inputs.set(plan, (input = buildRoutingInput(plan)));
  return input;
}

/**
 * The routing input for a Plan: Levels, the attic over the top Level, every room face, the cable
 * ends and the Cables, all sorted by id. Pure; the same Plan gives the same input, whatever order
 * its arrays are in.
 */
export function buildRoutingInput(plan: Plan): RoutingInput {
  const ordered = levelsByElevation(plan);
  const topLevel = ordered[ordered.length - 1];
  const levels: RoutingLevel[] = [...plan.levels].sort(byId).map((l) => ({
    id: l.id,
    floorMm: l.elevationMm,
    ceilingMm: l.elevationMm + l.ceilingHeightMm,
    planeMm: l.elevationMm + l.atticCablePlaneMm,
    top: l.id === topLevel?.id,
    faces: plan.wallFaces
      .filter((f) => f.levelId === l.id)
      .sort(byId)
      .map((f) => ({ id: f.id, a: round(f.a), b: round(f.b) })),
  }));

  const rooms = plan.spaces.filter((s): s is Room => s.kind !== "outdoor").sort(byId);
  const stretches = rooms.flatMap((room) =>
    roomStretches(plan, room, room.wallZoneMode ?? plan.preferences.wallZoneDefault),
  );

  const attic: RoutingAttic | null =
    topLevel === undefined
      ? null
      : {
          levelId: topLevel.id,
          planeMm: topLevel.elevationMm + topLevel.atticCablePlaneMm,
          footprint: buildingFootprint(plan, topLevel.id).map((ring) => ring.map(round)),
          areas: plan.atticAreas
            .filter((a) => a.levelId === topLevel.id)
            .sort(byId)
            .map((a) => ({ id: a.id, kind: a.kind, polygon: a.polygon.map(round) })),
          headroom: headroomOf(plan, topLevel),
        };

  const boardTypes = new Set(plan.catalog.deviceTypes.filter((d) => d.kind === "board").map((d) => d.id));
  const used = new Set(plan.cables.flatMap((c) => [c.from, c.to]));
  const terminals: RoutingTerminal[] = [];
  for (const device of [...plan.devices].sort(byId)) {
    if (!used.has(device.id)) continue;
    const terminal = deviceTerminal(plan, device, stretches, boardTypes.has(device.type));
    if (terminal !== null) terminals.push(terminal);
  }
  for (const box of [...plan.boxes].sort(byId)) {
    const space = plan.spaces.find((s) => s.id === box.spaceId);
    const level = plan.levels.find((l) => l.id === space?.levelId);
    if (level === undefined) continue;
    const at = { x: box.position.x, y: box.position.y, z: box.position.z };
    const ceilingMm = level.elevationMm + level.ceilingHeightMm;
    const base = { id: box.id, kind: "box" as const, levelId: level.id, at };
    if (space?.kind === "outdoor") {
      // Beside no exterior Wall with a room behind it, an outdoor box cannot be reached (No route found).
      const place = outdoorBoxPlace(plan, level.id, at, stretches);
      if (place !== null) terminals.push({ ...base, ...place });
      continue;
    }
    const own = stretches.filter((s) => s.roomId === box.spaceId);
    const hit = at.z <= ceilingMm ? nearestStretch(own, at, BOX_ON_FACE_MM) : null;
    terminals.push(
      hit === null
        ? { ...base, mount: "free" }
        : { ...base, mount: "wall", stretchId: hit.stretch.id, alongMm: hit.alongMm },
    );
  }

  const cables: RoutingCable[] = [...plan.cables].sort(byId).map((c) => {
    return {
      id: c.id,
      circuitId: c.circuitId,
      kind: c.kind,
      from: c.from,
      to: c.to,
      // The order the cable's Route lists them in, then any others by id.
      waypoints: cableWaypoints(plan, c.id).map((w) => ({
        id: w.id,
        at: { ...w.position },
        ...(w.end === undefined ? {} : { end: w.end }),
      })),
    };
  });

  return {
    weights: structuredClone(plan.preferences.routingWeights),
    wallZoneDefault: plan.preferences.wallZoneDefault,
    levels,
    attic,
    stretches,
    terminals,
    cables,
  };
}

function deviceTerminal(
  plan: Plan,
  device: Plan["devices"][number],
  stretches: RoutingStretch[],
  board: boolean,
): RoutingTerminal | null {
  const extra = board ? { board: true } : {};
  if (device.mount === "ceiling") {
    const levelId = plan.spaces.find((s) => s.id === device.spaceId)?.levelId;
    const level = plan.levels.find((l) => l.id === levelId);
    if (level === undefined) return null;
    const at = { ...round(device.position), z: level.elevationMm + level.ceilingHeightMm };
    const room = stretches.some((s) => s.roomId === device.spaceId) ? { roomId: device.spaceId } : {};
    return { id: device.id, kind: "device", levelId: level.id, at, mount: "ceiling", ...room, ...extra };
  }
  const face = plan.wallFaces.find((f) => f.id === device.wallFaceId);
  const level = plan.levels.find((l) => l.id === face?.levelId);
  if (face === undefined || level === undefined) return null;
  const at = { ...round(pointAlongFace(face, device.offsetMm)), z: level.elevationMm + device.heightMm };
  const base = { id: device.id, kind: "device" as const, levelId: level.id, at, ...extra };
  const onFace = stretches.filter(
    (s) => s.faceId === face.id && (s.roomId === device.spaceId || device.mount !== "wall"),
  );
  const own = nearestStretch(onFace, at, ON_LINE_MM);
  if (own !== null) return { ...base, mount: "wall", stretchId: own.stretch.id, alongMm: own.alongMm };
  // An outer face carries no Wall zones: reach the device from the room face behind its Wall.
  return { ...base, ...(behindWall(plan, face, device.offsetMm, at, stretches) ?? { mount: "free" }) };
}

/** Where an outdoor device or box is reached: the room face behind it, and the Wall crossed. */
type ThroughWall = Pick<RoutingTerminal, "mount" | "stretchId" | "alongMm" | "through">;

/**
 * How an outdoor device or box at `at`, `offsetMm` along an outer face, is reached: from the room
 * face straight behind it on the other face of its Wall, through that Wall. Null when no room
 * face is behind it.
 */
function behindWall(
  plan: Plan,
  face: Face,
  offsetMm: number,
  at: P3,
  stretches: RoutingStretch[],
): ThroughWall | null {
  for (const wall of [...plan.walls].sort(byId)) {
    const i = wall.faceIds.indexOf(face.id);
    if (i < 0 || wall.faceIds.length !== 2) continue;
    const span = wall.spans[i]!;
    if (offsetMm < span.fromMm || offsetMm > span.toMm) continue;
    const partner = plan.wallFaces.find((f) => f.id === wall.faceIds[1 - i]);
    if (partner === undefined) continue;
    const behind = round(
      pointAlongFace(partner, Math.max(0, Math.min(faceLength(partner), distanceAlongFace(partner, at)))),
    );
    const hit = nearestStretch(
      stretches.filter((s) => s.faceId === partner.id),
      behind,
      ON_LINE_MM,
    );
    if (hit === null) continue;
    const outside = round(pointAlongFace(face, offsetMm));
    return {
      mount: "wall",
      stretchId: hit.stretch.id,
      alongMm: hit.alongMm,
      through: {
        wallId: wall.id,
        inside: { ...behind, z: at.z },
        outside: { ...outside, z: at.z },
      },
    };
  }
  return null;
}

/**
 * An outdoor box beside an exterior Wall (the Box tool puts it 16 cm out from the outer face):
 * reached through the Wall from the room face behind it. Null when it is beside no outer face.
 */
function outdoorBoxPlace(
  plan: Plan,
  levelId: string,
  at: P3,
  stretches: RoutingStretch[],
): ThroughWall | null {
  let best: { face: Face; offsetMm: number; off: number } | null = null;
  for (const face of plan.wallFaces.filter((f) => f.levelId === levelId).sort(byId)) {
    const c = lineCoords(at, face.a, face.b);
    if (c.along < 0 || c.along > c.length || Math.abs(c.off) > OUTDOOR_BOX_FROM_FACE_MM) continue;
    if (best === null || Math.abs(c.off) < best.off) best = { face, offsetMm: c.along, off: Math.abs(c.off) };
  }
  return best === null ? null : behindWall(plan, best.face, best.offsetMm, at, stretches);
}
