// PROTOTYPE (throwaway, branch prototype/circuits-protection, ticket #233): the shared pieces.
// Variant pill, the top-bar Warnings (n) button and its right drawer, the protection line on a
// Circuits card, the Circuit / RCD / Meter panels for the diagram's docked inspector.
import {
  Alert02Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Cancel01Icon,
  SquareLock02Icon,
  SquareUnlock02Icon,
  ShieldEnergyIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { sessionStore, useSession } from "../session/store.ts";
import { activateWarning } from "../warnings/activate.ts";
import { useWarningEntries } from "../warnings/useWarnings.ts";
import { layoutStore } from "../workbench/layoutStore.ts";
import {
  fmtKw,
  fmtMcb,
  fmtPhase,
  METERS,
  protection,
  protoStore,
  rcdName,
  useProto,
  VARIANTS,
  type CircuitProtection,
  type Field,
  type Protection,
  type ProtoWarning,
} from "./model.ts";

export function useProtection(): Protection | null {
  const plan = useSession((s) => s.plan);
  const s = useProto();
  return plan === null ? null : protection(plan, s);
}

/* ---------- Variant pill ---------- */

export function VariantPill() {
  const variant = useProto((s) => s.variant);
  const tab = useSession(() => layoutStore.getState().tab);
  const i = VARIANTS.findIndex((v) => v.key === variant);
  const go = (d: number) => protoStore.getState().setVariant(VARIANTS[(i + d + VARIANTS.length) % VARIANTS.length]!.key);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (!e.altKey || el.closest("input,textarea,select,[contenteditable]")) return;
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  void tab;
  return (
    <div className="fixed bottom-12 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-foreground px-1.5 py-1 text-xs text-background shadow-lg">
      <button type="button" className="grid size-6 place-items-center rounded-full hover:bg-background/15" onClick={() => go(-1)} aria-label="Previous variant">
        <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} className="size-3.5" />
      </button>
      <span className="px-2 font-medium tabular-nums">
        Diagram {variant} · {VARIANTS[i]!.name}
      </span>
      <button type="button" className="grid size-6 place-items-center rounded-full hover:bg-background/15" onClick={() => go(1)} aria-label="Next variant">
        <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-3.5" />
      </button>
      <span className="pr-2 pl-1 text-background/60">Alt ← →</span>
    </div>
  );
}

/* ---------- Severity, locks ---------- */

export function SeverityIcon({ severity, className }: { severity: ProtoWarning["severity"]; className?: string }) {
  return (
    <HugeiconsIcon
      icon={severity === "safety" ? ShieldEnergyIcon : Alert02Icon}
      strokeWidth={2}
      className={cn("size-3.5 shrink-0", severity === "safety" ? "text-destructive" : "text-warning", className)}
    />
  );
}

export function Unverified() {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span className="inline-flex h-4 shrink-0 items-center rounded-sm border border-dashed border-foreground/30 px-1 text-[10px] leading-3 font-medium tracking-wide text-muted-foreground uppercase" />
        }
      >
        Unverified
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        This rule's numbers are not yet confirmed for this project. Confirm them in Project settings → Rules.
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * The lock on a field. Closed: you set it, so the suggestion keeps it (hover shows the open lock,
 * click unlocks). Open (only where `value` is given, in the Inspector): the suggestion's value;
 * click locks it as it is.
 */
export function LockMark({ field, circuitId, locked = true, value }: { field: Field; circuitId: string; locked?: boolean; value?: unknown }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role="button"
            tabIndex={0}
            aria-label={locked ? "Locked. Click to unlock." : "Unlocked. Click to lock."}
            aria-pressed={locked}
            className={cn(
              "group/lock ml-0.5 grid shrink-0 cursor-pointer place-items-center rounded-full",
              value === undefined ? "size-3.5" : "size-6 rounded-md hover:bg-muted",
              value === undefined && "bg-foreground text-background hover:bg-foreground/70",
              value !== undefined && (locked ? "text-foreground" : "text-muted-foreground/60 hover:text-foreground"),
            )}
            onClick={(e) => {
              e.stopPropagation();
              if (locked) protoStore.getState().unlock(circuitId, field);
              else protoStore.getState().set(field, circuitId, value);
            }}
          />
        }
      >
        {locked ? (
          <>
            <HugeiconsIcon icon={SquareLock02Icon} strokeWidth={2.5} className={cn(value === undefined ? "size-2.5" : "size-3.5", "group-hover/lock:hidden")} />
            <HugeiconsIcon icon={SquareUnlock02Icon} strokeWidth={2.5} className={cn(value === undefined ? "size-2.5" : "size-3.5", "hidden group-hover/lock:block")} />
          </>
        ) : (
          <HugeiconsIcon icon={SquareUnlock02Icon} strokeWidth={2} className="size-3.5" />
        )}
      </TooltipTrigger>
      <TooltipContent>
        {locked
          ? "Locked: you set it, so the suggestion keeps it. Click to unlock."
          : "Unlocked: the suggestion may change it. Click to lock it as it is."}
      </TooltipContent>
    </Tooltip>
  );
}

/** Tone of a voltage drop against the 3 % limit. */
export const dropTone = (pct: number | null) =>
  pct === null ? "text-muted-foreground" : pct > 3 ? "text-warning-foreground font-semibold" : pct > 2.4 ? "text-foreground" : "text-muted-foreground";

export const fmtDrop = (pct: number | null) => (pct === null ? "ΔU –" : `ΔU ${pct.toFixed(1)} %`);
export const fmtLen = (m: number | null) => (m === null ? "not routed" : `${Math.round(m)} m`);

/* ---------- Editing chips (dropdowns) ---------- */

const MCBS = [
  { curve: "B", ratingA: 10 },
  { curve: "B", ratingA: 16 },
  { curve: "B", ratingA: 20 },
  { curve: "C", ratingA: 16 },
  { curve: "B", ratingA: 25 },
] as const;

function Chip({ children, tone, className }: { children: ReactNode; tone?: "red"; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1 rounded-[5px] bg-muted px-1.5 text-[11px] leading-4 font-semibold text-foreground/80 tabular-nums",
        tone === "red" && "bg-destructive/12 text-destructive",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function McbChip({ c }: { c: CircuitProtection }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<button type="button" className="rounded-[5px] hover:ring-1 hover:ring-foreground/20" />}>
        <Chip>
          {fmtMcb(c.mcb)}
          {c.locked.includes("mcb") && <LockMark field="mcb" circuitId={c.circuitId} />}
        </Chip>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Breaker (MCB)</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={`${c.mcb.curve}${c.mcb.ratingA}`}
            onValueChange={(v) => {
              const m = MCBS.find((m) => `${m.curve}${m.ratingA}` === v)!;
              protoStore.getState().set("mcb", c.circuitId, { ...m, poles: c.mcb.poles });
            }}
          >
            {MCBS.map((m) => (
              <DropdownMenuRadioItem key={`${m.curve}${m.ratingA}`} value={`${m.curve}${m.ratingA}`}>
                {m.curve}
                {m.ratingA}
                {c.mcb.poles === 3 ? " 3P" : ""}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function RcdChip({ c, p }: { c: CircuitProtection; p: Protection }) {
  const rcbo = useProto((s) => s.rcbo);
  const meter = METERS.find((m) => m.id === c.meterId)!;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<button type="button" className="rounded-[5px] hover:ring-1 hover:ring-foreground/20" />}>
        <Chip tone={c.rcdId === "none" ? "red" : undefined}>
          {rcdName(p, c.rcdId)}
          {c.locked.includes("rcd") && <LockMark field="rcd" circuitId={c.circuitId} />}
        </Chip>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>30 mA protection · {meter.short}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={String(c.rcdId)}
            onValueChange={(v) => protoStore.getState().set("rcd", c.circuitId, v === "null" ? null : v)}
          >
            {!rcbo &&
              p.rcds
                .filter((r) => r.meterId === c.meterId)
                .map((r) => (
                  <DropdownMenuRadioItem key={r.id} value={r.id}>
                    {r.label}
                    <span className="ml-auto text-muted-foreground">
                      {p.circuits.filter((x) => x.rcdId === r.id).length} / 6
                    </span>
                  </DropdownMenuRadioItem>
                ))}
            <DropdownMenuRadioItem value="null">RCBO (own)</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="none" className="text-destructive">
              No RCD
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PhaseChip({ c }: { c: CircuitProtection }) {
  const meter = METERS.find((m) => m.id === c.meterId)!;
  if (c.phase === "3P" || meter.phases === 1)
    return <Chip className="font-medium text-muted-foreground">{fmtPhase(c.phase)}</Chip>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<button type="button" className="rounded-[5px] hover:ring-1 hover:ring-foreground/20" />}>
        <Chip>
          {fmtPhase(c.phase)}
          {c.locked.includes("phase") && <LockMark field="phase" circuitId={c.circuitId} />}
        </Chip>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-40">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Phase</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={String(c.phase)} onValueChange={(v) => protoStore.getState().set("phase", c.circuitId, Number(v))}>
            {[1, 2, 3].map((n) => (
              <DropdownMenuRadioItem key={n} value={String(n)}>
                L{n}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The protection chips and the numbers, on one line (Circuits card, diagram row). */
export function ProtectionLine({ c, p, compact = false }: { c: CircuitProtection; p: Protection; compact?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs leading-4">
      <McbChip c={c} />
      <RcdChip c={c} p={p} />
      <PhaseChip c={c} />
      {c.meterId !== "main" && <Chip className="bg-primary/10 text-primary">Night meter</Chip>}
      <span className="ml-1 text-muted-foreground tabular-nums">
        {fmtKw(c.loadW)}
        {!compact && <> · {fmtLen(c.lengthM)}</>}
        {" · "}
        <span className={dropTone(c.dropPct)}>{fmtDrop(c.dropPct)}</span>
      </span>
    </div>
  );
}

/* ---------- Warning rows ---------- */

export function WarningRow({ w, className, showDetail = false }: { w: ProtoWarning; className?: string; showDetail?: boolean }) {
  return (
    <div
      role="note"
      className={cn(
        "flex flex-col gap-1 rounded-lg px-3 py-2",
        w.severity === "safety" ? "bg-destructive/10 dark:bg-destructive/20" : "bg-warning/15 dark:bg-warning/20",
        className,
      )}
    >
      <div className="flex items-start gap-2">
        <SeverityIcon severity={w.severity} className="mt-[3px]" />
        <span className={cn("min-w-0 flex-1", w.severity === "safety" ? "text-destructive" : "text-warning-foreground")}>
          {w.severity === "safety" && <span className="font-semibold">Safety · </span>}
          {w.text}
        </span>
        {w.unverified && <Unverified />}
      </div>
      {showDetail && w.detail && <p className="ml-[22px] text-xs leading-4 text-muted-foreground">{w.detail}</p>}
      <div className="ml-[22px] flex flex-wrap gap-x-3">
        {w.fixes.map((f) => (
          <Button
            key={f.label}
            variant="link"
            size="sm"
            className="h-auto px-0 font-semibold text-foreground underline decoration-foreground/25 underline-offset-[3px] hover:decoration-foreground"
            onClick={f.apply}
          >
            {f.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

export const warningsFor = (p: Protection, circuitId: string) =>
  p.warnings.filter((w) => w.circuitIds.includes(circuitId));

/* ---------- Top bar: Warnings (n) and its drawer ---------- */

export function WarningsButton() {
  const p = useProtection();
  const plan = useWarningEntries();
  if (p === null) return null;
  const n = p.warnings.length + plan.length;
  const safety = p.warnings.some((w) => w.severity === "safety");
  return (
    <Button
      variant="ghost"
      className={cn("gap-1.5", safety ? "text-destructive hover:text-destructive" : n > 0 && "text-warning-foreground")}
      onClick={() => protoStore.getState().setWarningsOpen(!protoStore.getState().warningsOpen)}
    >
      <SeverityIcon severity={safety ? "safety" : "warning"} className={n === 0 ? "text-muted-foreground" : undefined} />
      Warnings
      <span
        className={cn(
          "rounded-full px-1.5 text-xs leading-5 font-semibold tabular-nums",
          safety ? "bg-destructive text-white" : n > 0 ? "bg-warning/25" : "bg-muted",
        )}
      >
        {n}
      </span>
    </Button>
  );
}

export function WarningsDrawer() {
  const open = useProto((s) => s.warningsOpen);
  const verified = useProto((s) => s.verified);
  const p = useProtection();
  const planEntries = useWarningEntries();
  if (p === null) return null;
  const kinds = new Map<string, ProtoWarning[]>();
  for (const w of p.warnings) kinds.set(w.kind, [...(kinds.get(w.kind) ?? []), w]);
  for (const e of planEntries) {
    const kind = e.text;
    const where = e.warning.objectIds
      .map((id) => sessionPlanName(id))
      .filter((x) => x !== null)
      .slice(0, 2)
      .join(", ");
    kinds.set(kind, [
      ...(kinds.get(kind) ?? []),
      {
        key: e.key,
        kind,
        severity: "warning",
        text: where === "" ? e.text : where,
        circuitIds: [],
        unverified: false,
        fixes: [
          {
            label: "Show on plan",
            apply: () => {
              activateWarning(e, sessionStore);
              layoutStore.getState().setTab("plan");
            },
          },
        ],
      },
    ]);
  }
  const groups = [...kinds.entries()].sort(
    (a, b) => Number(b[1].some((w) => w.severity === "safety")) - Number(a[1].some((w) => w.severity === "safety")),
  );
  const total = p.warnings.length + planEntries.length;
  return (
    <Drawer
      open={open}
      onOpenChange={(next, details) => {
        if (next || details.reason === "close-press" || details.reason === "swipe") protoStore.getState().setWarningsOpen(next);
      }}
      modal={false}
      disablePointerDismissal
      swipeDirection="right"
    >
      <DrawerContent
        initialFocus={false}
        finalFocus={false}
        className="top-(--bar-h)! bottom-(--status-h)! w-[24rem]! rounded-none border-0 border-l border-border shadow-lg [--drawer-inset:0px] dark:border-border"
      >
        <div className="flex h-11 shrink-0 items-center justify-between border-b pr-1 pl-4">
          <DrawerTitle className="text-sm font-semibold">Warnings ({total})</DrawerTitle>
          <DrawerClose render={<Button variant="ghost" size="icon-sm" aria-label="Close" />}>
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
          </DrawerClose>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto text-[13px] leading-5">
          {!verified && (
            <div className="flex items-center gap-3 border-b bg-muted/40 px-4 py-2.5 text-xs leading-4 text-muted-foreground">
              <span className="flex-1">
                Rules marked <Unverified /> use numbers not yet confirmed for this project.
              </span>
              <Button size="sm" variant="outline" onClick={() => protoStore.getState().setVerified(true)}>
                Confirm rules
              </Button>
            </div>
          )}
          {groups.map(([kind, ws]) => (
            <section key={kind} className="border-b px-4 py-3">
              <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold text-foreground/80">
                <SeverityIcon severity={ws.some((w) => w.severity === "safety") ? "safety" : "warning"} />
                {kind}
                <span className="font-normal text-muted-foreground">{ws.length}</span>
              </h3>
              <div className="flex flex-col gap-1.5">
                {ws.map((w) => (
                  <WarningRow key={w.key} w={w} showDetail />
                ))}
              </div>
            </section>
          ))}
          {total === 0 && <p className="p-6 text-center text-muted-foreground">No Warnings.</p>}
        </div>
      </DrawerContent>
    </Drawer>
  );
}

/* ---------- Docked inspector panels ---------- */

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-2 text-[13px] leading-5">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex min-w-0 items-center gap-1.5">{children}</span>
    </div>
  );
}

function PanelSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 border-b px-4 py-3.5">
      <h3 className="text-xs leading-4 font-semibold text-foreground/80">{title}</h3>
      {children}
    </section>
  );
}

export function CircuitPanel({ c, p, onClose, children }: { c: CircuitProtection; p: Protection; onClose: () => void; children?: ReactNode }) {
  const rcbo = useProto((s) => s.rcbo);
  const meter = METERS.find((m) => m.id === c.meterId)!;
  const ws = warningsFor(p, c.circuitId);
  const sel = (field: Field, value: string, options: [string, string][], onChange: (v: string) => void) => (
    <>
      <NativeSelect size="sm" value={value} onChange={(e) => onChange(e.target.value)} className="w-full">
        {options.map(([v, l]) => (
          <NativeSelectOption key={v} value={v}>
            {l}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <LockMark
        field={field}
        circuitId={c.circuitId}
        locked={c.locked.includes(field)}
        value={{ meter: c.meterId, rcd: c.rcdId, mcb: c.mcb, phase: c.phase }[field]}
      />
    </>
  );
  return (
    <>
      <header className="flex items-start gap-2.5 border-b px-4 pt-4 pb-3.5">
        <span className="grid h-8 shrink-0 place-items-center rounded-lg bg-muted px-2 text-xs font-semibold">{c.label}</span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm leading-5 font-semibold">{c.name}</h2>
          <p className="mt-0.5 text-xs leading-4 text-muted-foreground">
            {meter.name} · {fmtMcb(c.mcb)} · {rcdName(p, c.rcdId)} · {fmtPhase(c.phase)}
          </p>
        </div>
        <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={onClose} aria-label="Close">
          <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.75} />
        </Button>
      </header>
      {ws.length > 0 && (
        <div className="flex flex-col gap-1.5 border-b px-3 py-3">
          {ws.map((w) => (
            <WarningRow key={w.key} w={w} showDetail />
          ))}
        </div>
      )}
      <PanelSection title="Protection">
        <Row label="Meter">
          {sel("meter", c.meterId, METERS.map((m) => [m.id, m.name]), (v) => protoStore.getState().set("meter", c.circuitId, v))}
        </Row>
        <Row label="30 mA">
          {sel(
            "rcd",
            String(c.rcdId),
            [
              ...(!rcbo ? p.rcds.filter((r) => r.meterId === c.meterId).map((r) => [r.id, `${r.label} · ${r.ratingA} A ${r.poles}P type A`] as [string, string]) : []),
              ["null", "RCBO (own)"],
              ["none", "No RCD"],
            ],
            (v) => protoStore.getState().set("rcd", c.circuitId, v === "null" ? null : v),
          )}
        </Row>
        <Row label="Breaker">
          {sel(
            "mcb",
            `${c.mcb.curve}${c.mcb.ratingA}`,
            MCBS.map((m) => [`${m.curve}${m.ratingA}`, `${m.curve}${m.ratingA}${c.mcb.poles === 3 ? " 3P" : ""}`]),
            (v) => {
              const m = MCBS.find((m) => `${m.curve}${m.ratingA}` === v)!;
              protoStore.getState().set("mcb", c.circuitId, { ...m, poles: c.mcb.poles });
            },
          )}
        </Row>
        <Row label="Phase">
          {c.phase === "3P" || meter.phases === 1 ? (
            <span className="text-muted-foreground">{fmtPhase(c.phase)}</span>
          ) : (
            sel("phase", String(c.phase), [["1", "L1"], ["2", "L2"], ["3", "L3"]], (v) => protoStore.getState().set("phase", c.circuitId, Number(v)))
          )}
        </Row>
        {c.locked.length > 0 && (
          <Button variant="ghost" size="sm" className="-ml-2 self-start" onClick={() => protoStore.getState().unlock(c.circuitId)}>
            Unlock all ({c.locked.length} locked)
          </Button>
        )}
      </PanelSection>
      <PanelSection title="Load and voltage drop">
        <Row label="Assessed load">
          <span className="tabular-nums">
            {fmtKw(c.loadW)} · {c.currentA.toFixed(1)} A
          </span>
        </Row>
        <Row label="Outlets">
          <span className="tabular-nums">{c.outlets} / 6</span>
        </Row>
        <Row label="Routed length">
          <span className="tabular-nums">{fmtLen(c.lengthM)}</span>
          <span className="text-xs text-muted-foreground">to the farthest device</span>
        </Row>
        <Row label="Voltage drop">
          <span className={cn("tabular-nums", dropTone(c.dropPct))}>{c.dropPct === null ? "–" : `${c.dropPct.toFixed(2)} %`}</span>
          <span className="text-xs text-muted-foreground">limit 3 %</span>
        </Row>
        {c.dropPct !== null && (
          <p className="rounded-md bg-muted/50 px-2 py-1.5 font-mono text-[11px] leading-4 text-muted-foreground">
            {c.phase === "3P" ? 1 : 2} × 0.0225 / {c.crossSectionMm2} mm² × {c.lengthM!.toFixed(1)} m × {c.currentA.toFixed(1)} A / 230 V
          </p>
        )}
      </PanelSection>
      {children}
    </>
  );
}

export function MeterPanel({ meterId, p, onClose }: { meterId: string; p: Protection; onClose: () => void }) {
  const m = METERS.find((x) => x.id === meterId)!;
  const load = p.phaseLoadA[m.id] ?? [0, 0, 0];
  const on = p.circuits.filter((c) => c.meterId === m.id);
  return (
    <>
      <header className="flex items-start gap-2.5 border-b px-4 pt-4 pb-3.5">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">{m.name}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {m.phases === 3 ? "3-phase" : "1-phase"} · main fuse {m.mainFuseA} A · {on.length} Circuits
          </p>
        </div>
        <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={onClose} aria-label="Close">
          <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.75} />
        </Button>
      </header>
      <PanelSection title="Phases">
        <PhaseBars load={m.phases === 3 ? load : [load[0], 0, 0]} fuse={m.mainFuseA} phases={m.phases} />
      </PanelSection>
      <PanelSection title="In the BOM for this Meter">
        <Row label="Main switch">{m.phases === 3 ? "40 A 3P+N" : "40 A 1P+N"}</Row>
        <Row label="SPD">{m.phases === 3 ? "Type 1+2, 3P+N" : "Type 1+2, 1P+N"}</Row>
        <Row label="RCDs">{p.rcds.filter((r) => r.meterId === m.id).length}</Row>
      </PanelSection>
      <p className="px-4 py-3 text-xs leading-4 text-muted-foreground">Edit Meters in Project settings → Supply.</p>
    </>
  );
}

export function PhaseBars({ load, fuse, phases }: { load: readonly number[]; fuse: number; phases: 1 | 3 }) {
  return (
    <div className="flex flex-col gap-1.5">
      {load.slice(0, phases).map((a, i) => (
        <div key={i} className="grid grid-cols-[22px_minmax(0,1fr)_52px] items-center gap-2 text-xs">
          <span className="font-semibold text-foreground/80">L{i + 1}</span>
          <span className="h-1.5 overflow-hidden rounded-full bg-muted">
            <span
              className={cn("block h-full rounded-full", a > fuse ? "bg-destructive" : "bg-foreground/60")}
              style={{ width: `${Math.min(100, (a / fuse) * 100)}%` }}
            />
          </span>
          <span className="text-right text-muted-foreground tabular-nums">
            {a.toFixed(1)} A
          </span>
        </div>
      ))}
    </div>
  );
}

export function RcdBomSwitch() {
  const rcbo = useProto((s) => s.rcbo);
  return (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      <Switch checked={rcbo} onCheckedChange={(v) => protoStore.getState().setRcbo(v)} size="sm" />
      RCBO per Circuit
    </label>
  );
}

/** Joints in a box (fake from what is in it), for the box Inspector. */
export function JointsSection({ devices, circuitLights }: { devices: number; circuitLights: boolean }) {
  const ways = devices + 1;
  const wago = (n: number) => (n <= 2 ? "Wago 2" : n <= 3 ? "Wago 3" : "Wago 5");
  const rows: [string, string][] = [
    ["N", wago(ways)],
    ["PE", wago(ways)],
    [circuitLights ? "L (feed + switches)" : "L", wago(ways)],
  ];
  if (circuitLights) rows.push(["Ls (switched)", wago(devices)]);
  if (ways > 5) rows.forEach((r) => (r[1] = "Wago 5 + Wago 3, jumper"));
  const counts = new Map<string, number>();
  for (const [, w] of rows) counts.set(w, (counts.get(w) ?? 0) + 1);
  return (
    <PanelSection title="Joints in this box">
      <p className="text-[13px] font-medium">
        {[...counts].map(([w, n]) => `${n}× ${w}`).join(" · ")}
      </p>
      <div className="flex flex-col gap-0.5">
        {rows.map(([role, w]) => (
          <div key={role} className="grid grid-cols-[120px_minmax(0,1fr)] text-xs text-muted-foreground">
            <span>{role}</span>
            <span>{w}</span>
          </div>
        ))}
      </div>
    </PanelSection>
  );
}

/** A device or Circuit named for a Warning row: "Light · Garage". */
function sessionPlanName(id: string): string | null {
  const plan = sessionStore.getState().plan;
  if (plan === null) return null;
  const d = plan.devices.find((x) => x.id === id);
  if (d) {
    const type = plan.catalog.deviceTypes.find((t) => t.id === d.type);
    const room = plan.spaces.find((s) => s.id === d.spaceId)?.name;
    return `${type?.name ?? "Device"} · ${room ?? ""}`;
  }
  const c = plan.circuits.find((x) => x.id === id);
  if (c) return c.label;
  return null;
}
