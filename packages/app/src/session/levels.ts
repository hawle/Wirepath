import type { NewLevel, Plan } from "@wirepath/engine";
import type { Mode } from "../keymap/registry.ts";

type Level = Plan["levels"][number];

/** Levels from the lowest floor up. */
export function sortedLevels(plan: Plan): Level[] {
  return [...plan.levels].sort((a, b) => a.elevationMm - b.elevationMm);
}

/** The Level that "Add Level above" adds: stacked on the top Level, with its ceiling height. */
export function newLevelAbove(plan: Plan, name: string): NewLevel {
  const top = sortedLevels(plan).at(-1);
  if (top === undefined) return { name, elevationMm: 0, ceilingHeightMm: plan.defaults.ceilingHeightMm };
  return {
    name,
    elevationMm: top.elevationMm + top.ceilingHeightMm,
    ceilingHeightMm: top.ceilingHeightMm,
  };
}

export interface Position {
  readonly levelId: string | null;
  readonly mode: Mode;
}

/** The attic belongs to the top Level, so only the top Level has an attic mode. */
export function isTopLevel(plan: Plan, levelId: string | null): boolean {
  const levels = sortedLevels(plan);
  return levels.length > 0 && levels[levels.length - 1]!.id === levelId;
}

/**
 * One step up (+1) or down (-1) for PageUp / PageDown: through the Levels, with the attic as the
 * step above the top Level. Stops at the lowest Level and at the attic.
 */
export function stepLevel(plan: Plan, from: Position, direction: 1 | -1): Position {
  const levels = sortedLevels(plan);
  const index = levels.findIndex((l) => l.id === from.levelId);
  if (index < 0) return from;
  const top = index === levels.length - 1;
  if (direction === 1) {
    if (from.mode === "attic") return from;
    if (top) return { levelId: from.levelId, mode: "attic" };
    return { levelId: levels[index + 1]!.id, mode: "floor" };
  }
  if (from.mode === "attic") return { levelId: from.levelId, mode: "floor" };
  return index === 0 ? from : { levelId: levels[index - 1]!.id, mode: "floor" };
}
