import { useSession } from "../session/store.ts";
import { CANVAS_TOOLS } from "./registry.ts";

/**
 * The armed tool's options bar, at the top centre of the canvas (the Wall face tool's mode and
 * partner presets; an Opening's type, hinge and swing later). Nothing when the tool has none.
 */
export function ToolOptions() {
  const tool = useSession((s) => s.tool);
  const Options = CANVAS_TOOLS[tool]?.Options;
  return Options === undefined ? null : (
    <div
      className="absolute top-3 left-1/2 z-10 inline-flex max-w-[calc(100%-320px)] -translate-x-1/2 items-center gap-2 rounded-lg border bg-background/90 p-0.5 text-muted-foreground shadow-sm"
      data-tool-options={tool}
    >
      <Options />
    </div>
  );
}
