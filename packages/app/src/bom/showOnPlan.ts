import type { Plan, Segment } from "@wirepath/engine";
import { pickCables } from "../routing/pickCables.ts";
import { pickRoute } from "../routing/pickRoute.ts";
import type { RoutePick } from "../routing/routePick.ts";
import { routingStore } from "../routing/routingStore.ts";
import { bomUiStore } from "./bomUiStore.ts";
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

/**
 * Show on plan (2D + 3D) for a Segment row: the Plan tab at the Segment's Level (attic mode for an
 * attic run or Crossing), its run picked with Milestone 4's route pick (its cables lit, the rest
 * faded) and brought into view. The plan draws the Segment with its number, and the Back to BOM
 * pill returns to the page where it was (`scrollTop`, the open row).
 */
export function showSegmentOnPlan(segment: Segment, scrollTop: number): void {
  const ui = bomUiStore.getState();
  ui.setScrollTop(scrollTop);
  ui.setOpenSegment(segment.number);
  layoutStore.getState().setTab("plan");
  const session = () => sessionStore.getState();
  if (session().activeLevelId !== segment.levelId) session().setActiveLevel(segment.levelId);
  session().setMode(segment.kind === "attic" || segment.kind === "crossing" ? "attic" : "floor");
  session().setTool("select");
  routingStore.getState().setRoutesOn(true);
  const { a, b, legId } = segment.longest;
  const pick: RoutePick = { kind: "run", legId, a, b, cableIds: segment.cableIds };
  pickRoute(pick);
  ui.setShown({ segment, pick });
  session().reveal({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
}
