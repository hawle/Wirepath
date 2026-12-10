import type { Plan } from "@wirepath/engine";
import { pickRoute } from "./pickRoute.ts";
import { routingStore } from "./routingStore.ts";

/**
 * Picks cables on the first one's first Route leg (unrouted: at its box) and isolates the first, so
 * the Inspector shows its type. Turns Routes on. False when there is nothing to pick: the cable is
 * gone, or it has no route and no box end (a chain hop between two devices, a Direct connection).
 */
export function pickCables(plan: Plan, cableIds: readonly string[]): boolean {
  const ids = cableIds.filter((id) => plan.cables.some((c) => c.id === id));
  const cable = plan.cables.find((c) => c.id === ids[0]);
  if (cable === undefined) return false;
  const legId = plan.routes.find((r) => r.cableId === cable.id)?.legIds[0];
  const leg = plan.routeLegs.find((l) => l.id === legId);
  const boxId = [cable.from, cable.to].find((id) => plan.boxes.some((b) => b.id === id));
  if (leg === undefined && boxId === undefined) return false;
  routingStore.getState().setRoutesOn(true);
  pickRoute(
    leg === undefined
      ? { kind: "box", id: boxId! }
      : { kind: "run", legId: leg.id, a: leg.path[0]!, b: leg.path[1]!, cableIds: ids },
  );
  routingStore.getState().toggleIsolatedCable(cable.id);
  return true;
}
