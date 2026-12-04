import type { Plan } from "@wirepath/engine";
import type { SelectionItem } from "../session/selection.ts";
import type { IsolateTarget } from "./layoutStore.ts";

export type IsolatableRoom = Exclude<Plan["spaces"][number], { kind: "outdoor" }>;

/** A room by ID, or undefined for a removed one or the Outdoor area (which cannot be isolated). */
export function roomOf(plan: Plan, spaceId: string | undefined): IsolatableRoom | undefined {
  const space = plan.spaces.find((s) => s.id === spaceId);
  return space === undefined || space.kind === "outdoor" ? undefined : space;
}

/** What Isolate would isolate now: the one selected room, or the room of the one selected device. */
export function isolateCandidate(
  plan: Plan,
  selection: readonly SelectionItem[],
): IsolatableRoom | undefined {
  if (selection.length !== 1) return undefined;
  const item = selection[0]!;
  if (item.kind === "space") return roomOf(plan, item.id);
  if (item.kind === "device") return roomOf(plan, plan.devices.find((d) => d.id === item.id)?.spaceId);
  return undefined;
}

/** The room Isolate shows, while it still exists (Undo can take it away). */
export function isolatedRoom(plan: Plan | null, target: IsolateTarget | null): IsolatableRoom | undefined {
  return plan === null || target === null ? undefined : roomOf(plan, target.spaceId);
}
