import { buildingClosed, buildingFootprint, type Plan } from "@wirepath/engine";
import { useMemo } from "react";
import { useSession } from "../session/store.ts";
import styles from "./OutdoorHatch.module.css";

/** Far enough out to read as "everywhere" (a kilometre each way, in plan millimetres). */
const FAR_MM = 1_000_000;

/** Pixels between hatch lines, on screen. */
const SPACING_PX = 9;

const points = (ring: readonly { x: number; y: number }[]) => ring.map((p) => `${p.x},${p.y}`).join(" ");

/**
 * The Level's Outdoor area, drawn as a light accent diagonal hatch over everything outside the
 * building (the engine's `buildingFootprint`), once the outline closes (`buildingClosed`). Drawn
 * stronger while the Outdoor area is selected. Nothing is drawn before the outline closes.
 */
export function OutdoorHatch({ plan, levelId, scale }: { plan: Plan; levelId: string; scale: number }) {
  const outdoorId = plan.spaces.find((s) => s.kind === "outdoor" && s.levelId === levelId)?.id;
  const selected = useSession((s) => s.selection.some((i) => i.kind === "space" && i.id === outdoorId));
  const footprint = useMemo(
    () => (buildingClosed(plan, levelId) ? buildingFootprint(plan, levelId) : null),
    [plan, levelId],
  );
  if (footprint === null || outdoorId === undefined) return null;
  const patternId = `outdoor-hatch-${levelId}`;
  const maskId = `outdoor-mask-${levelId}`;
  const spacing = SPACING_PX / scale;
  return (
    <g data-outdoor={outdoorId} data-selected={selected ? "true" : undefined} className={styles.outdoor}>
      <defs>
        <pattern
          id={patternId}
          width={spacing}
          height={spacing}
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line x1="0" y1="0" x2="0" y2={spacing} className={styles.line} strokeWidth={1.2 / scale} />
        </pattern>
        <mask
          id={maskId}
          maskUnits="userSpaceOnUse"
          x={-FAR_MM}
          y={-FAR_MM}
          width={2 * FAR_MM}
          height={2 * FAR_MM}
        >
          <rect x={-FAR_MM} y={-FAR_MM} width={2 * FAR_MM} height={2 * FAR_MM} fill="white" />
          {footprint.map((ring, i) => (
            <polygon key={i} points={points(ring)} fill="black" />
          ))}
        </mask>
      </defs>
      <rect
        x={-FAR_MM}
        y={-FAR_MM}
        width={2 * FAR_MM}
        height={2 * FAR_MM}
        fill={`url(#${patternId})`}
        mask={`url(#${maskId})`}
        pointerEvents="none"
      />
    </g>
  );
}
