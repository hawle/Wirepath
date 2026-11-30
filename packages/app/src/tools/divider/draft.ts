import { createStore, useStore } from "zustand";
import type { SnapResult } from "../../canvas/snapping.ts";
import type { Point } from "../../view/matrix.ts";

/** The Room divider being drawn. */
export interface DividerDraft {
  /** The corners clicked so far, in plan mm; the first lies on a Wall face or a divider. */
  readonly corners: readonly Point[];
  /** Where the next corner would go: the snapped cursor, or the typed length along it. */
  readonly next: SnapResult | null;
}

export const EMPTY_DIVIDER_DRAFT: DividerDraft = { corners: [], next: null };

export const dividerDraft = createStore<DividerDraft>()(() => EMPTY_DIVIDER_DRAFT);

export const useDividerDraft = <T>(selector: (state: DividerDraft) => T): T =>
  useStore(dividerDraft, selector);
