import { alignedGroup, type AlignRefusal } from "../device-group-layout.ts";
import type { DeviceGroupAlignment, Plan } from "../schema.ts";
import { EditError, type EditHandlers } from "./common.ts";
import { SLOT_REFUSALS, withGroupLaidOut } from "./devices.ts";

function requireGroup(plan: Plan, groupId: string) {
  const group = plan.deviceGroups.find((g) => g.id === groupId);
  if (group === undefined) throw new EditError(`Device group ${groupId} does not exist`);
  return group;
}

const ALIGN_REFUSALS: Record<AlignRefusal, string> = {
  "frame-full": SLOT_REFUSALS["frame-full"],
  "no-room": "the members do not fit that way: no free spot for them",
};

/*
 * The Inspector's Device group section: the Alignment switch and Ungroup. (A member's own type is
 * `setDeviceType` with the other device edits; edits that move a single member in or out of a
 * group live in device-group-membership.ts.)
 */
export const deviceGroupAlignmentEdits = {
  /**
   * Lay a Device group out again as Horizontal or Vertical (`alignedGroup`): the first member
   * stays, the others take their slots. Refused past FRAME_POSITIONS and for members that would
   * not fit (off the face, in an Opening, onto another device). The same alignment returns the
   * Plan unchanged.
   */
  setDeviceGroupAlignment(
    plan: Plan,
    { groupId, alignment }: { groupId: string; alignment: DeviceGroupAlignment },
  ): Plan {
    const group = requireGroup(plan, groupId);
    if (group.alignment === alignment) return plan;
    const placed = alignedGroup(plan, group, alignment);
    if (!placed.ok) throw new EditError(ALIGN_REFUSALS[placed.reason]);
    return withGroupLaidOut(plan, group, placed, { alignment });
  },

  /** Dissolve a Device group: every member stays where it is, as a plain device. */
  ungroupDevices(plan: Plan, { groupId }: { groupId: string }): Plan {
    const group = requireGroup(plan, groupId);
    return { ...plan, deviceGroups: plan.deviceGroups.filter((g) => g !== group) };
  },
} satisfies EditHandlers;
