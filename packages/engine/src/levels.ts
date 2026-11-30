import type { Plan } from "./schema.ts";

type Level = Plan["levels"][number];

/** The Levels ordered from the lowest floor up (equal elevations keep their plan order). */
export function levelsByElevation(plan: Plan): Level[] {
  return [...plan.levels].sort((a, b) => a.elevationMm - b.elevationMm);
}

/** The ground Level: the lowest one (the first of any at equal elevation). */
export function groundLevel(plan: Plan): Level {
  return plan.levels.reduce((low, l) => (l.elevationMm < low.elevationMm ? l : low));
}
