import type { Plan } from "@wirepath/engine";

/**
 * Undo and redo over Plan values: pure functions, no store. One step per finished gesture, at
 * most HISTORY_CAP steps, redo cleared by a new edit. Plans are immutable, so a step is just
 * the previous Plan value.
 */

export const HISTORY_CAP = 200;

export interface History {
  /** Oldest first. */
  readonly past: readonly Plan[];
  readonly present: Plan;
  /** Next redo first. */
  readonly future: readonly Plan[];
  /** The Plan a gesture began from, while one is open; previews replace `present` but make no step. */
  readonly gestureBase: Plan | null;
}

export function createHistory(plan: Plan): History {
  return { past: [], present: plan, future: [], gestureBase: null };
}

export const canUndo = (h: History) => h.past.length > 0;
export const canRedo = (h: History) => h.future.length > 0;

/** ID counters never go back: restoring an older Plan keeps the larger counter of each type. */
function restoreWith(target: Plan, current: Plan): Plan {
  const counters = { ...target.counters };
  for (const [type, n] of Object.entries(current.counters)) {
    counters[type] = Math.max(n, counters[type] ?? 0);
  }
  return { ...target, counters };
}

function push(past: readonly Plan[], plan: Plan): Plan[] {
  const next = [...past, plan];
  return next.length > HISTORY_CAP ? next.slice(next.length - HISTORY_CAP) : next;
}

/** Open a gesture (a drag, a drawn shape). Does nothing if one is already open. */
export function beginGesture(h: History): History {
  return h.gestureBase === null ? { ...h, gestureBase: h.present } : h;
}

/** Show the Plan as the open gesture has it so far. Makes no undo step. */
export function previewGesture(h: History, plan: Plan): History {
  return h.gestureBase === null ? h : { ...h, present: plan };
}

/** Finish the open gesture: one undo step if it changed the Plan, and redo is cleared. */
export function endGesture(h: History): History {
  const base = h.gestureBase;
  if (base === null) return h;
  if (h.present === base) return { ...h, gestureBase: null };
  return { past: push(h.past, base), present: h.present, future: [], gestureBase: null };
}

/** Drop the open gesture and go back to the Plan it began from. */
export function cancelGesture(h: History): History {
  const base = h.gestureBase;
  return base === null ? h : { ...h, present: base, gestureBase: null };
}

/** A whole edit in one go: one step, redo cleared. */
export function commit(h: History, plan: Plan): History {
  return endGesture(previewGesture(beginGesture(h), plan));
}

export function undo(h: History): History {
  const previous = h.past[h.past.length - 1];
  if (previous === undefined || h.gestureBase !== null) return h;
  return {
    past: h.past.slice(0, -1),
    present: restoreWith(previous, h.present),
    future: [h.present, ...h.future],
    gestureBase: null,
  };
}

export function redo(h: History): History {
  const next = h.future[0];
  if (next === undefined || h.gestureBase !== null) return h;
  return {
    past: push(h.past, h.present),
    present: restoreWith(next, h.present),
    future: h.future.slice(1),
    gestureBase: null,
  };
}
