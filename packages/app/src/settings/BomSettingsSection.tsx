import { ArrowTurnBackwardIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { DEFAULT_BOM_SETTINGS, type BomSettings, type ConduitDuty } from "@wirepath/engine";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { t, type MessageKey } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { Tip } from "../ui/Tip.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import { formatLength, parseLength, type LengthUnit } from "../units/length.ts";

/** A percent for display: "10 %", "12.5 %". */
export const formatPercent = (n: number) => t("units.percent", { value: n });

/** A typed percent ("12", "12 %", "12,5%"), or null for anything else or below zero. */
export function parsePercent(text: string): number | null {
  const match = /^\s*(\d+(?:[.,]\d+)?)\s*%?\s*$/.exec(text);
  return match === null ? null : Number(match[1]!.replace(",", "."));
}

type Key = { [K in keyof BomSettings]: BomSettings[K] extends number ? K : never }[keyof BomSettings];
type DutyKey = "atticConduitDuty" | "wallConduitDuty";

/** One row per number setting, in the order the section lists them; the grades follow them. */
const ROWS: readonly {
  key: Key;
  label: MessageKey;
  hint: MessageKey;
  kind: "length" | "percent";
  /** Above 0 and at most 100 (a fill limit). */
  share?: true;
}[] = [
  { key: "boxSlackMm", label: "bomSettings.boxSlack", hint: "bomSettings.boxSlackHint", kind: "length" },
  {
    key: "boardSlackMm",
    label: "bomSettings.boardSlack",
    hint: "bomSettings.boardSlackHint",
    kind: "length",
  },
  {
    key: "cableWastePercent",
    label: "bomSettings.cableWaste",
    hint: "bomSettings.cableWasteHint",
    kind: "percent",
  },
  {
    key: "conduitWastePercent",
    label: "bomSettings.conduitWaste",
    hint: "bomSettings.conduitWasteHint",
    kind: "percent",
  },
  {
    key: "fillLimitOnePercent",
    label: "bomSettings.fillOne",
    hint: "bomSettings.fillOneHint",
    kind: "percent",
    share: true,
  },
  {
    key: "fillLimitTwoPercent",
    label: "bomSettings.fillTwo",
    hint: "bomSettings.fillTwoHint",
    kind: "percent",
    share: true,
  },
  {
    key: "fillLimitThreePlusPercent",
    label: "bomSettings.fillThreePlus",
    hint: "bomSettings.fillThreePlusHint",
    kind: "percent",
    share: true,
  },
];

/** The grades a place may take: the attic is walked on, so never the very light MÜ III. */
const GRADES: readonly {
  key: DutyKey;
  label: MessageKey;
  hint: MessageKey;
  duties: readonly ConduitDuty[];
}[] = [
  {
    key: "atticConduitDuty",
    label: "bomSettings.atticGrade",
    hint: "bomSettings.atticGradeHint",
    duties: ["medium", "light"],
  },
  {
    key: "wallConduitDuty",
    label: "bomSettings.wallGrade",
    hint: "bomSettings.wallGradeHint",
    duties: ["medium", "light", "very-light"],
  },
];

function SettingRow({
  row,
  settings,
  unit,
}: {
  row: (typeof ROWS)[number];
  settings: BomSettings;
  unit: LengthUnit;
}) {
  const applyEdit = useSession((s) => s.applyEdit);
  const format = (n: number) => (row.kind === "length" ? formatLength(n, unit) : formatPercent(n));
  const value = settings[row.key];
  const fallback = DEFAULT_BOM_SETTINGS[row.key];
  const set = (next: number) => applyEdit({ type: "setBomSettings", bomSettings: { [row.key]: next } });
  const name = t(row.label);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_11rem_auto] items-center gap-2">
      <Tip text={t(row.hint)} side="left">
        <span className="text-muted-foreground">{name}</span>
      </Tip>
      <TextInput
        label={name}
        value={format(value)}
        onCommit={(text) => {
          const next = row.kind === "length" ? parseLength(text, unit) : parsePercent(text);
          const allowed =
            row.share === true ? next !== null && next > 0 && next <= 100 : next !== null && next >= 0;
          if (allowed && next !== value) set(next!);
        }}
      />
      <ResetButton
        name={name}
        value={format(fallback)}
        disabled={value === fallback}
        onReset={() => set(fallback)}
      />
    </div>
  );
}

function ResetButton({
  name,
  value,
  disabled,
  onReset,
}: {
  name: string;
  value: string;
  disabled: boolean;
  onReset: () => void;
}) {
  return (
    <Tip text={t("bomSettings.resetTip", { value })}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t("bomSettings.reset", { name })}
        disabled={disabled}
        onClick={onReset}
      >
        <HugeiconsIcon icon={ArrowTurnBackwardIcon} strokeWidth={2} />
      </Button>
    </Tip>
  );
}

const dutyText = (duty: ConduitDuty) => t(`conduit.dutyOption.${duty}` as MessageKey);

/** The Conduit grade for one place: a select of the grades, with Reset. */
function GradeRow({ row, settings }: { row: (typeof GRADES)[number]; settings: BomSettings }) {
  const applyEdit = useSession((s) => s.applyEdit);
  const value = settings[row.key];
  const fallback = DEFAULT_BOM_SETTINGS[row.key];
  const set = (next: ConduitDuty) => applyEdit({ type: "setBomSettings", bomSettings: { [row.key]: next } });
  const name = t(row.label);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_11rem_auto] items-center gap-2">
      <Tip text={t(row.hint)} side="left">
        <span className="text-muted-foreground">{name}</span>
      </Tip>
      <NativeSelect
        aria-label={name}
        className="w-full"
        value={value}
        onChange={(e) => set(e.target.value as ConduitDuty)}
      >
        {row.duties.map((duty) => (
          <NativeSelectOption key={duty} value={duty}>
            {dutyText(duty)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <ResetButton
        name={name}
        value={dutyText(fallback)}
        disabled={value === fallback}
        onReset={() => set(fallback)}
      />
    </div>
  );
}

/**
 * The BOM section of Project settings: this project's slack and waste, each with Reset to default.
 * Each change is one `setBomSettings` edit; the BOM tab recomputes from it.
 */
export function BomSettingsSection() {
  const settings = useSession((s) => s.plan?.bomSettings);
  const unit = useSession((s) => s.plan?.preferences.lengthUnit);
  if (settings === undefined || unit === undefined) return null;
  return (
    <div className="grid gap-4">
      <p className="text-muted-foreground">{t("bomSettings.description")}</p>
      <div className="grid gap-2">
        {ROWS.map((row) => (
          <SettingRow key={row.key} row={row} settings={settings} unit={unit} />
        ))}
        {GRADES.map((row) => (
          <GradeRow key={row.key} row={row} settings={settings} />
        ))}
      </div>
    </div>
  );
}
