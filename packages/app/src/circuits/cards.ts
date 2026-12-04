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

type Device = Plan["devices"][number];
type DeviceType = Plan["catalog"]["deviceTypes"][number];

/** One device as a card shows it. */
export interface CardDevice {
  readonly device: Device;
  readonly type: DeviceType;
  readonly roomName: string;
  /** The user put it on its Circuit by hand. */
  readonly pinned: boolean;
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
  /** Its code and name, e.g. "L1 Lighting – Kitchen/Dining". */
  readonly title: string;
  readonly sockets: number;
  /** Its Room junction boxes. */
  readonly boxes: number;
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
  readonly notOnCircuit: readonly RoomRow[];
  readonly notOnCircuitCount: number;
  /** Devices the user moved by hand: the count beside Back to suggestions. */
  readonly pinnedCount: number;
}

/** Within a room: lights, then sockets, appliances, switches. */
const KIND_ORDER: Record<DeviceType["kind"], number> = {
  light: 0,
  socket: 1,
  appliance: 2,
  switch: 3,
  board: 4,
};

/**
 * Rows by room, each room's devices by kind: rooms in `first` order (a Circuit's cable order), then
 * the rest in the order the rooms were drawn.
 */
function byRoom(plan: Plan, devices: readonly CardDevice[], first: readonly string[] = []): RoomRow[] {
  const rank = (id: string) => (first.includes(id) ? first.indexOf(id) : first.length);
  const spaces = [...plan.spaces].sort((a, b) => rank(a.id) - rank(b.id));
  return spaces.flatMap((space): RoomRow[] => {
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
  const pins = new Set(plan.circuits.flatMap((c) => c.pinnedDeviceIds));
  const cardDevice = (device: Device): CardDevice[] => {
    const type = types.get(device.type);
    return type === undefined
      ? []
      : [{ device, type, roomName: spaces.get(device.spaceId)?.name ?? "", pinned: pins.has(device.id) }];
  };
  const devices = new Map(plan.devices.map((d) => [d.id, d]));
  const cards = boardOrder(plan).map((circuit): CircuitCard => {
    const summary = circuitSummary(plan, circuit.id)!;
    const on = circuit.deviceIds.flatMap((id) => {
      const device = devices.get(id);
      return device === undefined ? [] : cardDevice(device);
    });
    const cableId = placeholderCableType(plan.catalog, summary);
    // Rooms in cable order: the order the Circuit visits its boxes' devices.
    const wiring = circuitWiring(plan, circuit.id)!;
    const visited = wiring.boxIds.flatMap((boxId) => [
      ...wiring.chains.filter((c) => c.boxId === boxId).flatMap((c) => c.deviceIds),
      ...wiring.switches.filter((s) => s.boxId === boxId).map((s) => s.deviceId),
    ]);
    const roomOrder = [...new Set(visited.flatMap((id) => devices.get(id)?.spaceId ?? []))];
    return {
      circuit,
      summary,
      title: `${circuit.label} ${summary.name}`,
      sockets: on.filter((d) => d.type.kind === "socket").length,
      boxes: wiring.boxIds.length,
      cableName: plan.catalog.cableTypes.find((c) => c.id === cableId)?.name,
      devices: on,
      rooms: byRoom(plan, on, roomOrder),
    };
  });
  const off = devicesNotOnACircuit(plan).flatMap(cardDevice);
  const result: CircuitCards = {
    lights: cards.filter((c) => c.summary.feeds === "lights"),
    sockets: cards.filter((c) => c.summary.feeds === "sockets"),
    appliances: cards.filter((c) => c.summary.feeds === "dedicated" || c.summary.feeds === "direct"),
    notOnCircuit: byRoom(plan, off),
    notOnCircuitCount: off.length,
    pinnedCount: pins.size,
  };
  cache.set(plan, result);
  return result;
}
