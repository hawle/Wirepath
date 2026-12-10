import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { CablePiece, CableTypeTotal } from "@wirepath/engine";
import { Fragment, useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { circuitColors } from "../circuits/colors.ts";
import { t } from "../messages/t.ts";
import { endName } from "../routing/routePick.ts";
import { CircuitChip } from "./CircuitChip.tsx";
import { buyHint, metres, tenths } from "./format.ts";
import type { BomSectionProps } from "./sections.tsx";
import { num, td, th } from "./table.ts";

/**
 * The Cable section: one row per catalog type (pieces, metres needed, the buy hint on a lighter
 * line); opening a type lists its pieces. #262 adds each piece's Conductors with their colours and
 * the Single cores rows; #265 the Segments a piece runs through.
 */
export function CableSection({ bom, plan }: BomSectionProps) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const types = bom.cable.types;
  if (types.length === 0) return <p className="text-muted-foreground">{t("bom.cable.none")}</p>;
  return (
    <table className="w-full border-collapse text-[13px]">
      <thead>
        <tr className="border-b">
          <th className={th}>{t("bom.cable.type")}</th>
          <th className={cn(th, "text-right")}>{t("bom.cable.pieces")}</th>
          <th className={cn(th, "text-right")}>{t("bom.cable.needed")}</th>
        </tr>
      </thead>
      <tbody>
        {types.map((type) => {
          const isOpen = open.has(type.typeId);
          return (
            <Fragment key={type.typeId}>
              <tr aria-label={type.name} className="border-b hover:bg-muted/40">
                <td className={td}>
                  <button
                    type="button"
                    aria-label={type.name}
                    aria-expanded={isOpen}
                    onClick={() => toggle(type.typeId)}
                    className="flex w-full items-start gap-2 rounded-sm text-left focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    <HugeiconsIcon
                      icon={ArrowDown01Icon}
                      strokeWidth={2}
                      className={cn(
                        "mt-0.5 size-3.5 shrink-0 text-muted-foreground transition-transform",
                        !isOpen && "-rotate-90",
                      )}
                    />
                    <span className="flex flex-col">
                      <span className="font-medium">{type.name}</span>
                      <span className="text-xs text-muted-foreground">{buyHint(type)}</span>
                    </span>
                  </button>
                </td>
                <td className={cn(td, num)}>{type.pieces.length}</td>
                <td className={cn(td, num, "font-semibold")}>{metres(type.metres)}</td>
              </tr>
              {isOpen && (
                <tr className="border-b bg-muted/20">
                  <td colSpan={3} className="px-2 pt-1 pb-2 pl-7">
                    <PiecesTable type={type} plan={plan} settings={bom.settings} />
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

function PiecesTable({
  type,
  plan,
  settings,
}: {
  type: CableTypeTotal;
  plan: BomSectionProps["plan"];
  settings: BomSectionProps["bom"]["settings"];
}) {
  const colors = circuitColors(plan);
  const label = new Map(plan.circuits.map((c) => [c.id, c.label]));
  const cm = (mm: number) => `${tenths(mm)} m`;
  return (
    <table aria-label={t("bom.pieces.label", { type: type.name })} className="w-full border-collapse text-xs">
      <thead>
        <tr className="border-b">
          <th className={cn(th, "h-7")}>{t("bom.pieces.circuit")}</th>
          <th className={cn(th, "h-7")}>{t("bom.pieces.ends")}</th>
          <Tooltip>
            <TooltipTrigger
              render={
                <th className={cn(th, "h-7 text-right underline decoration-dotted underline-offset-2")} />
              }
            >
              {t("bom.pieces.parts")}
            </TooltipTrigger>
            <TooltipContent className="max-w-72">
              {t("bom.pieces.partsHint", {
                box: cm(settings.boxSlackMm),
                board: cm(settings.boardSlackMm),
                waste: settings.cableWastePercent,
              })}
            </TooltipContent>
          </Tooltip>
          <th className={cn(th, "h-7 text-right")}>{t("bom.pieces.length")}</th>
        </tr>
      </thead>
      <tbody>
        {type.pieces.map((p: CablePiece) => (
          <tr key={p.cableId} className="border-b border-border/60 last:border-0">
            <td className={cn(td, "py-1")}>
              <CircuitChip label={label.get(p.circuitId) ?? "?"} color={colors.get(p.circuitId) ?? "#888"} />
            </td>
            <td className={cn(td, "py-1")}>
              {t("bom.ends", { from: endName(plan, p.from), to: endName(plan, p.to) })}
            </td>
            <td className={cn(td, num, "py-1 text-muted-foreground")}>
              {tenths(p.routedMm)} + {tenths(p.slackMm)} + {tenths(p.wasteMm)}
            </td>
            <td className={cn(td, num, "py-1 font-semibold")}>
              {t("bom.metres", { m: tenths(p.lengthMm) })}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
