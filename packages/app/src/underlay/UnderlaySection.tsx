import {
  applyEdit as engineApplyEdit,
  EditError,
  checkMeasurementOffPercent,
  mmPerPixel,
  type Plan,
} from "@wirepath/engine";
import { useRef, useState } from "react";
import { t } from "../messages/t.ts";
import { sessionStore, useSession } from "../session/store.ts";
import { Button } from "../ui/Button.tsx";
import fields from "../ui/Field.module.css";
import styles from "../workbench/Inspector.module.css";
import { alignBlocker, alignToGround, discardPending, removeImage, setAlignmentPoint } from "./actions.ts";
import { ImagePicker } from "./ImagePicker.tsx";
import { useUnderlay, underlayStore } from "./underlayStore.ts";
import local from "./underlay.module.css";

/** The Level's Underlay in the inspector: its scale and check, opacity, Move image, Calibrate, Replace and Remove. */
export function UnderlaySection() {
  const plan = useSession((s) => s.plan);
  const levelId = useSession((s) => s.activeLevelId);
  const setTool = useSession((s) => s.setTool);
  const pending = useUnderlay((s) => (s.pending?.levelId === levelId ? s.pending : null));
  const moveImage = useUnderlay((s) => s.moveImage);
  const aligning = useUnderlay((s) => s.aligning);
  const [error, setError] = useState<string | null>(null);
  const opacityBase = useRef<Plan | null>(null);

  if (plan === null || levelId === null) return null;
  const underlay = plan.underlays.find((u) => u.levelId === levelId);

  const previewOpacity = (opacity: number) => {
    const session = sessionStore.getState();
    if (opacityBase.current === null) {
      opacityBase.current = plan;
      session.beginGesture();
    }
    try {
      session.previewPlan(
        engineApplyEdit(opacityBase.current, { type: "updateUnderlay", levelId, changes: { opacity } }),
      );
    } catch (e) {
      if (!(e instanceof EditError)) throw e;
    }
  };
  const endOpacity = () => {
    if (opacityBase.current === null) return;
    opacityBase.current = null;
    sessionStore.getState().endGesture();
  };

  const header = (name: string | null) => (
    <div className={styles.head}>
      <h2>{t("underlay.title")}</h2>
      {name !== null && <span className={styles.muted}>{name}</span>}
    </div>
  );
  const problem = error !== null && (
    <p role="alert" className={local.error}>
      {error}
    </p>
  );

  if (underlay === undefined) {
    return (
      <section className={styles.panel} aria-label={t("underlay.title")}>
        {header(pending?.name ?? null)}
        {pending === null ? (
          <>
            <p className={styles.muted}>{t("underlay.none")}</p>
            <div className={styles.actions}>
              <ImagePicker label={t("underlay.load")} onResult={setError} />
            </div>
          </>
        ) : (
          <>
            <p className={styles.muted}>{t("underlay.pending")}</p>
            <div className={styles.actions}>
              <Button variant="line" onClick={() => setTool("calibrate")}>
                {t("underlay.calibrate")}
              </Button>
              <Button variant="link" onClick={discardPending}>
                {t("underlay.discard")}
              </Button>
            </div>
          </>
        )}
        {problem}
      </section>
    );
  }

  const off = checkMeasurementOffPercent(underlay);
  const blocker = alignBlocker(plan, levelId);
  const pixelsPerMetre = 1000 / mmPerPixel(underlay.calibration);
  return (
    <section className={styles.panel} aria-label={t("underlay.title")}>
      {header(underlay.file)}
      <div className={styles.stack}>
        <div className={fields.field}>
          <span>{t("underlay.scale")}</span>
          <span>{t("underlay.scaleValue", { pixels: pixelsPerMetre.toFixed(1) })}</span>
        </div>
        {off !== null && (
          <div className={fields.field}>
            <span>{t("underlay.check")}</span>
            <span className={off > 2 ? local.over : local.ok}>
              {t("underlay.checkOff", { percent: (Math.round(off * 10) / 10).toFixed(1) })}
            </span>
          </div>
        )}
        <div className={fields.field}>
          <label htmlFor="underlay-opacity">{t("underlay.opacity")}</label>
          <input
            id="underlay-opacity"
            type="range"
            min={0}
            max={100}
            step={1}
            className={local.range}
            value={Math.round(underlay.opacity * 100)}
            onChange={(e) => previewOpacity(Number(e.target.value) / 100)}
            onPointerUp={endOpacity}
            onKeyUp={endOpacity}
            onBlur={endOpacity}
          />
        </div>
        <div className={fields.field}>
          <label htmlFor="underlay-move">{t("underlay.moveImage")}</label>
          <input
            id="underlay-move"
            type="checkbox"
            checked={moveImage}
            onChange={(e) => underlayStore.getState().setMoveImage(e.target.checked)}
          />
        </div>
        {moveImage && <p className={styles.muted}>{t("underlay.moveHint")}</p>}
        <div className={fields.field}>
          <span>{t("underlay.alignment")}</span>
          <span>
            {underlay.alignmentPoint === undefined ? t("underlay.alignmentNone") : t("underlay.alignmentSet")}
          </span>
        </div>
        {aligning && <p className={styles.muted}>{t("underlay.pickAlignment")}</p>}
      </div>
      <div className={styles.actions}>
        <Button
          variant="line"
          aria-pressed={aligning}
          onClick={() => underlayStore.getState().setAligning(!aligning)}
        >
          {t("underlay.setAlignment")}
        </Button>
        {underlay.alignmentPoint !== undefined && (
          <Button variant="link" onClick={() => setError(setAlignmentPoint(null))}>
            {t("underlay.clearAlignment")}
          </Button>
        )}
        {blocker !== "ground" && (
          <Button variant="line" disabled={blocker !== null} onClick={() => setError(alignToGround())}>
            {t("underlay.align")}
          </Button>
        )}
      </div>
      {(blocker === "own" || blocker === "no-underlay") && (
        <p className={styles.muted}>{t("underlay.alignNoOwnPoint")}</p>
      )}
      {blocker === "reference" && <p className={styles.muted}>{t("underlay.alignNoGroundPoint")}</p>}
      <div className={styles.actions}>
        <Button variant="line" onClick={() => setTool("calibrate")}>
          {t("underlay.calibrate")}
        </Button>
        <ImagePicker variant="link" label={t("underlay.replace")} onResult={setError} />
        <Button variant="link" onClick={() => setError(removeImage())}>
          {t("underlay.remove")}
        </Button>
      </div>
      {problem}
    </section>
  );
}
