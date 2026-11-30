import { createStore, useStore } from "zustand";

interface RoomInspectorState {
  /** The room whose Room type picker takes the focus when it shows (a room just made). */
  readonly focusTypeFor: string | null;
  focusTypeOf(spaceId: string | null): void;
}

/** Tells the room's inspector section to focus its Room type picker, once. */
export const roomInspector = createStore<RoomInspectorState>()((set) => ({
  focusTypeFor: null,
  focusTypeOf: (focusTypeFor) => set({ focusTypeFor }),
}));

export const useRoomInspector = <T>(selector: (state: RoomInspectorState) => T): T =>
  useStore(roomInspector, selector);
