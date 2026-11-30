import type { AtticArea } from "@wirepath/engine";
import { useState } from "react";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { Button } from "../ui/Button.tsx";
import fields from "../ui/Field.module.css";
import styles from "../workbench/Inspector.module.css";
import { areaM2 } from "./areaGeometry.ts";
import local from "./roof.module.css";

const KINDS: readonly AtticArea["kind"][] = ["trunk", "avoid", "keep-out"];

/**
 * The inspector of a selected Attic area: its kind (changing it keeps the ID, and drops dismissed
 * Crossings when it stops being an Avoid area), its size and its number of corners. Delete removes it.
 */
export function AtticAreaSection({ areaId }: { areaId: string }) {
  const area = useSession((s) => s.plan?.atticAreas.find((a) => a.id === areaId));
  const applyEdit = useSession((s) => s.applyEdit);
  const [error, setError] = useState<string | null>(null);
  if (area === undefined) return null;

  return (
    <section className={styles.panel} aria-label={t("area.title")}>
      <h2>{t("area.title")}</h2>
      <div className={styles.stack}>
        <div className={fields.field}>
          <label htmlFor="area-kind">{t("area.kind")}</label>
          <select
            id="area-kind"
            className={fields.input}
            value={area.kind}
            onChange={(e) =>
              setError(
                applyEdit({
                  type: "updateAtticArea",
                  areaId: area.id,
                  changes: { kind: e.target.value as AtticArea["kind"] },
                }),
              )
            }
          >
            {KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {t(`area.${kind}`)}
              </option>
            ))}
          </select>
        </div>
        <div className={fields.field}>
          <span>{t("area.size")}</span>
          <span>{t("area.sizeValue", { area: areaM2(area.polygon).toFixed(2) })}</span>
        </div>
        <div className={fields.field}>
          <span>{t("area.corners")}</span>
          <span>{area.polygon.length}</span>
        </div>
        <div className={styles.actions}>
          <Button
            variant="line"
            onClick={() => setError(applyEdit({ type: "deleteAtticArea", areaId: area.id }))}
          >
            {t("area.delete")}
          </Button>
        </div>
        {error !== null && (
          <p role="alert" className={local.error}>
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
