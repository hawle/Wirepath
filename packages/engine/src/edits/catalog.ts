import { Catalog, type Plan } from "../schema.ts";
import { formatIssues } from "../serialize.ts";
import { EditError, type EditHandlers } from "./common.ts";

/** Plan objects that name a catalog type, by the catalog collection they point into. */
const TYPE_USERS = [
  { what: "device type", types: "deviceTypes", users: "devices" },
  { what: "opening type", types: "openingTypes", users: "openings" },
  { what: "cable type", types: "cableTypes", users: "cables" },
] as const;

export const catalogEdits = {
  /** Replace the project's catalog. Refused when a type the plan still uses is missing from it. */
  setCatalog(plan: Plan, { catalog }: { catalog: Catalog }): Plan {
    const parsed = Catalog.safeParse(catalog);
    if (!parsed.success) throw new EditError(`invalid catalog: ${formatIssues(parsed.error).join("; ")}`);
    for (const { what, types, users } of TYPE_USERS) {
      const known = new Set(parsed.data[types].map((t) => t.id));
      const user = plan[users].find((u) => !known.has(u.type));
      if (user !== undefined) throw new EditError(`${what} ${user.type} is still used by ${user.id}`);
    }
    return { ...plan, catalog: parsed.data };
  },
} satisfies EditHandlers;
