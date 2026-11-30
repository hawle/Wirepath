import type { Edit } from "@wirepath/engine";
import { snapPoint, type SnapResult } from "../../canvas/snapping.ts";
import type { KeyEventLike } from "../../keymap/registry.ts";
import { sessionStore } from "../../session/store.ts";
import { parseLength, type LengthUnit } from "../../units/length.ts";
import type { Point } from "../../view/matrix.ts";
import { toolStatus } from "../status.ts";
import type { ToolPointer } from "../types.ts";
import { wallFaceDraft } from "./draft.ts";

/** What the Wall face tool's two modes share. */

/** How near, in pixels, a click must be to a target to snap to it. */
export const SNAP_RADIUS_PX = 10;

/** One of the tool's modes: single faces or wall pairs. */
export interface ModeHandlers {
  pointerMove(pointer: ToolPointer): void;
  pointerDown(pointer: ToolPointer): void;
  key(event: KeyEventLike): boolean;
  /** Drop the drawing and the Plan preview. */
  reset(): void;
}

export const session = () => sessionStore.getState();
export const unit = (): LengthUnit => session().plan?.preferences.lengthUnit ?? "mm";
export const same = (p: Point, q: Point) => p.x === q.x && p.y === q.y;

/** Is the active Level traced over an Underlay image? Then snapping keeps to the image (`SnapContext.tracing`). */
export const tracing = (): boolean => {
  const { plan, activeLevelId } = session();
  return plan?.underlays.some((u) => u.levelId === activeLevelId) ?? false;
};

/** The last pointer's scale and Alt, to recompute the next point after a key. */
export const lastPointer = { scale: 1, alt: false };

export function rememberPointer({ scale, alt }: ToolPointer) {
  lastPointer.scale = scale;
  lastPointer.alt = alt;
}

/** The typed length (or thickness), if one is typed and readable. */
export const typedLength = (): number | null => {
  const typed = toolStatus.getState().typed;
  return typed === "" ? null : parseLength(typed, unit());
};

/** `length` mm from `from` toward `toward` (along +x when they coincide), on whole mm. */
export function alongTo(from: Point, toward: Point, length: number): Point {
  const dx = toward.x - from.x;
  const dy = toward.y - from.y;
  const d = Math.hypot(dx, dy);
  const [ux, uy] = d === 0 ? [1, 0] : [dx / d, dy / d];
  return { x: Math.round(from.x + ux * length), y: Math.round(from.y + uy * length) };
}

/**
 * Where the next corner goes for a cursor position: the typed length along the cursor's
 * direction when `typed` allows it, else the best snap.
 */
export function nextFor(
  cursor: Point,
  corners: readonly Point[],
  pointer: { scale: number; alt: boolean },
  typed = true,
): SnapResult {
  const last = corners[corners.length - 1];
  const length = typed ? typedLength() : null;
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
    tracing: tracing(),
  });
}

/** The edit adding one face per segment of `points`, or null when there is none. */
export function addFaces(points: readonly Point[]): Edit | null {
  const levelId = session().activeLevelId;
  const faces = points.slice(1).flatMap((b, i) => (same(points[i]!, b) ? [] : [{ a: points[i]!, b }]));
  if (levelId === null || faces.length === 0) return null;
  return { type: "addWallFaces", levelId, faces };
}

export const draft = () => wallFaceDraft.getState();
