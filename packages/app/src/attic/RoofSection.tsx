import { floorThicknesses, type Edit, type Level } from "@wirepath/engine";
import { useState } from "react";
import { t } from "../messages/t.ts";
import { isTopLevel } from "../session/levels.ts";
import { useSession } from "../session/store.ts";
import { Button } from "../ui/Button.tsx";
import fields from "../ui/Field.module.css";
import { LengthInput } from "../ui/LengthInput.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import styles from "../workbench/Inspector.module.css";
import { useAtticView, atticView } from "./atticStore.ts";
import local from "./roof.module.css";

/** An angle in degrees from typed text: "35", "35°", "35 deg", with a comma or a point. Null when it is not a number. */
export function parseDegrees(text: string): number | null {
  const match = /^\s*(\d+(?:[.,]\d+)?)\s*(?:°|deg|degrees)?\s*$/i.exec(text);
  return match === null ? null : Number(match[1]!.replace(",", "."));
}

/**
 * The "Roof and attic" group of the top Level: gable or flat, pitch, Knee wall height, the attic
 * cable plane, the Eave faces (Pick arms the Eave face tool) and the Headroom shading with its
 * legend. Open in Attic mode, collapsed on the floor. Other Levels have no roof, so no group.
 */
export function RoofSection() {
  const plan = useSession((s) => s.plan);
  const levelId = useSession((s) => s.activeLevelId);
  const mode = useSession((s) => s.mode);
  const applyEdit = useSession((s) => s.applyEdit);
  const setMode = useSession((s) => s.setMode);
  const setTool = useSession((s) => s.setTool);
  const headroomShown = useAtticView((s) => s.headroomShown);
  const [error, setError] = useState<string | null>(null);

  const level = plan?.levels.find((l) => l.id === levelId);
  if (plan === null || level === undefined || !isTopLevel(plan, level.id)) return null;
  const unit = plan.preferences.lengthUnit;
  const roof = level.roof;
  const { atticFloorMm } = floorThicknesses(plan, level.id);

  /** Run an edit; show the engine's reason when it refuses. */
  const run = (edit: Edit) => setError(applyEdit(edit));
  const setRoof = (changes: Extract<Edit, { type: "setRoof" }>["changes"]) =>
    run({ type: "setRoof", levelId: level.id, changes });
  const updateLevel = (changes: Partial<Pick<Level, "atticCablePlaneMm">>) =>
    run({ type: "updateLevel", levelId: level.id, changes });
  const pick = () => {
    setMode("attic");
    setTool("eave");
  };

  return (
    // Re-mounted when the mode changes, so it opens in Attic mode and closes on the floor.
    <details key={mode} className={styles.panel} open={mode === "attic"} aria-label={t("roof.title")}>
      <summary className={local.summary}>
        <h2>{t("roof.title")}</h2>
      </summary>
      <div className={styles.stack}>
        {roof === undefined ? (
          <>
            <p className={styles.muted}>{t("roof.none")}</p>
            <div className={styles.actions}>
              <Button variant="line" onClick={() => setRoof({})}>
                {t("roof.add")}
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className={fields.field}>
              <label htmlFor="roof-kind">{t("roof.kind")}</label>
              <select
                id="roof-kind"
                className={fields.input}
                value={roof.kind}
                onChange={(e) => setRoof({ kind: e.target.value as "gable" | "flat" })}
              >
                <option value="gable">{t("roof.gable")}</option>
                <option value="flat">{t("roof.flat")}</option>
              </select>
            </div>
            {roof.kind === "gable" && (
              <div className={fields.field}>
                <label htmlFor="roof-pitch">{t("roof.pitch")}</label>
                <TextInput
                  id="roof-pitch"
                  label={t("roof.pitch")}
                  value={`${roof.pitchDegrees}°`}
                  onCommit={(text) => {
                    const degrees = parseDegrees(text);
                    if (degrees === null) setError(t("roof.pitchNotAngle", { value: text }));
                    else setRoof({ pitchDegrees: degrees });
                  }}
                />
              </div>
            )}
            <div className={fields.field}>
              <label htmlFor="roof-knee">{t("roof.kneeWall")}</label>
              <LengthInput
                id="roof-knee"
                label={t("roof.kneeWall")}
                valueMm={roof.kneeWallMm}
                unit={unit}
                validate={(mm) => mm >= 0}
                onCommit={(kneeWallMm) => setRoof({ kneeWallMm })}
              />
            </div>
          </>
        )}
        <div className={fields.field}>
          <label htmlFor="roof-plane">{t("roof.cablePlane")}</label>
          <LengthInput
            id="roof-plane"
            label={t("roof.cablePlane")}
            valueMm={level.atticCablePlaneMm}
            unit={unit}
            validate={(mm) => mm > 0}
            onCommit={(atticCablePlaneMm) => updateLevel({ atticCablePlaneMm })}
          />
        </div>
        {atticFloorMm !== null && (
          <div className={fields.field}>
            <label htmlFor="roof-attic-floor">{t("roof.atticFloorThickness")}</label>
            <LengthInput
              id="roof-attic-floor"
              label={t("roof.atticFloorThickness")}
              valueMm={atticFloorMm}
              unit={unit}
              onCommit={(thicknessMm) =>
                run({ type: "setAtticFloorThickness", levelId: level.id, thicknessMm })
              }
            />
          </div>
        )}
        {roof?.kind === "gable" && (
          <div className={fields.field}>
            <span>{t("roof.eaves")}</span>
            <span className={local.eaves}>
              {t("roof.eavesCount", { count: roof.eaveWallFaceIds.length })}
              <Button variant="link" onClick={pick}>
                {t("roof.pick")}
              </Button>
            </span>
          </div>
        )}
        <div className={fields.field}>
          <label htmlFor="roof-headroom">{t("roof.headroom")}</label>
          <input
            id="roof-headroom"
            type="checkbox"
            checked={headroomShown}
            onChange={(e) => atticView.getState().setHeadroomShown(e.target.checked)}
          />
        </div>
        <ul className={local.legend}>
          <li>
            <i className={local.none} />
            {t("roof.legendNone")}
          </li>
          <li>
            <i className={local.crawl} />
            {t("roof.legendCrawl")}
          </li>
          <li>
            <i className={local.walk} />
            {t("roof.legendWalk")}
          </li>
        </ul>
        {error !== null && (
          <p role="alert" className={local.error}>
            {error}
          </p>
        )}
      </div>
    </details>
  );
}
