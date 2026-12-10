import { cn } from "@/lib/utils";
import { BottomDrawer } from "./bottomDrawer/BottomDrawer.tsx";
import { InspectorDrawer } from "./InspectorDrawer.tsx";
import { useLayout } from "./layoutStore.ts";
import { Stage } from "./Stage.tsx";
import { ToolRail } from "./ToolRail.tsx";

/**
 * The Plan tab: the tool rail, the stage (Plan | Both | 3D), the bottom drawer peeking along the
 * bottom and the Inspector drawer at the right. The stage ends where each drawer starts: the peek
 * row keeps its 48 px free, and the right column is the open Inspector's width (none when it is
 * closed), so the drawer never covers the plan.
 */
export function PlanTab() {
  // The Warnings list takes the Inspector's column too (they are never open together).
  const inspector = useLayout((s) => s.inspectorOpen || s.warningsOpen);
  return (
    <div
      className={cn(
        "relative grid h-full min-h-0 grid-rows-[minmax(0,1fr)_var(--peek-h)] [grid-template-areas:'rail_stage_inspector''peek_peek_peek']",
        inspector
          ? "grid-cols-[auto_minmax(0,1fr)_var(--inspector-w)]"
          : "grid-cols-[auto_minmax(0,1fr)_0px]",
      )}
    >
      <ToolRail />
      <Stage />
      <div className="[grid-area:peek]" aria-hidden="true" />
      <BottomDrawer />
      <InspectorDrawer />
    </div>
  );
}
