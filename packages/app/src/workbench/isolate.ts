import { supplyPath, type Plan } from "@wirepath/engine";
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
  return plan === null || target?.kind !== "room" ? undefined : roomOf(plan, target.spaceId);
}

/** The device Isolate can show the Supply path of: the one selected device, when it has cables. */
export function supplyCandidate(plan: Plan, selection: readonly SelectionItem[]): string | undefined {
  if (selection.length !== 1 || selection[0]!.kind !== "device") return undefined;
  const id = selection[0]!.id;
  return supplyPath(plan, id).length > 0 ? id : undefined;
}

/** The Supply path Isolate shows: its device and cables in order, while the device and its cables exist. */
export function isolatedSupply(
  plan: Plan | null,
  target: IsolateTarget | null,
): { deviceId: string; cableIds: readonly string[] } | undefined {
  if (plan === null || target?.kind !== "supply-path") return undefined;
  const cableIds = supplyPath(plan, target.deviceId);
  return cableIds.length === 0 ? undefined : { deviceId: target.deviceId, cableIds };
}
