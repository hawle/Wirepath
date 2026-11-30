import { createStore, useStore } from "zustand";
import type { Point } from "../../view/matrix.ts";

interface RoomToolState {
  /** The free ends of the lines around the last click where no loop closed. */
  readonly freeEnds: readonly Point[];
}

/** What the Room tool shows over the plan. */
export const roomToolState = createStore<RoomToolState>()(() => ({ freeEnds: [] }));

export const useRoomToolState = <T>(selector: (state: RoomToolState) => T): T =>
  useStore(roomToolState, selector);
