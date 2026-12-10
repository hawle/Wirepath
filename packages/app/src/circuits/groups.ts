import type { MessageKey } from "../messages/t.ts";
import type { CircuitCard, CircuitCards } from "./cards.ts";

/*
 * The sections of Circuit cards on the Circuits page (PRD #256 story 36). Kind only for now:
 * Lights / Sockets / Appliances, in board order, none of them a drop target (a Circuit's kind is
 * its devices'). #270 adds Group by Board (Meter → RCD 1, RCD 2 …, RCBO, No RCD), whose groups
 * carry a drop target for a card's header; the page renders whatever groups this returns.
 */

export type Grouping = "kind";

export interface CardGroup {
  readonly key: string;
  readonly title: MessageKey;
  readonly cards: readonly CircuitCard[];
}

export function cardGroups(cards: Pick<CircuitCards, "lights" | "sockets" | "appliances">): CardGroup[] {
  return [
    { key: "lights", title: "circuits.lights", cards: cards.lights },
    { key: "sockets", title: "circuits.sockets", cards: cards.sockets },
    { key: "appliances", title: "circuits.appliances", cards: cards.appliances },
  ];
}
