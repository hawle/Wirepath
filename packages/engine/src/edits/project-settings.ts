import { Preferences, type Plan } from "../schema.ts";
import { formatIssues } from "../serialize.ts";
import { EditError, type EditHandlers } from "./common.ts";

type Preferences = Plan["preferences"];

export const projectSettingsEdits = {
  /** Set some of the project preferences (length unit, neutral at switch, no mixing); the others stay. */
  setPreferences(plan: Plan, { preferences }: { preferences: Partial<Preferences> }): Plan {
    const parsed = Preferences.safeParse({ ...plan.preferences, ...preferences });
    if (!parsed.success) throw new EditError(`invalid preferences: ${formatIssues(parsed.error).join("; ")}`);
    return { ...plan, preferences: parsed.data };
  },
} satisfies EditHandlers;
