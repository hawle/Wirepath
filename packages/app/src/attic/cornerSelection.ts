import { createStore } from "zustand";

/**
 * The corner of an Attic area picked by clicking it, so Delete removes the corner instead of the
 * area. View state: never saved, never undone. `null` when no corner is picked.
 */
export const cornerSelection = createStore<{ readonly areaId: string; readonly index: number } | null>()(
  () => null,
);

export const selectCorner = (areaId: string, index: number) =>
  cornerSelection.setState({ areaId, index }, true);
export const clearCorner = () => cornerSelection.setState(null, true);
