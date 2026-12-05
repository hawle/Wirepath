import { t } from "../messages/t.ts";
import { useRouting } from "./routingStore.ts";

/** "Routing…" in the status bar while a routing run is under way (PRD #172 story 51). */
export function RoutingStatus() {
  const running = useRouting((s) => s.running);
  const noBetter = useRouting((s) => s.noBetter);
  if (noBetter) return <span data-no-better="">{t("status.noBetter")}</span>;
  // No role="status": the status bar's other live messages own that role, and this one blinks by on every edit.
  return running ? <span data-routing-status="">{t("status.routing")}</span> : null;
}
