import { useStore } from "zustand";
import { t } from "../../messages/t.ts";
import { useSession } from "../../session/store.ts";
import { formatLength } from "../../units/length.ts";
import styles from "../../workbench/Inspector.module.css";
import { HingeSwingControls } from "./HingeSwingControls.tsx";
import controls from "./openingControls.module.css";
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
    <section className={styles.panel} aria-label={t("opening.types")}>
      <div className={styles.head}>
        <h2>{t("opening.types")}</h2>
      </div>
      {armed === undefined ? (
        <p className={styles.muted}>{t("opening.noTypes")}</p>
      ) : (
        <>
          <ul className={controls.chips}>
            {types.map((type) => (
              <li key={type.id}>
                <button
                  type="button"
                  className={controls.chip}
                  aria-pressed={type.id === armed.id}
                  onClick={() => options.setType(type.id)}
                >
                  <span>{type.name}</span>
                  <span className={styles.muted}>
                    {t("opening.size", {
                      width: formatLength(type.widthMm, unit),
                      height: formatLength(type.heightMm, unit),
                    })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <HingeSwingControls
            {...effectiveHingeSwing(armed, options)}
            onHinge={(hinge) => options.setHinge(hinge)}
            onSwing={(swing) => options.setSwing(swing)}
          />
        </>
      )}
    </section>
  );
}
