import { t } from "../messages/t.ts";

/** A load as the Circuits page shows it: watts under 1 kW, else kW with one decimal. */
export function formatLoad(w: number): string {
  return w < 1000
    ? t("units.watts", { value: Math.round(w) })
    : t("units.kilowatts", { value: (w / 1000).toFixed(1) });
}

/** A Circuit's routed length on its card: whole metres. */
export function formatCardMetres(mm: number): string {
  return t("units.metres", { value: Math.round(mm / 1000) });
}

/** The current an assessed load draws on each of its phases. */
export function formatAmps(w: number, voltageV: number, phases: number): string {
  return t("units.amps", { value: (w / (voltageV * phases)).toFixed(1) });
}

/** A percentage with the digits it needs, at most two: "3.06", "5", "0.5". */
export function formatPercent(percent: number): string {
  return String(Math.round(percent * 100) / 100);
}
