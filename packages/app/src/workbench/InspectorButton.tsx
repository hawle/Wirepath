import { Button } from "@/components/ui/button";
import { t } from "../messages/t.ts";
import { Tip } from "../ui/Tip.tsx";
import { layoutStore } from "./layoutStore.ts";

/** Opens the Inspector with nothing selected, which shows the idle sections (Level, Underlay, Roof). */
export function InspectorButton() {
  return (
    <Tip text={t("inspector.open")} side="bottom">
      <Button
        variant="outline"
        className="shrink-0"
        onClick={() => layoutStore.getState().setInspectorOpen(true)}
      >
        {t("inspector.label")}
      </Button>
    </Tip>
  );
}
