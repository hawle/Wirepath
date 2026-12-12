import type { DeviceGroup, Plan } from "@wirepath/engine";
import type { SelectionItem } from "../session/selection.ts";

/** Whether the selection is exactly the devices `ids`, in any order. */
export const selectsExactly = (selection: readonly SelectionItem[], ids: readonly string[]): boolean =>
  selection.length === ids.length && selection.every((i) => i.kind === "device" && ids.includes(i.id));

/** The Device group whose members are exactly the selected devices (a click selects a whole group). */
export const selectedGroup = (selection: readonly SelectionItem[], plan: Plan): DeviceGroup | undefined =>
  plan.deviceGroups.find((g) => selectsExactly(selection, g.deviceIds));
