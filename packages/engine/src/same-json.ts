/** The same value as plain data (the same object, or the same JSON): to keep an unchanged object. */
export const sameJson = (a: unknown, b: unknown): boolean =>
  a === b || JSON.stringify(a) === JSON.stringify(b);
