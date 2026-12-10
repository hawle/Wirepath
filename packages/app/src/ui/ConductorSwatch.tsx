import type { ConductorColour } from "@wirepath/engine";
import { cn } from "@/lib/utils";

/** What each insulation colour looks like on screen: fixed, not themed (a brown core is brown in dark mode too). */
const FILL: Record<ConductorColour, string> = {
  brown: "#8a5a2b",
  blue: "#2f6fd0",
  "green-yellow": "linear-gradient(135deg, #3aa655 0 50%, #f2d024 50% 100%)",
  black: "#1b1b1d",
  grey: "#9aa0a6",
};

/**
 * A core's colour as a small dot: striped for green-yellow, with a blue border for the marked N
 * core of a numbered cable. A hairline outline keeps a black core visible on a dark background.
 */
export function ConductorSwatch({
  colour,
  mark,
  className,
}: {
  colour: ConductorColour;
  mark?: ConductorColour | undefined;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      data-colour={colour}
      className={cn(
        "box-border inline-block size-3 shrink-0 rounded-full outline outline-1 outline-foreground/25",
        className,
      )}
      style={{
        background: FILL[colour],
        ...(mark === undefined ? {} : { border: `2.5px solid ${FILL[mark]}` }),
      }}
    />
  );
}
