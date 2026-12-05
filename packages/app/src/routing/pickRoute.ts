import { sessionStore } from "../session/store.ts";
import type { RoutePick } from "./routePick.ts";
import { routingStore } from "./routingStore.ts";

/**
 * The Routes layer takes clicks (in 2D and 3D) only with the Select tool, and only while Routes
 * is on (#186).
 */
export const routesPickable = (): boolean =>
  routingStore.getState().routesOn && sessionStore.getState().tool === "select";

/** Picks a run, Drill point, Crossing or box. A pick and a selection never stand together. */
export function pickRoute(pick: RoutePick): void {
  sessionStore.getState().clearSelection();
  routingStore.getState().pick(pick);
}
