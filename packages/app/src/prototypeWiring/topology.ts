// PROTOTYPE (throwaway, branch prototype/circuit-list-shadcn): a stand-in for the Milestone 4 cable topology,
// computed in the app from the Plan plus the user's wiring edits (rules from "Grilling: Cable topology",
// #155). Straight-line nearest-neighbour everywhere; no routing.
import { pointAlongFace, type Plan, type Warning } from "@wirepath/engine";
import { insideRegion, labelPoint } from "../canvas/geometry.ts";
import { devicePosition } from "../devices/geometry.ts";
import type { Point } from "../view/matrix.ts";

export type CircuitKind = "lights" | "sockets" | "dedicated" | "direct";

export interface UserCircuit {
  id: string;
  label: string;
  kind: "lights" | "sockets";
  groupId: string;
  name?: string;
}
export interface UserBox {
  id: string;
  spaceId: string;
  at: Point;
  cross: number;
}
/** Everything the user changed; each entry is a pin. */
export interface WiringEdits {
  userCircuits: UserCircuit[];
  /** device → Circuit, set by dragging. */
  assign: Record<string, string>;
  /** Circuit → box order, set by reordering Feeder / Hub links. */
  order: Record<string, string[]>;
  /** `${circuitId}|${boxId}` → socket chains, set by reordering or splitting. */
  chains: Record<string, string[][]>;
  /** `${switchId}:${gang}` → lights, set in the inspector. */
  links: Record<string, string[]>;
  userBoxes: UserBox[];
  /** Circuit → name given by the user. */
  names: Record<string, string>;
}
export const NO_EDITS: WiringEdits = { userCircuits: [], assign: {}, order: {}, chains: {}, links: {}, userBoxes: [], names: {} };
/** `assign` value for a device taken off every Circuit. */
export const UNASSIGNED = "none";

export interface TBox {
  id: string;
  spaceId: string;
  roomName: string;
  cross: number;
  at: Point;
  user: boolean;
}
export interface TDevice {
  id: string;
  type: string;
  name: string;
  kind: "board" | "socket" | "switch" | "light" | "appliance";
  roomName: string;
  spaceId: string;
  at: Point;
  gangs: number;
  circuitId: string | null;
  pinned: boolean;
}
export interface TChain {
  key: string;
  kind: "socket" | "light" | "device";
  deviceIds: string[];
  /** For a Light chain: the switch gangs that control it. */
  controls: { switchId: string; gang: number }[];
  pinned: boolean;
}
export interface THop {
  kind: "feeder" | "hub-link";
  boxId: string;
  chains: TChain[];
  /** Switch cables from this box. */
  switchIds: string[];
}
export interface TCircuit {
  id: string;
  label: string;
  name: string;
  kind: CircuitKind;
  cross: number;
  groupId: string;
  deviceIds: string[];
  hops: THop[];
  directDeviceId: string | null;
  orderPinned: boolean;
  user: boolean;
}
export interface TGang {
  switchId: string;
  gang: number;
  lightIds: string[];
  pinned: boolean;
}
export interface Topology {
  board: TDevice | null;
  devices: Map<string, TDevice>;
  boxes: Map<string, TBox>;
  circuits: TCircuit[];
  gangs: TGang[];
  warnings: Warning[];
}

/** The prototype's Circuit groups (the sample house has none yet). */
export const GROUPS = [
  { id: "g-lights", name: "Lighting", kind: "lights", cross: 1.5, roomTypes: null },
  { id: "g-sockets-dry", name: "Sockets: living and bedrooms", kind: "sockets", cross: 2.5, roomTypes: ["living", "bedroom", "hallway", "office", "dining", "stairs", "closet", "other"] },
  { id: "g-sockets-wet", name: "Sockets: kitchen and wet rooms", kind: "sockets", cross: 2.5, roomTypes: ["kitchen", "bathroom", "laundry", "wc", "utility", "pantry"] },
  { id: "g-sockets-out", name: "Sockets: garage and outdoor", kind: "sockets", cross: 2.5, roomTypes: ["garage", "outdoor", "shed", "workshop"] },
] as const;
const LABEL_PREFIX = { lights: "L", sockets: "S", dedicated: "D", direct: "D" } as const;

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function nearestOrder<T>(start: Point, items: T[], at: (t: T) => Point): T[] {
  const left = [...items];
  const out: T[] = [];
  let from = start;
  while (left.length > 0) {
    let best = 0;
    for (let i = 1; i < left.length; i++) if (dist(from, at(left[i]!)) < dist(from, at(left[best]!))) best = i;
    const [next] = left.splice(best, 1);
    out.push(next!);
    from = at(next!);
  }
  return out;
}

function segDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l = dx * dx + dy * dy;
  const t = l === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

type Room = Extract<Plan["spaces"][number], { kind: "room" | "attic" }>;

function outlineDist(room: Room, p: Point): number {
  const ring = room.polygon.outline;
  let d = Infinity;
  for (let i = 0; i < ring.length; i++) d = Math.min(d, segDist(p, ring[i]!, ring[(i + 1) % ring.length]!));
  return d;
}

/** Where a room's proposed box goes: above its widest door, on the room side; no door: the middle of its longest edge. */
function boxSpot(plan: Plan, room: Room, board: Point | null, cross: number, crosses: number): Point {
  const doors = plan.openings.flatMap((o) => {
    if (o.kind !== "door") return [];
    const face = plan.wallFaces.find((f) => f.id === o.wallFaceId);
    if (face === undefined || face.levelId !== room.levelId) return [];
    const c = pointAlongFace(face, o.offsetMm + o.widthMm / 2);
    if (outlineDist(room, c) > 60) return [];
    return [{ c, width: o.widthMm, a: face.a, b: face.b }];
  });
  let c: Point, a: Point, b: Point;
  if (doors.length > 0) {
    doors.sort((p, q) => q.width - p.width || (board === null ? 0 : dist(p.c, board) - dist(q.c, board)));
    ({ c, a, b } = doors[0]!);
  } else {
    const ring = room.polygon.outline;
    let best = 0;
    for (let i = 1; i < ring.length; i++)
      if (dist(ring[i]!, ring[(i + 1) % ring.length]!) > dist(ring[best]!, ring[(best + 1) % ring.length]!)) best = i;
    a = ring[best]!;
    b = ring[(best + 1) % ring.length]!;
    c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }
  const len = dist(a, b) || 1;
  const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  let n = { x: -u.y, y: u.x };
  if (!insideRegion(room.polygon, { x: c.x + n.x * 150, y: c.y + n.y * 150 })) n = { x: -n.x, y: -n.y };
  const shift = crosses > 1 ? (cross < 2 ? -170 : 170) : 0;
  return { x: c.x + n.x * 160 + u.x * shift, y: c.y + n.y * 160 + u.y * shift };
}

export function computeTopology(plan: Plan, levelId: string, edits: WiringEdits): Topology {
  const rooms = plan.spaces.filter((s): s is Room => s.kind !== "outdoor" && s.levelId === levelId);
  const outdoor = plan.spaces.find((s) => s.kind === "outdoor" && s.levelId === levelId);
  const spaceName = (id: string) => plan.spaces.find((s) => s.id === id)?.name ?? "?";
  const typeOf = (t: string) => plan.catalog.deviceTypes.find((d) => d.id === t);

  // Devices, named per room: "Socket 2".
  const devices = new Map<string, TDevice>();
  const counts = new Map<string, number>();
  for (const d of plan.devices) {
    const type = typeOf(d.type);
    const at = devicePosition(plan, d);
    if (type === undefined || at === null) continue;
    if (!rooms.some((r) => r.id === d.spaceId) && d.spaceId !== outdoor?.id) continue;
    const base = type.kind === "light" ? "Light" : type.kind === "board" ? "Main board" : type.name;
    const key = `${d.spaceId}|${base}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    devices.set(d.id, {
      id: d.id, type: d.type, name: base, kind: type.kind, roomName: spaceName(d.spaceId), spaceId: d.spaceId, at,
      gangs: d.gangs ?? type.gangs, circuitId: null, pinned: false,
    });
  }
  const seen = new Map<string, number>();
  for (const dev of devices.values()) {
    const key = `${dev.spaceId}|${dev.name}`;
    if ((counts.get(key) ?? 1) < 2) continue;
    seen.set(key, (seen.get(key) ?? 0) + 1);
    dev.name = `${dev.name} ${seen.get(key)}`;
  }
  const all = [...devices.values()];
  const boards = all.filter((d) => d.kind === "board");
  const board = boards[0] ?? null;
  const roomOf = (dev: TDevice): Room | undefined =>
    rooms.find((r) => r.id === dev.spaceId) ??
    // Outdoor devices hang off the room behind their Wall.
    [...rooms].sort((p, q) => outlineDist(p, dev.at) - outlineDist(q, dev.at))[0];

  // Switch links: gang 1 of every switch controls the room's lights; gangs 2+ unlinked. Pinned links win.
  const gangs: TGang[] = [];
  for (const sw of all.filter((d) => d.kind === "switch")) {
    for (let g = 1; g <= sw.gangs; g++) {
      const pinned = edits.links[`${sw.id}:${g}`];
      const proposed = g === 1 ? all.filter((l) => l.kind === "light" && l.spaceId === sw.spaceId).map((l) => l.id) : [];
      gangs.push({ switchId: sw.id, gang: g, lightIds: (pinned ?? proposed).filter((id) => devices.has(id)), pinned: pinned !== undefined });
    }
  }

  // Circuits: one per group with devices, user circuits, then dedicated / direct per device.
  const circuits: TCircuit[] = [];
  const used = new Map<string, number>();
  const nextLabel = (kind: CircuitKind) => {
    const p = LABEL_PREFIX[kind];
    used.set(p, (used.get(p) ?? 0) + 1);
    return `${p}${used.get(p)}`;
  };
  const groupOf = (dev: TDevice) => {
    if (dev.kind === "light" || dev.kind === "switch") return GROUPS[0];
    const rt = plan.spaces.find((s) => s.id === dev.spaceId)?.roomType ?? "other";
    return GROUPS.find((g) => g.roomTypes !== null && (g.roomTypes as readonly string[]).includes(rt)) ?? GROUPS[1];
  };
  const groupCircuit = new Map<string, TCircuit>();
  const mk = (c: Omit<TCircuit, "hops" | "directDeviceId" | "deviceIds" | "orderPinned">): TCircuit => {
    const full: TCircuit = { ...c, deviceIds: [], hops: [], directDeviceId: null, orderPinned: edits.order[c.id] !== undefined };
    circuits.push(full);
    return full;
  };
  for (const g of GROUPS) {
    if (!all.some((d) => d.kind !== "appliance" && d.kind !== "board" && groupOf(d) === g)) continue;
    groupCircuit.set(g.id, mk({ id: `c-${g.id}`, label: nextLabel(g.kind), name: g.name, kind: g.kind, cross: g.cross, groupId: g.id, user: false }));
  }
  for (const u of edits.userCircuits) {
    const g = GROUPS.find((x) => x.id === u.groupId)!;
    mk({ id: u.id, label: u.label, name: u.name ?? `${g.name} (added)`, kind: u.kind, cross: g.cross, groupId: g.id, user: true });
    used.set(LABEL_PREFIX[u.kind], Math.max(used.get(LABEL_PREFIX[u.kind]) ?? 0, Number(u.label.slice(1))));
  }
  const byId = new Map(circuits.map((c) => [c.id, c]));
  for (const dev of all) {
    if (dev.kind === "board") continue;
    if (dev.kind === "appliance") {
      // Washing machine: dedicated but through its room's box (#155's example); the rest direct.
      const direct = !/washing/i.test(dev.name);
      const c = mk({ id: `c-${dev.id}`, label: nextLabel(direct ? "direct" : "dedicated"), name: dev.name, kind: direct ? "direct" : "dedicated", cross: 2.5, groupId: "dedicated", user: false });
      c.deviceIds.push(dev.id);
      dev.circuitId = c.id;
      if (direct) c.directDeviceId = dev.id;
      continue;
    }
    const pinnedTo = edits.assign[dev.id];
    if (pinnedTo === UNASSIGNED) {
      dev.pinned = true;
      continue;
    }
    const target = (pinnedTo !== undefined ? byId.get(pinnedTo) : undefined) ?? groupCircuit.get(groupOf(dev).id);
    if (target === undefined) continue;
    target.deviceIds.push(dev.id);
    dev.circuitId = target.id;
    dev.pinned = pinnedTo !== undefined && byId.has(pinnedTo);
  }
  for (const c of circuits) if (edits.names[c.id] !== undefined) c.name = edits.names[c.id]!;
  // Switches follow the circuit of the first light they control.
  for (const sw of all.filter((d) => d.kind === "switch")) {
    const first = gangs.find((g) => g.switchId === sw.id && g.lightIds.length > 0)?.lightIds[0];
    const cid = first === undefined ? sw.circuitId : devices.get(first)?.circuitId;
    if (cid !== sw.circuitId && cid != null && sw.circuitId !== null) {
      byId.get(sw.circuitId!)!.deviceIds = byId.get(sw.circuitId!)!.deviceIds.filter((x) => x !== sw.id);
      byId.get(cid)!.deviceIds.push(sw.id);
      sw.circuitId = cid;
    }
  }

  // Boxes: per room and cross-section used, unless the user placed one for that Space and cross-section.
  const boxes = new Map<string, TBox>();
  for (const ub of edits.userBoxes)
    boxes.set(ub.id, { id: ub.id, spaceId: ub.spaceId, roomName: spaceName(ub.spaceId), cross: ub.cross, at: ub.at, user: true });
  const boxFor = (dev: TDevice, cross: number): TBox | null => {
    const user = [...boxes.values()].find((b) => b.user && b.spaceId === dev.spaceId && b.cross === cross);
    if (user !== undefined) return user;
    const room = roomOf(dev);
    if (room === undefined) return null;
    // An outdoor device without its own box hangs off the room behind its Wall: that room's placed box first.
    const roomUser = [...boxes.values()].find((b) => b.user && b.spaceId === room.id && b.cross === cross);
    if (roomUser !== undefined) return roomUser;
    const id = `box:${room.id}:${cross}`;
    let box = boxes.get(id);
    if (box === undefined) {
      const crosses = new Set(circuits.filter((c) => c.deviceIds.some((x) => roomOf(devices.get(x)!)?.id === room.id)).map((c) => c.cross)).size;
      box = { id, spaceId: room.id, roomName: room.name, cross, at: boxSpot(plan, room, board?.at ?? null, cross, crosses), user: false };
      boxes.set(id, box);
    }
    return box;
  };

  // Hops and chains.
  for (const c of circuits) {
    if (c.kind === "direct") continue;
    const perBox = new Map<string, string[]>();
    for (const id of c.deviceIds) {
      const box = boxFor(devices.get(id)!, c.cross);
      if (box === null) continue;
      perBox.set(box.id, [...(perBox.get(box.id) ?? []), id]);
    }
    let order = nearestOrder(board?.at ?? { x: 0, y: 0 }, [...perBox.keys()], (id) => boxes.get(id)!.at);
    const pinned = edits.order[c.id];
    if (pinned !== undefined) order = [...pinned.filter((id) => perBox.has(id)), ...order.filter((id) => !pinned.includes(id))];
    c.hops = order.map((boxId, i) => {
      const box = boxes.get(boxId)!;
      const ids = perBox.get(boxId)!;
      const hop: THop = { kind: i === 0 ? "feeder" : "hub-link", boxId, chains: [], switchIds: ids.filter((x) => devices.get(x)!.kind === "switch") };
      if (c.kind === "lights") {
        // One Light chain per switched output (lights with the same controlling gangs).
        const lights = ids.filter((x) => devices.get(x)!.kind === "light");
        const outputs = new Map<string, { controls: TChain["controls"]; ids: string[] }>();
        for (const l of lights) {
          const controls = gangs.filter((g) => g.lightIds.includes(l)).map((g) => ({ switchId: g.switchId, gang: g.gang }));
          const k = controls.map((x) => `${x.switchId}:${x.gang}`).join(",");
          outputs.set(k, { controls, ids: [...(outputs.get(k)?.ids ?? []), l] });
        }
        for (const [k, o] of outputs)
          hop.chains.push({ key: `${c.id}|${boxId}|${k}`, kind: "light", deviceIds: nearestOrder(box.at, o.ids, (x) => devices.get(x)!.at), controls: o.controls, pinned: false });
      } else if (c.kind === "dedicated") {
        hop.chains.push({ key: `${c.id}|${boxId}`, kind: "device", deviceIds: ids, controls: [], pinned: false });
      } else {
        const proposed = nearestOrder(box.at, ids, (x) => devices.get(x)!.at);
        const pin = edits.chains[`${c.id}|${boxId}`];
        let chains: string[][] = [proposed];
        if (pin !== undefined) {
          chains = pin.map((ch) => ch.filter((x) => ids.includes(x))).filter((ch) => ch.length > 0);
          const extra = proposed.filter((x) => !chains.flat().includes(x));
          if (extra.length > 0) chains.length > 0 ? chains[chains.length - 1]!.push(...extra) : chains.push(extra);
        }
        hop.chains = chains.map((ids2, i) => ({ key: `${c.id}|${boxId}|${i}`, kind: "socket", deviceIds: ids2, controls: [], pinned: pin !== undefined }));
      }
      return hop;
    });
  }

  // The four topology Warnings (no main board comes from the engine already).
  const warnings: Warning[] = [];
  if (boards.length > 1)
    warnings.push({ ruleId: "proto-boards", severity: "warning", objectIds: boards.map((b) => b.id), message: "More than one main board: only the first gets Feeders" });
  for (const l of all.filter((d) => d.kind === "light"))
    if (!gangs.some((g) => g.lightIds.includes(l.id)))
      warnings.push({ ruleId: "proto-light-unswitched", severity: "warning", objectIds: [l.id], message: `${l.name} in ${l.roomName}: no switch controls it` });
  for (const g of gangs)
    if (g.lightIds.length === 0) {
      const sw = devices.get(g.switchId)!;
      warnings.push({ ruleId: "proto-gang-unlinked", severity: "warning", objectIds: [sw.id], message: `${sw.name} in ${sw.roomName}: gang ${g.gang} controls no light` });
    }

  return { board, devices, boxes, circuits, gangs, warnings };
}
