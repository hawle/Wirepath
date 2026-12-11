import { compareIds, nextId } from "./ids.ts";
import { faceLength, openingAt } from "./openings.ts";
import type { DeviceGroup, DeviceGroupArrangement, Plan } from "./schema.ts";

/*
 * Device groups: two or more wall devices on one spot, so a switch can sit above a socket or
 * sockets side by side in one frame without their symbols lying on top of each other.
 *
 * A group stores only its arrangement and its members in slot order (`Plan.deviceGroups`). Each
 * member is an ordinary device that keeps its own stored face, offset and height, so the router,
 * the Device boxes, the BOM and the 3D view read members like any other device. The group edits
 * lay members out:
 *
 * - Horizontal: one height; along the face, neighbours are one box apart, centre to centre
 *   `neighbourSpacingMm(a, b)` = (a + b) / 2 × DEVICE_BOX_PITCH_MM, where `a` and `b` are the
 *   positions of the two neighbours (`framePositions`: one per gang), rounded to whole mm. One frame
 *   holds FRAME_POSITIONS positions at most.
 * - Vertical: one offset; each member at its own height, no two closer than one box
 *   (DEVICE_BOX_PITCH_MM), so their boxes never overlap.
 *
 * Moving a member moves its group with it (`groupPlacements`, used by `updateDevice`), so no edit
 * pulls a group apart; deleting members down to one dissolves the group (`withoutLoneGroups`, run
 * by `applyEdit`). Edits that reshape faces (rescaling a Level, a face shortened past its devices)
 * move members like any device and may leave them off their slots; the group still holds them.
 */

type Device = Plan["devices"][number];
type DeviceType = Plan["catalog"]["deviceTypes"][number];
/** A wall or exterior-wall device: one that sits on a Wall face. */
export type WallDevice = Extract<Device, { mount: "wall" | "exterior-wall" }>;

/** Where a wall device sits: its face, the offset along it, the height above the floor. */
export interface WallSpot {
  readonly wallFaceId: string;
  readonly offsetMm: number;
  readonly heightMm: number;
}

/**
 * Centre to centre of two flush boxes side by side, or one above the other, in mm: the spacing of
 * standard coupled flush boxes (60 mm boxes on a 71 mm pitch), which multi-gang frames are made for.
 */
export const DEVICE_BOX_PITCH_MM = 71;
/** The most positions one Horizontal frame holds. */
export const FRAME_POSITIONS = 5;
/** How near, centre to centre along the face, a placed device must come to a wall device to join it (about 10 cm). */
export const GROUP_SNAP_MM = 100;

/**
 * Whether devices of this type go into Device groups: sockets and switches, the devices that sit
 * in a flush box behind a frame. "Same kind" compares this `kind`, whatever the gangs or type.
 */
export const isGroupableType = (type: DeviceType | undefined): type is DeviceType =>
  type?.kind === "socket" || type?.kind === "switch";

const typeOf = (plan: Plan, typeId: string) => plan.catalog.deviceTypes.find((t) => t.id === typeId);

/** The positions a device takes in a frame: one per Device box, i.e. one per gang. */
export function framePositions(plan: Plan, device: { type: string; gangs?: number }): number {
  return Math.max(1, device.gangs ?? typeOf(plan, device.type)?.gangs ?? 1);
}

/** Centre to centre of two Horizontal neighbours taking `a` and `b` positions, in whole mm. */
export const neighbourSpacingMm = (a: number, b: number): number =>
  Math.round(((a + b) * DEVICE_BOX_PITCH_MM) / 2);

/** The Device group a device is in, if any. */
export function deviceGroupOf(plan: Plan, deviceId: string): DeviceGroup | undefined {
  return plan.deviceGroups.find((g) => g.deviceIds.includes(deviceId));
}

/**
 * The members of a group (or of the members a group would have, as a ghost shows them) in slot
 * order; IDs that name no wall device are skipped.
 */
export function groupMembers(plan: Plan, group: { readonly deviceIds: readonly string[] }): WallDevice[] {
  return group.deviceIds.flatMap((id) => {
    const device = plan.devices.find((d) => d.id === id);
    return device === undefined || device.mount === "ceiling" ? [] : [device];
  });
}

/** Whether a spot lies on its face, between the floor and the ceiling, and outside every Opening. */
function fits(plan: Plan, spot: WallSpot): boolean {
  const face = plan.wallFaces.find((f) => f.id === spot.wallFaceId);
  const level = plan.levels.find((l) => l.id === face?.levelId);
  if (face === undefined || level === undefined) return false;
  if (spot.offsetMm < 0 || spot.offsetMm > faceLength(face) + 1) return false;
  if (spot.heightMm < 0 || spot.heightMm > level.ceilingHeightMm) return false;
  return openingAt(plan, spot.wallFaceId, spot.offsetMm, spot.heightMm) === undefined;
}

/**
 * Whether a device taking `positions` at `spot` would overlap the box of `other`: closer along the
 * face than one box apart (`neighbourSpacingMm`) and closer in height than one box.
 */
function overlaps(plan: Plan, spot: WallSpot, positions: number, other: WallDevice): boolean {
  if (other.wallFaceId !== spot.wallFaceId) return false;
  const along =
    Math.abs(other.offsetMm - spot.offsetMm) < neighbourSpacingMm(positions, framePositions(plan, other));
  return along && Math.abs(other.heightMm - spot.heightMm) < DEVICE_BOX_PITCH_MM;
}

/**
 * The wall device that a device of `deviceType` placed `offsetMm` along a face would join: the
 * groupable wall device on that face whose centre is nearest, within GROUP_SNAP_MM (the lower ID
 * on a tie). Null when there is none, or when the placed type does not go into groups.
 */
export function deviceGroupTarget(
  plan: Plan,
  placed: { deviceType: string; wallFaceId: string; offsetMm: number },
): string | null {
  if (!isGroupableType(typeOf(plan, placed.deviceType))) return null;
  let best: { id: string; d: number } | null = null;
  for (const device of plan.devices) {
    if (device.mount === "ceiling" || device.wallFaceId !== placed.wallFaceId) continue;
    if (!isGroupableType(typeOf(plan, device.type))) continue;
    const d = Math.abs(device.offsetMm - placed.offsetMm);
    if (d > GROUP_SNAP_MM) continue;
    if (best === null || d < best.d || (d === best.d && compareIds(device.id, best.id) < 0))
      best = { id: device.id, d };
  }
  return best?.id ?? null;
}

/** Why a device cannot join a group: a full frame, no spot that fits, or a type that is never grouped. */
export type GroupSlotRefusal = "frame-full" | "no-room" | "not-groupable";

/** Where a device joining a group goes, or why it cannot. */
export type GroupSlot =
  | {
      readonly ok: true;
      readonly arrangement: DeviceGroupArrangement;
      /** The group it joins; null when it starts a new group with the device it was placed by. */
      readonly groupId: string | null;
      readonly spot: WallSpot;
      /** Its place in the group's `deviceIds` (slot order). */
      readonly index: number;
    }
  | { readonly ok: false; readonly reason: GroupSlotRefusal };

/**
 * Where a device of `placed.deviceType` (with `placed.gangs`, else its type's) goes when it joins
 * the Device group of `withDeviceId`, or starts one with that device:
 *
 * - Joining a group follows the group's arrangement. Starting one: the same kind (a socket by a
 *   socket, a switch by a switch) is Horizontal, a different kind (a switch onto a socket) Vertical.
 * - Horizontal: at the group's height, one box apart, at the end of the group nearer `offsetMm`
 *   (before the first member when `offsetMm` is below the group's middle, else after the last), or
 *   at the other end when that spot is not free. Refused when the frame would hold more than
 *   FRAME_POSITIONS positions.
 * - Vertical: on the group's line (its offset) at the type's default height; when that height is
 *   not free, at the nearest free spot one box above or below a box there (above on a tie).
 *
 * A free spot lies on the face, between floor and ceiling, outside every Opening, and overlaps no
 * device's box on the face, member or not (a device placed apart beside the group counts too).
 * Members already in the group never move. Pure; `offsetMm` only says which side.
 */
export function deviceGroupSlot(
  plan: Plan,
  placed: { deviceType: string; gangs?: number },
  withDeviceId: string,
  offsetMm: number,
): GroupSlot {
  const type = typeOf(plan, placed.deviceType);
  const target = plan.devices.find((d) => d.id === withDeviceId);
  if (target === undefined || target.mount === "ceiling") return { ok: false, reason: "not-groupable" };
  const targetType = typeOf(plan, target.type);
  if (!isGroupableType(type) || !isGroupableType(targetType)) return { ok: false, reason: "not-groupable" };
  const group = deviceGroupOf(plan, target.id);
  const members = group === undefined ? [target] : groupMembers(plan, group);
  const arrangement: DeviceGroupArrangement =
    group?.arrangement ?? (targetType.kind === type.kind ? "horizontal" : "vertical");
  const groupId = group?.id ?? null;
  const wallFaceId = target.wallFaceId;
  const own = framePositions(plan, { type: placed.deviceType, gangs: placed.gangs });
  const onFace = plan.devices.filter(
    (d): d is WallDevice => d.mount !== "ceiling" && d.wallFaceId === wallFaceId,
  );
  const free = (spot: WallSpot) => fits(plan, spot) && !onFace.some((d) => overlaps(plan, spot, own, d));

  if (arrangement === "horizontal") {
    const taken = members.reduce((n, m) => n + framePositions(plan, m), 0);
    if (taken + own > FRAME_POSITIONS) return { ok: false, reason: "frame-full" };
    const first = members[0]!;
    const last = members[members.length - 1]!;
    const heightMm = first.heightMm;
    const before = {
      spot: {
        wallFaceId,
        heightMm,
        offsetMm: first.offsetMm - neighbourSpacingMm(framePositions(plan, first), own),
      },
      index: 0,
    };
    const after = {
      spot: {
        wallFaceId,
        heightMm,
        offsetMm: last.offsetMm + neighbourSpacingMm(framePositions(plan, last), own),
      },
      index: members.length,
    };
    const sides = offsetMm < (first.offsetMm + last.offsetMm) / 2 ? [before, after] : [after, before];
    const side = sides.find((s) => free(s.spot));
    return side === undefined
      ? { ok: false, reason: "no-room" }
      : { ok: true, arrangement, groupId, ...side };
  }

  const line = target.offsetMm;
  const wanted = type.wallHeightMm ?? target.heightMm;
  const at = (heightMm: number) => ({ wallFaceId, offsetMm: line, heightMm });
  // Next to a box on the line: one box above or below each device whose box the line crosses.
  const besides = onFace
    .filter((d) => overlaps(plan, at(d.heightMm), own, d))
    .flatMap((d) => [d.heightMm + DEVICE_BOX_PITCH_MM, d.heightMm - DEVICE_BOX_PITCH_MM]);
  const candidates = [wanted, ...besides]
    .filter((h) => free(at(h)))
    .sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted) || b - a);
  const heightMm = candidates[0];
  if (heightMm === undefined) return { ok: false, reason: "no-room" };
  const index = members.filter((m) => m.heightMm < heightMm).length;
  return { ok: true, arrangement, groupId, spot: { wallFaceId, offsetMm: line, heightMm }, index };
}

/** The Plan's groups with a device put into the slot `deviceGroupSlot` found for it (a new group gets the next ID). */
export function joinedGroups(
  plan: Plan,
  counters: Record<string, number>,
  deviceId: string,
  withDeviceId: string,
  slot: Extract<GroupSlot, { ok: true }>,
): DeviceGroup[] {
  if (slot.groupId === null) {
    const deviceIds = slot.index === 0 ? [deviceId, withDeviceId] : [withDeviceId, deviceId];
    const group = { id: nextId(counters, "device-group"), arrangement: slot.arrangement, deviceIds };
    return [...plan.deviceGroups, group];
  }
  return plan.deviceGroups.map((g) => {
    if (g.id !== slot.groupId) return g;
    const deviceIds = [...g.deviceIds];
    deviceIds.splice(slot.index, 0, deviceId);
    return { ...g, deviceIds };
  });
}

/** Why moving a member is refused: Vertical members whose boxes would overlap, or a frame past FRAME_POSITIONS. */
export type GroupMoveRefusal = "overlap" | "frame-full";

/**
 * Where every member of `group` goes when one member (`deviceId`) moves to `spot` and/or takes
 * `positions` positions (a gang change), so the group stays laid out:
 *
 * - Along the face, or onto another face, the whole group moves with it, keeping each member's
 *   distance from it.
 * - Horizontal: a new height is every member's height; a gang change lays the members out again
 *   one box apart from the first member, which stays put.
 * - Vertical: a new height is that member's own; refused when its box would overlap another's.
 *
 * Returns each member's new spot by device ID, with the group's members in slot order again
 * (Vertical: from the floor up), or the refusal.
 */
export function groupPlacements(
  plan: Plan,
  group: DeviceGroup,
  deviceId: string,
  change: { spot: WallSpot; positions?: number },
):
  | { ok: true; spots: ReadonlyMap<string, WallSpot>; deviceIds: readonly string[] }
  | { ok: false; reason: GroupMoveRefusal } {
  const members = groupMembers(plan, group);
  const moved = members.find((m) => m.id === deviceId)!;
  const { spot } = change;
  const shift = spot.offsetMm - moved.offsetMm;
  const spots = new Map<string, WallSpot>();
  for (const m of members) {
    const heightMm = m.id === deviceId || group.arrangement === "horizontal" ? spot.heightMm : m.heightMm;
    spots.set(m.id, { wallFaceId: spot.wallFaceId, offsetMm: m.offsetMm + shift, heightMm });
  }
  if (group.arrangement === "vertical") {
    const heights = members.map((m) => spots.get(m.id)!.heightMm);
    const overlap = heights.some((h, i) =>
      heights.some((k, j) => j !== i && Math.abs(h - k) < DEVICE_BOX_PITCH_MM),
    );
    if (overlap) return { ok: false, reason: "overlap" };
    const deviceIds = [...members]
      .sort((a, b) => spots.get(a.id)!.heightMm - spots.get(b.id)!.heightMm)
      .map((m) => m.id);
    return { ok: true, spots, deviceIds };
  }
  const positions = members.map((m) =>
    m.id === deviceId && change.positions !== undefined ? change.positions : framePositions(plan, m),
  );
  if (change.positions !== undefined && change.positions !== framePositions(plan, moved)) {
    if (positions.reduce((a, b) => a + b, 0) > FRAME_POSITIONS) return { ok: false, reason: "frame-full" };
    let offsetMm = spots.get(members[0]!.id)!.offsetMm;
    members.forEach((m, i) => {
      if (i > 0) offsetMm += neighbourSpacingMm(positions[i - 1]!, positions[i]!);
      spots.set(m.id, { ...spots.get(m.id)!, offsetMm });
    });
  }
  return { ok: true, spots, deviceIds: members.map((m) => m.id) };
}

/**
 * The Plan without Device groups left with fewer than two members (a deleted member leaves its
 * group through the reference rules); the devices stay where they are. The same Plan when none is.
 */
export function withoutLoneGroups(plan: Plan): Plan {
  if (plan.deviceGroups.every((g) => g.deviceIds.length >= 2)) return plan;
  return { ...plan, deviceGroups: plan.deviceGroups.filter((g) => g.deviceIds.length >= 2) };
}
