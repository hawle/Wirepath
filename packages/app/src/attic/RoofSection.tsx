import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { floorThicknesses, levelRoof, type Edit, type Level } from "@wirepath/engine";
import { InspectorError, InspectorRow } from "@/components/inspector";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useState } from "react";
import { t } from "../messages/t.ts";
import { isTopLevel } from "../session/levels.ts";
import { useSession } from "../session/store.ts";
import { usePlanApartFromRoutes } from "../routing/sameUnlessRoutes.ts";
import { LengthInput } from "../ui/LengthInput.tsx";
import { LockToggle } from "../ui/LockToggle.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import { useAtticView, atticView } from "./atticStore.ts";

/** An angle in degrees from typed text: "35", "35°", "35 deg", with a comma or a point. Null when it is not a number. */
export function parseDegrees(text: string): number | null {
  const match = /^\s*(\d+(?:[.,]\d+)?)\s*(?:°|deg|degrees)?\s*$/i.exec(text);
  return match === null ? null : Number(match[1]!.replace(",", "."));
}

/**
 * The "Roof and attic" group of the top Level: gable or flat, pitch, Knee wall height, the attic
 * cable plane, the Eave faces (Pick arms the Eave face tool; the padlock locks the proposed ones as
 * they are, or hands Locked ones back to the Proposal) and the Headroom shading with its legend.
 * Open in Attic mode, collapsed on the floor. Other Levels have no roof, so no group. A top Level
 * whose walls propose no roof yet (no outer Wall faces) offers Add roof.
 */
export function RoofSection() {
  const plan = usePlanApartFromRoutes();
  // During a drag the roof is read from the Plan the drag began on: proposing the Eave faces
  // traces the Level's outer faces, which a Wall face drag would redo on every frame.
  const roofPlan = useSession((s) => s.history?.gestureBase ?? s.plan);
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
  const roof = roofPlan === null ? null : levelRoof(roofPlan, level.id);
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
    <details
      key={mode}
      className="group/roof border-b p-3"
      open={mode === "attic"}
      aria-label={t("roof.title")}
    >
      <summary className="flex min-h-6 cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
        <h2 className="inline text-sm font-medium">{t("roof.title")}</h2>
        <HugeiconsIcon
          icon={ArrowDown01Icon}
          strokeWidth={2}
          aria-hidden="true"
          className="size-4 text-muted-foreground transition-transform group-open/roof:rotate-180"
        />
      </summary>
      <div className="mt-3 flex flex-col gap-3">
        {roof === null ? (
          <>
            <p className="m-0 text-muted-foreground">{t("roof.none")}</p>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => setRoof({})}>
                {t("roof.add")}
              </Button>
            </div>
          </>
        ) : (
          <>
            <InspectorRow label={t("roof.kind")} htmlFor="roof-kind">
              <NativeSelect
                id="roof-kind"
                className="w-full"
                value={roof.kind}
                onChange={(e) => setRoof({ kind: e.target.value as "gable" | "flat" })}
              >
                <NativeSelectOption value="gable">{t("roof.gable")}</NativeSelectOption>
                <NativeSelectOption value="flat">{t("roof.flat")}</NativeSelectOption>
              </NativeSelect>
            </InspectorRow>
            {roof.kind === "gable" && (
              <InspectorRow label={t("roof.pitch")} htmlFor="roof-pitch">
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
              </InspectorRow>
            )}
            <InspectorRow label={t("roof.kneeWall")} htmlFor="roof-knee">
              <LengthInput
                id="roof-knee"
                label={t("roof.kneeWall")}
                valueMm={roof.kneeWallMm}
                unit={unit}
                validate={(mm) => mm >= 0}
                onCommit={(kneeWallMm) => setRoof({ kneeWallMm })}
              />
            </InspectorRow>
          </>
        )}
        <InspectorRow label={t("roof.cablePlane")} htmlFor="roof-plane">
          <LengthInput
            id="roof-plane"
            label={t("roof.cablePlane")}
            valueMm={level.atticCablePlaneMm}
            unit={unit}
            validate={(mm) => mm > 0}
            onCommit={(atticCablePlaneMm) => updateLevel({ atticCablePlaneMm })}
          />
        </InspectorRow>
        {atticFloorMm !== null && (
          <InspectorRow label={t("roof.atticFloorThickness")} htmlFor="roof-attic-floor">
            <LengthInput
              id="roof-attic-floor"
              label={t("roof.atticFloorThickness")}
              valueMm={atticFloorMm}
              unit={unit}
              onCommit={(thicknessMm) =>
                run({ type: "setAtticFloorThickness", levelId: level.id, thicknessMm })
              }
            />
          </InspectorRow>
        )}
        {roof?.kind === "gable" && (
          <InspectorRow label={t("roof.eaves")}>
            <span className="flex items-center gap-2 tabular-nums">
              {t(roof.eavesLocked ? "roof.eavesCount" : "roof.eavesProposed", {
                count: roof.eaveWallFaceIds.length,
              })}
              <Button variant="link" size="sm" className="px-0" onClick={pick}>
                {t("roof.pick")}
              </Button>
              <LockToggle
                locked={roof.eavesLocked}
                onLock={() => run({ type: "setEaveFaces", levelId: level.id, faceIds: roof.eaveWallFaceIds })}
                onUnlock={() => run({ type: "setEaveFaces", levelId: level.id, faceIds: null })}
                lockLabel={t("roof.eavesLock")}
                unlockLabel={t("roof.eavesUnlock")}
                lockedTip={t("roof.eavesLockedTip")}
                unlockedTip={t("roof.eavesUnlockedTip")}
              />
            </span>
          </InspectorRow>
        )}
        <InspectorRow label={t("roof.headroom")} htmlFor="roof-headroom">
          <Checkbox
            id="roof-headroom"
            aria-label={t("roof.headroom")}
            checked={headroomShown}
            onCheckedChange={(checked) => atticView.getState().setHeadroomShown(checked)}
          />
        </InspectorRow>
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[0.625rem]">
          {/* The swatches use the canvas's headroom colours, so the legend matches the shading. */}
          <li className="flex items-center gap-2">
            <i className="h-2.5 w-4.5 rounded-xs bg-(--hd-lo)" />
            {t("roof.legendNone")}
          </li>
          <li className="flex items-center gap-2">
            <i className="h-2.5 w-4.5 rounded-xs bg-(--hd-mid)" />
            {t("roof.legendCrawl")}
          </li>
          <li className="flex items-center gap-2">
            <i className="h-2.5 w-4.5 rounded-xs bg-(--hd-hi)" />
            {t("roof.legendWalk")}
          </li>
        </ul>
        {error !== null && <InspectorError>{error}</InspectorError>}
      </div>
    </details>
  );
}
