import type { ComponentType } from "react";
import { Reoptimize } from "../routing/Reoptimize.tsx";
import { RouteSummary } from "../routing/RouteSummary.tsx";
import { InspectorButton } from "./InspectorButton.tsx";

/**
 * Items in the top bar after Plan | Both | 3D, shown on the Plan tab only, in this order: the
 * Inspector button, then the Route summary and Re-optimize (PRD #172: "Re-optimize sits beside the
 * Route summary"). The Inspector button stays first so it does not move when the summary appears
 * (the summary shows once routing has a result, and may land under the pointer). Each component decides itself when it shows (the Route summary only while
 * Routes is on).
 */
export interface TopBarItem {
  readonly id: string;
  readonly Component: ComponentType;
}

export const TOP_BAR_PLAN_ITEMS: readonly TopBarItem[] = [
  { id: "inspector", Component: InspectorButton },
  { id: "route-summary", Component: RouteSummary },
  { id: "reoptimize", Component: Reoptimize },
];
