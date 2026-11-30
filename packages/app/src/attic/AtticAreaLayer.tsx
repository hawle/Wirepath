import type { AtticArea } from "@wirepath/engine";
import { memo, useId, useMemo } from "react";
import { useStore } from "zustand";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import type { Point } from "../view/matrix.ts";
import { centroid, strongestLast, type AreaKind } from "./areaGeometry.ts";
import { cornerSelection } from "./cornerSelection.ts";
import styles from "./areas.module.css";

export const OUTLINE_CLASS: Record<AreaKind, string> = {
  trunk: styles.trunk!,
  avoid: styles.avoid!,
  "keep-out": styles.keepOut!,
};
const HATCH_CLASS: Record<AreaKind, string> = {
  trunk: styles.hatchTrunk!,
  avoid: styles.hatchAvoid!,
  "keep-out": styles.hatchKeepOut!,
};

export const pointsOf = (polygon: readonly Point[]) => polygon.map((p) => `${p.x},${p.y}`).join(" ");

interface Props {
  plan: { atticAreas: readonly AtticArea[] };
  levelId: string;
  /** Pixels per millimetre: hatch spacing, handles and labels are sized in plan units to keep their size on screen. */
  scale: number;
}

/**
 * The Attic areas of the Level, in Attic mode, over the Headroom shading: each an outline plus a
 * hatch (never a solid fill) with its kind at the centre. Trunk is a solid accent outline with a
 * light diagonal hatch, Avoid a dashed amber one with a sparse hatch, Keep-out a solid red one with a
 * cross-hatch. They are drawn weakest first, so where areas overlap the strongest kind shows.
 * A selected area gets a heavier outline and a square on each corner; a selected corner is filled.
 */
export const AtticAreaLayer = memo(function AtticAreaLayer({ plan, levelId, scale }: Props) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const selection = useSession((s) => s.selection);
  const corner = useStore(cornerSelection);
  const areas = useMemo(
    () => strongestLast(plan.atticAreas.filter((a) => a.levelId === levelId)),
    [plan.atticAreas, levelId],
  );
  if (areas.length === 0) return null;
  const selected = new Set(selection.filter((i) => i.kind === "attic-area").map((i) => i.id));
  const pattern = (kind: AreaKind) => `area-hatch-${kind}-${id}`;
  const step = (kind: AreaKind) => (kind === "avoid" ? 14 : kind === "trunk" ? 8 : 6) / scale;
  const handle = 7 / scale;

  return (
    <g className={styles.layer} data-attic-areas="">
      <defs>
        {(["trunk", "avoid", "keep-out"] as const).map((kind) => (
          <pattern
            key={kind}
            id={pattern(kind)}
            width={step(kind)}
            height={step(kind)}
            patternUnits="userSpaceOnUse"
            patternTransform={kind === "keep-out" ? undefined : "rotate(45)"}
          >
            {kind === "keep-out" ? (
              <path
                className={HATCH_CLASS[kind]}
                vectorEffect="non-scaling-stroke"
                d={`M0,0L${step(kind)},${step(kind)}M${step(kind)},0L0,${step(kind)}`}
              />
            ) : (
              <line
                className={HATCH_CLASS[kind]}
                vectorEffect="non-scaling-stroke"
                x1={0}
                y1={0}
                x2={0}
                y2={step(kind)}
              />
            )}
          </pattern>
        ))}
      </defs>
      {areas.map((area) => {
        const at = centroid(area.polygon);
        const isSelected = selected.has(area.id);
        return (
          <g key={area.id} data-attic-area={area.id} data-kind={area.kind}>
            <polygon points={pointsOf(area.polygon)} fill={`url(#${pattern(area.kind)})`} />
            <polygon
              points={pointsOf(area.polygon)}
              className={[styles.outline, OUTLINE_CLASS[area.kind], isSelected ? styles.selected : ""].join(
                " ",
              )}
            />
            <text className={styles.label} x={at.x} y={at.y} fontSize={11 / scale}>
              {t(`area.${area.kind}`)}
            </text>
            {isSelected &&
              area.polygon.map((p, i) => (
                <rect
                  key={i}
                  data-area-corner={i}
                  className={[
                    styles.handle,
                    corner?.areaId === area.id && corner.index === i ? styles.handleActive : "",
                  ].join(" ")}
                  x={p.x - handle / 2}
                  y={p.y - handle / 2}
                  width={handle}
                  height={handle}
                />
              ))}
          </g>
        );
      })}
    </g>
  );
});
