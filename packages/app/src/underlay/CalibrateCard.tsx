import { mmPerPixel, checkMeasurementOffPercent, type Plan } from "@wirepath/engine";
import { useState } from "react";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { Button } from "../ui/Button.tsx";
import fields from "../ui/Field.module.css";
import { formatLength, parseLength, type LengthUnit } from "../units/length.ts";
import { applyCalibration, applyCheck, removeCheck } from "./actions.ts";
import { levelHasContent, pixelDistance, percentOff } from "./geometry.ts";
import { ImagePicker } from "./ImagePicker.tsx";
import { useUnderlay, type CalibrateTarget } from "./underlayStore.ts";
import styles from "./underlay.module.css";

/** The Calibrate card on the canvas while the Calibrate tool is armed. */
export function CalibrateCard() {
  const plan = useSession((s) => s.plan);
  const levelId = useSession((s) => s.activeLevelId);
  const setTool = useSession((s) => s.setTool);
  const pending = useUnderlay((s) => (s.pending?.levelId === levelId ? s.pending : null));
  const target = useUnderlay((s) => s.target);
  const setTarget = useUnderlay((s) => s.setTarget);
  const draft = useUnderlay((s) => s.draft);
  const [error, setError] = useState<string | null>(null);
  const underlay = plan?.underlays.find((u) => u.levelId === levelId);
  if (plan === null || levelId === null) return null;
  const unit = plan.preferences.lengthUnit;
  const calibrated = underlay !== undefined;

  return (
    <section className={styles.card} aria-label={t("calibrate.title")}>
      <h2>{t("calibrate.title")}</h2>
      {!calibrated && pending === null ? (
        <>
          <p>{t("calibrate.noImage")}</p>
          <div>
            <ImagePicker label={t("calibrate.loadImage")} onResult={setError} />
          </div>
        </>
      ) : (
        <>
          <div className={styles.edges} role="group" aria-label={t("calibrate.edge")}>
            <EdgeButton which="calibration" target={target} onPick={setTarget} />
            <EdgeButton which="check" target={target} onPick={setTarget} disabled={!calibrated} />
          </div>
          {target === "calibration" || !calibrated ? (
            <CalibrationFields
              plan={plan}
              levelId={levelId}
              unit={unit}
              calibrated={calibrated}
              edgeDrawn={draft.calibration !== null}
            />
          ) : (
            <CheckFields plan={plan} levelId={levelId} unit={unit} edgeDrawn={draft.check !== null} />
          )}
        </>
      )}
      {error !== null && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <div>
        <Button variant="link" onClick={() => setTool("select")}>
          {t("calibrate.done")}
        </Button>
      </div>
    </section>
  );
}

function EdgeButton({
  which,
  target,
  onPick,
  disabled,
}: {
  which: CalibrateTarget;
  target: CalibrateTarget;
  onPick(which: CalibrateTarget): void;
  disabled?: boolean;
}) {
  return (
    <button type="button" aria-pressed={target === which} disabled={disabled} onClick={() => onPick(which)}>
      {t(which === "calibration" ? "calibrate.edgeCalibration" : "calibrate.edgeCheck")}
    </button>
  );
}

function CalibrationFields({
  plan,
  levelId,
  unit,
  calibrated,
  edgeDrawn,
}: {
  plan: Plan;
  levelId: string;
  unit: LengthUnit;
  calibrated: boolean;
  edgeDrawn: boolean;
}) {
  const [text, setText] = useState("");
  const [asking, setAsking] = useState(false);
  const [scalePlan, setScalePlan] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const underlay = plan.underlays.find((u) => u.levelId === levelId);
  const mm = parseLength(text, unit);
  const valid = edgeDrawn && mm !== null && mm > 0;

  const run = async (scale: boolean) => {
    if (mm === null) return;
    setError(await applyCalibration(mm, scale));
    setAsking(false);
    setText("");
  };
  const submit = () => {
    if (!valid) return;
    // Recalibrating a plan that has been traced asks first what moves.
    if (calibrated && levelHasContent(plan, levelId)) setAsking(true);
    else void run(false);
  };

  if (asking) {
    return (
      <div className={styles.choice}>
        <p>{t("calibrate.recalibrateTitle")}</p>
        <fieldset className={styles.choice}>
          <label>
            <input type="radio" name="recalibrate" checked={scalePlan} onChange={() => setScalePlan(true)} />
            {t("calibrate.scalePlan")}
          </label>
          <label>
            <input
              type="radio"
              name="recalibrate"
              checked={!scalePlan}
              onChange={() => setScalePlan(false)}
            />
            {t("calibrate.keepPlan")}
          </label>
        </fieldset>
        <p className={styles.muted}>{t("calibrate.scaleNote")}</p>
        <div className={styles.row}>
          <Button variant="line" onClick={() => setAsking(false)}>
            {t("calibrate.cancel")}
          </Button>
          <Button onClick={() => void run(scalePlan)}>{t("calibrate.recalibrate")}</Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <p>
        {edgeDrawn ? t("calibrate.typeLength") : calibrated ? t("calibrate.dragAgain") : t("calibrate.drag")}
      </p>
      {calibrated && underlay !== undefined && !edgeDrawn && (
        <p className={styles.muted}>
          {t("calibrate.current", { length: formatLength(underlay.calibration.realLengthMm, unit) })}
        </p>
      )}
      <div className={fields.field}>
        <label htmlFor="calibrate-length">{t("calibrate.length")}</label>
        <input
          id="calibrate-length"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          className={fields.input}
          value={text}
          disabled={!edgeDrawn}
          aria-invalid={text !== "" && mm === null}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit();
            }
          }}
        />
      </div>
      <div>
        <Button disabled={!valid} onClick={submit}>
          {t("calibrate.apply")}
        </Button>
      </div>
      {error !== null && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </>
  );
}

function CheckFields({
  plan,
  levelId,
  unit,
  edgeDrawn,
}: {
  plan: Plan;
  levelId: string;
  unit: LengthUnit;
  edgeDrawn: boolean;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const draft = useUnderlay((s) => s.draft.check);
  const underlay = plan.underlays.find((u) => u.levelId === levelId);
  if (underlay === undefined) return null;
  const scale = mmPerPixel(underlay.calibration);
  const stored = underlay.checkMeasurement;

  // What the image reads for the edge, and how far it is from the real length.
  const edge = draft ?? (stored === undefined ? null : { a: stored.pointA, b: stored.pointB });
  const measuredMm = edge === null ? null : pixelDistance(edge.a, edge.b) * scale;
  const typed = parseLength(text, unit);
  const percent =
    draft !== null
      ? typed !== null && typed > 0 && measuredMm !== null
        ? percentOff(measuredMm, typed)
        : null
      : checkMeasurementOffPercent(underlay);
  const shown = percent === null ? null : (Math.round(percent * 10) / 10).toFixed(1);

  const apply = () => {
    if (typed === null || typed <= 0) return;
    setError(applyCheck(typed));
    setText("");
  };

  return (
    <>
      <p>{edgeDrawn || stored !== undefined ? t("calibrate.checkDragAgain") : t("calibrate.checkDrag")}</p>
      {measuredMm !== null && (
        <div className={fields.field}>
          <span>{t("calibrate.checkMeasured")}</span>
          <span>{formatLength(measuredMm, unit)}</span>
        </div>
      )}
      {draft !== null ? (
        <div className={fields.field}>
          <label htmlFor="check-length">{t("calibrate.checkReal")}</label>
          <input
            id="check-length"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            className={fields.input}
            value={text}
            aria-invalid={text !== "" && typed === null}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                apply();
              }
            }}
          />
        </div>
      ) : (
        stored !== undefined && (
          <div className={fields.field}>
            <span>{t("calibrate.checkReal")}</span>
            <span>{formatLength(stored.realLengthMm, unit)}</span>
          </div>
        )
      )}
      {shown !== null && (
        <p className={percent !== null && percent > 2 ? styles.over : styles.ok}>
          {percent !== null && percent > 2
            ? t("calibrate.checkOver", { percent: shown })
            : t("calibrate.checkFine", { percent: shown })}
        </p>
      )}
      <div className={styles.row}>
        {draft !== null && (
          <Button disabled={typed === null || typed <= 0} onClick={apply}>
            {t("calibrate.checkSet")}
          </Button>
        )}
        {draft === null && stored !== undefined && (
          <Button variant="link" onClick={() => setError(removeCheck())}>
            {t("calibrate.checkRemove")}
          </Button>
        )}
      </div>
      {error !== null && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </>
  );
}
