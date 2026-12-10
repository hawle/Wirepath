import { applyEdit, circuitSummary, switchLinks, type Edit, type Plan } from "@wirepath/engine";
import { t } from "../messages/t.ts";

/*
 * The Circuit edit dialog's draft: what the user ticked, as engine edits, and what Save changes
 * said in one sentence. The Plan is only ever changed by those edits; the sentence reads the
 * Circuits the engine gives for the draft, so the UI works out no topology itself.
 */

export type Feeds = "lights" | "sockets";

export interface Draft {
  /** The Circuit being edited, or null for a new one. */
  readonly circuitId: string | null;
  readonly kind: Feeds;
  readonly name: string;
  readonly picked: ReadonlySet<string>;
  /** Switch links ticked in the Switch links tab, by `switchId:gang`: the lights that gang turns on. */
  readonly links?: Readonly<Record<string, readonly string[]>>;
}

type Device = Plan["devices"][number];

const isSwitch = (plan: Plan, id: string) => {
  const device = plan.devices.find((d) => d.id === id);
  return plan.catalog.deviceTypes.find((x) => x.id === device?.type)?.kind === "switch";
};

/**
 * The devices a Circuit holds now: the draft's starting point. Switches are not picked: a switch
 * follows the Circuit of the lights it turns on (its links are the Switch links tab).
 */
export function initialPicked(plan: Plan, circuitId: string | null): Set<string> {
  const ids = plan.circuits.find((c) => c.id === circuitId)?.deviceIds ?? [];
  return new Set(ids.filter((id) => !isSwitch(plan, id)));
}

const sameLights = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

/** The gangs whose ticked lights differ from what they turn on now, as `[switchId:gang, lights]`. */
export function changedLinks(plan: Plan, draft: Draft): [string, readonly string[]][] {
  const now = switchLinks(plan);
  return Object.entries(draft.links ?? {}).filter(([key, lights]) => {
    const current = now.get(key);
    return current !== undefined && !sameLights(current.lightIds, lights);
  });
}

/** The edits Save makes, as one batch (so one undo step); empty when nothing changed. */
export function draftEdits(plan: Plan, draft: Draft): Edit[] {
  const links: Edit[] = changedLinks(plan, draft).map(([key, lights]) => {
    const at = key.lastIndexOf(":");
    return {
      type: "setSwitchLink",
      deviceId: key.slice(0, at),
      gang: Number(key.slice(at + 1)),
      lightIds: [...lights],
    };
  });
  return [...deviceEdits(plan, draft), ...links];
}

/** The Circuit's own edits: create or rename it, move devices on, let devices go. */
function deviceEdits(plan: Plan, draft: Draft): Edit[] {
  const name = draft.name.trim();
  if (draft.circuitId === null) {
    return [{ type: "addCircuit", kind: draft.kind, name, deviceIds: [...draft.picked] }];
  }
  const initial = initialPicked(plan, draft.circuitId);
  const added = [...draft.picked].filter((id) => !initial.has(id));
  const removed = [...initial].filter((id) => !draft.picked.has(id));
  const edits: Edit[] = [];
  const current = circuitSummary(plan, draft.circuitId)?.name;
  if (name !== "" && name !== current)
    edits.push({ type: "renameCircuit", circuitId: draft.circuitId, name });
  if (added.length > 0) edits.push({ type: "moveDevices", deviceIds: added, circuitId: draft.circuitId });
  if (removed.length > 0) edits.push({ type: "unlockDevices", deviceIds: removed });
  return edits;
}

/** The Plan as Save would leave it, or the Plan itself when the draft changes nothing. */
export function previewDraft(plan: Plan, draft: Draft): Plan {
  const edits = draftEdits(plan, draft);
  return edits.length === 0 ? plan : applyEdit(plan, { type: "batch", edits });
}

/** The draft's Circuit in a previewed Plan: the edited one, or the new one the preview added. */
export function draftCircuitId(plan: Plan, preview: Plan, draft: Draft): string | null {
  if (draft.circuitId !== null) return draft.circuitId;
  const before = new Set(plan.circuits.map((c) => c.id));
  return preview.circuits.find((c) => !before.has(c.id))?.id ?? null;
}

/** What the sentence calls a device: "Socket in Living". */
function phrase(plan: Plan, id: string): string {
  const device = plan.devices.find((d) => d.id === id)!;
  const type = plan.catalog.deviceTypes.find((x) => x.id === device.type);
  const room = plan.spaces.find((s) => s.id === device.spaceId)?.name ?? "";
  return t("circuits.edit.device", { type: type?.name ?? "", room });
}

const andList = (items: readonly string[]) =>
  items.length <= 1
    ? (items[0] ?? "")
    : t("circuits.edit.and", { a: items.slice(0, -1).join(", "), b: items.at(-1)! });

/** What a list of devices is called: by name up to two, else counted. */
function what(plan: Plan, ids: readonly string[], kind: Feeds): string {
  if (ids.length <= 2) return andList(ids.map((id) => phrase(plan, id)));
  return t(kind === "lights" ? "circuits.edit.severalLights" : "circuits.edit.severalSockets", {
    count: ids.length,
  });
}

/** The label a Circuit has in a Plan, "?" when it is gone. */
const labelIn = (plan: Plan, id: string | undefined) => plan.circuits.find((c) => c.id === id)?.label ?? "?";

/** The footer: what Save changes (the text after "Save"), or undefined when it changes nothing. */
export function saveSentence(plan: Plan, draft: Draft): string | undefined {
  const preview = previewDraft(plan, draft);
  if (preview === plan) return undefined;
  const target = draftCircuitId(plan, preview, draft);
  const initial = initialPicked(plan, draft.circuitId);
  const added = [...draft.picked].filter((id) => !initial.has(id));
  const removed = [...initial].filter((id) => !draft.picked.has(id));
  const holder = (id: string) => plan.circuits.find((c) => c.deviceIds.includes(id))?.id;
  const moved = added.filter((id) => holder(id) !== undefined);
  const name = draft.name.trim();
  const parts: string[] = [];
  if (draft.circuitId === null) {
    const circuit = labelIn(preview, target ?? undefined);
    parts.push(
      draft.picked.size > 0
        ? t("circuits.edit.createsWith", { circuit, what: what(plan, [...draft.picked], draft.kind) })
        : t("circuits.edit.creates", { circuit }),
    );
  } else if (name !== "" && name !== circuitSummary(plan, draft.circuitId)?.name) {
    parts.push(t("circuits.edit.renames", { name }));
  }
  const fromLabels = [...new Set(moved.map((id) => labelIn(plan, holder(id))))];
  if (moved.length > 0)
    parts.push(
      t(draft.circuitId === null ? "circuits.edit.moves" : "circuits.edit.movesTo", {
        what: what(plan, moved, draft.kind),
        from: andList(fromLabels),
      }),
    );
  const back = removed.filter((id) => holder(id) !== undefined);
  const wentTo = (id: string) => preview.circuits.find((c) => c.deviceIds.includes(id))?.id;
  const home = new Set(back.map((id) => wentTo(id)));
  if (back.length > 0)
    parts.push(
      home.has(draft.circuitId ?? undefined)
        ? t("circuits.edit.unlocks", { what: what(plan, back, draft.kind) })
        : t("circuits.edit.takesOff", {
            what: what(plan, back, draft.kind),
            to: andList([...home].map((id) => labelIn(preview, id))),
          }),
    );
  const links = changedLinks(plan, draft).length;
  if (links > 0)
    parts.push(
      links === 1 ? t("circuits.edit.changesLinkOne") : t("circuits.edit.changesLinks", { count: links }),
    );
  return `${andList(parts)}.`;
}
