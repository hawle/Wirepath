import type { Plan } from "@wirepath/engine";
import { memo } from "react";
import type { Mode } from "../keymap/registry.ts";
import { WARNING_UI } from "./registry.ts";
import type { WarningEntry, WarningUiRegistry } from "./types.ts";
import styles from "./WarningMarkers.module.css";

interface Props {
  /** The committed Plan the entries were computed from. */
  plan: Plan;
  entries: readonly WarningEntry[];
  levelId: string;
  mode: Mode;
  /** Pixels per millimetre. */
  scale: number;
  /** Where markers come from; the app's registry unless a test brings its own. */
  ui?: WarningUiRegistry;
}

/**
 * The canvas layer of Warning markers, in plan mm: for the active Level and mode only, each drawn
 * by the marker its rule registered in `warnings/registry.ts`. Rules without a marker draw nothing.
 */
export const WarningMarkers = memo(function WarningMarkers({
  plan,
  entries,
  levelId,
  mode,
  scale,
  ui = WARNING_UI,
}: Props) {
  return (
    <g className={styles.markers} data-warning-markers="">
      {entries
        .filter((entry) => entry.levelId === levelId && entry.mode === mode)
        .map((entry) => {
          const marker = ui[entry.warning.ruleId]?.marker;
          if (marker === undefined) return null;
          return (
            <g key={entry.key} data-warning={entry.warning.ruleId}>
              {marker(entry, { plan, levelId, scale })}
            </g>
          );
        })}
    </g>
  );
});
