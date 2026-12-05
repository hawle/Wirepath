import { Badge } from "@/components/ui/badge";
import { Tip } from "../ui/Tip.tsx";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { t } from "../messages/t.ts";
import { isTopLevel } from "../session/levels.ts";
import { useSession } from "../session/store.ts";
import { countsFor } from "../warnings/entries.ts";
import { useWarningEntries } from "../warnings/useWarnings.ts";

/** Floor / Attic, top left of the canvas. The attic belongs to the top Level. */
export function ModeToggle() {
  const mode = useSession((s) => s.mode);
  const setMode = useSession((s) => s.setMode);
  const hasAttic = useSession((s) => s.plan !== null && isTopLevel(s.plan, s.activeLevelId));

  const entries = useWarningEntries();
  const levelId = useSession((s) => s.activeLevelId);
  // Warnings of the view that is not showing: a count on its button.
  const otherMode = mode === "floor" ? "attic" : "floor";
  const other = levelId === null ? 0 : countsFor(entries, { levelId, mode: otherMode }).warnings;
  const badge = other > 0 && (
    <Tip text={t("warnings.otherMode", { count: other })}>
      <Badge variant="warning">{other}</Badge>
    </Tip>
  );

  return (
    <ToggleGroup
      aria-label={t("canvas.modeLabel")}
      value={[mode]}
      onValueChange={(value) => {
        const next = value[0] ?? mode;
        if (next === "floor" || next === "attic") setMode(next);
      }}
      spacing={1}
      className="absolute top-3 left-3 z-10 rounded-lg border bg-background/90 p-0.5 shadow-sm"
    >
      <ToggleGroupItem value="floor" className="text-muted-foreground aria-pressed:text-foreground">
        {t("canvas.floor")}
        {mode === "attic" && badge}
      </ToggleGroupItem>
      <ToggleGroupItem
        value="attic"
        disabled={!hasAttic}
        className="text-muted-foreground aria-pressed:text-foreground"
      >
        {t("canvas.attic")}
        {mode === "floor" && badge}
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
