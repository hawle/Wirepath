import { ArrowTurnBackwardIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { DEFAULT_BOM_SETTINGS, type BomSettings } from "@wirepath/engine";
import { Button } from "@/components/ui/button";
import { t, type MessageKey } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { Tip } from "../ui/Tip.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import { formatLength, parseLength, type LengthUnit } from "../units/length.ts";

/** A percent for display: "10 %", "12.5 %". */
export const formatPercent = (n: number) => `${n} %`;

/** A typed percent ("12", "12 %", "12,5%"), or null for anything else or below zero. */
export function parsePercent(text: string): number | null {
  const match = /^\s*(\d+(?:[.,]\d+)?)\s*%?\s*$/.exec(text);
  return match === null ? null : Number(match[1]!.replace(",", "."));
}

type Key = keyof BomSettings;

/**
 * One row per BOM setting, in the order the section lists them. A later setting (Conduit waste,
 * fill limits, grades) adds a row here, or its own control below the rows.
 */
const ROWS: readonly { key: Key; label: MessageKey; hint: MessageKey; kind: "length" | "percent" }[] = [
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
          if (next !== null && next >= 0 && next !== value) set(next);
        }}
      />
      <Tip text={t("bomSettings.resetTip", { value: format(fallback) })}>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("bomSettings.reset", { name })}
          disabled={value === fallback}
          onClick={() => set(fallback)}
        >
          <HugeiconsIcon icon={ArrowTurnBackwardIcon} strokeWidth={2} />
        </Button>
      </Tip>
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
      </div>
    </div>
  );
}
