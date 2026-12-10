import { boardOrder, type Plan, type ProtectionPart } from "@wirepath/engine";
import { cn } from "@/lib/utils";
import { meterName } from "../circuits/protection.ts";
import { t } from "../messages/t.ts";
import type { BomSectionProps } from "./sections.tsx";
import { num, td, th } from "./table.ts";

/**
 * The Protection section (PRD #256 story 21): one table per Meter with its board parts straight
 * from the protection suggestion on the Circuits page (main switch, SPD, RCDs, MCBs, RCBOs and
 * Impulse relays, by rating and poles), each MCB, RCBO and relay row naming its Circuits.
 */
export function ProtectionSection({ bom, plan }: BomSectionProps) {
  return (
    <div className="flex flex-col gap-4">
      {bom.protection.meters.map((meter) => {
        const label = t("bom.protection.meter", { meter: meterName(meter.meterId) });
        return (
          <table key={meter.meterId} aria-label={label} className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="border-b">
                <th className={th}>{label}</th>
                <th className={cn(th, "text-right")}>{t("bom.protection.qty")}</th>
              </tr>
            </thead>
            <tbody>
              {meter.parts.map((part) => {
                const name = partName(part);
                return (
                  <tr
                    key={`${part.kind} ${name}`}
                    aria-label={name}
                    className="border-b last:border-0 hover:bg-muted/40"
                  >
                    <td className={td}>
                      {name}
                      {part.circuitIds.length > 0 && (
                        <span className="ml-2 text-xs text-muted-foreground">
                          {t("bom.protection.for", { circuits: labels(plan, part.circuitIds) })}
                        </span>
                      )}
                    </td>
                    <td className={cn(td, num, "w-16 font-semibold")}>
                      {t("bom.protection.count1", { count: part.count })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        );
      })}
    </div>
  );
}

/** "MCB B16 1P", "RCD 40 A 4P, 30 mA type A", "Surge protection (SPD) Type 1+2, 3+1". */
export function partName(part: ProtectionPart): string {
  const spec = t(`bom.protection.spec.${part.kind}`, {
    rating: part.ratingA ?? "",
    poles: part.poles ?? "",
    curve: part.curve ?? "",
  });
  return t("bom.protection.part", { name: t(`bom.protection.${part.kind}`), spec });
}

/** The Circuits' codes in board order: "L1, L2, S3". */
export function labels(plan: Plan, ids: readonly string[]): string {
  return boardOrder(plan)
    .filter((c) => ids.includes(c.id))
    .map((c) => c.label)
    .join(t("list.comma"));
}
