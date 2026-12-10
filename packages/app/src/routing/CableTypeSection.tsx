import { cableCores } from "@wirepath/engine";
import { LockIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useId } from "react";
import { Muted } from "@/components/inspector";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { Tip } from "../ui/Tip.tsx";

/**
 * A picked cable's type (#260, PRD #256 story 6): a select of the Sheathed types of its
 * Cross-section that carry its roles, fewest cores first. Picking one Locks it (closed padlock,
 * Unlock gives the cable back to the proposal). Below, the roles its cores carry and its Spare
 * cores, or how many cores a type picked by hand lacks.
 */
export function CableTypeSection({ cableId }: { cableId: string }) {
  const plan = useSession((s) => s.plan);
  const applyEdit = useSession((s) => s.applyEdit);
  const id = useId();
  const cable = plan?.cables.find((c) => c.id === cableId);
  const cores = plan === null ? undefined : cableCores(plan).get(cableId);
  if (plan === null || cable === undefined || cores === undefined) return null;
  const typeName = (typeId: string) => plan.catalog.cableTypes.find((x) => x.id === typeId)?.name ?? typeId;
  const choices = cores.fittingTypeIds.includes(cable.type)
    ? cores.fittingTypeIds
    : [cable.type, ...cores.fittingTypeIds];
  const roles = cores.cores.map((c) => c.role).join(" · ");
  return (
    <div data-cable-type={cableId} className="flex flex-col gap-1 pb-1 pl-6 text-xs">
      <div className="flex items-center gap-1.5">
        <label htmlFor={id} className="sr-only">
          {t("cableType.label")}
        </label>
        <NativeSelect
          id={id}
          size="sm"
          className="min-w-0 flex-1"
          value={cable.type}
          onChange={(e) => applyEdit({ type: "setCableType", cableId, typeId: e.target.value })}
        >
          {choices.map((typeId) => (
            <NativeSelectOption key={typeId} value={typeId}>
              {typeName(typeId)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {cable.locked && (
          <Tip text={t("cableType.lockedTip")}>
            <Button
              variant="ghost"
              size="xs"
              className="h-6 gap-1 px-1.5"
              aria-label={t("cableType.unlock")}
              onClick={() => applyEdit({ type: "unlockCable", cableId })}
            >
              <HugeiconsIcon icon={LockIcon} className="size-3" />
              {t("cableType.unlockShort")}
            </Button>
          </Tip>
        )}
      </div>
      {cores.missingCores > 0 ? (
        <span className="text-destructive">
          {t("cableType.tooFew", {
            cores: cores.cores.length,
            typeCores: cores.cores.length - cores.missingCores,
          })}
        </span>
      ) : (
        <Muted className="text-xs">
          {cores.spareCores === 0
            ? roles
            : t(cores.spareCores === 1 ? "cableType.rolesSpare" : "cableType.rolesSpares", {
                roles,
                count: cores.spareCores,
              })}
        </Muted>
      )}
    </div>
  );
}
