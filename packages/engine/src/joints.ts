import { cableCores, type Core } from "./cable-cores.ts";
import { conductors } from "./conductors.ts";
import { deviceBoxId, jointId } from "./derived-ids.ts";
import type { ConductorRole, Joint, WagoSize } from "./derived.ts";
import { compareIds } from "./ids.ts";
import type { Plan } from "./schema.ts";

/*
 * Joints and derived boxes (Milestone 5, PRD #256 stories 11–13; spec "Joints"). Derived tier
 * (ADR-0003), never saved: only Room junction boxes are in the Plan.
 *
 * - One Joint per Circuit per role in each box, so two Circuits are never joined and PE is never
 *   shared. An Ls, Lp or Traveler joins only its own Switched output's: Traveler 1 of switch A meets
 *   Traveler 1 of switch B. A Joint counts every conductor of its role that ends in the box.
 * - Sized by conductors: 2 → Wago-2, 3 → Wago-3, 4–5 → Wago-5; past 5 Wagos are linked by a jumper,
 *   which takes a slot in each (7 → Wago-5 + Wago-5). A conductor alone in a box is capped with a Wago-2.
 * - One derived box per wall device (story 13's table): a hardwired appliance has a Connection box;
 *   a device with cables to two or more ends (mid-chain) a Deep box, where in, out and a lead to the
 *   device meet per role (3 × Wago-3 for a socket); any other a Device box, the cable on its
 *   terminals. A switch has no use for N, so the N of its switch cable is capped. Along a Light
 *   chain the conductors loop through the light's terminals (a wall light mid-chain still gets a
 *   Deep box); a ceiling light has no box at all. The board is not a box.
 * - Wiring has one box per wall device; the BOM buys one 60 mm coupled box per gang (`count`).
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

const sizeOf = (conductors: number): WagoSize => (conductors <= 2 ? 2 : conductors === 3 ? 3 : 5);

/**
 * The Wagos a Joint of this many conductors takes: one up to 5; past 5 Wagos are linked by
 * jumpers, and a jumper takes a slot in each Wago it links. The first Wago-5 holds 4 conductors,
 * a middle one 3, and the last the rest plus its jumper end (6 → Wago-5 + Wago-3, 7 → Wago-5 +
 * Wago-5), so `wagos.length - 1` jumpers.
 */
export function wagosFor(conductors: number): WagoSize[] {
  if (conductors <= 5) return [sizeOf(conductors)];
  const out: WagoSize[] = [5];
  let rest = conductors - 4;
  while (rest > 4) {
    out.push(5);
    rest -= 3;
  }
  out.push(sizeOf(rest + 1));
  return out;
}

const cache = new WeakMap<Plan, BoxesAndJoints>();

/** The Plan's boxes and Joints. Cached per Plan value; pure and the same for its arrays in any order. */
export function boxesAndJoints(plan: Plan): BoxesAndJoints {
  const cached = cache.get(plan);
  if (cached !== undefined) return cached;
  const result = compute(plan, null);
  cache.set(plan, result);
  return result;
}

/**
 * The boxes and Joints of only these cables (the BOM's routed ones): the others' conductors join
 * nothing and make no device mid-chain, and a Room junction box none of them reaches is left out.
 * Every wall device keeps its box. Core roles still come from the whole Plan.
 */
export function boxesAndJointsOf(plan: Plan, cableIds: ReadonlySet<string>): BoxesAndJoints {
  return compute(plan, cableIds);
}

interface Ending {
  readonly conductorId: string;
  readonly core: Core;
}

const keyOf = (core: Core) => `${core.circuitId}|${core.role}|${core.outputId ?? ""}|${core.traveler ?? 0}`;

function compute(plan: Plan, only: ReadonlySet<string> | null): BoxesAndJoints {
  const types = new Map(plan.catalog.deviceTypes.map((t) => [t.id, t]));
  const devices = new Map(plan.devices.map((d) => [d.id, d]));
  const typeOf = (id: string) => types.get(devices.get(id)?.type ?? "");
  const roomBoxes = new Map(plan.boxes.map((b) => [b.id, b]));
  const cores = cableCores(plan);
  const wires = conductors(plan);

  // The conductors that end at each box or device (the board is not a box), and the far end of
  // each cable there (parallel overflow cables share theirs, so they do not make a device mid-chain).
  const endings = new Map<string, Ending[]>();
  const farEnds = new Map<string, Set<string>>();
  const counted = plan.cables.filter((c) => only === null || only.has(c.id));
  for (const cable of counted.sort((a, b) => compareIds(a.id, b.id))) {
    const roles = cores.get(cable.id)?.cores ?? [];
    const list = wires.get(cable.id) ?? [];
    for (const [end, far] of [
      [cable.from, cable.to],
      [cable.to, cable.from],
    ] as const) {
      if (typeOf(end)?.kind === "board") continue;
      farEnds.set(end, (farEnds.get(end) ?? new Set()).add(far));
      list.forEach((conductor, i) => {
        const core = roles[i];
        if (conductor.spare || core === undefined) return;
        endings.set(end, [...(endings.get(end) ?? []), { conductorId: conductor.id, core }]);
      });
    }
  }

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
        : (farEnds.get(device.id)?.size ?? 0) >= 2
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

  /** Whether a socket, appliance or switch takes this conductor on a terminal (else it passes through). */
  const uses = (deviceId: string, core: Core): boolean =>
    typeOf(deviceId)?.kind === "switch" ? core.role !== "N" : LINES.has(core.role);

  const joints: Omit<Joint, "id">[] = [];
  for (const [end, list] of endings) {
    const roomBox = roomBoxes.get(end);
    const deviceBox = boxOfDevice.get(end);
    // A ceiling light has no box: its Joints are at the fitting's terminals.
    const location = roomBox?.id ?? deviceBox?.id ?? end;
    const light = typeOf(end)?.kind === "light";
    const groups = new Map<string, Ending[]>();
    for (const e of list) groups.set(keyOf(e.core), [...(groups.get(keyOf(e.core)) ?? []), e]);
    for (const group of groups.values()) {
      const core = group[0]!.core;
      const ending = group.length;
      let lead = false;
      let wagos: WagoSize[];
      if (roomBox !== undefined) wagos = wagosFor(ending);
      else if (light) wagos = [];
      else if (ending === 1) wagos = uses(end, core) ? [] : [2];
      else {
        lead = uses(end, core);
        wagos = wagosFor(ending + (lead ? 1 : 0));
      }
      joints.push({
        location,
        circuitId: core.circuitId,
        role: core.role,
        ...(core.outputId === undefined ? {} : { outputId: core.outputId }),
        ...(core.traveler === undefined ? {} : { traveler: core.traveler }),
        conductorIds: group.map((e) => e.conductorId),
        lead,
        conductors: ending + (lead ? 1 : 0),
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
    return { id: jointId(j.location, j.circuitId, n), ...j };
  });

  const reached = new Set(counted.flatMap((c) => [c.from, c.to]));
  const rooms: WiringBox[] = plan.boxes
    .filter((b) => only === null || reached.has(b.id))
    .map((b) => ({
      id: b.id,
      kind: "room-junction",
      spaceId: b.spaceId,
      ...(b.crossSectionMm2 === undefined ? {} : { crossSectionMm2: b.crossSectionMm2 }),
      count: 1,
    }));
  const byId = (a: WiringBox, b: WiringBox) => compareIds(a.id, b.id);
  return { boxes: [...rooms.sort(byId), ...derived.sort(byId)], joints: numbered };
}
