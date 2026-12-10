import { cableCores, type Core } from "./cable-cores.ts";
import { conductors } from "./conductors.ts";
import { deviceBoxId, jointId } from "./derived-ids.ts";
import type { ConductorRole, Joint } from "./derived.ts";
import { compareIds } from "./ids.ts";
import type { Plan } from "./schema.ts";

/*
 * Joints and derived boxes (Milestone 5, PRD #256 stories 11–13; spec "Joints"). Derived tier
 * (ADR-0003), never saved: only Room junction boxes are in the Plan.
 *
 * - One Joint per Circuit per role in each box, so two Circuits are never joined and PE is never
 *   shared. An Ls, Lp or Traveler joins only its own Switched output's: Traveler 1 of switch A meets
 *   Traveler 1 of switch B. A Joint counts every conductor of its role that ends in the box.
 * - Sized by conductors: 2 → Wago-2, 3 → Wago-3, 4–5 → Wago-5; past 5 Wagos are linked by a jumper
 *   (7 → Wago-5 + Wago-3). A conductor alone in a box is capped with a Wago-2.
 * - One derived box per wall device (story 13's table): a hardwired appliance has a Connection box;
 *   a device with two or more cables (mid-chain) a Deep box, where in, out and a lead to the device
 *   meet per role (3 × Wago-3 for a socket); any other a Device box, the cable on its terminals. A
 *   switch has no use for N, so the N of its switch cable is capped. A ceiling light has no box: its
 *   chain is looped through the fitting's terminals. The board is not a box.
 */

/** A box kind: only Room junction boxes are saved; the others are derived per wall device. */
export type BoxKind = "room-junction" | "device" | "deep" | "connection";

/** One box on site: a saved Room junction box, or the box behind a wall device. */
export interface WiringBox {
  /** The saved box's id, or `deviceBoxId(device, kind)` for a derived one. */
  readonly id: string;
  readonly kind: BoxKind;
  readonly spaceId: string;
  /** The device a derived box sits behind; absent on a Room junction box. */
  readonly deviceId?: string;
  /** The Cross-section a Room junction box serves (absent when Cross-sections may mix). */
  readonly crossSectionMm2?: number;
  /** Boxes bought: one 60 mm coupled box per gang for a Device or Deep box, else 1. */
  readonly count: number;
}

export interface BoxesAndJoints {
  /** The saved Room junction boxes, then one derived box per wall device; by id within each. */
  readonly boxes: readonly WiringBox[];
  /** Every Joint, Wago or terminal, by location, Circuit, then role (N, PE, L…, Ls, Lp, Travelers). */
  readonly joints: readonly Joint[];
}

/** The order roles read in a box line: "N 4 → Wago 5 · PE 4 → Wago 5 · L 4 → Wago 5 · Ls 3 → Wago 3". */
export const JOINT_ROLE_ORDER: Readonly<Record<ConductorRole, number>> = {
  N: 0,
  PE: 1,
  L: 2,
  L1: 3,
  L2: 4,
  L3: 5,
  Ls: 6,
  Lp: 7,
  traveler: 8,
};
const LINES: ReadonlySet<ConductorRole> = new Set(["L", "L1", "L2", "L3", "N", "PE"]);

const sizeOf = (conductors: number): 2 | 3 | 5 => (conductors <= 2 ? 2 : conductors === 3 ? 3 : 5);

/**
 * The Wagos a Joint of this many conductors takes: one up to 5; past 5 a Wago-5 holds 4 and a
 * jumper on to the next (spec: 7 → Wago-5 + Wago-3), so `wagos.length - 1` jumpers.
 */
export function wagosFor(conductors: number): (2 | 3 | 5)[] {
  const out: (2 | 3 | 5)[] = [];
  let rest = conductors;
  while (rest > 5) {
    out.push(5);
    rest -= 4;
  }
  out.push(sizeOf(rest));
  return out;
}

const cache = new WeakMap<Plan, BoxesAndJoints>();

/** The Plan's boxes and Joints. Cached per Plan value; pure and the same for its arrays in any order. */
export function boxesAndJoints(plan: Plan): BoxesAndJoints {
  const cached = cache.get(plan);
  if (cached !== undefined) return cached;
  const result = compute(plan);
  cache.set(plan, result);
  return result;
}

interface Ending {
  readonly conductorId: string;
  readonly core: Core;
}

const keyOf = (core: Core) => `${core.circuitId}|${core.role}|${core.outputId ?? ""}|${core.traveler ?? 0}`;

function compute(plan: Plan): BoxesAndJoints {
  const types = new Map(plan.catalog.deviceTypes.map((t) => [t.id, t]));
  const devices = new Map(plan.devices.map((d) => [d.id, d]));
  const typeOf = (id: string) => types.get(devices.get(id)?.type ?? "");
  const roomBoxes = new Map(plan.boxes.map((b) => [b.id, b]));
  const cores = cableCores(plan);
  const wires = conductors(plan);

  // The conductors that end at each box or device (the board is not a box), and the cables.
  const endings = new Map<string, Ending[]>();
  const cablesAt = new Map<string, number>();
  for (const cable of [...plan.cables].sort((a, b) => compareIds(a.id, b.id))) {
    const roles = cores.get(cable.id)?.cores ?? [];
    const list = wires.get(cable.id) ?? [];
    for (const end of [cable.from, cable.to]) {
      if (typeOf(end)?.kind === "board") continue;
      cablesAt.set(end, (cablesAt.get(end) ?? 0) + 1);
      list.forEach((conductor, i) => {
        const core = roles[i];
        if (conductor.spare || core === undefined) return;
        endings.set(end, [...(endings.get(end) ?? []), { conductorId: conductor.id, core }]);
      });
    }
  }

  // The output each light belongs to (the first by id, as the cable roles take it).
  const outputOfLight = new Map<string, string>();
  for (const o of [...plan.switchedOutputs].sort((a, b) => compareIds(a.id, b.id)))
    for (const id of o.lightIds) if (!outputOfLight.has(id)) outputOfLight.set(id, o.id);

  // One derived box per wall device.
  const derived: WiringBox[] = [];
  const boxOfDevice = new Map<string, WiringBox>();
  for (const device of plan.devices) {
    const type = types.get(device.type);
    if (device.mount === "ceiling" || type === undefined || type.kind === "board") continue;
    const ending = device.ending ?? type.ending;
    const kind: BoxKind =
      type.kind === "appliance" && ending === "hardwired"
        ? "connection"
        : (cablesAt.get(device.id) ?? 0) >= 2
          ? "deep"
          : "device";
    const gangs = device.gangs ?? type.gangs;
    const box: WiringBox = {
      id: deviceBoxId(device.id, kind),
      kind,
      spaceId: device.spaceId,
      deviceId: device.id,
      count: kind === "connection" ? 1 : Math.max(1, gangs),
    };
    derived.push(box);
    boxOfDevice.set(device.id, box);
  }

  /** Whether the device itself takes this conductor on a terminal (else it only passes through). */
  const uses = (deviceId: string, core: Core): boolean => {
    const kind = typeOf(deviceId)?.kind;
    if (kind === "switch") return core.role !== "N";
    if (kind === "light")
      return (
        core.role === "N" ||
        core.role === "PE" ||
        (core.role === "Ls" && core.outputId === outputOfLight.get(deviceId))
      );
    return LINES.has(core.role);
  };

  const joints: Joint[] = [];
  for (const [end, list] of endings) {
    const roomBox = roomBoxes.get(end);
    const deviceBox = boxOfDevice.get(end);
    // A ceiling light (no box) loops its conductors through the fitting's terminals.
    const location = roomBox?.id ?? deviceBox?.id ?? end;
    const groups = new Map<string, Ending[]>();
    for (const e of list) groups.set(keyOf(e.core), [...(groups.get(keyOf(e.core)) ?? []), e]);
    for (const group of groups.values()) {
      const core = group[0]!.core;
      const cable = group.length;
      let lead = false;
      let wagos: (2 | 3 | 5)[];
      if (roomBox !== undefined) wagos = wagosFor(cable);
      else if (deviceBox === undefined) wagos = [];
      else if (cable === 1) wagos = uses(end, core) ? [] : [2];
      else {
        lead = uses(end, core);
        wagos = wagosFor(cable + (lead ? 1 : 0));
      }
      joints.push({
        id: "",
        location,
        circuitId: core.circuitId,
        role: core.role,
        ...(core.outputId === undefined ? {} : { outputId: core.outputId }),
        ...(core.traveler === undefined ? {} : { traveler: core.traveler }),
        conductorIds: group.map((e) => e.conductorId),
        lead,
        conductors: cable + (lead ? 1 : 0),
        wagos,
        jumpers: Math.max(0, wagos.length - 1),
      });
    }
  }
  joints.sort(
    (a, b) =>
      compareIds(a.location, b.location) ||
      compareIds(a.circuitId, b.circuitId) ||
      JOINT_ROLE_ORDER[a.role] - JOINT_ROLE_ORDER[b.role] ||
      compareIds(a.outputId ?? "", b.outputId ?? "") ||
      (a.traveler ?? 0) - (b.traveler ?? 0),
  );
  const nth = new Map<string, number>();
  const numbered = joints.map((j): Joint => {
    const key = `${j.location}|${j.circuitId}`;
    const n = (nth.get(key) ?? 0) + 1;
    nth.set(key, n);
    return { ...j, id: jointId(j.location, j.circuitId, n) };
  });

  const rooms: WiringBox[] = plan.boxes.map((b) => ({
    id: b.id,
    kind: "room-junction",
    spaceId: b.spaceId,
    ...(b.crossSectionMm2 === undefined ? {} : { crossSectionMm2: b.crossSectionMm2 }),
    count: 1,
  }));
  const byId = (a: WiringBox, b: WiringBox) => compareIds(a.id, b.id);
  return { boxes: [...rooms.sort(byId), ...derived.sort(byId)], joints: numbered };
}
