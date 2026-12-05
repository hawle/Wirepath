import {
  applyEdit as engineApplyEdit,
  EditError,
  checkMeasurementOffPercent,
  mmPerPixel,
  type Plan,
} from "@wirepath/engine";
import { useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Slider } from "@/components/ui/slider";
import { InspectorFacts, InspectorPanel, InspectorRow, Muted } from "@/components/inspector";
import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import { sessionStore, useSession } from "../session/store.ts";
import { usePlanApartFromRoutes } from "../routing/sameUnlessRoutes.ts";
import { alignBlocker, alignToGround, discardPending, removeImage, setAlignmentPoint } from "./actions.ts";
import { ImagePicker } from "./ImagePicker.tsx";
import { useUnderlay, underlayStore } from "./underlayStore.ts";

/** The Level's Underlay in the inspector: its scale and check, opacity, Move image, Calibrate, Replace and Remove. */
export function UnderlaySection() {
  const plan = usePlanApartFromRoutes();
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

  const title = (name: string | null) => (
    <>
      {t("underlay.title")}
      {name !== null && <Muted className="ml-2 font-normal">{name}</Muted>}
    </>
  );
  const problem = error !== null && (
    <Alert variant="destructive">
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );
  const actions = "flex flex-wrap items-center gap-2";

  if (underlay === undefined) {
    return (
      <InspectorPanel title={title(pending?.name ?? null)} aria-label={t("underlay.title")}>
        {pending === null ? (
          <>
            <Muted>{t("underlay.none")}</Muted>
            <div className={actions}>
              <ImagePicker label={t("underlay.load")} onResult={setError} />
            </div>
          </>
        ) : (
          <>
            <Muted>{t("underlay.pending")}</Muted>
            <div className={actions}>
              <Button variant="outline" onClick={() => setTool("calibrate")}>
                {t("underlay.calibrate")}
              </Button>
              <Button variant="link" onClick={discardPending}>
                {t("underlay.discard")}
              </Button>
            </div>
          </>
        )}
        {problem}
      </InspectorPanel>
    );
  }

  const off = checkMeasurementOffPercent(underlay);
  const blocker = alignBlocker(plan, levelId);
  const pixelsPerMetre = 1000 / mmPerPixel(underlay.calibration);
  return (
    <InspectorPanel title={title(underlay.file)} aria-label={t("underlay.title")}>
      <InspectorFacts>
        <dt>{t("underlay.scale")}</dt>
        <dd>{t("underlay.scaleValue", { pixels: pixelsPerMetre.toFixed(1) })}</dd>
        {off !== null && (
          <>
            <dt>{t("underlay.check")}</dt>
            <dd className={cn(off > 2 && "text-warning-foreground")}>
              {t("underlay.checkOff", { percent: (Math.round(off * 10) / 10).toFixed(1) })}
            </dd>
          </>
        )}
        <dt>{t("underlay.alignment")}</dt>
        <dd>
          {underlay.alignmentPoint === undefined ? t("underlay.alignmentNone") : t("underlay.alignmentSet")}
        </dd>
      </InspectorFacts>
      <InspectorRow label={t("underlay.opacity")} htmlFor="underlay-opacity">
        <Slider
          id="underlay-opacity"
          aria-label={t("underlay.opacity")}
          min={0}
          max={100}
          step={1}
          value={[Math.round(underlay.opacity * 100)]}
          onValueChange={(v) => previewOpacity((Array.isArray(v) ? v[0]! : v) / 100)}
          onPointerUp={endOpacity}
          onKeyUp={endOpacity}
          onBlur={endOpacity}
        />
      </InspectorRow>
      <InspectorRow label={t("underlay.moveImage")} htmlFor="underlay-move">
        <Checkbox
          id="underlay-move"
          checked={moveImage}
          onCheckedChange={(checked) => underlayStore.getState().setMoveImage(checked)}
        />
      </InspectorRow>
      {moveImage && <Muted>{t("underlay.moveHint")}</Muted>}
      {aligning && <Muted>{t("underlay.pickAlignment")}</Muted>}
      <div className={actions}>
        <Button
          variant="outline"
          aria-pressed={aligning}
          className="aria-pressed:bg-muted"
          onClick={() => underlayStore.getState().setAligning(!aligning)}
        >
          {t("underlay.setAlignment")}
        </Button>
        {underlay.alignmentPoint !== undefined && (
          <Button variant="outline" onClick={() => setError(setAlignmentPoint(null))}>
            {t("underlay.clearAlignment")}
          </Button>
        )}
        {blocker !== "ground" && (
          <Button variant="outline" disabled={blocker !== null} onClick={() => setError(alignToGround())}>
            {t("underlay.align")}
          </Button>
        )}
      </div>
      {(blocker === "own" || blocker === "no-underlay") && <Muted>{t("underlay.alignNoOwnPoint")}</Muted>}
      {blocker === "reference" && <Muted>{t("underlay.alignNoGroundPoint")}</Muted>}
      <div className={actions}>
        <Button variant="outline" onClick={() => setTool("calibrate")}>
          {t("underlay.calibrate")}
        </Button>
        <ImagePicker variant="outline" label={t("underlay.replace")} onResult={setError} />
        <Button variant="destructive" className="ml-auto" onClick={() => setError(removeImage())}>
          {t("underlay.remove")}
        </Button>
      </div>
      {problem}
    </InspectorPanel>
  );
}
