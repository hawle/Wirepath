import { InspectorPanel, Muted } from "@/components/inspector";
import { Kbd } from "@/components/ui/kbd";
import { currentPlatform, displayKeys, BINDINGS } from "../keymap/registry.ts";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { useToolHint } from "../tools/useToolHint.ts";

/** The active tool, its key and what it does. */
export function ToolSection() {
  const mode = useSession((s) => s.mode);
  const tool = useSession((s) => s.tool);
  const hint = useToolHint();
  const binding = BINDINGS.find((b) => b.tool === tool && b.modes.includes(mode));

  return (
    <InspectorPanel
      aria-label={t(`tool.${tool}`)}
      title={t(`tool.${tool}`)}
      action={
        <Muted>
          {t("inspector.tool")}
          {binding !== undefined && (
            <>
              {" "}
              <Kbd>{displayKeys(binding, currentPlatform())}</Kbd>
            </>
          )}
        </Muted>
      }
    >
      <p className="m-0 text-muted-foreground">{t(hint)}</p>
    </InspectorPanel>
  );
}
