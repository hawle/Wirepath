import { applyEdit, distanceAlongFace, EditError, type Edit, type Plan } from "@wirepath/engine";
import { faceAt } from "../../canvas/hitTest.ts";
import { snapJamb, type JambSnapContext, type SnapResult } from "../../canvas/snapping.ts";
import type { KeyEventLike } from "../../keymap/registry.ts";
import { t } from "../../messages/t.ts";
import { sessionStore } from "../../session/store.ts";
import { parseLength, type LengthUnit } from "../../units/length.ts";
import { cancelEdit, commitEdit, previewEdit } from "../gesture.ts";
import { toolStatus } from "../status.ts";
import type { CanvasTool, ToolPointer } from "../types.ts";
import { typeKey } from "../typing.ts";
import { jambContext, jambSnapResult, showJambSnap, snapStretch } from "./jambSnap.ts";
import { OpeningOverlay } from "./OpeningOverlay.tsx";
import {
  armedType,
  EMPTY_OPENING_DRAFT,
  effectiveHingeSwing,
  nextHinge,
  openingDraft,
  openingOptions,
  otherSwing,
} from "./state.ts";

/** How near a face the pointer must be, in mm, for the Opening to go on it. */
export const FACE_REACH_MM = 300;
/** A press that moves this many pixels along the face is a drag that sets the width. */
const DRAG_PX = 6;
/** The narrowest Opening a drag makes, in mm. */
const MIN_WIDTH_MM = 100;

const session = () => sessionStore.getState();
const unit = (): LengthUnit => session().plan?.preferences.lengthUnit ?? "mm";
const status = () => toolStatus.getState();

type Face = Plan["wallFaces"][number];
const lengthOf = (face: Face) => Math.floor(Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y));
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** The typed width, if one is typed and readable. */
function typedWidth(): number | null {
  const typed = status().typed;
  return typed === "" ? null : parseLength(typed, unit());
}

/** The pointer's last scale, to turn the pixel drag threshold into mm after a key. */
let lastPointer: ToolPointer = { point: { x: 0, y: 0 }, scale: 1, alt: false };

/** The face under the point (within reach) and the distance along it, or null. */
function faceUnder(point: ToolPointer["point"]): { face: Face; t: number } | null {
  const { plan, activeLevelId } = session();
  if (plan === null || activeLevelId === null) return null;
  const id = faceAt(plan.wallFaces, activeLevelId, point, FACE_REACH_MM);
  const face = plan.wallFaces.find((f) => f.id === id);
  if (face === undefined) return null;
  return { face, t: clamp(distanceAlongFace(face, point), 0, lengthOf(face)) };
}

/** What jambs can snap to along `face`, at the pointer's zoom (Alt: nothing). */
function jambsOf(plan: Plan, face: Face): JambSnapContext {
  return jambContext(plan, face, { scale: lastPointer.scale, alt: lastPointer.alt });
}

/**
 * Where the Opening goes: centred on the pointer at `widthMm`, or the dragged stretch. The jambs
 * snap to the face ends, other jambs, wall gaps in the image and 5 cm steps: a click moves the
 * whole Opening by the best jamb snap, a drag snaps the end the pointer is dragging.
 */
function stretch(
  face: Face,
  context: JambSnapContext,
  t: number,
  press: { t0: number; dragged: boolean } | null,
  widthMm: number,
): { offsetMm: number; widthMm: number; snap: SnapResult | null } {
  const length = lengthOf(face);
  if (press !== null && press.dragged) {
    const end = snapJamb(t, context);
    const width = Math.max(Math.round(Math.abs(end.mm - press.t0)), MIN_WIDTH_MM);
    const from = Math.round(Math.min(end.mm, press.t0));
    const offsetMm = clamp(from, 0, Math.max(0, length - width));
    return { offsetMm, widthMm: width, snap: jambSnapResult(face, end) };
  }
  const width = Math.min(widthMm, length);
  const snapped = snapStretch(context, t - width / 2, width);
  const offsetMm = clamp(snapped.offsetMm, 0, Math.max(0, length - width));
  return { offsetMm, widthMm: width, snap: jambSnapResult(face, snapped.snap) };
}

/** The edit placing the armed type on a face. Null when the Plan has no Opening types. */
function placeEdit(plan: Plan, faceId: string, offsetMm: number, widthMm: number): Edit | null {
  const type = armedType(plan, openingOptions.getState().typeId);
  if (type === undefined) return null;
  const { hinge, swing } = effectiveHingeSwing(type, openingOptions.getState());
  return { type: "addOpening", wallFaceId: faceId, openingType: type.id, offsetMm, widthMm, hinge, swing };
}

/** Why the engine would refuse an edit, or null. Nothing is changed. */
function refusalOf(plan: Plan, edit: Edit | null): string | null {
  if (edit === null) return null;
  try {
    applyEdit(plan, edit);
    return null;
  } catch (e) {
    if (e instanceof EditError) return e.message;
    throw e;
  }
}

/** The width a click places: the typed one, else the armed type's own. */
function clickWidth(plan: Plan): number {
  return typedWidth() ?? armedType(plan, openingOptions.getState().typeId)?.widthMm ?? 900;
}

/** Recompute what is under the pointer and what would be placed there. */
function refresh(point: ToolPointer["point"] | null = null) {
  const { plan } = session();
  const draft = openingDraft.getState();
  if (plan === null) return;
  const cursor = point ?? lastPointer.point;
  const under = draft.press === null ? faceUnder(cursor) : null;
  const pressFace =
    draft.press === null ? undefined : plan.wallFaces.find((f) => f.id === draft.press!.faceId);
  const face = pressFace ?? under?.face;
  if (face === undefined) {
    openingDraft.setState({ hover: null, ghost: null });
    if (draft.press === null) status().setRefusal(null);
    showJambSnap(null, false);
    return;
  }
  const t =
    pressFace === undefined ? under!.t : clamp(distanceAlongFace(pressFace, cursor), 0, lengthOf(pressFace));
  const press = draft.press === null ? null : { ...draft.press, dragged: draft.press.dragged };
  if (press !== null && !press.dragged && Math.abs(t - press.t0) * lastPointer.scale > DRAG_PX) {
    press.dragged = true;
    openingDraft.setState({ press });
  }
  const { offsetMm, widthMm, snap } = stretch(face, jambsOf(plan, face), t, press, clickWidth(plan));
  const base = press?.dragged ? (previewBase() ?? plan) : plan;
  const edit = placeEdit(base, face.id, offsetMm, widthMm);
  const refusal = refusalOf(base, edit);
  openingDraft.setState({
    hover: { faceId: face.id, t },
    ghost: { faceId: face.id, offsetMm, widthMm, refusal, snap },
  });
  status().setRefusal(refusal);
  showJambSnap(snap, lastPointer.alt);
  // A drag shows the engine's own result live; a hover shows the ghost only.
  if (press?.dragged) previewEdit(session(), refusal === null ? edit : null);
}

/** The Plan a drag began from (the previewed plan has the Opening in it already). */
function previewBase(): Plan | null {
  const s = session();
  return s.history?.gestureBase ?? null;
}

function finishPress(point: ToolPointer["point"]) {
  const { plan } = session();
  const { press } = openingDraft.getState();
  if (plan === null || press === null) return;
  const base = previewBase() ?? plan;
  const face = base.wallFaces.find((f) => f.id === press.faceId);
  openingDraft.setState({ press: null });
  if (face === undefined) return;
  const t = clamp(distanceAlongFace(face, point), 0, lengthOf(face));
  const { offsetMm, widthMm } = stretch(face, jambsOf(base, face), t, press, clickWidth(base));
  const edit = placeEdit(base, face.id, offsetMm, widthMm);
  if (edit === null) return;
  placed(commitEdit(session(), edit));
}

/** After a placement: show nothing under the pointer until it moves (it is over the new Opening). */
function placed(refusal: string | null) {
  openingDraft.setState({ hover: null, ghost: null });
  status().clear();
  status().setRefusal(refusal);
}

function reset() {
  if (openingDraft.getState().press?.dragged) cancelEdit(session());
  openingDraft.setState(EMPTY_OPENING_DRAFT);
  status().clear();
}

function key(event: KeyEventLike): boolean {
  if (event.metaKey || event.ctrlKey) return false;
  const { plan } = session();
  if (plan === null) return false;
  const typed = typeKey(status().typed, event.key);
  if (typed !== null) {
    status().setTyped(typed);
    refresh();
    return true;
  }
  const options = openingOptions.getState();
  const type = armedType(plan, options.typeId);
  switch (event.key.toLowerCase()) {
    case "f": {
      if (type === undefined) return true;
      const now = effectiveHingeSwing(type, options);
      if (now.hinge !== "none") options.setSwing(otherSwing(now.swing));
      refresh();
      return true;
    }
    case "g": {
      if (type === undefined) return true;
      options.setHinge(nextHinge(effectiveHingeSwing(type, options).hinge));
      refresh();
      return true;
    }
    case "backspace":
      if (status().typed === "") return false;
      status().setTyped(status().typed.slice(0, -1));
      refresh();
      return true;
    case "enter": {
      const ghost = openingDraft.getState().ghost;
      if (ghost === null) return false;
      const edit = placeEdit(plan, ghost.faceId, ghost.offsetMm, ghost.widthMm);
      if (edit === null) return true;
      placed(commitEdit(session(), edit));
      return true;
    }
    case "escape": {
      const { press } = openingDraft.getState();
      if (press === null && status().typed === "") return false;
      if (press?.dragged) cancelEdit(session());
      openingDraft.setState({ press: null });
      status().clear();
      refresh();
      return true;
    }
    default:
      return false;
  }
}

/**
 * The Opening tool: the armed catalog type goes on the Wall face nearest the pointer (within 30 cm).
 * A click places the type's width centred on the pointer; a drag along the face sets the width, and
 * a typed length does too. F flips the swing and G cycles the hinge. While placing, the distances to
 * both face ends show; an Opening that would overlap another is refused with the engine's reason.
 * The Opening is drawn from the engine's preview while dragging and committed as one undo step.
 */
export const openingTool: CanvasTool = {
  pointerMove(pointer) {
    lastPointer = pointer;
    refresh(pointer.point);
  },
  pointerDown(pointer) {
    lastPointer = pointer;
    status().setRefusal(null);
    const under = faceUnder(pointer.point);
    if (under === null) {
      status().setRefusal(t("status.moveOntoFace"));
      return;
    }
    // A drag's first jamb snaps where it is pressed, like the one it drags.
    const anchor = snapJamb(under.t, jambsOf(session().plan!, under.face)).mm;
    openingDraft.setState({ press: { faceId: under.face.id, t0: anchor, dragged: false } });
    refresh(pointer.point);
  },
  pointerUp(pointer) {
    lastPointer = pointer;
    finishPress(pointer.point);
  },
  key,
  reset,
  cursor: "crosshair",
  Overlay: OpeningOverlay,
};
