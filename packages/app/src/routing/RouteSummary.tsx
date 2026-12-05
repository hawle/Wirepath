import { Fragment } from "react";
import { Tip } from "../ui/Tip.tsx";
import { t } from "../messages/t.ts";
import { summaryTexts } from "./routeSummary.ts";
import { useRouting } from "./routingStore.ts";

/**
 * The Route summary in the top bar while Routes is on (PRD #172 story 54): total length, Drill
 * points, Trunk share and the No route found count (hidden at 0), with the length's change since
 * the previous result this session; the full text, with every change, is in the tooltip.
 */
export function RouteSummary() {
  const on = useRouting((s) => s.routesOn);
  const result = useRouting((s) => s.result);
  const previous = useRouting((s) => s.previousSummary);
  if (!on || result === null) return null;
  const x = summaryTexts(result.summary, previous);
  const parts = [x.length, x.drills, x.trunk];
  return (
    <Tip text={x.tip} side="bottom">
      <span
        role="group"
        aria-label={t("summary.label")}
        data-route-summary=""
        className="flex h-6 min-w-0 items-center gap-2 overflow-hidden rounded-md bg-muted/60 px-2 text-xs whitespace-nowrap tabular-nums"
      >
        {parts.map((text, i) => (
          <Fragment key={i}>
            {i > 0 && <span className="text-muted-foreground">·</span>}
            <span>{text}</span>
          </Fragment>
        ))}
        {x.noRoute !== null && (
          <>
            <span className="text-muted-foreground">·</span>
            <span data-no-route="" className="text-destructive">
              {x.noRoute}
            </span>
          </>
        )}
        {x.lengthChange !== "" && (
          <span
            data-change=""
            className={
              x.lengthChange.startsWith("−")
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-amber-700 dark:text-amber-400"
            }
          >
            {x.lengthChange}
          </span>
        )}
      </span>
    </Tip>
  );
}
