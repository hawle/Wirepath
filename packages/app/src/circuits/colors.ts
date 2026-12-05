import { boardOrder, type Plan } from "@wirepath/engine";

/**
 * The Circuit colours: one palette for the Circuit cards, the Circuit legend, the routes in 2D and
 * 3D and the Waypoints. Mid-tones that read on light and dark backgrounds alike, as plain hex so
 * three.js can use them too. Circuits take them in board order (L1…, S1…, D1…), round the palette.
 */
const BASE_COLORS = [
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

/** Mixes a hex colour toward white (`toward` 255) or black (0) by `amount` (0 to 1). */
function shade(hex: string, toward: 0 | 255, amount: number): string {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
    return Math.round(v + (toward - v) * amount)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

/**
 * Thirty distinct colours: the ten hues, then the same hues lighter, then darker, so a house with
 * 20 or more Circuits still tells them apart. Each step stays mid-tone enough for light and dark.
 */
export const CIRCUIT_COLORS: readonly string[] = [
  ...BASE_COLORS,
  ...BASE_COLORS.map((c) => shade(c, 255, 0.4)),
  ...BASE_COLORS.map((c) => shade(c, 0, 0.35)),
];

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
