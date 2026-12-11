import { deviceGroupOf, deviceGroupSlot, joinedGroups } from "../device-groups.ts";
import { assignDeviceSpaces } from "../devices.ts";
import type { Plan } from "../schema.ts";
import { EditError, type EditHandlers } from "./common.ts";
import { checkWall, SLOT_REFUSALS } from "./devices.ts";

/*
 * A device going into or out of a Device group by itself, as dragging does (#319): one member
 * leaving its group, a plain device joining one. A whole group dissolving (Ungroup) is not here.
 */

export const deviceGroupMembershipEdits = {
  /**
   * Take one member out of its Device group: it is a plain device again, where it stands, and the
   * other members keep their group and their spots (a group left with one member dissolves, as
   * `applyEdit` drops it). Dragging a member out with Alt is this, then `updateDevice`.
   */
  leaveDeviceGroup(plan: Plan, { deviceId }: { deviceId: string }): Plan {
    if (!plan.devices.some((d) => d.id === deviceId))
      throw new EditError(`device ${deviceId} does not exist`);
    const group = deviceGroupOf(plan, deviceId);
    if (group === undefined) throw new EditError(`device ${deviceId} is in no Device group`);
    const deviceGroups = plan.deviceGroups.map((g) =>
      g === group ? { ...g, deviceIds: g.deviceIds.filter((id) => id !== deviceId) } : g,
    );
    return { ...plan, deviceGroups };
  },

  /**
   * Move a plain wall device into the Device group of `withDeviceId`, or start one with it, as
   * placing beside it does: it takes the slot `deviceGroupSlot` finds (`offsetMm` only says which
   * side), on that device's face, keeping its type and overrides. Refused when there is no slot (a
   * full frame, no room), for a device already in a group, and for a face of the other kind (an
   * exterior-wall device goes on an outer face only). Members already in the group never move.
   */
  joinDeviceGroup(
    plan: Plan,
    { deviceId, withDeviceId, offsetMm }: { deviceId: string; withDeviceId: string; offsetMm: number },
  ): Plan {
    const device = plan.devices.find((d) => d.id === deviceId);
    if (device === undefined) throw new EditError(`device ${deviceId} does not exist`);
    if (!plan.devices.some((d) => d.id === withDeviceId))
      throw new EditError(`device ${withDeviceId} does not exist`);
    if (device.mount === "ceiling") throw new EditError(SLOT_REFUSALS["not-groupable"]);
    if (withDeviceId === deviceId) throw new EditError("a device cannot join a Device group with itself");
    if (deviceGroupOf(plan, deviceId) !== undefined)
      throw new EditError(`device ${deviceId} is already in a Device group: it leaves it first`);
    const slot = deviceGroupSlot(
      plan,
      { deviceType: device.type, deviceId, ...(device.gangs === undefined ? {} : { gangs: device.gangs }) },
      withDeviceId,
      offsetMm,
    );
    if (!slot.ok) throw new EditError(SLOT_REFUSALS[slot.reason]);
    checkWall(plan, device.mount, slot.spot);
    // Only a new group takes an ID.
    const counters = slot.groupId === null ? { ...plan.counters } : plan.counters;
    const deviceGroups = joinedGroups(plan, counters, deviceId, withDeviceId, slot);
    const devices = plan.devices.map((d) => (d === device ? { ...device, ...slot.spot } : d));
    return assignDeviceSpaces({ ...plan, counters, devices, deviceGroups });
  },
} satisfies EditHandlers;
