import { distanceAlongFace, openingPlacement, type Edit, type Plan } from "@wirepath/engine";
import { cornerAt, dividerCornerAt, faceAt, hitAt, openingAt } from "../canvas/hitTest.ts";
import { snapJamb, type SnapResult } from "../canvas/snapping.ts";
import type { KeyEventLike } from "../keymap/registry.ts";
import { pickRoute, routesPickable } from "../routing/pickRoute.ts";
import { routePickAt, type RoutePart } from "../routing/routeHit.ts";
import { cancelPinDrag, endPinDrag, movePinDrag, startPinDragAt } from "../routing/pinTool.ts";
import { routingStore } from "../routing/routingStore.ts";
import { sessionStore } from "../session/store.ts";
import { linkPickClick } from "../devices/linkPick.ts";
import { atticAreaSelect } from "./atticAreas/areaSelect.ts";
import {
  cancelDeviceDrag,
  deviceUnder,
  endDeviceDrag,
  groupUnder,
  moveDeviceDrag,
  startDeviceDrag,
} from "./device/deviceDrag.ts";
import { cancelEdit, commitEdit, previewEdit } from "./gesture.ts";
import { dragSnap, jambContext, jambSnapResult, showJambSnap, snapStretch } from "./opening/jambSnap.ts";
import { cancelCornerDrag, endCornerDrag, moveCornerDrag, startCornerDrag } from "./select/cornerDrag.ts";
import { cancelFaceDrag, endFaceDrag, moveFaceDrag, startFaceDrag } from "./select/faceDrag.ts";
import { SelectOverlay } from "./select/SelectOverlay.tsx";
import { toolStatus } from "./status.ts";
import type { CanvasTool, ToolPointer } from "./types.ts";

/** How near, in pixels, a click must be to an object to select it. */
const PICK_RADIUS_PX = 6;
/** How near, in pixels, the pointer must be to a corner to drag it. */
export const CORNER_RADIUS_PX = 7;
/** How near, in pixels, the pointer must be to a jamb handle to take it. */
export const HANDLE_RADIUS_PX = 8;
/** A press moves an object only after the pointer has gone this far, in pixels. */
const DRAG_PX = 3;
/** The narrowest an Opening can be dragged to, in mm. */
const MIN_OPENING_MM = 100;

type Opening = Plan["openings"][number];
type Point = ToolPointer["point"];

/**
 * An object being dragged. An Opening slides along its face (`grab`: how far from its start the
 * pointer took it) and may be dropped onto another face; a jamb handle resizes it from one end.
 */
type Drag =
  | { kind: "slide"; id: string; grab: number; origin: Point; moved: boolean }
  | { kind: "jamb"; id: string; end: "start" | "end"; origin: Point; moved: boolean };

let drag: Drag | null = null;

const session = () => sessionStore.getState();
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const lengthOf = (face: Plan["wallFaces"][number]) =>
  Math.floor(Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y));

/** The Plan a drag began from: the previewed Plan already has the dragged object moved. */
const basePlan = (): Plan | null => session().history?.gestureBase ?? session().plan;

/** The jamb handles of the one selected Opening, as points on its face. */
export function jambHandles(plan: Plan, selection: ReturnType<typeof session>["selection"]) {
  if (selection.length !== 1 || selection[0]!.kind !== "opening") return null;
  const id = selection[0]!.id;
  const opening = plan.openings.find((o) => o.id === id);
  const own = opening === undefined ? null : openingPlacement(plan, opening)?.own;
  return own === null || own === undefined ? null : { id, start: own.start, end: own.end };
}

/**
 * The edit a drag makes with the pointer at `pointer`, or null when the Opening is gone, and the
 * snap it took. Jambs snap to face ends, other jambs, wall gaps in the image and 5 cm steps (Alt: off).
 */
function dragEdit(plan: Plan, d: Drag, pointer: ToolPointer): { edit: Edit | null; snap: SnapResult | null } {
  const { point, scale, alt } = pointer;
  const opening = plan.openings.find((o) => o.id === d.id);
  const face = plan.wallFaces.find((f) => f.id === opening?.wallFaceId);
  if (opening === undefined || face === undefined) return { edit: null, snap: null };
  const options = { scale, alt, ignoreIds: [d.id] };
  if (d.kind === "jamb") {
    const jamb = snapJamb(distanceAlongFace(face, point), jambContext(plan, face, options));
    const t = jamb.mm;
    const snap = jambSnapResult(face, jamb);
    if (d.end === "start") {
      const end = opening.offsetMm + opening.widthMm;
      const offsetMm = clamp(t, 0, end - MIN_OPENING_MM);
      const edit: Edit = {
        type: "updateOpening",
        openingId: d.id,
        changes: { offsetMm, widthMm: end - offsetMm },
      };
      return { edit, snap };
    }
    const end = clamp(t, opening.offsetMm + MIN_OPENING_MM, lengthOf(face));
    return {
      edit: { type: "updateOpening", openingId: d.id, changes: { widthMm: end - opening.offsetMm } },
      snap,
    };
  }
  // Slide: onto the face the pointer is on, else along the one it is on.
  const levelId = face.levelId;
  const targetId = faceAt(plan.wallFaces, levelId, point, HANDLE_RADIUS_PX / scale) ?? face.id;
  const target = plan.wallFaces.find((f) => f.id === targetId) ?? face;
  const t = distanceAlongFace(target, point);
  const room = Math.max(0, lengthOf(target) - opening.widthMm);
  const same = target.id === face.id;
  const raw = same ? t - d.grab : t - opening.widthMm / 2;
  const snapped = snapStretch(jambContext(plan, target, options), raw, opening.widthMm);
  const offsetMm = clamp(snapped.offsetMm, 0, room);
  const snap = jambSnapResult(target, snapped.snap);
  if (same) return { edit: { type: "updateOpening", openingId: d.id, changes: { offsetMm } }, snap };
  return {
    edit: { type: "updateOpening", openingId: d.id, changes: { offsetMm, wallFaceId: target.id } },
    snap,
  };
}

function startDrag(plan: Plan, levelId: string, pointer: ToolPointer): boolean {
  const { point, scale } = pointer;
  const handles = jambHandles(plan, session().selection);
  if (handles !== null) {
    const reach = HANDLE_RADIUS_PX / scale;
    for (const end of ["start", "end"] as const) {
      const h = handles[end];
      if (Math.hypot(point.x - h.x, point.y - h.y) <= reach) {
        drag = { kind: "jamb", id: handles.id, end, origin: point, moved: false };
        return true;
      }
    }
  }
  const id = openingAt(plan, levelId, point, PICK_RADIUS_PX / scale);
  const opening = plan.openings.find((o) => o.id === id);
  if (opening === undefined) return false;
  const face = plan.wallFaces.find((f) => f.id === opening.wallFaceId)!;
  const selected = session().selection;
  const onlyOpenings = selected.every((i) => i.kind === "opening");
  if (pointer.shift === true && selected.length > 0 && onlyOpenings) {
    // Shift adds Openings of the same type only (the inspector edits them together).
    const sameKind = selected.every((i) => sameType(plan, i.id, opening));
    if (sameKind && !selected.some((i) => i.id === opening.id)) {
      session().select([...selected, { kind: "opening", id: opening.id }]);
    }
    return true;
  }
  if (!selected.some((i) => i.id === opening.id) || selected.length > 1) {
    session().select([{ kind: "opening", id: opening.id }]);
  }
  const grab = distanceAlongFace(face, point) - opening.offsetMm;
  drag = { kind: "slide", id: opening.id, grab, origin: point, moved: false };
  return true;
}

const sameType = (plan: Plan, id: string, opening: Opening) =>
  plan.openings.find((o) => o.id === id)?.type === opening.type;

function endDrag() {
  if (drag?.moved) cancelEdit(session());
  drag = null;
  dragSnap.setState({ snap: null });
}

function move(pointer: ToolPointer) {
  const { point, scale } = pointer;
  if (drag === null) return;
  if (!drag.moved) {
    if (Math.hypot(point.x - drag.origin.x, point.y - drag.origin.y) * scale <= DRAG_PX) return;
    drag = { ...drag, moved: true };
  }
  const plan = basePlan();
  const { edit, snap } = plan === null ? { edit: null, snap: null } : dragEdit(plan, drag, pointer);
  dragSnap.setState({ snap });
  showJambSnap(snap, pointer.alt);
  toolStatus.getState().setRefusal(previewEdit(session(), edit));
}

const routing = () => routingStore.getState();

/**
 * Picks what is under the pointer on the Routes layer (while it is shown), clearing the
 * selection: a pick and a selection never stand together. False when nothing is there.
 */
function pickRouteAt(plan: Plan, levelId: string, { point, scale }: ToolPointer, part?: RoutePart): boolean {
  if (!routesPickable()) return false;
  const { result, hiddenCircuits } = routing();
  const pick = routePickAt(plan, result, levelId, point, scale, hiddenCircuits, part);
  if (pick === null) return false;
  pickRoute(pick);
  return true;
}

/**
 * A click selects what is under it, in the order of HIT_TESTS (canvas/hitTest.ts), or clears the
 * selection. (Attic mode goes to atticAreaSelect before this.)
 */
function selectAt(plan: Plan, levelId: string, { point, scale }: ToolPointer) {
  const hit = hitAt(plan, levelId, point, PICK_RADIUS_PX / scale);
  if (hit === null) session().clearSelection();
  else session().select([hit]);
}

/**
 * Select: a click selects the object under it in the order of HIT_TESTS (an Opening, a Room
 * divider, a Wall face, a Wall band, a room), else clears the selection. While Routes is on, a
 * click picks on the Routes layer: a box or Drill point over everything but devices, a Crossing
 * or run over Wall faces and rooms (Openings and corners win over those; Esc ends the
 * pick). Shift-click adds an
 * Opening of the same type. Dragging an Opening slides it along its face, or onto another face;
 * dragging a jamb handle of the selected Opening resizes it. Dragging a corner (a face end or a
 * Room divider corner, drawn as a small square) moves that point with everything at it, sticking
 * to the lines of the faces meeting there (canvas/cornerSnap.ts). Dragging the selected face's
 * midpoint handle moves the face straight across (select/faceDrag.ts, canvas/faceMove.ts). Every
 * drag is previewed from the engine and committed on
 * release as one undo step; Esc cancels it.
 */
export const selectTool: CanvasTool = {
  pointerDown(pointer) {
    const { plan, activeLevelId } = session();
    if (plan === null || activeLevelId === null) return;
    toolStatus.getState().clear();
    // Pick on plan (Switch links): a click links or unlinks a light and selects nothing.
    const floor = session().mode === "floor";
    if (linkPickClick(() => (floor ? deviceUnder(plan, activeLevelId, pointer) : null))) return;
    // Drag and pin (#190): a run's handle, a Waypoint, or Alt on a run sit over everything; but Alt
    // on a Device group's drawing pulls a member out of it (#319), not the run under it.
    const altOnGroup = pointer.alt && floor && groupUnder(plan, activeLevelId, pointer);
    if (startPinDragAt(plan, activeLevelId, altOnGroup ? { ...pointer, alt: false } : pointer)) return;
    // Attic mode: the Attic areas are what Select works on (Wall faces are dimmed references there).
    // Areas drag whole, by a corner or by an edge, so they keep their own handler (areaSelect.ts)
    // rather than an entry in HIT_TESTS.
    if (session().mode === "attic") {
      if (pickRouteAt(plan, activeLevelId, pointer)) return;
      routing().clearPick();
      return atticAreaSelect.pointerDown(pointer);
    }
    // The selected face's midpoint handle comes first: it moves the face straight across.
    if (startFaceDrag(plan, activeLevelId, pointer)) return;
    // A device sits over everything else and drags by its own rules (along its face, or free on the ceiling).
    if (startDeviceDrag(plan, activeLevelId, pointer)) return routing().clearPick();
    // Room junction boxes and Drill points next (#186): a box sits on the face above a door.
    if (pickRouteAt(plan, activeLevelId, pointer, "marks")) return;
    // Openings and corners come next, so a run along a face never makes a door unselectable.
    if (startDrag(plan, activeLevelId, pointer)) return routing().clearPick();
    if (pointer.shift === true) return;
    const reach = CORNER_RADIUS_PX / pointer.scale;
    const corner =
      cornerAt(plan.wallFaces, activeLevelId, pointer.point, reach) ??
      dividerCornerAt(plan, activeLevelId, pointer.point, reach);
    if (corner !== null) {
      routing().clearPick();
      return startCornerDrag(plan, activeLevelId, corner, pointer.point);
    }
    // Then the rest of the Routes layer: a Crossing or a run, over Wall faces and rooms.
    if (pickRouteAt(plan, activeLevelId, pointer, "lines")) return;
    routing().clearPick();
    selectAt(plan, activeLevelId, pointer);
  },
  pointerMove(pointer) {
    if (movePinDrag(pointer)) return;
    if (session().mode === "attic") return atticAreaSelect.pointerMove(pointer);
    if (moveDeviceDrag(pointer) || moveFaceDrag(pointer)) return;
    if (!moveCornerDrag(pointer)) move(pointer);
  },
  doubleClick(pointer) {
    if (session().mode === "attic") atticAreaSelect.doubleClick(pointer);
  },
  pointerUp(pointer) {
    if (endPinDrag()) return;
    if (session().mode === "attic") return atticAreaSelect.pointerUp();
    if (endDeviceDrag(pointer)) return;
    if (endFaceDrag() !== null) return;
    const corner = endCornerDrag();
    if (corner === "click") {
      const { plan, activeLevelId } = session();
      if (plan !== null && activeLevelId !== null) selectAt(plan, activeLevelId, pointer);
    }
    if (corner !== null) return;
    const d = drag;
    drag = null;
    dragSnap.setState({ snap: null });
    if (d === null || !d.moved) return;
    const plan = basePlan();
    const edit = plan === null ? null : dragEdit(plan, d, pointer).edit;
    if (edit === null) return cancelEdit(session());
    toolStatus.getState().setRefusal(commitEdit(session(), edit));
  },
  key(event: KeyEventLike) {
    if (event.key !== "Escape") return false;
    if (cancelPinDrag()) return true;
    if (cancelDeviceDrag() || cancelFaceDrag() || cancelCornerDrag()) {
      toolStatus.getState().clear();
      return true;
    }
    if (drag === null || !drag.moved) {
      if (routing().picked === null) return false;
      routing().clearPick();
      return true;
    }
    endDrag();
    toolStatus.getState().clear();
    return true;
  },
  reset() {
    cancelPinDrag();
    cancelDeviceDrag();
    cancelFaceDrag();
    cancelCornerDrag();
    endDrag();
    atticAreaSelect.reset();
    toolStatus.getState().clear();
  },
  Overlay: SelectOverlay,
};
