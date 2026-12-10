import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { t } from "../messages/t.ts";
import { routingStore } from "../routing/routingStore.ts";
import { layoutStore, useLayout } from "../workbench/layoutStore.ts";
import { bomUiStore, useBomUi } from "./bomUiStore.ts";
import { tenths } from "./format.ts";
import { SegmentChip } from "./SegmentChip.tsx";
import { placeText } from "./segmentText.ts";

/**
 * The pill on the Plan tab after Show on plan from the BOM (#234 layout A): the Segment's number,
 * place and length, **Back to BOM** (the page where it was, the row open) and × (stay on the plan,
 * the pick cleared).
 */
export function BackToBom() {
  const shown = useBomUi((s) => s.shown);
  const tab = useLayout((s) => s.tab);
  if (shown === null || tab !== "plan") return null;
  const { segment } = shown;
  return (
    <div
      role="status"
      data-back-to-bom=""
      className="fixed bottom-[calc(var(--status-h)+60px)] left-1/2 z-[55] flex -translate-x-1/2 items-center gap-2 rounded-xl border bg-popover py-1.5 pr-1.5 pl-3 text-[13px] leading-5 text-popover-foreground shadow-lg ring-1 ring-foreground/5 duration-200 animate-in fade-in-0 slide-in-from-bottom-2"
    >
      <SegmentChip number={segment.number} active />
      <span className="font-medium">{placeText(segment)}</span>
      <span className="text-muted-foreground tabular-nums">
        {t("bom.metres", { m: tenths(segment.lengthMm) })}
      </span>
      <Button
        size="sm"
        className="ml-2"
        onClick={() => {
          bomUiStore.getState().setShown(null);
          layoutStore.getState().setTab("bom");
        }}
      >
        {t("bom.backToBom")}
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t("bom.backToBomClose")}
        onClick={() => {
          bomUiStore.getState().setShown(null);
          routingStore.getState().clearPick();
        }}
      >
        <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
      </Button>
    </div>
  );
}
