import type { Plan, Warning } from "@wirepath/engine";
import type { Mode } from "../keymap/registry.ts";
import { en } from "../messages/en.ts";
import { t, type MessageKey } from "../messages/t.ts";
import { sortedLevels } from "../session/levels.ts";
import type { SelectionItem } from "../session/selection.ts";
import { createLocator } from "./locate.ts";
import { WARNING_UI } from "./registry.ts";
import type { WarningEntry, WarningUiRegistry } from "./types.ts";

export type { WarningEntry, WarningUiRegistry } from "./types.ts";

/** The message catalog's text for a Warning (`warning.<ruleId>` with its `params`), else the engine's message. */
export function warningText(warning: Warning): string {
  const key = `warning.${warning.ruleId}`;
  const extra = WARNING_UI[warning.ruleId]?.params?.(warning);
  return key in en ? t(key as MessageKey, { ...warning.params, ...extra }) : warning.message;
}

/**
 * Place every Warning on the Plan: its Level and mode, what a row selects and where it pans to.
 * The Level comes from the first object that has one; a Warning with no such object is project-wide.
 */
export function warningEntries(
  plan: Plan,
  warnings: readonly Warning[],
  ui: WarningUiRegistry = WARNING_UI,
): WarningEntry[] {
  const locate = createLocator(plan);
  return warnings.map((warning, index) => {
    const objects = warning.objectIds.flatMap((id) => {
      const located = locate(id);
      return located === null ? [] : [{ id, ...located }];
    });
    const first = objects[0];
    const kind = objects.find((o) => o.kind !== undefined)?.kind;
    const selection: SelectionItem[] =
      kind === undefined ? [] : objects.filter((o) => o.kind === kind).map((o) => ({ kind, id: o.id }));
    const rule = ui[warning.ruleId];
    const mode: Mode = rule?.mode ?? (first?.kind === "attic-area" ? "attic" : "floor");
    return {
      key: `${index}:${warning.ruleId}:${warning.objectIds.join(",")}`,
      warning,
      text: warningText(warning),
      levelId: objects.find((o) => o.levelId !== null)?.levelId ?? null,
      mode,
      selection,
      at: objects.find((o) => o.kind !== undefined && o.at !== null)?.at ?? null,
      action: rule?.action,
      ui: rule,
    };
  });
}

export interface WarningGroup {
  readonly levelId: string | null;
  readonly mode: Mode;
  readonly title: string;
  readonly entries: WarningEntry[];
}

/** Project-wide Warnings first, then each Level from the lowest, its floor before its attic. */
export function groupEntries(plan: Plan, entries: readonly WarningEntry[]): WarningGroup[] {
  const groups: WarningGroup[] = [];
  const add = (levelId: string | null, mode: Mode, title: string) => {
    const matching = entries.filter((e) => e.levelId === levelId && e.mode === mode);
    if (matching.length > 0) groups.push({ levelId, mode, title, entries: matching });
  };
  add(null, "floor", t("warnings.project"));
  for (const level of sortedLevels(plan)) {
    add(level.id, "floor", level.name);
    add(level.id, "attic", t("bar.levelAttic", { level: level.name }));
  }
  return groups;
}

export interface Counts {
  readonly warnings: number;
  readonly notes: number;
}

/** How many warnings (warning and error) and notes (info) there are, over all or one Level and mode. */
export function countsFor(entries: readonly WarningEntry[], where?: { levelId: string; mode: Mode }): Counts {
  const inScope = entries.filter(
    (e) => where === undefined || (e.levelId === where.levelId && e.mode === where.mode),
  );
  const notes = inScope.filter((e) => e.warning.severity === "info").length;
  return { warnings: inScope.length - notes, notes };
}
