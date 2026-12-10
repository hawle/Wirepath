import { useId } from "react";
import { Switch } from "@/components/ui/switch";
import { t } from "../messages/t.ts";
import { Tip } from "../ui/Tip.tsx";
import { applyOrRefuse } from "./protection.ts";

/**
 * RCD groups | RCBO per circuit (PRD #256 story 52), in the Circuits page header and Project
 * settings → Rules: on, every Circuit gets its own RCBO and the RCD groups go. One Plan edit.
 */
export function RcboSwitch({ on }: { on: boolean }) {
  const id = useId();
  return (
    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <Switch
        id={id}
        size="sm"
        checked={on}
        onCheckedChange={(next) => applyOrRefuse({ type: "setRcboPerCircuit", on: next })}
      />
      <Tip text={t("protection.rcboPerCircuitTip")}>
        <label htmlFor={id}>{t("protection.rcboPerCircuit")}</label>
      </Tip>
    </div>
  );
}
