import { cn } from "@/lib/utils";
import { segmentNo } from "./segmentText.ts";

/** A Segment's number as a small mono chip ("#12"), highlighted while its row is open or shown. */
export function SegmentChip({ number, active = false }: { number: number; active?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex h-[18px] shrink-0 items-center rounded-[5px] border px-1 font-mono text-[11px] leading-4 font-semibold tabular-nums",
        active
          ? "border-highlight bg-highlight/40 text-foreground"
          : "border-border bg-background text-foreground/80",
      )}
    >
      {segmentNo(number)}
    </span>
  );
}
