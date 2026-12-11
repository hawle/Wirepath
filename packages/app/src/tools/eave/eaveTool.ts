import { levelRoof } from "@wirepath/engine";
import { faceAt } from "../../canvas/hitTest.ts";
import { sessionStore } from "../../session/store.ts";
import { toolStatus } from "../status.ts";
import type { CanvasTool, ToolPointer } from "../types.ts";
import { EaveOverlay } from "./EaveOverlay.tsx";
import { eaveHover } from "./hover.ts";

/** How near, in pixels, the pointer must be to a face to pick it. */
const PICK_RADIUS_PX = 8;

function faceUnder({ point, scale }: ToolPointer): string | null {
  const { plan, activeLevelId } = sessionStore.getState();
  if (plan === null || activeLevelId === null) return null;
  return faceAt(plan.wallFaces, activeLevelId, point, PICK_RADIUS_PX / scale);
}

/**
 * The Eave face tool (Attic mode): click a Wall face of the top Level to pick it as an Eave face,
 * click it again to unpick it. Each click is one undo step and locks the Eave faces, so wall edits
 * no longer re-propose them (the Roof and attic padlock unlocks them).
 */
export const eaveTool: CanvasTool = {
  pointerMove(pointer) {
    eaveHover.setState({ faceId: faceUnder(pointer) });
  },
  pointerDown(pointer) {
    const session = sessionStore.getState();
    const faceId = faceUnder(pointer);
    toolStatus.getState().setRefusal(null);
    if (session.plan === null || faceId === null) return;
    const roof = session.activeLevelId === null ? null : levelRoof(session.plan, session.activeLevelId);
    const isEave = roof?.eaveWallFaceIds.includes(faceId) ?? false;
    toolStatus.getState().setRefusal(session.applyEdit({ type: "setEaveFace", faceId, eave: !isEave }));
  },
  reset() {
    eaveHover.setState({ faceId: null });
    toolStatus.getState().clear();
  },
  cursor: "crosshair",
  Overlay: EaveOverlay,
};
