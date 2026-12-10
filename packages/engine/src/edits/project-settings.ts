import { BomSettings, Preferences, type Plan } from "../schema.ts";
import { ruleNumberDefault, ruleNumberProblem, verifyRules } from "../rule-numbers.ts";
import { sameJson } from "../same-json.ts";
import { formatIssues } from "../serialize.ts";
import { EditError, type EditHandlers } from "./common.ts";

export const projectSettingsEdits = {
  /** Rename the project (trimmed); an empty name is refused. */
  setProjectName(plan: Plan, { name }: { name: string }): Plan {
    const trimmed = name.trim();
    if (trimmed === "") throw new EditError("the project name is empty");
    return { ...plan, name: trimmed };
  },
  /** Set some of the project preferences (length unit, neutral at switch, no mixing); the others stay. */
  setPreferences(plan: Plan, { preferences }: { preferences: Partial<Preferences> }): Plan {
    const parsed = Preferences.safeParse({ ...plan.preferences, ...preferences });
    if (!parsed.success) throw new EditError(`invalid preferences: ${formatIssues(parsed.error).join("; ")}`);
    return { ...plan, preferences: parsed.data };
  },
  /** Set some of the project's BOM settings (slack, waste); the others stay. Below zero is refused. */
  setBomSettings(plan: Plan, { bomSettings }: { bomSettings: Partial<BomSettings> }): Plan {
    const parsed = BomSettings.safeParse({ ...plan.bomSettings, ...bomSettings });
    if (!parsed.success)
      throw new EditError(`invalid BOM settings: ${formatIssues(parsed.error).join("; ")}`);
    return { ...plan, bomSettings: parsed.data };
  },
  /**
   * Override one rule number (Project settings → Rules), or with `null` go back to its default; a
   * value equal to the default drops the override too. An unknown number or a value out of its
   * range is refused.
   */
  setRuleNumber(plan: Plan, { key, value }: { key: string; value: number | null }): Plan {
    const fallback = ruleNumberDefault(plan, key);
    if (fallback === undefined) throw new EditError(`unknown rule number: ${key}`);
    const problem = value === null ? null : ruleNumberProblem(key, value);
    if (problem !== null) throw new EditError(`${key} ${problem}`);
    const { [key]: _old, ...rest } = plan.ruleSet.overrides;
    const overrides = value === null || value === fallback ? rest : { ...rest, [key]: value };
    if (sameJson(overrides, plan.ruleSet.overrides)) return plan;
    return { ...plan, ruleSet: { ...plan.ruleSet, overrides } };
  },
  /**
   * Confirm a `verify` rule for this project, or with `confirmed: false` take the confirmation back
   * (Project settings → Rules). Its Warnings lose, or get back, their Unverified tag.
   */
  confirmRule(plan: Plan, { ruleId, confirmed }: { ruleId: string; confirmed: boolean }): Plan {
    const rules = verifyRules(plan);
    if (!rules.some((r) => r.id === ruleId)) throw new EditError(`${ruleId} is not a rule to confirm`);
    if (plan.ruleSet.confirmed.includes(ruleId) === confirmed) return plan;
    const ids = new Set(plan.ruleSet.confirmed.filter((id) => id !== ruleId));
    if (confirmed) ids.add(ruleId);
    const ordered = rules.map((r) => r.id).filter((id) => ids.has(id));
    return { ...plan, ruleSet: { ...plan.ruleSet, confirmed: ordered } };
  },
} satisfies EditHandlers;
