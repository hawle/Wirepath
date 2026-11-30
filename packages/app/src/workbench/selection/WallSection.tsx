import { outerWallFaceIds, type Plan } from "@wirepath/engine";
import { useState } from "react";
import { t } from "../../messages/t.ts";
import { useSession } from "../../session/store.ts";
import controls from "../../tools/opening/openingControls.module.css";
import fields from "../../ui/Field.module.css";
import { LengthInput } from "../../ui/LengthInput.tsx";
import { formatLength } from "../../units/length.ts";
import styles from "../Inspector.module.css";
import { useSizeEdit } from "./useSizeEdit.ts";

type Wall = Plan["walls"][number];

/** The selected Wall (a Wall band): thickness, length, height and its faces. */
export function WallSection() {
  const plan = useSession((s) => s.plan);
  const id = useSession((s) => s.selection[0]?.id);
  const wall = plan?.walls.find((w) => w.id === id);
  if (plan === null || wall === undefined) return null;
  // Keyed by the Wall, so the face kept in place starts from its default for each Wall.
  return <WallPanel key={wall.id} plan={plan} wall={wall} />;
}

/**
 * A two-face Wall's thickness is typed here: the face that stays in place (by default the inner
 * one, the face on a room's side, else the first) keeps its line and the other face is rebuilt
 * parallel to it at the typed thickness, as one undo step. An unpaired stretch shows its default
 * thickness only (it has no partner face to move).
 */
function WallPanel({ plan, wall }: { plan: Plan; wall: Wall }) {
  const { run, error } = useSizeEdit();
  const levelId = plan.wallFaces.find((f) => f.id === wall.faceIds[0])?.levelId;
  const outer = levelId === undefined ? new Set<string>() : outerWallFaceIds(plan, levelId);
  const [keep, setKeep] = useState(() => wall.faceIds.find((f) => !outer.has(f)) ?? wall.faceIds[0]);
  const unit = plan.preferences.lengthUnit;
  const span = wall.spans[0];
  const paired = wall.faceIds.length === 2;

  return (
    <section className={styles.panel} aria-labelledby="wall-section-title">
      <div className={styles.head}>
        <h2 id="wall-section-title">{t("selection.wall")}</h2>
      </div>
      {paired && (
        <div className={styles.stack}>
          <div className={fields.field}>
            <label htmlFor="wall-thickness">{t("selection.thickness")}</label>
            <LengthInput
              id="wall-thickness"
              label={t("selection.thickness")}
              valueMm={wall.thicknessMm}
              unit={unit}
              validate={(mm) => mm > 0}
              onCommit={(thicknessMm) =>
                run({ type: "setWallThickness", wallId: wall.id, keepFaceId: keep, thicknessMm })
              }
            />
          </div>
          <div className={controls.row} role="group" aria-label={t("selection.keepFace")}>
            <span className={styles.muted}>{t("selection.keepFace")}</span>
            <span className={controls.seg}>
              {wall.faceIds.map((f) => (
                <button key={f} type="button" aria-pressed={keep === f} onClick={() => setKeep(f)}>
                  {outer.has(f) ? t("selection.outer", { face: f }) : f}
                </button>
              ))}
            </span>
          </div>
          {error !== null && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
        </div>
      )}
      <dl className={styles.fields}>
        {!paired && (
          <>
            <dt>{t("selection.thickness")}</dt>
            <dd>{formatLength(wall.thicknessMm, unit)}</dd>
          </>
        )}
        <dt>{t("selection.length")}</dt>
        <dd>{formatLength(span.toMm - span.fromMm, unit)}</dd>
        <dt>{t("selection.height")}</dt>
        <dd>{formatLength(wall.heightMm, unit)}</dd>
        <dt>{t("selection.faces")}</dt>
        <dd>{wall.faceIds.join(", ")}</dd>
      </dl>
    </section>
  );
}
