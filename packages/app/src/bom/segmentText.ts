import type { ConduitDuty, ConduitFit, Plan, Segment } from "@wirepath/engine";
import { t, type MessageKey } from "../messages/t.ts";
import { tenths } from "./format.ts";

/** A Segment's number as the BOM and the plan show it: "#12" (never S12, a socket Circuit). */
export const segmentNo = (n: number): string => t("bom.segment.no", { number: n });

/** The grade label of a Conduit duty: "MÜ II". */
export const gradeText = (duty: ConduitDuty): string => t(`conduit.duty.${duty}` as MessageKey);

/** "Attic above Kitchen", "Drop into Kitchen north wall", "Ceiling run, Hall". */
export function placeText(segment: Pick<Segment, "kind" | "place">): string {
  const { room, side } = segment.place;
  const name = room ?? t("bom.segment.house");
  const where =
    side === undefined
      ? name
      : t("bom.segment.roomWall", { room: name, side: t(`bom.segment.side.${side}` as MessageKey) });
  return t(`bom.segment.place.${segment.kind}` as MessageKey, { room: where });
}

/** "Attic run", "Drop". */
export const kindText = (segment: Pick<Segment, "kind">): string =>
  t(`bom.segment.kind.${segment.kind}` as MessageKey);

/** A cable type the short way, as a Segment lists it: "3×1.5", and Single cores "MCu 1.5". */
function shortType(plan: Plan, typeId: string): string {
  const type = plan.catalog.cableTypes.find((c) => c.id === typeId);
  if (type === undefined) return typeId;
  return type.kind === "single-core"
    ? t("bom.segment.singleCoreType", { mm2: type.crossSectionMm2 })
    : t("bom.segment.cableType", { cores: type.cores, mm2: type.crossSectionMm2 });
}

/** "4 × 3×2.5 + 2 × 3×1.5"; Single cores count their wires: "3 × MCu 1.5". */
export function cablesText(plan: Plan, segment: Pick<Segment, "cables">): string {
  return segment.cables
    .map((c) => {
      const single = plan.catalog.cableTypes.find((x) => x.id === c.typeId)?.kind === "single-core";
      return t("bom.segment.cableCount", {
        count: single ? c.wires : c.cables,
        type: shortType(plan, c.typeId),
      });
    })
    .join(t("list.plus"));
}

/** "Ø 32 MÜ I", "2 × Ø 40 MÜ I". */
export function conduitText(fit: ConduitFit): string {
  const size = t("bom.conduit.size", { nominal: fit.nominalMm });
  const grade = gradeText(fit.duty);
  return fit.count === 1
    ? t("bom.segment.conduit", { size, grade })
    : t("bom.segment.conduitMany", { count: fit.count, size, grade });
}

/** A fill ratio to whole percent: "30 %". */
export const fillText = (fit: ConduitFit): string =>
  t("units.percent", { value: Math.round(fit.fillPercent) });

/**
 * The calculation behind a Segment row: `Attic run · 6.4 m · 3 × 3×1.5 + 1 × 5×1.5 · 247 mm² ·
 * Ø 32 MÜ I (inner Ø 27.8): 41 % of 607 mm² (limit 40 %)`.
 */
export function calcText(plan: Plan, segment: Segment): string {
  const parts = {
    kind: kindText(segment),
    length: t("bom.metres", { m: tenths(segment.lengthMm) }),
    cables: cablesText(plan, segment),
  };
  const fit = segment.conduit;
  if (fit === null) {
    return t("bom.segment.calcNone", {
      ...parts,
      area: Math.round(areaOf(plan, segment)),
      grade: gradeText(segment.duty),
    });
  }
  return t(fit.count === 1 ? "bom.segment.calc" : "bom.segment.calcMany", {
    ...parts,
    area: Math.round(fit.areaMm2),
    conduit: conduitText(fit),
    inner: fit.innerDiameterMm,
    fill: fillText(fit),
    conduitArea: Math.round(fit.conduitAreaMm2),
    limit: fit.limitPercent,
  });
}

/** The cables' outer area when no Conduit fits (the fit carries it otherwise). */
function areaOf(plan: Plan, segment: Segment): number {
  return segment.cables.reduce((sum, c) => {
    const d = plan.catalog.cableTypes.find((x) => x.id === c.typeId)?.outerDiameterMm ?? 0;
    return sum + c.wires * ((Math.PI * d * d) / 4);
  }, 0);
}
