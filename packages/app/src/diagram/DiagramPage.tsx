import type { Plan } from "@wirepath/engine";
import {
  ArrowDown01Icon,
  ArrowRight01Icon,
  ArrowRight02Icon,
  UnfoldMoreIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState, type ReactNode } from "react";
import { PROTO_CIRCUIT_DRAG, ProtoDiagram, ProtoInspector, type ProtoSelection } from "../prototypeProtection/diagram.tsx";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { CircuitEditDialog, type CircuitDialogTarget } from "../circuits/CircuitEditDialog.tsx";
import { circuitColors } from "../circuits/colors.ts";
import { AddSwitchButton } from "../circuits/AddSwitch.tsx";
import { DeviceGlyph } from "../devices/DeviceGlyph.tsx";
import { t, type MessageKey } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { DiagramInspector, type DiagramSelection } from "./DiagramInspector.tsx";
import { boxDropAllowed, deviceDropAllowed, dropOnBox, dropOnDevice, endDrag, startDrag } from "./drag.ts";
import { BoxGlyph } from "./parts.tsx";
import {
  diagramTree,
  nameUnder,
  type DiagramTree,
  type TreeBox,
  type TreeCircuit,
  type TreeDevice,
} from "./tree.ts";

/*
 * The Circuit diagram tab (PRD #172 stories 23–24), read-only: an outline tree with indent guides.
 * Main board > Circuit > its boxes, numbered in Feeder / Hub link order ("feeder from the board" on
 * the first), each with its chains (arrows along a Socket chain) and switches. A muted note only
 * for two-way or multi-gang switching, an amber "no switch" tag on a light no switch turns on, and
 * "Not on a circuit: N" as a pill. Circuits collapse. Reordering and the docked inspector come later.
 */

type Guide = "line" | "end" | "none";

const count = (n: number, one: MessageKey, many: MessageKey) => (n === 1 ? t(one) : t(many, { count: n }));
/** Lights and sockets Circuits start open; dedicated and direct ones closed. */
const startsOpen = (c: TreeCircuit) => c.summary.feeds === "lights" || c.summary.feeds === "sockets";

export function DiagramPage() {
  const plan = useSession((s) => s.plan);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [boardOpen, setBoardOpen] = useState(true);
  const [showOff, setShowOff] = useState(false);
  const [selection, setSelection] = useState<DiagramSelection | null>(null);
  const [protoSel, setProtoSel] = useState<ProtoSelection | null>(null);
  const pickTree = (sel: DiagramSelection | null) => {
    setSelection(sel);
    if (sel !== null) setProtoSel(null);
  };
  const pickProto = (sel: ProtoSelection | null) => {
    setProtoSel(sel);
    if (sel !== null) setSelection(null);
  };
  const [dialog, setDialog] = useState<CircuitDialogTarget | null>(null);
  if (plan === null) return null;
  const tree = diagramTree(plan);
  const isOpen = (c: TreeCircuit) => open[c.circuit.id] ?? startsOpen(c);
  const allOpen = boardOpen && tree.circuits.every(isOpen);
  const off = tree.notOnCircuit;
  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_20rem] text-[13px] leading-5">
      <div className="flex min-h-0 min-w-0 flex-col">
        <header className="flex h-13 shrink-0 items-center gap-3 pr-4 pl-6">
          <h1 className="text-[15px] font-semibold">{t("diagram.title")}</h1>
          <OffPill count={off.length} open={showOff} onToggle={() => setShowOff((s) => !s)} />
          <Button
            variant="ghost"
            className="ml-auto h-8 text-[13px]"
            onClick={() => {
              setBoardOpen(true);
              setOpen(Object.fromEntries(tree.circuits.map((c) => [c.circuit.id, !allOpen])));
            }}
          >
            <HugeiconsIcon icon={UnfoldMoreIcon} strokeWidth={1.75} data-icon="inline-start" />
            {allOpen ? t("diagram.collapseAll") : t("diagram.expandAll")}
          </Button>
        </header>
        {showOff && off.length > 0 && (
          <section
            aria-label={t("diagram.off")}
            className="mx-6 mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-muted/50 px-3 py-2 animate-in fade-in-0 slide-in-from-top-1"
          >
            {off.map((d) => (
              <DeviceItem key={d.device.id} device={d} label={d.name} room />
            ))}
          </section>
        )}
        <main aria-label={t("diagram.tree")} className="min-h-0 flex-1 overflow-auto pr-4 pb-6">
          {/* PROTOTYPE (#233): Meters, RCDs and protection, in the variant from ?board=. */}
          <ProtoDiagram
            plan={plan}
            tree={tree}
            protoSel={protoSel}
            onProtoSel={pickProto}
            isOpen={isOpen}
            renderCircuit={(c, o) => (
              <CircuitBlock
                key={c.circuit.id}
                plan={plan}
                tree={tree}
                c={c}
                last={o.last}
                open={o.open ?? isOpen(c)}
                selection={selection}
                onSelect={pickTree}
                onToggle={() => setOpen((x) => ({ ...x, [c.circuit.id]: !isOpen(c) }))}
                picked={protoSel?.kind === "circuit" && protoSel.circuitId === c.circuit.id}
                onPick={() => pickProto({ kind: "circuit", circuitId: c.circuit.id })}
                right={o.right}
                hideHeader={o.hideHeader}
              />
            )}
          />
        </main>
      </div>
      {protoSel !== null ? (
        <ProtoInspector plan={plan} sel={protoSel} onClose={() => setProtoSel(null)} />
      ) : (
      <DiagramInspector
        plan={plan}
        tree={tree}
        selection={selection}
        onSelect={pickTree}
        onEditLinks={(circuitId) => setDialog({ circuitId, tab: "links" })}
      />
      )}
      <CircuitEditDialog target={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}

function OffPill({ count: n, open, onToggle }: { count: number; open: boolean; onToggle: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            className={cn(
              "inline-flex h-5 items-center gap-1 rounded-full bg-muted px-2 text-xs leading-4 font-medium text-foreground/80 transition-colors",
              n > 0 && "bg-warning/15 text-warning-foreground hover:bg-warning/25 dark:bg-warning/20",
              n === 0 && "cursor-default",
            )}
            aria-expanded={n > 0 ? open : undefined}
            onClick={() => n > 0 && onToggle()}
          />
        }
      >
        {t("diagram.offCount", { count: n })}
        {n > 0 && (
          <HugeiconsIcon
            icon={open ? ArrowDown01Icon : ArrowRight01Icon}
            strokeWidth={2}
            className="size-3"
          />
        )}
      </TooltipTrigger>
      <TooltipContent>{n > 0 ? t("diagram.offShow") : t("diagram.offNone")}</TooltipContent>
    </Tooltip>
  );
}

function Chevron({ open, onClick, label }: { open: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      className="grid h-8 w-5 shrink-0 place-items-center rounded text-muted-foreground hover:text-foreground"
      aria-expanded={open}
      aria-label={open ? t("diagram.collapse", { name: label }) : t("diagram.expand", { name: label })}
      onClick={onClick}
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

function CodeChip({ plan, c, className }: { plan: Plan; c: TreeCircuit; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-[18px] shrink-0 items-center gap-1 rounded-[5px] bg-muted px-1.5 text-[11px] leading-4 font-semibold text-foreground/80 tabular-nums",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="size-1.5 rounded-full"
        style={{ backgroundColor: circuitColors(plan).get(c.circuit.id) }}
      />
      {c.circuit.label}
    </span>
  );
}

export function CircuitBlock({
  plan,
  tree,
  c,
  last,
  open,
  selection,
  onSelect,
  onToggle,
  picked = false,
  onPick,
  right,
  hideHeader = false,
}: {
  plan: Plan;
  tree: DiagramTree;
  c: TreeCircuit;
  last: boolean;
  open: boolean;
  selection: DiagramSelection | null;
  onSelect: (selection: DiagramSelection | null) => void;
  onToggle: () => void;
  /** PROTOTYPE (#233): the Circuit row is picked (its panel in the inspector). */
  picked?: boolean;
  onPick?: () => void;
  /** PROTOTYPE (#233): protection chips at the right of the Circuit row. */
  right?: ReactNode;
  /** PROTOTYPE (#233): the table variant draws its own row and shows only the boxes. */
  hideHeader?: boolean;
}) {
  const boxes = count(c.boxes.length, "diagram.boxesOne", "diagram.boxes");
  const meta =
    c.summary.feeds === "direct"
      ? t("diagram.direct")
      : open
        ? [c.cableName, boxes].filter((p) => p !== undefined).join(" · ")
        : `${boxes} · ${
            c.summary.feeds === "sockets"
              ? count(c.sockets, "circuits.sockets.countOne", "circuits.sockets.count")
              : count(c.devices, "circuits.devicesOne", "circuits.devices")
          }`;
  const inner: Guide = last ? "none" : "line";
  return (
    <div role="group" aria-label={c.title}>
      {!hideHeader && (
      <div
        className={cn(
          "flex min-h-8 items-start rounded-lg pr-2",
          onPick && "cursor-pointer hover:bg-muted/40",
          picked && "bg-muted hover:bg-muted",
        )}
        draggable={onPick !== undefined}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData(PROTO_CIRCUIT_DRAG, c.circuit.id);
        }}
        onClick={onPick}
      >
        <span className="w-6 shrink-0" />
        <Indent guides={[last ? "end" : "line"]} />
        <span onClick={(e) => e.stopPropagation()}>
          <Chevron open={open} onClick={onToggle} label={c.title} />
        </span>
        <CodeChip plan={plan} c={c} className="mt-[7px] mr-2 ml-0.5" />
        <span className="leading-8 font-semibold">{c.summary.name}</span>
        <span className="ml-3 truncate text-xs leading-8 text-muted-foreground">{meta}</span>
        {right && (
          <span className="ml-auto flex shrink-0 items-center pt-1.5 pl-3" onClick={(e) => e.stopPropagation()}>
            {right}
          </span>
        )}
      </div>
      )}
      {open && c.direct.length > 0 && (
        <div className="flex min-h-8 items-start pr-2">
          <span className="w-6 shrink-0" />
          <Indent guides={[inner, "end"]} />
          <span className="w-[22px] shrink-0" />
          <span className="flex h-8 w-[132px] shrink-0 items-center text-muted-foreground">
            {t("diagram.ownCable")}
          </span>
          <span className="flex min-h-8 items-center gap-3">
            {c.direct.map((d) => (
              <DeviceItem key={d.device.id} device={d} label={d.name} />
            ))}
            <span className="text-xs text-muted-foreground/70">{t("diagram.direct")}</span>
          </span>
        </div>
      )}
      {open && c.boxes.length === 0 && c.direct.length === 0 && (
        <div className="flex min-h-8 items-start pr-2">
          <span className="w-6 shrink-0" />
          <Indent guides={[inner, "end"]} />
          <span className="leading-8 text-muted-foreground">{t("diagram.empty")}</span>
        </div>
      )}
      {open && c.boxes.length > 0 && (
        <ol aria-label={t("diagram.boxList")} className="m-0 list-none p-0">
          {c.boxes.map((box, i) => (
            <BoxRow
              key={box.boxId}
              tree={tree}
              box={box}
              circuit={c}
              circuitId={c.circuit.id}
              selection={selection}
              onSelect={onSelect}
              index={i}
              feeder={i === 0 && tree.boardRoom !== null}
              guides={[inner, i === c.boxes.length - 1 ? "end" : "line"]}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

function BoxRow({
  tree,
  box,
  circuit,
  circuitId,
  selection,
  onSelect,
  index,
  feeder,
  guides,
}: {
  tree: DiagramTree;
  box: TreeBox;
  circuit: TreeCircuit;
  circuitId: string;
  selection: DiagramSelection | null;
  onSelect: (selection: DiagramSelection | null) => void;
  index: number;
  feeder: boolean;
  guides: Guide[];
}) {
  return (
    <li
      aria-label={t("diagram.boxRow", { n: index + 1, box: box.name })}
      aria-current={(selection?.circuitId === circuitId && selection.boxId === box.boxId) || undefined}
      className={cn(
        "flex min-h-8 cursor-pointer items-start rounded-lg pr-2 hover:bg-muted/40",
        selection?.circuitId === circuitId &&
          selection.boxId === box.boxId &&
          selection.kind === "box" &&
          "bg-muted",
      )}
      tabIndex={0}
      draggable
      onDragStart={(e) => startDrag(e, { kind: "box", circuitId, boxId: box.boxId })}
      onDragEnd={endDrag}
      onDragOver={(e) => boxDropAllowed(circuitId, box.boxId) && e.preventDefault()}
      onDrop={(e) => {
        if (!boxDropAllowed(circuitId, box.boxId)) return;
        e.preventDefault();
        dropOnBox(circuit, box.boxId);
      }}
      onClick={() => onSelect({ kind: "box", circuitId, boxId: box.boxId })}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onSelect({ kind: "box", circuitId, boxId: box.boxId });
        }
      }}
    >
      <span className="w-6 shrink-0" />
      <Indent guides={guides} />
      <span className="w-[22px] shrink-0 text-center text-xs leading-8 font-semibold text-muted-foreground tabular-nums">
        {index + 1}
      </span>
      <span className="flex h-8 w-[132px] shrink-0 items-center gap-1.5 font-medium">
        <BoxGlyph className="text-foreground/70" />
        <span className="truncate">{box.name}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col py-1.5">
        <span className="flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1">
          {box.chains.map((chain, ci) => (
            <span key={chain.devices[0]!.device.id} className="inline-flex flex-wrap items-center">
              {ci > 0 && chain.kind === "socket" && (
                <span className="mr-3 h-4 w-px bg-foreground/15" aria-hidden="true" />
              )}
              {chain.devices.map((d, i) => (
                <span key={d.device.id} className="inline-flex items-center">
                  {i > 0 &&
                    (chain.kind === "socket" ? (
                      <span role="img" aria-label={t("diagram.then")} className="mx-1.5 inline-flex">
                        <HugeiconsIcon
                          icon={ArrowRight02Icon}
                          strokeWidth={1.75}
                          className="size-3 text-muted-foreground/60"
                        />
                      </span>
                    ) : (
                      <span className="w-3" />
                    ))}
                  <DeviceItem
                    device={d}
                    label={nameUnder(d, box.spaceId)}
                    unswitched={tree.unswitched.has(d.device.id)}
                    drag={{ circuitId, box }}
                    onSelect={() =>
                      onSelect({ kind: "device", circuitId, boxId: box.boxId, deviceId: d.device.id })
                    }
                  />
                </span>
              ))}
            </span>
          ))}
          {box.switches.map((d) => (
            <DeviceItem
              key={d.device.id}
              device={d}
              label={nameUnder(d, box.spaceId)}
              onSelect={() =>
                onSelect({ kind: "device", circuitId, boxId: box.boxId, deviceId: d.device.id })
              }
            />
          ))}
          {feeder && <span className="text-xs text-muted-foreground/70">{t("diagram.feeder")}</span>}
        </span>
        {box.note !== null && (
          <span className="mt-0.5 ml-[22px] text-xs leading-4 text-muted-foreground">{box.note}</span>
        )}
      </span>
    </li>
  );
}

/** A device in the tree: its plan symbol and name, its room in a tooltip; the amber tag on an unswitched light. */
function DeviceItem({
  device: d,
  label,
  unswitched = false,
  room = false,
  onSelect,
  drag,
}: {
  device: TreeDevice;
  label: string;
  unswitched?: boolean;
  room?: boolean;
  /** Click selects the device in the docked inspector. */
  onSelect?: () => void;
  /** In a box's chain: the device drags, and drops on another device of its box. */
  drag?: { circuitId: string; box: TreeBox };
}) {
  const tip = t(unswitched ? "diagram.deviceNoSwitch" : "diagram.device", {
    device: d.name,
    room: d.roomName,
  });
  return (
    <span className="inline-flex items-center gap-2">
      <Tooltip>
        <TooltipTrigger
          render={
            onSelect === undefined ? (
              <span className="-mx-1 inline-flex h-6 items-center gap-1 rounded-md px-1 whitespace-nowrap text-foreground/80" />
            ) : (
              <button
                type="button"
                draggable={drag !== undefined || undefined}
                onDragStart={(e) =>
                  drag &&
                  startDrag(e, {
                    kind: "device",
                    circuitId: drag.circuitId,
                    boxId: drag.box.boxId,
                    deviceId: d.device.id,
                  })
                }
                onDragEnd={endDrag}
                onDragOver={(e) =>
                  drag && deviceDropAllowed(drag.circuitId, drag.box.boxId, d.device.id) && e.preventDefault()
                }
                onDrop={(e) => {
                  if (!drag || !deviceDropAllowed(drag.circuitId, drag.box.boxId, d.device.id)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  dropOnDevice(drag.circuitId, drag.box, d.device.id);
                }}
                className="-mx-1 inline-flex h-6 cursor-pointer items-center gap-1 rounded-md px-1 whitespace-nowrap text-foreground/80 hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect();
                }}
              />
            )
          }
        >
          <DeviceGlyph type={d.type} gangs={d.device.gangs} className="size-[18px]" />
          {label}
          {room && <span className="text-muted-foreground">{d.roomName}</span>}
        </TooltipTrigger>
        <TooltipContent>{tip}</TooltipContent>
      </Tooltip>
      {unswitched && (
        <span className="inline-flex h-5 items-center rounded-full bg-warning/15 pl-[7px] text-xs leading-4 font-medium text-warning-foreground dark:bg-warning/20">
          {t("diagram.noSwitch")}
          <span className="mx-1 h-3 w-px bg-warning/40" aria-hidden="true" />
          <AddSwitchButton
            lightIds={[d.device.id]}
            ariaLabel={t("addSwitch.addFor", {
              light: t("diagram.device", { device: d.name, room: d.roomName }),
            })}
            className="-my-px h-5 rounded-l-none rounded-r-full pr-2 pl-0.5 text-warning-foreground hover:bg-warning/20"
          />
        </span>
      )}
    </span>
  );
}
