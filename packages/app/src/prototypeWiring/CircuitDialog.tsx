// PROTOTYPE (throwaway, branch prototype/circuit-list-shadcn), round 6: the New / Edit circuit dialog.
//   Result strip: what gets wired, Board, Feeder, boxes, devices; recomputed live from the draft.
//   1  Pick devices: a plan map (click to add or remove) beside the list by room.
//   2  Lights only: which switch turns on which light, as a grid (switches down, lights across).
//   Footer: what Save changes (added, moved from another circuit, taken off).
import { useMemo, useState, type ReactNode } from "react";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { useSession } from "../session/store.ts";
import type { Point } from "../view/matrix.ts";
import { DeviceIcon, placeholderCable } from "./pages.tsx";
import { computeTopology, UNASSIGNED, type TCircuit, type TDevice, type Topology, type WiringEdits } from "./topology.ts";
import { actions, useWiring, wiringStore } from "./wiringStore.ts";
import { boxName } from "./parts.tsx";

const DRAFT = "uc-draft";

export function CircuitDialog({ t, circuitId, open }: { t: Topology; circuitId: string | null; open: boolean }) {
  const close = () => wiringStore.getState().set({ dialog: null });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="flex max-h-[calc(100vh-3rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
        {open && <DialogBody t={t} circuitId={circuitId} close={close} />}
      </DialogContent>
    </Dialog>
  );
}

function DialogBody({ t, circuitId, close }: { t: Topology; circuitId: string | null; close: () => void }) {
  const plan = useSession((st) => st.plan);
  const levelId = useSession((st) => st.activeLevelId);
  const edits = useWiring((st) => st.edits);
  const c = circuitId === null ? undefined : t.circuits.find((x) => x.id === circuitId);
  const fixed = c !== undefined && (c.kind === "direct" || c.kind === "dedicated");
  const [kind, setKind] = useState<"lights" | "sockets">(c?.kind === "lights" ? "lights" : "sockets");
  const [name, setName] = useState(c?.name ?? "");
  const devKind = kind === "lights" ? "light" : "socket";
  const initial = useMemo(() => new Set(c?.deviceIds.filter((id) => t.devices.get(id)?.kind === devKind) ?? []), [c, t, devKind]);
  const [picked, setPicked] = useState<Set<string>>(initial);
  const [links, setLinks] = useState<Record<string, string[]>>(() => Object.fromEntries(t.gangs.map((g) => [`${g.switchId}:${g.gang}`, g.lightIds])));
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  // The draft as wiring edits, so the strip and the map show what Save would give.
  const targetId = c?.id ?? DRAFT;
  const draft: WiringEdits = useMemo(() => {
    const assign = { ...edits.assign };
    for (const id of picked) assign[id] = targetId;
    for (const id of initial) if (!picked.has(id)) assign[id] = UNASSIGNED;
    const userCircuits =
      c === undefined
        ? [...edits.userCircuits, { id: DRAFT, label: kind === "lights" ? "L0" : "S0", kind, groupId: kind === "lights" ? "g-lights" : "g-sockets-dry" }]
        : edits.userCircuits;
    return { ...edits, assign, userCircuits, links: { ...edits.links, ...links } };
  }, [edits, picked, initial, targetId, c, kind, links]);
  const preview = useMemo(() => (plan === null || levelId === null ? null : computeTopology(plan, levelId, draft)), [plan, levelId, draft]);
  const pc = preview?.circuits.find((x) => x.id === targetId);

  const candidates = [...t.devices.values()].filter((d) => d.kind === devKind);
  const byRoom = new Map<string, TDevice[]>();
  for (const d of candidates) byRoom.set(d.roomName, [...(byRoom.get(d.roomName) ?? []), d]);
  const added = [...picked].filter((id) => !initial.has(id));
  const moved = added.filter((id) => t.devices.get(id)?.circuitId != null);
  const removed = [...initial].filter((id) => !picked.has(id));
  const linkChanges = t.gangs.filter((g) => (links[`${g.switchId}:${g.gang}`] ?? []).join() !== g.lightIds.join()).length;

  const save = () => {
    let id = c?.id;
    if (id === undefined) id = actions.newCircuit(kind, t, name.trim() === "" ? undefined : name.trim());
    else if (name.trim() !== "" && name.trim() !== c!.name) actions.rename(id, name.trim());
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

  const summary = [
    added.length - moved.length > 0 ? `${added.length - moved.length} added` : "",
    moved.length > 0 ? `${moved.length} moved from other circuits` : "",
    removed.length > 0 ? `${removed.length} taken off (they go to Not on a circuit)` : "",
    linkChanges > 0 ? `${linkChanges} switch ${linkChanges === 1 ? "link" : "links"} changed` : "",
  ].filter(Boolean);

  return (
    <>
      <DialogHeader className="border-b p-4 pr-12">
        <DialogTitle className="flex items-center gap-2">
          {c === undefined ? (
            "New circuit"
          ) : (
            <>
              <Badge variant="outline" className="font-mono">
                {c.label}
              </Badge>
              {c.name}
            </>
          )}
        </DialogTitle>
        <DialogDescription>
          {c === undefined ? "Name it, say what it feeds, then pick its devices." : "Change its name, its devices and which switch turns on which light."}
        </DialogDescription>
      </DialogHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-4">
          <Field>
            <FieldLabel htmlFor="circuit-name">Name</FieldLabel>
            <Input
              id="circuit-name"
              value={name}
              placeholder={kind === "lights" ? "e.g. Lights upstairs" : "e.g. Sockets office"}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </Field>
          {c === undefined ? (
            <Field>
              <FieldLabel>Feeds</FieldLabel>
              <ToggleGroup
                variant="outline"
                spacing={0}
                value={[kind]}
                onValueChange={(v) => {
                  const next = v.find((x) => x !== kind) as "lights" | "sockets" | undefined;
                  if (next === undefined) return;
                  setKind(next);
                  setPicked(new Set());
                }}
              >
                <ToggleGroupItem value="sockets" className="px-3">
                  Sockets
                </ToggleGroupItem>
                <ToggleGroupItem value="lights" className="px-3">
                  Lights
                </ToggleGroupItem>
              </ToggleGroup>
            </Field>
          ) : (
            <Field>
              <FieldLabel>Cable</FieldLabel>
              <span className="flex h-7 items-center gap-1">
                {placeholderCable(c)} <span className="text-muted-foreground">placeholder until Milestone 5</span>
              </span>
            </Field>
          )}
        </div>

        {preview !== null && <WiredStrip t={preview} c={pc} />}

        {fixed ? (
          <p className="text-muted-foreground">This circuit serves one device, {t.devices.get(c!.deviceIds[0]!)?.name}, so there is nothing to pick.</p>
        ) : (
          <Step
            n={1}
            title={`Pick the ${kind === "lights" ? "lights" : "sockets"} this circuit feeds`}
            hint="Click them on the plan or tick them in the list. Each one is on one circuit only, so picking one from another circuit moves it here."
          >
            <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-4">
              {preview !== null && <PickMap t={t} preview={preview} kind={devKind} picked={picked} targetId={targetId} onToggle={toggle} />}
              <div className="flex max-h-[22rem] flex-col gap-3 overflow-y-auto rounded-lg border p-3">
                {[...byRoom].map(([room, devs]) => (
                  <div key={room} className="flex flex-col gap-1.5">
                    <span className="font-medium text-muted-foreground">{room}</span>
                    {devs.map((d) => {
                      const now = d.circuitId === null ? null : t.circuits.find((x) => x.id === d.circuitId);
                      const isHere = c !== undefined && d.circuitId === c.id;
                      const on = picked.has(d.id);
                      return (
                        <label key={d.id} className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-0.5 hover:bg-muted">
                          <Checkbox checked={on} onCheckedChange={() => toggle(d.id)} />
                          <DeviceIcon dev={d} />
                          <span>{d.name}</span>
                          <span className="ml-auto">
                            {!isHere && now != null && (
                              <Badge variant={on ? "secondary" : "outline"}>{on ? `from ${now.label}` : `on ${now.label}`}</Badge>
                            )}
                            {now == null && !on && <Badge variant="warning">on no circuit</Badge>}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </Step>
        )}

        {kind === "lights" && !fixed && <SwitchGrid t={t} picked={picked} links={links} setLinks={setLinks} />}
      </div>

      <DialogFooter className="items-center border-t bg-muted/40 p-4 sm:justify-start">
        {c?.user === true && (
          <Button
            variant="destructive"
            onClick={() => {
              actions.deleteCircuit(c.id);
              close();
            }}
          >
            Delete circuit
          </Button>
        )}
        <span className={cn("mr-auto", summary.length === 0 && "text-muted-foreground")} role="status">
          {summary.length === 0 ? "Nothing changes yet." : `Save: ${summary.join(", ")}.`}
        </span>
        <Button variant="outline" onClick={close}>
          Cancel
        </Button>
        <Button onClick={save}>{c === undefined ? "Create circuit" : "Save"}</Button>
      </DialogFooter>
    </>
  );
}

function Step({ n, title, hint, children }: { n: number; title: string; hint: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary font-medium text-primary-foreground">{n}</span>
        <div className="flex flex-col">
          <h3 className="text-sm font-medium">{title}</h3>
          <p className="text-muted-foreground">{hint}</p>
        </div>
      </div>
      <div className="pl-9">{children}</div>
    </section>
  );
}

/* ---------- what gets wired: Board, Feeder, boxes, devices ---------- */

function Arrow({ tag, dashed = false }: { tag?: string; dashed?: boolean }) {
  return (
    <span className="relative flex min-w-16 shrink-0 flex-col items-center self-center px-1" aria-hidden="true">
      {tag !== undefined && <span className="mb-0.5 text-[0.625rem] text-muted-foreground">{tag}</span>}
      <span className="flex w-full items-center">
        <span className={cn("h-0 flex-1 border-t-2 border-foreground/60", dashed && "border-dashed")} />
        <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="-ml-1.5 size-3.5 text-foreground/60" />
      </span>
    </span>
  );
}

function WiredStrip({ t, c }: { t: Topology; c: TCircuit | undefined }) {
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3" aria-label="What gets wired">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h3 className="text-sm font-medium">What gets wired</h3>
        <span className="text-muted-foreground">
          Wirepath joins each room's devices in that room's junction box and runs one cable from box to box, starting at the board.
        </span>
      </div>
      <div className="flex items-stretch overflow-x-auto pb-1">
        <span className="flex shrink-0 items-center self-center rounded-md border-2 border-foreground bg-background px-2 py-1 font-medium">Main board</span>
        {c === undefined || (c.hops.length === 0 && c.directDeviceId === null) ? (
          <>
            <Arrow />
            <span className="self-center rounded-md border border-dashed px-2 py-1 text-muted-foreground">Nothing yet: pick devices below</span>
          </>
        ) : c.directDeviceId !== null ? (
          <>
            <Arrow tag="Direct cable" />
            <DevPill t={t} id={c.directDeviceId} />
          </>
        ) : (
          c.hops.map((h, i) => (
            <span key={h.boxId} className="flex shrink-0 items-stretch animate-in fade-in-0 duration-200">
              <Arrow tag={i === 0 ? "Feeder" : "Hub link"} dashed={i > 0} />
              <span className="flex flex-col gap-1 rounded-md border bg-background p-1.5">
                <span className="flex items-center gap-1.5 font-medium">
                  <span className="size-2.5 border-[1.5px] border-foreground" aria-hidden="true" />
                  {boxName(t, h.boxId)}
                </span>
                <span className="flex max-w-56 flex-wrap gap-1">
                  {h.chains.flatMap((ch) => ch.deviceIds).map((id) => (
                    <DevPill key={id} t={t} id={id} small />
                  ))}
                  {h.switchIds.map((id) => (
                    <DevPill key={id} t={t} id={id} small />
                  ))}
                </span>
              </span>
            </span>
          ))
        )}
      </div>
    </section>
  );
}

function DevPill({ t, id, small = false }: { t: Topology; id: string; small?: boolean }) {
  const d = t.devices.get(id);
  if (d === undefined) return null;
  return (
    <Badge variant="outline" className={cn("bg-background", !small && "self-center")} title={`${d.name}, ${d.roomName}`}>
      <DeviceIcon dev={d} className="size-3!" />
      {small ? d.name : `${d.name}, ${d.roomName}`}
    </Badge>
  );
}

/* ---------- the plan: click to pick ---------- */

const NS = "[vector-effect:non-scaling-stroke]";

function PickMap({ t, preview, kind, picked, targetId, onToggle }: {
  t: Topology; preview: Topology; kind: string; picked: Set<string>; targetId: string; onToggle: (id: string) => void;
}) {
  const plan = useSession((st) => st.plan);
  const levelId = useSession((st) => st.activeLevelId);
  const [hover, setHover] = useState<string | null>(null);
  if (plan === null) return null;
  const rooms = plan.spaces.filter((sp) => sp.levelId === levelId && sp.kind !== "outdoor");
  const pts = rooms.flatMap((r) => (r.kind === "outdoor" ? [] : r.polygon.outline));
  if (pts.length === 0) return null;
  const pad = 900;
  const minX = Math.min(...pts.map((p) => p.x)) - pad, maxX = Math.max(...pts.map((p) => p.x)) + pad;
  const minY = Math.min(...pts.map((p) => p.y)) - pad, maxY = Math.max(...pts.map((p) => p.y)) + pad;
  const u = (maxX - minX) / 420;
  const c = preview.circuits.find((x) => x.id === targetId);
  const at = (id: string): Point => preview.boxes.get(id)?.at ?? preview.devices.get(id)!.at;
  const lines: { a: Point; b: Point; k: "feed" | "chain" }[] = [];
  if (c !== undefined && preview.board !== null) {
    c.hops.forEach((h, i) => {
      lines.push({ a: i === 0 ? preview.board!.at : at(c.hops[i - 1]!.boxId), b: at(h.boxId), k: "feed" });
      for (const ch of h.chains) {
        let from = at(h.boxId);
        for (const id of ch.deviceIds) {
          lines.push({ a: from, b: at(id), k: "chain" });
          from = at(id);
        }
      }
    });
  }
  const hoverDev = hover === null ? undefined : t.devices.get(hover);
  return (
    <div className="flex flex-col gap-2">
      <svg
        className="block h-auto w-full rounded-lg border bg-muted/40"
        viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`}
        role="img"
        aria-label="Plan: click a device to pick it"
      >
        {rooms.map((r) =>
          r.kind === "outdoor" ? null : (
            <g key={r.id}>
              <path className={`${NS} fill-background stroke-border [stroke-width:1]`} d={`M${r.polygon.outline.map((p) => `${p.x} ${p.y}`).join("L")}Z`} />
              <text
                className="fill-muted-foreground [text-anchor:middle]"
                fontSize={u * 11}
                x={r.polygon.outline.reduce((a, p) => a + p.x, 0) / r.polygon.outline.length}
                y={r.polygon.outline.reduce((a, p) => a + p.y, 0) / r.polygon.outline.length}
              >
                {r.name}
              </text>
            </g>
          ),
        )}
        {lines.map((l, i) => (
          <line
            key={i}
            className={l.k === "feed" ? `${NS} stroke-primary [stroke-width:2.5]` : `${NS} stroke-primary/60 [stroke-width:1.25]`}
            x1={l.a.x}
            y1={l.a.y}
            x2={l.b.x}
            y2={l.b.y}
          />
        ))}
        {c?.hops.map((h) => (
          <rect key={h.boxId} className={`${NS} fill-background stroke-primary [stroke-width:2]`} x={at(h.boxId).x - u * 5} y={at(h.boxId).y - u * 5} width={u * 10} height={u * 10} />
        ))}
        {preview.board !== null && (
          <rect className="fill-foreground" x={preview.board.at.x - u * 7} y={preview.board.at.y - u * 7} width={u * 14} height={u * 14} />
        )}
        {[...t.devices.values()]
          .filter((d) => d.kind === kind)
          .map((d) => {
            const on = picked.has(d.id);
            return (
              <g key={d.id} className="group cursor-pointer" onClick={() => onToggle(d.id)} onMouseEnter={() => setHover(d.id)} onMouseLeave={() => setHover(null)}>
                <circle className="fill-transparent" cx={d.at.x} cy={d.at.y} r={u * 12} />
                <circle
                  className={cn(
                    NS,
                    "transition-colors [stroke-width:1.5]",
                    on ? "fill-primary stroke-primary" : "fill-background stroke-muted-foreground group-hover:stroke-foreground",
                  )}
                  cx={d.at.x}
                  cy={d.at.y}
                  r={u * 6}
                />
                {on && <path className={`${NS} fill-none stroke-primary-foreground [stroke-width:1.5]`} d={`M${d.at.x - u * 3} ${d.at.y}l${u * 2} ${u * 2}l${u * 4} ${-u * 4}`} />}
              </g>
            );
          })}
      </svg>
      <div className="flex flex-wrap gap-4 text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <i className="size-2.5 rounded-full bg-primary" /> on this circuit
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="size-2.5 rounded-full border-[1.5px] border-muted-foreground" /> not on it
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="size-2.5 border-2 border-primary" /> junction box
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="size-2.5 bg-foreground" /> main board
        </span>
      </div>
      <p className="min-h-4 text-muted-foreground">
        {hoverDev !== undefined
          ? `${hoverDev.name}, ${hoverDev.roomName}: click to ${picked.has(hoverDev.id) ? "take it off" : "add it"}`
          : "Click a dot to add or remove that device."}
      </p>
    </div>
  );
}

/* ---------- step 2: switches down, lights across ---------- */

function SwitchGrid({ t, picked, links, setLinks }: {
  t: Topology; picked: Set<string>; links: Record<string, string[]>; setLinks: (l: Record<string, string[]>) => void;
}) {
  const lights = [...picked].map((id) => t.devices.get(id)!).filter((l) => l !== undefined);
  const rooms = new Set(lights.map((l) => l.spaceId));
  const gangs = t.gangs.filter((g) => rooms.has(t.devices.get(g.switchId)!.spaceId) || (links[`${g.switchId}:${g.gang}`] ?? []).some((l) => picked.has(l)));
  const unswitched = lights.some((l) => !gangs.some((g) => (links[`${g.switchId}:${g.gang}`] ?? []).includes(l.id)));
  return (
    <Step n={2} title="Which switch turns on which light" hint="Tick a box where a switch turns a light on. Two switches ticked for the same light switch it from both places.">
      {lights.length === 0 ? (
        <p className="text-muted-foreground">Pick lights in step 1 first.</p>
      ) : gangs.length === 0 ? (
        <p className="text-warning-foreground">No switch in these rooms yet. Place one on the Plan tab.</p>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Switch</TableHead>
                  {lights.map((l) => (
                    <TableHead key={l.id} className="text-center">
                      <span className="inline-flex flex-col items-center gap-0.5 py-1 leading-tight">
                        <DeviceIcon dev={l} />
                        <span className="text-foreground">{l.name}</span>
                        <span className="font-normal">{l.roomName}</span>
                      </span>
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
                    <TableRow key={k} className={on.length === 0 ? "bg-warning/10 hover:bg-warning/15" : undefined}>
                      <TableCell>
                        <span className="flex items-center gap-2">
                          <DeviceIcon dev={sw} />
                          {sw.name}
                          {sw.gangs > 1 ? `, gang ${g.gang}` : ""}
                          <span className="text-muted-foreground">{sw.roomName}</span>
                          {on.length === 0 && <Badge variant="warning">turns on nothing</Badge>}
                        </span>
                      </TableCell>
                      {lights.map((l) => (
                        <TableCell key={l.id} className="text-center">
                          <span className="inline-flex justify-center">
                            <Checkbox
                              aria-label={`${sw.name} ${sw.roomName} turns on ${l.name} ${l.roomName}`}
                              checked={on.includes(l.id)}
                              onCheckedChange={() => setLinks({ ...links, [k]: on.includes(l.id) ? on.filter((x) => x !== l.id) : [...on, l.id] })}
                            />
                          </span>
                        </TableCell>
                      ))}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          {unswitched && <p className="text-warning-foreground">Lights without a tick have no switch.</p>}
        </div>
      )}
    </Step>
  );
}
