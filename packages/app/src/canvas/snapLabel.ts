import { t, type MessageKey } from "../messages/t.ts";
import type { SnapKind, SnapResult } from "./snapping.ts";

const KIND_KEY: Record<Exclude<SnapKind, "angle">, MessageKey> = {
  endpoint: "snap.endpoint",
  face: "snap.face",
  extension: "snap.extension",
  alignment: "snap.alignment",
  jamb: "snap.jamb",
  gap: "snap.gap",
  step: "snap.step",
  areaCorner: "snap.areaCorner",
  areaEdge: "snap.areaEdge",
  band: "snap.band",
  grid: "snap.grid",
  centre: "snap.centre",
  lineup: "snap.lineup",
  roomGuide: "snap.roomGuide",
};

const nameOf = (kind: SnapKind, angle: SnapResult["angle"], relativeTo: SnapResult["relativeTo"]): string => {
  if (kind !== "angle") return t(KIND_KEY[kind]);
  if (relativeTo === "face")
    return t(angle === 0 ? "snap.alongFace" : angle === 90 ? "snap.squareToFace" : "snap.diagonal");
  return t(angle === 0 ? "snap.horizontal" : angle === 90 ? "snap.vertical" : "snap.diagonal");
};

/**
 * What the status bar calls a snap: "Endpoint", "On face", "Horizontal", "In line with face · 45°",
 * or the snap's own `text` ("Vertical ⅓ · Horizontal ½").
 * Null when the point is free; "Snapping off" while Alt is held.
 */
export function describeSnap(snap: SnapResult, alt: boolean): string | null {
  if (alt) return t("snap.off");
  if (snap.kind === null) return null;
  if (snap.text !== undefined) return snap.text;
  const first = nameOf(snap.kind, snap.angle, snap.relativeTo);
  return snap.also === null
    ? first
    : t("snap.both", { first, second: nameOf(snap.also, snap.angle, snap.relativeTo) });
}
