import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import type { BomSectionProps } from "./sections.tsx";
import { num, td, th } from "./table.ts";

/**
 * The Drill points section (PRD #256 story 22): what to bring to the job, a row per kind and drill
 * size: `Ceiling, Ø 35 drill × 6`. The size is the outer Ø of the Conduit through the hole + 10 mm.
 */
export function DrillSection({ bom }: BomSectionProps) {
  const { rows } = bom.drills;
  if (rows.length === 0) return <p className="text-muted-foreground">{t("bom.conduit.none")}</p>;
  return (
    <table className="w-full border-collapse text-[13px]">
      <thead>
        <tr className="border-b">
          <th className={th}>{t("bom.drills.kind")}</th>
          <th className={th}>{t("bom.drills.size")}</th>
          <th className={cn(th, "text-right")}>{t("bom.drills.holes")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const kind = t(`bom.drills.kind.${r.kind}`);
          const size = r.drillMm === null ? t("bom.drills.noSize") : t("bom.drills.drill", { mm: r.drillMm });
          return (
            <tr key={`${r.kind}|${r.drillMm}`} aria-label={`${kind}, ${size}`} className="border-b">
              <td className={cn(td, "font-medium")}>{kind}</td>
              <td className={cn(td, r.drillMm === null && "text-muted-foreground")}>{size}</td>
              <td className={cn(td, num, "font-semibold")}>{t("bom.drills.times", { count: r.holes })}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
