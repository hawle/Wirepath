/**
 * The value typed while drawing (a length, later a thickness): digits with a decimal comma or
 * point, then an optional `mm`, `cm` or `m`, or feet and inches (`12'8"`, `9'-0"`, `3 1/2"`, `40ft`).
 * Read it with `parseLength` from units/length.ts.
 */

import { parseLength } from "../units/length.ts";

/** Ways to finish a half-typed imperial length; the key is accepted if one of them reads. */
const COMPLETIONS = ["", "'", '"', '1"', '0"', "t", "n", "ft", "in", "0in", '/2"', '1/2"', "2"];
const completable = (text: string) => COMPLETIONS.some((end) => parseLength(text + end, "mm") !== null);

/**
 * The typed text after one more key, or null when the key is not part of a typed value (so it
 * keeps its usual meaning: a unit letter with nothing typed yet is still a tool key).
 */
export function typeKey(typed: string, key: string): string | null {
  if (key.length !== 1) return null;
  const next = metricKey(typed, key);
  if (next !== null && !/['"]/.test(next)) return next;
  if (!/[0-9]/.test(typed)) return null;
  // Feet and inches: ' " - / space f t i n (and digits after a mark), while a reading is still possible.
  if (!/^[0-9.,'"\-/ ftin]$/i.test(key) || key === ".") return next ?? null;
  if (key === " " && /[ \-]$/.test(typed)) return null;
  const candidate = typed + key;
  return completable(candidate) ? candidate : null;
}

function metricKey(typed: string, key: string): string | null {
  const unit = /[a-z]*$/i.exec(typed)![0].toLowerCase();
  if (/^[0-9.,]$/.test(key)) return unit === "" ? typed + key : null;
  if (!/[0-9]/.test(typed)) return null;
  const letters = unit + key.toLowerCase();
  return ["m", "c", "mm", "cm"].includes(letters) ? typed + key : null;
}
