// PROTOTYPE (throwaway, branch prototype/circuit-list-shadcn), round 8: the Circuit diagram tab,
// rebuilt to the approved still (prototypes/circuit-redesign/stills/diagram.png).
//   An outline tree with indent guides: Main board > Circuit > its boxes, numbered in cable order
//   (1 is fed from the board, each next one from the one before). Devices are icon + name; a muted
//   line under them only for two-way or multi-gang switching; an amber "no switch" tag on a light no
//   switch turns on. Circuits collapse. Drag a box row to reorder, a device to insert or move it.
//   "Not on a circuit: N" is a pill in the toolbar. The inspector is docked on the right.
import { useEffect, useState, type DragEvent, type ReactNode } from "react";
import {
  Alert02Icon,
  ArrowDown01Icon,
  ArrowDown02Icon,
  ArrowRight01Icon,
  ArrowRight02Icon,
  ArrowUp02Icon,
  Cancel01Icon,
  DragDropVerticalIcon,
  Edit02Icon,
  UnfoldMoreIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { sessionStore } from "../session/store.ts";
import { AddSwitchButton } from "./AddSwitchUi.tsx";
import { MiniMap } from "./MiniMap.tsx";
import {
  BoxGlyph,
  CodeChip,
  DeviceIcon,
  devType,
  hopType,
  PinTag,
  placeholderCable,
  startDrag,
  SwitchLinksSection,
  Tip,
  useSelectedDeviceId,
} from "./parts.tsx";
import { setTab } from "./shell.tsx";
import type { TCircuit, TDevice, THop, Topology } from "./topology.ts";
import { actions, moveItem, useTopology, useWiring, wiringStore } from "./wiringStore.ts";

type Sel = { kind: "circuit" | "box"; circuitId: string; boxId?: string } | null;
type Guide = "line" | "end" | "none";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const hintAt = (e: DragEvent, text: string) =>
  wiringStore.getState().set({ hint: { text, x: e.clientX, y: e.clientY } });
const clearHint = () => wiringStore.getState().set({ hint: null });
const accepts = (c: TCircuit) =>
  c.kind === "lights" ? devType("light") : c.kind === "sockets" ? devType("socket") : null;
const draggedDevice = (e: DragEvent) =>
  e.dataTransfer.getData(devType("socket")) || e.dataTransfer.getData(devType("light"));
const boxLabel = (t: Topology, id: string) => {
  const b = t.boxes.get(id);
  return b === undefined ? "?" : `${b.roomName} box${b.user ? " (placed)" : ""}`;
};
const switchLabel = (d: TDevice) => (d.gangs > 1 ? `${d.name}, ${d.gangs} gangs` : d.name);
const defaultOpen = (c: TCircuit) => c.kind === "lights" || c.kind === "sockets";

/** The unswitched lights (no gang turns them on). */
const unswitchedIds = (t: Topology) =>
  new Set(t.warnings.filter((w) => w.ruleId === "proto-light-unswitched").flatMap((w) => w.objectIds));

export function DiagramPage() {
  const t = useTopology();
  const focus = useWiring((st) => st.focus);
  const [sel, setSel] = useState<Sel>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [boardOpen, setBoardOpen] = useState(true);
  const [showOff, setShowOff] = useState(false);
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
    setOpen((o) => ({ ...o, [focus]: true }));
    requestAnimationFrame(() =>
      document.querySelector(`[data-circuit-block="${focus}"]`)?.scrollIntoView({ block: "nearest" }),
    );
  }, [focus]);
  if (t === null) return null;
  const isOpen = (c: TCircuit) => open[c.id] ?? defaultOpen(c);
  const allOpen = boardOpen && t.circuits.every(isOpen);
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
  const close = () => {
    setSel(null);
    sessionStore.getState().clearSelection();
  };
  const active = deviceSel !== null ? null : sel;
  const ctx: Ctx = {
    t,
    sel: active,
    deviceSel,
    pickCircuit,
    pickBox,
    pickDevice,
    unswitched: unswitchedIds(t),
  };

  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_20rem] text-[13px] leading-5">
      <div className="flex min-h-0 min-w-0 flex-col">
        <header className="flex h-13 shrink-0 items-center gap-3 pr-4 pl-6">
          <h1 className="text-[15px] font-semibold">Board tree</h1>
          <OffPill count={off.length} open={showOff} onToggle={() => setShowOff((s) => !s)} />
          <span className="ml-auto text-xs text-muted-foreground">
            Drag a box or device to change the order.
          </span>
          <Button
            variant="ghost"
            className="h-8 text-[13px]"
            onClick={() => {
              setBoardOpen(true);
              setOpen(Object.fromEntries(t.circuits.map((c) => [c.id, !allOpen])));
            }}
          >
            <HugeiconsIcon icon={UnfoldMoreIcon} strokeWidth={1.75} data-icon="inline-start" />
            {allOpen ? "Collapse all" : "Expand all"}
          </Button>
        </header>
        {showOff && off.length > 0 && (
          <div
            className="mx-6 mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-muted/50 px-3 py-2 animate-in fade-in-0 slide-in-from-top-1"
            aria-label="Not on a circuit"
          >
            <span className="text-xs text-muted-foreground">Drag one into a circuit:</span>
            {off.map((d) => (
              <DevItem key={d.id} ctx={ctx} id={d.id} room />
            ))}
          </div>
        )}
        <main
          className="min-h-0 flex-1 overflow-auto pr-4 pb-6"
          aria-label="Circuit diagram"
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div className="flex min-h-8 items-start rounded-lg pr-2">
            <span className="w-6 shrink-0" />
            <Chevron open={boardOpen} onClick={() => setBoardOpen((o) => !o)} label="Main board" />
            <BoxGlyph solid className="mt-2 mr-2 ml-0.5 text-foreground" />
            <span className="leading-8 font-semibold">Main board</span>
            <span className="ml-3 text-xs leading-8 text-muted-foreground">
              {t.board?.roomName ?? "missing"} · {plural(t.circuits.length, "circuit")}
            </span>
          </div>
          {boardOpen &&
            t.circuits.map((c, ci) => {
              const last = ci === t.circuits.length - 1;
              return (
                <CircuitBlock
                  key={c.id}
                  ctx={ctx}
                  c={c}
                  last={last}
                  open={isOpen(c)}
                  onToggle={() => setOpen((o) => ({ ...o, [c.id]: !isOpen(c) }))}
                />
              );
            })}
        </main>
      </div>
      <DiagramInspector ctx={ctx} onClose={close} />
    </div>
  );
}

interface Ctx {
  t: Topology;
  sel: Sel;
  deviceSel: string | null;
  unswitched: Set<string>;
  pickCircuit: (id: string) => void;
  pickBox: (cid: string, boxId: string) => void;
  pickDevice: (id: string) => void;
}

function OffPill({ count, open, onToggle }: { count: number; open: boolean; onToggle: () => void }) {
  const [over, setOver] = useState(false);
  return (
    <Tip
      text={
        count > 0
          ? "Show the devices no circuit serves"
          : "Every device is on a circuit. Drop one here to take it off."
      }
    >
      <button
        type="button"
        className={cn(
          "inline-flex h-5 items-center gap-1 rounded-full bg-muted px-2 text-xs leading-4 font-medium text-foreground/80 transition-colors",
          count > 0 && "bg-warning/15 text-warning-foreground hover:bg-warning/25 dark:bg-warning/20",
          count === 0 && "cursor-default",
          over && "ring-2 ring-primary",
        )}
        aria-expanded={count > 0 ? open : undefined}
        onClick={() => count > 0 && onToggle()}
        onDragOver={(e) => {
          if (
            !e.dataTransfer.types.includes(devType("socket")) &&
            !e.dataTransfer.types.includes(devType("light"))
          )
            return;
          e.preventDefault();
          setOver(true);
          hintAt(e, "Take it off its circuit");
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          setOver(false);
          const id = draggedDevice(e);
          if (id === "") return;
          e.preventDefault();
          clearHint();
          actions.takeOff(id);
        }}
      >
        Not on a circuit: {count}
        {count > 0 && (
          <HugeiconsIcon
            icon={open ? ArrowDown01Icon : ArrowRight01Icon}
            strokeWidth={2}
            className="size-3"
          />
        )}
      </button>
    </Tip>
  );
}

function Chevron({ open, onClick, label }: { open: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      className="grid h-8 w-5 shrink-0 place-items-center rounded text-muted-foreground hover:text-foreground"
      aria-expanded={open}
      aria-label={`${open ? "Collapse" : "Expand"} ${label}`}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <HugeiconsIcon icon={open ? ArrowDown01Icon : ArrowRight01Icon} strokeWidth={2} className="size-3.5" />
    </button>
  );
}

/** Indent columns, each drawing its guide: on through the row, ending at its middle, or none. */
function Indent({ guides }: { guides: Guide[] }) {
  return (
    <>
      {guides.map((g, i) => (
        <span key={i} className="relative w-5 shrink-0 self-stretch" aria-hidden="true">
          {g !== "none" && (
            <span
              className={cn(
                "absolute top-0 left-[9px] w-px bg-foreground/15",
                g === "line" ? "bottom-0" : "h-4",
              )}
            />
          )}
        </span>
      ))}
    </>
  );
}

function CircuitBlock({
  ctx,
  c,
  last,
  open,
  onToggle,
}: {
  ctx: Ctx;
  c: TCircuit;
  last: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const { t, sel } = ctx;
  const [over, setOver] = useState(false);
  const type = accepts(c);
  const on = sel?.kind === "circuit" && sel.circuitId === c.id;
  const devices = c.deviceIds.length;
  const meta =
    c.kind === "direct"
      ? "direct from the board"
      : open
        ? `${placeholderCable(c)} · ${plural(c.hops.length, "box", "boxes")}`
        : `${plural(c.hops.length, "box", "boxes")} · ${c.kind === "sockets" ? plural(devices, "socket") : plural(devices, "device")}`;
  return (
    <div data-circuit-block={c.id}>
      <div
        role="button"
        tabIndex={0}
        data-sel={on}
        className={cn(
          "group/row flex min-h-8 cursor-pointer items-start rounded-lg pr-2 transition-colors hover:bg-muted/40",
          "data-[sel=true]:bg-muted data-[sel=true]:ring-1 data-[sel=true]:ring-foreground/15 data-[sel=true]:ring-inset",
          over && "bg-muted ring-2 ring-primary ring-inset",
        )}
        onClick={() => ctx.pickCircuit(c.id)}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && e.key === "Enter") ctx.pickCircuit(c.id);
        }}
        onDragOver={(e) => {
          if (type === null || !e.dataTransfer.types.includes(type)) return;
          e.preventDefault();
          setOver(true);
          hintAt(e, `Into ${c.label}, its box in the device's room`);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          setOver(false);
          clearHint();
          if (type === null) return;
          const id = e.dataTransfer.getData(type);
          if (id !== "") actions.assign(id, c.id);
        }}
      >
        <span className="w-6 shrink-0" />
        <Indent guides={[last ? "end" : "line"]} />
        <Chevron open={open} onClick={onToggle} label={`${c.label} ${c.name}`} />
        <CodeChip label={c.label} className="mt-[7px] mr-2 ml-0.5" />
        <span className="leading-8 font-semibold">{c.name}</span>
        <span className="ml-3 text-xs leading-8 text-muted-foreground">{meta}</span>
        {(c.orderPinned || c.hops.some((h) => h.chains.some((ch) => ch.pinned))) && (
          <span className="mt-1.5 ml-2">
            <PinTag title="Order or chains set by you" onUnpin={() => actions.unpinCircuit(c.id)} />
          </span>
        )}
      </div>
      {open && (
        <>
          {c.directDeviceId !== null && (
            <div className="flex min-h-8 items-start pr-2">
              <span className="w-6 shrink-0" />
              <Indent guides={[last ? "none" : "line", "end"]} />
              <span className="w-[22px] shrink-0" />
              <span className="flex h-8 w-[132px] shrink-0 items-center text-muted-foreground">
                Own cable
              </span>
              <span className="flex min-h-8 items-center gap-3">
                <DevItem ctx={ctx} id={c.directDeviceId} />
                <span className="text-xs text-muted-foreground/70">direct from the board</span>
              </span>
            </div>
          )}
          {c.hops.length === 0 && c.directDeviceId === null && (
            <div className="flex min-h-8 items-start pr-2">
              <span className="w-6 shrink-0" />
              <Indent guides={[last ? "none" : "line", "end"]} />
              <span className="leading-8 text-muted-foreground">
                Empty: drag {c.kind === "lights" ? "a light" : "a socket"} onto {c.label}.
              </span>
            </div>
          )}
          {c.hops.map((h, i) => (
            <BoxRow
              key={h.boxId}
              ctx={ctx}
              c={c}
              hop={h}
              index={i}
              guides={[last ? "none" : "line", i === c.hops.length - 1 ? "end" : "line"]}
            />
          ))}
        </>
      )}
    </div>
  );
}

/** The muted line under a box: only for two-way and multi-gang switching, and split socket chains. */
function switchingNote(t: Topology, c: TCircuit, hop: THop): string | null {
  if (c.kind === "sockets" && hop.chains.length > 1) return `${hop.chains.length} chains from this box`;
  if (c.kind !== "lights") return null;
  const notes: string[] = [];
  const names = (ids: string[]) => {
    const ls = ids.map((id) => t.devices.get(id)!);
    if (ls.length === 1)
      return ls[0]!.spaceId === t.boxes.get(hop.boxId)?.spaceId
        ? ls[0]!.name
        : `${ls[0]!.roomName} ${ls[0]!.name.toLowerCase()}`;
    return ls.every((l) => l.spaceId === t.boxes.get(hop.boxId)?.spaceId)
      ? "Lights"
      : ls.map((l) => `${l.roomName} ${l.name.toLowerCase()}`).join(", ");
  };
  for (const ch of hop.chains) {
    if (ch.kind !== "light" || ch.controls.length < 2) continue;
    const sw = ch.controls.map((x) => {
      const d = t.devices.get(x.switchId)!;
      const where = d.spaceId === t.boxes.get(hop.boxId)?.spaceId ? "" : ` (${d.roomName})`;
      return `${d.name}${d.gangs > 1 ? ` gang ${x.gang}` : ""}${where}`;
    });
    notes.push(
      `${names(ch.deviceIds)} switched by ${sw.join(" + ")}, ${ch.controls.length === 2 ? "two-way" : `${ch.controls.length}-way`}`,
    );
  }
  const multi = hop.switchIds.map((id) => t.devices.get(id)!).filter((d) => d.gangs > 1);
  for (const sw of multi) {
    const gs = t.gangs.filter((g) => g.switchId === sw.id);
    const parts = gs.map((g) =>
      g.lightIds.length > 0 ? `${names(g.lightIds)} switched by gang ${g.gang}` : `gang ${g.gang} not linked`,
    );
    notes.push(`${multi.length > 1 ? `${sw.name}: ` : ""}${parts.join(" · ")}`);
  }
  return notes.length === 0 ? null : notes.join("; ");
}

function BoxRow({
  ctx,
  c,
  hop,
  index,
  guides,
}: {
  ctx: Ctx;
  c: TCircuit;
  hop: THop;
  index: number;
  guides: Guide[];
}) {
  const { t, sel } = ctx;
  const [over, setOver] = useState<"box" | "dev" | null>(null);
  const order = c.hops.map((h) => h.boxId);
  const on = sel?.kind === "box" && sel.circuitId === c.id && sel.boxId === hop.boxId;
  const ht = hopType(c.id);
  const dt = accepts(c);
  const box = t.boxes.get(hop.boxId)!;
  const all = hop.chains.map((ch) => ch.deviceIds);
  /** Put `id` before `beforeId` (or at the end of chain `chainIdx`); devices from another room only change Circuit. */
  const insert = (id: string, beforeId: string | null, chainIdx: number) => {
    const dev = t.devices.get(id);
    if (dev === undefined) return;
    if (dev.circuitId !== c.id) actions.assign(id, c.id);
    if (dev.spaceId !== box.spaceId || dev.kind !== "socket") return;
    const next = all.map((ch) => ch.filter((x) => x !== id));
    const target = next[chainIdx] ?? (next[chainIdx] = []);
    const at = beforeId === null ? target.length : target.indexOf(beforeId);
    target.splice(at < 0 ? target.length : at, 0, id);
    actions.setChains(c.id, hop.boxId, next);
  };
  const note = switchingNote(t, c, hop);
  const lights = c.kind === "lights";
  return (
    <div
      role="button"
      tabIndex={0}
      data-box-row={hop.boxId}
      data-sel={on}
      draggable
      aria-label={`${index + 1}, ${boxLabel(t, hop.boxId)}`}
      className={cn(
        "group/row relative flex min-h-8 cursor-pointer items-start rounded-lg pr-2 transition-colors hover:bg-muted/40",
        "data-[sel=true]:bg-muted data-[sel=true]:ring-1 data-[sel=true]:ring-foreground/15 data-[sel=true]:ring-inset",
        over === "box" && "bg-muted/60 shadow-[inset_0_2px_0_var(--primary)]",
        over === "dev" && "bg-muted/60 ring-2 ring-primary/50 ring-inset",
      )}
      onClick={() => ctx.pickBox(c.id, hop.boxId)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter") ctx.pickBox(c.id, hop.boxId);
        if (e.altKey && e.key === "ArrowUp" && index > 0)
          actions.setOrder(c.id, moveItem(order, index, index - 1));
        if (e.altKey && e.key === "ArrowDown" && index < order.length - 1)
          actions.setOrder(c.id, moveItem(order, index, index + 2));
      }}
      onDragStart={(e) => startDrag(e, { [ht]: hop.boxId })}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(ht)) {
          e.preventDefault();
          setOver("box");
          hintAt(e, `Box ${index + 1}: before ${boxLabel(t, hop.boxId)}`);
        } else if (dt !== null && e.dataTransfer.types.includes(dt)) {
          e.preventDefault();
          setOver("dev");
          hintAt(e, `Into ${c.label}, ${boxLabel(t, hop.boxId)} if it is in ${box.roomName}`);
        }
      }}
      onDragLeave={() => setOver(null)}
      onDrop={(e) => {
        setOver(null);
        clearHint();
        if (e.dataTransfer.types.includes(ht)) {
          e.preventDefault();
          const from = e.dataTransfer.getData(ht);
          actions.setOrder(c.id, moveItem(order, order.indexOf(from), index));
          return;
        }
        if (dt === null || !e.dataTransfer.types.includes(dt)) return;
        e.preventDefault();
        const id = e.dataTransfer.getData(dt);
        if (id !== "") insert(id, null, Math.max(0, all.length - 1));
      }}
    >
      <Tip text="Drag up or down to change the order the cable visits the boxes" side="left">
        <span className="grid h-8 w-6 shrink-0 cursor-grab place-items-center text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-visible/row:opacity-100 group-data-[sel=true]/row:opacity-100">
          <HugeiconsIcon icon={DragDropVerticalIcon} strokeWidth={1.75} className="size-3.5" />
        </span>
      </Tip>
      <Indent guides={guides} />
      <span className="w-[22px] shrink-0 text-center text-xs leading-8 font-semibold text-muted-foreground tabular-nums">
        {index + 1}
      </span>
      <span className="flex h-8 w-[132px] shrink-0 items-center gap-1.5 font-medium">
        <BoxGlyph className="text-foreground/70" />
        <span className="truncate">{boxLabel(t, hop.boxId)}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col py-1.5">
        <span className="flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1">
          {hop.chains.map((ch, ci) => (
            <span key={ch.key} className="inline-flex flex-wrap items-center">
              {ci > 0 && !lights && <span className="mr-3 h-4 w-px bg-foreground/15" aria-hidden="true" />}
              {ch.deviceIds.map((id, i) => (
                <span key={id} className="inline-flex items-center">
                  {i > 0 &&
                    (ch.kind === "socket" ? (
                      <HugeiconsIcon
                        icon={ArrowRight02Icon}
                        strokeWidth={1.75}
                        className="mx-1.5 size-3 text-muted-foreground/60"
                      />
                    ) : (
                      <span className="w-3" />
                    ))}
                  <DevItem
                    ctx={ctx}
                    id={id}
                    warn={ctx.unswitched.has(id)}
                    boxSpaceId={box.spaceId}
                    drop={{
                      types: [devType("socket"), devType("light")],
                      hint: (devId) => {
                        const d = t.devices.get(devId);
                        const where =
                          d !== undefined && d.spaceId === box.spaceId && d.kind === "socket"
                            ? `${boxLabel(t, hop.boxId)}, before ${t.devices.get(id)?.name}`
                            : d !== undefined && d.spaceId === box.spaceId
                              ? `${c.label}, ${boxLabel(t, hop.boxId)}`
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
          {hop.switchIds.map((id) => (
            <DevItem key={id} ctx={ctx} id={id} boxSpaceId={box.spaceId} />
          ))}
          {index === 0 && <span className="text-xs text-muted-foreground/70">feeder from the board</span>}
        </span>
        {note !== null && (
          <span className="mt-0.5 ml-[22px] text-xs leading-4 text-muted-foreground">{note}</span>
        )}
      </span>
    </div>
  );
}

/** A device in the tree: its symbol and name as text. Drag it; drop one on it to insert before it. */
function DevItem({
  ctx,
  id,
  warn = false,
  room = false,
  boxSpaceId,
  drop,
}: {
  ctx: Ctx;
  id: string;
  warn?: boolean;
  room?: boolean;
  boxSpaceId?: string;
  drop?: { types: string[]; hint: (devId: string) => string; onDrop: (devId: string) => void };
}) {
  const { t, deviceSel } = ctx;
  const [over, setOver] = useState(false);
  const d = t.devices.get(id);
  if (d === undefined) return null;
  const match = (e: DragEvent) => drop?.types.find((ty) => e.dataTransfer.types.includes(ty.toLowerCase()));
  const draggable = d.kind === "socket" || d.kind === "light";
  const on = deviceSel === id;
  return (
    <span className="inline-flex items-center gap-2">
      <Tip
        text={`${d.name}, ${d.roomName}${d.pinned ? " (pinned by you)" : ""}${warn ? ": no switch turns it on" : ""}`}
      >
        <button
          type="button"
          className={cn(
            "-mx-1 inline-flex h-6 items-center gap-1 rounded-md px-1 whitespace-nowrap text-foreground/80 transition-colors hover:bg-muted hover:text-foreground",
            draggable && "cursor-grab active:cursor-grabbing",
            d.pinned && "underline decoration-foreground/30 decoration-dashed underline-offset-4",
            over && "bg-muted shadow-[inset_2px_0_0_var(--primary)]",
            on && "bg-foreground text-background hover:bg-foreground hover:text-background",
          )}
          draggable={draggable}
          onDragStart={(e) => startDrag(e, { [devType(d.kind)]: id })}
          onDragOver={(e) => {
            if (drop === undefined || match(e) === undefined) return;
            e.preventDefault();
            e.stopPropagation();
            setOver(true);
            hintAt(e, drop.hint(wiringStore.getState().dragId ?? ""));
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            setOver(false);
            if (drop === undefined || match(e) === undefined) return;
            e.preventDefault();
            e.stopPropagation();
            clearHint();
            const devId = draggedDevice(e);
            if (devId !== "" && devId !== id) drop.onDrop(devId);
          }}
          onClick={(e) => {
            e.stopPropagation();
            ctx.pickDevice(id);
          }}
        >
          <DeviceIcon dev={d} className="size-[18px]" />
          {boxSpaceId !== undefined && d.spaceId !== boxSpaceId
            ? `${d.roomName} ${d.name.toLowerCase()}`
            : d.kind === "switch"
              ? switchLabel(d)
              : d.name}
          {room && <span className={on ? "text-background/70" : "text-muted-foreground"}>{d.roomName}</span>}
        </button>
      </Tip>
      {warn && (
        <span className="inline-flex h-5 items-center rounded-full bg-warning/15 pl-[7px] text-xs leading-4 font-medium text-warning-foreground dark:bg-warning/20">
          no switch
          <span className="mx-1 h-3 w-px bg-warning/40" aria-hidden="true" />
          <AddSwitchButton
            lightIds={[id]}
            className="-my-px h-5 rounded-l-none rounded-r-full pr-2 pl-0.5 text-warning-foreground hover:bg-warning/20"
          />
        </span>
      )}
    </span>
  );
}

/* ---------- the docked inspector ---------- */

function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 border-b px-4 py-3.5">
      <div className="flex min-h-4 items-center justify-between gap-2">
        <h3 className="text-xs leading-4 font-semibold text-foreground/80">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Head({
  icon,
  title,
  meta,
  action,
  onClose,
}: {
  icon: ReactNode;
  title: ReactNode;
  meta: ReactNode;
  action?: ReactNode;
  onClose: () => void;
}) {
  return (
    <header className="flex items-start gap-2.5 border-b px-4 pt-4 pb-3.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-foreground">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-sm leading-5 font-semibold">{title}</h2>
        <p className="mt-0.5 text-xs leading-4 text-muted-foreground">{meta}</p>
      </div>
      {action}
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-muted-foreground"
        onClick={onClose}
        aria-label="Close"
      >
        <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.75} />
      </Button>
    </header>
  );
}

function LinkRow({ from, to, warn = false }: { from: string; to: string; warn?: boolean }) {
  return (
    <div className="flex items-start gap-2 text-foreground/80">
      <span className="w-[5.5rem] shrink-0 font-medium text-foreground">{from}</span>
      <HugeiconsIcon
        icon={ArrowRight02Icon}
        strokeWidth={1.75}
        className="mt-1 size-3 shrink-0 text-muted-foreground/60"
      />
      <span className={cn(warn && "text-warning-foreground")}>{to}</span>
    </div>
  );
}

function DiagramInspector({ ctx, onClose }: { ctx: Ctx; onClose: () => void }) {
  const { t, sel, deviceSel } = ctx;
  let content: ReactNode = null;
  if (deviceSel !== null) {
    const d = t.devices.get(deviceSel);
    if (d !== undefined) content = <DeviceInspector ctx={ctx} d={d} onClose={onClose} />;
  } else if (sel?.kind === "circuit") {
    const c = t.circuits.find((x) => x.id === sel.circuitId);
    if (c !== undefined) content = <CircuitInspector ctx={ctx} c={c} onClose={onClose} />;
  } else if (sel?.kind === "box" && sel.boxId !== undefined) {
    const c = t.circuits.find((x) => x.id === sel.circuitId);
    const i = c?.hops.findIndex((h) => h.boxId === sel.boxId) ?? -1;
    if (c !== undefined && i >= 0) content = <BoxInspector ctx={ctx} c={c} index={i} onClose={onClose} />;
  }
  return (
    <aside className="flex min-h-0 flex-col overflow-y-auto border-l bg-background" aria-label="Inspector">
      {content ?? (
        <Empty className="m-4 flex-none border border-dashed">
          <EmptyHeader>
            <EmptyTitle>Nothing selected</EmptyTitle>
            <EmptyDescription>
              Select a box, a device or a circuit to see what it joins, its switch links and where it is on
              the plan.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </aside>
  );
}

function BoxInspector({
  ctx,
  c,
  index,
  onClose,
}: {
  ctx: Ctx;
  c: TCircuit;
  index: number;
  onClose: () => void;
}) {
  const { t } = ctx;
  const hop = c.hops[index]!;
  const b = t.boxes.get(hop.boxId)!;
  const order = c.hops.map((h) => h.boxId);
  const ids = [...hop.chains.flatMap((ch) => ch.deviceIds), ...hop.switchIds];
  const lightIds = hop.chains.filter((ch) => ch.kind === "light").flatMap((ch) => ch.deviceIds);
  const gangs = t.gangs.filter(
    (g) => hop.switchIds.includes(g.switchId) || g.lightIds.some((l) => lightIds.includes(l)),
  );
  const name = (id: string) => {
    const d = t.devices.get(id)!;
    return d.spaceId === b.spaceId ? d.name : `${d.roomName} ${d.name.toLowerCase()}`;
  };
  const unswitched = lightIds.filter((id) => ctx.unswitched.has(id));
  const twoWay = hop.chains.filter((ch) => ch.kind === "light" && ch.controls.length >= 2);
  return (
    <>
      <Head
        icon={<BoxGlyph className="size-5" />}
        title={`${b.roomName} box${b.user ? " (placed)" : ""}`}
        meta={`${c.label} ${c.name} · box ${index + 1} of ${c.hops.length}`}
        action={
          c.orderPinned ? (
            <PinTag title="Order set by you" onUnpin={() => actions.unpinCircuit(c.id)} />
          ) : undefined
        }
        onClose={onClose}
      />
      <Section title="In this box">
        <div className="grid grid-cols-2 gap-x-3 gap-y-1">
          {ids.map((id) => {
            const d = t.devices.get(id)!;
            return (
              <button
                key={id}
                type="button"
                className="-mx-1 flex h-7 min-w-0 items-center gap-1.5 rounded-md px-1 text-left hover:bg-muted"
                onClick={() => ctx.pickDevice(id)}
              >
                <DeviceIcon dev={d} className="size-[18px]" />
                <span className="truncate">{d.kind === "switch" ? switchLabel(d) : name(id)}</span>
              </button>
            );
          })}
        </div>
        <p className="text-xs leading-4 text-muted-foreground">
          {index === 0
            ? "Fed from the main board."
            : `Fed from the ${boxLabel(t, order[index - 1]!)} (box ${index}).`}{" "}
          {b.user ? "Placed by you." : "Suggested above the door."}
        </p>
      </Section>
      {c.kind === "lights" && (gangs.length > 0 || unswitched.length > 0) && (
        <Section title="Switch links">
          <div className="flex flex-col gap-1.5">
            {gangs.map((g) => {
              const sw = t.devices.get(g.switchId)!;
              const from = `${sw.spaceId === b.spaceId ? sw.name : `${sw.roomName} ${sw.name.toLowerCase()}`}${sw.gangs > 1 ? `, gang ${g.gang}` : ""}`;
              return (
                <button
                  key={`${g.switchId}:${g.gang}`}
                  type="button"
                  className="-mx-1 rounded-md px-1 py-0.5 text-left hover:bg-muted"
                  onClick={() => ctx.pickDevice(g.switchId)}
                >
                  <LinkRow
                    from={from}
                    to={g.lightIds.length > 0 ? g.lightIds.map(name).join(", ") : "not linked"}
                    warn={g.lightIds.length === 0}
                  />
                </button>
              );
            })}
            {unswitched.map((id) => (
              <div key={id} className="flex items-start justify-between gap-2">
                <LinkRow from={name(id)} to="no switch turns it on" warn />
                <AddSwitchButton
                  lightIds={[id]}
                  className="-my-0.5 border bg-background shadow-xs hover:bg-muted"
                />
              </div>
            ))}
            {twoWay.length > 0 && (
              <p className="text-xs leading-4 text-muted-foreground">
                Two-way: either switch turns{" "}
                {twoWay[0]!.deviceIds.length === 1
                  ? "the light"
                  : twoWay[0]!.deviceIds.length === 2
                    ? "both lights"
                    : "all the lights"}{" "}
                on.
              </p>
            )}
            <p className="text-xs leading-4 text-muted-foreground">
              Select a switch to change what it turns on.
            </p>
          </div>
        </Section>
      )}
      <Section title="On the plan">
        <MiniMap t={t} focusSpaceId={b.spaceId} boxId={b.id} deviceIds={ids} />
      </Section>
      <div className="flex flex-wrap items-center gap-2 px-4 py-3.5">
        <Button
          variant="outline"
          className="h-8 text-[13px]"
          disabled={index === 0}
          onClick={() => actions.setOrder(c.id, moveItem(order, index, index - 1))}
        >
          <HugeiconsIcon icon={ArrowUp02Icon} strokeWidth={1.75} data-icon="inline-start" />
          Move up
        </Button>
        <Button
          variant="outline"
          className="h-8 text-[13px]"
          disabled={index === order.length - 1}
          onClick={() => actions.setOrder(c.id, moveItem(order, index, index + 2))}
        >
          <HugeiconsIcon icon={ArrowDown02Icon} strokeWidth={1.75} data-icon="inline-start" />
          Move down
        </Button>
        {b.user && (
          <Button variant="destructive" className="h-8 text-[13px]" onClick={() => actions.removeBox(b.id)}>
            Remove box
          </Button>
        )}
      </div>
    </>
  );
}

function CircuitInspector({ ctx, c, onClose }: { ctx: Ctx; c: TCircuit; onClose: () => void }) {
  const { t } = ctx;
  const pinned = c.orderPinned || c.hops.some((h) => h.chains.some((ch) => ch.pinned));
  const warns = c.deviceIds.filter((id) => ctx.unswitched.has(id)).length;
  return (
    <>
      <Head
        icon={<CodeChip label={c.label} className="bg-transparent" />}
        title={c.name}
        meta={`${c.kind === "direct" ? "Direct from the board" : placeholderCable(c)} · ${plural(c.hops.length, "box", "boxes")} · ${plural(c.deviceIds.length, "device")}`}
        action={
          pinned ? (
            <PinTag title="Order or chains set by you" onUnpin={() => actions.unpinCircuit(c.id)} />
          ) : undefined
        }
        onClose={onClose}
      />
      {c.hops.length > 0 && (
        <Section title="Boxes in cable order">
          <ol className="m-0 flex list-none flex-col p-0">
            {c.hops.map((h, i) => (
              <li key={h.boxId}>
                <button
                  type="button"
                  className="-mx-1 flex h-7 w-full items-center gap-2 rounded-md px-1 text-left hover:bg-muted"
                  onClick={() => ctx.pickBox(c.id, h.boxId)}
                >
                  <span className="w-4 text-center text-xs font-semibold text-muted-foreground tabular-nums">
                    {i + 1}
                  </span>
                  <BoxGlyph className="text-foreground/70" />
                  {boxLabel(t, h.boxId)}
                  {i === 0 && <span className="ml-auto text-xs text-muted-foreground/70">feeder</span>}
                </button>
              </li>
            ))}
          </ol>
        </Section>
      )}
      {warns > 0 && (
        <Section title="Warnings">
          <span className="flex items-center justify-between gap-2 text-warning-foreground">
            <span className="flex items-center gap-2">
              <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} className="size-3.5 text-warning" />
              {warns === 1 ? "1 light has no switch" : `${warns} lights have no switch`}
            </span>
            <AddSwitchButton
              lightIds={c.deviceIds.filter((id) => ctx.unswitched.has(id))}
              label={
                warns === 1
                  ? "Add switch"
                  : `Add a switch in each room (${new Set(c.deviceIds.filter((id) => ctx.unswitched.has(id)).map((id) => t.devices.get(id)?.spaceId)).size})`
              }
              className="-my-0.5 border bg-background shadow-xs hover:bg-muted"
            />
          </span>
        </Section>
      )}
      <Section title="On the plan">
        <MiniMap t={t} />
      </Section>
      <div className="px-4 py-3.5">
        <Button
          variant="outline"
          className="h-8 text-[13px]"
          onClick={() => {
            wiringStore.getState().set({ dialog: c.id, dialogTab: "devices" });
            setTab("circuits");
          }}
        >
          <HugeiconsIcon icon={Edit02Icon} strokeWidth={1.75} data-icon="inline-start" />
          Edit circuit
        </Button>
      </div>
    </>
  );
}

function DeviceInspector({ ctx, d, onClose }: { ctx: Ctx; d: TDevice; onClose: () => void }) {
  const { t } = ctx;
  const c = t.circuits.find((x) => x.id === d.circuitId);
  const options = t.circuits.filter((x) =>
    d.kind === "socket" ? x.kind === "sockets" : d.kind === "light" ? x.kind === "lights" : false,
  );
  const hop = c?.hops.find(
    (h) => h.chains.some((ch) => ch.deviceIds.includes(d.id)) || h.switchIds.includes(d.id),
  );
  const chainIdx = hop?.chains.findIndex((ch) => ch.deviceIds.includes(d.id)) ?? -1;
  const pos = hop === undefined || chainIdx < 0 ? -1 : hop.chains[chainIdx]!.deviceIds.indexOf(d.id);
  return (
    <>
      <Head
        icon={<DeviceIcon dev={d} className="size-5" />}
        title={d.kind === "switch" ? switchLabel(d) : d.name}
        meta={`${d.roomName} · ${c === undefined ? "Not on a circuit" : `${c.label} ${c.name}`}${hop !== undefined ? ` · ${boxLabel(t, hop.boxId)}` : ""}`}
        action={
          d.pinned ? <PinTag title="Circuit set by you" onUnpin={() => actions.unassign(d.id)} /> : undefined
        }
        onClose={onClose}
      />
      <Section title="Circuit">
        {options.length > 0 ? (
          <NativeSelect
            className="w-full"
            aria-label="Circuit"
            value={d.circuitId ?? ""}
            onChange={(e) =>
              e.target.value === "" ? actions.takeOff(d.id) : actions.assign(d.id, e.target.value)
            }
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
        {d.kind === "socket" && hop !== undefined && pos > 0 && c !== undefined && (
          <Button
            variant="outline"
            className="h-8 self-start text-[13px]"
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
          <p className="text-xs leading-4 text-muted-foreground">
            A switch follows the circuit of the first light it turns on.
          </p>
        )}
      </Section>
      {d.kind === "switch" && (
        <Section title="Switch links">
          <SwitchLinksSection />
        </Section>
      )}
      {d.kind === "light" && ctx.unswitched.has(d.id) && (
        <Section title="Switch links">
          <div className="flex items-start justify-between gap-2">
            <LinkRow from={d.name} to="no switch turns it on" warn />
            <AddSwitchButton
              lightIds={[d.id]}
              className="-my-0.5 border bg-background shadow-xs hover:bg-muted"
            />
          </div>
          <p className="text-xs leading-4 text-muted-foreground">
            Adds a wall switch beside the {d.roomName === "Outdoor" ? "entrance" : "room's door"}. Drag it on
            the plan to move it.
          </p>
        </Section>
      )}
      <Section title="On the plan">
        <MiniMap t={t} focusSpaceId={d.spaceId} deviceIds={[d.id]} />
      </Section>
    </>
  );
}
