import { createStore } from "zustand";
import type { SnapResult } from "../../canvas/snapping.ts";
import type { Point } from "../../view/matrix.ts";

/** The Attic area tools' shape while it is being drawn. */
export interface AreaDraft {
  /** The corners clicked so far, in plan mm. */
  readonly corners: readonly Point[];
  /** Where the next corner would go: the snapped cursor. */
  readonly next: SnapResult | null;
  /** The button is down on empty ground: a click starts a polygon, a drag draws a rectangle. */
  readonly press: { readonly raw: Point; readonly start: Point; readonly dragged: boolean } | null;
  /** The rectangle being dragged, as a polygon. */
  readonly rectangle: readonly Point[] | null;
}

export const EMPTY_AREA_DRAFT: AreaDraft = { corners: [], next: null, press: null, rectangle: null };

export const areaDraft = createStore<AreaDraft>()(() => EMPTY_AREA_DRAFT);
