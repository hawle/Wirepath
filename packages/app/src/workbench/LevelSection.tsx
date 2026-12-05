import { InspectorPanel, InspectorRow, Muted } from "@/components/inspector";
import { Button } from "@/components/ui/button";
import { floorThicknesses, type Level } from "@wirepath/engine";
import { useState } from "react";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { usePlanApartFromRoutes } from "../routing/sameUnlessRoutes.ts";
import { LengthInput } from "../ui/LengthInput.tsx";
import { TextInput } from "../ui/TextInput.tsx";

/** The active Level: name, elevation and ceiling height, and removing it. */
export function LevelSection() {
  const plan = usePlanApartFromRoutes();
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
    <InspectorPanel
      aria-label={t("inspector.level")}
      title={level.name}
      action={<Muted>{t("inspector.level")}</Muted>}
    >
      <InspectorRow label={t("inspector.name")} htmlFor="level-name">
        <TextInput
          id="level-name"
          label={t("inspector.name")}
          value={level.name}
          onCommit={(name) => update({ name })}
        />
      </InspectorRow>
      <InspectorRow label={t("inspector.elevation")} htmlFor="level-elevation">
        <LengthInput
          id="level-elevation"
          label={t("inspector.elevation")}
          valueMm={level.elevationMm}
          unit={unit}
          onCommit={(elevationMm) => update({ elevationMm })}
        />
      </InspectorRow>
      <InspectorRow label={t("inspector.ceilingHeight")} htmlFor="level-ceiling">
        <LengthInput
          id="level-ceiling"
          label={t("inspector.ceilingHeight")}
          valueMm={level.ceilingHeightMm}
          unit={unit}
          validate={(mm) => mm > 0}
          onCommit={(ceilingHeightMm) => update({ ceilingHeightMm })}
        />
      </InspectorRow>
      {floorMm !== null && (
        <InspectorRow label={t("inspector.floorThickness")} htmlFor="level-floor-thickness">
          <LengthInput
            id="level-floor-thickness"
            label={t("inspector.floorThickness")}
            valueMm={floorMm}
            unit={unit}
            onCommit={(thicknessMm) =>
              applyEdit({ type: "setFloorThickness", levelId: level.id, thicknessMm })
            }
          />
        </InspectorRow>
      )}
      {confirmingFor === level.id ? (
        <div className="flex flex-col gap-2">
          <p className="m-0 text-muted-foreground">
            {t("inspector.removeLevelWarning", { level: level.name })}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmingFor(null);
                applyEdit({ type: "removeLevel", levelId: level.id });
              }}
            >
              {t("inspector.removeLevelConfirm")}
            </Button>
            <Button variant="ghost" onClick={() => setConfirmingFor(null)}>
              {t("inspector.removeLevelKeep")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            disabled={plan.levels.length < 2}
            onClick={() => setConfirmingFor(level.id)}
          >
            {t("inspector.removeLevel")}
          </Button>
        </div>
      )}
    </InspectorPanel>
  );
}
