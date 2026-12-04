import type { ComponentType } from "react";
import { InspectorButton } from "./InspectorButton.tsx";

/**
 * Items in the top bar after Plan | Both | 3D, shown on the Plan tab only, in this order. The
 * Route summary and Re-optimize go here (PRD #172: "Re-optimize sits beside the Route summary").
 * Each component decides itself when it shows (the Route summary only while Routes is on).
 */
export interface TopBarItem {
  readonly id: string;
  readonly Component: ComponentType;
}

export const TOP_BAR_PLAN_ITEMS: readonly TopBarItem[] = [{ id: "inspector", Component: InspectorButton }];
