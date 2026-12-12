import type { Warning } from "./derived.ts";
import type { Edit } from "./edit.ts";
import { compareIds, nextId } from "./ids.ts";
import { distanceAlongFace, faceLength, openingAt, openingPlacement, pointAlongFace } from "./openings.ts";
import { outerWallFaceIds, roomAt } from "./rooms.ts";
import { sameJson } from "./same-json.ts";
import type { Plan } from "./schema.ts";

/*
 * Switch links (Milestone 4, PRD #172 stories 15–18): which switch gang turns on which lights.
 * The topology proposes them (gang 1 of every switch controls all lights in its room; two
 * switches in one room are two-way on one output; gangs 2 and up start unlinked) and keeps every
 * locked output as the user left it. Add switch places a switch where one belongs.
 */

type Output = Plan["switchedOutputs"][number];
type Device = Plan["devices"][number];
type Face = Plan["wallFaces"][number];
interface Pt {
  x: number;
  y: number;
}

const kindOf = (plan: Plan, device: Device) =>
  plan.catalog.deviceTypes.find((t) => t.id === device.type)?.kind;

/** How many gangs a switch has: its own override, else its catalog type's. */
export function switchGangs(plan: Plan, device: Device): number {
  return device.gangs ?? plan.catalog.deviceTypes.find((t) => t.id === device.type)?.gangs ?? 1;
}

const gangKey = (deviceId: string, gang: number) => `${deviceId}:${gang}`;

/**
 * The Switched outputs the tool proposes, in id order, before they get their Circuit (see
 * `withOutputCircuits`). Locked outputs stay as they are (less any switch, gang or light that is
 * gone; one left with no switch is dropped). Every unlocked gang 1 of the switches in a room forms
 * one output with the room's lights that no locked output controls, keeping the id of the output
 * one of those switches was on. A room with no such light gets no output.
 */
export function proposeSwitchedOutputs(plan: Plan, counters: Plan["counters"]): Output[] {
  const devices = new Map(plan.devices.map((d) => [d.id, d]));
  const isLight = (id: string) => {
    const d = devices.get(id);
    return d !== undefined && kindOf(plan, d) === "light";
  };
  const validGang = (deviceId: string, gang: number) => {
    const d = devices.get(deviceId);
    return d !== undefined && kindOf(plan, d) === "switch" && gang >= 1 && gang <= switchGangs(plan, d);
  };
  const claimed = new Set<string>();
  const out: Output[] = [];
  const keep = (o: Output) => out.push(o);

  for (const output of plan.switchedOutputs) {
    if (!output.locked) continue;
    const switches = output.switches.filter(
      (s) => validGang(s.deviceId, s.gang) && !claimed.has(gangKey(s.deviceId, s.gang)),
    );
    if (switches.length === 0) continue;
    for (const s of switches) claimed.add(gangKey(s.deviceId, s.gang));
    const lightIds = output.lightIds.filter(isLight);
    const same = switches.length === output.switches.length && lightIds.length === output.lightIds.length;
    keep(same ? output : { ...output, switches, lightIds });
  }

  // Unlocked gang 1s, by room.
  const byRoom = new Map<string, Device[]>();
  for (const device of plan.devices) {
    if (kindOf(plan, device) !== "switch" || claimed.has(gangKey(device.id, 1))) continue;
    byRoom.set(device.spaceId, [...(byRoom.get(device.spaceId) ?? []), device]);
  }
  // A light a locked output controls is the user's: a room's proposal leaves it out.
  const lockedLights = new Set(out.flatMap((o) => o.lightIds));
  for (const [spaceId, switchDevices] of byRoom) {
    const lightIds = plan.devices
      .filter((d) => d.spaceId === spaceId && isLight(d.id) && !lockedLights.has(d.id))
      .map((d) => d.id);
    if (lightIds.length === 0) continue;
    const switches = switchDevices.map((d) => ({ deviceId: d.id, gang: 1 }));
    const ids = new Set(switchDevices.map((d) => d.id));
    const previous = plan.switchedOutputs.find(
      (o) =>
        !o.locked &&
        o.switches.some((s) => s.gang === 1 && ids.has(s.deviceId)) &&
        !out.some((x) => x.id === o.id),
    );
    const proposal: Output = {
      id: previous?.id ?? nextId(counters, "switched-output"),
      circuitId: previous?.circuitId ?? "",
      lightIds,
      switches,
      mode: previous?.mode ?? "travelers",
      locked: false,
    };
    keep(proposal);
  }
  return out.sort((a, b) => compareIds(a.id, b.id));
}

/**
 * The outputs on their Circuits: an output takes its first light's Circuit, else (no lights) its
 * first switch's, else the Circuit it was on while that is still there; with none it is dropped.
 * An output equal to the Plan's is the Plan's own object.
 */
export function withOutputCircuits(
  plan: Plan,
  outputs: readonly Output[],
  circuitOf: (deviceId: string) => string | undefined,
  circuitIds: ReadonlySet<string>,
): Output[] {
  return outputs.flatMap((o): Output[] => {
    const circuitId =
      [...o.lightIds, ...o.switches.map((s) => s.deviceId)].map(circuitOf).find((c) => c !== undefined) ??
      (circuitIds.has(o.circuitId) ? o.circuitId : undefined);
    if (circuitId === undefined) return [];
    const next = circuitId === o.circuitId ? o : { ...o, circuitId };
    const before = plan.switchedOutputs.find((x) => x.id === o.id);
    return [before !== undefined && sameJson(before, next) ? before : next];
  });
}

/** Warning rule: a light no switch gang turns on. */
export function lightNotSwitched(plan: Plan): Warning[] {
  const switched = new Set(
    plan.switchedOutputs.filter((o) => o.switches.length > 0).flatMap((o) => o.lightIds),
  );
  return plan.devices.flatMap((d): Warning[] =>
    kindOf(plan, d) !== "light" || switched.has(d.id)
      ? []
      : [
          {
            ruleId: "light-not-switched",
            severity: "warning",
            objectIds: [d.id],
            message: "Light no switch controls",
          },
        ],
  );
}

/** Warning rule: a switch gang that turns on no light (one per gang, with its number in `params.gang`). */
export function switchGangUnlinked(plan: Plan): Warning[] {
  const linked = new Set(
    plan.switchedOutputs
      .filter((o) => o.lightIds.length > 0)
      .flatMap((o) => o.switches.map((s) => gangKey(s.deviceId, s.gang))),
  );
  return plan.devices.flatMap((d): Warning[] => {
    if (kindOf(plan, d) !== "switch") return [];
    const warnings: Warning[] = [];
    for (let gang = 1; gang <= switchGangs(plan, d); gang++)
      if (!linked.has(gangKey(d.id, gang)))
        warnings.push({
          ruleId: "switch-gang-unlinked",
          severity: "warning",
          objectIds: [d.id],
          params: { gang },
          message: "Switch gang controls no light",
        });
    return warnings;
  });
}

/** The lights each gang of the Plan's switches turns on, by `deviceId:gang`; also whether it is locked. */
export function switchLinks(plan: Plan): Map<string, { lightIds: readonly string[]; locked: boolean }> {
  const links = new Map<string, { lightIds: readonly string[]; locked: boolean }>();
  for (const d of plan.devices) {
    if (kindOf(plan, d) !== "switch") continue;
    for (let gang = 1; gang <= switchGangs(plan, d); gang++) {
      const output = plan.switchedOutputs.find((o) =>
        o.switches.some((s) => s.deviceId === d.id && s.gang === gang),
      );
      links.set(gangKey(d.id, gang), { lightIds: output?.lightIds ?? [], locked: output?.locked ?? false });
    }
  }
  return links;
}

/**
 * The edit that turns one light on or off for a switch gang (picking lights on the plan): the
 * `setSwitchLink` of the lights the gang turns on now, plus the light, or less it when it is one
 * of them. Like every link the user sets, it is locked.
 */
export function toggleSwitchLink(
  plan: Plan,
  deviceId: string,
  gang: number,
  lightId: string,
): Extract<Edit, { type: "setSwitchLink" }> {
  const now = switchLinks(plan).get(gangKey(deviceId, gang))?.lightIds ?? [];
  const lightIds = now.includes(lightId) ? now.filter((id) => id !== lightId) : [...now, lightId];
  return { type: "setSwitchLink", deviceId, gang, lightIds };
}

/* ---------- Add switch: where a switch for a light goes ---------- */

/** Where Add switch puts a switch for a light, and why there. */
export interface AddSwitchSpot {
  readonly wallFaceId: string;
  readonly offsetMm: number;
  /** The room the switch is in: the light's, or for an outdoor light the room inside its entrance. */
  readonly spaceId: string;
  /** Beside a door of the room, inside the house entrance (outdoor light), on the wall nearest the entrance, or on the nearest free wall. */
  readonly where: "door" | "entrance" | "nearest-entrance" | "nearest-wall";
}

/** The height Add switch places a switch at. */
export const ADD_SWITCH_HEIGHT_MM = 1050;
const FROM_JAMB = 150;
const PROBE = 15;
const STEP = 25;
const END = 80;
const SWITCH_HALF = 60;
const DEVICE_GAP = 150;

const dist = (p: Pt, q: Pt) => Math.hypot(p.x - q.x, p.y - q.y);

interface Run {
  face: Face;
  s: number;
  e: number;
}

/** Stretches of the room's inner faces where a switch can hang: on the room's side, clear of Openings. */
function runsFor(plan: Plan, spaceId: string, levelId: string): Run[] {
  const outer = outerWallFaceIds(plan, levelId);
  const runs: Run[] = [];
  for (const face of plan.wallFaces) {
    if (face.levelId !== levelId || outer.has(face.id)) continue;
    const L = faceLength(face);
    if (L < 2 * END) continue;
    const n = { x: -(face.b.y - face.a.y) / L, y: (face.b.x - face.a.x) / L };
    const beside = (off: number) => {
      const p = pointAlongFace(face, off);
      const side = (s: number) => ({ x: p.x + n.x * PROBE * s, y: p.y + n.y * PROBE * s });
      const left = roomAt(plan, levelId, side(1));
      return left === spaceId || (left === null && roomAt(plan, levelId, side(-1)) === spaceId);
    };
    const clear = (off: number) =>
      [-SWITCH_HALF, 0, SWITCH_HALF].every(
        (d) => openingAt(plan, face.id, off + d, ADD_SWITCH_HEIGHT_MM) === undefined,
      );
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

interface DoorSide {
  faceId: string;
  openingId: string;
  lo: number;
  hi: number;
  center: Pt;
  width: number;
}

/** Each side of every door, as its jambs along that face. */
function doorSides(plan: Plan, levelId: string): DoorSide[] {
  return plan.openings.flatMap((o) => {
    if (o.kind !== "door") return [];
    const placement = openingPlacement(plan, o);
    if (placement === null) return [];
    const sides = [
      { faceId: o.wallFaceId, ...placement.own },
      ...(placement.partner === null ? [] : [placement.partner]),
    ];
    return sides.flatMap((s) => {
      const face = plan.wallFaces.find((f) => f.id === s.faceId);
      if (face === undefined || face.levelId !== levelId) return [];
      const a = distanceAlongFace(face, s.start);
      const b = distanceAlongFace(face, s.end);
      const center = { x: (s.start.x + s.end.x) / 2, y: (s.start.y + s.end.y) / 2 };
      return [
        {
          faceId: s.faceId,
          openingId: o.id,
          lo: Math.min(a, b),
          hi: Math.max(a, b),
          center,
          width: o.widthMm,
        },
      ];
    });
  });
}

/** The house entrance nearest a point: the inside of a door with a side on an outer face, and the room behind it. */
function entrance(plan: Plan, levelId: string, near: Pt): { side: DoorSide; roomId: string | null } | null {
  const outer = outerWallFaceIds(plan, levelId);
  const sides = doorSides(plan, levelId);
  const outs = sides
    .filter((d) => outer.has(d.faceId))
    .sort((p, q) => dist(p.center, near) - dist(q.center, near));
  const out = outs[0];
  if (out === undefined) return null;
  const inner = sides.find(
    (d) => d.openingId === out.openingId && d.faceId !== out.faceId && !outer.has(d.faceId),
  );
  if (inner === undefined) return { side: out, roomId: null };
  const face = plan.wallFaces.find((f) => f.id === inner.faceId)!;
  const L = faceLength(face);
  const n = { x: -(face.b.y - face.a.y) / L, y: (face.b.x - face.a.x) / L };
  const probe = (s: number) => ({ x: inner.center.x + n.x * PROBE * s, y: inner.center.y + n.y * PROBE * s });
  return { side: inner, roomId: roomAt(plan, levelId, probe(1)) ?? roomAt(plan, levelId, probe(-1)) };
}

/** Where a device sits in plan mm. */
function positionOf(plan: Plan, device: Device): Pt | null {
  if (device.mount === "ceiling") return device.position;
  const face = plan.wallFaces.find((f) => f.id === device.wallFaceId);
  return face === undefined ? null : pointAlongFace(face, device.offsetMm);
}

/**
 * Where Add switch puts a switch for a light, or null when no wall has room for one.
 *   - Beside a door of the light's room, on its inner face, 150 mm from a jamb on the side with
 *     more free wall (the widest door first, then the nearest to the light).
 *   - A room with no door: its wall nearest the house entrance (a door with an outer face), or
 *     with no entrance, the wall nearest the light.
 *   - An outdoor light: inside, beside the entrance door nearest it, in the room behind it.
 * A spot within 150 mm of another wall device moves on, away from the door, 100 mm at a time.
 */
export function addSwitchSpot(plan: Plan, lightId: string): AddSwitchSpot | null {
  const light = plan.devices.find((d) => d.id === lightId);
  if (light === undefined || kindOf(plan, light) !== "light") return null;
  const space = plan.spaces.find((s) => s.id === light.spaceId);
  if (space === undefined) return null;
  const levelId = space.levelId;
  const lightAt = positionOf(plan, light) ?? { x: 0, y: 0 };
  const door = entrance(plan, levelId, lightAt);
  const outdoor = space.kind === "outdoor";
  const hostId = outdoor ? (door?.roomId ?? null) : space.id;
  if (hostId === null) return null;
  const runs = runsFor(plan, hostId, levelId);
  const runAt = (faceId: string, off: number) =>
    runs.find((r) => r.face.id === faceId && off >= r.s - 1 && off <= r.e + 1);
  const free = (faceId: string, off: number) =>
    !plan.devices.some(
      (d) => d.mount !== "ceiling" && d.wallFaceId === faceId && Math.abs(d.offsetMm - off) < DEVICE_GAP,
    );
  const spot = (faceId: string, off: number, where: AddSwitchSpot["where"]): AddSwitchSpot => ({
    wallFaceId: faceId,
    offsetMm: Math.round(off),
    spaceId: hostId,
    where,
  });
  /** From `off`, step away from the door until a spot is free, within its run. */
  const along = (faceId: string, off: number, dir: number): number | null => {
    const r = runAt(faceId, off);
    if (r === undefined) return null;
    for (let o = off; o >= r.s - 1 && o <= r.e + 1 && Math.abs(o - off) <= 600; o += dir * 100)
      if (free(faceId, o)) return o;
    return null;
  };

  // 1. Beside a door of this room (outdoor: the entrance door, inside).
  const doors = (outdoor ? (door === null ? [] : [door.side]) : doorSides(plan, levelId)).filter((d) =>
    runs.some(
      (r) => r.face.id === d.faceId && r.s <= d.hi + FROM_JAMB + STEP && r.e >= d.lo - FROM_JAMB - STEP,
    ),
  );
  doors.sort(
    (p, q) =>
      q.width - p.width ||
      dist(p.center, lightAt) - dist(q.center, lightAt) ||
      compareIds(p.faceId, q.faceId),
  );
  for (const d of doors) {
    const room = (off: number, side: "lo" | "hi") => {
      const r = runAt(d.faceId, off);
      return r === undefined ? -1 : side === "lo" ? d.lo - r.s : r.e - d.hi;
    };
    const sides = [
      { off: d.lo - FROM_JAMB, dir: -1, room: room(d.lo - FROM_JAMB, "lo") },
      { off: d.hi + FROM_JAMB, dir: 1, room: room(d.hi + FROM_JAMB, "hi") },
    ].sort((p, q) => q.room - p.room);
    for (const side of sides) {
      if (side.room < 0) continue;
      const off = along(d.faceId, side.off, side.dir);
      if (off !== null) return spot(d.faceId, off, outdoor ? "entrance" : "door");
    }
  }

  // 2. No door: the wall nearest the house entrance (or, with none, the light).
  const target = door?.side.center ?? lightAt;
  const spots = runs
    .map((r) => {
      const inset = Math.min(250, (r.e - r.s) / 2);
      const off = Math.min(Math.max(distanceAlongFace(r.face, target), r.s + inset), r.e - inset);
      return { r, off, d: dist(pointAlongFace(r.face, off), target) };
    })
    .sort((p, q) => p.d - q.d || compareIds(p.r.face.id, q.r.face.id));
  for (const s of spots)
    if (free(s.r.face.id, s.off))
      return spot(s.r.face.id, s.off, door === null ? "nearest-wall" : "nearest-entrance");
  return null;
}
