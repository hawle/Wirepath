import { useStore } from "zustand";
import { wallBandPolygon } from "../../canvas/geometry.ts";
import { besideStretch, Label, StretchLine } from "../../canvas/marks.tsx";
import { SnapGuides } from "../../canvas/SnapGuides.tsx";
import { t } from "../../messages/t.ts";
import { useSession } from "../../session/store.ts";
import { formatLength } from "../../units/length.ts";
import type { Point } from "../../view/matrix.ts";
import { committedPlan } from "../../warnings/useWarnings.ts";
import { useWallFaceOptions } from "./mode.ts";
import type { Partner } from "./partner.ts";
import styles from "./WallFaceOverlay.module.css";
import { wallFaceDraft } from "./draft.ts";

const mean = (points: readonly Point[]): Point => ({
  x: points.reduce((s, p) => s + p.x, 0) / points.length,
  y: points.reduce((s, p) => s + p.y, 0) / points.length,
});

/** Beside the partner, on its far side from the face; with no partner, under the cursor. */
function partnerLabelAt(
  [a, b]: [Point, Point],
  partner: Partner | null,
  cursor: Point | null,
  scale: number,
): Point {
  if (partner === null) {
    const c = cursor ?? mean([a, b]);
    return { x: c.x, y: c.y + 20 / scale };
  }
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const n = { x: (-(b.y - a.y) / length) * partner.side, y: ((b.x - a.x) / length) * partner.side };
  const mid = mean([partner.a, partner.b]);
  return { x: mid.x + (n.x * 18) / scale, y: mid.y + (n.y * 18) / scale };
}

const partnerKindText = (kind: Partner["kind"]): string =>
  kind === "image"
    ? t("snap.partnerImage")
    : kind === "preset"
      ? t("snap.partnerPreset")
      : kind === "typed"
        ? t("snap.partnerTyped")
        : t("snap.partnerFree");

/**
 * What the Wall face tool draws over the plan: the faces being drawn in the accent colour with
 * their corners, the snap mark, the length of the segment to the cursor, and for the Walls the
 * engine paired with the new faces their measured thickness (or "unpaired" on a stretch with no
 * partner). The Walls themselves are in the previewed Plan the canvas draws.
 */
export function WallFaceOverlay({ scale }: { scale: number }) {
  const { corners, next, partner, cursor } = useStore(wallFaceDraft);
  const pairing = useWallFaceOptions((s) => s.mode === "pair");
  const plan = useSession((s) => s.plan);
  const base = useSession(committedPlan);
  if (plan === null) return null;
  const unit = plan.preferences.lengthUnit;

  const known = new Set(base === plan ? [] : (base?.wallFaces.map((f) => f.id) ?? []));
  const drafted = base === plan ? [] : plan.wallFaces.filter((f) => !known.has(f.id));
  const draftIds = new Set(drafted.map((f) => f.id));
  const faceById = new Map(plan.wallFaces.map((f) => [f.id, f]));
  const walls = plan.walls.filter((w) => w.faceIds.some((id) => draftIds.has(id)));

  const last = corners[corners.length - 1];
  const length =
    last === undefined || next === null ? 0 : Math.hypot(next.point.x - last.x, next.point.y - last.y);
  const lengthText = length > 0 ? formatLength(length, unit) : null;
  const corner = 6 / scale;

  return (
    <g className={styles.overlay} data-tool-overlay="wallFace">
      {walls.map((wall) => {
        if (wall.faceIds.length === 2) {
          const band = wallBandPolygon(wall, faceById);
          if (band === null) return null;
          return (
            <g key={wall.id}>
              <polygon className={styles.band} points={band.map((p) => `${p.x},${p.y}`).join(" ")} />
              <Label at={mean(band)} text={formatLength(wall.thicknessMm, unit)} scale={scale} tone="draft" />
            </g>
          );
        }
        const face = faceById.get(wall.faceIds[0])!;
        return (
          <g key={wall.id}>
            <StretchLine face={face} span={wall.spans[0]} />
            <Label
              at={besideStretch(face, wall.spans[0], 16, scale)}
              text={t("canvas.unpaired")}
              scale={scale}
              tone="warn"
            />
          </g>
        );
      })}
      {drafted.map((f) => (
        <line key={f.id} className={styles.draft} x1={f.a.x} y1={f.a.y} x2={f.b.x} y2={f.b.y} />
      ))}
      {corners.map((p, i) => (
        <rect
          key={i}
          className={styles.corner}
          x={p.x - corner / 2}
          y={p.y - corner / 2}
          width={corner}
          height={corner}
        />
      ))}
      {pairing && corners.length === 1 && next !== null && (
        <line
          className={styles.draft}
          x1={corners[0]!.x}
          y1={corners[0]!.y}
          x2={next.point.x}
          y2={next.point.y}
        />
      )}
      <SnapGuides snap={next} scale={scale} />
      {corners.length === 2 && (
        // Wall pair, setting the partner: how it is placed, or why there is none.
        <Label
          at={partnerLabelAt(corners as [Point, Point], partner, cursor, scale)}
          text={partner === null ? t("canvas.noPartner") : partnerKindText(partner.kind)}
          scale={scale}
          tone={partner === null ? "warn" : "draft"}
        />
      )}
      {lengthText !== null && next !== null && (
        // Beside the cursor, below and to the right, clear of the Wall's thickness label.
        <Label
          at={{
            x: next.point.x + (lengthText.length * 3.1 + 4 + 14) / scale,
            y: next.point.y + 18 / scale,
          }}
          text={lengthText}
          scale={scale}
          tone="draft"
        />
      )}
    </g>
  );
}
