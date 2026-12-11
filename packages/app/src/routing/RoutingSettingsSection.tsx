import {
  DEFAULT_ROUTING_WEIGHTS,
  type AtticOutsideAreas,
  type RoutingWeights,
  type WallZoneMode,
} from "@wirepath/engine";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { t, type MessageKey } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { Tip } from "../ui/Tip.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import { formatLength, parseLength, type LengthUnit } from "../units/length.ts";
import { formatFactor, parseFactor } from "./routingSettings.ts";
import { WALL_ZONE_MODES, wallZoneLabel } from "./wallZone.ts";

const stageLabel = (stage: "attic" | "room") =>
  t(stage === "attic" ? "routingSettings.attic" : "routingSettings.room");

type Stage = "attic" | "room";
type AtticWeights = RoutingWeights["attic"];
/** The number weights (the attic stage has them all, the room stage some). */
type WeightKey = {
  [K in keyof AtticWeights]: AtticWeights[K] extends number ? K : never;
}[keyof AtticWeights];
interface Row {
  stage: Stage;
  /** The key in that stage's weights. */
  key: WeightKey;
  label: MessageKey;
  hint: MessageKey;
  kind: "factor" | "cost";
}

const costs = (stage: Stage): Row[] => [
  {
    stage,
    key: "drillPoint",
    label: "routingSettings.drillPoint",
    hint: "routingSettings.drillPointHint",
    kind: "cost",
  },
  { stage, key: "bend45", label: "routingSettings.bend45", hint: "routingSettings.bendHint", kind: "cost" },
  { stage, key: "bend90", label: "routingSettings.bend90", hint: "routingSettings.bendHint", kind: "cost" },
];
const shared = (stage: Stage): Row => ({
  stage,
  key: "sharedEdgePercent",
  label: "routingSettings.sharedRun",
  hint: "routingSettings.sharedRunHint",
  kind: "factor",
});

const ROWS: Record<Stage, Row[]> = {
  attic: [
    shared("attic"),
    ...costs("attic"),
    {
      stage: "attic",
      key: "trunkAreaPercent",
      label: "routingSettings.trunkArea",
      hint: "routingSettings.trunkAreaHint",
      kind: "factor",
    },
    {
      stage: "attic",
      key: "avoidAreaPercent",
      label: "routingSettings.avoidArea",
      hint: "routingSettings.avoidAreaHint",
      kind: "factor",
    },
    {
      stage: "attic",
      key: "headroomBelow500Percent",
      label: "routingSettings.headroomLow",
      hint: "routingSettings.headroomHint",
      kind: "factor",
    },
    {
      stage: "attic",
      key: "headroomBelow1200Percent",
      label: "routingSettings.headroomMid",
      hint: "routingSettings.headroomHint",
      kind: "factor",
    },
  ],
  room: [shared("room"), ...costs("room")],
};

const valueOf = (weights: RoutingWeights, row: Row) =>
  (weights[row.stage] as Partial<Record<WeightKey, number>>)[row.key]!;

/**
 * Whether a weight has no effect under the attic area settings: the Avoid cost while Crossings of
 * Avoid areas are off, unless attic outside any area is still priced at it (Avoid, or Keep-out's
 * short ways to the Drops).
 */
const unused = (weights: RoutingWeights, row: Row) =>
  row.key === "avoidAreaPercent" && !weights.attic.allowCrossings && weights.attic.outsideAreas === "neutral";

function WeightField({ row, weights, unit }: { row: Row; weights: RoutingWeights; unit: LengthUnit }) {
  const applyEdit = useSession((s) => s.applyEdit);
  const group = stageLabel(row.stage);
  const value = valueOf(weights, row);
  const shown = row.kind === "factor" ? formatFactor(value) : formatLength(value, unit);
  const off = unused(weights, row);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_11rem] items-center gap-2">
      <Tip text={t(off ? "routingSettings.avoidAreaOffHint" : row.hint)} side="left">
        <span className="text-muted-foreground">{t(row.label)}</span>
      </Tip>
      <TextInput
        label={`${group}, ${t(row.label)}`}
        disabled={off}
        value={shown}
        onCommit={(text) => {
          const next = row.kind === "factor" ? parseFactor(text) : parseLength(text, unit);
          if (next === null || next < 0 || (row.kind === "factor" && next === 0) || next === value) return;
          const stage = { ...weights[row.stage], [row.key]: next };
          applyEdit({
            type: "setPreferences",
            preferences: { routingWeights: { ...weights, [row.stage]: stage } as RoutingWeights },
          });
        }}
      />
    </div>
  );
}

const OUTSIDE_AREAS: readonly AtticOutsideAreas[] = ["neutral", "avoid", "keep-out"];

/**
 * The attic's two area settings (#314): how cables use attic outside any area, and whether they
 * may cross Avoid areas. Saved with the weights, so Reset to defaults resets them too.
 */
function AtticAreaSettings({ weights }: { weights: RoutingWeights }) {
  const applyEdit = useSession((s) => s.applyEdit);
  const outsideId = useId();
  const crossingsId = useId();
  const setAttic = (attic: Partial<AtticWeights>) =>
    applyEdit({
      type: "setPreferences",
      preferences: { routingWeights: { ...weights, attic: { ...weights.attic, ...attic } } },
    });
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_11rem] items-center gap-2">
        <Tip text={t("routingSettings.outsideAreasHint")} side="left">
          <label htmlFor={outsideId} className="text-muted-foreground">
            {t("routingSettings.outsideAreas")}
          </label>
        </Tip>
        <NativeSelect
          id={outsideId}
          className="w-full"
          value={weights.attic.outsideAreas}
          onChange={(e) => setAttic({ outsideAreas: e.target.value as AtticOutsideAreas })}
        >
          {OUTSIDE_AREAS.map((mode) => (
            <NativeSelectOption key={mode} value={mode}>
              {t(`routingSettings.outsideAreas.${mode}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_11rem] items-center gap-2">
        <Tip text={t("routingSettings.allowCrossingsHint")} side="left">
          <label htmlFor={crossingsId} className="text-muted-foreground">
            {t("routingSettings.allowCrossings")}
          </label>
        </Tip>
        <Switch
          id={crossingsId}
          checked={weights.attic.allowCrossings}
          onCheckedChange={(on) => setAttic({ allowCrossings: on })}
        />
      </div>
    </>
  );
}

/**
 * The Routing section of Project settings: the attic and room weights from the cost table
 * (factors as ×0.4, costs as lengths in the project unit) and the attic's area settings, with
 * Reset to defaults, and the project's Wall-zone default. Each change is one `setPreferences`
 * edit; the engine re-routes every cable for it.
 */
export function RoutingSettingsSection() {
  const preferences = useSession((s) => s.plan?.preferences);
  const applyEdit = useSession((s) => s.applyEdit);
  if (preferences === undefined) return null;
  const { routingWeights: weights, wallZoneDefault, lengthUnit } = preferences;
  const isDefault = JSON.stringify(weights) === JSON.stringify(DEFAULT_ROUTING_WEIGHTS);

  return (
    <div className="grid gap-4">
      <p className="text-muted-foreground">{t("routingSettings.description")}</p>
      <div className="grid grid-cols-[minmax(0,1fr)_11rem] items-center gap-2">
        <Tip text={t("routingSettings.wallZoneDefaultHint")} side="left">
          <label htmlFor="wall-zone-default" className="text-muted-foreground">
            {t("routingSettings.wallZoneDefault")}
          </label>
        </Tip>
        <NativeSelect
          id="wall-zone-default"
          className="w-full"
          value={wallZoneDefault}
          onChange={(e) =>
            applyEdit({
              type: "setPreferences",
              preferences: { wallZoneDefault: e.target.value as WallZoneMode },
            })
          }
        >
          {WALL_ZONE_MODES.map((mode) => (
            <NativeSelectOption key={mode} value={mode}>
              {wallZoneLabel(mode)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {(["attic", "room"] as const).map((stage) => (
        <section key={stage} aria-label={stageLabel(stage)} className="grid gap-2">
          <h3 className="font-heading text-xs font-medium">{stageLabel(stage)}</h3>
          {stage === "attic" && <AtticAreaSettings weights={weights} />}
          {ROWS[stage].map((row) => (
            <WeightField key={row.key} row={row} weights={weights} unit={lengthUnit} />
          ))}
        </section>
      ))}
      <div>
        <Button
          variant="outline"
          disabled={isDefault}
          onClick={() =>
            applyEdit({
              type: "setPreferences",
              preferences: { routingWeights: structuredClone(DEFAULT_ROUTING_WEIGHTS) },
            })
          }
        >
          {t("routingSettings.reset")}
        </Button>
      </div>
    </div>
  );
}
