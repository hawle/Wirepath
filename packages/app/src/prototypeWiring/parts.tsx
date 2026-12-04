// PROTOTYPE (throwaway, branch prototype/circuit-list-shadcn): pieces the pages share: drag and
// drop, selection helpers, the Pinned tag, the switch-gang links and the plan notices.
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { Pin02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { DeviceSymbol } from "../devices/symbols.tsx";
import { sessionStore, useSession } from "../session/store.ts";
import type { TChain, TCircuit, TDevice, Topology } from "./topology.ts";
import { actions, useTopology, useWiring, wiringStore } from "./wiringStore.ts";

/* ---------- shared bits of the round 8 pages ---------- */

export const placeholderCable = (c: TCircuit) => `NYM-J 3×${c.cross}`;

/** A device symbol as an icon, centred on its own drawing (wall symbols are drawn from the wall). */
export function DeviceIcon({ dev, className }: { dev: TDevice; className?: string }) {
  const plan = useSession((st) => st.plan);
  const type = plan?.catalog.deviceTypes.find((d) => d.id === dev.type);
  const group = useRef<SVGGElement>(null);
  const [viewBox, setViewBox] = useState("-12 -16 24 24");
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

/** The junction box glyph: a small rounded square. */
export function BoxGlyph({ className, solid = false }: { className?: string; solid?: boolean }) {
  return (
    <svg className={cn("size-4 shrink-0", className)} viewBox="-8 -8 16 16" aria-hidden="true">
      <rect
        x="-6"
        y="-6"
        width="12"
        height="12"
        rx="1.5"
        className={solid ? "fill-current" : "fill-none stroke-current [stroke-width:1.4]"}
      />
    </svg>
  );
}

/** The Circuit's code: L1, S2, D3. */
export function CodeChip({ label, className }: { label: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-[18px] shrink-0 items-center rounded-[5px] bg-muted px-1.5 text-[11px] leading-4 font-semibold text-foreground/80 tabular-nums",
        className,
      )}
    >
      {label}
    </span>
  );
}

/** How many changes the user made (each one a pin). */
export function changedCount(): number {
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

/** "Living socket 3": a device named with its room, for sentences. */
export const devPhrase = (d: TDevice) => `${d.roomName} ${d.name.charAt(0).toLowerCase()}${d.name.slice(1)}`;

/** "a, b and c" */
export function andList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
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

/* ---------- drag and drop ---------- */

export const devType = (kind: string) => `application/x-wp-dev-${kind}`;
export const hopType = (circuitId: string) => `application/x-wp-hop-${circuitId}`.toLowerCase();
export const chainType = (circuitId: string, boxId: string) =>
  `application/x-wp-ch-${circuitId}|${boxId}`.toLowerCase();

export function startDrag(e: DragEvent, entries: Record<string, string>) {
  for (const [k, v] of Object.entries(entries)) e.dataTransfer.setData(k, v);
  const dev = Object.entries(entries).find(([k]) => k.startsWith("application/x-wp-dev-"));
  wiringStore.getState().set({ dragId: dev?.[1] ?? null });
  e.dataTransfer.effectAllowed = "move";
  e.stopPropagation();
}

/* ---------- selection helpers ---------- */

export function selectDevice(t: Topology, id: string, reveal = true) {
  const dev = t.devices.get(id);
  sessionStore.getState().select([{ kind: "device", id }]);
  if (dev !== undefined) {
    if (reveal) sessionStore.getState().reveal(dev.at);
    if (dev.circuitId !== null) wiringStore.getState().set({ focus: dev.circuitId });
  }
}

export function useSelectedDeviceId(): string | null {
  return useSession((st) =>
    st.selection.length === 1 && st.selection[0]!.kind === "device" ? st.selection[0]!.id : null,
  );
}

/* ---------- small pieces ---------- */

/** Something the user changed: click to unpin, the tool suggests again. */
/** A shadcn Tooltip on any element (HTML or SVG), in place of the browser's title text. No text, no tooltip. */
export function Tip({
  text,
  children,
  side,
}: {
  text?: ReactNode;
  children: ReactElement;
  side?: "top" | "bottom" | "left" | "right";
}) {
  if (text === undefined || text === null || text === "") return children;
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side={side} className="max-w-64">
        {text}
      </TooltipContent>
    </Tooltip>
  );
}

export function PinTag({ title, onUnpin }: { title: string; onUnpin: () => void }) {
  return (
    <Tip text={`${title}. Click to unpin: the tool suggests again.`}>
      <Button
        variant="secondary"
        size="xs"
        onClick={(e) => {
          e.stopPropagation();
          onUnpin();
        }}
      >
        <HugeiconsIcon icon={Pin02Icon} strokeWidth={2} data-icon="inline-start" />
        Pinned
      </Button>
    </Tip>
  );
}

export function boxName(t: Topology, boxId: string): string {
  const b = t.boxes.get(boxId);
  return b === undefined ? "?" : `${b.roomName} box${b.user ? " (placed)" : ""}`;
}

export function controlsText(t: Topology, ch: TChain): string {
  if (ch.controls.length === 0) return "No switch";
  return ch.controls
    .map(
      (c) =>
        `${t.devices.get(c.switchId)?.name ?? "?"}${(t.devices.get(c.switchId)?.gangs ?? 1) > 1 ? ` gang ${c.gang}` : ""}`,
    )
    .join(" and ");
}

/* ---------- switch gang links (the diagram's floating inspector) ---------- */

export function SwitchLinksSection() {
  const t = useTopology();
  const id = useSelectedDeviceId();
  const picking = useWiring((st) => st.picking);
  const [showOthers, setShowOthers] = useState(false);
  const sw = id === null ? undefined : t?.devices.get(id);
  if (t === null || sw === undefined || sw.kind !== "switch") return null;
  const allLights = [...t.devices.values()].filter((d) => d.kind === "light");
  const gangs = t.gangs.filter((g) => g.switchId === sw.id);
  const linked = new Set(gangs.flatMap((g) => g.lightIds));
  const near = allLights.filter((l) => l.spaceId === sw.spaceId || linked.has(l.id));
  const lights = showOthers ? allLights : near;
  return (
    <section className="flex flex-col gap-3" aria-label="Switch links">
      {gangs.map((g) => {
        const isPicking = picking?.switchId === sw.id && picking.gang === g.gang;
        const others = t.gangs.filter(
          (o) => o.switchId !== sw.id && o.lightIds.some((l) => g.lightIds.includes(l)),
        );
        return (
          <div key={g.gang} className="flex flex-col gap-2 rounded-md border p-2">
            <div className="flex min-h-6 items-center justify-between gap-2">
              <h3 className="font-medium">{gangs.length > 1 ? `Gang ${g.gang} turns on` : "Turns on"}</h3>
              {g.pinned && (
                <PinTag title="Links set by you" onUnpin={() => actions.unpinLink(sw.id, g.gang)} />
              )}
            </div>
            {lights.map((l) => (
              <label key={l.id} className="flex items-center gap-2">
                <Checkbox
                  checked={g.lightIds.includes(l.id)}
                  onCheckedChange={(on) =>
                    actions.setLink(
                      sw.id,
                      g.gang,
                      on ? [...g.lightIds, l.id] : g.lightIds.filter((x) => x !== l.id),
                    )
                  }
                />
                {l.name} <span className="text-muted-foreground">{l.roomName}</span>
              </label>
            ))}
            <div className="flex flex-wrap gap-1">
              <Button
                variant={isPicking ? "default" : "outline"}
                size="sm"
                onClick={() =>
                  wiringStore
                    .getState()
                    .set({ picking: isPicking ? null : { switchId: sw.id, gang: g.gang }, placingBox: null })
                }
              >
                {isPicking ? "Done picking" : "Pick lights on the map"}
              </Button>
              {!showOthers && allLights.length > near.length && (
                <Button variant="ghost" size="sm" onClick={() => setShowOthers(true)}>
                  Lights in other rooms ({allLights.length - near.length})
                </Button>
              )}
            </div>
            {g.lightIds.length === 0 && (
              <p className="text-warning-foreground">This gang turns on no light.</p>
            )}
            {others.length > 0 && (
              <p className="text-muted-foreground">
                Two-way with{" "}
                {[
                  ...new Set(
                    others.map(
                      (o) => `${t.devices.get(o.switchId)!.name} in ${t.devices.get(o.switchId)!.roomName}`,
                    ),
                  ),
                ].join(", ")}
                .
              </p>
            )}
          </div>
        );
      })}
    </section>
  );
}

/* ---------- the notice on the plan while placing a box ---------- */

export function PlanNotices() {
  const picking = useWiring((st) => st.picking);
  const placing = useWiring((st) => st.placingBox);
  useEffect(() => {
    if (picking === null && placing === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      wiringStore.getState().set({ picking: null, placingBox: null });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [picking, placing]);
  if (placing === null) return null;
  return (
    <div
      role="status"
      className={cn(
        "absolute top-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-3 rounded-lg border bg-popover px-3 py-2 text-popover-foreground shadow-md",
        "animate-in fade-in-0 slide-in-from-top-1",
      )}
    >
      <span>Click a Wall to place a Room junction box, inside a room or outside on an exterior Wall.</span>
      <ToggleGroup
        variant="outline"
        size="sm"
        spacing={0}
        value={[String(placing)]}
        onValueChange={(v) => {
          const next = v.find((x) => x !== String(placing));
          if (next !== undefined) wiringStore.getState().set({ placingBox: Number(next) });
        }}
      >
        {[1.5, 2.5].map((x) => (
          <ToggleGroupItem key={x} value={String(x)}>
            {x} mm²
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => wiringStore.getState().set({ picking: null, placingBox: null })}
      >
        Esc
      </Button>
    </div>
  );
}
