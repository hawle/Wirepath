import { applyEdit, derive, type Edit, type Plan } from "@wirepath/engine";

/**
 * The plan without the rule check Warnings the sample house raises as drawn (#274): each IP20
 * device in a wet or outdoor room set to IP44 (its Set IP44 fix), and a 32 A main fuse, since the
 * oven's phase carries 25.7 A on 25 A. For tests about other Warnings.
 */
export function withoutRuleWarnings(plan: Plan): Plan {
  let next = plan;
  for (const warning of derive(plan).warnings)
    if (warning.ruleId === "ip-rating-by-room-type")
      next = applyEdit(next, warning.suggestedFix![0]!.edit as Edit);
  return applyEdit(next, { type: "setMeter", meterId: "main", mainFuseA: 32 });
}
