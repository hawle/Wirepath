import { describeSnap } from "../../canvas/snapLabel.ts";
import type { KeyEventLike } from "../../keymap/registry.ts";
import { t } from "../../messages/t.ts";
import type { Point } from "../../view/matrix.ts";
import { cancelEdit, commitEdit, previewEdit } from "../gesture.ts";
import { toolStatus } from "../status.ts";
import type { ToolPointer } from "../types.ts";
import { typeKey } from "../typing.ts";
import { wallFaceDraft } from "./draft.ts";
import {
  addFaces,
  draft,
  lastPointer,
  nextFor,
  rememberPointer,
  same,
  session,
  typedLength,
  type ModeHandlers,
} from "./shared.ts";

/**
 * Single-face mode: click corners along one side of a wall; each segment becomes one Wall face.
 * While drawing, the plan on screen is the engine's preview of the faces so far plus the segment
 * to the cursor, so Walls pair live. Enter finishes (one undo step), Backspace removes the last
 * corner, Esc cancels. Digits with an optional unit fix the length of the segment to the cursor;
 * Enter then places that corner.
 */

/** Show the faces so far plus the segment to the next corner. */
function refresh(cursor: Point | null = draft().cursor) {
  const { corners } = draft();
  const next = cursor === null ? null : nextFor(cursor, corners, lastPointer);
  wallFaceDraft.setState({ next, cursor });
  const typed = next !== null && corners.length > 0 && typedLength() !== null;
  toolStatus
    .getState()
    .setSnap(next === null ? null : typed ? t("snap.typed") : describeSnap(next, lastPointer.alt));
  if (corners.length === 0) return;
  const refusal = previewEdit(session(), addFaces(next === null ? corners : [...corners, next.point]));
  toolStatus.getState().setRefusal(refusal);
}

function reset() {
  if (draft().corners.length > 0) cancelEdit(session());
  wallFaceDraft.setState({ corners: [] });
  toolStatus.getState().clear();
}

function finish() {
  const edit = addFaces(draft().corners);
  if (edit === null) return reset();
  const refusal = commitEdit(session(), edit);
  wallFaceDraft.setState({ corners: [] });
  toolStatus.getState().clear();
  toolStatus.getState().setRefusal(refusal);
  refresh();
}

function addCorner(point: Point) {
  const { corners } = draft();
  const last = corners[corners.length - 1];
  if (last !== undefined && same(last, point)) return;
  toolStatus.getState().setTyped("");
  // Ending on the first corner closes the loop and finishes.
  if (corners.length >= 2 && same(corners[0]!, point)) {
    wallFaceDraft.setState({ corners: [...corners, point] });
    return finish();
  }
  wallFaceDraft.setState({ corners: [...corners, point] });
  refresh();
}

function key(event: KeyEventLike): boolean {
  if (event.metaKey || event.ctrlKey) return false;
  const drawing = draft().corners.length > 0;
  if (!drawing) return false;
  const status = toolStatus.getState();
  const typed = typeKey(status.typed, event.key);
  if (typed !== null) {
    status.setTyped(typed);
    refresh();
    return true;
  }
  switch (event.key) {
    case "Backspace":
      if (status.typed !== "") status.setTyped(status.typed.slice(0, -1));
      else {
        const corners = draft().corners.slice(0, -1);
        wallFaceDraft.setState({ corners });
        if (corners.length === 0) {
          cancelEdit(session());
          return true;
        }
      }
      refresh();
      return true;
    case "Enter": {
      if (status.typed === "") {
        finish();
        return true;
      }
      const length = typedLength();
      const next = draft().next;
      if (length === null || length <= 0 || next === null) {
        status.setRefusal(t("status.notALength", { value: status.typed }));
        return true;
      }
      addCorner(next.point);
      return true;
    }
    case "Escape":
      reset();
      refresh();
      return true;
    default:
      return false;
  }
}

export const singleMode: ModeHandlers = {
  pointerMove(pointer: ToolPointer) {
    rememberPointer(pointer);
    refresh(pointer.point);
  },
  pointerDown(pointer: ToolPointer) {
    rememberPointer(pointer);
    toolStatus.getState().setRefusal(null);
    addCorner(nextFor(pointer.point, draft().corners, pointer).point);
  },
  key,
  reset,
};
