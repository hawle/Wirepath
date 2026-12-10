import { en } from "../messages/en.ts";
import { t, type MessageKey } from "../messages/t.ts";
import type { WarningEntry } from "./types.ts";

/*
 * The Warnings list's order (PRD #256 stories 63–66): Safety Warnings (severity "error") first,
 * then the warnings, then the notes, each kind of Warning (its `ruleId`) as one group. Ties keep
 * the order the Warnings came in, which is `derive`'s, so the list never reshuffles by itself.
 */

/** A Safety Warning is red: the engine's severity "error". */
export const isSafety = (entry: WarningEntry): boolean => entry.warning.severity === "error";

export interface KindGroup {
  readonly ruleId: string;
  /** The kind's name: `warningKind.<ruleId>` in the catalog, else the text of its first Warning. */
  readonly title: string;
  /** Any of its Warnings is a Safety Warning. */
  readonly safety: boolean;
  readonly entries: WarningEntry[];
}

const RANK = { error: 0, warning: 1, info: 2 } as const;

/** The Warnings grouped by kind, most severe group first. */
export function warningKindGroups(entries: readonly WarningEntry[]): KindGroup[] {
  // A kind's Safety Warnings are a group of their own, so every Safety Warning comes before any other.
  const byKind = new Map<string, { ruleId: string; list: WarningEntry[] }>();
  for (const entry of entries) {
    const key = `${entry.warning.ruleId}\n${isSafety(entry)}`;
    const group = byKind.get(key);
    if (group === undefined) byKind.set(key, { ruleId: entry.warning.ruleId, list: [entry] });
    else group.list.push(entry);
  }
  const rank = (list: readonly WarningEntry[]) => Math.min(...list.map((e) => RANK[e.warning.severity]));
  return [...byKind.values()]
    .map(({ ruleId, list }, order) => ({ ruleId, list, order, rank: rank(list) }))
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .map(({ ruleId, list }) => {
      const key = `warningKind.${ruleId}`;
      return {
        ruleId,
        title: key in en ? t(key as MessageKey) : list[0]!.text,
        safety: list.some(isSafety),
        entries: [...list].sort((a, b) => RANK[a.warning.severity] - RANK[b.warning.severity]),
      };
    });
}

/** What the top bar's Warnings (n) shows: all of them, notes included. */
export const countWarnings = (entries: readonly WarningEntry[]): number => entries.length;

export type ButtonTone = "safety" | "warning" | "none";

/** Red with a shield for a Safety Warning, amber for a warning, neutral for none or only notes. */
export function buttonTone(entries: readonly WarningEntry[]): ButtonTone {
  if (entries.some(isSafety)) return "safety";
  return entries.some((e) => e.warning.severity === "warning") ? "warning" : "none";
}
