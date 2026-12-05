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

/** Cable length for the Route summary: metres with one decimal, a whole number without ".0". */
export function formatCableMetres(mm: number): string {
  return `${(Math.round(mm / 100) / 10).toFixed(1).replace(/\.0$/, "")} m`;
}

/** A change in cable length: signed (with a true minus), metres, one decimal; "" when it rounds to none. */
export function formatCableDelta(mm: number): string {
  const tenths = Math.round(mm / 100);
  if (tenths === 0) return "";
  return `${tenths < 0 ? "−" : "+"}${formatCableMetres(Math.abs(mm))}`;
}

/**
 * A cable or run length, always in metres to one decimal ("1.9 m"): cable is bought and laid by
 * the metre, and routed lengths are approximate, whatever the project unit.
 */
export function formatCableLength(mm: number): string {
  return `${(Math.round(mm / 100) / 10).toFixed(1)} m`;
}

const NUMBER = String.raw`(?:\d+(?:[.,]\d*)?|[.,]\d+)`;
/** Inches: `8`, `3.5`, `1/2` or `3 1/2`. */
const INCHES = String.raw`(?:\d+\s+\d+/\d+|\d+/\d+|${NUMBER})`;

/** A number (comma or point as the decimal mark) with an optional `mm`, `cm` or `m`. */
const METRIC = new RegExp(String.raw`^([+-]?${NUMBER})\s*(mm|cm|m)?$`, "i");
/** Feet and inches: `40'`, `40ft`, `9'-0"`, `12'8"`, `12' 8"`, `8"`, `8in`, `5.5'`, `3 1/2"`. */
const IMPERIAL = new RegExp(
  String.raw`^([+-]?)(?:(${NUMBER})\s*(?:'|ft)(?:\s*-?\s*(${INCHES})\s*(?:"|in))?|(${INCHES})\s*(?:"|in))$`,
  "i",
);

const MM_PER_FOOT = 304.8;
const MM_PER_INCH = 25.4;

function inchesOf(text: string): number | null {
  const parts = text.trim().split(/\s+/);
  let total = 0;
  for (const part of parts) {
    const [top, bottom] = part.split("/");
    if (bottom === undefined) total += Number.parseFloat(top!.replace(",", "."));
    else if (Number(bottom) === 0) return null;
    else total += Number(top) / Number(bottom);
  }
  return total;
}

/**
 * Read a typed length. Metric: a number with an optional `mm`, `cm` or `m`, comma or point, spaces
 * allowed; a bare number is in the project unit and a typed unit wins. Imperial: feet and/or inches
 * (`40'`, `12'8"`, `9'-0"`, `3 1/2"`, `8in`), always converted to metric. The project unit stays
 * metric; imperial is only ever input. Returns whole millimetres, or null when the text is not a
 * length. Every length input and every typed-while-drawing value goes through this.
 */
export function parseLength(text: string, unit: LengthUnit): number | null {
  const trimmed = text.trim();
  const metric = METRIC.exec(trimmed);
  if (metric !== null) {
    const typed = (metric[2]?.toLowerCase() ?? unit) as LengthUnit;
    const mm = Number.parseFloat(metric[1]!.replace(",", ".")) * MM_PER_UNIT[typed];
    return Number.isFinite(mm) ? Math.round(mm) : null;
  }
  const imperial = IMPERIAL.exec(trimmed);
  if (imperial === null) return null;
  const feet = imperial[2] === undefined ? 0 : Number.parseFloat(imperial[2].replace(",", "."));
  const inchText = imperial[3] ?? imperial[4];
  const inches = inchText === undefined ? 0 : inchesOf(inchText);
  if (inches === null) return null;
  const mm = (feet * MM_PER_FOOT + inches * MM_PER_INCH) * (imperial[1] === "-" ? -1 : 1);
  return Number.isFinite(mm) ? Math.round(mm) : null;
}
