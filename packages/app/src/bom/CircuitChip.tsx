/** A Circuit's code with its colour dot ("● L2"), as the BOM's piece rows and banner show it. */
export function CircuitChip({ label, color }: { label: string; color: string | undefined }) {
  return (
    <span className="inline-flex h-[18px] shrink-0 items-center gap-1 rounded-[5px] bg-muted px-1.5 text-[11px] leading-4 font-semibold text-foreground/80 tabular-nums">
      <span
        aria-hidden="true"
        className="size-1.5 rounded-full bg-muted-foreground"
        style={color === undefined ? undefined : { backgroundColor: color }}
      />
      {label}
    </span>
  );
}
