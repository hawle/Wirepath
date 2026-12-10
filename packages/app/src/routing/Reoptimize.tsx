import { RefreshIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { t } from "../messages/t.ts";
import { Tip } from "../ui/Tip.tsx";
import { gainText } from "./routeSummary.ts";
import { routingStore, useRouting } from "./routingStore.ts";

/**
 * Re-optimize beside the Route summary (PRD #172 story 53): a full re-route that keeps Waypoints
 * and boxes. When it is cheaper, its proposal is drawn over the current routes and a bar under the
 * top bar shows the gain with Accept and Discard (the top bar has no room for that much text).
 */
export function Reoptimize() {
  const on = useRouting((s) => s.routesOn);
  const result = useRouting((s) => s.result);
  const busy = useRouting((s) => s.running);
  const optimizing = useRouting((s) => s.optimizing);
  const proposal = useRouting((s) => s.proposal);
  if (!on || result === null) return null;
  return (
    <>
      <Tip text={t("reoptimize.tip")} side="bottom">
        <Button
          variant="outline"
          className="shrink-0"
          disabled={busy || optimizing || proposal !== null}
          aria-busy={optimizing || undefined}
          onClick={() => routingStore.getState().reoptimize()}
        >
          {optimizing ? (
            <Spinner data-icon="inline-start" aria-label={t("reoptimize.running")} />
          ) : (
            <HugeiconsIcon
              icon={RefreshIcon}
              strokeWidth={2}
              data-icon="inline-start"
              className="2xl:hidden"
            />
          )}
          {/* Narrow top bars show the icon only: the name stays for screen readers and the tooltip. */}
          <span className="max-2xl:sr-only">{t("reoptimize.label")}</span>
        </Button>
      </Tip>
      {proposal !== null && (
        // Hangs under the top bar (the header is its containing block), over the stage.
        <div
          role="group"
          aria-label={t("reoptimize.preview")}
          className="absolute top-full left-1/2 z-30 mt-2 flex -translate-x-1/2 items-center gap-2 rounded-lg border bg-popover px-3 py-1.5 text-xs whitespace-nowrap text-popover-foreground shadow-md"
        >
          <span data-gain="" className="text-emerald-700 dark:text-emerald-400">
            {t("reoptimize.gain", { gain: gainText(proposal.result.summary, result.summary) })}
          </span>
          {proposal.split !== null && <span data-resplit="">{t("reoptimize.resplit")}</span>}
          <Button size="xs" onClick={() => routingStore.getState().acceptProposal()}>
            {t("reoptimize.accept")}
          </Button>
          <Button size="xs" variant="outline" onClick={() => routingStore.getState().discardProposal()}>
            {t("reoptimize.discard")}
          </Button>
        </div>
      )}
    </>
  );
}
