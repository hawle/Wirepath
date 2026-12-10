import { cableId, roomJunctionBoxId } from "./derived-ids.ts";
import { compareIds } from "./ids.ts";
import { distanceAlongFace, faceLength, pointAlongFace } from "./openings.ts";
import { cablesForRoles, endsKey, rolesByEnds } from "./cable-cores.ts";
import type { CableKind, Plan } from "./schema.ts";
import type { CircuitSummary } from "./topology.ts";

/*
 * Room junction boxes, the wiring order and the Cables (Milestone 4, spec "Wiring model" and
 * "Room junction boxes"). `proposeWiring` reads a Plan whose Circuits are already proposed and
 * returns its boxes and Cables, by kind and endpoints only; topology.ts writes them.
 *
 * - Boxes: one per room and cross-section (one per room when mixing is allowed), 300 mm below the
 *   ceiling above the room's widest door, on the room's side (a tie goes nearer the board); with no
 *   door, above the middle of the longest Wall face. A proposed box is locked, so it stays where it
 *   was first proposed; an unlocked one follows the proposal. A box the user placed (`box-<n>`)
 *   takes the devices of its Space and cross-section. Outdoor devices hang off the box of the room
 *   behind their Wall.
 * - Order: straight-line nearest-neighbour from the board (Feeder, then Hub links). Socket chains
 *   run around the room's Wall faces from the box; each Switched output's lights are one Light
 *   chain, nearest-neighbour from the box; every switch gets a switch cable from its box. A locked
 *   order is kept: its boxes and chains first, anything new after them.
 */

type Device = Plan["devices"][number];
type Box = Plan["boxes"][number];
type Cable = Plan["cables"][number];
type Space = Plan["spaces"][number];
type Room = Extract<Space, { kind: "room" | "attic" }>;
type P3 = { x: number; y: number; z: number };
type P2 = { x: number; y: number };

/** How far below the ceiling a proposed Room junction box sits. */
export const BOX_BELOW_CEILING_MM = 300;
/** A room's boxes (one per cross-section) sit this far apart along their face. */
const BOX_SPACING_MM = 200;
/** A point this close to a room's outline is on it. */
const ON_OUTLINE_MM = 10;

/** The boxes and Cables the tool proposes for a Plan. */
export interface Wiring {
  readonly boxes: Box[];
  readonly cables: Cable[];
}

const isRoom = (s: Space | undefined): s is Room => s !== undefined && s.kind !== "outdoor";
const dist = (a: P3, b: P3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const planDistance = (a: P2, b: P2) => Math.hypot(a.x - b.x, a.y - b.y);

/** Where a device is in 3D (absolute z), and on which Level. */
function devicePoint(plan: Plan, device: Device): { at: P3; levelId: string } | undefined {
  if (device.mount === "ceiling") {
    const levelId = plan.spaces.find((s) => s.id === device.spaceId)?.levelId;
    const level = plan.levels.find((l) => l.id === levelId);
    if (level === undefined) return undefined;
    return { at: { ...device.position, z: level.elevationMm + level.ceilingHeightMm }, levelId: level.id };
  }
  const face = plan.wallFaces.find((f) => f.id === device.wallFaceId);
  const level = plan.levels.find((l) => l.id === face?.levelId);
  if (face === undefined || level === undefined) return undefined;
  const p = pointAlongFace(face, device.offsetMm);
  return { at: { x: p.x, y: p.y, z: level.elevationMm + device.heightMm }, levelId: level.id };
}

/** The closest point of segment a–b to p, and how far along it (mm from a). */
function project(p: P2, a: P2, b: P2): { point: P2; along: number; distance: number } {
  const length = planDistance(a, b);
  const t =
    length === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / length ** 2));
  const point = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  return { point, along: t * length, distance: planDistance(p, point) };
}

const edgesOf = (room: Room) => {
  const ring = room.polygon.outline;
  return ring.map((a, i) => ({ a, b: ring[(i + 1) % ring.length]! }));
};

/** Distance from p to a room's outline. */
const outlineDistance = (room: Room, p: P2) =>
  Math.min(...edgesOf(room).map(({ a, b }) => project(p, a, b).distance));

/** Where p falls along a room's outline (mm from its first corner), and the outline's length. */
function alongOutline(room: Room, p: P2): { s: number; perimeter: number } {
  let s = 0;
  let best = { distance: Infinity, s: 0 };
  for (const { a, b } of edgesOf(room)) {
    const hit = project(p, a, b);
    if (hit.distance < best.distance) best = { distance: hit.distance, s: s + hit.along };
    s += planDistance(a, b);
  }
  return { s: best.s, perimeter: s };
}

/** The point across the Wall from `offsetMm` along a face: on the partner face of each two-face Wall there. */
function behind(plan: Plan, faceId: string, offsetMm: number): { at: P2; face: Plan["wallFaces"][number] }[] {
  const face = plan.wallFaces.find((f) => f.id === faceId);
  if (face === undefined) return [];
  const here = pointAlongFace(face, offsetMm);
  return plan.walls.flatMap((wall) => {
    const i = wall.faceIds.indexOf(faceId);
    if (i < 0 || wall.faceIds.length !== 2) return [];
    const span = wall.spans[i]!;
    if (offsetMm < span.fromMm || offsetMm > span.toMm) return [];
    const partner = plan.wallFaces.find((f) => f.id === wall.faceIds[1 - i]);
    return partner === undefined
      ? []
      : [{ at: pointAlongFace(partner, distanceAlongFace(partner, here)), face: partner }];
  });
}

/**
 * The room a device's box is in: its own room, or for an outdoor device the room behind its Wall
 * (on the other face of an exterior-wall device's Wall; else, and for an outdoor ceiling device,
 * the room whose outline is nearest).
 */
function roomFor(plan: Plan, device: Device, at: P2, levelId: string): Room | undefined {
  const own = plan.spaces.find((s) => s.id === device.spaceId);
  if (isRoom(own)) return own;
  const rooms = plan.spaces.filter((s): s is Room => isRoom(s) && s.levelId === levelId);
  if (device.mount !== "ceiling") {
    for (const { at: inside } of behind(plan, device.wallFaceId, device.offsetMm)) {
      const room = rooms.find((r) => outlineDistance(r, inside) <= ON_OUTLINE_MM);
      if (room !== undefined) return room;
    }
  }
  let best: { room: Room; d: number } | undefined;
  for (const s of rooms) {
    const d = outlineDistance(s, at);
    if (best === undefined || d < best.d) best = { room: s, d };
  }
  return best?.room;
}

/** A spot on a room's outline a box may go above, with the direction of the face it is on. */
interface Spot {
  at: P2;
  dir: P2;
}

/**
 * The spot of a room's proposed box: the middle of its widest door (on the room's side of the
 * Wall), else the middle of its longest Wall face; a tie goes nearer the board.
 */
function boxSpot(plan: Plan, room: Room, board: P2 | undefined): Spot | undefined {
  const onOutline = (p: P2) => outlineDistance(room, p) <= ON_OUTLINE_MM;
  const unit = (a: P2, b: P2): P2 => {
    const l = planDistance(a, b) || 1;
    return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
  };
  const nearer = (p: P2, q: P2) =>
    board === undefined ? 0 : planDistance(p, board) - planDistance(q, board);

  const doors: (Spot & { width: number; id: string })[] = [];
  for (const opening of plan.openings) {
    if (opening.kind !== "door") continue;
    const face = plan.wallFaces.find((f) => f.id === opening.wallFaceId);
    if (face === undefined || face.levelId !== room.levelId) continue;
    const centreMm = opening.offsetMm + opening.widthMm / 2;
    const centre = pointAlongFace(face, centreMm);
    // The door's own face, and the partner face of its Wall: the door's other side.
    const sides = [
      { at: centre, dir: unit(face.a, face.b) },
      ...behind(plan, face.id, centreMm).map(({ at, face: partner }) => ({
        at,
        dir: unit(partner.a, partner.b),
      })),
    ];
    const side = sides.find((s) => onOutline(s.at));
    if (side !== undefined) doors.push({ ...side, width: opening.widthMm, id: opening.id });
  }
  if (doors.length > 0) {
    doors.sort((p, q) => q.width - p.width || nearer(p.at, q.at) || compareIds(p.id, q.id));
    return doors[0];
  }

  // No door: the longest stretch of the outline that lies on a Wall face (not a Room divider).
  const faces = plan.wallFaces.filter((f) => f.levelId === room.levelId);
  const onFace = (p: P2) => faces.some((f) => project(p, f.a, f.b).distance <= ON_OUTLINE_MM);
  const stretches = edgesOf(room)
    .filter(({ a, b }) => onFace(a) && onFace(b) && onFace({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }))
    .map(({ a, b }, i) => ({
      at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      dir: unit(a, b),
      length: planDistance(a, b),
      i,
    }));
  stretches.sort((p, q) => q.length - p.length || nearer(p.at, q.at) || p.i - q.i);
  return stretches[0];
}

/** Visit `items` from `start`, always going to the nearest one next (a tie by id). */
function nearestNeighbour<T extends { id: string }>(start: P3, items: readonly T[], at: (t: T) => P3): T[] {
  const left = [...items].sort((a, b) => compareIds(a.id, b.id));
  const out: T[] = [];
  let from = start;
  while (left.length > 0) {
    let best = 0;
    for (let i = 1; i < left.length; i++)
      if (dist(from, at(left[i]!)) < dist(from, at(left[best]!))) best = i;
    const [next] = left.splice(best, 1);
    out.push(next!);
    from = at(next!);
  }
  return out;
}

/**
 * Devices in the order a chain from the box visits them going round the room's outline: one way
 * round, the way whose farthest device is nearer, so the longest stretch of outline is the one left
 * unwired (a tie: the outline's own way).
 */
function aroundTheWalls<T extends { id: string }>(
  room: Room,
  box: P2,
  items: readonly T[],
  at: (t: T) => P2,
): T[] {
  const { s: s0, perimeter } = alongOutline(room, box);
  const offsets = items.map((item) => {
    const { s } = alongOutline(room, at(item));
    const forward = (((s - s0) % perimeter) + perimeter) % perimeter;
    return { item, forward, backward: forward === 0 ? 0 : perimeter - forward };
  });
  const reach = (key: "forward" | "backward") => Math.max(0, ...offsets.map((o) => o[key]));
  const key = reach("backward") < reach("forward") ? "backward" : "forward";
  return offsets.sort((p, q) => p[key] - q[key] || compareIds(p.item.id, q.item.id)).map((o) => o.item);
}

/**
 * The box a device of a Circuit joins: a box the user placed in its Space (or in the room behind an
 * outdoor device), else the room's proposed box, with the room it must be proposed in.
 */
function boxFor(
  plan: Plan,
  device: Device,
  where: { at: P3; levelId: string },
  cs: number | null,
  userBox: (spaceId: string, cs: number | null) => Box | undefined,
): { boxId: string; room?: Room } | undefined {
  const own = userBox(device.spaceId, cs);
  if (own !== undefined) return { boxId: own.id };
  const room = roomFor(plan, device, where.at, where.levelId);
  if (room === undefined) return undefined;
  const placed = userBox(room.id, cs);
  return placed !== undefined ? { boxId: placed.id } : { boxId: roomJunctionBoxId(room.id, cs), room };
}

export const sameJson = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * The Plan's boxes and Cables, from its (already proposed) Circuits. Boxes other than proposed
 * Room junction boxes are kept as they are; an object that did not change is the Plan's own.
 */
export function proposeWiring(
  plan: Plan,
  summaryOf: (circuitId: string) => CircuitSummary | undefined,
): Wiring {
  const types = new Map(plan.catalog.deviceTypes.map((t) => [t.id, t]));
  const kindOf = (d: Device) => types.get(d.type)?.kind;
  const devices = new Map(plan.devices.map((d) => [d.id, d]));
  const spaces = new Map(plan.spaces.map((s) => [s.id, s]));
  const noMixing = plan.preferences.noMixingCrossSections;
  const { board, boardAt } = mainBoard(plan, kindOf);
  const userBox = userBoxLookup(plan);

  // Which box each device of each Circuit joins, and the proposed boxes that needs.
  const needed = new Map<string, { room: Room; cs: number | null }>();
  const points = new Map<string, P3>();
  interface Feed {
    circuitId: string;
    summary: CircuitSummary;
    perBox: Map<string, Device[]>;
  }
  const feeds: Feed[] = [];
  const direct: { circuitId: string; device: Device }[] = [];
  for (const circuit of plan.circuits) {
    const summary = summaryOf(circuit.id);
    if (summary === undefined) continue;
    const on = circuit.deviceIds.flatMap((id) => {
      const d = devices.get(id);
      return d === undefined || kindOf(d) === undefined || kindOf(d) === "board" ? [] : [d];
    });
    if (summary.feeds === "direct") {
      for (const device of on) direct.push({ circuitId: circuit.id, device });
      continue;
    }
    const cs = noMixing ? summary.crossSectionMm2 : null;
    const perBox = new Map<string, Device[]>();
    for (const device of on) {
      const where = devicePoint(plan, device);
      if (where === undefined) continue;
      points.set(device.id, where.at);
      const at = boxFor(plan, device, where, cs, userBox);
      if (at === undefined) continue;
      if (at.room !== undefined) needed.set(at.boxId, { room: at.room, cs });
      perBox.set(at.boxId, [...(perBox.get(at.boxId) ?? []), device]);
    }
    feeds.push({ circuitId: circuit.id, summary, perBox });
  }

  // The proposed boxes: a kept locked box stays put; the others go to the room's spot.
  const proposed: Box[] = [];
  const byRoom = new Map<string, { id: string; cs: number | null }[]>();
  for (const [id, { room, cs }] of needed) byRoom.set(room.id, [...(byRoom.get(room.id) ?? []), { id, cs }]);
  for (const [roomId, list] of byRoom) {
    const room = spaces.get(roomId) as Room;
    const level = plan.levels.find((l) => l.id === room.levelId);
    const spot = level === undefined ? undefined : boxSpot(plan, room, boardAt);
    // A room's second box (a second cross-section) goes beside the first, along the face: in the
    // first slot no kept (locked) box of the room holds.
    const lockedHere = (id: string) => plan.boxes.find((b) => b.id === id && b.locked === true);
    const taken = new Set(
      list.flatMap(({ id }) => {
        const b = lockedHere(id);
        return b === undefined ? [] : [`${b.position.x},${b.position.y}`];
      }),
    );
    list.sort((a, b) => (a.cs ?? 0) - (b.cs ?? 0));
    list.forEach(({ id, cs }) => {
      const existing = plan.boxes.find((b) => b.id === id);
      if (existing?.locked === true) {
        proposed.push(existing);
        return;
      }
      if (spot === undefined || level === undefined) return;
      const slot = (i: number) => ({
        x: Math.round(spot.at.x + spot.dir.x * i * BOX_SPACING_MM),
        y: Math.round(spot.at.y + spot.dir.y * i * BOX_SPACING_MM),
      });
      let i = 0;
      while (taken.has(`${slot(i).x},${slot(i).y}`)) i++;
      taken.add(`${slot(i).x},${slot(i).y}`);
      const position = { ...slot(i), z: level.elevationMm + level.ceilingHeightMm - BOX_BELOW_CEILING_MM };
      const box: Box = {
        id,
        type: "room-junction",
        position,
        spaceId: roomId,
        ...(cs === null ? {} : { crossSectionMm2: cs }),
        locked: existing?.locked ?? true,
      };
      proposed.push(existing !== undefined && sameJson(existing, box) ? existing : box);
    });
  }
  // In id order, as a saved Plan has them.
  const boxes = [...plan.boxes.filter((b) => !isProposed(b)), ...proposed].sort((a, b) =>
    compareIds(a.id, b.id),
  );
  const boxAt = new Map(boxes.map((b) => [b.id, b.position]));

  // The Cables, by kind and ends; their types follow from the roles they carry.
  const ends: { circuitId: string; kind: CableKind; from: string; to: string }[] = [];
  const cable = (circuitId: string, kind: CableKind, from: string, to: string) =>
    ends.push({ circuitId, kind, from, to });
  for (const { circuitId, device } of direct)
    if (board !== undefined) cable(circuitId, "direct", board.id, device.id);
  for (const { circuitId, perBox } of feeds) {
    const circuit = plan.circuits.find((c) => c.id === circuitId)!;
    const used = [...perBox.keys()].filter((id) => boxAt.has(id));
    const locked = (circuit.lockedOrder?.boxIds ?? []).filter((id) => used.includes(id));
    const start =
      locked.length > 0 ? boxAt.get(locked.at(-1)!)! : (boardAt ?? boxAt.get([...used].sort(compareIds)[0]!));
    const rest =
      start === undefined
        ? []
        : nearestNeighbour(
            start,
            used.filter((id) => !locked.includes(id)).map((id) => ({ id })),
            ({ id }) => boxAt.get(id)!,
          ).map(({ id }) => id);
    const order = [...locked, ...rest];
    order.forEach((boxId, i) => {
      if (i === 0) {
        if (board !== undefined) cable(circuitId, "feeder", board.id, boxId);
      } else cable(circuitId, "hub-link", order[i - 1]!, boxId);
    });
    for (const boxId of order) {
      const here = perBox.get(boxId)!;
      const box = boxes.find((b) => b.id === boxId)!;
      const switches = here.filter((d) => kindOf(d) === "switch").sort((a, b) => compareIds(a.id, b.id));
      for (const sw of switches) cable(circuitId, "switch-cable", boxId, sw.id);
      for (const chain of chainsOf(
        plan,
        circuit.lockedOrder,
        box,
        here.filter((d) => kindOf(d) !== "switch"),
        kindOf,
        points,
      ))
        chain.reduce((from, d) => {
          cable(circuitId, "chain-hop", from, d.id);
          return d.id;
        }, boxId);
    }
  }
  const old = new Map(plan.cables.map((c) => [c.id, c]));
  const roles = rolesByEnds(plan, ends);
  const cables: Cable[] = [];
  for (const e of ends) {
    const cores = roles.get(endsKey(e)) ?? [];
    for (const { id, typeId } of cablesForRoles(plan, e, cores)) {
      const before = old.get(id);
      // A type the user picked is kept.
      const type = before?.locked === true ? before.type : typeId;
      if (type === undefined) continue;
      const next: Cable = { id, type, ...e, locked: before?.locked ?? false };
      cables.push(before !== undefined && sameJson(before, next) ? before : next);
    }
  }
  return { boxes, cables: cables.sort((a, b) => compareIds(a.id, b.id)) };
}

/** One room of a Circuit group's walk: its box, and its devices in chain order. */
/** The main board (the lowest-numbered board) and where it is. */
function mainBoard(plan: Plan, kindOf: (d: Device) => string | undefined) {
  const board = [...plan.devices]
    .filter((d) => kindOf(d) === "board")
    .sort((a, b) => compareIds(a.id, b.id))[0];
  return { board, boardAt: board === undefined ? undefined : devicePoint(plan, board)?.at };
}

/** A Room junction box the tool proposed (its id is the one the tool gives it), not one the user placed. */
const isProposed = (box: Box) =>
  box.type === "room-junction" && box.id === roomJunctionBoxId(box.spaceId, box.crossSectionMm2 ?? null);

/** The Room junction box the user placed in a space, for a Cross-section (any when null). */
function userBoxLookup(plan: Plan) {
  const userBoxes = plan.boxes.filter((b) => b.type === "room-junction" && !isProposed(b));
  return (spaceId: string, cs: number | null) =>
    userBoxes.find((b) => b.spaceId === spaceId && (cs === null || b.crossSectionMm2 === cs));
}

export interface WalkRoom {
  /** The box the room's devices join (a placed box, or the room's proposed one); null for the devices with no room. */
  readonly boxId: string | null;
  readonly deviceIds: readonly string[];
}

/**
 * A Circuit group's rooms as one Circuit's Feeder and Hub links would reach them from the board
 * (nearest-neighbour), each room's devices in its chain order (each Switched output's Light chain,
 * then the others round the walls), with no locked order. Splitting (splitting.ts) fills Circuits in
 * this order. A box not proposed yet stands at the spot it would be proposed at; devices with no
 * room come last, by id.
 */
export function groupWalk(plan: Plan, deviceIds: readonly string[], crossSectionMm2: number): WalkRoom[] {
  const types = new Map(plan.catalog.deviceTypes.map((t) => [t.id, t]));
  const kindOf = (d: Device) => types.get(d.type)?.kind;
  const wanted = new Set(deviceIds);
  const devices = plan.devices.filter((d) => wanted.has(d.id)).sort((a, b) => compareIds(a.id, b.id));
  const { boardAt } = mainBoard(plan, kindOf);
  const cs = plan.preferences.noMixingCrossSections ? crossSectionMm2 : null;
  const userBox = userBoxLookup(plan);

  const points = new Map<string, P3>();
  const boxes = new Map<string, Box>();
  const perBox = new Map<string, Device[]>();
  const loose: string[] = [];
  for (const device of devices) {
    const where = devicePoint(plan, device);
    const at = where === undefined ? undefined : boxFor(plan, device, where, cs, userBox);
    if (where === undefined || at === undefined) {
      loose.push(device.id);
      continue;
    }
    points.set(device.id, where.at);
    if (!boxes.has(at.boxId)) {
      const saved = plan.boxes.find((b) => b.id === at.boxId);
      const room = at.room;
      const level = plan.levels.find((l) => l.id === room?.levelId);
      const spot = room === undefined ? undefined : boxSpot(plan, room, boardAt);
      const position =
        saved?.position ??
        (spot === undefined || level === undefined
          ? where.at
          : { ...spot.at, z: level.elevationMm + level.ceilingHeightMm - BOX_BELOW_CEILING_MM });
      boxes.set(at.boxId, {
        id: at.boxId,
        type: "room-junction",
        position,
        spaceId: saved?.spaceId ?? room?.id ?? device.spaceId,
        locked: true,
      });
    }
    perBox.set(at.boxId, [...(perBox.get(at.boxId) ?? []), device]);
  }
  const all = [...boxes.values()];
  const start = boardAt ?? [...all].sort((a, b) => compareIds(a.id, b.id))[0]?.position;
  const order = start === undefined ? [] : nearestNeighbour(start, all, (b) => b.position);
  const rooms: WalkRoom[] = order.map((box) => ({
    boxId: box.id,
    deviceIds: chainsOf(plan, undefined, box, perBox.get(box.id)!, kindOf, points)
      .flat()
      .map((d) => d.id),
  }));
  return loose.length === 0 ? rooms : [...rooms, { boxId: null, deviceIds: loose }];
}

/**
 * The chains from one box of a Circuit: the locked ones (with any new device at the end of the
 * last), else one Light chain per Switched output and one chain of the other devices round the walls.
 */
function chainsOf(
  plan: Plan,
  lockedOrder: Plan["circuits"][number]["lockedOrder"],
  box: Box,
  devices: readonly Device[],
  kindOf: (d: Device) => string | undefined,
  points: ReadonlyMap<string, P3>,
): Device[][] {
  const at = (d: Device) => points.get(d.id)!;
  const lights = devices.filter((d) => kindOf(d) === "light");
  const others = devices.filter((d) => kindOf(d) !== "light");
  const outputOf = (d: Device) =>
    [...plan.switchedOutputs].sort((a, b) => compareIds(a.id, b.id)).find((o) => o.lightIds.includes(d.id))
      ?.id ?? "";
  const groups = new Map<string, Device[]>();
  for (const light of [...lights].sort((a, b) => compareIds(outputOf(a) || "~", outputOf(b) || "~")))
    groups.set(outputOf(light), [...(groups.get(outputOf(light)) ?? []), light]);
  const space = plan.spaces.find((s) => s.id === box.spaceId);
  const proposed = [
    ...[...groups.values()].map((group) => nearestNeighbour(box.position, group, at)),
    isRoom(space)
      ? aroundTheWalls(space, box.position, others, at)
      : nearestNeighbour(box.position, others, at),
  ].filter((chain) => chain.length > 0);

  const locked = (lockedOrder?.chains ?? [])
    .filter((c) => c.boxId === box.id)
    .map((c) => c.deviceIds.flatMap((id) => devices.filter((d) => d.id === id)))
    .filter((chain) => chain.length > 0);
  if (locked.length === 0) return proposed;
  const placed = new Set(locked.flat().map((d) => d.id));
  locked.at(-1)!.push(...proposed.flat().filter((d) => !placed.has(d.id)));
  return locked;
}

/** A Circuit's wiring as its Cables have it: a locked order's shape, plus switches and direct devices. */
export interface CircuitWiring {
  /** The boxes in Feeder / Hub link order from the board. */
  readonly boxIds: string[];
  /** Each chain from its box, devices in cable order; a box's chains as the locked order has them, else by first device. */
  readonly chains: { boxId: string; deviceIds: string[] }[];
  /** The switches each box has a switch cable to. */
  readonly switches: { boxId: string; deviceId: string }[];
  /** The devices on a Direct connection from the board. */
  readonly directDeviceIds: string[];
}

/**
 * Read a Circuit's wiring back from its Cables (what the router routes): the Feeder's box, then
 * each Hub link's, and the chains and switch cables from each box. Undefined for no such Circuit.
 */
export function circuitWiring(plan: Plan, circuitId: string): CircuitWiring | undefined {
  if (!plan.circuits.some((c) => c.id === circuitId)) return undefined;
  const cables = plan.cables.filter((c) => c.circuitId === circuitId);
  const of = (kind: CableKind) => cables.filter((c) => c.kind === kind);
  const hubs = of("hub-link");
  const hops = of("chain-hop");
  // With no board there is no Feeder: start at the box no Hub link reaches.
  const isBox = (id: string) => plan.boxes.some((b) => b.id === id);
  const first =
    of("feeder")[0]?.to ??
    hubs.find((h) => !hubs.some((other) => other.to === h.from))?.from ??
    [...hops, ...of("switch-cable")].find((c) => isBox(c.from))?.from;
  const boxIds: string[] = [];
  for (let at = first; at !== undefined && !boxIds.includes(at);) {
    boxIds.push(at);
    const from: string = at;
    at = hubs.find((h) => h.from === from)?.to;
  }
  const chainFrom = (boxId: string, start: string) => {
    const deviceIds = [start];
    for (let next = hops.find((h) => h.from === start); next !== undefined;) {
      if (deviceIds.includes(next.to)) break;
      deviceIds.push(next.to);
      const from: string = next.to;
      next = hops.find((h) => h.from === from);
    }
    return { boxId, deviceIds };
  };
  const locked = plan.circuits.find((c) => c.id === circuitId)?.lockedOrder?.chains ?? [];
  const rank = (boxId: string, deviceId: string) => {
    const i = locked.findIndex((c) => c.boxId === boxId && c.deviceIds[0] === deviceId);
    return i < 0 ? locked.length : i;
  };
  const chainsFrom = (boxId: string) =>
    hops
      .filter((h) => h.from === boxId)
      .map((h) => h.to)
      .sort((a, b) => rank(boxId, a) - rank(boxId, b) || compareIds(a, b))
      .map((start) => chainFrom(boxId, start));
  return {
    boxIds,
    chains: boxIds.flatMap(chainsFrom),
    switches: boxIds.flatMap((boxId) =>
      of("switch-cable")
        .filter((c) => c.from === boxId)
        .map((c) => ({ boxId, deviceId: c.to })),
    ),
    directDeviceIds: of("direct").map((c) => c.to),
  };
}
