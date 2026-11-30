import { applyEdit, EditError, type AtticArea, type Edit } from "@wirepath/engine";
import { rectangle } from "../../attic/areaGeometry.ts";
import { snapForArea } from "../../attic/snapForArea.ts";
import { describeSnap } from "../../canvas/snapLabel.ts";
import type { SnapResult } from "../../canvas/snapping.ts";
import type { KeyEventLike } from "../../keymap/registry.ts";
import { t } from "../../messages/t.ts";
import { sessionStore } from "../../session/store.ts";
import type { Point } from "../../view/matrix.ts";
import { toolStatus } from "../status.ts";
import type { CanvasTool, ToolPointer } from "../types.ts";
import { areaDraft, EMPTY_AREA_DRAFT } from "./draft.ts";
import { makeAreaOverlay } from "./AreaOverlay.tsx";

/** How far, in pixels, the pointer must travel with the button down before a press becomes a rectangle. */
const DRAG_PX = 4;

const session = () => sessionStore.getState();
const same = (p: Point, q: Point) => p.x === q.x && p.y === q.y;

/** The last pointer's scale and modifiers, to recompute the next corner after a key. */
let lastPointer: ToolPointer = { point: { x: 0, y: 0 }, scale: 1, alt: false };

/** Where the next corner goes for a cursor position: with the angle from the last corner. */
function nextFor(pointer: ToolPointer, cursor: Point = pointer.point): SnapResult {
  const { corners } = areaDraft.getState();
  const last = corners[corners.length - 1];
  return snapForArea(cursor, pointer, { draft: corners, ...(last === undefined ? {} : { from: last }) });
}

/** The edit adding `polygon` as an area of `kind` on the active Level, or null with no Level. */
function addEdit(kind: AtticArea["kind"], polygon: readonly Point[]): Edit | null {
  const levelId = session().activeLevelId;
  return levelId === null ? null : { type: "addAtticArea", levelId, kind, polygon: [...polygon] };
}

/** Why the engine would refuse `edit` on the Plan as it stands, or null. Nothing is changed. */
function refusalFor(edit: Edit | null): string | null {
  const { plan } = session();
  if (plan === null || edit === null) return null;
  try {
    applyEdit(plan, edit);
    return null;
  } catch (e) {
    if (e instanceof EditError) return e.message;
    throw e;
  }
}

/** Point the status bar at the snap and, once the shape could be an area, at what the engine says about it. */
function show(next: SnapResult | null, alt: boolean, kind: AtticArea["kind"]) {
  const { corners, rectangle: dragged } = areaDraft.getState();
  const status = toolStatus.getState();
  status.setSnap(next === null ? null : describeSnap(next, alt));
  const shape = dragged ?? (next !== null && corners.length >= 2 ? [...corners, next.point] : null);
  status.setRefusal(shape === null ? null : refusalFor(addEdit(kind, shape)));
}

function reset() {
  areaDraft.setState(EMPTY_AREA_DRAFT);
  toolStatus.getState().clear();
}

/** Add the polygon of the corners so far; on a refusal the corners stay, so a corner can be taken back. */
function finish(kind: AtticArea["kind"]) {
  const { corners } = areaDraft.getState();
  if (corners.length < 3) {
    toolStatus.getState().setRefusal(t("area.keepCorners"));
    return;
  }
  const edit = addEdit(kind, corners);
  if (edit === null) return;
  const refusal = session().applyEdit(edit);
  if (refusal !== null) {
    toolStatus.getState().setRefusal(refusal);
    return;
  }
  reset();
}

/**
 * The Trunk, Avoid and Keep-out area tools of Attic mode, one per kind: click corners and click the
 * first one or press Enter to close a polygon, or press and drag for a rectangle (it is stored as a
 * polygon too). Corners snap to other areas, the Level's Wall faces, Headroom band lines and a 10 cm
 * grid; the angle from the last corner snaps to 0/45/90 degrees from the nearest face unless Shift is
 * held, and Alt turns snapping off. Adding is one undo step; the engine refuses a polygon that crosses
 * itself or is under 0.05 m2, and its reason shows in the status bar.
 */
export function areaTool(kind: AtticArea["kind"]): CanvasTool {
  return {
    pointerMove(pointer) {
      lastPointer = pointer;
      const { press } = areaDraft.getState();
      if (press !== null) {
        const moved =
          Math.hypot(pointer.point.x - press.raw.x, pointer.point.y - press.raw.y) * pointer.scale;
        if (press.dragged || moved >= DRAG_PX) {
          // A rectangle is drawn without an angle from anywhere: its corner snaps like a free point.
          const corner = snapForArea(pointer.point, pointer);
          areaDraft.setState({
            press: { ...press, dragged: true },
            next: corner,
            rectangle: rectangle(press.start, corner.point),
          });
          return show(corner, pointer.alt, kind);
        }
        return;
      }
      const next = nextFor(pointer);
      areaDraft.setState({ next });
      show(next, pointer.alt, kind);
    },

    pointerDown(pointer) {
      lastPointer = pointer;
      toolStatus.getState().setRefusal(null);
      const { corners } = areaDraft.getState();
      const next = nextFor(pointer);
      if (corners.length === 0) {
        areaDraft.setState({ press: { raw: pointer.point, start: next.point, dragged: false }, next });
        return;
      }
      if (corners.length >= 3 && same(corners[0]!, next.point)) return finish(kind);
      if (same(corners[corners.length - 1]!, next.point)) return;
      areaDraft.setState({ corners: [...corners, next.point] });
      const after = nextFor(pointer);
      areaDraft.setState({ next: after });
      show(after, pointer.alt, kind);
    },

    pointerUp() {
      const { press, rectangle: dragged } = areaDraft.getState();
      if (press === null) return;
      if (!press.dragged || dragged === null) {
        // A click: the first corner of a polygon.
        areaDraft.setState({ press: null, corners: [press.start] });
        return;
      }
      const edit = addEdit(kind, dragged);
      const refusal = edit === null ? null : session().applyEdit(edit);
      areaDraft.setState({ press: null, rectangle: null });
      toolStatus.getState().setRefusal(refusal);
    },

    key(event: KeyEventLike): boolean {
      if (event.metaKey || event.ctrlKey) return false;
      const { corners, press } = areaDraft.getState();
      if (corners.length === 0 && press === null) return false;
      switch (event.key) {
        case "Enter":
          finish(kind);
          return true;
        case "Backspace": {
          const left = corners.slice(0, -1);
          areaDraft.setState({ corners: left });
          if (left.length === 0) return (reset(), true);
          const next = nextFor(lastPointer);
          areaDraft.setState({ next });
          show(next, lastPointer.alt, kind);
          return true;
        }
        case "Escape":
          reset();
          return true;
        default:
          return false;
      }
    },

    reset,
    cursor: "crosshair",
    Overlay: makeAreaOverlay(kind),
  };
}
