import { mmPerPixel, checkMeasurementOffPercent, type Plan } from "@wirepath/engine";
import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { InspectorFacts, Muted } from "@/components/inspector";
import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { formatLength, parseLength, type LengthUnit } from "../units/length.ts";
import { applyCalibration, applyCheck, removeCheck } from "./actions.ts";
import { levelHasContent, pixelDistance, percentOff } from "./geometry.ts";
import { ImagePicker } from "./ImagePicker.tsx";
import { useUnderlay, type CalibrateTarget } from "./underlayStore.ts";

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
    <Card
      size="sm"
      role="region"
      aria-label={t("calibrate.title")}
      className="absolute top-3 right-3 z-10 w-72 bg-background/90 shadow-sm"
    >
      <CardHeader>
        <CardTitle>
          <h2>{t("calibrate.title")}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!calibrated && pending === null ? (
          <>
            <p>{t("calibrate.noImage")}</p>
            <div>
              <ImagePicker label={t("calibrate.loadImage")} onResult={setError} />
            </div>
          </>
        ) : (
          <>
            <ToggleGroup
              aria-label={t("calibrate.edge")}
              value={[target]}
              onValueChange={(value) => {
                const next = value[0] ?? target;
                if (next === "calibration" || next === "check") setTarget(next);
              }}
              spacing={1}
              className="w-full rounded-lg bg-muted p-0.5"
            >
              <EdgeButton which="calibration" />
              <EdgeButton which="check" disabled={!calibrated} />
            </ToggleGroup>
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
        {error !== null && <ErrorAlert message={error} />}
        <div>
          <Button variant="link" className="px-0" onClick={() => setTool("select")}>
            {t("calibrate.done")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function ErrorAlert({ message }: { message: string }) {
  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

function EdgeButton({ which, disabled }: { which: CalibrateTarget; disabled?: boolean }) {
  return (
    <ToggleGroupItem
      value={which}
      disabled={disabled}
      className="flex-1 text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground"
    >
      {t(which === "calibration" ? "calibrate.edgeCalibration" : "calibrate.edgeCheck")}
    </ToggleGroupItem>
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
      <div className="flex flex-col gap-2">
        <p>{t("calibrate.recalibrateTitle")}</p>
        <RadioGroup
          value={scalePlan ? "scale" : "keep"}
          onValueChange={(value) => setScalePlan(value === "scale")}
        >
          <Label>
            <RadioGroupItem value="scale" />
            {t("calibrate.scalePlan")}
          </Label>
          <Label>
            <RadioGroupItem value="keep" />
            {t("calibrate.keepPlan")}
          </Label>
        </RadioGroup>
        <Muted>{t("calibrate.scaleNote")}</Muted>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setAsking(false)}>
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
        <Muted className="block">
          {t("calibrate.current", { length: formatLength(underlay.calibration.realLengthMm, unit) })}
        </Muted>
      )}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="calibrate-length">{t("calibrate.length")}</Label>
        <Input
          id="calibrate-length"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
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
      {error !== null && <ErrorAlert message={error} />}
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
        <InspectorFacts>
          <dt>{t("calibrate.checkMeasured")}</dt>
          <dd>{formatLength(measuredMm, unit)}</dd>
        </InspectorFacts>
      )}
      {draft !== null ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="check-length">{t("calibrate.checkReal")}</Label>
          <Input
            id="check-length"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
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
          <InspectorFacts>
            <dt>{t("calibrate.checkReal")}</dt>
            <dd>{formatLength(stored.realLengthMm, unit)}</dd>
          </InspectorFacts>
        )
      )}
      {shown !== null && (
        <p className={cn(percent !== null && percent > 2 && "text-warning-foreground")}>
          {percent !== null && percent > 2
            ? t("calibrate.checkOver", { percent: shown })
            : t("calibrate.checkFine", { percent: shown })}
        </p>
      )}
      <div className="flex items-center gap-2">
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
      {error !== null && <ErrorAlert message={error} />}
    </>
  );
}
