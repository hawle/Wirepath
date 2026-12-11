import {
  boxPositions,
  DEVICE_BOX_PITCH_MM,
  fits,
  FRAME_POSITIONS,
  framePositions,
  groupMembers,
  neighbourSpacingMm,
  overlaps,
  type WallDevice,
  type WallSpot,
} from "./device-groups.ts";
import type { DeviceGroup, DeviceGroupArrangement, Plan } from "./schema.ts";

/** Why a group cannot take another arrangement: a frame past FRAME_POSITIONS, or members off the wall or onto a device. */
export type ArrangeRefusal = "frame-full" | "no-room";

/**
 * Where every member of `group` goes when the group is laid out again as `arrangement`, anchored
 * on its first member (slot order), which stays where it is:
 *
 * - Horizontal: all at the first member's height, one box apart along the face in slot order;
 *   refused past FRAME_POSITIONS.
 * - Vertical: all on the first member's line, each at its own height, except that a member whose
 *   box would hit the one below is lifted to one box above it (in height order, ties in slot order).
 *
 * Refused (`no-room`) when a member would leave the face, the floor-to-ceiling span, sit in an
 * Opening or overlap a device that is not in the group. Pure.
 */
export function arrangedGroup(
  plan: Plan,
  group: DeviceGroup,
  arrangement: DeviceGroupArrangement,
):
  | { ok: true; spots: ReadonlyMap<string, WallSpot>; deviceIds: readonly string[] }
  | { ok: false; reason: ArrangeRefusal } {
  const members = groupMembers(plan, group);
  const first = members[0]!;
  const spots = new Map<string, WallSpot>();
  let ordered: WallDevice[];
  if (arrangement === "horizontal") {
    if (members.reduce((n, m) => n + framePositions(plan, m), 0) > FRAME_POSITIONS)
      return { ok: false, reason: "frame-full" };
    ordered = members;
    let offsetMm = first.offsetMm;
    members.forEach((m, i) => {
      if (i > 0) offsetMm += neighbourSpacingMm(boxPositions(plan, members[i - 1]!), boxPositions(plan, m));
      spots.set(m.id, { wallFaceId: first.wallFaceId, offsetMm, heightMm: first.heightMm });
    });
  } else {
    ordered = members
      .map((m, i) => ({ m, i }))
      .sort((a, b) => a.m.heightMm - b.m.heightMm || a.i - b.i)
      .map(({ m }) => m);
    let floor = -Infinity;
    for (const m of ordered) {
      const heightMm = Math.max(m.heightMm, floor);
      spots.set(m.id, { wallFaceId: first.wallFaceId, offsetMm: first.offsetMm, heightMm });
      floor = heightMm + DEVICE_BOX_PITCH_MM;
    }
  }
  const others = plan.devices.filter(
    (d): d is WallDevice => d.mount !== "ceiling" && !group.deviceIds.includes(d.id),
  );
  for (const m of members) {
    const spot = spots.get(m.id)!;
    if (!fits(plan, spot)) return { ok: false, reason: "no-room" };
    if (others.some((o) => overlaps(plan, spot, boxPositions(plan, m), o)))
      return { ok: false, reason: "no-room" };
  }
  return { ok: true, spots, deviceIds: ordered.map((m) => m.id) };
}
