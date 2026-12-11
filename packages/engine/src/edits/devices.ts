import {
  deviceGroupOf,
  deviceGroupSlot,
  framePositions,
  groupPlacements,
  joinedGroups,
  type GroupMoveRefusal,
  type GroupSlotRefusal,
} from "../device-groups.ts";
import { assignDeviceSpaces } from "../devices.ts";
import { nextId } from "../ids.ts";
import { faceLength, openingAt } from "../openings.ts";
import { removeObjects } from "../references.ts";
import { outerWallFaceIds } from "../rooms.ts";
import type { DeviceGroup, Plan } from "../schema.ts";
import { EditError, requireLevel, type EditHandlers } from "./common.ts";

type Device = Plan["devices"][number];
type DeviceType = Plan["catalog"]["deviceTypes"][number];
type Pt = { x: number; y: number };

/** Where a wall or exterior-wall device is: its face, the offset along it, the height above the floor. */
interface WallPlacement {
  wallFaceId: string;
  offsetMm: number;
  heightMm: number;
}

function requireType(plan: Plan, typeId: string): DeviceType {
  const type = plan.catalog.deviceTypes.find((t) => t.id === typeId);
  if (type === undefined) throw new EditError(`device type ${typeId} does not exist`);
  return type;
}

function requireWholeMm(what: string, ...values: number[]) {
  if (!values.every(Number.isInteger)) throw new EditError(`a device's ${what} must be whole millimetres`);
}

/** Refuse a ceiling device at a position that is not whole millimetres. */
function checkCeiling(position: Pt) {
  requireWholeMm("position", position.x, position.y);
}

/**
 * Refuse a wall or exterior-wall device that does not fit where it is: its face must exist and be
 * an inner face (wall) or an outer one (exterior wall), the offset must lie on the face, the
 * height between the floor and the ceiling, and it must not stand inside an Opening.
 */
function checkWall(plan: Plan, mount: "wall" | "exterior-wall", at: WallPlacement) {
  const face = plan.wallFaces.find((f) => f.id === at.wallFaceId);
  if (face === undefined) throw new EditError(`Wall face ${at.wallFaceId} does not exist`);
  requireWholeMm("offset and height", at.offsetMm, at.heightMm);
  const outer = outerWallFaceIds(plan, face.levelId).has(face.id);
  if (mount === "wall" && outer) throw new EditError("a wall device goes on an inner Wall face");
  if (mount === "exterior-wall" && !outer)
    throw new EditError("an exterior-wall device goes on an outer Wall face");
  if (at.offsetMm < 0 || at.offsetMm > faceLength(face) + 1)
    throw new EditError("the device is not on the Wall face");
  const level = requireLevel(plan, face.levelId);
  if (at.heightMm < 0 || at.heightMm > level.ceilingHeightMm) {
    throw new EditError("a device sits between the floor and the ceiling");
  }
  const opening = openingAt(plan, at.wallFaceId, at.offsetMm, at.heightMm);
  if (opening !== undefined) throw new EditError(`that spot is inside the Opening ${opening.id}`);
}

/** The catalog values a device may override, with what each may hold. */
interface DeviceOverrides {
  gangs?: number | null;
  designLoadW?: number | null;
  continuous?: boolean | null;
  ipRating?: number | null;
  dedicated?: boolean | null;
  direct?: boolean | null;
  ending?: "socket" | "hardwired" | null;
}

const OVERRIDE_KEYS = [
  "gangs",
  "designLoadW",
  "continuous",
  "ipRating",
  "dedicated",
  "direct",
  "ending",
] as const;

/** Refuse an override value the catalog field could not hold. */
function checkOverride(key: (typeof OVERRIDE_KEYS)[number], value: number | boolean | string) {
  const bad = (what: string) => new EditError(`a device's ${key} must be ${what}`);
  if (key === "gangs" && !(Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 4))
    throw bad("a whole number from 1 to 4");
  if (key === "designLoadW" && !(Number.isInteger(value) && (value as number) >= 0))
    throw bad("a whole number of watts, zero or more");
  if (key === "ipRating" && !Number.isInteger(value)) throw bad("a whole number");
  if ((key === "continuous" || key === "dedicated" || key === "direct") && typeof value !== "boolean")
    throw bad("true or false");
  if (key === "ending" && value !== "socket" && value !== "hardwired") throw bad("socket or hardwired");
}

/**
 * The device with the given overrides applied: a value sets it, `null` clears it, and a value
 * equal to the catalog type's own is not an override, so it clears it too.
 */
function withOverrides(device: Device, type: DeviceType | undefined, overrides: DeviceOverrides): Device {
  const next: Record<string, unknown> = { ...device };
  for (const key of OVERRIDE_KEYS) {
    const value = overrides[key];
    if (value === undefined) continue;
    if (value !== null) checkOverride(key, value);
    if (value === null || value === type?.[key]) delete next[key];
    else next[key] = value;
  }
  return next as Device;
}

/** Refuse a mount the type does not allow. */
function checkMount(type: DeviceType, mount: Device["mount"]) {
  if (!type.mounts.includes(mount)) throw new EditError(`${type.name} cannot be mounted on ${mount}`);
}

/** What a refused Device group slot says. */
const SLOT_REFUSALS: Record<GroupSlotRefusal, string> = {
  "frame-full": "a frame holds 5 positions at most",
  "no-room": "there is no free spot beside that device",
  "not-groupable": "only sockets and switches on a wall go into a Device group",
};

/** What a refused move of a Device group member says. */
const MOVE_REFUSALS: Record<GroupMoveRefusal, string> = {
  overlap: "that height hits another device of its Device group",
  "frame-full": SLOT_REFUSALS["frame-full"],
};

/**
 * The Plan with a Device group member `updated` (its new spot and overrides) and the rest of its
 * group moved with it (`groupPlacements`): every member's spot is checked like a lone device's.
 */
function withGroupMoved(
  plan: Plan,
  group: DeviceGroup,
  updated: Extract<Device, { mount: "wall" | "exterior-wall" }>,
): Plan {
  const spot = { wallFaceId: updated.wallFaceId, offsetMm: updated.offsetMm, heightMm: updated.heightMm };
  const placed = groupPlacements(plan, group, updated.id, { spot, positions: framePositions(plan, updated) });
  if (!placed.ok) throw new EditError(MOVE_REFUSALS[placed.reason]);
  const devices = plan.devices.map((d) => {
    const at = placed.spots.get(d.id);
    if (at === undefined || d.mount === "ceiling") return d;
    const own = d.id === updated.id ? updated : d;
    if (own.wallFaceId === at.wallFaceId && own.offsetMm === at.offsetMm && own.heightMm === at.heightMm)
      return own;
    checkWall(plan, own.mount, at);
    return { ...own, ...at };
  });
  const same = placed.deviceIds.every((id, i) => group.deviceIds[i] === id);
  const deviceGroups = same
    ? plan.deviceGroups
    : plan.deviceGroups.map((g) => (g === group ? { ...g, deviceIds: [...placed.deviceIds] } : g));
  return { ...plan, devices, deviceGroups };
}

/** Whether a device of a board type is already placed: a project has exactly one main board. */
function hasBoard(plan: Plan): boolean {
  const boards = new Set(plan.catalog.deviceTypes.filter((t) => t.kind === "board").map((t) => t.id));
  return plan.devices.some((d) => boards.has(d.type));
}

export const deviceEdits = {
  /**
   * Place a device of a catalog type, with the next `device-<n>` ID. A ceiling device (of a type
   * that allows it) stands at a plan position on a Level, at that Level's ceiling. A wall or
   * exterior-wall device hangs on a Wall face at an offset along it and a height above the floor,
   * the type's default height unless given: wall on an inner face, exterior wall on an outer one.
   * Refused for a mount the type does not allow, a spot off the face, and a spot inside an Opening
   * (counting height: below a sill is fine). The device's Space is derived.
   *
   * `groupWith` puts a wall device into the Device group of that device on the same face, or
   * starts one with it: it takes the slot `deviceGroupSlot` finds (`offsetMm` only says which
   * side, and no height is given). Refused when there is no slot (a full frame, no room).
   */
  addDevice(
    plan: Plan,
    data: { deviceType: string } & (
      | { mount: "ceiling"; levelId: string; position: Pt }
      | {
          mount: "wall" | "exterior-wall";
          wallFaceId: string;
          offsetMm: number;
          heightMm?: number;
          groupWith?: string;
        }
    ),
  ): Plan {
    const type = requireType(plan, data.deviceType);
    checkMount(type, data.mount);
    if (type.kind === "board" && hasBoard(plan))
      throw new EditError("the project already has its main board");
    const counters = { ...plan.counters };
    const id = nextId(counters, "device");
    let device: Device;
    if (data.mount === "ceiling") {
      requireLevel(plan, data.levelId);
      checkCeiling(data.position);
      const outdoor = plan.spaces.find((s) => s.kind === "outdoor" && s.levelId === data.levelId);
      if (outdoor === undefined) throw new EditError(`level ${data.levelId} has no Outdoor area`);
      device = {
        id,
        type: type.id,
        spaceId: outdoor.id,
        mount: "ceiling",
        position: { x: data.position.x, y: data.position.y },
      };
    } else if (data.groupWith !== undefined) {
      const withId = data.groupWith;
      const target = plan.devices.find((d) => d.id === withId);
      if (target === undefined) throw new EditError(`device ${withId} does not exist`);
      if (target.mount === "ceiling" || target.wallFaceId !== data.wallFaceId)
        throw new EditError(`device ${withId} is not on Wall face ${data.wallFaceId}`);
      if (data.heightMm !== undefined)
        throw new EditError("a device placed into a Device group takes its slot's height: give none");
      const slot = deviceGroupSlot(plan, { deviceType: type.id }, withId, data.offsetMm);
      if (!slot.ok) throw new EditError(SLOT_REFUSALS[slot.reason]);
      checkWall(plan, data.mount, slot.spot);
      device = { id, type: type.id, spaceId: target.spaceId, mount: data.mount, ...slot.spot };
      const deviceGroups = joinedGroups(plan, counters, id, withId, slot);
      return assignDeviceSpaces({ ...plan, counters, devices: [...plan.devices, device], deviceGroups });
    } else {
      const heightMm = data.heightMm ?? type.wallHeightMm;
      if (heightMm === undefined) throw new EditError(`${type.name} has no default height: give one`);
      const at = { wallFaceId: data.wallFaceId, offsetMm: data.offsetMm, heightMm };
      checkWall(plan, data.mount, at);
      const face = plan.wallFaces.find((f) => f.id === data.wallFaceId)!;
      const outdoor = plan.spaces.find((s) => s.kind === "outdoor" && s.levelId === face.levelId);
      device = { id, type: type.id, spaceId: outdoor?.id ?? "", mount: data.mount, ...at };
    }
    return assignDeviceSpaces({ ...plan, counters, devices: [...plan.devices, device] });
  },

  /**
   * Move a device. A ceiling device takes a new `position`; a wall device a new `offsetMm`
   * along its face, a new `heightMm`, or another face (`wallFaceId`, which re-attaches it).
   * Same refusals as adding. Its Space is derived again. `overrides` sets values the catalog
   * type supplies (gangs, design load, continuous, IP rating, dedicated, direct, ending): a
   * value sets it, `null` or the catalog's own value clears it.
   */
  updateDevice(
    plan: Plan,
    {
      deviceId,
      changes,
    }: {
      deviceId: string;
      changes: {
        position?: Pt;
        wallFaceId?: string;
        offsetMm?: number;
        heightMm?: number;
        overrides?: DeviceOverrides;
      };
    },
  ): Plan {
    const current = plan.devices.find((d) => d.id === deviceId);
    if (current === undefined) throw new EditError(`device ${deviceId} does not exist`);
    let updated: Device;
    if (current.mount === "ceiling") {
      if (
        changes.wallFaceId !== undefined ||
        changes.offsetMm !== undefined ||
        changes.heightMm !== undefined
      ) {
        throw new EditError("a ceiling device has a position, not a face, offset or height");
      }
      const position = changes.position ?? current.position;
      checkCeiling(position);
      updated = { ...current, position: { x: position.x, y: position.y } };
    } else {
      if (changes.position !== undefined)
        throw new EditError("a wall device has a face and an offset, not a position");
      const at = {
        wallFaceId: changes.wallFaceId ?? current.wallFaceId,
        offsetMm: changes.offsetMm ?? current.offsetMm,
        heightMm: changes.heightMm ?? current.heightMm,
      };
      checkWall(plan, current.mount, at);
      updated = { ...current, ...at };
    }
    if (changes.overrides !== undefined) {
      const type = plan.catalog.deviceTypes.find((t) => t.id === current.type);
      updated = withOverrides(updated, type, changes.overrides);
    }
    const group = deviceGroupOf(plan, current.id);
    if (group !== undefined && updated.mount !== "ceiling")
      return assignDeviceSpaces(withGroupMoved(plan, group, updated));
    return assignDeviceSpaces({ ...plan, devices: plan.devices.map((d) => (d === current ? updated : d)) });
  },

  /** Delete devices, and what points at them (circuits and cables drop them). */
  deleteDevices(plan: Plan, { deviceIds }: { deviceIds: string[] }): Plan {
    if (deviceIds.length === 0) throw new EditError("no devices to delete");
    for (const id of deviceIds) {
      if (!plan.devices.some((d) => d.id === id)) throw new EditError(`device ${id} does not exist`);
    }
    return removeObjects(plan, "devices", deviceIds);
  },
} satisfies EditHandlers;
