/** The project's length unit (mm, cm or m). Lengths are stored in integer millimetres. */
export type LengthUnit = "mm" | "cm" | "m";

/** A length for display in the project unit. Areas stay in m² and are not formatted here. */
export function formatLength(mm: number, unit: LengthUnit): string {
  switch (unit) {
    case "mm":
      return `${Math.round(mm)} mm`;
    case "cm":
      return `${(Math.round(mm) / 10).toFixed(1).replace(/\.0$/, "")} cm`;
    case "m":
      return `${(mm / 1000).toFixed(2)} m`;
  }
}
