// PROTOTYPE (throwaway, branch prototype/circuit-list-shadcn), round 3 layout: the Circuits tab
// (a card per Circuit, New / Edit dialog) and the Circuit diagram tab (the board's tree: Circuit,
// boxes in order, devices in chains; drag to insert with a hint; devices not on a Circuit listed
// on the left; a floating inspector).
import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import {
  Alert02Icon,
  ArrowUpRight01Icon,
  Cancel01Icon,
  DragDropVerticalIcon,
  Edit02Icon,
  PlusSignIcon,
  Search01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { DeviceSymbol } from "../devices/symbols.tsx";
import { sessionStore, useSession } from "../session/store.ts";
import { MiniMap } from "./MiniMap.tsx";
import { boxName, chainType, controlsText, devType, hopType, PinTag, startDrag, SwitchLinksSection, useSelectedDeviceId } from "./parts.tsx";
import type { TCircuit, TDevice, THop, Topology } from "./topology.ts";
import { actions, moveItem, NO_EDITS_RESET, useTopology, useWiring, wiringStore } from "./wiringStore.ts";
import { CircuitDialog } from "./CircuitDialog.tsx";
import { setTab } from "./shell.tsx";

export const placeholderCable = (c: TCircuit) => `NYM-J 3x${c.cross}`;
const kindText = (c: TCircuit) =>
  c.kind === "direct" ? "Direct connection" : c.kind === "dedicated" ? "Dedicated circuit" : c.kind === "lights" ? "Lights" : "Sockets";

/* ---------- a device symbol as an icon ---------- */

export function DeviceIcon({ dev, className }: { dev: TDevice; className?: string }) {
  const plan = useSession((st) => st.plan);
  const type = plan?.catalog.deviceTypes.find((d) => d.id === dev.type);
  const group = useRef<SVGGElement>(null);
  const [viewBox, setViewBox] = useState("-12 -16 24 24");
  // Centred on its own drawing, as DeviceGlyph does (wall symbols are drawn from the wall).
  useLayoutEffect(() => {
    const box = group.current?.getBBox?.();
    if (box === undefined || box.width === 0) return;
    const size = Math.max(box.width, box.height) + 4;
    setViewBox(`${box.x + box.width / 2 - size / 2} ${box.y + box.height / 2 - size / 2} ${size} ${size}`);
  }, [type, dev.gangs]);
  if (type === undefined) return null;
  return (
    <svg className={cn("size-4 shrink-0", className)} viewBox={viewBox} aria-hidden="true">
      <g ref={group}>
        <DeviceSymbol type={type} gangs={dev.gangs} />
      </g>
    </svg>
  );
}

function changedCount(): number {
  const e = wiringStore.getState().edits;
  return (
    Object.keys(e.assign).length +
    Object.keys(e.order).length +
    Object.keys(e.chains).length +
    Object.keys(e.links).length +
    e.userCircuits.length +
    Object.keys(e.names).length
  );
}

/* =========================================================================================
 * Circuits tab: cards
 * ========================================================================================= */

export function CircuitsCardsPage() {
  const t = useTopology();
  const dialog = useWiring((st) => st.dialog);
  useWiring((st) => st.edits);
  const [q, setQ] = useState("");
  if (t === null) return null;
  const query = q.trim().toLowerCase();
  const shown = t.circuits.filter((c) => {
    if (query === "") return true;
    const text = [c.label, c.name, ...c.deviceIds.map((id) => `${t.devices.get(id)?.name} ${t.devices.get(id)?.roomName}`)].join(" ").toLowerCase();
    return text.includes(query);
  });
  const off = [...t.devices.values()].filter((d) => d.circuitId === null && d.kind !== "board");
  const changed = changedCount();
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
        <div className="mr-auto flex flex-col">
          <h1 className="text-sm font-medium">Circuits</h1>
          <p className="text-muted-foreground">
            {t.circuits.length} circuits, suggested from your devices
            {changed > 0 ? `; ${changed} ${changed === 1 ? "change" : "changes"} by you are pinned` : ""}.
          </p>
        </div>
        <InputGroup className="w-64">
          <InputGroupAddon>
            <HugeiconsIcon icon={Search01Icon} strokeWidth={2} />
          </InputGroupAddon>
          <InputGroupInput type="search" placeholder="Search circuit, room or device" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
        </InputGroup>
        {changed > 0 && (
          <Button variant="ghost" onClick={() => wiringStore.getState().edit((e) => ({ ...NO_EDITS_RESET, userBoxes: e.userBoxes }))}>
            Back to suggestions
          </Button>
        )}
        <Button onClick={() => wiringStore.getState().set({ dialog: "new" })}>
          <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
          New circuit
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col gap-4 p-4">
          {off.length > 0 && (
            <Alert>
              <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} />
              <AlertTitle>{off.length === 1 ? "1 device is not on a circuit" : `${off.length} devices are not on a circuit`}</AlertTitle>
              <AlertDescription>
                <span className="flex flex-wrap gap-1.5">
                  {off.map((d) => (
                    <Badge
                      key={d.id}
                      variant="outline"
                      className="cursor-grab"
                      draggable={d.kind === "socket" || d.kind === "light"}
                      onDragStart={(e: DragEvent) => startDrag(e, { [devType(d.kind)]: d.id })}
                    >
                      <DeviceIcon dev={d} className="size-3" /> {d.name} <span className="text-muted-foreground">{d.roomName}</span>
                    </Badge>
                  ))}
                </span>
              </AlertDescription>
            </Alert>
          )}
          {shown.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyTitle>No circuit matches “{q}”</EmptyTitle>
                <EmptyDescription>Search by circuit name, room or device.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(19rem,1fr))] gap-3">
              {shown.map((c) => (
                <CircuitCard key={c.id} t={t} c={c} />
              ))}
            </div>
          )}
        </div>
      </div>
      <CircuitDialog key={dialog ?? "closed"} t={t} circuitId={dialog === null || dialog === "new" ? null : dialog} open={dialog !== null} />
    </div>
  );
}

function CircuitCard({ t, c }: { t: Topology; c: TCircuit }) {
  const [over, setOver] = useState(false);
  const focus = useWiring((st) => st.focus);
  const devices = c.deviceIds.map((id) => t.devices.get(id)!).filter((d) => d !== undefined);
  const rooms = [...new Set(devices.map((d) => d.roomName))];
  const warns = t.warnings.filter((w) => w.objectIds.some((id) => c.deviceIds.includes(id))).length;
  const pinned = c.orderPinned || c.hops.some((h) => h.chains.some((ch) => ch.pinned)) || devices.some((d) => d.pinned);
  const accepts = c.kind === "lights" ? devType("light") : c.kind === "sockets" ? devType("socket") : null;
  const drop = {
    onDragOver: (e: DragEvent) => {
      if (accepts !== null && e.dataTransfer.types.includes(accepts)) {
        e.preventDefault();
        setOver(true);
      }
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => {
      setOver(false);
      if (accepts === null) return;
      const id = e.dataTransfer.getData(accepts);
      if (id !== "") actions.assign(id, c.id);
    },
  };
  const go = (tab: "diagram" | "plan") => {
    wiringStore.getState().set({ focus: c.id });
    setTab(tab);
  };
  return (
    <Card
      {...drop}
      className={cn(
        "transition-[box-shadow,background-color] duration-150",
        focus === c.id && "ring-foreground/30",
        over && "bg-muted/50 ring-2 ring-primary",
      )}
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Badge variant="outline" className="font-mono">
            {c.label}
          </Badge>
          <span className="truncate">{c.name}</span>
        </CardTitle>
        <CardDescription>{kindText(c)}</CardDescription>
        <CardAction className="flex items-center gap-1">
          {pinned && (
            <Badge variant="secondary" title="Has changes by you (pinned)">
              Pinned
            </Badge>
          )}
          {warns > 0 && <Badge variant="warning">{warns === 1 ? "1 warning" : `${warns} warnings`}</Badge>}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <dl className="m-0 grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2 gap-y-1 [&_dd]:m-0 [&_dt]:text-muted-foreground">
          <dt>Cable</dt>
          <dd>
            {placeholderCable(c)}
            <span className="text-muted-foreground">
              {c.kind === "direct" ? ", direct from the board" : `, ${c.hops.length === 1 ? "1 junction box" : `${c.hops.length} junction boxes`}`}
            </span>
          </dd>
          <dt>Rooms</dt>
          <dd>{rooms.length > 0 ? rooms.join(", ") : <span className="text-muted-foreground">None yet</span>}</dd>
        </dl>
        <div className="flex min-h-11 flex-wrap content-start gap-1 rounded-md bg-muted/50 p-1.5">
          {devices.length === 0 && <span className="self-center px-1 text-muted-foreground">No devices. Edit to assign some, or drag a symbol here.</span>}
          {devices.map((d) => {
            const draggable = d.kind === "socket" || d.kind === "light";
            return (
              <span
                key={d.id}
                className={cn(
                  "flex size-8 items-center justify-center rounded-md border bg-background text-foreground transition-colors",
                  draggable && "cursor-grab hover:border-ring active:cursor-grabbing",
                  d.pinned && "border-dashed border-foreground/50",
                )}
                title={`${d.name}, ${d.roomName}${d.pinned ? " (moved here by you)" : ""}${draggable ? ". Drag onto another circuit to move it." : ""}`}
                draggable={draggable}
                onDragStart={(e) => startDrag(e, { [devType(d.kind)]: d.id })}
              >
                <DeviceIcon dev={d} className="size-6" />
              </span>
            );
          })}
        </div>
      </CardContent>
      <CardFooter className="mt-auto flex-wrap gap-1 border-t">
        <Button variant="outline" size="sm" onClick={() => wiringStore.getState().set({ dialog: c.id })}>
          <HugeiconsIcon icon={Edit02Icon} strokeWidth={2} data-icon="inline-start" />
          Edit
        </Button>
        <Button variant="ghost" size="sm" onClick={() => go("diagram")}>
          Circuit diagram
          <HugeiconsIcon icon={ArrowUpRight01Icon} strokeWidth={2} data-icon="inline-end" />
        </Button>
        <Button variant="ghost" size="sm" onClick={() => go("plan")}>
          Show on plan
          <HugeiconsIcon icon={ArrowUpRight01Icon} strokeWidth={2} data-icon="inline-end" />
        </Button>
      </CardFooter>
    </Card>
  );
}

/* =========================================================================================
 * Circuit diagram tab: the board's tree
 * ========================================================================================= */

type Sel = { kind: "circuit" | "box"; circuitId: string; boxId?: string } | null;

function hintAt(e: DragEvent, text: string) {
  wiringStore.getState().set({ hint: { text, x: e.clientX, y: e.clientY } });
}
const clearHint = () => wiringStore.getState().set({ hint: null });

const NODE_SEL = "border-primary bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground";

export function DiagramPage() {
  const t = useTopology();
  const focus = useWiring((st) => st.focus);
  const [sel, setSel] = useState<Sel>(null);
  const deviceSel = useSelectedDeviceId();
  useEffect(() => {
    const end = () => clearHint();
    window.addEventListener("dragend", end);
    window.addEventListener("drop", end);
    return () => {
      window.removeEventListener("dragend", end);
      window.removeEventListener("drop", end);
    };
  }, []);
  useEffect(() => {
    if (focus === null) return;
    document.querySelector(`[data-circuit-block="${focus}"]`)?.scrollIntoView({ block: "nearest" });
  }, [focus]);
  if (t === null) return null;
  const off = [...t.devices.values()].filter((d) => d.circuitId === null && d.kind !== "board");
  const pickCircuit = (id: string) => {
    sessionStore.getState().clearSelection();
    setSel({ kind: "circuit", circuitId: id });
    wiringStore.getState().set({ focus: id });
  };
  const pickBox = (cid: string, boxId: string) => {
    sessionStore.getState().clearSelection();
    setSel({ kind: "box", circuitId: cid, boxId });
    wiringStore.getState().set({ focus: cid });
  };
  const pickDevice = (id: string) => {
    setSel(null);
    sessionStore.getState().select([{ kind: "device", id }]);
    const c = t.devices.get(id)?.circuitId;
    if (c) wiringStore.getState().set({ focus: c });
  };
  const active = deviceSel !== null ? null : sel;
  const close = () => {
    setSel(null);
    sessionStore.getState().clearSelection();
  };

  return (
    <div className="relative grid h-full min-h-0 grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="flex min-h-0 flex-col gap-2 overflow-y-auto border-r p-3" aria-label="Not on a circuit">
        <h2 className="text-sm font-medium">Not on a circuit</h2>
        <p className="text-muted-foreground">Devices on the plan that no circuit serves. Drag one into the diagram.</p>
        {off.length === 0 ? (
          <p className="rounded-md bg-muted/50 p-2 text-muted-foreground">Every device is on a circuit.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {off.map((d) => (
              <li key={d.id}>
                <Button
                  variant="outline"
                  className={cn("w-full cursor-grab justify-start", deviceSel === d.id && NODE_SEL)}
                  draggable
                  onDragStart={(e) => startDrag(e, { [devType(d.kind)]: d.id })}
                  onClick={() => pickDevice(d.id)}
                >
                  <HugeiconsIcon icon={DragDropVerticalIcon} strokeWidth={2} className="text-muted-foreground" />
                  <DeviceIcon dev={d} /> {d.name} <span className="text-muted-foreground">{d.roomName}</span>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <main
        className="min-h-0 overflow-auto bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:16px_16px]"
        aria-label="Circuit diagram"
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <div
          className="flex w-max items-start gap-0 p-6 pr-[23rem]"
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div className="sticky top-6 flex flex-col items-center">
            <div className="flex min-w-32 flex-col rounded-lg border-2 border-foreground bg-card px-3 py-2 shadow-sm">
              <span className="font-medium">Main board</span>
              <span className="text-muted-foreground">{t.board?.roomName ?? "missing"}</span>
            </div>
          </div>
          <div className="mt-5 w-6 shrink-0 border-t-2 border-foreground/40" />
          <div className="relative flex flex-col gap-3 border-l-2 border-foreground/40 pl-6">
            {t.circuits.map((c) => (
              <CircuitBlock key={c.id} t={t} c={c} sel={active} deviceSel={deviceSel} onCircuit={pickCircuit} onBox={pickBox} onDevice={pickDevice} />
            ))}
          </div>
        </div>
      </main>
      <DiagramInspector t={t} sel={active} deviceSel={deviceSel} onClose={close} />
    </div>
  );
}

function CircuitBlock({ t, c, sel, deviceSel, onCircuit, onBox, onDevice }: {
  t: Topology; c: TCircuit; sel: Sel; deviceSel: string | null;
  onCircuit: (id: string) => void; onBox: (cid: string, boxId: string) => void; onDevice: (id: string) => void;
}) {
  const [over, setOver] = useState(false);
  const accepts = c.kind === "lights" ? devType("light") : c.kind === "sockets" ? devType("socket") : null;
  const on = sel?.circuitId === c.id && sel.kind === "circuit";
  return (
    <section
      className={cn(
        "relative rounded-lg border bg-card p-2 shadow-xs transition-[box-shadow,background-color] duration-150",
        "before:absolute before:top-5 before:-left-[26px] before:w-6 before:border-t-2 before:border-foreground/40",
        over && "bg-muted ring-2 ring-primary",
      )}
      data-circuit-block={c.id}
      onDragOver={(e) => {
        if (accepts === null || !e.dataTransfer.types.includes(accepts)) return;
        e.preventDefault();
        setOver(true);
        hintAt(e, `Into ${c.label}, its box in the device's room`);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        clearHint();
        if (accepts === null) return;
        const id = e.dataTransfer.getData(accepts);
        if (id !== "") actions.assign(id, c.id);
      }}
    >
      <div className="flex items-start gap-3">
        <Button variant="outline" className={cn("h-auto min-w-44 flex-col items-start gap-0 py-1.5", on && NODE_SEL)} onClick={() => onCircuit(c.id)}>
          <span className="flex items-center gap-1.5">
            <span className="font-mono">{c.label}</span> {c.name}
          </span>
          <span className={cn("font-normal", on ? "text-primary-foreground/70" : "text-muted-foreground")}>
            {c.kind === "direct" ? "Direct connection" : `${placeholderCable(c)}`}
          </span>
        </Button>
        <div className="flex flex-col gap-1.5">
          {c.directDeviceId !== null && (
            <div className="flex items-center gap-2">
              <Badge variant="outline">Direct</Badge>
              <DevChip t={t} id={c.directDeviceId} sel={deviceSel} onDevice={onDevice} />
            </div>
          )}
          {c.hops.length === 0 && c.directDeviceId === null && <span className="py-1.5 text-muted-foreground">Empty: drag {c.kind} here</span>}
          {c.hops.map((h, i) => (
            <HopLine key={h.boxId} t={t} c={c} hop={h} index={i} sel={sel} deviceSel={deviceSel} onBox={onBox} onDevice={onDevice} />
          ))}
        </div>
      </div>
    </section>
  );
}

function HopLine({ t, c, hop, index, sel, deviceSel, onBox, onDevice }: {
  t: Topology; c: TCircuit; hop: THop; index: number; sel: Sel; deviceSel: string | null;
  onBox: (cid: string, boxId: string) => void; onDevice: (id: string) => void;
}) {
  const [over, setOver] = useState(false);
  const order = c.hops.map((h) => h.boxId);
  const on = sel?.kind === "box" && sel.circuitId === c.id && sel.boxId === hop.boxId;
  const type = chainType(c.id, hop.boxId);
  const all = hop.chains.map((ch) => ch.deviceIds);
  /** Put `id` before `beforeId` (or at the end of chain `chainIdx`); devices from another room only change Circuit. */
  const insert = (id: string, beforeId: string | null, chainIdx: number) => {
    const dev = t.devices.get(id);
    if (dev === undefined) return;
    if (dev.circuitId !== c.id) actions.assign(id, c.id);
    const box = t.boxes.get(hop.boxId)!;
    const sameRoom = dev.spaceId === box.spaceId;
    if (!sameRoom || dev.kind !== "socket") return;
    const next = all.map((ch) => ch.filter((x) => x !== id));
    const target = next[chainIdx] ?? (next[chainIdx] = []);
    const at = beforeId === null ? target.length : target.indexOf(beforeId);
    target.splice(at < 0 ? target.length : at, 0, id);
    actions.setChains(c.id, hop.boxId, next);
  };
  const sockets = hop.chains.some((ch) => ch.kind === "socket");
  const ht = hopType(c.id);
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-md p-0.5 transition-colors",
        over && "bg-muted shadow-[inset_0_2px_0_var(--primary)]",
      )}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(ht)) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
        hintAt(e, `${index === 0 ? "Feeder" : "Hub link"}: before ${boxName(t, hop.boxId)}`);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (!e.dataTransfer.types.includes(ht)) return;
        e.preventDefault();
        e.stopPropagation();
        clearHint();
        const from = e.dataTransfer.getData(ht);
        actions.setOrder(c.id, moveItem(order, order.indexOf(from), index));
      }}
    >
      <Badge variant={index === 0 ? "secondary" : "outline"} className="mt-1 w-16 shrink-0">
        {index === 0 ? "Feeder" : "Hub link"}
      </Badge>
      <Button
        variant="outline"
        className={cn("shrink-0 cursor-grab", on && NODE_SEL)}
        draggable
        onDragStart={(e) => startDrag(e, { [ht]: hop.boxId })}
        onClick={() => onBox(c.id, hop.boxId)}
        title="Drag up or down to change the order the circuit visits its boxes"
      >
        <HugeiconsIcon icon={DragDropVerticalIcon} strokeWidth={2} className={on ? "text-primary-foreground/70" : "text-muted-foreground"} />
        <span className={cn("size-2.5 border-[1.5px]", on ? "border-primary-foreground" : "border-foreground")} aria-hidden="true" />
        {boxName(t, hop.boxId)}
      </Button>
      <div className="flex flex-col gap-1">
        {hop.chains.map((ch, ci) => (
          <span key={ch.key} className="flex flex-wrap items-center gap-1">
            {ch.kind === "light" && <span className="pr-1 text-muted-foreground">{controlsText(t, ch)}:</span>}
            {sockets && hop.chains.length > 1 && <span className="pr-1 text-muted-foreground">Chain {ci + 1}:</span>}
            {ch.deviceIds.map((id, i) => (
              <span key={id} className="flex items-center gap-1">
                {i > 0 && <span className="h-px w-2 bg-foreground/40" aria-hidden="true" />}
                <DevChip
                  t={t}
                  id={id}
                  sel={deviceSel}
                  onDevice={onDevice}
                  drop={{
                    types: [devType("socket"), devType("light"), type],
                    hint: (devId) => {
                      const d = t.devices.get(devId);
                      const box = t.boxes.get(hop.boxId)!;
                      const where =
                        d !== undefined && d.spaceId === box.spaceId && d.kind === "socket"
                          ? `${boxName(t, hop.boxId)}, before ${t.devices.get(id)?.name}`
                          : d !== undefined && d.spaceId === box.spaceId
                            ? `${c.label}, ${boxName(t, hop.boxId)}`
                            : `${c.label}, its box in ${d?.roomName ?? "the device's room"}`;
                      return `Into ${where}`;
                    },
                    onDrop: (devId) => insert(devId, id, ci),
                  }}
                />
              </span>
            ))}
          </span>
        ))}
        {hop.switchIds.length > 0 && (
          <span className="flex flex-wrap items-center gap-1">
            <span className="pr-1 text-muted-foreground">Switch cables:</span>
            {hop.switchIds.map((id) => (
              <DevChip key={id} t={t} id={id} sel={deviceSel} onDevice={onDevice} />
            ))}
          </span>
        )}
      </div>
    </div>
  );
}

function DevChip({ t, id, sel, onDevice, drop }: {
  t: Topology; id: string; sel: string | null; onDevice: (id: string) => void;
  drop?: { types: string[]; hint: (devId: string) => string; onDrop: (devId: string) => void };
}) {
  const [over, setOver] = useState(false);
  const d = t.devices.get(id);
  if (d === undefined) return null;
  const match = (e: DragEvent) => drop?.types.find((ty) => e.dataTransfer.types.includes(ty.toLowerCase()));
  const dragging = (e: DragEvent) => e.dataTransfer.types.find((ty) => ty.startsWith("application/x-wp-dev-"));
  const draggable = d.kind === "socket" || d.kind === "light";
  return (
    <Button
      variant="outline"
      size="sm"
      className={cn(
        "bg-background",
        draggable && "cursor-grab",
        d.pinned && "border-dashed border-foreground/50",
        over && "shadow-[inset_2px_0_0_var(--primary)] ring-2 ring-primary/40",
        sel === id && NODE_SEL,
      )}
      draggable={draggable}
      onDragStart={(e) => startDrag(e, { [devType(d.kind)]: id })}
      onDragOver={(e) => {
        if (drop === undefined || match(e) === undefined) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
        // The dragged ID is not readable during dragover: the hint names the place, the drop decides.
        if (dragging(e) !== undefined) hintAt(e, drop.hint(wiringStore.getState().dragId ?? ""));
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const m = match(e);
        if (drop === undefined || m === undefined) return;
        e.preventDefault();
        e.stopPropagation();
        clearHint();
        const devId = e.dataTransfer.getData(devType("socket")) || e.dataTransfer.getData(devType("light"));
        if (devId !== "" && devId !== id) drop.onDrop(devId);
      }}
      onClick={() => onDevice(id)}
      title={`${d.name}, ${d.roomName}${d.pinned ? " (pinned by you)" : ""}`}
    >
      <DeviceIcon dev={d} className="size-3.5" />
      {d.name}
      <span className={sel === id ? "text-primary-foreground/70" : "text-muted-foreground"}>{d.roomName}</span>
    </Button>
  );
}

/** The hint next to the pointer while dragging. */
export function DragHint() {
  const hint = useWiring((st) => st.hint);
  if (hint === null) return null;
  return (
    <div
      className="pointer-events-none fixed z-50 rounded-md bg-foreground px-2 py-1 text-background shadow-md"
      style={{ left: hint.x + 14, top: hint.y + 12 }}
      role="status"
    >
      {hint.text}
    </div>
  );
}

/* ---------- the diagram's floating inspector ---------- */

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-2">
      <span className="text-muted-foreground">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function DiagramInspector({ t, sel, deviceSel, onClose }: { t: Topology; sel: Sel; deviceSel: string | null; onClose: () => void }) {
  let body: ReactNode = null;
  let title: ReactNode = "";
  let action: ReactNode = null;
  if (deviceSel !== null) {
    const d = t.devices.get(deviceSel);
    if (d !== undefined) {
      title = (
        <>
          <DeviceIcon dev={d} /> {d.name} <span className="font-normal text-muted-foreground">{d.roomName}</span>
        </>
      );
      const c = t.circuits.find((x) => x.id === d.circuitId);
      const options = t.circuits.filter((x) => (d.kind === "socket" ? x.kind === "sockets" : d.kind === "light" ? x.kind === "lights" : false));
      const hop = c?.hops.find((h) => h.chains.some((ch) => ch.deviceIds.includes(d.id)) || h.switchIds.includes(d.id));
      const chainIdx = hop?.chains.findIndex((ch) => ch.deviceIds.includes(d.id)) ?? -1;
      const pos = hop === undefined || chainIdx < 0 ? -1 : hop.chains[chainIdx]!.deviceIds.indexOf(d.id);
      if (d.pinned) action = <PinTag title="Circuit set by you" onUnpin={() => actions.unassign(d.id)} />;
      body = (
        <>
          <Field label="Circuit">
            {options.length > 0 ? (
              <NativeSelect
                className="w-full"
                value={d.circuitId ?? ""}
                onChange={(e) => (e.target.value === "" ? actions.takeOff(d.id) : actions.assign(d.id, e.target.value))}
              >
                <NativeSelectOption value="">No circuit</NativeSelectOption>
                {options.map((o) => (
                  <NativeSelectOption key={o.id} value={o.id}>
                    {o.label} {o.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            ) : (
              <span>{c === undefined ? "No circuit" : `${c.label} ${c.name}`}</span>
            )}
          </Field>
          {hop !== undefined && <Field label="Joined at">{boxName(t, hop.boxId)}</Field>}
          {d.kind === "socket" && hop !== undefined && pos > 0 && c !== undefined && (
            <Button
              variant="outline"
              className="self-start"
              onClick={() => {
                const next = hop.chains.map((ch) => [...ch.deviceIds]);
                next.splice(chainIdx + 1, 0, next[chainIdx]!.splice(pos));
                actions.setChains(c.id, hop.boxId, next);
              }}
            >
              Start a new chain here
            </Button>
          )}
          {d.kind === "switch" && (
            <>
              <Separator />
              <SwitchLinksSection />
            </>
          )}
        </>
      );
    }
  } else if (sel?.kind === "circuit") {
    const c = t.circuits.find((x) => x.id === sel.circuitId);
    if (c !== undefined) {
      title = (
        <>
          <span className="font-mono">{c.label}</span> {c.name}
        </>
      );
      const pinned = c.orderPinned || c.hops.some((h) => h.chains.some((ch) => ch.pinned));
      if (pinned) action = <PinTag title="Order or chains set by you" onUnpin={() => actions.unpinCircuit(c.id)} />;
      body = (
        <>
          <Field label="Cable">
            {placeholderCable(c)} <span className="text-muted-foreground">placeholder</span>
          </Field>
          <Field label="Boxes in order">{c.hops.map((h) => boxName(t, h.boxId)).join(", ") || "None"}</Field>
          <Button
            variant="outline"
            className="self-start"
            onClick={() => {
              wiringStore.getState().set({ dialog: c.id });
              setTab("circuits");
            }}
          >
            <HugeiconsIcon icon={Edit02Icon} strokeWidth={2} data-icon="inline-start" />
            Edit in Circuits
          </Button>
        </>
      );
    }
  } else if (sel?.kind === "box" && sel.boxId !== undefined) {
    const b = t.boxes.get(sel.boxId);
    const c = t.circuits.find((x) => x.id === sel.circuitId);
    if (b !== undefined && c !== undefined) {
      title = boxName(t, b.id);
      const i = c.hops.findIndex((h) => h.boxId === b.id);
      const order = c.hops.map((h) => h.boxId);
      if (c.orderPinned) action = <PinTag title="Order set by you" onUnpin={() => actions.unpinCircuit(c.id)} />;
      body = (
        <>
          <Field label="Junction box">
            {b.roomName}, {b.cross} mm², {b.user ? "placed by you" : "suggested above the door"}
          </Field>
          <Field label={`On ${c.label}`}>{i === 0 ? "Feeder from the board" : `Hub link from ${boxName(t, order[i - 1]!)}`}</Field>
          <div className="flex items-center gap-2">
            <ButtonGroup>
              <Button variant="outline" disabled={i === 0} onClick={() => actions.setOrder(c.id, moveItem(order, i, i - 1))}>
                Earlier
              </Button>
              <Button variant="outline" disabled={i === order.length - 1} onClick={() => actions.setOrder(c.id, moveItem(order, i, i + 2))}>
                Later
              </Button>
            </ButtonGroup>
            {b.user && (
              <Button variant="destructive" onClick={() => actions.removeBox(b.id)}>
                Remove box
              </Button>
            )}
          </div>
          <p className="text-muted-foreground">Move the box itself on the Plan tab.</p>
        </>
      );
    }
  }
  if (body === null) return null;
  return (
    <Card
      size="sm"
      className="absolute top-3 right-3 z-10 max-h-[calc(100%-1.5rem)] w-[22rem] overflow-y-auto shadow-lg animate-in fade-in-0 slide-in-from-right-2 duration-200"
      aria-label="Selected"
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-1.5">{title}</CardTitle>
        <CardAction className="flex items-center gap-1">
          {action}
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close">
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {body}
        <MiniMap t={t} />
      </CardContent>
    </Card>
  );
}
