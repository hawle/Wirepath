import { boardOrder, type Plan } from "@wirepath/engine";

/**
 * The Circuit colours: one palette for the Circuit cards, the Circuit legend, the routes in 2D and
 * 3D and the Waypoints. Mid-tones that read on light and dark backgrounds alike, as plain hex so
 * three.js can use them too. Circuits take them in board order (L1…, S1…, D1…), round the palette.
 */
export const CIRCUIT_COLORS = [
  "#e5484d",
  "#3e63dd",
  "#30a46c",
  "#f76b15",
  "#8e4ec6",
  "#12a594",
  "#d6409f",
  "#ad7f58",
  "#0090ff",
  "#a18072",
] as const;

const cache = new WeakMap<Plan, ReadonlyMap<string, string>>();

/** Each Circuit's colour, by Circuit id. The same Plan value gives the same map. */
export function circuitColors(plan: Plan): ReadonlyMap<string, string> {
  let colors = cache.get(plan);
  if (colors === undefined) {
    colors = new Map(boardOrder(plan).map((c, i) => [c.id, CIRCUIT_COLORS[i % CIRCUIT_COLORS.length]!]));
    cache.set(plan, colors);
  }
  return colors;
}
