import type { Plan } from "@wirepath/engine";

/** One selected object: what kind it is and its ID in the Plan (a Wall's ID is derived from its faces). */
export interface SelectionItem {
  readonly kind: "face" | "wall" | "divider" | "space" | "opening" | "device" | "attic-area";
  readonly id: string;
}

function idsOf(plan: Plan, kind: SelectionItem["kind"]): readonly { id: string }[] {
  switch (kind) {
    case "face":
      return plan.wallFaces;
    case "wall":
      return plan.walls;
    case "divider":
      return plan.roomDividers;
    case "space":
      return plan.spaces;
    case "opening":
      return plan.openings;
    case "device":
      return plan.devices;
    case "attic-area":
      return plan.atticAreas;
  }
}

/** Whether the selected object is still in the Plan (an undo may have removed it). */
export const existsIn = (plan: Plan, item: SelectionItem): boolean =>
  idsOf(plan, item.kind).some((o) => o.id === item.id);

/** The selection without objects that are gone; the same array when none are. */
export function prune(plan: Plan, selection: readonly SelectionItem[]): readonly SelectionItem[] {
  const kept = selection.filter((item) => existsIn(plan, item));
  return kept.length === selection.length ? selection : kept;
}
