import { faceAt } from "../canvas/hitTest.ts";
import { sessionStore } from "../session/store.ts";
import type { CanvasTool } from "./types.ts";

/** How near, in pixels, a click must be to an object to select it. */
const PICK_RADIUS_PX = 6;

/**
 * Select, minimal: a click selects the Wall face under it, or clears the selection. Devices,
 * Openings, dividers, Wall bands and rooms, dragging and Shift-click join with the Select ticket.
 */
export const selectTool: CanvasTool = {
  pointerDown({ point, scale }) {
    const session = sessionStore.getState();
    if (session.plan === null || session.activeLevelId === null) return;
    const id = faceAt(session.plan.wallFaces, session.activeLevelId, point, PICK_RADIUS_PX / scale);
    if (id === null) session.clearSelection();
    else session.select([{ kind: "face", id }]);
  },
};
