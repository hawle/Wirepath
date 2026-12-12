import { useLinkPickHint } from "../devices/linkPick.ts";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { ToolStatusText } from "../tools/ToolStatusText.tsx";
import { useToolHint } from "../tools/useToolHint.ts";
import { SaveStatus } from "./SaveStatus.tsx";
import { RoutingStatus } from "../routing/RoutingStatus.tsx";
import { useView3d } from "../view3d/view3dStore.ts";

/**
 * The tool hint and the scale (the 3D help text instead while only 3D shows; what to click while
 * Pick on plan is on). Snap state and typed value join as their tickets land.
 */
export function StatusBar() {
  const tool = useSession((s) => s.tool);
  const panning = useSession((s) => s.spaceHeld);
  const scale = useSession((s) => s.view.scale);
  const hint = useToolHint();
  const only3d = useView3d((s) => !s.show2d);
  const picking = useLinkPickHint();

  return (
    <footer className="flex items-center gap-4 overflow-hidden border-t px-3 text-xs whitespace-nowrap text-muted-foreground [grid-area:status]">
      <span className="min-w-0 flex-1 truncate text-foreground/80">
        {picking ?? t(only3d ? "hint.camera" : panning ? "hint.pan" : hint)}
      </span>
      <ToolStatusText />
      <RoutingStatus />
      <SaveStatus />
      {!only3d && (
        <span className="tabular-nums">{t("status.scale", { pixels: Math.round(scale * 1000) })}</span>
      )}
    </footer>
  );
}
