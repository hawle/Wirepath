// PROTOTYPE (throwaway, #162): the route views' UI state and the fake routes, in memory only.
// ?routes=A|B|C picks the variant on the 3D tab.
import { useMemo } from "react";
import { create } from "zustand";
import { useSession } from "../session/store.ts";
import { computeRoutes, type RouteResult } from "./routes.ts";
import { useTopology } from "./wiringStore.ts";

export type RouteVariant = "A" | "B" | "C";
export const VARIANTS: { key: RouteVariant; name: string }[] = [
  { key: "A", name: "Colour by Circuit + legend" },
  { key: "B", name: "Bundles, colour on demand" },
  { key: "C", name: "Attic plan beside 3D" },
];

interface RoutesUi {
  variant: RouteVariant;
  /** Circuits hidden by the filter. */
  hidden: string[];
  /** A clicked stretch (route Segment), or a Drill point / Crossing id. */
  picked: string | null;
  /** One cable isolated from the picked list. */
  cable: string | null;
  hoverCable: string | null;
  showAreas: boolean;
  showDrills: boolean;
  popover: { x: number; y: number } | null;
  /** C: which panes show, and the plan's share of the width. */
  layout: "plan" | "both" | "3d";
  split: number;
  /** A legend chip under the pointer: its Circuit lights up. */
  hoverCircuit: string | null;
  /** Round 3: the Routes layer on the Plan tab (2D and the 3D pane). */
  routesOn: boolean;
  /** Round 4: the Circuit legend and the Inspector are drawers over the stage. */
  legendOpen: boolean;
  inspOpen: boolean;
  /** Round 8: the room shown on its own in 2D and 3D (everything else faded). */
  isolate: string | null;
  set: (patch: Partial<Omit<RoutesUi, "set">>) => void;
}

const initial = (new URLSearchParams(location.search).get("routes") ?? "A").toUpperCase() as RouteVariant;

export const routesStore = create<RoutesUi>((set) => ({
  variant: VARIANTS.some((v) => v.key === initial) ? initial : "A",
  hidden: [],
  picked: null,
  cable: null,
  hoverCable: null,
  showAreas: true,
  showDrills: true,
  popover: null,
  layout: "both",
  split: 0.45,
  hoverCircuit: null,
  routesOn: true,
  legendOpen: false,
  inspOpen: false,
  isolate: null,
  set: (patch) => set(patch),
}));
export const useRoutesUi = <T,>(f: (s: RoutesUi) => T) => routesStore(f);

export function setVariant(v: RouteVariant) {
  routesStore.getState().set({ variant: v, picked: null, cable: null, popover: null });
  const url = new URL(location.href);
  url.searchParams.set("routes", v);
  history.replaceState(history.state, "", url);
}

export function useRoutes(): RouteResult | null {
  const plan = useSession((s) => s.plan);
  const levelId = useSession((s) => s.activeLevelId);
  const t = useTopology();
  return useMemo(() => {
    if (plan === null || levelId === null || t === null) return null;
    const r = computeRoutes(plan, levelId, t);
    (window as unknown as { __routes: unknown }).__routes = r;
    return r;
  }, [plan, levelId, t]);
}

/** The cables lit by the current pick (a stretch, Drill point or Crossing), or null for none. */
export function litCables(r: RouteResult, picked: string | null, cable: string | null, circuit: string | null = null): Set<string> | null {
  if (cable !== null) return new Set([cable]);
  if (circuit !== null && picked === null) return new Set(r.cables.filter((c) => c.circuitId === circuit).map((c) => c.id));
  if (picked === null) return null;
  const st = r.stretches.find((s) => s.key === picked);
  if (st !== undefined) return new Set(st.cableIds);
  const d = r.drills.find((x) => x.id === picked) ?? r.crossings.find((x) => x.id === picked);
  if (d !== undefined) return new Set(d.cableIds);
  const atBox = r.cables.filter((c) => c.from === picked || c.to === picked);
  return atBox.length === 0 ? null : new Set(atBox.map((c) => c.id));
}

/** What the current pick is, for the panels. */
export function pickedThing(r: RouteResult, picked: string | null) {
  if (picked === null) return null;
  const st = r.stretches.find((s) => s.key === picked);
  if (st !== undefined) {
    const len = Math.abs(st.a.x - st.b.x) + Math.abs(st.a.y - st.b.y) + Math.abs(st.a.z - st.b.z);
    const title = { attic: "Attic run", drop: "Drop", "wall-zone": "Wall-zone run", "device-stub": "Device stub" }[st.kind];
    return { title, detail: `${(len / 1000).toFixed(1)} m`, cableIds: st.cableIds };
  }
  const d = r.drills.find((x) => x.id === picked);
  if (d !== undefined) return { title: "Drill point", detail: "through the ceiling", cableIds: d.cableIds };
  const c = r.crossings.find((x) => x.id === picked);
  if (c !== undefined)
    return { title: "Crossing", detail: `${(c.lengthMm / 1000).toFixed(1)} m through the Walkway (Avoid area)`, cableIds: c.cableIds };
  const b = r.boxes.find((x) => x.id === picked);
  if (b !== undefined) {
    const ids = r.cables.filter((x) => x.from === b.id || x.to === b.id).map((x) => x.id);
    return { title: "Room junction box", detail: `${b.roomName}${b.user ? " · placed by you" : ""}`, cableIds: ids };
  }
  return null;
}
