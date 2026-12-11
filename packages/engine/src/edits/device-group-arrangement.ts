import { arrangedGroup, type ArrangeRefusal } from "../device-group-layout.ts";
import { deviceGroupOf, isGroupableType, type WallSpot } from "../device-groups.ts";
import { assignDeviceSpaces } from "../devices.ts";
import type { DeviceGroupArrangement, Plan } from "../schema.ts";
import { EditError, type EditHandlers } from "./common.ts";

function requireGroup(plan: Plan, groupId: string) {
  const group = plan.deviceGroups.find((g) => g.id === groupId);
  if (group === undefined) throw new EditError(`Device group ${groupId} does not exist`);
  return group;
}

const ARRANGE_REFUSALS: Record<ArrangeRefusal, string> = {
  "frame-full": "a frame holds 5 positions at most",
  "no-room": "the members do not fit that way: no free spot for them",
};

/** The devices with the members at their new spots. */
const withSpots = (devices: Plan["devices"], spots: ReadonlyMap<string, WallSpot>): Plan["devices"] =>
  devices.map((d) => {
    const at = spots.get(d.id);
    return at === undefined || d.mount === "ceiling" ? d : { ...d, ...at };
  });

/*
 * The Inspector's Device group section: the Alignment switch and Ungroup. (Edits that move a
 * single member in or out of a group live in device-group-membership.ts.)
 */
export const deviceGroupArrangementEdits = {
  /**
   * Lay a Device group out again as Horizontal or Vertical (`arrangedGroup`): the first member
   * stays, the others take their slots. Refused for a frame past 5 positions and for members that
   * would not fit (off the face, in an Opening, onto another device). The same arrangement
   * returns the Plan unchanged.
   */
  setDeviceGroupArrangement(
    plan: Plan,
    { groupId, arrangement }: { groupId: string; arrangement: DeviceGroupArrangement },
  ): Plan {
    const group = requireGroup(plan, groupId);
    if (group.arrangement === arrangement) return plan;
    const placed = arrangedGroup(plan, group, arrangement);
    if (!placed.ok) throw new EditError(ARRANGE_REFUSALS[placed.reason]);
    const devices = withSpots(plan.devices, placed.spots);
    const deviceGroups = plan.deviceGroups.map((g) =>
      g === group ? { ...g, arrangement, deviceIds: [...placed.deviceIds] } : g,
    );
    return { ...plan, devices, deviceGroups };
  },

  /**
   * Give a wall device another catalog type (the Inspector's per-member type, e.g. a switch for a
   * socket in a Device group). The device stays at its spot; its overrides (gangs, load, ...)
   * belonged to the old type and are dropped. The type must be a wall type; a member's must also
   * go into groups. In a Horizontal group the members lay out again from the first one (the new
   * type may take other boxes); refused past 5 frame positions.
   */
  setDeviceType(plan: Plan, { deviceId, deviceType }: { deviceId: string; deviceType: string }): Plan {
    const device = plan.devices.find((d) => d.id === deviceId);
    if (device === undefined) throw new EditError(`device ${deviceId} does not exist`);
    if (device.mount === "ceiling") throw new EditError("only a wall device changes its type here");
    const type = plan.catalog.deviceTypes.find((t) => t.id === deviceType);
    if (type === undefined) throw new EditError(`device type ${deviceType} does not exist`);
    if (!type.mounts.includes(device.mount))
      throw new EditError(`${type.name} cannot be mounted on a wall like this one`);
    const group = deviceGroupOf(plan, deviceId);
    if (group !== undefined && !isGroupableType(type))
      throw new EditError("a member of a Device group is a wall device, never the main board");
    if (device.type === deviceType) return plan;
    const {
      gangs: _g,
      designLoadW: _d,
      continuous: _c,
      ipRating: _i,
      dedicated: _de,
      direct: _di,
      ending: _e,
      ...kept
    } = device;
    const swapped = { ...kept, type: deviceType } as Plan["devices"][number];
    let next: Plan = { ...plan, devices: plan.devices.map((d) => (d === device ? swapped : d)) };
    if (group?.arrangement === "horizontal") {
      const placed = arrangedGroup(next, group, "horizontal");
      if (!placed.ok) throw new EditError(ARRANGE_REFUSALS[placed.reason]);
      next = { ...next, devices: withSpots(next.devices, placed.spots) };
    }
    return assignDeviceSpaces(next);
  },

  /** Dissolve a Device group: every member stays where it is, as a plain device. */
  ungroupDevices(plan: Plan, { groupId }: { groupId: string }): Plan {
    const group = requireGroup(plan, groupId);
    return { ...plan, deviceGroups: plan.deviceGroups.filter((g) => g !== group) };
  },
} satisfies EditHandlers;
