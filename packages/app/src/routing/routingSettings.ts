/** A cost factor is stored in whole percent (40) and shown as a multiplier (×0.4). */
export function formatFactor(percent: number): string {
  return `×${Number((percent / 100).toFixed(2))}`;
}

/**
 * Read a typed factor: `×0.4`, `x0.4`, `0.4` or `0,4`. Returns whole percent, or null when the
 * text is not a positive multiplier with at most two decimals (the stored percent is an integer).
 */
export function parseFactor(text: string): number | null {
  const match = /^[×x*]?\s*(\d+(?:[.,]\d{0,2})?|[.,]\d{1,2})$/i.exec(text.trim());
  if (match === null) return null;
  const percent = Math.round(Number.parseFloat(match[1]!.replace(",", ".")) * 100);
  return percent > 0 ? percent : null;
}
