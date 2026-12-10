import { boardProtection, rcdRules, type MeterId, type Plan } from "@wirepath/engine";
import { createStore, useStore } from "zustand";
import { t } from "../messages/t.ts";
import type { BoardTarget } from "./boardDrop.ts";
import type { CircuitCard, CircuitCards } from "./cards.ts";
import { formatRcdSpec, meterName } from "./protection.ts";

/*
 * The sections of Circuit cards on the Circuits page (PRD #256 story 36): **Group by Board | Kind**.
 * Board (the default) follows the board: per Meter, RCD 1, RCD 2 … then RCBO and No RCD when used;
 * a card's header drags onto an RCD, the RCBO group or the Meter (`target`). Kind is Lights /
 * Sockets / Appliances, in board order, and no group is a drop target (a Circuit's kind is its
 * devices'). The page renders whatever groups this returns.
 */

export type Grouping = "board" | "kind";

/** The Circuits page's grouping. Session only; kept while the tab is left and opened again. */
export interface GroupingState {
  readonly grouping: Grouping;
  setGrouping(grouping: Grouping): void;
}

export const groupingStore = createStore<GroupingState>()((set) => ({
  grouping: "board",
  setGrouping: (grouping) => set({ grouping }),
}));

export const useGrouping = (): Grouping => useStore(groupingStore, (s) => s.grouping);

export interface CardGroup {
  readonly key: string;
  readonly title: string;
  /** A quiet note beside the title: "40 A 4P · 30 mA type A · 5 / 6". */
  readonly meta?: string;
  /** Board grouping: the Meter it is on. */
  readonly meterId?: MeterId;
  /** No RCD: shown in red. */
  readonly tone?: "safety";
  /** Where a card's header can be dropped (Board grouping only). */
  readonly target?: BoardTarget;
  readonly cards: readonly CircuitCard[];
}

type Kinds = Pick<CircuitCards, "lights" | "sockets" | "appliances">;

export function circuitKindGroups(cards: Kinds): CardGroup[] {
  return [
    { key: "lights", title: t("circuits.lights"), cards: cards.lights },
    { key: "sockets", title: t("circuits.sockets"), cards: cards.sockets },
    { key: "appliances", title: t("circuits.appliances"), cards: cards.appliances },
  ];
}

/**
 * Board grouping: per Meter (its name before the group's on a Meter other than the main one), its
 * RCDs, then RCBO and No RCD when used. `cards` are those to show (a search keeps only some).
 */
export function boardGroups(plan: Plan, cards: Kinds): CardGroup[] {
  const byId = new Map(
    [...cards.lights, ...cards.sockets, ...cards.appliances].map((c) => [c.circuit.id, c]),
  );
  const pick = (ids: readonly string[]) => ids.flatMap((id) => byId.get(id) ?? []);
  const { maxCircuits } = rcdRules(plan);
  return boardProtection(plan).flatMap((board) => {
    const meterId = board.meter.id;
    const title = (group: string) =>
      meterId === "main" ? group : t("protection.meterGroupTitle", { meter: meterName(meterId), group });
    const groups: CardGroup[] = board.rcds.map((r) => ({
      key: `${meterId}:${r.group.id}`,
      title: title(r.group.name),
      meta: t("protection.rcdMeta", {
        spec: formatRcdSpec(r.group.ratingA, r.poles),
        count: r.circuitIds.length,
        max: maxCircuits,
      }),
      meterId,
      target: { kind: "rcd", groupId: r.group.id },
      cards: pick(r.circuitIds),
    }));
    if (board.rcbo.length > 0)
      groups.push({
        key: `${meterId}:rcbo`,
        title: title(t("protection.rcbo")),
        meta: t("protection.rcboMeta"),
        meterId,
        target: { kind: "rcbo", meterId },
        cards: pick(board.rcbo),
      });
    if (board.noRcd.length > 0)
      groups.push({
        key: `${meterId}:none`,
        title: title(t("protection.noRcd")),
        meta: t("protection.noRcdMeta"),
        meterId,
        tone: "safety",
        cards: pick(board.noRcd),
      });
    return groups;
  });
}

export function cardGroups(plan: Plan, grouping: Grouping, cards: Kinds): CardGroup[] {
  return grouping === "board" ? boardGroups(plan, cards) : circuitKindGroups(cards);
}
