/** Issue the next never-reused `<type>-<n>` ID; mutates the counters. */
export function nextId(counters: Record<string, number>, type: string): string {
  const n = (counters[type] ?? 0) + 1;
  counters[type] = n;
  return `${type}-${n}`;
}

/** The `<type>-<n>` ID the counters issued last, e.g. by the edit just applied. */
export function lastIssuedId(counters: Record<string, number>, type: string): string {
  const n = counters[type];
  if (n === undefined) throw new Error(`no ${type} ID has been issued`);
  return `${type}-${n}`;
}

/**
 * Natural ID order: text parts compare as text, digit runs as numbers (level-2 before level-10).
 * Works for counter IDs and derived IDs alike; equal-looking IDs fall back to plain string order.
 */
export function compareIds(a: string, b: string): number {
  const partsA = a.match(/\d+|\D+/g) ?? [];
  const partsB = b.match(/\d+|\D+/g) ?? [];
  for (let i = 0; i < Math.min(partsA.length, partsB.length); i++) {
    const [x, y] = [partsA[i]!, partsB[i]!];
    if (x === y) continue;
    const bothNumbers = /^\d/.test(x) && /^\d/.test(y);
    if (bothNumbers && Number(x) !== Number(y)) return Number(x) - Number(y);
    if (!bothNumbers) return x < y ? -1 : 1;
  }
  if (partsA.length !== partsB.length) return partsA.length - partsB.length;
  return a < b ? -1 : a > b ? 1 : 0;
}
