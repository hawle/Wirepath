import type { Conductor } from "@wirepath/engine";
import { t } from "../messages/t.ts";

/** A Conductor's role as the UI names it: "L", "Traveler", "Spare core". */
export const roleText = (c: Conductor): string =>
  c.role === undefined ? t("conductor.spare") : t(`cableRole.${c.role}`);

/** How to find the core: "brown", "green-yellow", "black 2", "black 1 · blue mark". */
export function colourText(c: Conductor): string {
  const name = t(`colour.${c.colour}`);
  if (c.number === undefined) return name;
  const numbered = t("conductor.numbered", { colour: name, number: c.number });
  return c.mark === undefined
    ? numbered
    : `${numbered} · ${t("conductor.mark", { colour: t(`colour.${c.mark}`) })}`;
}
