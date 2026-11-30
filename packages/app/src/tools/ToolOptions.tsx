import { useSession } from "../session/store.ts";
import { CANVAS_TOOLS } from "./registry.ts";
import styles from "./ToolOptions.module.css";

/**
 * The armed tool's options bar, at the top centre of the canvas (the Wall face tool's mode and
 * partner presets; an Opening's type, hinge and swing later). Nothing when the tool has none.
 */
export function ToolOptions() {
  const tool = useSession((s) => s.tool);
  const Options = CANVAS_TOOLS[tool]?.Options;
  return Options === undefined ? null : (
    <div className={styles.bar} data-tool-options={tool}>
      <Options />
    </div>
  );
}
