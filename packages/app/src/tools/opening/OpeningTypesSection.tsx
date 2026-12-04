import { useStore } from "zustand";
import { InspectorPanel, InspectorPicker, InspectorPickerItem } from "@/components/inspector";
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
          <InspectorPicker
            label={t("opening.types")}
            value={armed.id}
            // Re-picking the armed type re-arms it, which resets hinge and swing.
            onPick={(id) => options.setType(id)}
          >
            {types.map((type) => (
              <InspectorPickerItem
                key={type.id}
                value={type.id}
                meta={t("opening.size", {
                  width: formatLength(type.widthMm, unit),
                  height: formatLength(type.heightMm, unit),
                })}
              >
                {type.name}
              </InspectorPickerItem>
            ))}
          </InspectorPicker>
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
