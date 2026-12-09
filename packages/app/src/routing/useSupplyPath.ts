import { useMemo } from "react";
import { isolatedSupply } from "../workbench/isolate.ts";
import { useLayout } from "../workbench/layoutStore.ts";
import { useRouting } from "./routingStore.ts";
import { usePlanApartFromRoutes } from "./sameUnlessRoutes.ts";

/**
 * The Supply path Isolate shows now (#187): its device and cables in order from the board. Null
 * when Isolate is on a room or off, with Routes off (the path is drawn by the Routes layer), or
 * once the device or its cables are gone. The 2D and 3D views and the Inspector all read this.
 * The path follows the cables, not their routes: a routing result does not re-render its readers.
 */
export function useSupplyPath(): { deviceId: string; cableIds: readonly string[] } | null {
  const plan = usePlanApartFromRoutes();
  const target = useLayout((s) => s.isolate);
  const routesOn = useRouting((s) => s.routesOn);
  return useMemo(() => (routesOn ? (isolatedSupply(plan, target) ?? null) : null), [plan, target, routesOn]);
}
