import { floorThicknesses, type Level } from "@wirepath/engine";
import { useState } from "react";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { Button } from "../ui/Button.tsx";
import fields from "../ui/Field.module.css";
import { LengthInput } from "../ui/LengthInput.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import styles from "./Inspector.module.css";

/** The active Level: name, elevation and ceiling height, and removing it. */
export function LevelSection() {
  const plan = useSession((s) => s.plan);
  const levelId = useSession((s) => s.activeLevelId);
  const applyEdit = useSession((s) => s.applyEdit);
  const [confirmingFor, setConfirmingFor] = useState<string | null>(null);

  const level = plan?.levels.find((l) => l.id === levelId);
  if (plan === null || level === undefined) return null;
  const unit = plan.preferences.lengthUnit;
  const { floorMm } = floorThicknesses(plan, level.id);
  const update = (changes: Partial<Pick<Level, "name" | "elevationMm" | "ceilingHeightMm">>) =>
    applyEdit({ type: "updateLevel", levelId: level.id, changes });

  return (
    <section className={styles.panel} aria-label={t("inspector.level")}>
      <div className={styles.head}>
        <h2>{level.name}</h2>
        <span className={styles.muted}>{t("inspector.level")}</span>
      </div>
      <div className={styles.stack}>
        <div className={fields.field}>
          <label htmlFor="level-name">{t("inspector.name")}</label>
          <TextInput
            id="level-name"
            label={t("inspector.name")}
            value={level.name}
            onCommit={(name) => update({ name })}
          />
        </div>
        <div className={fields.field}>
          <label htmlFor="level-elevation">{t("inspector.elevation")}</label>
          <LengthInput
            id="level-elevation"
            label={t("inspector.elevation")}
            valueMm={level.elevationMm}
            unit={unit}
            onCommit={(elevationMm) => update({ elevationMm })}
          />
        </div>
        <div className={fields.field}>
          <label htmlFor="level-ceiling">{t("inspector.ceilingHeight")}</label>
          <LengthInput
            id="level-ceiling"
            label={t("inspector.ceilingHeight")}
            valueMm={level.ceilingHeightMm}
            unit={unit}
            validate={(mm) => mm > 0}
            onCommit={(ceilingHeightMm) => update({ ceilingHeightMm })}
          />
        </div>
        {floorMm !== null && (
          <div className={fields.field}>
            <label htmlFor="level-floor-thickness">{t("inspector.floorThickness")}</label>
            <LengthInput
              id="level-floor-thickness"
              label={t("inspector.floorThickness")}
              valueMm={floorMm}
              unit={unit}
              onCommit={(thicknessMm) =>
                applyEdit({ type: "setFloorThickness", levelId: level.id, thicknessMm })
              }
            />
          </div>
        )}
      </div>
      {confirmingFor === level.id ? (
        <div className={styles.stack}>
          <p className={styles.muted}>{t("inspector.removeLevelWarning", { level: level.name })}</p>
          <div className={styles.actions}>
            <Button
              variant="line"
              onClick={() => {
                setConfirmingFor(null);
                applyEdit({ type: "removeLevel", levelId: level.id });
              }}
            >
              {t("inspector.removeLevelConfirm")}
            </Button>
            <Button variant="link" onClick={() => setConfirmingFor(null)}>
              {t("inspector.removeLevelKeep")}
            </Button>
          </div>
        </div>
      ) : (
        <div className={styles.actions}>
          <Button variant="link" disabled={plan.levels.length < 2} onClick={() => setConfirmingFor(level.id)}>
            {t("inspector.removeLevel")}
          </Button>
        </div>
      )}
    </section>
  );
}
