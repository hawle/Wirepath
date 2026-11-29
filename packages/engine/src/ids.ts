/** Issue the next never-reused `<type>-<n>` ID; mutates the counters. */
export function nextId(counters: Record<string, number>, type: string): string {
  const n = (counters[type] ?? 0) + 1;
  counters[type] = n;
  return `${type}-${n}`;
}

/** Natural ID order: by type, then by number (level-2 before level-10). */
export function compareIds(a: string, b: string): number {
  const [typeA = "", numA = ""] = a.split(/-(?=\d+$)/);
  const [typeB = "", numB = ""] = b.split(/-(?=\d+$)/);
  if (typeA !== typeB) return typeA < typeB ? -1 : 1;
  return Number(numA) - Number(numB);
}
