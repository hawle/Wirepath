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
  if (a === b) return 0;
  // Part by part, scanned in place: sorting IDs is on every derived path, so no regex per call.
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const numberA = isDigit(a, i);
    const numberB = isDigit(b, j);
    const endA = partEnd(a, i, numberA);
    const endB = partEnd(b, j, numberB);
    const x = a.slice(i, endA);
    const y = b.slice(j, endB);
    if (x !== y) {
      if (!(numberA && numberB)) return x < y ? -1 : 1;
      if (Number(x) !== Number(y)) return Number(x) - Number(y);
    }
    i = endA;
    j = endB;
  }
  // The one with parts left over comes after.
  if (i < a.length) return 1;
  if (j < b.length) return -1;
  return a < b ? -1 : a > b ? 1 : 0;
}

const isDigit = (s: string, i: number) => {
  const c = s.charCodeAt(i);
  return c >= 48 && c <= 57;
};

/** Where the digit run (or the run of non-digits) starting at `i` ends. */
function partEnd(s: string, i: number, digits: boolean): number {
  let end = i + 1;
  while (end < s.length && isDigit(s, end) === digits) end++;
  return end;
}
