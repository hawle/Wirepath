import type { Plan, Warning } from "@wirepath/engine";
import type { ReactNode } from "react";
import type { Mode } from "../keymap/registry.ts";
import type { MessageKey } from "../messages/t.ts";
import type { SelectionItem } from "../session/selection.ts";
import type { Session } from "../session/store.ts";
import type { Point } from "../view/matrix.ts";

/** One Warning from `derive`, placed on the Plan: where it is, what a row selects, what the canvas shows. */
export interface WarningEntry {
  /** Unique within one list of entries; for React keys. */
  readonly key: string;
  readonly warning: Warning;
  /** The message catalog's text for the rule, or the engine's English `message`. */
  readonly text: string;
  /** The Level it belongs to; null for project-wide Warnings (no main board). */
  readonly levelId: string | null;
  /** Floor or Attic: the view the Warning shows in. */
  readonly mode: Mode;
  /** What a row selects: the Warning's objects of the kind of the first one. */
  readonly selection: readonly SelectionItem[];
  /** Where a row pans to, in plan mm; null when the Warning has no place. */
  readonly at: Point | null;
  /** The rule's own row action, if any (see `WarningUi.action`). */
  readonly action: WarningUi["action"];
  /** The rule's UI entry, if it has one. */
  readonly ui: WarningUi | undefined;
}

export interface MarkerContext {
  readonly plan: Plan;
  readonly levelId: string;
  /** Pixels per millimetre, to size things that must keep their size on screen. */
  readonly scale: number;
}

/**
 * How the UI treats one Warning rule, by `ruleId`. Everything is optional; a rule with no entry
 * gets a row that selects its objects and pans to them, and no canvas marker.
 */
export interface WarningUi {
  /** The view the Warning shows in. Default: Attic for an Attic area's Warning, else Floor. */
  readonly mode?: Mode;
  /** The canvas marker, drawn in plan mm inside the plan's SVG for the active Level and mode only. */
  readonly marker?: (entry: WarningEntry, context: MarkerContext) => ReactNode;
  /**
   * What a row does instead of select-and-pan (arm a tool, open Calibrate). The row first goes to
   * the Warning's Level and mode, then calls this with the session.
   */
  readonly action?: (entry: WarningEntry, session: Session) => void;
  /**
   * The screen a Warnings list row goes to: the Plan tab (default), or the Circuits page with the
   * Circuit the Warning names picked (`objectIds` has its id).
   */
  readonly screen?: "plan" | "circuits";
  /** Where a Warning shows with its fix (the Circuits tab): the fix's label. Default "Show on plan". */
  readonly fix?: MessageKey;
  /**
   * A Warning about the board, on no Circuit: "page", the Circuits tab shows it above its columns;
   * "meter", a board note on the strip of the Meter it names (`objectIds[0]` is the Meter's id).
   */
  readonly board?: "page" | "meter";
  /** False: no marker on the plan or in 3D (a wiring Warning, shown on the Circuits tab instead). */
  readonly marked?: false;
  /** Extra values for the rule's text, worked out from its `params` (a cable kind's name). */
  readonly params?: (warning: Warning) => Record<string, string | number>;
}

export type WarningUiRegistry = Readonly<Record<string, WarningUi>>;
