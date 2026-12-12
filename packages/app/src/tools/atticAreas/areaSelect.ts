import type { Edit } from "@wirepath/engine";
import {
  edgeNormal,
  hitArea,
  translated,
  withCornerAdded,
  withCornerAt,
  withEdgeMoved,
  type AreaHit,
} from "../../attic/areaGeometry.ts";
import { clearCorner, selectCorner } from "../../attic/cornerSelection.ts";
import { snapForArea } from "../../attic/snapForArea.ts";
import { describeSnap } from "../../canvas/snapLabel.ts";
import { view3dStore } from "../../view3d/view3dStore.ts";
import { sessionStore } from "../../session/store.ts";
import type { Point } from "../../view/matrix.ts";
import { cancelEdit, commitEdit, previewEdit } from "../gesture.ts";
import { toolStatus } from "../status.ts";
import type { ToolPointer } from "../types.ts";

/**
 * Selecting and editing Attic areas with the Select tool, in Attic mode. The Select tool hands its
 * pointer events here (`selectTool.ts`); this is the hit-test hook for Attic areas, so the Select
 * ticket's own hit-test list can take it over: `atticAreaHit` finds what is under a point.
 *
 * Pressing an area selects it (a corner or edge also picks that part); dragging then moves the whole
 * area, the corner, or the edge, which stays parallel to itself. Corners snap like drawn ones. One
 * undo step per drag. Double-clicking an edge adds a corner there.
 */

/** How near, in pixels, the pointer must be to a corner or edge to pick it. */
const PICK_RADIUS_PX = 8;
/** How far, in pixels, the pointer must travel before a press becomes a drag. */
const DRAG_PX = 3;

const session = () => sessionStore.getState();

/** What is under the pointer: a part of an Attic area of the active Level, or null. */
export function atticAreaHit({ point, scale }: ToolPointer): AreaHit | null {
  const { plan, activeLevelId } = session();
  if (plan === null || !view3dStore.getState().atticAreas) return null;
  return hitArea(
    plan.atticAreas.filter((a) => a.levelId === activeLevelId),
    point,
    PICK_RADIUS_PX / scale,
  );
}

interface Drag {
  readonly hit: AreaHit;
  readonly areaId: string;
  readonly raw: Point;
  readonly polygon: readonly Point[];
  moved: boolean;
  /** The edit for the last position, committed on release. */
  edit: Edit | null;
}

let drag: Drag | null = null;

const polygonOf = (areaId: string): readonly Point[] | null =>
  session().plan?.atticAreas.find((a) => a.id === areaId)?.polygon ?? null;

/** The polygon the drag makes at the pointer: whole, by a corner, or by an edge. */
function draggedPolygon(
  d: Drag,
  pointer: ToolPointer,
): { polygon: Point[]; snap: ReturnType<typeof snapForArea> } {
  const options = { ignoreAreaId: d.areaId };
  const snap = snapForArea(pointer.point, pointer, options);
  switch (d.hit.part) {
    case "corner":
      return { polygon: withCornerAt(d.polygon, d.hit.index, snap.point), snap };
    case "edge": {
      const n = edgeNormal(d.polygon, d.hit.index);
      if (n === null) return { polygon: [...d.polygon], snap };
      const offset = (snap.point.x - d.raw.x) * n.x + (snap.point.y - d.raw.y) * n.y;
      return { polygon: withEdgeMoved(d.polygon, d.hit.index, offset), snap };
    }
    case "body": {
      // Each corner tries the snaps where it would land; the first that finds a target moves the
      // area by that much, else the corner nearest the pointer's start goes to the grid.
      const dx = pointer.point.x - d.raw.x;
      const dy = pointer.point.y - d.raw.y;
      let best: { dx: number; dy: number; d: number; snap: typeof snap } | null = null;
      for (const corner of d.polygon) {
        const at = { x: corner.x + dx, y: corner.y + dy };
        const s = snapForArea(at, pointer, options);
        if (s.kind === null || s.kind === "grid") continue;
        const gap = Math.hypot(s.point.x - at.x, s.point.y - at.y);
        if (best === null || gap < best.d)
          best = { dx: s.point.x - corner.x, dy: s.point.y - corner.y, d: gap, snap: s };
      }
      if (best !== null) return { polygon: translated(d.polygon, best.dx, best.dy), snap: best.snap };
      const first = d.polygon[0]!;
      const s = snapForArea({ x: first.x + dx, y: first.y + dy }, pointer, options);
      return { polygon: translated(d.polygon, s.point.x - first.x, s.point.y - first.y), snap: s };
    }
  }
}

export const atticAreaSelect = {
  /** A press with the Select tool in Attic mode: select what is under it, or clear the selection. */
  pointerDown(pointer: ToolPointer): void {
    const hit = atticAreaHit(pointer);
    toolStatus.getState().setRefusal(null);
    if (hit === null) {
      session().clearSelection();
      clearCorner();
      drag = null;
      return;
    }
    session().select([{ kind: "attic-area", id: hit.areaId }]);
    if (hit.part === "corner") selectCorner(hit.areaId, hit.index);
    else clearCorner();
    const polygon = polygonOf(hit.areaId);
    drag =
      polygon === null
        ? null
        : { hit, areaId: hit.areaId, raw: pointer.point, polygon, moved: false, edit: null };
  },

  pointerMove(pointer: ToolPointer): void {
    if (drag === null) return;
    if (!drag.moved) {
      const travelled =
        Math.hypot(pointer.point.x - drag.raw.x, pointer.point.y - drag.raw.y) * pointer.scale;
      if (travelled < DRAG_PX) return;
      drag.moved = true;
    }
    const { polygon, snap } = draggedPolygon(drag, pointer);
    drag.edit = { type: "updateAtticArea", areaId: drag.areaId, changes: { polygon } };
    toolStatus.getState().setSnap(describeSnap(snap, pointer.alt));
    toolStatus.getState().setRefusal(previewEdit(session(), drag.edit));
  },

  /** Release: the drag becomes one undo step, or is dropped when the engine refuses it. */
  pointerUp(): void {
    const finished = drag;
    drag = null;
    if (finished === null || !finished.moved || finished.edit === null) return;
    toolStatus.getState().setRefusal(commitEdit(session(), finished.edit));
    toolStatus.getState().setSnap(null);
  },

  /** A double click on an edge adds a corner there (one undo step) and picks it. */
  doubleClick(pointer: ToolPointer): void {
    drag = null;
    const hit = atticAreaHit(pointer);
    if (hit === null || hit.part !== "edge") return;
    const polygon = polygonOf(hit.areaId);
    if (polygon === null) return;
    const refusal = session().applyEdit({
      type: "updateAtticArea",
      areaId: hit.areaId,
      changes: { polygon: withCornerAdded(polygon, hit.index, pointer.point) },
    });
    toolStatus.getState().setRefusal(refusal);
    if (refusal === null) {
      session().select([{ kind: "attic-area", id: hit.areaId }]);
      selectCorner(hit.areaId, hit.index + 1);
    }
  },

  /** The tool was switched or the Level, mode or project changed: drop a drag in progress. */
  reset(): void {
    if (drag?.moved === true) cancelEdit(session());
    drag = null;
    toolStatus.getState().clear();
  },
};
