import type { Plan } from "@wirepath/engine";
import type { ToolPointer } from "../tools/types.ts";
import { routesPickable } from "./pickRoute.ts";
import { cancelDrag, endDrag, moveDrag, pinDragStore, startRunDrag, startWaypointDrag } from "./pinDrag.ts";
import { handlesOnLevel, nearestOnSegment, pinHitAt, runHandles, waypointSpots } from "./pins.ts";
import { cableLineAt } from "./routeHit.ts";
import { routingStore } from "./routingStore.ts";

/*
 * Drag and pin on the plan (#190): the Select tool asks here first. A press on a run's ⊕ handle
 * or on a ◆ starts a drag; Alt+press on any attic or wall-zone run drags only the cable under the
 * pointer. Only with the Select tool, while Routes is on.
 */

/** Starts a pin drag under the pointer on the Level; false when there is nothing to drag. */
export function startPinDragAt(plan: Plan, levelId: string, { point, scale, alt }: ToolPointer): boolean {
  if (!routesPickable()) return false;
  const { picked, isolatedCable, hiddenCircuits } = routingStore.getState();
  const handles = handlesOnLevel(plan, runHandles(plan, picked, isolatedCable, hiddenCircuits), levelId);
  const hit = pinHitAt(handles, waypointSpots(plan, hiddenCircuits, levelId), point, scale);
  if (hit !== null && "handle" in hit) return startRunDrag(hit.handle.cableIds, hit.handle.at);
  if (hit !== null) return startWaypointDrag(hit.spot);
  if (!alt) return false;
  const line = cableLineAt(plan, levelId, point, scale, hiddenCircuits);
  if (line === null) return false;
  const grabbed = nearestOnSegment(point, { ...line.a, z: line.z }, { ...line.b, z: line.z });
  return startRunDrag([line.cableId], grabbed);
}

/** The pointer moved: true while a pin drag is under way. */
export function movePinDrag({ point }: ToolPointer): boolean {
  if (pinDragStore.getState().drag === null) return false;
  moveDrag(point);
  return true;
}

/** Release: true when a pin drag ended (it commits its edit). */
export function endPinDrag(): boolean {
  if (pinDragStore.getState().drag === null) return false;
  endDrag();
  return true;
}

export { cancelDrag as cancelPinDrag };
