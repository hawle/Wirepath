import { addSwitchSpot, applyEdit, type AddSwitchSpot, type Edit, type Plan } from "@wirepath/engine";
import { create } from "zustand";
import { t } from "../messages/t.ts";
import { sessionStore } from "../session/store.ts";
import { layoutStore } from "../workbench/layoutStore.ts";

/*
 * Add switch (PRD #172 story 18): one click places a wall switch for each unswitched light's room,
 * as one undo step, through the engine's `addSwitch` edit (which decides where it goes). A short
 * confirmation says where it went, with Show on plan.
 */

/** One switch Add switch placed. */
export interface Placed {
  readonly deviceId: string;
  /** The room it went in, as the confirmation says it. */
  readonly roomName: string;
  readonly where: AddSwitchSpot["where"];
}

/** The edits and what they place: one switch per room of the lights, the first light of each. */
export function planAddSwitches(
  plan: Plan,
  lightIds: readonly string[],
): { edits: Edit[]; placed: Placed[] } {
  const edits: Edit[] = [];
  const placed: Placed[] = [];
  const rooms = new Set<string>();
  let preview = plan;
  for (const lightId of lightIds) {
    const light = preview.devices.find((d) => d.id === lightId);
    if (light === undefined) continue;
    // An indoor room needs one switch (its gang 1 turns on all the room's lights); an outdoor
    // light's switch is linked to that light alone, so each outdoor light gets its own.
    const outside = plan.spaces.find((s) => s.id === light.spaceId)?.kind === "outdoor";
    if (!outside && rooms.has(light.spaceId)) continue;
    const spot = addSwitchSpot(preview, lightId);
    if (spot === null) continue;
    const edit: Edit = { type: "addSwitch", lightId };
    const next = applyEdit(preview, edit);
    rooms.add(light.spaceId);
    const deviceId = next.devices.find((d) => !preview.devices.some((x) => x.id === d.id))!.id;
    const host = plan.spaces.find((s) => s.id === spot.spaceId)?.name ?? "";
    placed.push({
      deviceId,
      roomName: outside ? t("addSwitch.forOutdoor", { room: host }) : host,
      where: spot.where,
    });
    edits.push(edit);
    preview = next;
  }
  return { edits, placed };
}

/** The confirmation's sentence for what was placed. */
export function addedSentence(placed: readonly Placed[]): string {
  if (placed.length === 0) return t("addSwitch.none");
  if (placed.length === 1)
    return t("addSwitch.added", {
      room: placed[0]!.roomName,
      where: t(`addSwitch.where.${placed[0]!.where}`),
    });
  return t("addSwitch.addedMany", { count: placed.length, rooms: placed.map((p) => p.roomName).join(", ") });
}

interface Note {
  readonly id: number;
  readonly text: string;
  readonly deviceIds: readonly string[];
}

/** The Add switch confirmation on screen, if any. */
export const addSwitchNote = create<{ note: Note | null }>(() => ({ note: null }));
let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
export function dismissAddSwitchNote(): void {
  clearTimeout(timer);
  addSwitchNote.setState({ note: null });
}

/**
 * Add a switch for each light's room, as one undo step. Returns what was placed. Unless told not
 * to (`toast: false`, where the caller says it itself), shows the confirmation for six seconds.
 */
export function addSwitches(
  lightIds: readonly string[],
  { toast = true }: { toast?: boolean } = {},
): Placed[] {
  const plan = sessionStore.getState().plan;
  if (plan === null) return [];
  const { edits, placed } = planAddSwitches(plan, lightIds);
  if (edits.length > 0) sessionStore.getState().applyEdit({ type: "batch", edits });
  if (toast) {
    clearTimeout(timer);
    addSwitchNote.setState({
      note: { id: ++seq, text: addedSentence(placed), deviceIds: placed.map((p) => p.deviceId) },
    });
    timer = setTimeout(() => addSwitchNote.setState({ note: null }), 6000);
  }
  return placed;
}

/** Show switches on the Plan tab: select them and pan there. */
export function showOnPlan(deviceIds: readonly string[]): void {
  dismissAddSwitchNote();
  layoutStore.getState().setTab("plan");
  const session = sessionStore.getState();
  session.setTool("select");
  session.select(deviceIds.map((id) => ({ kind: "device" as const, id })));
}
