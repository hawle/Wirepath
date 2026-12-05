import { DEFAULT_ROUTING_WEIGHTS, type RoutingWeights, type WallZoneMode } from "@wirepath/engine";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { t, type MessageKey } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { Tip } from "../ui/Tip.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import { formatLength, parseLength, type LengthUnit } from "../units/length.ts";
import { formatFactor, parseFactor } from "./routingSettings.ts";

export const WALL_ZONE_MODES: readonly WallZoneMode[] = ["vertical", "vertical+upper", "vertical+lower"];
export const wallZoneLabel = (mode: WallZoneMode) => t(`wallZone.${mode}` as MessageKey);

type Stage = "attic" | "room";
interface Row {
  stage: Stage;
  /** The key in that stage's weights. */
  key: string;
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
  (weights[row.stage] as Record<string, number>)[row.key]!;

function WeightField({ row, weights, unit }: { row: Row; weights: RoutingWeights; unit: LengthUnit }) {
  const applyEdit = useSession((s) => s.applyEdit);
  const group = t(row.stage === "attic" ? "routingSettings.attic" : "routingSettings.room");
  const value = valueOf(weights, row);
  const shown = row.kind === "factor" ? formatFactor(value) : formatLength(value, unit);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_11rem] items-center gap-2">
      <Tip text={t(row.hint)} side="left">
        <span className="text-muted-foreground">{t(row.label)}</span>
      </Tip>
      <TextInput
        label={`${group}, ${t(row.label)}`}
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

/**
 * The Routing section of project settings: the attic and room weights from the cost table
 * (factors as ×0.4, costs as lengths in the project unit) with Reset to defaults, and the
 * project's Wall-zone default. Each change is one `setPreferences` edit; the engine re-routes
 * every cable for it.
 */
export function RoutingSettingsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
}) {
  const preferences = useSession((s) => s.plan?.preferences);
  const applyEdit = useSession((s) => s.applyEdit);
  if (preferences === undefined) return null;
  const { routingWeights: weights, wallZoneDefault, lengthUnit } = preferences;
  const isDefault = JSON.stringify(weights) === JSON.stringify(DEFAULT_ROUTING_WEIGHTS);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("routingSettings.title")}</DialogTitle>
          <DialogDescription>{t("routingSettings.description")}</DialogDescription>
        </DialogHeader>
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
          <section
            key={stage}
            aria-label={t(stage === "attic" ? "routingSettings.attic" : "routingSettings.room")}
            className="grid gap-2"
          >
            <h3 className="font-heading text-xs font-medium">
              {t(stage === "attic" ? "routingSettings.attic" : "routingSettings.room")}
            </h3>
            {ROWS[stage].map((row) => (
              <WeightField key={row.key} row={row} weights={weights} unit={lengthUnit} />
            ))}
          </section>
        ))}
        <DialogFooter>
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
          <Button onClick={() => onOpenChange(false)}>{t("routingSettings.done")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
