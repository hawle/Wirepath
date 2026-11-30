/** The project's length unit (mm, cm or m). Lengths are stored in integer millimetres. */
export type LengthUnit = "mm" | "cm" | "m";

export const LENGTH_UNITS: readonly LengthUnit[] = ["mm", "cm", "m"];

const MM_PER_UNIT: Record<LengthUnit, number> = { mm: 1, cm: 10, m: 1000 };

/**
 * A length for display in the project unit. Areas stay in m² and are not formatted here. Metres
 * show whole centimetres, and a third decimal only when that would hide millimetres.
 */
export function formatLength(mm: number, unit: LengthUnit): string {
  const whole = Math.round(mm);
  switch (unit) {
    case "mm":
      return `${whole} mm`;
    case "cm":
      return `${(whole / 10).toFixed(1).replace(/\.0$/, "")} cm`;
    case "m":
      return `${(whole / 1000).toFixed(whole % 10 === 0 ? 2 : 3)} m`;
  }
}

/** A number (comma or point as the decimal mark) with an optional `mm`, `cm` or `m`. */
const LENGTH = /^([+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+))\s*(mm|cm|m)?$/i;

/**
 * Read a typed length: a number with an optional `mm`, `cm` or `m`, comma or point, spaces
 * allowed. A bare number is in the project unit; a typed unit wins. Returns whole millimetres, or
 * null when the text is not a length. Every length input and every typed-while-drawing value
 * goes through this.
 */
export function parseLength(text: string, unit: LengthUnit): number | null {
  const match = LENGTH.exec(text.trim());
  if (match === null) return null;
  const typed = (match[2]?.toLowerCase() ?? unit) as LengthUnit;
  const mm = Number.parseFloat(match[1]!.replace(",", ".")) * MM_PER_UNIT[typed];
  return Number.isFinite(mm) ? Math.round(mm) : null;
}
