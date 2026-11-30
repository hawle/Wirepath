import type { Plan } from "../schema.ts";

/** An edit refused because it would break one of its rules; the Plan is left as it was. */
export class EditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EditError";
  }
}

/**
 * Implements one edit kind: takes the Plan and the edit's data, returns a new Plan. It must not
 * mutate its input, should share every part it doesn't change, and throws EditError to refuse.
 */
export type EditHandler<Data> = (plan: Plan, edit: Data) => Plan;

/** A group of edit handlers, keyed by edit type. */
export type EditHandlers = Record<string, EditHandler<any>>;

export function requireLevel(plan: Plan, levelId: string) {
  const level = plan.levels.find((l) => l.id === levelId);
  if (level === undefined) throw new EditError(`level ${levelId} does not exist`);
  return level;
}

/** The Level, which must be the one with the highest elevation: the roof and the attic belong to the top Level. */
export function requireTopLevel(plan: Plan, levelId: string) {
  const level = requireLevel(plan, levelId);
  if (plan.levels.some((l) => l.elevationMm > level.elevationMm)) {
    throw new EditError(`${level.name} is not the top Level; only the top Level has a roof and an attic`);
  }
  return level;
}
