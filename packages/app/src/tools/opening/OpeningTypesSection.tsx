import { useStore } from "zustand";
import { InspectorPanel, Muted } from "@/components/inspector";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { t } from "../../messages/t.ts";
import { useSession } from "../../session/store.ts";
import { formatLength } from "../../units/length.ts";
import { HingeSwingControls } from "./HingeSwingControls.tsx";
import { armedType, effectiveHingeSwing, openingOptions } from "./state.ts";

/** With the Opening tool armed: the catalog's Opening types to pick from, and the hinge and swing to place with. */
export function OpeningTypesSection() {
  const tool = useSession((s) => s.tool);
  const plan = useSession((s) => s.plan);
  const options = useStore(openingOptions);
  if (tool !== "opening" || plan === null) return null;
  const types = plan.catalog.openingTypes;
  const armed = armedType(plan, options.typeId);
  const unit = plan.preferences.lengthUnit;

  return (
    <InspectorPanel aria-label={t("opening.types")} title={t("opening.types")}>
      {armed === undefined ? (
        <p className="m-0 text-muted-foreground">{t("opening.noTypes")}</p>
      ) : (
        <>
          <ToggleGroup
            aria-label={t("opening.types")}
            variant="outline"
            spacing={1}
            orientation="vertical"
            className="w-full"
            value={[armed.id]}
            onValueChange={(next) => {
              // Re-clicking the armed type re-arms it, which resets hinge and swing.
              options.setType(next.find((v) => v !== armed.id) ?? armed.id);
            }}
          >
            {types.map((type) => (
              <ToggleGroupItem
                key={type.id}
                value={type.id}
                className="h-auto justify-between gap-2 py-1.5 text-left aria-pressed:border-primary"
              >
                <span>{type.name}</span>
                <Muted>
                  {t("opening.size", {
                    width: formatLength(type.widthMm, unit),
                    height: formatLength(type.heightMm, unit),
                  })}
                </Muted>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <HingeSwingControls
            {...effectiveHingeSwing(armed, options)}
            onHinge={(hinge) => options.setHinge(hinge)}
            onSwing={(swing) => options.setSwing(swing)}
          />
        </>
      )}
    </InspectorPanel>
  );
}
