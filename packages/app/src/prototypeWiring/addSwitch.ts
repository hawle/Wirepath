// PROTOTYPE (throwaway, branch prototype/circuit-list-shadcn), round 9: Add switch, placed by the door (#160).
// A light with no switch gets a wall switch in its room, 1050 mm high, beside the room's door; gang 1 of a
// switch turns on the lights of its room (topology.ts), so the "no switch" Warning clears by itself.
//   Room with a door: the inner face beside the door (the door's own face or the partner face of its Wall),
//     150 mm from the jamb, on the side with more free wall; the other side if refused.
//   No door (a detached Garage): the room's wall nearest the house entrance (a door with an outer face).
//   Outdoor: the catalog's switch is wall-mount only, so it goes indoors beside the entrance door (the room
//     behind it) and its gang is linked (pinned) to the outdoor light alone.
//   A spot within 150 mm of another device on the same face moves on, away from the door, 100 mm at a time.
// Every candidate goes through the engine's addDevice and must land in the light's Space.
import {
  applyEdit,
  distanceAlongFace,
  inBuilding,
  openingAt,
  openingPlacement,
  outerWallFaceIds,
  pointAlongFace,
  roomAt,
  type Plan,
} from "@wirepath/engine";
import { create } from "zustand";
import { sessionStore } from "../session/store.ts";
import { devicePosition } from "../devices/geometry.ts";
import { setTab } from "./shell.tsx";
import { actions, wiringStore } from "./wiringStore.ts";

type Face = Plan["wallFaces"][number];
interface Pt {
  x: number;
  y: number;
}
const HEIGHT = 1050;
const FROM_JAMB = 150;
const PROBE = 15;
const STEP = 25;
const END = 80;
const SWITCH_HALF = 60;
const DEVICE_GAP = 150;

const len = (f: Face) => Math.hypot(f.b.x - f.a.x, f.b.y - f.a.y);
const dist = (p: Pt, q: Pt) => Math.hypot(p.x - q.x, p.y - q.y);

export interface Placed {
  deviceId: string;
  spaceId: string;
  roomName: string;
  wallFaceId: string;
  offsetMm: number;
  where: "beside the door" | "inside the entrance door" | "on the wall nearest the entrance" | "on the nearest free wall";
  /** Set when the switch sits in another Space than the light (Outdoor): its gang is pinned to the light. */
  linkTo?: string;
}

interface Run {
  face: Face;
  s: number;
  e: number;
}

/** Stretches of wall where a switch for `spaceId` can hang: the right side, the right kind of face, clear of openings. */
function runsFor(plan: Plan, spaceId: string, outdoor: boolean, levelId: string): Run[] {
  const outer = outerWallFaceIds(plan, levelId);
  const runs: Run[] = [];
  for (const face of plan.wallFaces) {
    if (face.levelId !== levelId || outer.has(face.id) !== outdoor) continue;
    const L = len(face);
    if (L < 2 * END) continue;
    const n = { x: -(face.b.y - face.a.y) / L, y: (face.b.x - face.a.x) / L };
    const beside = (off: number) => {
      const p = pointAlongFace(face, off);
      const side = (s: number) => ({ x: p.x + n.x * PROBE * s, y: p.y + n.y * PROBE * s });
      if (outdoor) return !inBuilding(plan, levelId, side(1)) || !inBuilding(plan, levelId, side(-1));
      // The engine reads the left side first; it must be this room, or empty with this room on the right.
      const left = roomAt(plan, levelId, side(1));
      return left === spaceId || (left === null && roomAt(plan, levelId, side(-1)) === spaceId);
    };
    const clear = (off: number) => [-SWITCH_HALF, 0, SWITCH_HALF].every((d) => openingAt(plan, face.id, off + d, HEIGHT) === undefined);
    let cur: Run | null = null;
    for (let off = END; off <= L - END; off += STEP) {
      if (beside(off) && clear(off)) {
        if (cur === null) cur = { face, s: off, e: off };
        else cur.e = off;
      } else if (cur !== null) {
        runs.push(cur);
        cur = null;
      }
    }
    if (cur !== null) runs.push(cur);
  }
  return runs.filter((r) => r.e - r.s >= STEP);
}

/** The jambs of a door on a face, along that face. */
function doorSpans(plan: Plan): { faceId: string; lo: number; hi: number; center: Pt; width: number }[] {
  return plan.openings.flatMap((o) => {
    if (o.kind !== "door") return [];
    const pl = openingPlacement(plan, o);
    if (pl === null) return [];
    const sides = [{ faceId: o.wallFaceId, ...pl.own }, ...(pl.partner === null ? [] : [pl.partner])];
    return sides.flatMap((s) => {
      const face = plan.wallFaces.find((f) => f.id === s.faceId);
      if (face === undefined) return [];
      const a = distanceAlongFace(face, s.start);
      const b = distanceAlongFace(face, s.end);
      return [{ faceId: s.faceId, lo: Math.min(a, b), hi: Math.max(a, b), center: { x: (s.start.x + s.end.x) / 2, y: (s.start.y + s.end.y) / 2 }, width: o.widthMm }];
    });
  });
}

/** The house entrance: a door with a side on an outer face (the one nearest `near`), as its inner side. */
function entrance(plan: Plan, levelId: string, near: Pt): (ReturnType<typeof doorSpans>[number] & { roomId: string | null }) | null {
  const outer = outerWallFaceIds(plan, levelId);
  const spans = doorSpans(plan);
  const outs = spans.filter((d) => outer.has(d.faceId));
  outs.sort((p, q) => dist(p.center, near) - dist(q.center, near));
  const out = outs[0];
  if (out === undefined) return null;
  // The inner side: the other span of the same door (same width, beside it).
  const inner = spans.find((d) => d !== out && !outer.has(d.faceId) && d.width === out.width && dist(d.center, out.center) < 1000);
  if (inner === undefined) return { ...out, roomId: null };
  const face = plan.wallFaces.find((f) => f.id === inner.faceId)!;
  const L = len(face);
  const n = { x: -(face.b.y - face.a.y) / L, y: (face.b.x - face.a.x) / L };
  const roomId = roomAt(plan, levelId, { x: inner.center.x + n.x * PROBE, y: inner.center.y + n.y * PROBE }) ?? roomAt(plan, levelId, { x: inner.center.x - n.x * PROBE, y: inner.center.y - n.y * PROBE });
  return { ...inner, roomId };
}

/** Try placing a switch; the Plan with it, or null when the engine refuses or it lands in another Space. */
function tryPlace(plan: Plan, spaceId: string, faceId: string, offsetMm: number): Plan | null {
  const crowded = plan.devices.some((d) => d.mount !== "ceiling" && d.wallFaceId === faceId && Math.abs(d.offsetMm - offsetMm) < DEVICE_GAP);
  if (crowded) return null;
  try {
    const next = applyEdit(plan, {
      type: "addDevice",
      deviceType: "switch",
      mount: "wall",
      wallFaceId: faceId,
      offsetMm: Math.round(offsetMm),
      heightMm: HEIGHT,
    } as never);
    const added = next.devices[next.devices.length - 1];
    return added !== undefined && added.spaceId === spaceId ? next : null;
  } catch {
    return null;
  }
}

/** Place one switch for the light; the new Plan and where it went, or null. */
export function placeSwitchFor(plan: Plan, lightId: string): { plan: Plan; placed: Placed } | null {
  const light = plan.devices.find((d) => d.id === lightId);
  if (light === undefined) return null;
  const space = plan.spaces.find((s) => s.id === light.spaceId);
  if (space === undefined) return null;
  const levelId = space.levelId;
  const lightAt = devicePosition(plan, light) ?? { x: 0, y: 0 };
  const door = entrance(plan, levelId, lightAt);
  // Outdoor: the switch goes in the room behind the entrance door.
  const outdoor = space.kind === "outdoor";
  const hostId = outdoor ? door?.roomId ?? null : space.id;
  if (hostId === null) return null;
  const host = plan.spaces.find((s) => s.id === hostId)!;
  const runs = runsFor(plan, hostId, false, levelId);
  const runAt = (faceId: string, off: number) => runs.find((r) => r.face.id === faceId && off >= r.s - 1 && off <= r.e + 1);
  const done = (next: Plan, faceId: string, offsetMm: number, where: Placed["where"]) => ({
    plan: next,
    placed: {
      deviceId: next.devices[next.devices.length - 1]!.id,
      spaceId: hostId,
      roomName: outdoor ? `${host.name}, for the outdoor light` : host.name,
      wallFaceId: faceId,
      offsetMm: Math.round(offsetMm),
      where,
      ...(outdoor ? { linkTo: lightId } : {}),
    },
  });
  /** From `off`, step away from the door (dir) until a spot is free, within the run. */
  const along = (faceId: string, off: number, dir: number): { next: Plan; off: number } | null => {
    const r = runAt(faceId, off);
    if (r === undefined) return null;
    for (let o = off; o >= r.s - 1 && o <= r.e + 1 && Math.abs(o - off) <= 600; o += dir * 100) {
      const next = tryPlace(plan, hostId, faceId, o);
      if (next !== null) return { next, off: o };
    }
    return null;
  };

  // 1. Beside a door of this room (Outdoor: the entrance door, inside).
  const doors = (outdoor && door !== null ? [door] : doorSpans(plan)).filter((d) =>
    runs.some((r) => r.face.id === d.faceId && r.s <= d.hi + FROM_JAMB + STEP && r.e >= d.lo - FROM_JAMB - STEP),
  );
  doors.sort((p, q) => q.width - p.width || dist(p.center, lightAt) - dist(q.center, lightAt));
  for (const d of doors) {
    const free = (off: number, side: "lo" | "hi") => {
      const r = runAt(d.faceId, off);
      return r === undefined ? -1 : side === "lo" ? d.lo - r.s : r.e - d.hi;
    };
    const sides = [
      { off: d.lo - FROM_JAMB, dir: -1, free: free(d.lo - FROM_JAMB, "lo") },
      { off: d.hi + FROM_JAMB, dir: 1, free: free(d.hi + FROM_JAMB, "hi") },
    ].sort((p, q) => q.free - p.free);
    for (const side of sides) {
      if (side.free < 0) continue;
      const got = along(d.faceId, side.off, side.dir);
      if (got !== null) return done(got.next, d.faceId, got.off, outdoor ? "inside the entrance door" : "beside the door");
    }
  }

  // 2. No door: the wall nearest the house entrance (or, failing that, the light).
  const target = door?.center ?? lightAt;
  const spots = runs
    .map((r) => {
      const inset = Math.min(250, (r.e - r.s) / 2);
      const off = Math.min(Math.max(distanceAlongFace(r.face, target), r.s + inset), r.e - inset);
      return { r, off, d: dist(pointAlongFace(r.face, off), target) };
    })
    .sort((p, q) => p.d - q.d);
  for (const s of spots) {
    const next = tryPlace(plan, hostId, s.r.face.id, s.off);
    if (next !== null) return done(next, s.r.face.id, s.off, door === null ? "on the nearest free wall" : "on the wall nearest the entrance");
  }
  return null;
}

/* ---------- the actions, with a short confirmation ---------- */

interface Note {
  id: number;
  text: string;
  deviceIds: string[];
}
export const noteStore = create<{ note: Note | null }>(() => ({ note: null }));
let noteSeq = 0;
let noteTimer: ReturnType<typeof setTimeout> | undefined;
function notify(text: string, deviceIds: string[]) {
  clearTimeout(noteTimer);
  noteStore.setState({ note: { id: ++noteSeq, text, deviceIds } });
  noteTimer = setTimeout(() => noteStore.setState({ note: null }), 6000);
}
export const dismissNote = () => noteStore.setState({ note: null });

export function showOnPlan(deviceIds: string[]) {
  dismissNote();
  wiringStore.getState().set({ dialog: null });
  setTab("plan");
  sessionStore.getState().select(deviceIds.map((id) => ({ kind: "device" as const, id })));
}

export const sentence = (p: Placed) => `Switch added in ${p.roomName}, ${p.where}`;

/** Add a switch for each light's room (one per room), as one undo step. Returns what was placed. */
export function addSwitches(lightIds: string[], opts: { toast?: boolean } = {}): Placed[] {
  let plan = sessionStore.getState().plan;
  if (plan === null) return [];
  const placed: Placed[] = [];
  const doneSpaces = new Set<string>();
  for (const id of lightIds) {
    const sp = plan.devices.find((d) => d.id === id)?.spaceId;
    if (sp === undefined || doneSpaces.has(sp)) continue;
    const r = placeSwitchFor(plan, id);
    if (r === null) {
      console.warn("prototype: no spot for a switch for", id);
      continue;
    }
    doneSpaces.add(sp);
    plan = r.plan;
    placed.push(r.placed);
  }
  if (placed.length === 0) {
    if (opts.toast !== false) notify("No free wall found for a switch", []);
    return placed;
  }
  sessionStore.getState().commitPlan(plan);
  // A switch in another Space than its light (Outdoor) turns on that light only.
  for (const p of placed) if (p.linkTo !== undefined) actions.setLink(p.deviceId, 1, [p.linkTo]);
  (window as unknown as { __placed: unknown }).__placed = placed;
  if (opts.toast !== false)
    notify(placed.length === 1 ? sentence(placed[0]!) : `${placed.length} switches added, one in each room: ${placed.map((p) => p.roomName).join(", ")}`, placed.map((p) => p.deviceId));
  return placed;
}
