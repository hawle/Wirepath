import { createStore } from "zustand";
import type { SnapResult } from "../../canvas/snapping.ts";
import type { Point } from "../../view/matrix.ts";

/** The Wall face tool's polyline while it is being drawn. */
export interface WallFaceDraft {
  /** The corners clicked so far, in plan mm. */
  readonly corners: readonly Point[];
  /** Where the next corner would go: the snapped cursor, or the typed length along it. */
  readonly next: SnapResult | null;
  /** The raw cursor, for the direction of a typed length. */
  readonly cursor: Point | null;
}

export const EMPTY_DRAFT: WallFaceDraft = { corners: [], next: null, cursor: null };

export const wallFaceDraft = createStore<WallFaceDraft>()(() => EMPTY_DRAFT);
