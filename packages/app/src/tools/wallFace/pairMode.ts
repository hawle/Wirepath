import type { Edit } from "@wirepath/engine";
import { describeSnap } from "../../canvas/snapLabel.ts";
import type { KeyEventLike } from "../../keymap/registry.ts";
import { t } from "../../messages/t.ts";
import { imagePixels, prepareImagePixels } from "../../underlay/pixels.ts";
import { oppositeWallEdge } from "../../underlay/wallEdges.ts";
import { committedPlan } from "../../warnings/useWarnings.ts";
import type { Point } from "../../view/matrix.ts";
import { cancelEdit, commitEdit, previewEdit } from "../gesture.ts";
import { toolStatus } from "../status.ts";
import type { ToolPointer } from "../types.ts";
import { typeKey } from "../typing.ts";
import { wallFaceDraft, type Chain, type ImageEdges } from "./draft.ts";
import { wallFaceOptions } from "./mode.ts";
import {
  cornerOf,
  MAX_THICKNESS_MM,
  MIN_THICKNESS_MM,
  partnerFor,
  type Partner,
  type PartnerKind,
} from "./partner.ts";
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
 * Wall-pair mode: click twice for one face, then set its partner on the wall's other side: click
 * with the cursor snapped to the wall's edge in the Underlay or to a thickness preset, or type a
 * thickness (`24cm`) and press Enter. The face and its partner are added together, one undo step,
 * and pair into one Wall. Enter alone keeps a single face with no partner. The next face then
 * starts where this one ended, and its partner is trimmed to meet the last one's at the corner.
 * Esc stops the chain.
 */

const NO_EDGES: ImageEdges = { 1: null, [-1]: null };

/** A trimmed corner further than this from the face start is not a corner (an acute bend). */
const MAX_CORNER_REACH_MM = 3 * MAX_THICKNESS_MM;

/** The Level's image pixels, once read; asks for them the first time. */
function levelPixels() {
  const { project, plan, activeLevelId } = session();
  const underlay = plan?.underlays.find((u) => u.levelId === activeLevelId);
  if (project === null || underlay === undefined) return null;
  prepareImagePixels(project, underlay);
  return imagePixels(project, underlay);
}

/** The wall's far edge in the image either side of a face; null before the image is read. */
function imageEdges(a: Point, b: Point): ImageEdges | null {
  const pixels = levelPixels();
  if (pixels === null) return null;
  const range = { minMm: MIN_THICKNESS_MM, maxMm: MAX_THICKNESS_MM };
  return {
    1: oppositeWallEdge(pixels.grid, pixels.placement, { a, b }, 1, range),
    [-1]: oppositeWallEdge(pixels.grid, pixels.placement, { a, b }, -1, range),
  };
}

/** What the pair edit adds and which partner it ends up with. */
interface Pair {
  readonly edit: Edit;
  /** The partner's ends after trimming, or null for a single face. */
  readonly partner: { a: Point; b: Point } | null;
}

/** The edit that adds a face and its partner, trimming the last pair's partner to meet it. */
function pairOf(a: Point, b: Point, partner: Partner | null): Pair | null {
  const levelId = session().activeLevelId;
  // The Plan the gesture began from: the preview may already have trimmed the last partner away.
  const plan = committedPlan(session());
  if (levelId === null || plan === null) return null;
  const faces: { a: Point; b: Point }[] = [{ a, b }];
  if (partner === null) {
    const edit = addFaces([a, b]);
    return edit === null ? null : { edit, partner: null };
  }

  let ends = { a: partner.a, b: partner.b };
  const { chain } = draft();
  const before = chain === null ? undefined : plan.wallFaces.find((f) => f.id === chain.partnerId);
  const corner = chain === null ? null : cornerOf(chain.partner, partner);
  const trim =
    chain !== null &&
    before !== undefined &&
    corner !== null &&
    chain.side === partner.side &&
    same(before.a, chain.partner.a) &&
    same(before.b, chain.partner.b) &&
    Math.hypot(corner.x - a.x, corner.y - a.y) <= MAX_CORNER_REACH_MM &&
    alongFrom(chain.partner, corner) > 0 &&
    alongFrom(partner, corner) < length(partner);
  if (trim) {
    ends = { a: corner, b: partner.b };
    faces.push(ends, { a: before.a, b: corner });
  } else faces.push(ends);

  const add: Edit = { type: "addWallFaces", levelId, faces };
  const edit: Edit = trim
    ? { type: "batch", edits: [{ type: "deleteWallFaces", faceIds: [before.id] }, add] }
    : add;
  return { edit, partner: ends };
}

const length = (s: { a: Point; b: Point }) => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
/** How far along the segment, from a toward b, a point on its line is. */
const alongFrom = (s: { a: Point; b: Point }, p: Point) =>
  ((p.x - s.a.x) * (s.b.x - s.a.x) + (p.y - s.a.y) * (s.b.y - s.a.y)) / length(s);

const kindLabel = (kind: PartnerKind): string | null =>
  kind === "image"
    ? t("snap.partnerImage")
    : kind === "preset"
      ? t("snap.partnerPreset")
      : kind === "typed"
        ? t("snap.partnerTyped")
        : null;

/** The partner for the cursor and the typed thickness; null when there is none to place. */
function partnerAt(a: Point, b: Point, cursor: Point | null): Partner | null {
  if (cursor === null) return null;
  const typed = toolStatus.getState().typed;
  const typedMm = typed === "" ? null : typedLength();
  if (typed !== "" && typedMm === null) return null;
  return partnerFor({ a, b }, cursor, {
    scale: lastPointer.scale,
    alt: lastPointer.alt,
    typedMm,
    edges: draft().edges ?? NO_EDGES,
  });
}

/** Show the face (and its partner, once the face is set) in the engine's preview. */
function refresh(cursor: Point | null = draft().cursor) {
  const { corners } = draft();
  const status = toolStatus.getState();
  if (corners.length === 0) {
    const next = cursor === null ? null : nextFor(cursor, corners, lastPointer, false);
    wallFaceDraft.setState({ next, cursor });
    status.setSnap(next === null ? null : describeSnap(next, lastPointer.alt));
    return;
  }
  if (corners.length === 1) {
    levelPixels(); // start reading the image while the face is drawn
    const next = cursor === null ? null : nextFor(cursor, corners, lastPointer, false);
    wallFaceDraft.setState({ next, cursor });
    status.setSnap(next === null ? null : describeSnap(next, lastPointer.alt));
    // The face so far is drawn by the overlay, not previewed in the Plan, so undo still works
    // right after a pair is committed.
    cancelEdit(session());
    status.setRefusal(null);
    return;
  }
  const [a, b] = corners as [Point, Point];
  const edges = draft().edges ?? imageEdges(a, b);
  wallFaceDraft.setState({ edges });
  const partner = partnerAt(a, b, cursor);
  wallFaceDraft.setState({ next: null, cursor, partner });
  status.setSnap(lastPointer.alt ? t("snap.off") : partner === null ? null : kindLabel(partner.kind));
  const pair = pairOf(a, b, partner);
  status.setRefusal(pair === null ? null : previewEdit(session(), pair.edit));
}

function reset() {
  if (draft().corners.length > 0) cancelEdit(session());
  wallFaceDraft.setState({ corners: [], partner: null, edges: null, chain: null });
  toolStatus.getState().clear();
}

/** Add the face, with its partner or alone, and carry on from its end. */
function commit(withPartner: boolean) {
  const [a, b] = draft().corners as [Point, Point];
  const partner = withPartner ? draft().partner : null;
  const status = toolStatus.getState();
  if (withPartner && partner === null) {
    status.setRefusal(t("status.noPartner"));
    return;
  }
  const pair = pairOf(a, b, partner);
  if (pair === null) return reset();
  const refusal = commitEdit(session(), pair.edit);
  if (refusal !== null) {
    status.setRefusal(refusal);
    return;
  }
  const ends = pair.partner;
  const added =
    ends === null
      ? undefined
      : session().plan?.wallFaces.find(
          (f) => f.levelId === session().activeLevelId && same(f.a, ends.a) && same(f.b, ends.b),
        );
  const chain: Chain | null =
    ends === null || added === undefined || partner === null
      ? null
      : { partnerId: added.id, partner: ends, side: partner.side };
  wallFaceDraft.setState({ corners: [b], partner: null, edges: null, chain });
  status.clear();
  refresh();
}

/** Pick a thickness preset: remembered on the options bar, and the partner's thickness if it is being set. */
export function choosePreset(cm: number) {
  wallFaceOptions.getState().setPreset(cm);
  if (draft().corners.length !== 2) return;
  toolStatus.getState().setTyped(`${cm}cm`);
  refresh();
}

function key(event: KeyEventLike): boolean {
  if (event.metaKey || event.ctrlKey) return false;
  const { corners } = draft();
  if (corners.length === 0) return false;
  const status = toolStatus.getState();

  if (corners.length === 1) {
    if (event.key === "Backspace" || event.key === "Enter" || event.key === "Escape") {
      reset();
      refresh();
      return true;
    }
    return false;
  }

  const typed = typeKey(status.typed, event.key);
  if (typed !== null) {
    status.setTyped(typed);
    refresh();
    return true;
  }
  switch (event.key) {
    case "Backspace":
      if (status.typed !== "") status.setTyped(status.typed.slice(0, -1));
      else wallFaceDraft.setState({ corners: [corners[0]!], partner: null, edges: null });
      refresh();
      return true;
    case "Enter": {
      if (status.typed === "") {
        commit(false);
        return true;
      }
      const partner = draft().partner;
      if (partner === null || partner.kind !== "typed") {
        status.setRefusal(t("status.notAThickness", { value: status.typed }));
        return true;
      }
      commit(true);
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

export const pairMode: ModeHandlers = {
  pointerMove(pointer: ToolPointer) {
    rememberPointer(pointer);
    refresh(pointer.point);
  },
  pointerDown(pointer: ToolPointer) {
    rememberPointer(pointer);
    const status = toolStatus.getState();
    status.setRefusal(null);
    const { corners } = draft();
    if (corners.length === 2) {
      wallFaceDraft.setState({ cursor: pointer.point });
      refresh(pointer.point);
      return commit(true);
    }
    const point = nextFor(pointer.point, corners, pointer, false).point;
    const first = corners[0];
    if (first === undefined) {
      wallFaceDraft.setState({ corners: [point] });
    } else {
      // A face needs two different ends.
      if (Math.hypot(point.x - first.x, point.y - first.y) < 3) return;
      wallFaceDraft.setState({ corners: [first, point], partner: null, edges: null });
    }
    refresh(pointer.point);
  },
  key,
  reset,
};
