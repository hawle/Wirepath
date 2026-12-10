import {
  ruleNumber,
  ruleNumberDefault,
  ruleNumberOverridden,
  verifyRules,
  type Plan,
} from "@wirepath/engine";
import { Button } from "@/components/ui/button";
import { RcboSwitch } from "../circuits/RcboSwitch.tsx";
import { en } from "../messages/en.ts";
import { t, type MessageKey } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { toolStatus } from "../tools/status.ts";
import { Tip } from "../ui/Tip.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import { UnverifiedMark } from "../warnings/Unverified.tsx";

/** A rule number for display: "0.5", "6". */
export const formatRuleNumber = (n: number) => String(n);

/** A typed rule number ("0.5", "0,5", "6"), or null for anything else. */
export function parseRuleNumber(text: string): number | null {
  const match = /^\s*(\d+(?:[.,]\d+)?)\s*$/.exec(text);
  return match === null ? null : Number(match[1]!.replace(",", "."));
}

/**
 * One row per rule number, in the order the section lists them, keyed as the engine's rule
 * numbers are (a shared parameter, or `<rule id>.<param>`), in groups: loads, voltage drop,
 * breakers, RCDs (with the RCBO switch), phases.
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

/** The voltage drop numbers (PRD #256 story 68): the limits per kind of Circuit and the Upstream drop. */
const DROP_ROWS: typeof ROWS = [
  {
    key: "voltage-drop.maxDropPercentLighting",
    label: "ruleSettings.dropLighting",
    hint: "ruleSettings.dropLightingHint",
  },
  {
    key: "voltage-drop.maxDropPercentOther",
    label: "ruleSettings.dropOther",
    hint: "ruleSettings.dropOtherHint",
  },
  { key: "upstreamDropPercent", label: "ruleSettings.upstreamDrop", hint: "ruleSettings.upstreamDropHint" },
];

/** The minimum Cross-section per breaker rating (breaker vs Cross-section). */
const BREAKER_ROWS: typeof ROWS = ([10, 16, 20, 25] as const).map((rating) => ({
  key: `breaker-vs-cross-section.minCrossSectionMm2ForB${rating}`,
  label: `ruleSettings.minB${rating}` as const,
  hint: "ruleSettings.minHint",
}));

/** The phase imbalance limit, per Meter. */
const PHASE_ROWS: typeof ROWS = [
  {
    key: "phase-balance.maxImbalanceKva",
    label: "ruleSettings.imbalance",
    hint: "ruleSettings.imbalanceHint",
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

/** A rule's name: `rule.<id>` in the catalog, else its id. */
function ruleName(id: string): string {
  const key = `rule.${id}`;
  return key in en ? t(key as MessageKey) : id;
}

/**
 * The `verify` rules (PRD #256 story 69): each Unverified until confirmed for this project, its
 * source in a Tooltip; Confirm (and Undo) is one `confirmRule` edit.
 */
function UnverifiedRules({ plan }: { plan: Plan }) {
  const applyEdit = useSession((s) => s.applyEdit);
  const set = (ruleId: string, confirmed: boolean) =>
    toolStatus.getState().setRefusal(applyEdit({ type: "confirmRule", ruleId, confirmed }));
  return (
    <section aria-label={t("ruleSettings.unverified")} className="grid gap-2">
      <h3 className="text-sm font-medium">{t("ruleSettings.unverified")}</h3>
      <p className="text-muted-foreground">{t("ruleSettings.unverifiedDescription")}</p>
      <ul className="grid gap-1.5">
        {verifyRules(plan).map((rule) => {
          const name = ruleName(rule.id);
          const confirmed = plan.ruleSet.confirmed.includes(rule.id);
          return (
            <li
              key={rule.id}
              data-rule={rule.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Tip text={t("ruleSettings.source", { source: rule.source })} side="left">
                  <span className="truncate">{name}</span>
                </Tip>
                {confirmed ? (
                  <span className="text-xs text-muted-foreground">{t("ruleSettings.confirmed")}</span>
                ) : (
                  <UnverifiedMark />
                )}
              </span>
              {confirmed ? (
                <Button
                  variant="link"
                  size="xs"
                  className="h-auto px-0"
                  aria-label={t("ruleSettings.unconfirmLabel", { rule: name })}
                  onClick={() => set(rule.id, false)}
                >
                  {t("ruleSettings.unconfirm")}
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="xs"
                  aria-label={t("ruleSettings.confirmLabel", { rule: name })}
                  onClick={() => set(rule.id, true)}
                >
                  {t("ruleSettings.confirm")}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One group of rule rows under its heading. */
function RuleGroup({
  title,
  rows,
  plan,
  children,
}: {
  title: MessageKey;
  rows: typeof ROWS;
  plan: Plan;
  children?: React.ReactNode;
}) {
  return (
    <section aria-label={t(title)} className="grid gap-2">
      <h3 className="text-sm font-medium">{t(title)}</h3>
      {children}
      {rows.map((row) => (
        <RuleRow key={row.key} row={row} plan={plan} />
      ))}
    </section>
  );
}

/**
 * The Rules section of Project settings (PRD #256 stories 68, 69): every rule number (loads, voltage
 * drop, minimum Cross-sections, RCDs, the phase imbalance limit) and the Unverified rules with
 * Confirm. A default shows in grey; an override in ink with a dot, the default and a Reset. Each
 * change is one `setRuleNumber` edit; the Circuits split again from it.
 */
export function RulesSettingsSection() {
  const plan = useSession((s) => s.plan);
  if (plan === null) return null;
  return (
    <div className="grid gap-4">
      <p className="text-muted-foreground">{t("ruleSettings.description")}</p>
      <UnverifiedRules plan={plan} />
      <RuleGroup title="ruleSettings.loads" rows={ROWS} plan={plan} />
      <RuleGroup title="ruleSettings.drop" rows={DROP_ROWS} plan={plan} />
      <RuleGroup title="ruleSettings.breakers" rows={BREAKER_ROWS} plan={plan} />
      <RuleGroup title="ruleSettings.rcds" rows={RCD_ROWS} plan={plan}>
        <RcboSwitch on={plan.ruleSet.rcboPerCircuit} />
      </RuleGroup>
      <RuleGroup title="ruleSettings.phases" rows={PHASE_ROWS} plan={plan} />
    </div>
  );
}
