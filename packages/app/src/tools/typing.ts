/**
 * The value typed while drawing (a length, later a thickness): digits with a decimal comma or
 * point, then an optional `mm`, `cm` or `m`. Read it with `parseLength` from units/length.ts.
 */

/**
 * The typed text after one more key, or null when the key is not part of a typed value (so it
 * keeps its usual meaning: a unit letter with nothing typed yet is still a tool key).
 */
export function typeKey(typed: string, key: string): string | null {
  if (key.length !== 1) return null;
  const unit = /[a-z]*$/i.exec(typed)![0].toLowerCase();
  if (/^[0-9.,]$/.test(key)) return unit === "" ? typed + key : null;
  if (!/[0-9]/.test(typed)) return null;
  const next = unit + key.toLowerCase();
  return ["m", "c", "mm", "cm"].includes(next) ? typed + key : null;
}
