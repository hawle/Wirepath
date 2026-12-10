import { nextId } from "../ids.ts";
import type { Plan } from "../schema.ts";
import { cableWaypoints, placeWaypoint, waypointSlot } from "../waypoints.ts";
import { EditError, type EditHandlers } from "./common.ts";

type P3 = { x: number; y: number; z: number };

function requireWaypoints(plan: Plan, waypointIds: readonly string[]): void {
  const ids = new Set(plan.waypoints.map((w) => w.id));
  for (const id of waypointIds) if (!ids.has(id)) throw new EditError(`waypoint ${id} does not exist`);
}

/**
 * Waypoint edits (PRD #172 "App: drag and pin"). Each is one undo step, and the cables whose
 * Waypoints change re-route (their record changed, `rerouteScope`). Positions keep their height
 * (the drag's plane) and go where `placeWaypoint` puts them (the 100 mm lattice; on a wall zone,
 * the nearest Wall face first).
 */
export const waypointEdits = {
  /**
   * Pin cables at a point: each cable gets its own Waypoint there. `grabbedAt` is where the run
   * was grabbed on the cable's saved route: the new Waypoint goes there in the cable's Waypoint
   * order (`waypointSlot`; last without it). The Route lists the new order.
   */
  addWaypoints(
    plan: Plan,
    { cableIds, position, grabbedAt }: { cableIds: string[]; position: P3; grabbedAt?: P3 },
  ): Plan {
    const cables = new Set(plan.cables.map((c) => c.id));
    for (const id of cableIds) if (!cables.has(id)) throw new EditError(`cable ${id} does not exist`);
    const at = placeWaypoint(plan, position);
    const counters = { ...plan.counters };
    const added: Plan["waypoints"] = [];
    const orders = new Map<string, string[]>();
    for (const cableId of new Set(cableIds)) {
      const id = nextId(counters, "waypoint");
      added.push({ id, cableId, position: at });
      const order = cableWaypoints(plan, cableId).map((w) => w.id);
      const slot = grabbedAt === undefined ? order.length : waypointSlot(plan, cableId, grabbedAt);
      order.splice(slot, 0, id);
      orders.set(cableId, order);
    }
    return {
      ...plan,
      counters,
      waypoints: [...plan.waypoints, ...added],
      routes: plan.routes.map((r) => {
        const order = orders.get(r.cableId);
        return order === undefined ? r : { ...r, waypointIds: order };
      }),
    };
  },

  /**
   * Move a Drop (or its Drill point): each cable end gets a ceiling Waypoint at the new hole that
   * records the end (`from` / `to`), or its end's Waypoint moves there. A `from` Waypoint goes first
   * in the cable's Waypoint order, a `to` one last. That end then runs along the wall zone to the
   * hole and rises through it (the router). `position` is at ceiling height; it goes onto the
   * nearest Wall face (`placeWaypoint`).
   */
  moveDrop(
    plan: Plan,
    { ends, position }: { ends: { cableId: string; end: "from" | "to" }[]; position: P3 },
  ): Plan {
    const cables = new Set(plan.cables.map((c) => c.id));
    for (const { cableId } of ends)
      if (!cables.has(cableId)) throw new EditError(`cable ${cableId} does not exist`);
    const at = placeWaypoint(plan, position);
    const counters = { ...plan.counters };
    const moved = new Set<string>();
    const added: Plan["waypoints"] = [];
    const orders = new Map<string, string[]>();
    for (const { cableId, end } of ends) {
      const own = plan.waypoints.find((w) => w.cableId === cableId && w.end === end);
      let id: string;
      if (own !== undefined) {
        moved.add(own.id);
        id = own.id;
      } else {
        id = nextId(counters, "waypoint");
        added.push({ id, cableId, position: at, end });
      }
      // The end's Waypoint is first (`from`) or last (`to`) in the cable's order.
      const order = (orders.get(cableId) ?? cableWaypoints(plan, cableId).map((w) => w.id)).filter(
        (x) => x !== id,
      );
      if (end === "from") order.unshift(id);
      else order.push(id);
      orders.set(cableId, order);
    }
    return {
      ...plan,
      counters,
      waypoints: [...plan.waypoints.map((w) => (moved.has(w.id) ? { ...w, position: at } : w)), ...added],
      routes: plan.routes.map((r) => {
        const order = orders.get(r.cableId);
        return order === undefined ? r : { ...r, waypointIds: order };
      }),
    };
  },

  /** Move Waypoints (every cable locked at one spot, or one of them) to a point. */
  moveWaypoints(plan: Plan, { waypointIds, position }: { waypointIds: string[]; position: P3 }): Plan {
    requireWaypoints(plan, waypointIds);
    const at = placeWaypoint(plan, position);
    const moving = new Set(waypointIds);
    return {
      ...plan,
      waypoints: plan.waypoints.map((w) => (moving.has(w.id) ? { ...w, position: at } : w)),
    };
  },

  /** Remove Waypoints (a pin, every pin of a cable, or a Waypoint whose cable is gone) and take them off their Routes. */
  removeWaypoints(plan: Plan, { waypointIds }: { waypointIds: string[] }): Plan {
    requireWaypoints(plan, waypointIds);
    const gone = new Set(waypointIds);
    return {
      ...plan,
      waypoints: plan.waypoints.filter((w) => !gone.has(w.id)),
      routes: plan.routes.map((r) =>
        r.waypointIds.some((id) => gone.has(id))
          ? { ...r, waypointIds: r.waypointIds.filter((id) => !gone.has(id)) }
          : r,
      ),
    };
  },
} satisfies EditHandlers;
