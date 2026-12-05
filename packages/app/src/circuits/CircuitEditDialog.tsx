import { circuitSummary, feedsOfDevice, suggestedCircuits } from "@wirepath/engine";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import { sessionStore, useSession } from "../session/store.ts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CircuitLines } from "./CircuitLines.tsx";
import { CircuitMap } from "./CircuitMap.tsx";
import { SwitchLinksTab } from "./SwitchLinksTab.tsx";
import { circuitColors } from "./colors.ts";
import {
  draftCircuitId,
  draftEdits,
  initialPicked,
  previewDraft,
  saveSentence,
  type Draft,
  type Feeds,
} from "./draft.ts";

/** What to open: a Circuit to edit (on its Devices tab, or Switch links), or a new one of a kind. */
export type CircuitDialogTarget = { circuitId: string; tab?: DialogTab } | { newKind: Feeds };
type DialogTab = "devices" | "links";

export function CircuitEditDialog({
  target,
  onClose,
}: {
  target: CircuitDialogTarget | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[calc(100vh-3rem)] flex-col gap-0 overflow-hidden rounded-[14px] p-0 text-[13px] leading-5 sm:max-w-[min(64rem,calc(100vw-4rem))]">
        {target !== null && <Body key={JSON.stringify(target)} target={target} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function Body({ target, onClose }: { target: CircuitDialogTarget; onClose: () => void }) {
  const plan = useSession((s) => s.plan);
  const activeLevelId = useSession((s) => s.activeLevelId);
  const circuitId = "circuitId" in target ? target.circuitId : null;
  const existing = plan?.circuits.find((c) => c.id === circuitId);
  const summary = plan !== null && circuitId !== null ? circuitSummary(plan, circuitId) : undefined;
  const [kind, setKind] = useState<Feeds>(
    "newKind" in target ? target.newKind : summary?.feeds === "lights" ? "lights" : "sockets",
  );
  const [name, setName] = useState(existing === undefined ? "" : (summary?.name ?? ""));
  const [picked, setPicked] = useState<ReadonlySet<string>>(() =>
    plan === null ? new Set() : initialPicked(plan, circuitId),
  );
  const [tab, setTab] = useState<DialogTab>(
    "tab" in target && target.tab !== undefined ? target.tab : "devices",
  );
  const [links, setLinks] = useState<NonNullable<Draft["links"]>>({});
  const suggested = useMemo(
    () => (plan === null ? new Map<string, string>() : suggestedCircuits(plan)),
    [plan],
  );
  if (plan === null || (circuitId !== null && existing === undefined)) return null;

  const draft: Draft = { circuitId, kind, name, picked, links };
  const dedicated = summary !== undefined && summary.feeds !== "lights" && summary.feeds !== "sockets";
  // A lights Circuit lists its lights only: a switch follows the lights it turns on (Switch links).
  const candidates = plan.devices.filter((d) => {
    if (feedsOfDevice(plan, d) !== kind) return false;
    if (plan.catalog.deviceTypes.find((x) => x.id === d.type)?.kind === "switch") return false;
    const holder = plan.circuits.find((c) => c.deviceIds.includes(d.id));
    return holder === undefined || circuitSummary(plan, holder.id)?.feeds === kind;
  });
  const pinned = new Set(plan.circuits.flatMap((c) => c.pinnedDeviceIds));
  /** An unpinned member the tool suggests here: it cannot leave except by going to another Circuit. */
  const locked = (id: string) =>
    circuitId !== null &&
    existing!.deviceIds.includes(id) &&
    !pinned.has(id) &&
    suggested.get(id) === circuitId;

  const preview = previewDraft(plan, draft);
  const targetId = draftCircuitId(plan, preview, draft);
  const label = preview.circuits.find((c) => c.id === targetId)?.label ?? existing?.label ?? "";
  const sentence = saveSentence(plan, draft);
  const kindWord = t(kind === "lights" ? "circuits.edit.hintLight" : "circuits.edit.hintSocket");
  const holderLabel = (id: string) => plan.circuits.find((c) => c.deviceIds.includes(id))?.label;

  const toggle = (id: string) => {
    if (locked(id)) return;
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const save = () => {
    const edits = draftEdits(plan, draft);
    if (edits.length > 0) sessionStore.getState().applyEdit({ type: "batch", edits });
    onClose();
  };

  const rooms = new Map<string, typeof candidates>();
  for (const d of candidates) rooms.set(d.spaceId, [...(rooms.get(d.spaceId) ?? []), d]);
  const color = circuitId === null ? undefined : circuitColors(plan).get(circuitId);

  const deviceList = (
    <>
      <div className="flex items-baseline justify-between px-5 pt-4">
        <h3 className="font-semibold">
          {t(kind === "lights" ? "circuits.edit.listLights" : "circuits.edit.listSockets")}
        </h3>
        <span className="text-muted-foreground">
          {t("circuits.edit.onThisCount", { count: candidates.filter((d) => picked.has(d.id)).length })}
        </span>
      </div>
      <div className="px-3 pb-4">
        {[...rooms].map(([spaceId, devices]) => (
          <div
            key={spaceId}
            role="group"
            aria-label={plan.spaces.find((s) => s.id === spaceId)?.name}
            className="pt-2"
          >
            <div className="px-2 py-1 text-xs leading-4 font-semibold text-muted-foreground">
              {plan.spaces.find((s) => s.id === spaceId)?.name}
            </div>
            {devices.map((d, i) => {
              const type = plan.catalog.deviceTypes.find((x) => x.id === d.type)!;
              const on = picked.has(d.id);
              const here = existing?.deviceIds.includes(d.id) === true;
              const from = holderLabel(d.id);
              const after = preview.circuits.find((c) => c.deviceIds.includes(d.id))?.label;
              const tag =
                on && !here && from !== undefined
                  ? t("circuits.edit.movesFrom", { circuit: from })
                  : !on && here
                    ? after === existing?.label
                      ? t("circuits.edit.unpinned")
                      : t("circuits.edit.goesTo", { circuit: after ?? "?" })
                    : null;
              const name = devices.length === 1 ? type.name : `${type.name} ${i + 1}`;
              return (
                <Tooltip key={d.id}>
                  <TooltipTrigger
                    render={
                      <label
                        className={cn(
                          "flex min-h-8 items-center gap-2.5 rounded-md px-2 py-1",
                          tag !== null && "bg-muted",
                          locked(d.id) ? "opacity-70" : "cursor-pointer",
                        )}
                      />
                    }
                  >
                    <Checkbox checked={on} disabled={locked(d.id)} onCheckedChange={() => toggle(d.id)} />
                    <span className="flex-1">{name}</span>
                    {tag !== null && (
                      <span className="rounded-full bg-foreground px-2 text-xs leading-5 font-medium text-background">
                        {tag}
                      </span>
                    )}
                  </TooltipTrigger>
                  {(locked(d.id) || (from !== undefined && !here)) && (
                    <TooltipContent>
                      {locked(d.id)
                        ? t("circuits.edit.suggestedHere")
                        : t("circuits.edit.nowOn", { circuit: from! })}
                    </TooltipContent>
                  )}
                </Tooltip>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );

  return (
    <>
      <header className="flex h-16 shrink-0 items-center gap-3 border-b pr-14 pl-6">
        <DialogTitle className="sr-only">
          {circuitId === null
            ? t("circuits.edit.newTitle")
            : t("circuits.edit.title", { circuit: `${existing!.label} ${summary?.name ?? ""}` })}
        </DialogTitle>
        <DialogDescription className="sr-only">{t("circuits.edit.description")}</DialogDescription>
        <span
          className={cn(
            "inline-flex h-[18px] shrink-0 items-center gap-1 rounded-[5px] bg-muted px-1.5 text-[11px] leading-4 font-semibold text-foreground/80 tabular-nums",
            circuitId === null && "bg-transparent ring-1 ring-border ring-dashed",
          )}
        >
          {color !== undefined && (
            <span aria-hidden="true" className="size-1.5 rounded-full" style={{ backgroundColor: color }} />
          )}
          {label}
        </span>
        <Input
          value={name}
          aria-label={t("circuits.edit.name")}
          placeholder={t(
            kind === "lights"
              ? "circuits.edit.namePlaceholderLights"
              : "circuits.edit.namePlaceholderSockets",
          )}
          onChange={(e) => setName(e.target.value)}
          autoFocus={circuitId === null}
          className="h-[34px] flex-1 px-2.5 text-[15px] font-semibold md:text-[15px]"
        />
        <span className="ml-3 flex items-center gap-2">
          <span className="text-muted-foreground">{t("circuits.edit.feeds")}</span>
          {dedicated ? (
            <span className="flex h-[30px] items-center rounded-lg bg-muted px-3 font-medium">
              {t("circuits.edit.oneAppliance")}
            </span>
          ) : (
            <Tooltip>
              <TooltipTrigger render={<span className="inline-flex" />}>
                <span
                  role="group"
                  aria-label={t("circuits.edit.feeds")}
                  className="flex h-[30px] rounded-lg bg-muted p-[3px]"
                >
                  {(["sockets", "lights"] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={kind === k}
                      disabled={circuitId !== null}
                      onClick={() => {
                        setKind(k);
                        setPicked(new Set());
                      }}
                      className="h-6 rounded-md px-3 text-[13px] text-muted-foreground disabled:cursor-default aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm dark:aria-pressed:bg-input/40"
                    >
                      {t(k === "lights" ? "circuits.lights" : "circuits.sockets")}
                    </button>
                  ))}
                </span>
              </TooltipTrigger>
              {circuitId !== null && <TooltipContent>{t("circuits.edit.feedsFixed")}</TooltipContent>}
            </Tooltip>
          )}
        </span>
      </header>

      {dedicated && (
        <p className="px-6 py-5 text-muted-foreground">
          {t(summary?.feeds === "direct" ? "circuits.edit.fixedDirect" : "circuits.edit.fixedDedicated")}
        </p>
      )}
      {!dedicated && (
        <div
          className={cn(
            "grid min-h-0 flex-1",
            kind === "lights" && tab === "links"
              ? "grid-cols-[minmax(0,1fr)_minmax(0,44rem)]"
              : "grid-cols-[minmax(0,1fr)_340px]",
          )}
        >
          <section className="flex min-h-0 flex-col gap-3 overflow-y-auto border-r bg-muted/40 px-6 py-5 dark:bg-muted/20">
            <p className="text-muted-foreground">{t("circuits.edit.hint", { kind: kindWord })}</p>
            {activeLevelId !== null && (
              <CircuitMap
                plan={plan}
                levelId={activeLevelId}
                devices={candidates}
                picked={picked}
                onToggle={toggle}
                overlay={
                  targetId === null
                    ? undefined
                    : (unit) => (
                        <CircuitLines
                          plan={preview}
                          circuitId={targetId}
                          levelId={activeLevelId}
                          unit={unit}
                        />
                      )
                }
              />
            )}
            <p className="flex gap-4 text-xs text-muted-foreground">
              <span>{t("circuits.edit.onThis")}</span>
              <span>{t("circuits.edit.onOther")}</span>
            </p>
          </section>
          {kind === "lights" ? (
            <section className="flex min-h-0 flex-col overflow-y-auto">
              <Tabs value={tab} onValueChange={(v) => setTab(v as DialogTab)} className="min-h-0 gap-0">
                <div className="px-5 pt-4">
                  <TabsList className="w-full">
                    <TabsTrigger value="devices">{t("circuits.edit.tabDevices")}</TabsTrigger>
                    <TabsTrigger value="links">{t("circuits.edit.tabLinks")}</TabsTrigger>
                  </TabsList>
                </div>
                <TabsContent value="devices" aria-label={t("circuits.edit.listLights")}>
                  {deviceList}
                </TabsContent>
                <TabsContent value="links">
                  <SwitchLinksTab plan={plan} picked={picked} links={links} onLinks={setLinks} />
                </TabsContent>
              </Tabs>
            </section>
          ) : (
            <section
              className="flex min-h-0 flex-col overflow-y-auto"
              aria-label={t("circuits.edit.listSockets")}
            >
              {deviceList}
            </section>
          )}
        </div>
      )}

      <DialogFooter className="m-0 h-16 shrink-0 flex-row items-center gap-2 border-t bg-transparent px-6 py-0 sm:justify-start">
        <span
          className={cn(
            "mr-auto min-w-0 truncate text-foreground/80",
            sentence === undefined && "text-muted-foreground",
          )}
          role="status"
        >
          {sentence === undefined ? (
            t("circuits.edit.nothing", { kind: kindWord })
          ) : (
            <>
              <b className="font-semibold text-foreground">{t("circuits.edit.saveLead")}</b>
              {` ${sentence}`}
            </>
          )}
        </span>
        {existing?.user === true && (
          <Button
            variant="ghost"
            className="h-8 text-[13px] text-destructive hover:text-destructive"
            onClick={() => {
              sessionStore.getState().applyEdit({ type: "deleteCircuit", circuitId: existing.id });
              onClose();
            }}
          >
            {t("circuits.edit.delete")}
          </Button>
        )}
        <Button variant="outline" className="h-8 text-[13px]" onClick={onClose}>
          {t("circuits.edit.cancel")}
        </Button>
        <Button
          className="h-8 text-[13px]"
          disabled={sentence === undefined && circuitId !== null}
          onClick={save}
        >
          {t(circuitId === null ? "circuits.edit.create" : "circuits.edit.save")}
        </Button>
      </DialogFooter>
    </>
  );
}
