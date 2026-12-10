import { Location01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { Segment } from "@wirepath/engine";
import { Fragment } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { circuitColors } from "../circuits/colors.ts";
import { t } from "../messages/t.ts";
import { endName } from "../routing/routePick.ts";
import { bomUiStore, useBomUi } from "./bomUiStore.ts";
import { CircuitChip } from "./CircuitChip.tsx";
import { tenths } from "./format.ts";
import { SegmentChip } from "./SegmentChip.tsx";
import { calcText, cablesText, conduitText, fillText, kindText, placeText } from "./segmentText.ts";
import type { BomSectionProps } from "./sections.tsx";
import { showSegmentOnPlan } from "./showOnPlan.ts";
import { num, td, th } from "./table.ts";

/** The id of a Segment's row, so a cable piece's Segment chip can jump to it. */
export const segmentRowId = (n: number): string => `bom-segment-${n}`;

/** Opens a Segment's row and brings it into view (from a cable piece's Segment chip). */
export function openSegmentRow(n: number): void {
  bomUiStore.getState().setOpenSegment(n);
  requestAnimationFrame(() =>
    document.getElementById(segmentRowId(n))?.scrollIntoView?.({ block: "center" }),
  );
}

/** The BOM page's scroll place, kept for Back to BOM. */
const scrollTopOf = (el: Element): number => el.closest("[data-bom-scroll]")?.scrollTop ?? 0;

/**
 * The Segments section (PRD #256 stories 24–27): a row per Segment with its number, place, length,
 * cables, Conduit and fill. Opening a row shows the calculation, its cables and Show on plan.
 */
export function SegmentsSection({ bom, plan }: BomSectionProps) {
  const open = useBomUi((s) => s.openSegment);
  const segments = bom.segments.segments;
  if (segments.length === 0) return <p className="text-muted-foreground">{t("bom.segments.none")}</p>;
  return (
    <table aria-label={t("bom.segments")} className="w-full border-collapse text-[13px]">
      <thead>
        <tr className="border-b">
          <th className={cn(th, "w-14")}>{t("bom.segments.number")}</th>
          <th className={th}>{t("bom.segments.place")}</th>
          <th className={cn(th, "text-right")}>{t("bom.segments.length")}</th>
          <th className={th}>{t("bom.segments.cables")}</th>
          <th className={th}>{t("bom.segments.conduit")}</th>
          <th className={cn(th, "text-right")}>{t("bom.segments.fill")}</th>
        </tr>
      </thead>
      <tbody>
        {segments.map((s) => (
          <SegmentRow key={s.id} segment={s} open={open === s.number} plan={plan} />
        ))}
      </tbody>
    </table>
  );
}

function SegmentRow({
  segment: s,
  open,
  plan,
}: {
  segment: Segment;
  open: boolean;
  plan: BomSectionProps["plan"];
}) {
  const toggle = () => bomUiStore.getState().setOpenSegment(open ? null : s.number);
  const fit = s.conduit;
  return (
    <Fragment>
      <tr
        id={segmentRowId(s.number)}
        data-segment-row={s.number}
        className={cn(
          "cursor-pointer border-b hover:bg-muted/40",
          open && "bg-highlight/15 hover:bg-highlight/20",
        )}
        onClick={toggle}
      >
        <td className={td}>
          <button
            type="button"
            aria-expanded={open}
            aria-label={t("bom.segment.label", { number: s.number })}
            onClick={(e) => {
              e.stopPropagation();
              toggle();
            }}
            className="rounded-sm focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <SegmentChip number={s.number} active={open} />
          </button>
        </td>
        <td className={td}>
          <span className="block">{placeText(s)}</span>
          <span className="text-xs text-muted-foreground">{kindText(s)}</span>
        </td>
        <td className={cn(td, num)}>{t("bom.metres", { m: tenths(s.lengthMm) })}</td>
        <td className={cn(td, "tabular-nums")}>{cablesText(plan, s)}</td>
        <td className={cn(td, "whitespace-nowrap")}>
          {fit === null ? (
            <span className="text-muted-foreground">{t("bom.segment.noConduit")}</span>
          ) : (
            conduitText(fit)
          )}
        </td>
        <td className={cn(td, num, fit !== null && fit.fillPercent <= 35 && "text-muted-foreground")}>
          {fit === null ? "" : fillText(fit)}
        </td>
      </tr>
      {open && (
        <tr className="border-b bg-highlight/10">
          <td />
          <td colSpan={5} className="px-2 pt-0.5 pb-2.5">
            <p data-segment-calc="" className="text-xs leading-5 text-muted-foreground">
              {calcText(plan, s)}
            </p>
            <SegmentCables segment={s} plan={plan} />
            <Button
              size="sm"
              variant="outline"
              className="mt-2 gap-1.5"
              onClick={(e) => showSegmentOnPlan(s, scrollTopOf(e.currentTarget))}
            >
              <HugeiconsIcon icon={Location01Icon} strokeWidth={2} />
              {t("bom.segment.showOnPlan")}
            </Button>
          </td>
        </tr>
      )}
    </Fragment>
  );
}

/** The cables of an open Segment row: Circuit chip and from → to. */
function SegmentCables({ segment, plan }: { segment: Segment; plan: BomSectionProps["plan"] }) {
  const colors = circuitColors(plan);
  const label = new Map(plan.circuits.map((c) => [c.id, c.label]));
  const cables = new Map(plan.cables.map((c) => [c.id, c]));
  return (
    <ul className="mt-1.5 flex flex-wrap items-center gap-1.5">
      {segment.cableIds.map((id) => {
        const cable = cables.get(id);
        if (cable === undefined) return null;
        return (
          <li
            key={id}
            className="inline-flex items-center gap-1.5 rounded-md bg-background px-1.5 py-0.5 text-xs ring-1 ring-border"
          >
            <CircuitChip label={label.get(cable.circuitId) ?? "?"} color={colors.get(cable.circuitId)} />
            {t("bom.ends", { from: endName(plan, cable.from), to: endName(plan, cable.to) })}
          </li>
        );
      })}
    </ul>
  );
}
