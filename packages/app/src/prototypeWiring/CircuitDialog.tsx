// PROTOTYPE (throwaway, branch prototype/circuit-list-shadcn), round 8: the New / Edit circuit
// dialog, rebuilt to the approved still (prototypes/circuit-redesign/stills/edit.png).
//   Header: the code, the name, Feeds, close.
//   Left: a big plan map that draws the route from the board, box to box (new links dashed);
//   filled dots are on this circuit, hollow ones elsewhere; click one to add or remove it.
//   Right: the checkbox list by room; only a device that moves is tagged. A lights circuit adds a
//   "Switch links" tab: the switch-by-light grid.
//   Footer: one sentence saying what Save does.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert02Icon, ArrowRight01Icon, Cancel01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { labelPoint } from "../canvas/geometry.ts";
import { useSession } from "../session/store.ts";
import type { Point } from "../view/matrix.ts";
import { sentence, showOnPlan, type Placed } from "./addSwitch.ts";
import { AddSwitchButton } from "./AddSwitchUi.tsx";
import { andList, CodeChip, DeviceIcon, devPhrase, Tip } from "./parts.tsx";
import { computeTopology, UNASSIGNED, type TDevice, type Topology, type WiringEdits } from "./topology.ts";
import { actions, useWiring, wiringStore } from "./wiringStore.ts";

const DRAFT = "uc-draft";
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** `dialog` is a Circuit id, "new", or "new:lights". */
export function CircuitDialog({
  t,
  circuitId,
  open,
}: {
  t: Topology;
  circuitId: string | null;
  open: boolean;
}) {
  const close = () => wiringStore.getState().set({ dialog: null, dialogTab: "devices" });
  // Keyed on the tab asked for, so "Link switches" always opens on Switch links, even over an open body.
  const tab = useWiring((st) => st.dialogTab);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[calc(100vh-3rem)] flex-col gap-0 overflow-hidden rounded-[14px] p-0 text-[13px] leading-5 sm:max-w-[min(72rem,calc(100vw-4rem))]"
      >
        {open && circuitId !== null && (
          <DialogBody key={`${circuitId}:${tab}`} t={t} dialog={circuitId} close={close} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function DialogBody({ t, dialog, close }: { t: Topology; dialog: string; close: () => void }) {
  const plan = useSession((st) => st.plan);
  const levelId = useSession((st) => st.activeLevelId);
  const edits = useWiring((st) => st.edits);
  const startTab = useWiring((st) => st.dialogTab);
  const isNew = dialog.startsWith("new");
  const c = isNew ? undefined : t.circuits.find((x) => x.id === dialog);
  const fixed = c !== undefined && (c.kind === "direct" || c.kind === "dedicated");
  const [kind, setKind] = useState<"lights" | "sockets">(
    c?.kind === "lights" || dialog === "new:lights" ? "lights" : "sockets",
  );
  const [name, setName] = useState(c?.name ?? "");
  const [tab, setTabState] = useState<"devices" | "links">(startTab);
  const devKind = kind === "lights" ? "light" : "socket";
  const initial = useMemo(
    () => new Set(c?.deviceIds.filter((id) => t.devices.get(id)?.kind === devKind) ?? []),
    [c, t, devKind],
  );
  const [picked, setPicked] = useState<Set<string>>(initial);
  const [last, setLast] = useState<string | null>(null);
  const [links, setLinks] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(t.gangs.map((g) => [`${g.switchId}:${g.gang}`, g.lightIds])),
  );
  // A switch added from the grid joins the draft with what the tool proposes for it.
  useEffect(() => {
    const missing = t.gangs.filter((g) => links[`${g.switchId}:${g.gang}`] === undefined);
    if (missing.length > 0)
      setLinks((l) => ({
        ...l,
        ...Object.fromEntries(missing.map((g) => [`${g.switchId}:${g.gang}`, g.lightIds])),
      }));
  }, [t, links]);
  const toggle = (id: string) => {
    setLast(id);
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  // The draft as wiring edits, so the map shows what Save would give.
  const targetId = c?.id ?? DRAFT;
  const draftLabel = useMemo(() => {
    const prefix = kind === "lights" ? "L" : "S";
    return `${prefix}${Math.max(0, ...t.circuits.filter((x) => x.label.startsWith(prefix)).map((x) => Number(x.label.slice(1)) || 0)) + 1}`;
  }, [t, kind]);
  const draft: WiringEdits = useMemo(() => {
    const assign = { ...edits.assign };
    if (!fixed) {
      for (const id of picked) assign[id] = targetId;
      for (const id of initial) if (!picked.has(id)) assign[id] = UNASSIGNED;
    }
    const userCircuits =
      c === undefined
        ? [
            ...edits.userCircuits,
            { id: DRAFT, label: draftLabel, kind, groupId: kind === "lights" ? "g-lights" : "g-sockets-dry" },
          ]
        : edits.userCircuits;
    return { ...edits, assign, userCircuits, links: { ...edits.links, ...links } };
  }, [edits, picked, initial, targetId, c, kind, links, fixed, draftLabel]);
  const preview = useMemo(
    () => (plan === null || levelId === null ? null : computeTopology(plan, levelId, draft)),
    [plan, levelId, draft],
  );
  const pc = preview?.circuits.find((x) => x.id === targetId);
  const label = c?.label ?? draftLabel;

  const candidates = [...t.devices.values()].filter((d) => d.kind === devKind);
  const added = [...picked].filter((id) => !initial.has(id));
  const moved = added.filter((id) => t.devices.get(id)?.circuitId != null);
  const fresh = added.filter((id) => t.devices.get(id)?.circuitId == null);
  const removed = [...initial].filter((id) => !picked.has(id));
  const linkChanges = t.gangs.filter(
    (g) => (links[`${g.switchId}:${g.gang}`] ?? []).join() !== g.lightIds.join(),
  ).length;
  const boxDelta = (pc?.hops.length ?? 0) - (c?.hops.length ?? 0);
  const renamed = c !== undefined && name.trim() !== "" && name.trim() !== c.name;

  const save = () => {
    let id = c?.id;
    if (id === undefined) id = actions.newCircuit(kind, t, name.trim() === "" ? undefined : name.trim());
    else if (renamed) actions.rename(id, name.trim());
    if (!fixed) {
      for (const d of added) actions.assign(d, id);
      for (const d of removed) actions.takeOff(d);
    }
    for (const g of t.gangs) {
      const next = links[`${g.switchId}:${g.gang}`] ?? [];
      if (next.join() !== g.lightIds.join()) actions.setLink(g.switchId, g.gang, next);
    }
    wiringStore.getState().set({ focus: id });
    close();
  };

  // The footer: what Save does, in one sentence.
  const what = (ids: string[]) =>
    ids.length <= 2 ? andList(ids.map((id) => devPhrase(t.devices.get(id)!))) : plural(ids.length, devKind);
  const fromLabels = [
    ...new Set(
      moved.map((id) => t.circuits.find((x) => x.id === t.devices.get(id)?.circuitId)?.label ?? "?"),
    ),
  ];
  const parts: string[] = [];
  if (c === undefined)
    parts.push(`creates ${label}${picked.size > 0 ? ` with ${plural(picked.size, devKind)}` : ""}`);
  if (renamed) parts.push(`renames it “${name.trim()}”`);
  if (c !== undefined && fresh.length > 0) parts.push(`adds ${what(fresh)}`);
  if (moved.length > 0)
    parts.push(
      `moves ${what(moved)} from ${andList(fromLabels)}${c === undefined ? "" : " to this circuit"}`,
    );
  if (removed.length > 0)
    parts.push(
      `takes ${what(removed)} off (${removed.length === 1 ? "it goes" : "they go"} to Not on a circuit)`,
    );
  if (boxDelta > 0) parts.push(`adds ${plural(boxDelta, "junction box", "junction boxes")}`);
  if (boxDelta < 0 && c !== undefined)
    parts.push(`drops ${plural(-boxDelta, "junction box", "junction boxes")}`);
  if (linkChanges > 0) parts.push(`changes ${plural(linkChanges, "switch link")}`);

  const kindWord = kind === "lights" ? "light" : "socket";
  return (
    <>
      <header className="flex h-16 shrink-0 items-center gap-3 border-b pr-5 pl-6">
        <DialogTitle className="sr-only">
          {c === undefined ? "New circuit" : `Edit ${c.label} ${c.name}`}
        </DialogTitle>
        <DialogDescription className="sr-only">
          Pick its devices on the plan or in the list; the footer says what Save changes.
        </DialogDescription>
        <CodeChip
          label={label}
          className={cn(c === undefined && "bg-transparent ring-1 ring-border ring-dashed")}
        />
        <Input
          value={name}
          aria-label="Circuit name"
          placeholder={kind === "lights" ? "Name it, e.g. Lights upstairs" : "Name it, e.g. Sockets office"}
          onChange={(e) => setName(e.target.value)}
          autoFocus={c === undefined}
          className="h-[34px] flex-1 px-2.5 text-[15px] font-semibold md:text-[15px]"
        />
        <span className="ml-3 flex items-center gap-2">
          <span className="text-muted-foreground">Feeds</span>
          {fixed ? (
            <span className="flex h-[30px] items-center rounded-lg bg-muted px-3 font-medium">
              One appliance
            </span>
          ) : (
            <Tip text={c !== undefined ? "What a circuit feeds is fixed once it exists" : undefined}>
              <span className="inline-flex">
                <ToggleGroup
                  spacing={0}
                  value={[kind]}
                  disabled={c !== undefined}
                  className="h-[30px] rounded-lg bg-muted p-[3px]"
                  onValueChange={(v) => {
                    const next = v.find((x) => x !== kind) as "lights" | "sockets" | undefined;
                    if (next === undefined) return;
                    setKind(next);
                    setPicked(new Set());
                    setTabState("devices");
                  }}
                >
                  {(["sockets", "lights"] as const).map((k) => (
                    <ToggleGroupItem
                      key={k}
                      value={k}
                      className="h-6 rounded-md px-3 text-[13px] text-muted-foreground disabled:opacity-100 aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm dark:aria-pressed:bg-input/40"
                    >
                      {k === "sockets" ? "Sockets" : "Lights"}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </span>
            </Tip>
          )}
        </span>
        <DialogClose
          render={
            <Button variant="ghost" size="icon" className="ml-1 text-muted-foreground" aria-label="Close" />
          }
        >
          <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.75} />
        </DialogClose>
      </header>

      <div
        className={cn(
          "grid min-h-0 flex-1",
          tab === "links" && kind === "lights"
            ? "grid-cols-[minmax(0,1fr)_minmax(0,44rem)]"
            : "grid-cols-[minmax(0,1fr)_340px]",
        )}
      >
        <section className="flex min-h-0 flex-col gap-3 overflow-y-auto border-r bg-muted/40 px-6 py-5 dark:bg-muted/20">
          {preview !== null && (
            <PickMap
              t={t}
              preview={preview}
              targetId={targetId}
              circuit={c}
              kind={fixed ? null : devKind}
              picked={picked}
              last={last}
              onToggle={toggle}
            />
          )}
        </section>

        <section className="flex min-h-0 flex-col overflow-y-auto">
          {fixed ? (
            <div className="flex flex-col gap-1 p-5">
              <h3 className="font-semibold">One device</h3>
              <p className="text-muted-foreground">
                This circuit serves {t.devices.get(c!.deviceIds[0]!)?.name ?? "one device"} only,{" "}
                {c!.kind === "direct"
                  ? "on its own cable straight from the board"
                  : "through its room's junction box"}
                , so there is nothing to pick.
              </p>
            </div>
          ) : kind === "lights" ? (
            <Tabs
              value={tab}
              onValueChange={(v) => setTabState(v as "devices" | "links")}
              className="min-h-0 gap-0"
            >
              <div className="px-5 pt-4">
                <TabsList className="w-full">
                  <TabsTrigger value="devices">Devices</TabsTrigger>
                  <TabsTrigger value="links">Switch links</TabsTrigger>
                </TabsList>
              </div>
              <TabsContent value="devices">
                <DeviceList
                  t={t}
                  c={c}
                  candidates={candidates}
                  picked={picked}
                  toggle={toggle}
                  title="Lights"
                />
              </TabsContent>
              <TabsContent value="links">
                <SwitchGrid t={t} picked={picked} links={links} setLinks={setLinks} />
              </TabsContent>
            </Tabs>
          ) : (
            <DeviceList t={t} c={c} candidates={candidates} picked={picked} toggle={toggle} title="Sockets" />
          )}
        </section>
      </div>

      <DialogFooter className="m-0 h-16 shrink-0 flex-row items-center gap-2 border-t bg-transparent px-6 py-0 sm:justify-start">
        <span
          className={cn(
            "mr-auto min-w-0 truncate text-foreground/80",
            parts.length === 0 && "text-muted-foreground",
          )}
          role="status"
        >
          {parts.length === 0 ? (
            `Nothing changes yet. Click a ${kindWord} on the plan or tick it in the list.`
          ) : (
            <>
              <b className="font-semibold text-foreground">Save</b> {andList(parts)}.
            </>
          )}
        </span>
        {c?.user === true && (
          <Button
            variant="ghost"
            className="h-8 text-[13px] text-destructive hover:text-destructive"
            onClick={() => {
              actions.deleteCircuit(c.id);
              close();
            }}
          >
            Delete circuit
          </Button>
        )}
        <Button variant="outline" className="h-8 text-[13px]" onClick={close}>
          Cancel
        </Button>
        <Button className="h-8 text-[13px]" onClick={save}>
          {c === undefined ? "Create circuit" : "Save"}
        </Button>
      </DialogFooter>
    </>
  );
}

/* ---------- the list by room ---------- */

function DeviceList({
  t,
  c,
  candidates,
  picked,
  toggle,
  title,
}: {
  t: Topology;
  c: { id: string } | undefined;
  candidates: TDevice[];
  picked: Set<string>;
  toggle: (id: string) => void;
  title: string;
}) {
  const byRoom = new Map<string, TDevice[]>();
  for (const d of candidates) byRoom.set(d.roomName, [...(byRoom.get(d.roomName) ?? []), d]);
  const involved = (devs: TDevice[]) =>
    devs.some((d) => picked.has(d.id) || (c !== undefined && d.circuitId === c.id));
  const near = [...byRoom].filter(([, devs]) => involved(devs));
  const rest = [...byRoom].filter(([, devs]) => !involved(devs));
  const restCount = rest.reduce((n, [, devs]) => n + devs.length, 0);
  const restOpen = near.length === 0;
  const group = ([room, devs]: [string, TDevice[]]) => (
    <div key={room} className="pt-2">
      <div className="px-2 py-1 text-xs leading-4 font-semibold text-muted-foreground">{room}</div>
      {devs.map((d) => {
        const now = d.circuitId === null ? null : t.circuits.find((x) => x.id === d.circuitId);
        const on = picked.has(d.id);
        const wasHere = c !== undefined && d.circuitId === c.id;
        const tag =
          on && !wasHere && now != null ? `moves from ${now.label}` : !on && wasHere ? "taken off" : null;
        return (
          <Tip
            key={d.id}
            text={now != null && !wasHere ? `Now on ${now.label} ${now.name}` : undefined}
            side="left"
          >
            <label
              className={cn(
                "flex h-8 cursor-pointer items-center gap-2.5 rounded-lg px-2 transition-colors hover:bg-muted/60",
                tag !== null && "bg-muted hover:bg-muted",
              )}
            >
              <Checkbox checked={on} onCheckedChange={() => toggle(d.id)} />
              <span>{d.name}</span>
              {tag !== null && (
                <span
                  className={cn(
                    "ml-auto rounded-full px-2 py-0.5 text-[11px] leading-4 font-semibold",
                    tag.startsWith("moves")
                      ? "bg-foreground text-background"
                      : "bg-background text-muted-foreground ring-1 ring-border",
                  )}
                >
                  {tag}
                </span>
              )}
            </label>
          </Tip>
        );
      })}
    </div>
  );
  return (
    <div className="flex flex-col">
      <div className="flex items-baseline justify-between px-5 pt-5 pb-2">
        <h3 className="font-semibold">{title}</h3>
        <span className="text-xs text-muted-foreground">{picked.size} on this circuit</span>
      </div>
      <div className="px-3 pb-3">
        {near.map(group)}
        {restOpen && rest.map(group)}
        {rest.length > 0 && !restOpen && (
          <Collapsible>
            <CollapsibleTrigger className="group/more mt-2 flex h-9 w-full items-center justify-between gap-3 rounded-md border-t px-2 text-left text-foreground/80 hover:bg-muted/50">
              <span className="truncate">{andList(rest.map(([r]) => r))}</span>
              <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
                {plural(restCount, title.toLowerCase().replace(/s$/, ""))}
                <HugeiconsIcon
                  icon={ArrowRight01Icon}
                  strokeWidth={1.75}
                  className="size-3.5 transition-transform group-data-[panel-open]/more:rotate-90"
                />
              </span>
            </CollapsibleTrigger>
            <CollapsibleContent>{rest.map(group)}</CollapsibleContent>
          </Collapsible>
        )}
      </div>
    </div>
  );
}

/* ---------- the plan: the route drawn, click to pick ---------- */

const NS = "[vector-effect:non-scaling-stroke]";

/** An L-shaped run: along x, then along y. */
const run = (a: Point, b: Point) => `M${a.x} ${a.y}H${b.x}V${b.y}`;

function PickMap({
  t,
  preview,
  targetId,
  circuit,
  kind,
  picked,
  last,
  onToggle,
}: {
  t: Topology;
  preview: Topology;
  targetId: string;
  circuit: { id: string; hops: { boxId: string }[] } | undefined;
  kind: string | null;
  picked: Set<string>;
  last: string | null;
  onToggle: (id: string) => void;
}) {
  const plan = useSession((st) => st.plan);
  const levelId = useSession((st) => st.activeLevelId);
  const [hover, setHover] = useState<string | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(700);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const ro = new ResizeObserver(() => setWidth(el.getBoundingClientRect().width || 700));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  if (plan === null) return null;
  const rooms = plan.spaces.filter(
    (sp): sp is Extract<typeof sp, { kind: "room" | "attic" }> =>
      sp.levelId === levelId && sp.kind !== "outdoor",
  );
  const pts = rooms.flatMap((r) => r.polygon.outline);
  if (pts.length === 0) return null;
  const pad = 500;
  const minX = Math.min(...pts.map((p) => p.x)) - pad,
    maxX = Math.max(...pts.map((p) => p.x)) + pad;
  const minY = Math.min(...pts.map((p) => p.y)) - pad,
    maxY = Math.max(...pts.map((p) => p.y)) + pad;
  const u = (maxX - minX) / width; // one screen pixel
  const c = preview.circuits.find((x) => x.id === targetId);
  const at = (id: string): Point => preview.boxes.get(id)?.at ?? preview.devices.get(id)!.at;
  const oldBoxes = new Set(circuit?.hops.map((h) => h.boxId) ?? []);
  const oldLinks = new Set(
    (circuit?.hops ?? []).map((h, i, all) => `${i === 0 ? "board" : all[i - 1]!.boxId}>${h.boxId}`),
  );
  const runs: { d: string; fresh: boolean }[] = [];
  const stubs: { a: Point; b: Point; sw: boolean }[] = [];
  const onCircuit = new Set(c?.deviceIds ?? []);
  if (c !== undefined && preview.board !== null) {
    if (c.directDeviceId !== null)
      runs.push({ d: run(preview.board.at, at(c.directDeviceId)), fresh: false });
    c.hops.forEach((h, i) => {
      const from = i === 0 ? "board" : c.hops[i - 1]!.boxId;
      runs.push({
        d: run(i === 0 ? preview.board!.at : at(from), at(h.boxId)),
        fresh: circuit !== undefined && !oldLinks.has(`${from}>${h.boxId}`),
      });
      for (const ch of h.chains) {
        let p = at(h.boxId);
        for (const id of ch.deviceIds) {
          stubs.push({ a: p, b: at(id), sw: false });
          p = at(id);
        }
      }
      for (const sw of h.switchIds) stubs.push({ a: at(h.boxId), b: at(sw), sw: true });
    });
  }
  // Room names: at the room's label point, nudged up or down off any marker.
  const markers: Point[] = [...t.devices.values()]
    .map((d) => d.at)
    .concat([...preview.boxes.values()].map((b) => b.at));
  const fs = 12 * u;
  const labels = rooms.map((r) => {
    const base = labelPoint(r.polygon);
    const w = r.name.length * fs * 0.56 + 8 * u;
    const h = fs + 6 * u;
    const clear = (p: Point) =>
      !markers.some((m) => Math.abs(m.x - p.x) < w / 2 + 6 * u && Math.abs(m.y - p.y) < h / 2 + 6 * u);
    const tries = [0, 1, -1, 2, -2, 3, -3].map((k) => ({ x: base.x, y: base.y + k * h }));
    return { id: r.id, name: r.name, at: tries.find(clear) ?? base };
  });
  const used = new Set(c?.deviceIds.map((id) => preview.devices.get(id)?.spaceId) ?? []);
  const lastDev = last === null ? undefined : t.devices.get(last);
  const lastFrom =
    lastDev !== undefined &&
    picked.has(lastDev.id) &&
    lastDev.circuitId !== null &&
    lastDev.circuitId !== targetId
      ? t.circuits.find((x) => x.id === lastDev.circuitId)
      : undefined;
  const hoverDev = hover === null ? undefined : t.devices.get(hover);
  const hoverOn = hoverDev === undefined ? undefined : t.circuits.find((x) => x.id === hoverDev.circuitId);
  const devWord = kind === "light" ? "light" : "socket";
  return (
    <>
      <p className="min-h-5 text-muted-foreground" role="status">
        {kind === null
          ? "The route from the board to this device."
          : hoverDev !== undefined
            ? `${hoverDev.roomName}, ${hoverDev.name}${hoverOn !== undefined && hoverOn.id !== targetId ? `, now on ${hoverOn.label}` : ""}: click to ${picked.has(hoverDev.id) ? "take it off" : hoverOn !== undefined && hoverOn.id !== targetId ? "move it here" : "add it"}.`
            : `Click a ${devWord} on the plan to add or remove it.`}
      </p>
      <svg
        ref={ref}
        className="block h-auto max-h-[min(30rem,calc(100vh-16rem))] w-full overflow-visible"
        viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`}
        role="img"
        aria-label={kind === null ? "Plan" : `Plan: click a ${devWord} to pick it`}
      >
        {rooms.map((r) => (
          <path
            key={r.id}
            className={cn(
              NS,
              "stroke-foreground/20 [stroke-width:1.5]",
              used.has(r.id) ? "fill-background" : "fill-muted/60 dark:fill-muted/30",
            )}
            d={`M${r.polygon.outline.map((p) => `${p.x} ${p.y}`).join("L")}Z`}
          />
        ))}
        {stubs.map((s, i) => (
          <line
            key={i}
            className={cn(
              NS,
              "stroke-muted-foreground/60 [stroke-width:1]",
              s.sw && "[stroke-dasharray:2_3]",
            )}
            x1={s.a.x}
            y1={s.a.y}
            x2={s.b.x}
            y2={s.b.y}
          />
        ))}
        {runs.map((r, i) => (
          <path
            key={i}
            className={cn(
              NS,
              "fill-none stroke-foreground [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2]",
              r.fresh && "[stroke-dasharray:5_4]",
            )}
            d={r.d}
          />
        ))}
        {labels.map((l) => (
          <text
            key={l.id}
            className="pointer-events-none fill-muted-foreground stroke-background [dominant-baseline:middle] [paint-order:stroke] [stroke-linejoin:round] [text-anchor:middle]"
            strokeWidth={4 * u}
            fontSize={fs}
            x={l.at.x}
            y={l.at.y}
          >
            {l.name}
          </text>
        ))}
        {c?.hops.map((h) => (
          <Tip key={h.boxId} text={`${preview.boxes.get(h.boxId)?.roomName ?? ""} junction box`}>
            <rect
              className={cn(
                NS,
                "fill-background stroke-foreground [stroke-width:1.6]",
                circuit !== undefined && !oldBoxes.has(h.boxId) && "[stroke-dasharray:3_2]",
              )}
              x={at(h.boxId).x - u * 5}
              y={at(h.boxId).y - u * 5}
              width={u * 10}
              height={u * 10}
              rx={u * 1.5}
            />
          </Tip>
        ))}
        {preview.board !== null && (
          <Tip text="Main board">
            <rect
              className="fill-foreground"
              x={preview.board.at.x - u * 6}
              y={preview.board.at.y - u * 6}
              width={u * 12}
              height={u * 12}
              rx={u * 1.5}
            />
          </Tip>
        )}
        {[...t.devices.values()]
          .filter((d) => (kind === null ? onCircuit.has(d.id) : d.kind === kind))
          .map((d) => {
            const on = kind === null ? true : picked.has(d.id);
            const ringed = lastFrom !== undefined && d.id === last;
            return (
              <Tip key={d.id} text={`${d.name}, ${d.roomName}`}>
                <g
                  className={cn("group", kind !== null && "cursor-pointer")}
                  onClick={() => kind !== null && onToggle(d.id)}
                  onMouseEnter={() => setHover(d.id)}
                  onMouseLeave={() => setHover(null)}
                >
                  <circle className="fill-transparent" cx={d.at.x} cy={d.at.y} r={u * 12} />
                  {(ringed || hover === d.id) && (
                    <circle
                      className={cn(
                        NS,
                        "fill-none stroke-foreground [stroke-width:1.5]",
                        !ringed && "stroke-foreground/40",
                      )}
                      cx={d.at.x}
                      cy={d.at.y}
                      r={u * 11}
                    />
                  )}
                  <circle
                    className={cn(
                      NS,
                      "transition-colors [stroke-width:1.5]",
                      on
                        ? "fill-foreground stroke-background"
                        : "fill-background stroke-muted-foreground/70 group-hover:stroke-foreground",
                    )}
                    cx={d.at.x}
                    cy={d.at.y}
                    r={u * 5}
                  />
                </g>
              </Tip>
            );
          })}
        {lastFrom !== undefined && lastDev !== undefined && (
          <g
            className="pointer-events-none"
            transform={`translate(${lastDev.at.x > (minX + maxX) / 2 ? lastDev.at.x - u * 100 : lastDev.at.x + u * 16} ${lastDev.at.y - u * 11})`}
          >
            <rect className="fill-foreground" width={u * 84} height={u * 22} rx={u * 11} />
            <text
              className="fill-background font-semibold [dominant-baseline:middle] [text-anchor:middle]"
              fontSize={u * 11}
              x={u * 42}
              y={u * 11.5}
            >
              from {lastFrom.label}
            </text>
          </g>
        )}
      </svg>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs leading-4 text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <i className="size-[9px] rounded-full bg-foreground" /> on this circuit
        </span>
        {kind !== null && (
          <span className="inline-flex items-center gap-1.5">
            <i className="size-[9px] rounded-full bg-background ring-[1.5px] ring-muted-foreground/70 ring-inset" />{" "}
            on another circuit
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <i className="size-[9px] rounded-[2px] ring-[1.5px] ring-foreground ring-inset" /> junction box
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="size-[9px] rounded-[2px] bg-foreground" /> main board
        </span>
        {circuit !== undefined && kind !== null && (
          <span className="inline-flex items-center gap-1.5">
            <i className="w-4 border-t-2 border-dashed border-foreground" /> new link
          </span>
        )}
      </div>
    </>
  );
}

/* ---------- Switch links: switches down, lights across ---------- */

function SwitchGrid({
  t,
  picked,
  links,
  setLinks,
}: {
  t: Topology;
  picked: Set<string>;
  links: Record<string, string[]>;
  setLinks: (l: Record<string, string[]>) => void;
}) {
  // Columns in cable order (the order the lights circuit visits the rooms), rows by their first ticked column:
  // the ticks run down the diagonal, and a light without a switch stands out as an empty column.
  const roomOrder = t.circuits
    .filter((c) => c.kind === "lights")
    .flatMap((c) => c.hops.map((h) => t.boxes.get(h.boxId)?.spaceId ?? ""));
  const rank = (spaceId: string) => roomOrder.indexOf(spaceId) + 1 || 99;
  const lights = [...picked]
    .map((id) => t.devices.get(id)!)
    .filter((l) => l !== undefined)
    .sort(
      (a, b) =>
        rank(a.spaceId) - rank(b.spaceId) ||
        a.roomName.localeCompare(b.roomName) ||
        a.name.localeCompare(b.name),
    );
  const rooms = new Set(lights.map((l) => l.spaceId));
  const col = (k: string) =>
    Math.min(99, ...(links[k] ?? []).map((id) => lights.findIndex((l) => l.id === id)).filter((i) => i >= 0));
  const gangs = t.gangs
    .filter(
      (g) =>
        rooms.has(t.devices.get(g.switchId)!.spaceId) ||
        (links[`${g.switchId}:${g.gang}`] ?? []).some((l) => picked.has(l)),
    )
    .sort(
      (a, b) =>
        col(`${a.switchId}:${a.gang}`) - col(`${b.switchId}:${b.gang}`) ||
        rank(t.devices.get(a.switchId)!.spaceId) - rank(t.devices.get(b.switchId)!.spaceId),
    );
  const switched = (id: string) => gangs.some((g) => (links[`${g.switchId}:${g.gang}`] ?? []).includes(id));
  const unswitchedLights = lights.filter((l) => !switched(l.id));
  const unswitched = unswitchedLights.length;
  const unswitchedRooms = new Set(unswitchedLights.map((l) => l.spaceId)).size;
  const [added, setAdded] = useState<Placed[]>([]);
  const onAdded = (placed: Placed[]) => placed.length > 0 && setAdded(placed);
  const note =
    added.length === 0 ? null : (
      <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-foreground/80">
        <HugeiconsIcon icon={Tick02Icon} strokeWidth={2.5} className="size-3.5 text-primary" />
        {added.length === 1
          ? sentence(added[0]!)
          : `${added.length} switches added: ${added.map((p) => p.roomName).join(", ")}`}
        <span className="text-muted-foreground" aria-hidden="true">
          ·
        </span>
        <button
          type="button"
          className="font-semibold underline decoration-foreground/25 underline-offset-[3px] hover:decoration-foreground"
          onClick={() => showOnPlan(added.map((p) => p.deviceId))}
        >
          Show on plan
        </button>
        <span className="w-full pl-5.5 text-xs leading-4 text-muted-foreground">
          Added to the plan now; Undo removes {added.length === 1 ? "it" : "them"}.
        </span>
      </p>
    );
  return (
    <div className="flex flex-col gap-3 px-5 pt-4 pb-5">
      <div className="flex flex-col gap-0.5">
        <h3 className="font-semibold">Which switch turns on which light</h3>
        <p className="text-muted-foreground">
          Tick where a switch turns a light on. Two switches ticked for one light switch it from both places.
        </p>
      </div>
      {lights.length === 0 ? (
        <p className="text-muted-foreground">Pick lights in Devices first.</p>
      ) : gangs.length === 0 ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warning/15 px-3 py-2 dark:bg-warning/20">
            <span className="text-warning-foreground">No switch in these rooms yet.</span>
            <AddSwitchButton
              lightIds={unswitchedLights.map((l) => l.id)}
              label={unswitchedRooms === 1 ? "Add switch" : `Add a switch in each room (${unswitchedRooms})`}
              toast={false}
              onAdded={onAdded}
              className="h-7 border bg-background px-2.5 text-[13px] shadow-xs hover:bg-muted"
            />
          </div>
          {note}
        </>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <Table className="text-[13px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="sticky left-0 z-10 bg-background">Switch</TableHead>
                  {lights.map((l) => (
                    <TableHead
                      key={l.id}
                      className={cn("h-auto px-1.5 text-center text-xs", !switched(l.id) && "bg-warning/10")}
                    >
                      <Tip text={`${l.roomName} ${l.name.toLowerCase()}`}>
                        <span className="flex w-[4.75rem] flex-col items-center gap-0.5 py-1.5 leading-4 whitespace-nowrap">
                          <span className="max-w-full truncate font-semibold text-foreground">
                            {l.roomName}
                          </span>
                          <span
                            className={cn(
                              "inline-flex max-w-full items-center gap-1 font-normal text-muted-foreground",
                              !switched(l.id) && "text-warning-foreground",
                            )}
                          >
                            <DeviceIcon dev={l} className="size-3.5" />
                            <span className="truncate">{l.name}</span>
                          </span>
                        </span>
                      </Tip>
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {gangs.map((g) => {
                  const k = `${g.switchId}:${g.gang}`;
                  const on = links[k] ?? [];
                  const sw = t.devices.get(g.switchId)!;
                  return (
                    <TableRow key={k}>
                      <TableCell className="sticky left-0 z-10 bg-background">
                        <span className="flex items-center gap-2">
                          <DeviceIcon dev={sw} />
                          <span className="flex flex-col leading-tight">
                            <span>
                              {sw.roomName} {sw.name.toLowerCase()}
                              {sw.gangs > 1 ? `, gang ${g.gang}` : ""}
                            </span>
                            {on.length === 0 && (
                              <span className="text-xs text-warning-foreground">turns on nothing</span>
                            )}
                          </span>
                        </span>
                      </TableCell>
                      {lights.map((l) => (
                        <TableCell
                          key={l.id}
                          className={cn("px-1 text-center", !switched(l.id) && "bg-warning/10")}
                        >
                          <span className="inline-flex justify-center">
                            <Checkbox
                              aria-label={`${sw.name} ${sw.roomName} turns on ${l.name} ${l.roomName}`}
                              checked={on.includes(l.id)}
                              onCheckedChange={() =>
                                setLinks({
                                  ...links,
                                  [k]: on.includes(l.id) ? on.filter((x) => x !== l.id) : [...on, l.id],
                                })
                              }
                            />
                          </span>
                        </TableCell>
                      ))}
                    </TableRow>
                  );
                })}
                {unswitchedLights.length > 0 && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell className="sticky left-0 z-10 bg-background text-xs text-muted-foreground">
                      No switch yet
                    </TableCell>
                    {lights.map((l) => (
                      <TableCell
                        key={l.id}
                        className={cn("px-1 text-center", !switched(l.id) && "bg-warning/10")}
                      >
                        {!switched(l.id) && (
                          <AddSwitchButton
                            lightIds={[l.id]}
                            label="Add"
                            toast={false}
                            onAdded={onAdded}
                            className="h-6 border border-warning/40 bg-background px-2 text-warning-foreground hover:bg-warning/15"
                          />
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {unswitched > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-lg bg-warning/15 px-3 py-2 dark:bg-warning/20">
              <span className="flex items-center gap-2 text-warning-foreground">
                <HugeiconsIcon
                  icon={Alert02Icon}
                  strokeWidth={2}
                  className="size-3.5 shrink-0 text-warning"
                />
                {unswitched === 1 ? "1 light has no switch yet." : `${unswitched} lights have no switch yet.`}{" "}
                Tick a box in its column, or add one.
              </span>
              <AddSwitchButton
                lightIds={unswitchedLights.map((l) => l.id)}
                label={
                  unswitchedRooms === 1 ? "Add switch" : `Add a switch in each room (${unswitchedRooms})`
                }
                toast={false}
                onAdded={onAdded}
                className="h-7 border bg-background px-2.5 text-[13px] shadow-xs hover:bg-muted"
              />
            </div>
          )}
          {note}
        </>
      )}
    </div>
  );
}
