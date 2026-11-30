import type { Edit, Plan } from "@wirepath/engine";
import { createStore, useStore } from "zustand";
import { faceMove, midpointOf, type FaceMove } from "../../canvas/faceMove.ts";
import { describeSnap } from "../../canvas/snapLabel.ts";
import { sessionStore } from "../../session/store.ts";
import type { Point } from "../../view/matrix.ts";
import { cancelEdit, commitEdit, previewEdit } from "../gesture.ts";
import { toolStatus } from "../status.ts";
import type { ToolPointer } from "../types.ts";
import { reportClamps } from "./clampHint.ts";

/** How near, in pixels, the pointer must be to the midpoint handle to take it. */
export const FACE_HANDLE_RADIUS_PX = 8;
/** A press on the handle moves the face only after the pointer has gone this far, in pixels. */
const DRAG_PX = 3;

type WallFace = Plan["wallFaces"][number];

/**
 * A face being dragged by its midpoint handle: the Plan the drag began from, the face as it was,
 * where the pointer went down, and where the face is now (with its snap). The overlay reads it.
 */
export interface FaceDragState {
  readonly base: Plan;
  readonly face: WallFace;
  readonly origin: Point;
  readonly moved: boolean;
  readonly at: FaceMove | null;
}

export const faceDrag = createStore<{ drag: FaceDragState | null }>()(() => ({ drag: null }));
export const useFaceDrag = () => useStore(faceDrag, (s) => s.drag);

const session = () => sessionStore.getState();

/** The one selected Wall face of the Level, whose midpoint handle shows; null otherwise. */
export function handleFace(plan: Plan, levelId: string, selection: ReturnType<typeof session>["selection"]) {
  if (selection.length !== 1 || selection[0]!.kind !== "face") return null;
  const face = plan.wallFaces.find((f) => f.id === selection[0]!.id);
  return face === undefined || face.levelId !== levelId ? null : face;
}

/** The edit moving the face where the drag has it, or null while it has not moved. */
function editOf(drag: FaceDragState, preview = false): Edit | null {
  if (drag.at === null || drag.at.distanceMm === 0) return null;
  return { type: "moveFace", faceId: drag.face.id, distanceMm: drag.at.distanceMm, preview };
}

/** Take the selected face's midpoint handle when the press is on it. False when it is not. */
export function startFaceDrag(plan: Plan, levelId: string, { point, scale }: ToolPointer): boolean {
  const face = handleFace(plan, levelId, session().selection);
  if (face === null) return false;
  const mid = midpointOf(face);
  if (Math.hypot(point.x - mid.x, point.y - mid.y) * scale > FACE_HANDLE_RADIUS_PX) return false;
  faceDrag.setState({ drag: { base: plan, face, origin: point, moved: false, at: null } });
  return true;
}

/** Follow the pointer across the face and preview the move. False when no face is dragged. */
export function moveFaceDrag({ point, scale, alt }: ToolPointer): boolean {
  const drag = faceDrag.getState().drag;
  if (drag === null) return false;
  const far = Math.hypot(point.x - drag.origin.x, point.y - drag.origin.y) * scale > DRAG_PX;
  if (!drag.moved && !far) return true;
  const at = faceMove(
    point,
    { face: drag.face, grab: drag.origin, faces: drag.base.wallFaces, levelId: drag.face.levelId },
    { scale, alt },
  );
  const next = { ...drag, moved: true, at };
  faceDrag.setState({ drag: next });
  toolStatus.getState().setSnap(describeSnap(at.snap, alt));
  // Previews skip the room re-trace (too slow for every frame on a big plan); the commit re-traces.
  toolStatus.getState().setRefusal(previewEdit(session(), editOf(next, true)));
  return true;
}

/**
 * Release: commit the move as one undo step, and say once when it pulled Openings or devices back
 * onto a shortened face. Returns "click" when the face never moved, "done" after a drag, null
 * when no face is dragged.
 */
export function endFaceDrag(): "click" | "done" | null {
  const drag = faceDrag.getState().drag;
  if (drag === null) return null;
  faceDrag.setState({ drag: null });
  toolStatus.getState().setSnap(null);
  if (!drag.moved) return "click";
  const edit = editOf(drag);
  if (edit === null) {
    cancelEdit(session());
    return "done";
  }
  const refusal = commitEdit(session(), edit);
  toolStatus.getState().setRefusal(refusal);
  if (refusal === null) reportClamps(drag.base, session().plan);
  return "done";
}

/** Drop the drag and go back to the Plan it began from. False when no face is dragged. */
export function cancelFaceDrag(): boolean {
  const drag = faceDrag.getState().drag;
  if (drag === null) return false;
  faceDrag.setState({ drag: null });
  if (drag.moved) cancelEdit(session());
  toolStatus.getState().setSnap(null);
  return true;
}
