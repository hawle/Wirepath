/** A load as the Circuits page shows it: watts under 1 kW, else kW with one decimal. */
export function formatLoad(w: number): string {
  return w < 1000 ? `${Math.round(w)} W` : `${(w / 1000).toFixed(1)} kW`;
}

/** A Circuit's routed length on its card: whole metres. */
export function formatCardMetres(mm: number): string {
  return `${Math.round(mm / 1000)} m`;
}

/** The current an assessed load draws on each of its phases. */
export function formatAmps(w: number, voltageV: number, phases: number): string {
  return `${(w / (voltageV * phases)).toFixed(1)} A`;
}

/** A percentage with the digits it needs, at most two: "3.06", "5", "0.5". */
export function formatPercent(percent: number): string {
  return String(Math.round(percent * 100) / 100);
}
