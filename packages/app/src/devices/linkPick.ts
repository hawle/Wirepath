import { switchGangs, toggleSwitchLink } from "@wirepath/engine";
import { createStore, useStore } from "zustand";
import { t } from "../messages/t.ts";
import { sessionStore, useSession } from "../session/store.ts";
import { toolStatus } from "../tools/status.ts";

/** The switch gang Pick on plan links lights to. */
export interface LinkPicking {
  readonly deviceId: string;
  readonly gang: number;
}

interface LinkPickState {
  /** Null while not picking. */
  readonly picking: LinkPicking | null;
  start(picking: LinkPicking): void;
  stop(): void;
}

/**
 * Pick on plan (the Inspector's Switch links): while it is on, a click on a light on the 2D plan
 * or in 3D links it to the gang, or unlinks it, instead of selecting it. The Select tool and the
 * 3D view ask `linkPickClick` before they select; Esc and Done stop it, and so does the Switch
 * links section going away (another selection).
 */
export const linkPick = createStore<LinkPickState>()((set) => ({
  picking: null,
  start: (picking) => set({ picking }),
  stop: () => set({ picking: null }),
}));

export const useLinkPick = <T>(selector: (state: LinkPickState) => T): T => useStore(linkPick, selector);

/**
 * A click on the plan or in 3D while picking, on the device `under` finds (asked only while
 * picking): on a light, the gang turns it on, or no longer when it did (one `setSwitchLink`, one
 * undo step; a refusal goes to the status bar); on anything else nothing happens. Either way the
 * selection stays. False when not picking: the click selects as usual.
 */
export function linkPickClick(under: () => string | null): boolean {
  const picking = linkPick.getState().picking;
  if (picking === null) return false;
  const session = sessionStore.getState();
  const plan = session.plan;
  const deviceId = under();
  const device = plan?.devices.find((d) => d.id === deviceId);
  if (plan === null || device === undefined) return true;
  if (plan.catalog.deviceTypes.find((x) => x.id === device.type)?.kind !== "light") return true;
  toolStatus
    .getState()
    .setRefusal(session.applyEdit(toggleSwitchLink(plan, picking.deviceId, picking.gang, device.id)));
  return true;
}

/** Esc while picking: stops it. False when not picking. */
export function stopLinkPick(): boolean {
  if (linkPick.getState().picking === null) return false;
  linkPick.getState().stop();
  return true;
}

/** The status-bar hint while picking (it names the gang of a switch with several); null while not. */
export function useLinkPickHint(): string | null {
  const picking = useLinkPick((s) => s.picking);
  const plan = useSession((s) => s.plan);
  if (picking === null) return null;
  const device = plan?.devices.find((d) => d.id === picking.deviceId);
  const several = plan != null && device !== undefined && switchGangs(plan, device) > 1;
  return several ? t("hint.linkPick.gang", { gang: picking.gang }) : t("hint.linkPick");
}
