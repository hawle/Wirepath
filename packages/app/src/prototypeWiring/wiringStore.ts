// PROTOTYPE (throwaway): the wiring edits (pins) and the prototype's UI state, in memory only.
import { useMemo } from "react";
import { create } from "zustand";
import { useSession } from "../session/store.ts";
import { usePins } from "./pins.ts";
import { computeTopology, GROUPS, NO_EDITS, type Topology, type WiringEdits } from "./topology.ts";

export type MainTab = "plan" | "circuits" | "diagram" | "3d";

interface WiringUi {
  tab: MainTab;
  edits: WiringEdits;
  /** The Circuit drawn on the plan (hover or click in the list). */
  focus: string | null;
  hover: string | null;
  /** Picking lights on the plan for one switch gang. */
  picking: { switchId: string; gang: number } | null;
  /** Placing a Room junction box: the next click on the plan. */
  placingBox: number | null;
  /** The drop hint shown next to the pointer while dragging in the Circuit diagram. */
  hint: { text: string; x: number; y: number } | null;
  /** The device being dragged (dataTransfer is unreadable during dragover). */
  dragId: string | null;
  /** The Circuits tab's open dialog: a Circuit to edit, or "new". */
  dialog: string | null;
  /** Which tab of the dialog's right pane opens first. */
  dialogTab: "devices" | "links";
  /** Show every Circuit on the plan, not just the focused one. */
  showAll: boolean;
  /** Variant C (schematic) and B (drawer) panel open. */
  panelOpen: boolean;
  set: (patch: Partial<Omit<WiringUi, "set" | "edit">>) => void;
  edit: (fn: (e: WiringEdits) => WiringEdits) => void;
}

export const wiringStore = create<WiringUi>((set) => ({
  tab: (new URLSearchParams(location.search).get("tab") as MainTab | null) ?? "plan",
  edits: NO_EDITS,
  focus: null,
  hover: null,
  picking: null,
  placingBox: null,
  showAll: false,
  hint: null,
  dragId: null,
  dialog: null,
  dialogTab: "devices",
  panelOpen: true,
  set: (patch) => set(patch),
  edit: (fn) => set((s) => ({ edits: fn(s.edits) })),
}));
export const NO_EDITS_RESET = NO_EDITS;
export const useWiring = <T,>(sel: (s: WiringUi) => T): T => wiringStore(sel);

export function useTopology(): Topology | null {
  const plan = useSession((s) => s.plan);
  const levelId = useSession((s) => s.activeLevelId);
  const edits = useWiring((s) => s.edits);
  const boxAt = usePins((s) => s.boxAt);
  return useMemo(() => {
    const t = plan === null || levelId === null ? null : computeTopology(plan, levelId, edits);
    // #163: a box moved by drag is pinned where it was dropped.
    if (t !== null) for (const [id, at] of Object.entries(boxAt)) { const b = t.boxes.get(id); if (b !== undefined) t.boxes.set(id, { ...b, at }); }
    (window as unknown as { __topo: unknown }).__topo = t;
    return t;
  }, [plan, levelId, edits, boxAt]);
}

/* Actions. Every one pins what it changes. */
const ed = (fn: (e: WiringEdits) => WiringEdits) => wiringStore.getState().edit(fn);

export const actions = {
  newCircuit(kind: "lights" | "sockets", t: Topology, name?: string): string {
    const prefix = kind === "lights" ? "L" : "S";
    const n = Math.max(0, ...t.circuits.filter((c) => c.label.startsWith(prefix)).map((c) => Number(c.label.slice(1)) || 0)) + 1;
    const id = `uc-${Date.now()}`;
    const groupId = kind === "lights" ? GROUPS[0].id : GROUPS[1].id;
    ed((e) => ({ ...e, userCircuits: [...e.userCircuits, { id, label: `${prefix}${n}`, kind, groupId, ...(name ? { name } : {}) }] }));
    wiringStore.getState().set({ focus: id });
    return id;
  },
  deleteCircuit(id: string) {
    ed((e) => ({
      ...e,
      userCircuits: e.userCircuits.filter((c) => c.id !== id),
      assign: Object.fromEntries(Object.entries(e.assign).filter(([, c]) => c !== id)),
    }));
  },
  assign(deviceId: string, circuitId: string) {
    ed((e) => ({ ...e, assign: { ...e.assign, [deviceId]: circuitId } }));
  },
  rename(circuitId: string, name: string) {
    ed((e) => ({ ...e, names: { ...e.names, [circuitId]: name } }));
  },
  takeOff(deviceId: string) {
    ed((e) => ({ ...e, assign: { ...e.assign, [deviceId]: "none" } }));
  },
  unassign(deviceId: string) {
    ed((e) => {
      const { [deviceId]: _, ...rest } = e.assign;
      return { ...e, assign: rest };
    });
  },
  setOrder(circuitId: string, boxIds: string[]) {
    ed((e) => ({ ...e, order: { ...e.order, [circuitId]: boxIds } }));
  },
  setChains(circuitId: string, boxId: string, chains: string[][]) {
    ed((e) => ({ ...e, chains: { ...e.chains, [`${circuitId}|${boxId}`]: chains.filter((c) => c.length > 0) } }));
  },
  /** Back to the tool's proposal for a Circuit: its order and chains. */
  unpinCircuit(circuitId: string) {
    ed((e) => {
      const { [circuitId]: _, ...order } = e.order;
      const chains = Object.fromEntries(Object.entries(e.chains).filter(([k]) => !k.startsWith(`${circuitId}|`)));
      return { ...e, order, chains };
    });
  },
  setLink(switchId: string, gang: number, lightIds: string[]) {
    ed((e) => ({ ...e, links: { ...e.links, [`${switchId}:${gang}`]: lightIds } }));
  },
  unpinLink(switchId: string, gang: number) {
    ed((e) => {
      const { [`${switchId}:${gang}`]: _, ...links } = e.links;
      return { ...e, links };
    });
  },
  addBox(spaceId: string, at: { x: number; y: number }, cross: number) {
    ed((e) => ({ ...e, userBoxes: [...e.userBoxes, { id: `ubox-${e.userBoxes.length + 1}`, spaceId, at, cross }] }));
  },
  removeBox(id: string) {
    ed((e) => ({ ...e, userBoxes: e.userBoxes.filter((b) => b.id !== id) }));
  },
};

/** Move an item in a list (drag to reorder). */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  const [x] = out.splice(from, 1);
  out.splice(to > from ? to - 1 : to, 0, x!);
  return out;
}

/** Drag payloads, via dataTransfer. */
export const DND = {
  device: "application/x-wp-device",
  box: "application/x-wp-box",
  chainItem: "application/x-wp-chain-item",
};
