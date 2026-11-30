import { isDividerEnd, type Plan } from "@wirepath/engine";
import { describeSnap } from "../../canvas/snapLabel.ts";
import { snapPoint, type SnapResult } from "../../canvas/snapping.ts";
import type { KeyEventLike } from "../../keymap/registry.ts";
import { t } from "../../messages/t.ts";
import { roomInspector } from "../../rooms/roomInspector.ts";
import { sessionStore } from "../../session/store.ts";
import { parseLength } from "../../units/length.ts";
import type { Point } from "../../view/matrix.ts";
import { commitEdit } from "../gesture.ts";
import { toolStatus } from "../status.ts";
import type { CanvasTool, ToolPointer } from "../types.ts";
import { typeKey } from "../typing.ts";
import { alongTo, SNAP_RADIUS_PX } from "../wallFace/shared.ts";
import { DividerOverlay } from "./DividerOverlay.tsx";
import { dividerDraft, EMPTY_DIVIDER_DRAFT } from "./draft.ts";

const session = () => sessionStore.getState();
const draft = () => dividerDraft.getState();
const same = (p: Point, q: Point) => p.x === q.x && p.y === q.y;

/** The last pointer's position, scale and Alt, to recompute the next corner after a key. */
const last = { cursor: null as Point | null, scale: 1, alt: false };

/** The Room dividers of the Level as lines to snap to, like Wall faces (ends, lines, extensions). */
const dividerLines = (plan: Plan, levelId: string): Plan["wallFaces"] =>
  plan.roomDividers
    .filter((d) => d.levelId === levelId)
    .flatMap((d) =>
      d.polyline.slice(1).map((b, i) => ({ id: `${d.id}:${i}`, levelId, a: d.polyline[i]!, b })),
    );

const typedLength = (): number | null => {
  const typed = toolStatus.getState().typed;
  const unit = session().plan?.preferences.lengthUnit ?? "mm";
  return typed === "" ? null : parseLength(typed, unit);
};

/** Where the next corner goes for the cursor: the typed length along it, else the best snap. */
function nextFor(cursor: Point): SnapResult {
  const { plan, activeLevelId } = session();
  const { corners } = draft();
  const from = corners[corners.length - 1];
  const length = typedLength();
  if (from !== undefined && length !== null && length > 0) {
    return { point: alongTo(from, cursor, length), kind: null, also: null, angle: null, guides: [] };
  }
  const levelId = activeLevelId ?? "";
  return snapPoint(cursor, {
    faces: plan === null ? [] : [...plan.wallFaces, ...dividerLines(plan, levelId)],
    levelId,
    radiusMm: SNAP_RADIUS_PX / last.scale,
    points: corners,
    ...(from === undefined ? {} : { from }),
    off: last.alt,
  });
}

function refresh() {
  const next = last.cursor === null ? null : nextFor(last.cursor);
  dividerDraft.setState({ next });
  const typed = next !== null && draft().corners.length > 0 && typedLength() !== null;
  toolStatus
    .getState()
    .setSnap(next === null ? null : typed ? t("snap.typed") : describeSnap(next, last.alt));
}

/** Whether a corner there ends the divider: it lies on a Wall face or another divider. */
function endsAt(point: Point): boolean {
  const { plan, activeLevelId } = session();
  return plan !== null && activeLevelId !== null && isDividerEnd(plan, activeLevelId, point);
}

function reset() {
  dividerDraft.setState(EMPTY_DIVIDER_DRAFT);
  toolStatus.getState().clear();
}

/**
 * Add the divider drawn so far: one undo step. When it splits a room, the part split off is
 * selected and its Room type picker takes the focus.
 */
function finish() {
  const { corners } = draft();
  const { plan, activeLevelId: levelId } = session();
  const end = corners[corners.length - 1];
  if (plan === null || levelId === null || end === undefined) return;
  if (corners.length < 2 || !endsAt(end)) {
    toolStatus.getState().setRefusal(t("status.dividerEnd"));
    return;
  }
  const before = new Set(plan.spaces.map((s) => s.id));
  const refusal = commitEdit(session(), { type: "addRoomDivider", levelId, polyline: [...corners] });
  dividerDraft.setState({ corners: [] });
  toolStatus.getState().setTyped("");
  toolStatus.getState().setRefusal(refusal);
  refresh();
  if (refusal !== null) return;
  const made = session().plan?.spaces.find((s) => !before.has(s.id) && s.kind === "room");
  if (made === undefined) return;
  session().select([{ kind: "space", id: made.id }]);
  // A press on the canvas moves the focus to the page after it; the picker takes it on release.
  if (pressed) focusOnRelease = made.id;
  else roomInspector.getState().focusTypeOf(made.id);
}

/** The pointer is down on the canvas. */
let pressed = false;
/** The room whose Room type picker takes the focus when the pointer is released. */
let focusOnRelease: string | null = null;

function addCorner(point: Point) {
  const { corners } = draft();
  const from = corners[corners.length - 1];
  if (from !== undefined && same(from, point)) return;
  toolStatus.getState().setTyped("");
  if (from === undefined && !endsAt(point)) {
    toolStatus.getState().setRefusal(t("status.dividerStart"));
    return;
  }
  dividerDraft.setState({ corners: [...corners, point] });
  if (from !== undefined && endsAt(point)) return finish();
  refresh();
}

function key(event: KeyEventLike): boolean {
  if (event.metaKey || event.ctrlKey || draft().corners.length === 0) return false;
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
      else dividerDraft.setState({ corners: draft().corners.slice(0, -1) });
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

/**
 * The Room divider tool (D): click on a Wall face or a divider to start, click corners, and a
 * click on a face or divider finishes (Enter too, when the last corner is on one). The corners
 * snap like Wall face corners and take a typed length; the ends snap to faces and dividers.
 * Backspace removes the last corner, Esc cancels. The divider is drawn in the overlay only; the
 * engine splits the room when it is added (see `finish`).
 */
export const dividerTool: CanvasTool = {
  pointerMove(pointer: ToolPointer) {
    Object.assign(last, { cursor: pointer.point, scale: pointer.scale, alt: pointer.alt });
    refresh();
  },
  pointerDown(pointer: ToolPointer) {
    Object.assign(last, { cursor: pointer.point, scale: pointer.scale, alt: pointer.alt });
    toolStatus.getState().setRefusal(null);
    pressed = true;
    addCorner(nextFor(pointer.point).point);
  },
  pointerUp() {
    pressed = false;
    if (focusOnRelease !== null) roomInspector.getState().focusTypeOf(focusOnRelease);
    focusOnRelease = null;
  },
  key,
  reset() {
    pressed = false;
    focusOnRelease = null;
    reset();
  },
  cursor: "crosshair",
  Overlay: DividerOverlay,
};
