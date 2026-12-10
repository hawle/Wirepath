import {
  boardProtection,
  cableCrossSections,
  meterLoads,
  type Circuit,
  type CircuitField,
  type MeterId,
  type Plan,
} from "@wirepath/engine";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { t, type MessageKey } from "../messages/t.ts";
import { projectSettingsStore } from "../settings/projectSettingsStore.ts";
import { LockToggle } from "../ui/LockToggle.tsx";
import { count } from "./CircuitCard.tsx";
import { breakerChoices } from "./ProtectionChips.tsx";
import {
  applyOrRefuse,
  breakerKey,
  formatBreaker,
  formatPhase,
  formatRcdSpec,
  meterName,
  phaseChoosable,
  rcdChoices,
  rcdValue,
  setRcd,
} from "./protection.ts";

/*
 * The docked Inspector's protection (PRD #256 story 39, prototype #233): a Circuit's Meter, Breaker
 * and Phase, each with a padlock (open: the proposal's value, a click Locks it; closed: the user's,
 * a click unlocks it), and Unlock all; a Meter's phases against its main fuse and its BOM parts
 * (main switch, SPD, RCDs with their ratings).
 */

export function Section({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-2 border-b px-4 py-3.5">
      <div className="flex h-5 items-center justify-between gap-2">
        <h3 className="text-xs leading-4 font-semibold text-foreground/80">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

const FIELD_NAMES: Record<CircuitField, MessageKey> = {
  meter: "protection.meter",
  rcd: "protection.rcd",
  breaker: "protection.breaker",
  crossSection: "protection.crossSection",
  phase: "protection.phase",
};

/** One field: its label, its select (or its value when there is no choice) and its padlock. */
function FieldRow({
  circuit,
  field,
  children,
}: {
  circuit: Circuit;
  field: CircuitField;
  children: ReactNode;
}) {
  const name = t(FIELD_NAMES[field]);
  const locked = circuit.lockedFields.includes(field);
  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-2 text-[13px] leading-5">
      <span className="text-muted-foreground">{name}</span>
      <span className="flex min-w-0 items-center">{children}</span>
      <LockToggle
        locked={locked}
        onLock={() => applyOrRefuse({ type: "lockCircuitField", circuitId: circuit.id, field })}
        onUnlock={() => applyOrRefuse({ type: "unlockCircuitField", circuitId: circuit.id, field })}
        lockLabel={t("protection.lock", { field: name })}
        unlockLabel={t("protection.unlock", { field: name })}
        lockedTip={t("protection.lockedTip")}
        unlockedTip={t("protection.unlockedTip")}
      />
    </div>
  );
}

function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly (readonly [string, string])[];
  onChange: (value: string) => void;
}) {
  return (
    <NativeSelect
      size="sm"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full"
    >
      {options.map(([v, text]) => (
        <NativeSelectOption key={v} value={v}>
          {text}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

/** A Circuit's Protection section: Meter, Breaker and Phase, each with a lock, and Unlock all. */
export function ProtectionSection({ plan, circuit }: { plan: Plan; circuit: Circuit }) {
  const choices = breakerChoices(plan, circuit.breaker);
  const n = circuit.lockedFields.length;
  return (
    <Section title={t("protection.title")}>
      <FieldRow circuit={circuit} field="meter">
        <Select
          label={t("protection.meter")}
          value={circuit.meterId}
          options={plan.meters.map((m) => [m.id, meterName(m.id)] as const)}
          onChange={(v) =>
            applyOrRefuse({ type: "setCircuitMeter", circuitId: circuit.id, meterId: v as MeterId })
          }
        />
      </FieldRow>
      <FieldRow circuit={circuit} field="rcd">
        <Select
          label={t("protection.rcd")}
          value={rcdValue(circuit)}
          options={rcdChoices(plan, circuit).map(
            (c) => [c.value, c.count === undefined ? c.text : `${c.text} · ${c.count}`] as const,
          )}
          onChange={(v) => setRcd(circuit.id, v)}
        />
      </FieldRow>
      <FieldRow circuit={circuit} field="breaker">
        <Select
          label={t("protection.breaker")}
          value={breakerKey(circuit.breaker)}
          options={choices.map((m) => [breakerKey(m), formatBreaker(m)] as const)}
          onChange={(v) => {
            const m = choices.find((x) => breakerKey(x) === v)!;
            applyOrRefuse({
              type: "setCircuitBreaker",
              circuitId: circuit.id,
              curve: m.curve,
              ratingA: m.ratingA,
            });
          }}
        />
      </FieldRow>
      <FieldRow circuit={circuit} field="crossSection">
        <Select
          label={t("protection.crossSection")}
          value={String(circuit.crossSectionMm2)}
          options={[...new Set([...cableCrossSections(plan), circuit.crossSectionMm2])]
            .sort((a, b) => a - b)
            .map((mm2) => [String(mm2), t("protection.crossSectionValue", { mm2 })] as const)}
          onChange={(v) =>
            applyOrRefuse({
              type: "setCircuitCrossSection",
              circuitId: circuit.id,
              crossSectionMm2: Number(v),
            })
          }
        />
      </FieldRow>
      {!phaseChoosable(plan, circuit) ? (
        <div className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-2 text-[13px] leading-5">
          <span className="text-muted-foreground">{t("protection.phase")}</span>
          <span className="text-muted-foreground">{formatPhase(circuit.phase)}</span>
        </div>
      ) : (
        <FieldRow circuit={circuit} field="phase">
          <Select
            label={t("protection.phase")}
            value={String(circuit.phase)}
            options={[1, 2, 3].map((p) => [String(p), `L${p}`] as const)}
            onChange={(v) =>
              applyOrRefuse({ type: "setCircuitPhase", circuitId: circuit.id, phase: Number(v) as 1 | 2 | 3 })
            }
          />
        </FieldRow>
      )}
      {n > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2 self-start"
          onClick={() => applyOrRefuse({ type: "unlockCircuitField", circuitId: circuit.id })}
        >
          {t("protection.unlockAll", { count: n })}
        </Button>
      )}
    </Section>
  );
}

/** A Meter's panel: its phases against its main fuse, and the way to edit Meters. */
export function MeterPanel({
  plan,
  meterId,
  onClose,
}: {
  plan: Plan;
  meterId: MeterId;
  onClose: () => void;
}) {
  const load = meterLoads(plan).get(meterId);
  if (load === undefined) return null;
  const name = t("protection.meterTitle", { meter: meterName(meterId) });
  return (
    <>
      <header className="flex items-start gap-2.5 border-b px-4 pt-4 pb-3.5">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm leading-5 font-semibold">{name}</h2>
          <p className="mt-0.5 text-xs leading-4 text-muted-foreground">
            {t(load.phases === 3 ? "protection.meterMeta3" : "protection.meterMeta1", {
              fuse: load.mainFuseA,
              circuits: count(load.circuitIds.length, "circuits.countOne", "circuits.count"),
            })}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          onClick={onClose}
          aria-label={t("diagram.close")}
        >
          <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.75} />
        </Button>
      </header>
      <Section title={t("protection.phases")}>
        <PhaseBars currents={load.phaseCurrentA} fuseA={load.mainFuseA} />
      </Section>
      <MeterParts plan={plan} meterId={meterId} />
      <div className="px-4 py-3.5">
        <Button
          variant="outline"
          className="h-8 text-[13px]"
          onClick={() => projectSettingsStore.getState().openAt("supply")}
        >
          {t("protection.editMeters")}
        </Button>
      </div>
    </>
  );
}

/** The RCD ratings an RCD's select offers (with its own when it is none of them). */
export const RCD_RATINGS_A: readonly number[] = [25, 40, 63];

/**
 * A Meter's parts in the BOM: main switch, SPD and each RCD, whose rating is a select (setting it
 * Locks that RCD group, so Re-optimize keeps it).
 */
function MeterParts({ plan, meterId }: { plan: Plan; meterId: MeterId }) {
  const board = boardProtection(plan).find((b) => b.meter.id === meterId);
  if (board === undefined) return null;
  const row = "grid grid-cols-[96px_minmax(0,1fr)_auto] items-center gap-2 text-[13px] leading-5";
  return (
    <Section title={t("protection.meterParts")}>
      <div className={row}>
        <span className="text-muted-foreground">{t("protection.mainSwitch")}</span>
        <span>
          {t("protection.mainSwitchSpec", {
            rating: board.mainSwitch.ratingA,
            poles: board.mainSwitch.poles,
          })}
        </span>
      </div>
      <div className={row}>
        <span className="text-muted-foreground">{t("protection.spd")}</span>
        <span>{t("protection.spdSpec", { poles: board.spd.poles })}</span>
      </div>
      {board.rcds.map((r) => {
        const ratings = RCD_RATINGS_A.includes(r.group.ratingA)
          ? RCD_RATINGS_A
          : [...RCD_RATINGS_A, r.group.ratingA].sort((a, b) => a - b);
        const label = t("protection.rcdRating", { rcd: r.group.name });
        return (
          <div key={r.group.id} className={row} data-rcd-part={r.group.id}>
            <span className="text-muted-foreground">{r.group.name}</span>
            <Select
              label={label}
              value={String(r.group.ratingA)}
              options={ratings.map((a) => [String(a), formatRcdSpec(a, r.poles)] as const)}
              onChange={(v) =>
                applyOrRefuse({ type: "setRcdGroupRating", groupId: r.group.id, ratingA: Number(v) })
              }
            />
            {r.group.locked ? (
              <span className="text-xs text-muted-foreground">{t("protection.rcdLocked")}</span>
            ) : (
              <span />
            )}
          </div>
        );
      })}
    </Section>
  );
}

/** One bar per phase: its current against the main fuse, red when over it. */
export function PhaseBars({ currents, fuseA }: { currents: readonly number[]; fuseA: number }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
      {currents.map((a, i) => (
        <li key={i} className="grid grid-cols-[22px_minmax(0,1fr)_88px] items-center gap-2 text-xs">
          <span className="font-semibold text-foreground/80">L{i + 1}</span>
          <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-muted">
            <span
              className={cn("block h-full rounded-full", a > fuseA ? "bg-destructive" : "bg-foreground/60")}
              style={{ width: `${Math.min(100, (a / fuseA) * 100)}%` }}
            />
          </span>
          <span
            className={cn(
              "text-right tabular-nums",
              a > fuseA ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {t("protection.phaseCurrent", { amps: a.toFixed(1), fuse: fuseA })}
          </span>
        </li>
      ))}
    </ul>
  );
}
