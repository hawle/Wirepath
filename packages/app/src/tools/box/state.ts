import { createStore } from "zustand";
import type { BoxPlacement } from "./placement.ts";

/** What the Box tool is showing: where the box would go under the pointer. */
export interface BoxDraft {
  readonly ghost: BoxPlacement | null;
}

export const EMPTY_BOX_DRAFT: BoxDraft = { ghost: null };

export const boxDraft = createStore<BoxDraft>()(() => EMPTY_BOX_DRAFT);
