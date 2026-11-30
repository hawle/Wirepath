import { regionPath } from "../canvas/geometry.ts";
import type { WarningUi } from "./types.ts";
import styles from "./roomNotEnclosedMarker.module.css";

/** The marker of a room whose loop no longer closes: its last outline (and holes), dashed amber. */
export const roomNotEnclosedMarker: NonNullable<WarningUi["marker"]> = (entry, { plan }) => {
  const room = plan.spaces.find((s) => s.id === entry.warning.objectIds[0]);
  if (room === undefined || room.kind === "outdoor") return null;
  return <path className={styles.outline} d={regionPath(room.polygon)} />;
};
