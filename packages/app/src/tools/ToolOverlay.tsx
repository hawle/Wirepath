import { useSession } from "../session/store.ts";
import { CANVAS_TOOLS } from "./registry.ts";

/** The armed tool's overlay, in plan mm. */
export function ToolOverlay({ scale }: { scale: number }) {
  const tool = useSession((s) => s.tool);
  const Overlay = CANVAS_TOOLS[tool]?.Overlay;
  return Overlay === undefined ? null : <Overlay scale={scale} />;
}
