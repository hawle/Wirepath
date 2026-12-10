import type { Segment } from "@wirepath/engine";
import { createStore, useStore } from "zustand";
import type { RoutePick } from "../routing/routePick.ts";

/** A Segment shown on the plan from the BOM: what the Back to BOM pill and the plan's Segment mark draw. */
export interface ShownSegment {
  readonly segment: Segment;
  /** The run pick it made; the mark shows while this pick stands. */
  readonly pick: RoutePick;
}

/**
 * The BOM page's own state, kept while the app is open (never saved): the open Segment row, the
 * page's scroll place (so Back to BOM returns there), and the Segment shown on the plan.
 */
export interface BomUiState {
  readonly openSegment: number | null;
  readonly scrollTop: number;
  readonly shown: ShownSegment | null;
  setOpenSegment(n: number | null): void;
  setScrollTop(top: number): void;
  setShown(shown: ShownSegment | null): void;
}

const INITIAL = { openSegment: null, scrollTop: 0, shown: null } as const;

export const bomUiStore = createStore<BomUiState>()((set) => ({
  ...INITIAL,
  setOpenSegment: (openSegment) => set({ openSegment }),
  setScrollTop: (scrollTop) => set({ scrollTop }),
  setShown: (shown) => set({ shown }),
}));

export const useBomUi = <T>(select: (s: BomUiState) => T): T => useStore(bomUiStore, select);

/** Back to how a project opens. */
export const resetBomUi = (): void => bomUiStore.setState(INITIAL);
