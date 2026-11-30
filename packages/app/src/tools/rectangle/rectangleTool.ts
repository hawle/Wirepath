import { FACES_ON_FACES, type Edit } from "@wirepath/engine";
import { describeSnap } from "../../canvas/snapLabel.ts";
import { snapPoint, type SnapResult } from "../../canvas/snapping.ts";
import type { KeyEventLike } from "../../keymap/registry.ts";
import { t } from "../../messages/t.ts";
import { makeRoomEdit } from "../../rooms/naming.ts";
import { roomInspector } from "../../rooms/roomInspector.ts";
import { sessionStore } from "../../session/store.ts";
import type { LengthUnit } from "../../units/length.ts";
import type { Point } from "../../view/matrix.ts";
import { cancelEdit, commitEdit, previewEdit } from "../gesture.ts";
import { toolStatus } from "../status.ts";
import type { CanvasTool, ToolPointer } from "../types.ts";
import { typeKey } from "../typing.ts";
import { SNAP_RADIUS_PX, tracing } from "../wallFace/shared.ts";
import { addFacesEdit, centerOf, rectangleOf } from "./rectangle.ts";
import { EMPTY_RECTANGLE, rectangleDraft } from "./rectangleState.ts";
import { RectangleOverlay } from "./RectangleOverlay.tsx";

const session = () => sessionStore.getState();
const draft = () => rectangleDraft.getState();
const unit = (): LengthUnit => session().plan?.preferences.lengthUnit ?? "mm";
const last = { scale: 1, alt: false };

function snapAt(cursor: Point, pointer: { scale: number; alt: boolean }, start: Point | null): SnapResult {
  const { plan, activeLevelId } = session();
  return snapPoint(cursor, {
    faces: plan?.wallFaces ?? [],
    levelId: activeLevelId ?? "",
    radiusMm: SNAP_RADIUS_PX / pointer.scale,
    ...(start === null ? {} : { from: start, points: [start] }),
    off: pointer.alt,
    tracing: tracing(),
  });
}

const refusalText = (refusal: string | null) =>
  refusal === FACES_ON_FACES ? t("status.rectangleOnFaces") : refusal;

/** Re-snap the cursor, update the status bar and preview the four faces of the rectangle. */
function refresh(cursor: Point | null = draft().cursor) {
  const { start } = draft();
  if (cursor === null) return;
  const snap = snapAt(cursor, last, start);
  rectangleDraft.setState({ cursor, snap });
  const status = toolStatus.getState();
  const typed = draft().width !== "" || draft().height !== "";
  status.setSnap(typed ? t("snap.typed") : describeSnap(snap, last.alt));
  if (start === null) return;
  const { rect, bad } = rectangleOf(draft(), snap.point, unit());
  const levelId = session().activeLevelId;
  const refusal =
    levelId === null ? null : previewEdit(session(), rect === null ? null : addFacesEdit(levelId, rect));
  status.setRefusal(bad !== null ? t("status.notALength", { value: bad }) : refusalText(refusal));
}

function reset() {
  if (draft().start !== null) cancelEdit(session());
  rectangleDraft.setState(EMPTY_RECTANGLE);
  toolStatus.getState().clear();
}

/** Make the rectangle: four faces and the room, one undo step; then pick its Room type. */
function finish() {
  const { start, snap } = draft();
  const { activeLevelId: levelId, plan } = session();
  if (start === null || snap === null || levelId === null || plan === null) return reset();
  const { rect, bad } = rectangleOf(draft(), snap.point, unit());
  if (rect === null) {
    reset();
    if (bad !== null) toolStatus.getState().setRefusal(t("status.notALength", { value: bad }));
    return;
  }
  const before = new Set(plan.spaces.map((s) => s.id));
  const edit: Edit = {
    type: "batch",
    edits: [addFacesEdit(levelId, rect), makeRoomEdit(plan, levelId, centerOf(rect))],
  };
  // The gesture began from the Plan before the drag, so the naming reads the same Plan.
  const refusal = commitEdit(session(), edit);
  rectangleDraft.setState(EMPTY_RECTANGLE);
  toolStatus.getState().clear();
  toolStatus.getState().setRefusal(refusalText(refusal));
  const made = session().plan?.spaces.find((s) => !before.has(s.id));
  if (refusal !== null || made === undefined) return;
  session().select([{ kind: "space", id: made.id }]);
  roomInspector.getState().focusTypeOf(made.id);
}

function key(event: KeyEventLike): boolean {
  if (event.metaKey || event.ctrlKey) return false;
  const { start, field } = draft();
  if (start === null) return false;
  const status = toolStatus.getState();
  const current = () => (field === "width" ? draft().width : draft().height);
  const set = (text: string) => {
    rectangleDraft.setState(field === "width" ? { width: text } : { height: text });
    status.setTyped(text);
    refresh();
  };
  const typed = typeKey(current(), event.key);
  if (typed !== null) {
    set(typed);
    return true;
  }
  switch (event.key) {
    case "Tab":
    case "x":
    case "X": {
      const next = field === "width" ? "height" : "width";
      rectangleDraft.setState({ field: next });
      status.setTyped(next === "width" ? draft().width : draft().height);
      return true;
    }
    case "Backspace":
      set(current().slice(0, -1));
      return true;
    case "Enter":
      finish();
      return true;
    case "Escape":
      reset();
      return true;
    default:
      return false;
  }
}

/**
 * The Rectangle room tool (R): drag from one inner corner to the opposite one; releasing adds the
 * four inner faces and the room as one undo step (the faces pair with parallel faces like traced
 * ones) and opens the Room type picker. While dragging, digits with an optional unit fix the
 * width, Tab (or x) switches to the height; Enter finishes, Esc cancels. The faces show live as
 * the engine's preview.
 */
export const rectangleTool: CanvasTool = {
  cursor: "crosshair",
  pointerDown(pointer: ToolPointer) {
    last.scale = pointer.scale;
    last.alt = pointer.alt;
    toolStatus.getState().setRefusal(null);
    const snap = snapAt(pointer.point, pointer, null);
    rectangleDraft.setState({ ...EMPTY_RECTANGLE, start: snap.point, cursor: pointer.point, snap });
  },
  pointerMove(pointer: ToolPointer) {
    last.scale = pointer.scale;
    last.alt = pointer.alt;
    refresh(pointer.point);
  },
  pointerUp(pointer: ToolPointer) {
    if (draft().start === null) return;
    last.scale = pointer.scale;
    last.alt = pointer.alt;
    refresh(pointer.point);
    finish();
  },
  key,
  reset,
  Overlay: RectangleOverlay,
};
