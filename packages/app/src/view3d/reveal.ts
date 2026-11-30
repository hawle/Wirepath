import type { Plan } from "@wirepath/engine";
import { useEffect } from "react";
import { createLocator } from "../warnings/locate.ts";
import type { SelectionItem } from "../session/selection.ts";
import { sessionStore } from "../session/store.ts";
import { view3dStore } from "./view3dStore.ts";

/** What the 3D header limits the view to. */
export interface Limits {
  /** Show Levels up to …; null is All. */
  readonly upTo: string | null;
  readonly roof: boolean;
}

/**
 * The limits widened so that every selected object is shown: up to the highest Level among them,
 * and the Roof on for an Attic area. Never narrows. A stale `upTo` already shows everything.
 */
export function widenFor(plan: Plan, selection: readonly SelectionItem[], limits: Limits): Limits {
  const order = [...plan.levels].sort((a, b) => a.elevationMm - b.elevationMm).map((l) => l.id);
  const locate = createLocator(plan);
  let { upTo, roof } = limits;
  for (const item of selection) {
    if (item.kind === "attic-area") roof = true;
    const levelId = locate(item.id)?.levelId ?? null;
    if (levelId === null || upTo === null) continue;
    const shown = order.indexOf(upTo);
    const at = order.indexOf(levelId);
    if (shown >= 0 && at > shown) upTo = levelId;
  }
  return { upTo, roof };
}

let fromThreeD = false;

/**
 * Select from a pick in 3D: replaces the selection with the Select tool armed. Such a pick never
 * widens Show Levels up to … (what you clicked was shown already).
 */
export function selectFrom3d(items: readonly SelectionItem[]): void {
  const session = sessionStore.getState();
  fromThreeD = true;
  try {
    if (session.tool !== "select") session.setTool("select");
    sessionStore.getState().select(items);
  } finally {
    fromThreeD = false;
  }
}

/** Selecting something hidden in 3D, from 2D or a Warning row, widens Show Levels up to … (it stays after deselecting). */
export function useWidenOnSelect(): void {
  useEffect(
    () =>
      sessionStore.subscribe((s, prev) => {
        if (fromThreeD || s.selection === prev.selection || s.selection.length === 0 || s.plan === null)
          return;
        const { upTo, roof, setUpTo, setRoof } = view3dStore.getState();
        const next = widenFor(s.plan, s.selection, { upTo, roof });
        if (next.upTo !== upTo) setUpTo(next.upTo);
        if (next.roof !== roof) setRoof(next.roof);
      }),
    [],
  );
}
