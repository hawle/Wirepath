// PROTOTYPE (throwaway, branch prototype/circuit-list-shadcn): pieces the pages share: drag and
// drop, selection helpers, the Pinned tag, the switch-gang links and the plan notices.
import { useEffect, useState, type DragEvent } from "react";
import { Pin02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { sessionStore, useSession } from "../session/store.ts";
import type { TChain, Topology } from "./topology.ts";
import { actions, useTopology, useWiring, wiringStore } from "./wiringStore.ts";

/* ---------- drag and drop ---------- */

export const devType = (kind: string) => `application/x-wp-dev-${kind}`;
export const hopType = (circuitId: string) => `application/x-wp-hop-${circuitId}`.toLowerCase();
export const chainType = (circuitId: string, boxId: string) => `application/x-wp-ch-${circuitId}|${boxId}`.toLowerCase();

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
  return useSession((st) => (st.selection.length === 1 && st.selection[0]!.kind === "device" ? st.selection[0]!.id : null));
}

/* ---------- small pieces ---------- */

/** Something the user changed: click to unpin, the tool suggests again. */
export function PinTag({ title, onUnpin }: { title: string; onUnpin: () => void }) {
  return (
    <Button
      variant="secondary"
      size="xs"
      title={`${title}. Click to unpin: the tool suggests again.`}
      onClick={(e) => {
        e.stopPropagation();
        onUnpin();
      }}
    >
      <HugeiconsIcon icon={Pin02Icon} strokeWidth={2} data-icon="inline-start" />
      Pinned
    </Button>
  );
}

export function boxName(t: Topology, boxId: string): string {
  const b = t.boxes.get(boxId);
  return b === undefined ? "?" : `${b.roomName} box${b.user ? " (placed)" : ""}`;
}

export function controlsText(t: Topology, ch: TChain): string {
  if (ch.controls.length === 0) return "No switch";
  return ch.controls
    .map((c) => `${t.devices.get(c.switchId)?.name ?? "?"}${(t.devices.get(c.switchId)?.gangs ?? 1) > 1 ? ` gang ${c.gang}` : ""}`)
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
        const others = t.gangs.filter((o) => o.switchId !== sw.id && o.lightIds.some((l) => g.lightIds.includes(l)));
        return (
          <div key={g.gang} className="flex flex-col gap-2 rounded-md border p-2">
            <div className="flex min-h-6 items-center justify-between gap-2">
              <h3 className="font-medium">{gangs.length > 1 ? `Gang ${g.gang} turns on` : "Turns on"}</h3>
              {g.pinned && <PinTag title="Links set by you" onUnpin={() => actions.unpinLink(sw.id, g.gang)} />}
            </div>
            {lights.map((l) => (
              <label key={l.id} className="flex items-center gap-2">
                <Checkbox
                  checked={g.lightIds.includes(l.id)}
                  onCheckedChange={(on) =>
                    actions.setLink(sw.id, g.gang, on ? [...g.lightIds, l.id] : g.lightIds.filter((x) => x !== l.id))
                  }
                />
                {l.name} <span className="text-muted-foreground">{l.roomName}</span>
              </label>
            ))}
            <div className="flex flex-wrap gap-1">
              <Button
                variant={isPicking ? "default" : "outline"}
                size="sm"
                onClick={() => wiringStore.getState().set({ picking: isPicking ? null : { switchId: sw.id, gang: g.gang }, placingBox: null })}
              >
                {isPicking ? "Done picking" : "Pick lights on the map"}
              </Button>
              {!showOthers && allLights.length > near.length && (
                <Button variant="ghost" size="sm" onClick={() => setShowOthers(true)}>
                  Lights in other rooms ({allLights.length - near.length})
                </Button>
              )}
            </div>
            {g.lightIds.length === 0 && <p className="text-warning-foreground">This gang turns on no light.</p>}
            {others.length > 0 && (
              <p className="text-muted-foreground">
                Two-way with{" "}
                {[...new Set(others.map((o) => `${t.devices.get(o.switchId)!.name} in ${t.devices.get(o.switchId)!.roomName}`))].join(", ")}.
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
      <Button variant="ghost" size="sm" onClick={() => wiringStore.getState().set({ picking: null, placingBox: null })}>
        Esc
      </Button>
    </div>
  );
}
