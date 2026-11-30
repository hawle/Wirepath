import { createStore } from "zustand";
import type { SnapResult } from "../../canvas/snapping.ts";
import type { Point } from "../../view/matrix.ts";
import type { Partner } from "./partner.ts";

/** The wall's far edge in the image on each side of a face, in mm from it; null when none. */
export interface ImageEdges {
  readonly 1: number | null;
  readonly [-1]: number | null;
}

/** The previous pair of a wall-pair chain, to trim its partner to the next corner. */
export interface Chain {
  /** The partner face as it was committed. */
  readonly partnerId: string;
  readonly partner: { readonly a: Point; readonly b: Point };
  readonly side: 1 | -1;
}

/** The Wall face tool's drawing while it is going on. */
export interface WallFaceDraft {
  /**
   * The corners clicked so far, in plan mm. Single faces: the polyline. Wall pairs: the face's
   * start, then its end (the partner is then being set).
   */
  readonly corners: readonly Point[];
  /** Where the next corner would go: the snapped cursor, or the typed length along it. */
  readonly next: SnapResult | null;
  /** The raw cursor, for the direction of a typed length. */
  readonly cursor: Point | null;
  /** Wall pairs: the partner for the cursor now, once the face is set. */
  readonly partner: Partner | null;
  /** Wall pairs: the image's wall edges either side of the face, once the face is set. */
  readonly edges: ImageEdges | null;
  /** Wall pairs: the pair just committed, while the chain goes on. */
  readonly chain: Chain | null;
}

export const EMPTY_DRAFT: WallFaceDraft = {
  corners: [],
  next: null,
  cursor: null,
  partner: null,
  edges: null,
  chain: null,
};

export const wallFaceDraft = createStore<WallFaceDraft>()(() => EMPTY_DRAFT);
