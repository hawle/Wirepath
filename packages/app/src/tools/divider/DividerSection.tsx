import { InspectorFacts, InspectorPanel, Muted } from "@/components/inspector";
import { t } from "../../messages/t.ts";
import { useSession } from "../../session/store.ts";
import { formatLength } from "../../units/length.ts";

/** A selected Room divider in the inspector: what it does, its length and corners. */
export function DividerSection() {
  const plan = useSession((s) => s.plan);
  const id = useSession((s) => s.selection[0]?.id);
  const divider = plan?.roomDividers.find((d) => d.id === id);
  if (plan === null || divider === undefined) return null;
  const length = divider.polyline
    .slice(1)
    .reduce((sum, b, i) => sum + Math.hypot(b.x - divider.polyline[i]!.x, b.y - divider.polyline[i]!.y), 0);

  return (
    <InspectorPanel
      aria-label={t("tool.divider")}
      title={t("tool.divider")}
      action={<Muted>{divider.id}</Muted>}
    >
      <p className="m-0 text-muted-foreground">{t("divider.about")}</p>
      <InspectorFacts>
        <dt>{t("divider.length")}</dt>
        <dd>{formatLength(length, plan.preferences.lengthUnit)}</dd>
        <dt>{t("divider.corners")}</dt>
        <dd>{divider.polyline.length - 2}</dd>
      </InspectorFacts>
    </InspectorPanel>
  );
}
