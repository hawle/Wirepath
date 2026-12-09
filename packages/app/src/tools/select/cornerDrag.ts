import type { Edit, Plan } from "@wirepath/engine";
import { createStore, useStore } from "zustand";
import { cornerSnap, type CornerSnap } from "../../canvas/cornerSnap.ts";
import { describeSnap } from "../../canvas/snapLabel.ts";
import { t } from "../../messages/t.ts";
import { sessionStore } from "../../session/store.ts";
import type { Point } from "../../view/matrix.ts";
import { cancelEdit, commitEdit, previewEdit } from "../gesture.ts";
import { toolStatus } from "../status.ts";
import type { ToolPointer } from "../types.ts";
import { reportClamps } from "./clampHint.ts";

/** A press on a corner moves it only after the pointer has gone this far, in pixels. */
const DRAG_PX = 3;

/**
 * A corner drag under way: the Plan it began from, the corner, where the pointer went down, and
 * where the corner is now (with its snap). The overlay reads it to draw the guides.
 */
export interface CornerDragState {
  readonly base: Plan;
  readonly levelId: string;
  readonly hold: Point;
  readonly origin: Point;
  readonly moved: boolean;
  readonly at: CornerSnap | null;
}

export const cornerDrag = createStore<{ drag: CornerDragState | null }>()(() => ({ drag: null }));
export const useCornerDrag = () => useStore(cornerDrag, (s) => s.drag);

const session = () => sessionStore.getState();
const same = (p: Point, q: Point) => p.x === q.x && p.y === q.y;

/** What the status bar calls the corner's place: "Along face", "Along face · In line with face". */
function describe(at: CornerSnap, alt: boolean): string | null {
  const snap = describeSnap(at.snap, alt);
  if (at.line === null) return snap;
  const first = t("snap.alongFace");
  return snap === null ? first : t("snap.both", { first, second: snap });
}

/**
 * The edit moving the corner to where the drag has it, or null while it is where it was. Previews
 * skip the room re-trace (too slow for every frame on a big plan); the commit re-traces.
 */
function editOf(drag: CornerDragState, preview = false) {
  if (drag.at === null || same(drag.at.snap.point, drag.hold)) return null;
  const { levelId, hold: from } = drag;
  return { type: "movePoint", levelId, from, to: drag.at.snap.point, preview } as const;
}

export function startCornerDrag(base: Plan, levelId: string, hold: Point, origin: Point) {
  cornerDrag.setState({ drag: { base, levelId, hold, origin, moved: false, at: null } });
}

/** Follow the pointer: snap the corner and preview the move. False when no corner is dragged. */
export function moveCornerDrag({ point, scale, alt }: ToolPointer): boolean {
  const drag = cornerDrag.getState().drag;
  if (drag === null) return false;
  const far = Math.hypot(point.x - drag.origin.x, point.y - drag.origin.y) * scale > DRAG_PX;
  if (!drag.moved && !far) return true;
  const at = cornerSnap(
    point,
    {
      faces: drag.base.wallFaces,
      levelId: drag.levelId,
      hold: drag.hold,
      stuckId: drag.at?.line?.id ?? null,
    },
    { scale, alt },
  );
  const next = { ...drag, moved: true, at };
  cornerDrag.setState({ drag: next });
  toolStatus.getState().setSnap(describe(at, alt));
  toolStatus.getState().setRefusal(previewEdit(session(), editOf(next, true)));
  return true;
}

/**
 * Release: commit the move, and the joint it closes at another Wall, as one undo step. Returns
 * "click" when the corner never moved (the press was a click), "done" after a drag, null when no
 * corner is dragged.
 */
export function endCornerDrag(): "click" | "done" | null {
  const drag = cornerDrag.getState().drag;
  if (drag === null) return null;
  cornerDrag.setState({ drag: null });
  toolStatus.getState().setSnap(null);
  if (!drag.moved) return "click";
  const move = editOf(drag);
  if (move === null) cancelEdit(session());
  else {
    // Dropped at another Wall, a Wall face end closes the joint there (#249); one undo step.
    const join: Edit = { type: "joinWalls", levelId: move.levelId, at: [move.to] };
    const refusal = commitEdit(session(), { type: "batch", edits: [move, join] });
    toolStatus.getState().setRefusal(refusal);
    if (refusal === null) reportClamps(drag.base, session().plan);
  }
  return "done";
}

/** Drop the drag and go back to the Plan it began from. False when no corner is dragged. */
export function cancelCornerDrag(): boolean {
  const drag = cornerDrag.getState().drag;
  if (drag === null) return false;
  cornerDrag.setState({ drag: null });
  if (drag.moved) cancelEdit(session());
  toolStatus.getState().setSnap(null);
  return true;
}
