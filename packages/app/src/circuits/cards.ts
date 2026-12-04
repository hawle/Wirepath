import {
  boardOrder,
  circuitSummary,
  placeholderCableType,
  type Circuit,
  type CircuitSummary,
  type Plan,
} from "@wirepath/engine";

type Device = Plan["devices"][number];
type DeviceType = Plan["catalog"]["deviceTypes"][number];

/** One device as a card shows it. */
export interface CardDevice {
  readonly device: Device;
  readonly type: DeviceType;
  readonly roomName: string;
}

/** A room's devices on one card. */
export interface RoomRow {
  readonly spaceId: string;
  readonly roomName: string;
  readonly devices: readonly CardDevice[];
}

export interface CircuitCard {
  readonly circuit: Circuit;
  readonly summary: CircuitSummary;
  /** The placeholder cable's catalog name, e.g. "NYM-J 3×1.5"; undefined when the catalog has none. */
  readonly cableName: string | undefined;
  readonly devices: readonly CardDevice[];
  readonly rooms: readonly RoomRow[];
}

/** The Circuits tab's content: three columns and the devices on no Circuit. */
export interface CircuitCards {
  readonly lights: readonly CircuitCard[];
  readonly sockets: readonly CircuitCard[];
  /** Dedicated and direct Circuits: one device each. */
  readonly appliances: readonly CircuitCard[];
  readonly off: readonly RoomRow[];
  readonly offCount: number;
}

/** Within a room: lights, then sockets, appliances, switches. */
const KIND_ORDER: Record<DeviceType["kind"], number> = {
  light: 0,
  socket: 1,
  appliance: 2,
  switch: 3,
  board: 4,
};

/** Rows by room, in the order the rooms were drawn, each room's devices by kind. */
function byRoom(plan: Plan, devices: readonly CardDevice[]): RoomRow[] {
  return plan.spaces.flatMap((space): RoomRow[] => {
    const here = devices
      .filter((d) => d.device.spaceId === space.id)
      .sort((a, b) => KIND_ORDER[a.type.kind] - KIND_ORDER[b.type.kind]);
    return here.length === 0 ? [] : [{ spaceId: space.id, roomName: space.name, devices: here }];
  });
}

const cache = new WeakMap<Plan, CircuitCards>();

/** What the Circuits tab shows for a Plan, worked out from the engine's Circuits. */
export function circuitCards(plan: Plan): CircuitCards {
  const cached = cache.get(plan);
  if (cached !== undefined) return cached;
  const types = new Map(plan.catalog.deviceTypes.map((t) => [t.id, t]));
  const spaces = new Map(plan.spaces.map((s) => [s.id, s]));
  const cardDevice = (device: Device): CardDevice[] => {
    const type = types.get(device.type);
    return type === undefined ? [] : [{ device, type, roomName: spaces.get(device.spaceId)?.name ?? "" }];
  };
  const devices = new Map(plan.devices.map((d) => [d.id, d]));
  const cards = boardOrder(plan).map((circuit): CircuitCard => {
    const summary = circuitSummary(plan, circuit.id)!;
    const on = circuit.deviceIds.flatMap((id) => {
      const device = devices.get(id);
      return device === undefined ? [] : cardDevice(device);
    });
    const cableId = placeholderCableType(plan.catalog, summary);
    return {
      circuit,
      summary,
      cableName: plan.catalog.cableTypes.find((c) => c.id === cableId)?.name,
      devices: on,
      rooms: byRoom(plan, on),
    };
  });
  const onCircuit = new Set(plan.circuits.flatMap((c) => c.deviceIds));
  const off = plan.devices
    .filter((d) => !onCircuit.has(d.id) && types.get(d.type)?.kind !== "board")
    .flatMap(cardDevice);
  const result: CircuitCards = {
    lights: cards.filter((c) => c.summary.feeds === "lights"),
    sockets: cards.filter((c) => c.summary.feeds === "sockets"),
    appliances: cards.filter((c) => c.summary.feeds === "dedicated" || c.summary.feeds === "direct"),
    off: byRoom(plan, off),
    offCount: off.length,
  };
  cache.set(plan, result);
  return result;
}
