import {
  applyEdit,
  buildRoutingInput,
  keepOutAt,
  route,
  snapWaypoint,
  type Edit,
  type Plan,
} from "@wirepath/engine";
import { createStore, useStore } from "zustand";
import { t } from "../messages/t.ts";
import { sessionStore } from "../session/store.ts";
import { pickRoute } from "./pickRoute.ts";
import { dragBands, distanceToPath, planeOf, type Band, type P3, type WaypointSpot } from "./pins.ts";
import { routingStore } from "./routingStore.ts";

/*
 * Drag and pin (#190): the drag itself, shared by 2D and 3D. The views turn the pointer into a
 * plan point on the drag's plane and call `moveDrag`; nothing changes in the Plan until release,
 * which is one edit (add, move or remove Waypoints), so it re-routes and undoes as one step.
 *
 * #191 (Drops, Drill points, boxes) builds on this: start a drag of another kind, keep `at` /
 * `z` / `bands` / the label, and commit its own edit in `endDrag`.
 */

type Pt = { readonly x: number; readonly y: number };

/** Releasing within this (plan mm) of every cable's route without the Waypoint removes it. */
export const REMOVE_MM = 220;

export interface PinDrag {
  /** A run (new Waypoints) or a ◆ (the Waypoints at that spot move). */
  readonly kind: "run" | "waypoint";
  readonly cableIds: readonly string[];
  /** The Waypoints being moved (a ◆ drag). */
  readonly waypointIds: readonly string[];
  /** The plane it moves on (absolute mm): the attic cable plane, a wall zone or the ceiling. */
  readonly z: number;
  /** Where it was grabbed (on the route, or the ◆), and where it is now; both snapped to 100 mm. */
  readonly origin: P3;
  readonly grabbedAt: P3;
  readonly at: P3;
  readonly bands: readonly Band[];
  /** Over the route each cable would take without this Waypoint: release removes it. */
  readonly willRemove: boolean;
  /** The Keep-out area the drop point is in (Route through keep-out), or null. */
  readonly keepOut: string | null;
}

export interface PinToast {
  readonly id: number;
  readonly text: string;
}

interface PinDragState {
  readonly drag: PinDrag | null;
  /** "Pinned 3 cables", with Undo, for a few seconds after each pin change. */
  readonly toast: PinToast | null;
}

export const pinDragStore = createStore<PinDragState>()(() => ({ drag: null, toast: null }));
export const usePinDrag = <T>(select: (s: PinDragState) => T): T => useStore(pinDragStore, select);

const TOAST_MS = 6000;
let toastSeq = 0;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

export function showPinToast(text: string): void {
  clearTimeout(toastTimer);
  pinDragStore.setState({ toast: { id: ++toastSeq, text } });
  toastTimer = setTimeout(() => pinDragStore.setState({ toast: null }), TOAST_MS);
}

export function dismissPinToast(): void {
  clearTimeout(toastTimer);
  pinDragStore.setState({ toast: null });
}

/** Each cable's route without the dragged Waypoints (worked out on the first move of a ◆ drag). */
let unpinned: { key: PinDrag; paths: P3[][] } | null = null;

const plan = (): Plan | null => sessionStore.getState().plan;

/** Start dragging a run's handle (all its cables) or, with Alt, one cable at the point it was grabbed. */
export function startRunDrag(cableIds: readonly string[], grabbedAt: P3): boolean {
  const p = plan();
  if (p === null || cableIds.length === 0) return false;
  const origin = snapWaypoint(grabbedAt);
  pinDragStore.setState({
    drag: {
      kind: "run",
      cableIds,
      waypointIds: [],
      z: grabbedAt.z,
      origin,
      grabbedAt,
      at: origin,
      bands: dragBands(p, cableIds, grabbedAt.z, { grabbedAt }),
      willRemove: false,
      keepOut: keepOutAt(p, origin),
    },
  });
  routingStore.getState().setHoverCable(null);
  return true;
}

/** Start dragging a ◆: every Waypoint at that spot moves (a click picks it). */
export function startWaypointDrag(spot: WaypointSpot): boolean {
  const p = plan();
  if (p === null) return false;
  pinDragStore.setState({
    drag: {
      kind: "waypoint",
      cableIds: spot.cableIds,
      waypointIds: spot.waypointIds,
      z: spot.at.z,
      origin: spot.at,
      grabbedAt: spot.at,
      at: spot.at,
      bands: dragBands(p, spot.cableIds, spot.at.z, { waypointIds: spot.waypointIds }),
      willRemove: false,
      keepOut: keepOutAt(p, spot.at),
    },
  });
  return true;
}

/** The routes the cables would take without the dragged Waypoints, from the engine's router. */
function unpinnedPaths(p: Plan, d: PinDrag): P3[][] {
  if (unpinned?.key === d) return unpinned.paths;
  const without = applyEdit(p, { type: "removeWaypoints", waypointIds: [...d.waypointIds] });
  const result = route(buildRoutingInput(without), without, d.cableIds);
  const segments = new Map(result.segments.map((s) => [s.id, s]));
  const paths = d.cableIds.map((id) =>
    (result.routes.find((r) => r.cableId === id)?.segmentIds ?? []).flatMap(
      (s) => segments.get(s)?.path ?? [],
    ),
  );
  unpinned = { key: d, paths };
  return paths;
}

/** On a wall zone the drag slides along the nearest room face of the Level (the router needs it there). */
function ontoFace(p: Plan, point: Pt, z: number): Pt {
  const level = p.levels.find((l) => z >= l.elevationMm && z <= l.elevationMm + l.ceilingHeightMm + 50);
  let best: { at: Pt; d: number } | null = null;
  for (const f of p.wallFaces) {
    if (f.levelId !== level?.id) continue;
    const dx = f.b.x - f.a.x;
    const dy = f.b.y - f.a.y;
    const length2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((point.x - f.a.x) * dx + (point.y - f.a.y) * dy) / length2));
    const at = { x: f.a.x + t * dx, y: f.a.y + t * dy };
    const d = Math.hypot(point.x - at.x, point.y - at.y);
    if (best === null || d < best.d) best = { at, d };
  }
  return best?.at ?? point;
}

/** The pointer moved to plan point `point` on the drag's plane. */
export function moveDrag(point: Pt): void {
  const s = pinDragStore.getState();
  const d = s.drag;
  const p = plan();
  if (d === null || p === null) return;
  const onPlane = planeOf(p, d.z) === "wall-zone" ? ontoFace(p, point, d.z) : point;
  const at = snapWaypoint({ ...onPlane, z: d.z });
  if (at.x === d.at.x && at.y === d.at.y) return;
  const willRemove =
    d.kind === "waypoint" &&
    d.cableIds.length > 0 &&
    unpinnedPaths(p, d).every((path) => path.length > 1 && distanceToPath(at, path, d.z) < REMOVE_MM);
  const next = { ...d, at, willRemove, keepOut: keepOutAt(p, at) };
  if (unpinned?.key === d) unpinned = { ...unpinned, key: next };
  pinDragStore.setState({ drag: next });
}

/** "1 cable", "3 cables". */
export const cablesCount = (n: number): string =>
  n === 1 ? t("pins.oneCable") : t("pins.cables", { count: n });

/** The label beside the pointer while dragging. */
export function dragLabel(d: PinDrag): { readonly text: string; readonly warn: boolean } {
  if (d.willRemove) return { text: t("pins.releaseToRemove"), warn: false };
  if (d.keepOut !== null) return { text: t("pins.inKeepOut"), warn: true };
  return { text: t("pins.releaseToPin", { cables: cablesCount(d.cableIds.length) }), warn: false };
}

const picksSpot = (ids: readonly string[]) => {
  if (ids.length > 0) pickRoute({ kind: "waypoint", id: ids[0]!, ids });
};

/**
 * Release: write the pins as one edit, pick the new Waypoint and say so with Undo. A release where
 * it started is a click: a ◆ gets picked (Delete removes it), a handle does nothing.
 */
export function endDrag(): void {
  const d = pinDragStore.getState().drag;
  pinDragStore.setState({ drag: null });
  unpinned = null;
  const session = sessionStore.getState();
  const before = session.plan;
  if (d === null || before === null) return;
  const moved = d.at.x !== d.origin.x || d.at.y !== d.origin.y;
  if (!moved && !d.willRemove) {
    if (d.kind === "waypoint") picksSpot(d.waypointIds);
    return;
  }
  const position = { x: d.at.x, y: d.at.y, z: d.z };
  let edit: Edit;
  if (d.kind === "run") {
    edit = { type: "addWaypoints", cableIds: [...d.cableIds], position, grabbedAt: d.grabbedAt };
  } else if (d.willRemove) {
    edit = { type: "removeWaypoints", waypointIds: [...d.waypointIds] };
  } else {
    edit = { type: "moveWaypoints", waypointIds: [...d.waypointIds], position };
  }
  if (session.applyEdit(edit) !== null) return;
  if (d.willRemove) {
    routingStore.getState().clearPick();
    showPinToast(t("pins.removed"));
    return;
  }
  if (d.kind === "run") {
    const old = new Set(before.waypoints.map((w) => w.id));
    picksSpot((sessionStore.getState().plan?.waypoints ?? []).filter((w) => !old.has(w.id)).map((w) => w.id));
    showPinToast(t("pins.pinned", { cables: cablesCount(d.cableIds.length) }));
  } else {
    picksSpot(d.waypointIds);
    showPinToast(t("pins.moved"));
  }
}

/** Esc: drop the drag, nothing changes. False when there was none. */
export function cancelDrag(): boolean {
  if (pinDragStore.getState().drag === null) return false;
  pinDragStore.setState({ drag: null });
  unpinned = null;
  return true;
}

/** Remove Waypoints (Delete on a picked ◆, Remove Waypoint, Remove all, the Warnings' fix) as one step. */
export function removeWaypoints(waypointIds: readonly string[]): void {
  if (waypointIds.length === 0) return;
  if (sessionStore.getState().applyEdit({ type: "removeWaypoints", waypointIds: [...waypointIds] }) !== null)
    return;
  const picked = routingStore.getState().picked;
  if (picked?.kind === "waypoint" && picked.ids.every((id) => waypointIds.includes(id)))
    routingStore.getState().clearPick();
  showPinToast(
    waypointIds.length === 1 ? t("pins.removed") : t("pins.removedMany", { count: waypointIds.length }),
  );
}
