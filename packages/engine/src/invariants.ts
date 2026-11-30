import type { Plan } from "./schema.ts";

/**
 * Rules across objects that the shape alone cannot express, checked after references:
 * every Level has exactly one Outdoor Space and at most one Underlay. Errors read
 * `<json path>: <problem>`.
 */
export function checkInvariants(plan: Plan): string[] {
  const errors: string[] = [];
  plan.levels.forEach((level, i) => {
    const underlays = plan.underlays.filter((u) => u.levelId === level.id).length;
    if (underlays > 1) errors.push(`levels[${i}]: ${level.id} has ${underlays} Underlays`);
    const outdoor = plan.spaces.filter((s) => s.levelId === level.id && s.kind === "outdoor");
    if (outdoor.length === 0) errors.push(`levels[${i}]: ${level.id} has no Outdoor Space`);
    if (outdoor.length > 1) {
      const ids = outdoor.map((s) => s.id).join(", ");
      errors.push(`levels[${i}]: ${level.id} has ${outdoor.length} Outdoor Spaces (${ids})`);
    }
  });
  return errors;
}
