import { distanceAlongFace, openingEnds, pointAlongFace, type Plan, type Project } from "@wirepath/engine";
import { createStore } from "zustand";
import { describeSnap } from "../../canvas/snapLabel.ts";
import {
  snapJambs,
  type JambSnap,
  type JambSnapContext,
  type JambsSnap,
  type SnapResult,
} from "../../canvas/snapping.ts";
import { sessionStore } from "../../session/store.ts";
import { imagePixels, prepareImagePixels } from "../../underlay/pixels.ts";
import { findWallGaps, gapEdges } from "../../underlay/wallGaps.ts";
import { toolStatus } from "../status.ts";

type Face = Plan["wallFaces"][number];

/** How near, in pixels, a jamb must be to a target to snap to it. */
export const JAMB_SNAP_RADIUS_PX = 8;

/** The wall gaps along a face are worked out once per image, placement and face. */
const gapCache = new WeakMap<object, Map<string, number[]>>();

/**
 * The edges of the doors and windows drawn in the Level's Underlay along `face`, as distances
 * from its `a`. Starts reading the image on the first ask (so the first few moves have none);
 * empty when there is no calibrated Underlay or it has not been read yet.
 */
function wallGapEdges(project: Project | null, plan: Plan, face: Face): number[] {
  if (project === null) return [];
  const underlay = plan.underlays.find((u) => u.levelId === face.levelId);
  if (underlay === undefined) return [];
  prepareImagePixels(project, underlay);
  const pixels = imagePixels(project, underlay);
  if (pixels === null) return [];
  let byFace = gapCache.get(pixels.grid);
  if (byFace === undefined) gapCache.set(pixels.grid, (byFace = new Map()));
  const { offset, mmPerPx } = pixels.placement;
  const key = `${offset.x},${offset.y},${mmPerPx}:${face.a.x},${face.a.y},${face.b.x},${face.b.y}`;
  let edges = byFace.get(key);
  if (edges === undefined) {
    edges = gapEdges(findWallGaps(pixels.grid, pixels.placement, face));
    byFace.set(key, edges);
  }
  return edges;
}

/**
 * Where the jambs of the other Openings are along `face`: those on the face itself and those on
 * the partner face of a Wall it is part of (their cut runs through the whole Wall).
 */
function otherJambs(plan: Plan, face: Face, ignoreIds: readonly string[]): number[] {
  const partners = new Set(
    plan.walls.flatMap((wall) => {
      const i = wall.faceIds.indexOf(face.id);
      return i < 0 || wall.faceIds.length !== 2 ? [] : [wall.faceIds[1 - i]!];
    }),
  );
  const jambs: number[] = [];
  for (const other of plan.openings) {
    if (ignoreIds.includes(other.id)) continue;
    if (other.wallFaceId === face.id) {
      jambs.push(other.offsetMm, other.offsetMm + other.widthMm);
    } else if (partners.has(other.wallFaceId)) {
      const otherFace = plan.wallFaces.find((f) => f.id === other.wallFaceId);
      if (otherFace === undefined) continue;
      const ends = openingEnds(otherFace, other);
      jambs.push(distanceAlongFace(face, ends.start), distanceAlongFace(face, ends.end));
    }
  }
  return jambs.map(Math.round);
}

/** What a jamb on `face` can snap to, at the current zoom; Alt turns it all off. */
export function jambContext(
  plan: Plan,
  face: Face,
  { scale, alt, ignoreIds = [] }: { scale: number; alt: boolean; ignoreIds?: readonly string[] },
): JambSnapContext {
  return {
    faceLengthMm: Math.floor(Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y)),
    radiusMm: JAMB_SNAP_RADIUS_PX / scale,
    jambsMm: otherJambs(plan, face, ignoreIds),
    gapsMm: alt ? [] : wallGapEdges(sessionStore.getState().project, plan, face),
    off: alt,
  };
}

/** The snap as the canvas shows it: a mark on the face where the jamb landed. Null when it is free. */
export function jambSnapResult(face: Face, snap: JambSnap): SnapResult | null {
  if (snap.kind === null) return null;
  return {
    point: pointAlongFace(face, snap.mm),
    kind: snap.kind,
    also: null,
    angle: null,
    guides: [],
  };
}

/** Name the snap in the status bar ("Other jamb", "Wall gap", "Snapping off"), or clear it. */
export function showJambSnap(snap: SnapResult | null, alt: boolean) {
  toolStatus.getState().setSnap(snap === null && !alt ? null : describeSnap(snap ?? FREE, alt));
}

const FREE: SnapResult = { point: { x: 0, y: 0 }, kind: null, also: null, angle: null, guides: [] };

/** Snap an Opening's two jambs together (slid, or placed centred): the new offset and what snapped. */
export function snapStretch(
  context: JambSnapContext,
  offsetMm: number,
  widthMm: number,
): { offsetMm: number; snap: JambsSnap } {
  const snap = snapJambs([offsetMm, offsetMm + widthMm], context);
  return { offsetMm: Math.round(offsetMm) + snap.shiftMm, snap };
}

/** The snap of the Opening Select is dragging, for its overlay; null when none or no drag. */
export const dragSnap = createStore<{ snap: SnapResult | null }>()(() => ({ snap: null }));
