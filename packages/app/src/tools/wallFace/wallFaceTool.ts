import type { KeyEventLike } from "../../keymap/registry.ts";
import { toolStatus } from "../status.ts";
import type { CanvasTool, ToolPointer } from "../types.ts";
import { EMPTY_DRAFT, wallFaceDraft } from "./draft.ts";
import { wallFaceOptions } from "./mode.ts";
import { pairMode } from "./pairMode.ts";
import { SNAP_RADIUS_PX, type ModeHandlers } from "./shared.ts";
import { singleMode } from "./singleMode.ts";
import { WallFaceOptions } from "./WallFaceOptions.tsx";
import { WallFaceOverlay } from "./WallFaceOverlay.tsx";

export { SNAP_RADIUS_PX };

const current = (): ModeHandlers => (wallFaceOptions.getState().mode === "pair" ? pairMode : singleMode);

// Switching the mode, by W or on the options bar, drops what the other mode was drawing.
wallFaceOptions.subscribe((now, before) => {
  if (now.mode === before.mode) return;
  (before.mode === "pair" ? pairMode : singleMode).reset();
  wallFaceDraft.setState(EMPTY_DRAFT);
});

function key(event: KeyEventLike): boolean {
  // W again switches between wall pair and single face.
  if (event.key.toLowerCase() === "w" && !event.metaKey && !event.ctrlKey && !event.altKey) {
    const { mode, setMode } = wallFaceOptions.getState();
    setMode(mode === "pair" ? "single" : "pair");
    return true;
  }
  return current().key(event);
}

/**
 * The Wall face tool. Two modes, kept on `wallFaceOptions`: wall pair (the default) and single
 * face; W switches. Both preview the engine's own result while drawing, so Walls pair live.
 * See `pairMode.ts` and `singleMode.ts`.
 */
export const wallFaceTool: CanvasTool = {
  pointerMove: (pointer: ToolPointer) => current().pointerMove(pointer),
  pointerDown: (pointer: ToolPointer) => current().pointerDown(pointer),
  key,
  reset() {
    pairMode.reset();
    singleMode.reset();
    wallFaceDraft.setState(EMPTY_DRAFT);
    toolStatus.getState().clear();
  },
  cursor: "crosshair",
  Overlay: WallFaceOverlay,
  Options: WallFaceOptions,
};
