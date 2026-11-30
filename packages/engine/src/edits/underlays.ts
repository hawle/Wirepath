import { Underlay, type Plan } from "../schema.ts";
import { formatIssues } from "../serialize.ts";
import { EditError, requireLevel, type EditHandlers } from "./common.ts";

export const underlayEdits = {
  /**
   * Set a Level's Underlay, replacing the one it had. Only the plan's reference to the image;
   * the image file itself is written by `Project.setUnderlay`, outside the edit.
   */
  setUnderlay(plan: Plan, { underlay }: { underlay: Underlay }): Plan {
    requireLevel(plan, underlay.levelId);
    const parsed = Underlay.safeParse(underlay);
    if (!parsed.success) throw new EditError(`invalid Underlay: ${formatIssues(parsed.error).join("; ")}`);
    const others = plan.underlays.filter((u) => u.levelId !== underlay.levelId);
    return { ...plan, underlays: [...others, parsed.data] };
  },
} satisfies EditHandlers;
