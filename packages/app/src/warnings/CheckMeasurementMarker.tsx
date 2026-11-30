import type { Plan } from "@wirepath/engine";
import { imageToPlan, placementOf } from "../underlay/geometry.ts";
import styles from "./WarningMarkers.module.css";

interface Props {
  plan: Plan;
  levelId: string;
  /** Pixels per millimetre. */
  scale: number;
}

/** The check edge of a Level's Underlay in amber, for the "check measurement over 2% off" Warning. */
export function CheckMeasurementMarker({ plan, levelId, scale }: Props) {
  const underlay = plan.underlays.find((u) => u.levelId === levelId);
  const check = underlay?.checkMeasurement;
  if (underlay === undefined || check === undefined) return null;
  const placement = placementOf(underlay);
  const a = imageToPlan(placement, check.pointA);
  const b = imageToPlan(placement, check.pointB);
  return (
    <g className={styles.checkEdge}>
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
      <circle cx={a.x} cy={a.y} r={4 / scale} />
      <circle cx={b.x} cy={b.y} r={4 / scale} />
    </g>
  );
}
