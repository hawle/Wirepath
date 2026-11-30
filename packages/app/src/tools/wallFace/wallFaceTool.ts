import type { Edit } from "@wirepath/engine";
import { describeSnap } from "../../canvas/snapLabel.ts";
import { snapPoint, type SnapResult } from "../../canvas/snapping.ts";
import type { KeyEventLike } from "../../keymap/registry.ts";
import { t } from "../../messages/t.ts";
import { sessionStore } from "../../session/store.ts";
import { parseLength, type LengthUnit } from "../../units/length.ts";
import type { Point } from "../../view/matrix.ts";
import { cancelEdit, commitEdit, previewEdit } from "../gesture.ts";
import { toolStatus } from "../status.ts";
import type { CanvasTool, ToolPointer } from "../types.ts";
import { typeKey } from "../typing.ts";
import { EMPTY_DRAFT, wallFaceDraft } from "./draft.ts";
import { WallFaceOverlay } from "./WallFaceOverlay.tsx";

/** How near, in pixels, a click must be to a target to snap to it. */
export const SNAP_RADIUS_PX = 10;

const session = () => sessionStore.getState();
const unit = (): LengthUnit => session().plan?.preferences.lengthUnit ?? "mm";
const same = (p: Point, q: Point) => p.x === q.x && p.y === q.y;

/** `length` mm from `from` toward `toward` (along +x when they coincide), on whole mm. */
function alongTo(from: Point, toward: Point, length: number): Point {
  const dx = toward.x - from.x;
  const dy = toward.y - from.y;
  const d = Math.hypot(dx, dy);
  const [ux, uy] = d === 0 ? [1, 0] : [dx / d, dy / d];
  return { x: Math.round(from.x + ux * length), y: Math.round(from.y + uy * length) };
}

/** The typed length, if one is typed and readable. */
const typedLength = (): number | null => {
  const typed = toolStatus.getState().typed;
  return typed === "" ? null : parseLength(typed, unit());
};

/** Where the next corner goes for a cursor position. */
function nextFor(
  cursor: Point,
  corners: readonly Point[],
  pointer: { scale: number; alt: boolean },
): SnapResult {
  const last = corners[corners.length - 1];
  const length = typedLength();
  if (last !== undefined && length !== null && length > 0)
    return { point: alongTo(last, cursor, length), kind: null, also: null, angle: null, guides: [] };
  const { plan, activeLevelId } = session();
  return snapPoint(cursor, {
    faces: plan?.wallFaces ?? [],
    levelId: activeLevelId ?? "",
    radiusMm: SNAP_RADIUS_PX / pointer.scale,
    points: corners,
    ...(last === undefined ? {} : { from: last }),
    off: pointer.alt,
  });
}

/** The edit adding one face per segment of `points`, or null when there is none. */
function addFaces(points: readonly Point[]): Edit | null {
  const levelId = session().activeLevelId;
  const faces = points.slice(1).flatMap((b, i) => (same(points[i]!, b) ? [] : [{ a: points[i]!, b }]));
  if (levelId === null || faces.length === 0) return null;
  return { type: "addWallFaces", levelId, faces };
}

/** The last pointer's scale and Alt, to recompute the next corner after a key. */
let lastPointer = { scale: 1, alt: false };

/** Show the faces so far plus the segment to the next corner. */
function refresh(cursor: Point | null = wallFaceDraft.getState().cursor) {
  const { corners } = wallFaceDraft.getState();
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
  if (wallFaceDraft.getState().corners.length > 0) cancelEdit(session());
  wallFaceDraft.setState({ corners: [] });
  toolStatus.getState().clear();
}

function finish() {
  const { corners } = wallFaceDraft.getState();
  const edit = addFaces(corners);
  if (edit === null) return reset();
  const refusal = commitEdit(session(), edit);
  wallFaceDraft.setState({ corners: [] });
  toolStatus.getState().clear();
  toolStatus.getState().setRefusal(refusal);
  refresh();
}

function addCorner(point: Point) {
  const { corners } = wallFaceDraft.getState();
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
  const drawing = wallFaceDraft.getState().corners.length > 0;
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
        const corners = wallFaceDraft.getState().corners.slice(0, -1);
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
      const next = wallFaceDraft.getState().next;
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

/**
 * The Wall face tool in single-face mode: click corners along one side of a wall; each segment
 * becomes one Wall face. While drawing, the plan on screen is the engine's preview of the faces
 * so far plus the segment to the cursor, so Walls pair live. Enter finishes (one undo step),
 * Backspace removes the last corner, Esc cancels. Digits with an optional unit fix the length of
 * the segment to the cursor; Enter then places that corner.
 */
export const wallFaceTool: CanvasTool = {
  pointerMove(pointer: ToolPointer) {
    lastPointer = pointer;
    refresh(pointer.point);
  },
  pointerDown(pointer: ToolPointer) {
    lastPointer = pointer;
    const { corners } = wallFaceDraft.getState();
    toolStatus.getState().setRefusal(null);
    addCorner(nextFor(pointer.point, corners, pointer).point);
  },
  key,
  reset() {
    reset();
    wallFaceDraft.setState(EMPTY_DRAFT);
  },
  cursor: "crosshair",
  Overlay: WallFaceOverlay,
};
