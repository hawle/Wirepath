import type { Edit, Plan } from "@wirepath/engine";
import { t } from "../../messages/t.ts";
import type { SelectionItem } from "../../session/selection.ts";
import { useSession } from "../../session/store.ts";
import { Button } from "../../ui/Button.tsx";
import fields from "../../ui/Field.module.css";
import { LengthInput } from "../../ui/LengthInput.tsx";
import { formatLength } from "../../units/length.ts";
import styles from "../../workbench/Inspector.module.css";
import { HingeSwingControls } from "./HingeSwingControls.tsx";
import controls from "./openingControls.module.css";
import { type Hinge, type Swing } from "./state.ts";

type Opening = Plan["openings"][number];
type Changes = Extract<Edit, { type: "updateOpening" }>["changes"];

/** Whether a selection is Openings only (the inspector then shows this section). */
export const isOpeningSelection = (selection: readonly SelectionItem[]): boolean =>
  selection.length > 0 && selection.every((item) => item.kind === "opening");

/**
 * The selected Openings: width, height and sill (catalog values in grey, an override marked with a
 * dot and a Reset), hinge and swing, and the face. With several of one type selected, a change
 * applies to all of them as one undo step.
 */
export function OpeningSection() {
  const plan = useSession((s) => s.plan);
  const selection = useSession((s) => s.selection);
  const applyEdit = useSession((s) => s.applyEdit);
  if (plan === null) return null;

  const selected = selection.flatMap((item) => plan.openings.filter((o) => o.id === item.id));
  const first = selected[0];
  if (first === undefined) return null;
  const type = plan.catalog.openingTypes.find((x) => x.id === first.type);
  const sameType = selected.every((o) => o.type === first.type);
  const unit = plan.preferences.lengthUnit;

  const update = (changes: Changes) => {
    const edits: Edit[] = selected.map((o) => ({ type: "updateOpening", openingId: o.id, changes }));
    applyEdit(edits.length === 1 ? edits[0]! : { type: "batch", edits });
  };

  const valueField = (key: "widthMm" | "heightMm" | "sillMm", label: string, id: string) => {
    const own = type?.[key];
    const overridden = own !== undefined && selected.some((o) => o[key] !== own);
    return (
      <>
        <div className={fields.field}>
          <label htmlFor={id}>{label}</label>
          <LengthInput
            id={id}
            label={label}
            valueMm={first[key]}
            unit={unit}
            validate={(mm) => (key === "sillMm" ? mm >= 0 : mm > 0)}
            onCommit={(mm) => update({ [key]: mm })}
          />
        </div>
        {own !== undefined && (
          <div className={fields.field}>
            <span />
            <span className={styles.muted}>
              {overridden ? (
                <>
                  <span className={controls.dot} aria-hidden="true">
                    ●
                  </span>{" "}
                  {t("opening.overridden", { value: formatLength(own, unit) })}{" "}
                  <Button variant="link" onClick={() => update({ [key]: own })}>
                    {t("opening.reset")}
                  </Button>
                </>
              ) : (
                t("opening.fromCatalog")
              )}
            </span>
          </div>
        )}
      </>
    );
  };

  return (
    <section className={styles.panel} aria-label={t("tool.opening")}>
      <div className={styles.head}>
        <h2>
          {selected.length > 1 ? t("opening.count", { count: selected.length }) : (type?.name ?? first.type)}
        </h2>
        <span className={styles.muted}>{t(`opening.kind.${first.kind}`)}</span>
      </div>
      {!sameType ? (
        <p className={styles.muted}>{t("opening.mixedTypes")}</p>
      ) : (
        <div className={styles.stack}>
          {valueField("widthMm", t("opening.width"), "opening-width")}
          {valueField("heightMm", t("opening.height"), "opening-height")}
          {valueField("sillMm", t("opening.sill"), "opening-sill")}
          <HingeSwingControls
            hinge={first.hinge}
            swing={hingedSwing(first)}
            onHinge={(hinge: Hinge) => update({ hinge })}
            onSwing={(swing: Swing) => update({ swing })}
          />
          {selected.length === 1 && (
            <div className={fields.field}>
              <span className={styles.muted}>{t("opening.onFace")}</span>
              <span>{first.wallFaceId}</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

const hingedSwing = (o: Opening): Swing => (o.hinge === "none" ? "face" : o.swing);
