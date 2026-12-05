import { Route01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Toggle } from "@/components/ui/toggle";
import { t } from "../messages/t.ts";
import { Tip } from "../ui/Tip.tsx";
import { routingStore, useRouting } from "./routingStore.ts";

/** Routes in the bottom drawer's peek: shows or hides the Routes layer, independent of Roof. */
export function RoutesToggle() {
  const on = useRouting((s) => s.routesOn);
  return (
    <Tip text={t("routes.toggleTitle")}>
      <Toggle
        variant="outline"
        pressed={on}
        onPressedChange={(pressed) => routingStore.getState().setRoutesOn(pressed)}
      >
        <HugeiconsIcon icon={Route01Icon} strokeWidth={2} />
        {t("routes.toggle")}
      </Toggle>
    </Tip>
  );
}
