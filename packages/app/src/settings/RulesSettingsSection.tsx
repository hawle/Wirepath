import { ruleNumber, ruleNumberDefault, ruleNumberOverridden, type Plan } from "@wirepath/engine";
import { Button } from "@/components/ui/button";
import { RcboSwitch } from "../circuits/RcboSwitch.tsx";
import { t, type MessageKey } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { toolStatus } from "../tools/status.ts";
import { Tip } from "../ui/Tip.tsx";
import { TextInput } from "../ui/TextInput.tsx";

/** A rule number for display: "0.5", "6". */
export const formatRuleNumber = (n: number) => String(n);

/** A typed rule number ("0.5", "0,5", "6"), or null for anything else. */
export function parseRuleNumber(text: string): number | null {
  const match = /^\s*(\d+(?:[.,]\d+)?)\s*$/.exec(text);
  return match === null ? null : Number(match[1]!.replace(",", "."));
}

/**
 * One row per rule number, in the order the section lists them, keyed as the engine's rule
 * numbers are (a shared parameter, or `<rule id>.<param>`). Later tickets add their numbers here
 * (drop limits, minimum Cross-sections, RCD numbers, the phase imbalance limit).
 */
const ROWS: readonly { key: string; label: MessageKey; hint: MessageKey }[] = [
  {
    key: "diversitySockets",
    label: "ruleSettings.diversitySockets",
    hint: "ruleSettings.diversitySocketsHint",
  },
  { key: "diversityLights", label: "ruleSettings.diversityLights", hint: "ruleSettings.diversityLightsHint" },
  {
    key: "diversityDedicated",
    label: "ruleSettings.diversityDedicated",
    hint: "ruleSettings.diversityDedicatedHint",
  },
  {
    key: "outlets-per-circuit.maxOutletsGeneral",
    label: "ruleSettings.maxOutlets",
    hint: "ruleSettings.maxOutletsHint",
  },
  {
    key: "assessed-load-vs-breaker.loadFactor",
    label: "ruleSettings.loadMargin",
    hint: "ruleSettings.loadMarginHint",
  },
];

/** The RCD numbers (PRD #256 story 68): Circuits per RCD and the rating a new RCD takes. */
const RCD_ROWS: typeof ROWS = [
  {
    key: "maxCircuitsPerRcd",
    label: "ruleSettings.maxCircuitsPerRcd",
    hint: "ruleSettings.maxCircuitsPerRcdHint",
  },
  { key: "rcdRatingA", label: "ruleSettings.rcdRating", hint: "ruleSettings.rcdRatingHint" },
];

function RuleRow({ row, plan }: { row: (typeof ROWS)[number]; plan: Plan }) {
  const applyEdit = useSession((s) => s.applyEdit);
  const name = t(row.label);
  const value = ruleNumber(plan, row.key);
  const fallback = ruleNumberDefault(plan, row.key)!;
  const overridden = ruleNumberOverridden(plan, row.key);
  const set = (next: number | null) =>
    toolStatus.getState().setRefusal(applyEdit({ type: "setRuleNumber", key: row.key, value: next }));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_7rem_minmax(0,9rem)] items-center gap-2">
      <Tip text={t(row.hint)} side="left">
        <span className="text-muted-foreground">{name}</span>
      </Tip>
      <TextInput
        label={name}
        value={formatRuleNumber(value)}
        inherited={!overridden}
        onCommit={(text) => {
          const next = parseRuleNumber(text);
          if (next !== null && next !== value) set(next);
        }}
      />
      <span className="text-muted-foreground" data-rule-note={row.key}>
        {overridden ? (
          <>
            <span className="text-primary" aria-hidden="true">
              ●
            </span>{" "}
            {t("ruleSettings.overridden", { value: formatRuleNumber(fallback) })}{" "}
            <Button
              variant="link"
              size="xs"
              className="h-auto px-0"
              aria-label={t("ruleSettings.resetLabel", { name })}
              onClick={() => set(null)}
            >
              {t("ruleSettings.reset")}
            </Button>
          </>
        ) : (
          t("ruleSettings.default")
        )}
      </span>
    </div>
  );
}

/**
 * The Rules section of Project settings (PRD #256 story 68): the load numbers Circuits are split by
 * (the Diversity factors, the Outlet limit and the load margin). A default shows in grey; an
 * override in ink with a dot, the default and a Reset. Each change is one `setRuleNumber` edit;
 * the Circuits split again from it.
 */
export function RulesSettingsSection() {
  const plan = useSession((s) => s.plan);
  if (plan === null) return null;
  return (
    <div className="grid gap-4">
      <p className="text-muted-foreground">{t("ruleSettings.description")}</p>
      <section aria-label={t("ruleSettings.loads")} className="grid gap-2">
        <h3 className="text-sm font-medium">{t("ruleSettings.loads")}</h3>
        {ROWS.map((row) => (
          <RuleRow key={row.key} row={row} plan={plan} />
        ))}
      </section>
      <section aria-label={t("ruleSettings.rcds")} className="grid gap-2">
        <h3 className="text-sm font-medium">{t("ruleSettings.rcds")}</h3>
        <RcboSwitch on={plan.ruleSet.rcboPerCircuit} />
        {RCD_ROWS.map((row) => (
          <RuleRow key={row.key} row={row} plan={plan} />
        ))}
      </section>
    </div>
  );
}
