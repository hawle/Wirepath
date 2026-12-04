// PROTOTYPE (throwaway, branch prototype/circuit-list-shadcn), ticket #163 "Drag and pin in 3D":
// the route pins (Waypoints on cables, moved Room junction boxes), the drag in progress, a small
// undo stack and the ?drag=A|B|C variant. In memory only.
import { create } from "zustand";
import type { Point } from "../view/matrix.ts";
import type { P3 } from "./routes.ts";

export type DragVariant = "A" | "B" | "C";
export const DRAG_VARIANTS: { key: DragVariant; name: string; hint: string }[] = [
  { key: "A", name: "Select, then drag a handle (picked: 1d)", hint: "Click a run or a Drill point: a handle appears. Drag it to move every cable there. Alt+drag any run to move only the cable under the pointer." },
  { key: "B", name: "Grab and drag", hint: "Press on any run or Drill point and drag: every cable there follows. Hold Alt to grab only the cable under the pointer." },
  { key: "C", name: "Edit routes mode", hint: "Turn on Edit routes in the bottom bar: every run shows a + handle, every pin a handle. Drawing on the plan is paused until Done." },
];

/** A cable's identity across re-routes: Circuit, role and both ends. */
export const cableKey = (c: { circuitId: string; label: string; from: string; to: string }) => `${c.circuitId}|${c.label}|${c.from}|${c.to}`;

export interface Drag {
  kind: "waypoint" | "box";
  /** Cables being moved (keys), for a waypoint drag. */
  keys: string[];
  /** Moving an existing Waypoint: its index on each cable (same index on all, see moveWaypoint). */
  existing: { key: string; index: number }[] | null;
  boxId: string | null;
  /** The height the drag runs at (attic plane or wall zone), mm above the Level's floor. */
  z: number;
  at: Point;
  /** The rubber band: the via points just before and after the grabbed point, per cable. */
  bands: { from: P3; to: P3; colour: string }[];
  /** Dropped back on the route without this Waypoint: release removes it. */
  willRemove: boolean;
}

interface PinsState {
  variant: DragVariant;
  waypoints: Record<string, P3[]>;
  boxAt: Record<string, Point>;
  /** The Waypoint spot picked (for Delete): every cable pinned there. */
  selectedPin: P3 | null;
  editMode: boolean;
  drag: Drag | null;
  /** Fake "routing…" after a release (dimmed cables, #159). */
  routing: boolean;
  history: { waypoints: Record<string, P3[]>; boxAt: Record<string, Point>; label: string }[];
  /** Last pin change, shown as a toast with Undo. */
  toast: { label: string; at: number } | null;
  set: (p: Partial<Omit<PinsState, "set">>) => void;
}

const initial = (new URLSearchParams(location.search).get("drag") ?? "A").toUpperCase() as DragVariant;

export const pinsStore = create<PinsState>((set) => ({
  variant: DRAG_VARIANTS.some((v) => v.key === initial) ? initial : "A",
  waypoints: {},
  boxAt: {},
  selectedPin: null,
  editMode: false,
  drag: null,
  routing: false,
  history: [],
  toast: null,
  set: (p) => set(p),
}));
export const usePins = <T,>(f: (s: PinsState) => T) => pinsStore(f);

export function setDragVariant(v: DragVariant) {
  pinsStore.getState().set({ variant: v, editMode: false, drag: null, selectedPin: null });
  const url = new URL(location.href);
  url.searchParams.set("drag", v);
  history.replaceState(history.state, "", url);
}

let routingTimer = 0;
/** Commit a pin change: push undo, show the toast, fake a short re-route. */
export function commitPins(label: string, next: { waypoints?: Record<string, P3[]>; boxAt?: Record<string, Point> }) {
  const s = pinsStore.getState();
  s.set({
    history: [...s.history, { waypoints: s.waypoints, boxAt: s.boxAt, label }].slice(-50),
    waypoints: next.waypoints ?? s.waypoints,
    boxAt: next.boxAt ?? s.boxAt,
    toast: { label, at: Date.now() },
    routing: true,
    drag: null,
  });
  clearTimeout(routingTimer);
  routingTimer = window.setTimeout(() => pinsStore.getState().set({ routing: false }), 350);
}

export function undoPin() {
  const s = pinsStore.getState();
  const last = s.history.at(-1);
  if (last === undefined) return;
  s.set({ waypoints: last.waypoints, boxAt: last.boxAt, history: s.history.slice(0, -1), selectedPin: null, toast: { label: `Undid: ${last.label}`, at: Date.now() } });
}

const same = (a: P3, b: P3) => a.x === b.x && a.y === b.y && a.z === b.z;
/** Remove the Waypoint at a spot, from every cable pinned there (or only `onlyKey`). */
export function removeWaypoint(at: P3, onlyKey: string | null = null) {
  const s = pinsStore.getState();
  const waypoints: Record<string, P3[]> = {};
  for (const [k, list] of Object.entries(s.waypoints)) {
    const next = onlyKey !== null && k !== onlyKey ? list : list.filter((w) => !same(w, at));
    if (next.length > 0) waypoints[k] = next;
  }
  s.set({ selectedPin: null });
  commitPins("Removed a Waypoint", { waypoints });
}

export function clearCablePins(key: string) {
  const s = pinsStore.getState();
  const waypoints = { ...s.waypoints };
  delete waypoints[key];
  commitPins("Removed this cable's Waypoints", { waypoints });
}

export function unpinBox(id: string) {
  const s = pinsStore.getState();
  const boxAt = { ...s.boxAt };
  delete boxAt[id];
  commitPins("Unpinned the box", { boxAt });
}

// Ctrl/Cmd+Z undoes the last pin, Delete removes the picked Waypoint, Esc ends Edit routes.
window.addEventListener(
  "keydown",
  (e) => {
    const s = pinsStore.getState();
    const el = e.target as HTMLElement | null;
    if (el !== null && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z" && s.history.length > 0 && s.toast !== null && Date.now() - s.toast.at < 60_000) {
      e.preventDefault();
      e.stopImmediatePropagation();
      undoPin();
    } else if ((e.key === "Delete" || e.key === "Backspace") && s.selectedPin !== null) {
      e.preventDefault();
      e.stopImmediatePropagation();
      removeWaypoint(s.selectedPin);
    } else if (e.key === "Escape" && s.drag !== null) {
      e.stopImmediatePropagation();
      s.set({ drag: null });
    }
  },
  true,
);
