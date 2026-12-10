import type { Plan } from "@wirepath/engine";
import { pickCables } from "../routing/pickCables.ts";
import { sessionStore } from "../session/store.ts";
import { createLocator } from "../warnings/locate.ts";
import { layoutStore } from "../workbench/layoutStore.ts";

/**
 * Show on plan for a cable with no route (the BOM's banner): the Plan tab at the cable's Level,
 * with its box picked (the route-pick Inspector lists the box's cables), or, for a cable between
 * devices, its far device selected.
 */
export function showCableOnPlan(plan: Plan, cableId: string): void {
  const cable = plan.cables.find((c) => c.id === cableId);
  if (cable === undefined) return;
  const located = createLocator(plan)(cableId);
  layoutStore.getState().setTab("plan");
  const session = () => sessionStore.getState();
  if (located?.levelId != null && located.levelId !== session().activeLevelId) {
    session().setActiveLevel(located.levelId);
  }
  session().setMode("floor");
  session().setTool("select");
  if (!pickCables(plan, [cableId])) {
    const boards = new Set(plan.catalog.deviceTypes.filter((t) => t.kind === "board").map((t) => t.id));
    const device = [cable.to, cable.from]
      .map((id) => plan.devices.find((d) => d.id === id))
      .find((d) => d !== undefined && !boards.has(d.type));
    if (device !== undefined) session().select([{ kind: "device", id: device.id }]);
  }
  if (located?.at != null) session().reveal(located.at);
}
