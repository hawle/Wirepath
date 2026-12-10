import type { Edit, MeterId, Plan } from "@wirepath/engine";
import { useState, type DragEvent } from "react";
import { sessionStore } from "../session/store.ts";
import { applyOrRefuse } from "./protection.ts";

/*
 * Moving a Circuit on the board (PRD #256 stories 35, 37): a chip of the board strip, or a card's
 * header in Board grouping, drags onto an RCD, the RCBO bracket or a Meter. The drop is one Plan
 * edit that Locks what it changes: the RCD (and the Meter, for an RCD of another Meter), or the
 * Meter. Kind groups are no drop target (a Circuit's kind is its devices').
 */

/** The drag data type of a Circuit (its id). */
export const CIRCUIT_DRAG = "application/x-wirepath-circuit";

/** Where a Circuit can be dropped. */
export type BoardTarget =
  | { readonly kind: "rcd"; readonly groupId: string }
  | { readonly kind: "rcbo"; readonly meterId: MeterId }
  | { readonly kind: "meter"; readonly meterId: MeterId };

/** The edit a drop makes, or null when the Circuit is there already. */
export function dropEdit(plan: Plan, circuitId: string, target: BoardTarget): Edit | null {
  const circuit = plan.circuits.find((c) => c.id === circuitId);
  if (circuit === undefined) return null;
  if (target.kind === "rcd") {
    if (circuit.rcd === "group" && circuit.rcdGroup === target.groupId) return null;
    return { type: "setCircuitRcd", circuitId, to: target.groupId };
  }
  if (target.kind === "meter")
    return circuit.meterId === target.meterId
      ? null
      : { type: "setCircuitMeter", circuitId, meterId: target.meterId };
  const rcbo: Edit = { type: "setCircuitRcd", circuitId, to: "rcbo" };
  if (circuit.meterId === target.meterId) return circuit.rcd === "rcbo" ? null : rcbo;
  return { type: "batch", edits: [{ type: "setCircuitMeter", circuitId, meterId: target.meterId }, rcbo] };
}

/** Start dragging a Circuit. */
export function startCircuitDrag(e: DragEvent, circuitId: string): void {
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData(CIRCUIT_DRAG, circuitId);
}

/** Props that make an element a drop target for Circuits; `over` while one is held over it. */
export function useCircuitDrop(target: BoardTarget | undefined) {
  const [over, setOver] = useState(false);
  if (target === undefined) return { over: false, props: {} };
  return {
    over,
    props: {
      onDragOver: (e: DragEvent) => {
        if (!Array.from(e.dataTransfer.types).includes(CIRCUIT_DRAG)) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      },
      // Leaving for one of its own children is still over it.
      onDragLeave: (e: DragEvent) => {
        if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setOver(false);
      },
      onDrop: (e: DragEvent) => {
        setOver(false);
        const id = e.dataTransfer.getData(CIRCUIT_DRAG);
        const plan = sessionStore.getState().plan;
        if (id === "" || plan === null) return;
        e.preventDefault();
        e.stopPropagation();
        const edit = dropEdit(plan, id, target);
        if (edit !== null) applyOrRefuse(edit);
      },
    },
  };
}
