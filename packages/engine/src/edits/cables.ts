import { singleCoreTypeId } from "../cable-cores.ts";
import type { Plan } from "../schema.ts";
import { EditError, type EditHandlers } from "./common.ts";

/*
 * A cable's type by hand (PRD #256 story 6): the user picks a type in the Inspector, which Locks
 * it; the proposal then keeps it, even with too few cores (that raises a Warning). Unlock gives
 * the cable back to the proposal (`applyEdit` proposes the wiring again after each).
 */

function requireCable(plan: Plan, cableId: string) {
  const cable = plan.cables.find((c) => c.id === cableId);
  if (cable === undefined) throw new EditError(`cable ${cableId} does not exist`);
  return cable;
}

export const cableEdits = {
  /** Give a cable a catalog type and Lock it. */
  setCableType(plan: Plan, { cableId, typeId }: { cableId: string; typeId: string }): Plan {
    const cable = requireCable(plan, cableId);
    if (!plan.catalog.cableTypes.some((t) => t.id === typeId))
      throw new EditError(`there is no cable type ${typeId}`);
    if (cable.type === typeId && cable.locked) return plan;
    const next = { ...cable, type: typeId, locked: true };
    return { ...plan, cables: plan.cables.map((c) => (c === cable ? next : c)) };
  },

  /**
   * Lay a cable as Single cores (MCu, in conduit): its Circuit's Cross-section of the catalog's
   * Single cores type, Locked, so the proposal keeps it. Off gives the cable back to the proposal,
   * which only ever picks Sheathed cable.
   */
  setSingleCores(plan: Plan, { cableId, on }: { cableId: string; on: boolean }): Plan {
    const cable = requireCable(plan, cableId);
    if (!on) return cableEdits.unlockCable(plan, { cableId });
    const typeId = singleCoreTypeId(plan, cable.circuitId);
    if (typeId === undefined) throw new EditError("the catalog has no Single cores type");
    return cableEdits.setCableType(plan, { cableId, typeId });
  },

  /** Unlock a cable's type: the proposal picks it again. */
  unlockCable(plan: Plan, { cableId }: { cableId: string }): Plan {
    const cable = requireCable(plan, cableId);
    if (!cable.locked) return plan;
    const next = { ...cable, locked: false };
    return { ...plan, cables: plan.cables.map((c) => (c === cable ? next : c)) };
  },
} satisfies EditHandlers;
