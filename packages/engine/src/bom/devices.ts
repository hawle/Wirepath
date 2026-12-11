import { DEVICE_BOX_PITCH_MM, framePositions, groupMembers } from "../device-groups.ts";
import { compareIds } from "../ids.ts";
import type { BoxesAndJoints, BoxKind } from "../joints.ts";
import type { DeviceGroupAlignment, Plan } from "../schema.ts";

/*
 * The BOM's Boxes and devices section (PRD #256 story 19, spec "Bill of materials"): every box and
 * device to buy. Boxes come from the routed cables' wiring (`boxesAndJointsOf`): an unrouted cable
 * makes no device mid-chain and a Room junction box only it reaches is not counted. Devices are
 * counted whether routed or not.
 *
 * - Boxes by kind: Device and Deep boxes one per gang (60 mm coupled boxes), Connection and Room
 *   junction boxes one each.
 * - Frames on rows of their own by positions, the inserts apart: every insert sits in a frame
 *   (`framePositions`). A plain socket or switch has a frame of its gangs, a socket-ending appliance
 *   one for its socket; a Horizontal Device group has one frame with a position per gang of its
 *   inserts; Vertical members whose boxes touch (heights exactly one box pitch apart) share a
 *   vertical frame, the others get one each. A wall light or hardwired appliance has none.
 * - Sockets by gang count (the inserts); a socket-ending appliance (a dishwasher) takes a socket.
 * - Switches by kind: a pushbutton (every switch of an Impulse relay output), two-way (a switch of a
 *   Switched output with travelers and two or more switches), else N-gang. One kind per device;
 *   a pushbutton wins over two-way.
 * - Lights as "light outlet" (no fittings), ceiling or wall.
 * - IP44 (or better) devices are rows of their own. A hardwired appliance has only its Connection box.
 */

export const BOX_KIND_ORDER: readonly BoxKind[] = ["room-junction", "device", "deep", "connection"];

export interface BoxRow {
  readonly kind: BoxKind;
  /** Boxes to buy. */
  readonly count: number;
}

export type DeviceRowKind = "socket" | "switch" | "light";
/** `gang` = a plain N-gang switch or socket; `outlet` = a light outlet. */
export type DeviceRowVariant = "gang" | "two-way" | "intermediate" | "pushbutton" | "outlet";

export interface DeviceRow {
  readonly kind: DeviceRowKind;
  readonly variant: DeviceRowVariant;
  /** Gangs of each device in the row (1 for an outlet). */
  readonly gangs: number;
  /** IP rating 44 or higher. */
  readonly ip44: boolean;
  readonly count: number;
  /** The devices counted, by id. */
  readonly deviceIds: readonly string[];
}

export interface FrameRow {
  /** Positions of each frame in the row (one per gang). */
  readonly positions: number;
  /**
   * `horizontal` = positions side by side (or one position), `vertical` = one above the other,
   * like a Device group's Alignment. A one-position frame is always `horizontal`.
   */
  readonly orientation: DeviceGroupAlignment;
  /** A frame with an IP44 (or better) device in it. */
  readonly ip44: boolean;
  /** Frames to buy. */
  readonly count: number;
  /** The devices whose inserts sit in these frames (sockets, switches, socket-ending appliances), by id. */
  readonly deviceIds: readonly string[];
}

export interface DevicesSection {
  /** Kinds with at least one box, in `BOX_KIND_ORDER`. */
  readonly boxes: readonly BoxRow[];
  /** All boxes to buy (the totals cell "Boxes"). */
  readonly totalBoxes: number;
  /** Frames by positions; a vertical frame after a horizontal one; IP44 after plain. */
  readonly frames: readonly FrameRow[];
  readonly totalFrames: number;
  /** Sockets, switches, then lights; by kind and gangs within; an IP44 row after its plain row. */
  readonly devices: readonly DeviceRow[];
  readonly totalDevices: number;
}

const KIND_RANK: Record<DeviceRowKind, number> = { socket: 0, switch: 1, light: 2 };
const VARIANT_RANK: Record<DeviceRowVariant, number> = {
  gang: 0,
  "two-way": 1,
  intermediate: 2,
  pushbutton: 3,
  outlet: 4,
};

interface Frame {
  readonly positions: number;
  readonly orientation: DeviceGroupAlignment;
  readonly ip44: boolean;
  readonly ids: readonly string[];
}

/** The frames of the plan's inserts (`framePositions`): one entry per frame to buy. */
function framesOf(plan: Plan): Frame[] {
  const types = new Map(plan.catalog.deviceTypes.map((t) => [t.id, t]));
  type Device = Plan["devices"][number];
  const frames: Frame[] = [];
  const make = (members: readonly Device[], orientation: DeviceGroupAlignment) => {
    const parts = members.filter((d) => framePositions(plan, d) > 0);
    if (parts.length === 0) return;
    frames.push({
      positions: parts.reduce((s, d) => s + framePositions(plan, d), 0),
      orientation: parts.length > 1 ? orientation : "horizontal",
      ip44: parts.some((d) => (d.ipRating ?? types.get(d.type)?.ipRating ?? 0) >= 44),
      ids: parts.map((d) => d.id),
    });
  };
  const grouped = new Set<string>();
  for (const group of plan.deviceGroups) {
    const members = groupMembers(plan, group);
    for (const m of members) grouped.add(m.id);
    if (group.alignment === "horizontal") {
      make(members, "horizontal");
      continue;
    }
    // Vertical: from the floor up, a chain whose heights differ by exactly one box pitch is one frame.
    const rising = members
      .filter((m) => framePositions(plan, m) > 0)
      .sort((a, b) => a.heightMm - b.heightMm || compareIds(a.id, b.id));
    let chain: typeof rising = [];
    for (const m of rising) {
      const last = chain[chain.length - 1];
      if (last !== undefined && m.heightMm - last.heightMm !== DEVICE_BOX_PITCH_MM) {
        make(chain, "vertical");
        chain = [];
      }
      chain.push(m);
    }
    make(chain, "vertical");
  }
  for (const d of plan.devices) if (!grouped.has(d.id)) make([d], "horizontal");
  return frames;
}

export function devicesSection(plan: Plan, wiring: BoxesAndJoints): DevicesSection {
  const byKind = new Map<BoxKind, number>();
  for (const box of wiring.boxes) byKind.set(box.kind, (byKind.get(box.kind) ?? 0) + box.count);
  const boxes = BOX_KIND_ORDER.flatMap((kind) => {
    const count = byKind.get(kind) ?? 0;
    return count === 0 ? [] : [{ kind, count }];
  });

  const types = new Map(plan.catalog.deviceTypes.map((t) => [t.id, t]));
  const pushbuttons = new Set<string>();
  const twoWay = new Set<string>();
  const intermediate = new Set<string>();
  for (const output of plan.switchedOutputs) {
    const ids = new Set(output.switches.map((s) => s.deviceId));
    if (output.mode === "impulse-relay") for (const id of ids) pushbuttons.add(id);
    else if (ids.size >= 2) {
      for (const id of ids) twoWay.add(id);
      // Traveler order (as in cable-cores): the gangs between the two ends are intermediate.
      const order = [...output.switches].sort(
        (a, b) => compareIds(a.deviceId, b.deviceId) || a.gang - b.gang,
      );
      for (const s of order.slice(1, -1)) intermediate.add(s.deviceId);
    }
  }

  const rows = new Map<string, { row: Omit<DeviceRow, "count" | "deviceIds">; ids: string[] }>();
  for (const device of plan.devices) {
    const type = types.get(device.type);
    if (type === undefined) continue;
    const ending = device.ending ?? type.ending;
    const kind: DeviceRowKind | null =
      type.kind === "socket" || (type.kind === "appliance" && ending === "socket")
        ? "socket"
        : type.kind === "switch"
          ? "switch"
          : type.kind === "light"
            ? "light"
            : null;
    if (kind === null) continue;
    const variant: DeviceRowVariant =
      kind === "light"
        ? "outlet"
        : kind === "switch" && pushbuttons.has(device.id)
          ? "pushbutton"
          : kind === "switch" && intermediate.has(device.id)
            ? "intermediate"
            : kind === "switch" && twoWay.has(device.id)
              ? "two-way"
              : "gang";
    const gangs = kind === "light" ? 1 : (device.gangs ?? type.gangs);
    const ip44 = (device.ipRating ?? type.ipRating) >= 44;
    const key = `${kind}|${variant}|${gangs}|${ip44}`;
    const entry = rows.get(key);
    if (entry === undefined) rows.set(key, { row: { kind, variant, gangs, ip44 }, ids: [device.id] });
    else entry.ids.push(device.id);
  }
  const devices = [...rows.values()]
    .map(({ row, ids }) => ({ ...row, count: ids.length, deviceIds: ids.sort(compareIds) }))
    .sort(
      (a, b) =>
        KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
        VARIANT_RANK[a.variant] - VARIANT_RANK[b.variant] ||
        a.gangs - b.gangs ||
        Number(a.ip44) - Number(b.ip44),
    );
  const frameRows = new Map<string, { frame: Frame; ids: string[]; count: number }>();
  for (const f of framesOf(plan)) {
    const key = `${f.positions}|${f.orientation}|${f.ip44}`;
    const entry = frameRows.get(key);
    if (entry === undefined) frameRows.set(key, { frame: f, ids: [...f.ids], count: 1 });
    else {
      entry.count += 1;
      entry.ids.push(...f.ids);
    }
  }
  const frames: FrameRow[] = [...frameRows.values()]
    .map(({ frame, ids, count }) => ({
      positions: frame.positions,
      orientation: frame.orientation,
      ip44: frame.ip44,
      count,
      deviceIds: ids.sort(compareIds),
    }))
    .sort(
      (a, b) =>
        a.positions - b.positions ||
        Number(a.orientation === "vertical") - Number(b.orientation === "vertical") ||
        Number(a.ip44) - Number(b.ip44),
    );
  return {
    boxes,
    totalBoxes: boxes.reduce((s, b) => s + b.count, 0),
    frames,
    totalFrames: frames.reduce((s, f) => s + f.count, 0),
    devices,
    totalDevices: devices.reduce((s, d) => s + d.count, 0),
  };
}
