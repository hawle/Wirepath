import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import { metres } from "./format.ts";
import { segmentNo, gradeText } from "./segmentText.ts";
import type { BomSectionProps } from "./sections.tsx";
import { num, td, th } from "./table.ts";

/**
 * The Conduit section (PRD #256 story 30): metres per diameter first, with Conduit waste, then the
 * sticks to buy and how many Segments use the size: `Ø 16 MÜ II · 57 m · 19 sticks of 3 m · 42`.
 * The grade is a quiet label beside the diameter.
 */
export function ConduitSection({ bom }: BomSectionProps) {
  const { types, unfitted } = bom.conduit;
  if (types.length === 0 && unfitted.length === 0)
    return <p className="text-muted-foreground">{t("bom.conduit.none")}</p>;
  return (
    <div className="flex flex-col gap-2">
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr className="border-b">
            <th className={th}>{t("bom.conduit.diameter")}</th>
            <th className={cn(th, "text-right")}>{t("bom.conduit.needed")}</th>
            <th className={th}>{t("bom.conduit.buy")}</th>
            <th className={cn(th, "text-right")}>{t("bom.conduit.segments")}</th>
          </tr>
        </thead>
        <tbody>
          {types.map((c) => (
            <tr key={c.typeId} aria-label={c.name} className="border-b">
              <td className={td}>
                <span className="font-medium">{t("bom.conduit.size", { nominal: c.nominalMm })}</span>
                <span className="ml-2 text-xs text-muted-foreground">{gradeText(c.duty)}</span>
              </td>
              <td className={cn(td, num, "font-semibold")}>{metres(c.metres)}</td>
              <td className={cn(td, "text-muted-foreground")}>
                {t(c.sticks === 1 ? "bom.conduit.sticks" : "bom.conduit.sticksMany", {
                  sticks: c.sticks,
                  sold: c.soldLengthM,
                })}
              </td>
              <td className={cn(td, num, "text-muted-foreground")}>{c.segments}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {unfitted.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {t("bom.conduit.unfitted", { numbers: unfitted.map(segmentNo).join(", ") })}
        </p>
      )}
    </div>
  );
}
