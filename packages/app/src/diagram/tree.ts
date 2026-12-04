import {
  boardOrder,
  circuitSummary,
  circuitWiring,
  devicesNotOnACircuit,
  placeholderCableType,
  type Circuit,
  type CircuitSummary,
  type Plan,
} from "@wirepath/engine";
import { t } from "../messages/t.ts";

/*
 * What the Circuit diagram tab shows (PRD #172 stories 23–24), read from the engine: the Circuits
 * in board order, each Circuit's boxes in Feeder / Hub link order with their chains and switches
 * (`circuitWiring`, read from the Cables), and the notes on switching. Nothing here proposes
 * topology; it names and groups what the Plan holds.
 */

type Device = Plan["devices"][number];
type DeviceType = Plan["catalog"]["deviceTypes"][number];

/** A device as the tree names it: "Light 2", "Socket", "Switch, 2 gangs". */
export interface TreeDevice {
  readonly device: Device;
  readonly type: DeviceType;
  /** Its name in its room: "Light 2" (numbered when the room has several). */
  readonly name: string;
  readonly roomName: string;
  readonly gangs: number;
}

export interface TreeChain {
  /** Socket chains (and dedicated devices) show arrows between hops; Light chains do not. */
  readonly kind: "socket" | "light";
  readonly devices: readonly TreeDevice[];
}

export interface TreeBox {
  readonly boxId: string;
  /** "Living box". */
  readonly name: string;
  readonly spaceId: string;
  readonly chains: readonly TreeChain[];
  readonly switches: readonly TreeDevice[];
  /** The muted line under the row: two-way and multi-gang switching, or a split socket chain. */
  readonly note: string | null;
}

export interface TreeCircuit {
  readonly circuit: Circuit;
  readonly summary: CircuitSummary;
  /** "L1 Lighting – Kitchen/Dining". */
  readonly title: string;
  readonly cableName: string | undefined;
  readonly boxes: readonly TreeBox[];
  /** The device on a Direct connection from the board, for a direct Circuit. */
  readonly direct: readonly TreeDevice[];
  readonly devices: number;
  readonly sockets: number;
}

export interface DiagramTree {
  /** The main board's room, or null with no board. */
  readonly boardRoom: string | null;
  readonly circuits: readonly TreeCircuit[];
  readonly notOnCircuit: readonly TreeDevice[];
  /** Lights no switch turns on (on no Switched output with a switch): the amber "no switch" tag. */
  readonly unswitched: ReadonlySet<string>;
}

/** A device's name before numbering: lights, switches and sockets by kind, the rest by type. */
function baseName(type: DeviceType): string {
  switch (type.kind) {
    case "light":
      return t("diagram.light");
    case "switch":
      return t("diagram.switch");
    case "socket":
      return t("diagram.socket");
    case "board":
      return t("diagram.board");
    default:
      return type.name;
  }
}

const cache = new WeakMap<Plan, DiagramTree>();

export function diagramTree(plan: Plan): DiagramTree {
  const cached = cache.get(plan);
  if (cached !== undefined) return cached;
  const types = new Map(plan.catalog.deviceTypes.map((ty) => [ty.id, ty]));
  const spaces = new Map(plan.spaces.map((s) => [s.id, s]));

  // Names, numbered within a room in the Plan's device order.
  const named = new Map<string, TreeDevice>();
  const totals = new Map<string, number>();
  const key = (d: Device, type: DeviceType) => `${d.spaceId}|${baseName(type)}`;
  for (const d of plan.devices) {
    const type = types.get(d.type);
    if (type !== undefined) totals.set(key(d, type), (totals.get(key(d, type)) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  for (const d of plan.devices) {
    const type = types.get(d.type);
    if (type === undefined) continue;
    const k = key(d, type);
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    const name =
      (totals.get(k) ?? 1) > 1 ? t("diagram.numbered", { name: baseName(type), n }) : baseName(type);
    named.set(d.id, {
      device: d,
      type,
      name,
      roomName: spaces.get(d.spaceId)?.name ?? "",
      gangs: d.gangs ?? type.gangs,
    });
  }
  const dev = (id: string) => named.get(id);
  const devs = (ids: readonly string[]) => ids.flatMap((id) => dev(id) ?? []);

  const switchedLights = new Set(
    plan.switchedOutputs.filter((o) => o.switches.length > 0).flatMap((o) => o.lightIds),
  );
  const unswitched = new Set(
    plan.circuits
      .flatMap((c) => c.deviceIds)
      .filter((id) => dev(id)?.type.kind === "light" && !switchedLights.has(id)),
  );

  const boxName = (boxId: string) => {
    const box = plan.boxes.find((b) => b.id === boxId);
    return {
      name: t("diagram.box", { room: spaces.get(box?.spaceId ?? "")?.name ?? "" }),
      spaceId: box?.spaceId ?? "",
    };
  };

  const circuits = boardOrder(plan).map((circuit): TreeCircuit => {
    const summary = circuitSummary(plan, circuit.id)!;
    const wiring = circuitWiring(plan, circuit.id)!;
    const cableId = placeholderCableType(plan.catalog, summary);
    const boxes = wiring.boxIds.map((boxId): TreeBox => {
      const { name, spaceId } = boxName(boxId);
      const chains = wiring.chains
        .filter((c) => c.boxId === boxId)
        .map((c): TreeChain => {
          const devices = devs(c.deviceIds);
          return { kind: devices.every((d) => d.type.kind === "light") ? "light" : "socket", devices };
        })
        .filter((c) => c.devices.length > 0);
      const switches = devs(wiring.switches.filter((s) => s.boxId === boxId).map((s) => s.deviceId));
      return { boxId, name, spaceId, chains, switches, note: noteOf(plan, spaceId, chains, switches, dev) };
    });
    const on = devs(circuit.deviceIds);
    return {
      circuit,
      summary,
      title: `${circuit.label} ${summary.name}`,
      cableName: plan.catalog.cableTypes.find((c) => c.id === cableId)?.name,
      boxes,
      direct: devs(wiring.directDeviceIds),
      devices: on.length,
      sockets: on.filter((d) => d.type.kind === "socket").length,
    };
  });

  const board = plan.devices.find((d) => types.get(d.type)?.kind === "board");
  const tree: DiagramTree = {
    boardRoom: board === undefined ? null : (spaces.get(board.spaceId)?.name ?? ""),
    circuits,
    notOnCircuit: devs(devicesNotOnACircuit(plan).map((d) => d.id)),
    unswitched,
  };
  cache.set(plan, tree);
  return tree;
}

/** A device's name under a box: "Light", or "Hallway light" when it is in another room. */
export function nameUnder(d: TreeDevice, boxSpaceId: string): string {
  if (d.device.spaceId !== boxSpaceId)
    return t("diagram.elsewhere", { room: d.roomName, name: d.name.toLowerCase() });
  if (d.type.kind === "switch" && d.gangs > 1) return t("diagram.gangs", { name: d.name, count: d.gangs });
  return d.name;
}

/**
 * The note under a box row: only for two-way (or more) and multi-gang switching, and for a box
 * with several Socket chains.
 */
function noteOf(
  plan: Plan,
  boxSpaceId: string,
  chains: readonly TreeChain[],
  switches: readonly TreeDevice[],
  dev: (id: string) => TreeDevice | undefined,
): string | null {
  const notes: string[] = [];
  const sockets = chains.filter((c) => c.kind === "socket");
  if (sockets.length > 1) notes.push(t("diagram.chains", { count: sockets.length }));
  const lightsName = (ids: readonly string[]) => {
    const lights = ids.flatMap((id) => dev(id) ?? []);
    if (lights.length === 1) return nameUnder(lights[0]!, boxSpaceId);
    return lights.every((l) => l.device.spaceId === boxSpaceId)
      ? t("diagram.lights")
      : lights.map((l) => nameUnder(l, boxSpaceId)).join(", ");
  };
  const here = new Set(chains.flatMap((c) => c.devices.map((d) => d.device.id)));
  // Two-way and more: a Switched output of this box's lights that several switches control.
  for (const output of plan.switchedOutputs) {
    if (output.switches.length < 2 || !output.lightIds.some((id) => here.has(id))) continue;
    const names = output.switches.map((s) => {
      const sw = dev(s.deviceId);
      if (sw === undefined) return "";
      const name = nameUnder({ ...sw, gangs: 1 }, boxSpaceId);
      return sw.gangs > 1 ? t("diagram.gangOf", { switch: name, gang: s.gang }) : name;
    });
    notes.push(
      t("diagram.switchedBy", {
        lights: lightsName(output.lightIds.filter((id) => here.has(id))),
        switches: names.join(" + "),
        way:
          output.switches.length === 2
            ? t("diagram.twoWay")
            : t("diagram.nWay", { count: output.switches.length }),
      }),
    );
  }
  // Multi-gang switches: what each gang turns on.
  const multi = switches.filter((s) => s.gangs > 1);
  for (const sw of multi) {
    const parts = Array.from({ length: sw.gangs }, (_, i) => {
      const gang = i + 1;
      const output = plan.switchedOutputs.find((o) =>
        o.switches.some((s) => s.deviceId === sw.device.id && s.gang === gang),
      );
      return output === undefined || output.lightIds.length === 0
        ? t("diagram.gangUnlinked", { gang })
        : t("diagram.gangSwitched", { lights: lightsName(output.lightIds), gang });
    });
    const text = parts.join(" · ");
    notes.push(multi.length > 1 ? t("diagram.switchNotes", { switch: sw.name, notes: text }) : text);
  }
  return notes.length === 0 ? null : notes.join("; ");
}
