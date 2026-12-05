import type { RoutingSummary } from "@wirepath/engine";
import { t } from "../messages/t.ts";
import { formatCableDelta, formatCableMetres } from "../units/length.ts";

/** Share of attic cable inside Trunk areas, in whole percent (0 when there is no attic cable). */
export const trunkPercent = (s: RoutingSummary): number =>
  s.atticLengthMm === 0 ? 0 : Math.round((s.trunkLengthMm / s.atticLengthMm) * 100);

const signed = (n: number) => (n < 0 ? "−" : "+") + Math.abs(n);

/** What changed from `before` to `after`: the changes that are not zero, in words. */
export function changeTexts(after: RoutingSummary, before: RoutingSummary): string[] {
  const out: string[] = [];
  const length = formatCableDelta(after.totalLengthMm - before.totalLengthMm);
  if (length !== "") out.push(t("summary.changeLength", { delta: length }));
  const drills = after.drillPointCount - before.drillPointCount;
  if (drills !== 0) out.push(t("summary.changeDrills", { delta: signed(drills) }));
  const trunk = trunkPercent(after) - trunkPercent(before);
  if (trunk !== 0) out.push(t("summary.changeTrunk", { delta: signed(trunk) }));
  return out;
}

/** The Route summary's chip text parts, and its full tooltip text. */
export function summaryTexts(summary: RoutingSummary, previous: RoutingSummary | null) {
  const changes = previous === null ? [] : changeTexts(summary, previous);
  const lengthChange =
    previous === null ? "" : formatCableDelta(summary.totalLengthMm - previous.totalLengthMm);
  const tip =
    t("summary.tip", {
      length: formatCableMetres(summary.totalLengthMm),
      drills: summary.drillPointCount,
      trunk: trunkPercent(summary),
    }) +
    (summary.noRouteCount > 0 ? t("summary.tipNoRoute", { count: summary.noRouteCount }) : "") +
    (changes.length > 0 ? t("summary.tipSince", { changes: changes.join(", ") }) : "");
  return {
    length: formatCableMetres(summary.totalLengthMm),
    drills: t("summary.drills", { count: summary.drillPointCount }),
    trunk: t("summary.trunk", { percent: trunkPercent(summary) }),
    noRoute: summary.noRouteCount > 0 ? t("summary.noRoute", { count: summary.noRouteCount }) : null,
    lengthChange,
    tip,
  };
}

/** The gain of a proposal over the current routes: "−12.4 m cable, −3 Drill points, Trunk share +8 %". */
export function gainText(after: RoutingSummary, before: RoutingSummary): string {
  const changes = changeTexts(after, before);
  return changes.length > 0 ? changes.join(", ") : t("reoptimize.gainCheaper");
}
