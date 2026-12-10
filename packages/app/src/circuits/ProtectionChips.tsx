import type { Circuit, Plan } from "@wirepath/engine";
import { LockIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import {
  applyOrRefuse,
  breakerKey,
  formatBreaker,
  formatPhase,
  formatRcd,
  mcbChoices,
  meterName,
  phaseChoosable,
  rcdChoices,
  rcdValue,
  setRcd,
} from "./protection.ts";

/*
 * The protection chips on a Circuit card (PRD #256 story 38, prototype #233): the MCB, the
 * 30 mA protection (RCD n, RCBO, No RCD in red) and the phase, each a dropdown; a closed padlock
 * when the user set it (Locked). A Circuit on another Meter than the main one names it.
 */

const CHIP =
  "inline-flex h-5 items-center gap-1 rounded-[5px] bg-muted px-1.5 text-[11px] leading-4 font-semibold text-foreground/80 tabular-nums";

function ChipLock() {
  return (
    <HugeiconsIcon
      icon={LockIcon}
      strokeWidth={2.5}
      aria-hidden="true"
      data-locked="true"
      className="size-3 rounded-full bg-foreground p-0.5 text-background"
    />
  );
}

/** A chip that opens a dropdown of choices; picking one is one Plan edit. */
function ChoiceChip({
  label,
  text,
  locked,
  heading,
  value,
  choices,
  onPick,
  tone,
  wide = false,
}: {
  label: string;
  text: string;
  locked: boolean;
  heading: string;
  value: string;
  choices: readonly { value: string; text: ReactNode; className?: string }[];
  onPick: (value: string) => void;
  tone?: "safety";
  wide?: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={locked ? t("protection.chipLocked", { label }) : label}
            className={cn(
              CHIP,
              "hover:ring-1 hover:ring-foreground/20",
              tone === "safety" && "bg-destructive/10 text-destructive",
            )}
          />
        }
      >
        {text}
        {locked && <ChipLock />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className={wide ? "w-56" : "w-40"}>
        <DropdownMenuGroup>
          <DropdownMenuLabel>{heading}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={value} onValueChange={(v) => v !== value && onPick(String(v))}>
            {choices.map((c) => (
              <DropdownMenuRadioItem key={c.value} value={c.value} closeOnClick className={c.className}>
                {c.text}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The MCB choices, with the Circuit's own when it is none of them. */
export function breakerChoices(plan: Plan, breaker: Circuit["breaker"]) {
  const choices = mcbChoices(plan).map((m) => ({ ...m, poles: breaker.poles }));
  return choices.some((m) => breakerKey(m) === breakerKey(breaker)) ? choices : [breaker, ...choices];
}

export function ProtectionChips({ plan, circuit }: { plan: Plan; circuit: Circuit }) {
  const locked = (field: Circuit["lockedFields"][number]) => circuit.lockedFields.includes(field);
  const breaker = formatBreaker(circuit.breaker);
  const phase = formatPhase(circuit.phase);
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-protection-chips={circuit.id}>
      <ChoiceChip
        label={t("protection.breakerChip", { circuit: circuit.label, value: breaker })}
        text={breaker}
        locked={locked("breaker")}
        heading={t("protection.breaker")}
        value={breakerKey(circuit.breaker)}
        choices={breakerChoices(plan, circuit.breaker).map((m) => ({
          value: breakerKey(m),
          text: breakerKey(m),
        }))}
        onPick={(v) => {
          const m = breakerChoices(plan, circuit.breaker).find((x) => breakerKey(x) === v)!;
          applyOrRefuse({
            type: "setCircuitBreaker",
            circuitId: circuit.id,
            curve: m.curve,
            ratingA: m.ratingA,
          });
        }}
      />
      <ChoiceChip
        label={t("protection.rcdChip", { circuit: circuit.label, value: formatRcd(plan, circuit) })}
        text={formatRcd(plan, circuit)}
        locked={locked("rcd")}
        heading={t("protection.rcdHeading", { meter: meterName(circuit.meterId) })}
        value={rcdValue(circuit)}
        tone={circuit.rcd === "none" ? "safety" : undefined}
        wide
        choices={rcdChoices(plan, circuit).map((c) => ({
          value: c.value,
          className: c.value === "none" ? "text-destructive" : undefined,
          text: (
            <>
              {c.text}
              {c.count !== undefined && <span className="ml-auto text-muted-foreground">{c.count}</span>}
            </>
          ),
        }))}
        onPick={(v) => setRcd(circuit.id, v)}
      />
      {!phaseChoosable(plan, circuit) ? (
        <span className={cn(CHIP, "font-medium text-muted-foreground")}>{phase}</span>
      ) : (
        <ChoiceChip
          label={t("protection.phaseChip", { circuit: circuit.label, value: phase })}
          text={phase}
          locked={locked("phase")}
          heading={t("protection.phase")}
          value={String(circuit.phase)}
          choices={[1, 2, 3].map((n) => ({ value: String(n), text: `L${n}` }))}
          onPick={(v) =>
            applyOrRefuse({ type: "setCircuitPhase", circuitId: circuit.id, phase: Number(v) as 1 | 2 | 3 })
          }
        />
      )}
      {circuit.meterId !== "main" && (
        <span className={cn(CHIP, "bg-primary/10 text-primary")}>{meterName(circuit.meterId)}</span>
      )}
    </div>
  );
}
