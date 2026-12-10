import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { BomSettings, CablePiece, CableTypeTotal, Plan } from "@wirepath/engine";
import { Fragment, useState } from "react";
import { cn } from "@/lib/utils";
import { circuitColors } from "../circuits/colors.ts";
import { t } from "../messages/t.ts";
import { endName } from "../routing/routePick.ts";
import { colourText, roleText } from "../ui/conductorText.ts";
import { ConductorSwatch } from "../ui/ConductorSwatch.tsx";
import { Tip } from "../ui/Tip.tsx";
import { CircuitChip } from "./CircuitChip.tsx";
import { SegmentChip } from "./SegmentChip.tsx";
import { openSegmentRow } from "./SegmentsSection.tsx";
import { segmentNo } from "./segmentText.ts";
import { buyHint, metres, tenths } from "./format.ts";
import type { BomSectionProps } from "./sections.tsx";
import { num, td, th } from "./table.ts";

/**
 * The Cable section: one row per catalog type (pieces, metres needed, the buy hint on a lighter
 * line); opening a type lists its pieces with their Conductors and colours. A Single cores type
 * is a row per colour ("MCu 1.5 blue"), its metres counting every wire of that colour. A piece
 * lists the Segments it runs through; each opens its Segment row.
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
          const isOpen = open.has(type.id);
          return (
            <Fragment key={type.id}>
              <tr aria-label={type.name} className="border-b hover:bg-muted/40">
                <td className={td}>
                  <button
                    type="button"
                    aria-label={type.name}
                    aria-expanded={isOpen}
                    onClick={() => toggle(type.id)}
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
                      <span className="flex items-center gap-1.5 font-medium">
                        {type.colour !== undefined && <ConductorSwatch colour={type.colour} />}
                        {type.name}
                      </span>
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
                    <PiecesTable
                      type={type}
                      plan={plan}
                      settings={bom.settings}
                      segmentsOf={bom.segments.ofCable}
                    />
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
  segmentsOf,
}: {
  type: CableTypeTotal;
  plan: Plan;
  settings: BomSettings;
  segmentsOf: ReadonlyMap<string, readonly number[]>;
}) {
  const colors = circuitColors(plan);
  const label = new Map(plan.circuits.map((c) => [c.id, c.label]));
  const inMetres = (mm: number) => t("bom.metres", { m: tenths(mm) });
  // A Single cores colour row counts every wire of its colour in a piece.
  const wires = (p: CablePiece) =>
    type.colour === undefined ? 1 : p.conductors.filter((c) => c.colour === type.colour).length;
  return (
    <table aria-label={t("bom.pieces.label", { type: type.name })} className="w-full border-collapse text-xs">
      <thead>
        <tr className="border-b">
          <th className={cn(th, "h-7")}>{t("bom.pieces.circuit")}</th>
          <th className={cn(th, "h-7")}>{t("bom.pieces.ends")}</th>
          <th className={cn(th, "h-7")}>{t("bom.pieces.conductors")}</th>
          <Tip
            text={t("bom.pieces.partsHint", {
              box: inMetres(settings.boxSlackMm),
              board: inMetres(settings.boardSlackMm),
              waste: settings.cableWastePercent,
            })}
          >
            <th className={cn(th, "h-7 text-right underline decoration-dotted underline-offset-2")}>
              {t("bom.pieces.parts")}
            </th>
          </Tip>
          <th className={cn(th, "h-7 text-right")}>{t("bom.pieces.length")}</th>
          <th className={cn(th, "h-7")}>{t("bom.pieces.segments")}</th>
        </tr>
      </thead>
      <tbody>
        {type.pieces.map((p: CablePiece) => (
          <tr key={p.cableId} className="border-b border-border/60 last:border-0">
            <td className={cn(td, "py-1")}>
              <CircuitChip label={label.get(p.circuitId) ?? "?"} color={colors.get(p.circuitId)} />
            </td>
            <td className={cn(td, "py-1")}>
              {t("bom.ends", { from: endName(plan, p.from), to: endName(plan, p.to) })}
            </td>
            <td className={cn(td, "py-1")}>
              <Conductors conductors={p.conductors} />
            </td>
            <td className={cn(td, num, "py-1 text-muted-foreground")}>
              {tenths(p.routedMm)} + {tenths(p.slackMm)} + {tenths(p.wasteMm)}
            </td>
            <td className={cn(td, num, "py-1 font-semibold")}>
              {inMetres(p.lengthMm)}
              {wires(p) > 1 && <span className="font-normal text-muted-foreground"> × {wires(p)}</span>}
            </td>
            <td className={cn(td, "py-1")}>
              <PieceSegments numbers={segmentsOf.get(p.cableId) ?? []} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The Segments a piece runs through, in route order: each chip opens its Segment row. */
function PieceSegments({ numbers }: { numbers: readonly number[] }) {
  return (
    <span
      aria-label={t("bom.pieces.segmentsLabel", { numbers: numbers.map(segmentNo).join(" ") })}
      className="flex flex-wrap gap-0.5"
    >
      {numbers.map((n) => (
        <button
          key={n}
          type="button"
          aria-label={segmentNo(n)}
          onClick={() => openSegmentRow(n)}
          className="rounded-[5px] hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <SegmentChip number={n} />
        </button>
      ))}
    </span>
  );
}

/** A piece's Conductors as colour dots in core order, each with its role and colour on hover. */
function Conductors({ conductors }: { conductors: CablePiece["conductors"] }) {
  const text = conductors.map((c) => `${roleText(c)} ${colourText(c)}`);
  return (
    <span role="img" aria-label={text.join(", ")} className="flex items-center gap-1">
      {conductors.map((c, i) => (
        <Tip key={c.id} text={text[i]}>
          <span className="inline-flex">
            <ConductorSwatch colour={c.colour} mark={c.mark} />
          </span>
        </Tip>
      ))}
    </span>
  );
}
