// PROTOTYPE (throwaway, branch prototype/circuit-list-shadcn), round 8: the Circuits tab, rebuilt
// to the approved redesign still (prototypes/circuit-redesign/stills/circuits.png).
//   Three columns by what a Circuit feeds: Lights | Sockets | Appliances. One-device circuits are
//   rows in one card; "Not on a circuit" ends the Appliances column.
//   A card lists its devices by room; drag a symbol onto another card to move it. The card opens
//   the editor; Circuit diagram and Show on plan sit in its ⋯ menu. A Warning shows on its card
//   with its fix. Pins are counted once, beside Back to suggestions.
import { useState, type DragEvent, type ReactNode } from "react";
import {
  Alert02Icon,
  ArrowTurnBackwardIcon,
  MoreHorizontalIcon,
  Pin02Icon,
  PlusSignIcon,
  Search01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { cn } from "@/lib/utils";
import { AddSwitchButton } from "./AddSwitchUi.tsx";
import { CircuitDialog } from "./CircuitDialog.tsx";
import { changedCount, CodeChip, DeviceIcon, devType, placeholderCable, startDrag, Tip } from "./parts.tsx";
import { setTab } from "./shell.tsx";
import type { TCircuit, TDevice, Topology } from "./topology.ts";
import { actions, NO_EDITS_RESET, useTopology, useWiring, wiringStore } from "./wiringStore.ts";

export { DiagramPage } from "./Diagram.tsx";
export { DeviceIcon, DragHint, placeholderCable } from "./parts.tsx";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const KIND_ORDER: Record<string, number> = { light: 0, socket: 1, appliance: 2, switch: 3 };

/** What is wrong on a Circuit, in words, with its fix. */
export function circuitWarnings(t: Topology, c: TCircuit): { key: string; text: string; fix: string }[] {
  const mine = t.warnings.filter((w) => w.objectIds.some((id) => c.deviceIds.includes(id)));
  const out: { key: string; text: string; fix: string }[] = [];
  const unswitched = mine.filter((w) => w.ruleId === "proto-light-unswitched").length;
  if (unswitched > 0)
    out.push({
      key: "unswitched",
      text: unswitched === 1 ? "1 light has no switch" : `${unswitched} lights have no switch`,
      fix: "Link switches",
    });
  const unlinked = mine.filter((w) => w.ruleId === "proto-gang-unlinked").length;
  if (unlinked > 0)
    out.push({
      key: "unlinked",
      text: unlinked === 1 ? "1 switch gang turns on no light" : `${unlinked} switch gangs turn on no light`,
      fix: "Link switches",
    });
  return out;
}

const openDialog = (id: string, tab: "devices" | "links" = "devices") =>
  wiringStore.getState().set({ dialog: id, dialogTab: tab });

export function CircuitsCardsPage() {
  const t = useTopology();
  const dialog = useWiring((st) => st.dialog);
  useWiring((st) => st.edits);
  const [q, setQ] = useState("");
  if (t === null) return null;
  const query = q.trim().toLowerCase();
  const matches = (c: TCircuit) => {
    if (query === "") return true;
    const text = [
      c.label,
      c.name,
      ...c.deviceIds.map((id) => `${t.devices.get(id)?.name} ${t.devices.get(id)?.roomName}`),
    ]
      .join(" ")
      .toLowerCase();
    return text.includes(query);
  };
  const lights = t.circuits.filter((c) => c.kind === "lights");
  const sockets = t.circuits.filter((c) => c.kind === "sockets");
  const appliances = t.circuits.filter((c) => c.kind === "dedicated" || c.kind === "direct");
  const off = [...t.devices.values()].filter((d) => d.circuitId === null && d.kind !== "board");
  const changed = changedCount();
  const none = query !== "" && !t.circuits.some(matches);
  return (
    <div className="h-full min-h-0 overflow-y-auto text-[13px] leading-5">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-6 pt-5 pb-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-lg leading-6 font-semibold tracking-tight">Circuits</h1>
          <p className="text-muted-foreground">
            {plural(t.circuits.length, "circuit")}, suggested from your devices. Drag a symbol to move it.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <InputGroup className="h-8 w-60">
            <InputGroupAddon>
              <HugeiconsIcon icon={Search01Icon} strokeWidth={1.75} />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              placeholder="Search room or device"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search"
            />
          </InputGroup>
          {changed > 0 && (
            <Tip text="Drop every change you made and take the tool's suggestion again">
              <Button
                variant="ghost"
                className="h-8 text-[13px]"
                onClick={() =>
                  wiringStore.getState().edit((e) => ({ ...NO_EDITS_RESET, userBoxes: e.userBoxes }))
                }
              >
                <HugeiconsIcon icon={ArrowTurnBackwardIcon} strokeWidth={1.75} data-icon="inline-start" />
                Back to suggestions
                <span className="ml-0.5 rounded-full bg-muted px-1.5 text-[11px] leading-4 font-semibold text-foreground/80">
                  {changed} pinned
                </span>
              </Button>
            </Tip>
          )}
          <Button className="h-8 text-[13px]" onClick={() => openDialog("new")}>
            <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
            New circuit
          </Button>
        </div>
      </header>

      {none ? (
        <div className="px-6 pb-6">
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>No circuit matches “{q}”</EmptyTitle>
              <EmptyDescription>Search by circuit name, room or device.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      ) : (
        <div className="grid grid-cols-[1.06fr_1fr_1fr] items-start gap-5 px-6 pt-1 pb-6">
          <Column title="Lights" count={plural(lights.length, "circuit")}>
            {lights.filter(matches).map((c) => (
              <CircuitCard key={c.id} t={t} c={c} />
            ))}
            {query === "" && (
              <button
                type="button"
                className="flex h-12 items-center gap-2 rounded-xl border border-dashed border-foreground/20 px-4 text-left font-medium text-foreground/80 transition-colors hover:border-foreground/40 hover:bg-muted/50"
                onClick={() => openDialog("new:lights")}
              >
                <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} className="size-3.5" />
                New lights circuit
                <span className="font-normal text-muted-foreground">for an outdoor or garden group</span>
              </button>
            )}
          </Column>
          <Column title="Sockets" count={plural(sockets.length, "circuit")}>
            {sockets.filter(matches).map((c) => (
              <CircuitCard key={c.id} t={t} c={c} />
            ))}
          </Column>
          <Column title="Appliances" count={plural(appliances.length, "circuit")}>
            {appliances.some(matches) && (
              <Card className="gap-0 rounded-xl py-0 text-[13px] leading-5 shadow-xs">
                {appliances.filter(matches).map((c) => (
                  <ApplianceRow key={c.id} t={t} c={c} />
                ))}
              </Card>
            )}
            <NotOnACircuit off={off} />
          </Column>
        </div>
      )}
      <CircuitDialog key={dialog ?? "closed"} t={t} circuitId={dialog} open={dialog !== null} />
    </div>
  );
}

function Column({ title, count, children }: { title: string; count: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3" aria-label={title}>
      <div className="flex h-5 items-baseline gap-2 px-0.5 text-xs">
        <h2 className="font-semibold text-foreground/80">{title}</h2>
        <span className="text-muted-foreground">{count}</span>
      </div>
      {children}
    </section>
  );
}

/** Drop target for a symbol dragged from another card. */
function useDrop(accepts: string[], onDrop: (id: string) => void) {
  const [over, setOver] = useState(false);
  const match = (e: DragEvent) => accepts.find((a) => e.dataTransfer.types.includes(a));
  return {
    over,
    props: {
      onDragOver: (e: DragEvent) => {
        if (match(e) === undefined) return;
        e.preventDefault();
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: DragEvent) => {
        setOver(false);
        const m = match(e);
        if (m === undefined) return;
        e.preventDefault();
        const id = e.dataTransfer.getData(m);
        if (id !== "") onDrop(id);
      },
    },
  };
}

function CircuitMenu({ c }: { c: TCircuit }) {
  const go = (tab: "diagram" | "plan") => {
    wiringStore.getState().set({ focus: c.id });
    setTab(tab);
  };
  const pinned = c.orderPinned || c.hops.some((h) => h.chains.some((ch) => ch.pinned));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="-mr-1 text-muted-foreground"
            aria-label={`More for ${c.label} ${c.name}`}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          />
        }
      >
        <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={1.75} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem onClick={() => openDialog(c.id)}>Edit circuit</DropdownMenuItem>
        <DropdownMenuItem onClick={() => go("diagram")}>Circuit diagram</DropdownMenuItem>
        <DropdownMenuItem onClick={() => go("plan")}>Show on plan</DropdownMenuItem>
        {pinned && (
          <DropdownMenuItem onClick={() => actions.unpinCircuit(c.id)}>
            Back to suggested order
          </DropdownMenuItem>
        )}
        {c.user && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => actions.deleteCircuit(c.id)}>
              Delete circuit
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Rooms in cable order (the order the Circuit visits their boxes), then any left over. */
function roomRows(t: Topology, c: TCircuit): { room: string; devices: TDevice[] }[] {
  const order: string[] = [];
  for (const h of c.hops) {
    const ids = [...h.chains.flatMap((ch) => ch.deviceIds), ...h.switchIds];
    for (const id of ids) {
      const r = t.devices.get(id)?.roomName;
      if (r !== undefined && !order.includes(r)) order.push(r);
    }
  }
  const devices = c.deviceIds.map((id) => t.devices.get(id)).filter((d): d is TDevice => d !== undefined);
  for (const d of devices) if (!order.includes(d.roomName)) order.push(d.roomName);
  return order.map((room) => ({
    room,
    devices: devices
      .filter((d) => d.roomName === room)
      .sort((a, b) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9)),
  }));
}

function DevSymbol({ d, warn }: { d: TDevice; warn: boolean }) {
  const draggable = d.kind === "socket" || d.kind === "light";
  return (
    <Tip
      text={`${d.name}, ${d.roomName}${warn ? ": no switch turns it on" : ""}${d.pinned ? " (moved here by you)" : ""}${draggable ? ". Drag onto another circuit to move it." : ""}`}
    >
      <span
        className={cn(
          "relative grid size-[26px] shrink-0 place-items-center rounded-md text-foreground transition-colors",
          warn && "bg-warning/15 text-warning-foreground dark:bg-warning/20",
          draggable && "cursor-grab hover:bg-muted active:cursor-grabbing",
          draggable && warn && "hover:bg-warning/25",
        )}
        draggable={draggable}
        onDragStart={(e) => startDrag(e, { [devType(d.kind)]: d.id })}
        onClick={(e) => e.stopPropagation()}
      >
        <DeviceIcon dev={d} className="size-[22px]" />
        {d.pinned && (
          <span className="absolute -top-[3px] -right-[5px] grid size-3.5 place-items-center rounded-full bg-primary text-primary-foreground ring-2 ring-card">
            <HugeiconsIcon icon={Pin02Icon} strokeWidth={2.5} className="size-[9px]" />
          </span>
        )}
      </span>
    </Tip>
  );
}

function CircuitCard({ t, c }: { t: Topology; c: TCircuit }) {
  const focus = useWiring((st) => st.focus);
  const accepts = c.kind === "lights" ? [devType("light")] : [devType("socket")];
  const drop = useDrop(accepts, (id) => actions.assign(id, c.id));
  const rows = roomRows(t, c);
  const unswitched = new Set(
    t.warnings.filter((w) => w.ruleId === "proto-light-unswitched").flatMap((w) => w.objectIds),
  );
  const warns = circuitWarnings(t, c);
  // Round 10: the card shows the bulk Add switch only; "or pick one" opens the per-light rows.
  const [pickOne, setPickOne] = useState(false);
  const unswitchedHere = c.deviceIds
    .filter((id) => unswitched.has(id))
    .map((id) => t.devices.get(id)!)
    .filter(Boolean);
  const unswitchedRooms = new Set(unswitchedHere.map((d) => d.spaceId)).size;
  const sockets = c.deviceIds.filter((id) => t.devices.get(id)?.kind === "socket").length;
  const meta = [
    placeholderCable(c),
    plural(c.hops.length, "junction box", "junction boxes"),
    c.kind === "sockets" ? plural(sockets, "socket") : plural(c.deviceIds.length, "device"),
  ].join(" · ");
  return (
    <Card
      {...drop.props}
      data-circuit-card={c.id}
      role="button"
      tabIndex={0}
      aria-label={`Edit ${c.label} ${c.name}`}
      onClick={() => openDialog(c.id)}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          openDialog(c.id);
        }
      }}
      className={cn(
        "cursor-pointer gap-0 overflow-visible rounded-xl p-4 text-[13px] leading-5 shadow-xs transition-[box-shadow,background-color] duration-150 hover:ring-foreground/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        focus === c.id && "ring-foreground/25",
        drop.over && "bg-muted/50 ring-2 ring-primary",
      )}
    >
      <div className="flex h-6 min-w-0 items-center gap-2">
        <CodeChip label={c.label} />
        <span className="truncate text-sm leading-5 font-semibold">{c.name}</span>
        <span className="ml-auto" />
        <CircuitMenu c={c} />
      </div>
      <div className="mt-0.5 text-xs leading-4 text-muted-foreground">{meta}</div>
      <div className="mt-2.5">
        {rows.length === 0 && (
          <p className="border-t py-2 text-muted-foreground">
            No devices yet. Open it to pick some, or drag a symbol here.
          </p>
        )}
        {rows.map((r) => (
          <div key={r.room} className="grid min-h-8 grid-cols-[84px_minmax(0,1fr)] items-center border-t">
            <span className="truncate text-foreground/80">{r.room}</span>
            <span className="flex flex-wrap items-center gap-0.5 py-0.5">
              {r.devices.map((d) => (
                <DevSymbol key={d.id} d={d} warn={unswitched.has(d.id)} />
              ))}
            </span>
          </div>
        ))}
      </div>
      {warns.length > 0 && (
        <div
          className="-mx-3 mt-2 flex flex-col gap-1 rounded-lg bg-warning/15 px-3 py-2 dark:bg-warning/20"
          role="note"
        >
          {warns.map((w) => (
            <div key={w.key} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-warning-foreground">
                <HugeiconsIcon
                  icon={Alert02Icon}
                  strokeWidth={2}
                  className="size-3.5 shrink-0 text-warning"
                />
                {w.text}
              </span>
              <button
                type="button"
                className="shrink-0 font-semibold text-foreground underline decoration-foreground/25 underline-offset-[3px] hover:decoration-foreground"
                onClick={(e) => {
                  e.stopPropagation();
                  openDialog(c.id, "links");
                }}
              >
                {w.fix}
              </button>
            </div>
          ))}
          {unswitchedHere.length > 0 && (
            <div className="mt-1 flex flex-col border-t border-warning/25 pt-1.5">
              <div className="flex items-center justify-between gap-2">
                <AddSwitchButton
                  lightIds={unswitchedHere.map((d) => d.id)}
                  label={
                    unswitchedRooms > 1 ? `Add a switch in each room (${unswitchedRooms})` : "Add switch"
                  }
                  className="-ml-1.5 hover:bg-warning/25"
                />
                {unswitchedHere.length > 1 && (
                  <button
                    type="button"
                    className="shrink-0 text-xs text-warning-foreground underline decoration-warning-foreground/30 underline-offset-[3px] hover:decoration-warning-foreground"
                    aria-expanded={pickOne}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPickOne((v) => !v);
                    }}
                  >
                    {pickOne ? "hide" : "or pick one"}
                  </button>
                )}
              </div>
              {pickOne && (
                <ul className="m-0 flex list-none flex-col p-0">
                  {unswitchedHere.map((d) => (
                    <li key={d.id} className="flex min-h-7 items-center gap-2">
                      <DeviceIcon dev={d} className="size-4 text-warning-foreground" />
                      <span className="min-w-0 flex-1 truncate text-warning-foreground">
                        {d.roomName} <span className="opacity-75">{d.name.toLowerCase()}</span>
                      </span>
                      <AddSwitchButton lightIds={[d.id]} className="-mr-1.5 hover:bg-warning/25" />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function ApplianceRow({ t, c }: { t: Topology; c: TCircuit }) {
  const d = t.devices.get(c.deviceIds[0] ?? "");
  const sub =
    c.kind === "direct"
      ? "direct from the board"
      : `own circuit, ${plural(c.hops.length, "junction box", "junction boxes")}`;
  return (
    <div
      role="button"
      tabIndex={0}
      data-circuit-card={c.id}
      aria-label={`Edit ${c.label} ${c.name}`}
      className="group/row flex cursor-pointer items-center gap-3 border-t px-4 py-3 first:border-t-0 hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none"
      onClick={() => openDialog(c.id)}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && e.key === "Enter") openDialog(c.id);
      }}
    >
      <CodeChip label={c.label} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-semibold">{c.name}</span>
        <span className="truncate text-muted-foreground">
          {d?.roomName ?? "No room"} · {sub}
        </span>
      </span>
      <span className="opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100 has-[[data-popup-open]]:opacity-100">
        <CircuitMenu c={c} />
      </span>
      {d !== undefined && <DeviceIcon dev={d} className="size-[22px] text-foreground/80" />}
    </div>
  );
}

function NotOnACircuit({ off }: { off: TDevice[] }) {
  const drop = useDrop([devType("socket"), devType("light")], (id) => actions.takeOff(id));
  const rooms = [...new Set(off.map((d) => d.roomName))];
  return (
    <section
      {...drop.props}
      aria-label="Not on a circuit"
      className={cn(
        "rounded-xl bg-muted/40 px-4 py-3.5 ring-1 ring-border transition-[box-shadow,background-color] duration-150",
        drop.over && "bg-muted ring-2 ring-primary",
      )}
    >
      <h3 className="font-semibold">Not on a circuit{off.length > 0 ? `: ${off.length}` : ""}</h3>
      {off.length === 0 ? (
        <p className="mt-0.5 text-muted-foreground">Every device on the plan is on a circuit.</p>
      ) : (
        <>
          <p className="mt-0.5 text-muted-foreground">Drag a symbol onto a circuit.</p>
          <div className="mt-2">
            {rooms.map((room) => (
              <div key={room} className="grid min-h-8 grid-cols-[84px_minmax(0,1fr)] items-center border-t">
                <span className="truncate text-foreground/80">{room}</span>
                <span className="flex flex-wrap items-center gap-0.5">
                  {off
                    .filter((d) => d.roomName === room)
                    .map((d) => (
                      <DevSymbol key={d.id} d={d} warn={false} />
                    ))}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
