// PROTOTYPE (throwaway, #163): the chrome around drag and pin. The ?drag= switcher, Edit routes
// (variant C), the Undo toast, and the pins in the Inspector.
import { useEffect, useState } from "react";
import { ArrowLeft01Icon, ArrowRight01Icon, PinIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Muted } from "@/components/inspector";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Toggle } from "@/components/ui/toggle";
import { cn } from "@/lib/utils";
import { clearCablePins, DRAG_VARIANTS, pinsStore, removeWaypoint, setDragVariant, undoPin, unpinBox, usePins } from "./pins.ts";
import type { CableRun, RouteResult } from "./routes.ts";
import { routesStore, useRoutes, useRoutesUi } from "./routesStore.ts";
import { sessionStore } from "../session/store.ts";

/** The prototype's variant switcher: floating, above the bottom drawer. ← / → cycle. */
export function DragSwitcher() {
  const variant = usePins((s) => s.variant);
  const i = DRAG_VARIANTS.findIndex((v) => v.key === variant);
  const go = (d: number) => setDragVariant(DRAG_VARIANTS[(i + d + DRAG_VARIANTS.length) % DRAG_VARIANTS.length]!.key);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el !== null && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      e.preventDefault();
      go(e.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const v = DRAG_VARIANTS[i]!;
  return (
    <div className="pointer-events-auto fixed bottom-[calc(var(--status-h)+58px)] left-1/2 z-50 flex max-w-[min(680px,92vw)] -translate-x-1/2 flex-col-reverse items-center gap-1">
      <div className="flex items-center gap-1 rounded-full bg-zinc-900 px-1.5 py-1 text-xs text-white shadow-lg ring-1 ring-black/20">
        <button className="grid size-6 place-items-center rounded-full hover:bg-white/15" onClick={() => go(-1)} aria-label="Previous variant">
          <HugeiconsIcon icon={ArrowLeft01Icon} className="size-3.5" />
        </button>
        <span className="px-2 font-medium whitespace-nowrap">
          Drag {v.key} · {v.name}
        </span>
        <button className="grid size-6 place-items-center rounded-full hover:bg-white/15" onClick={() => go(1)} aria-label="Next variant">
          <HugeiconsIcon icon={ArrowRight01Icon} className="size-3.5" />
        </button>
      </div>
      <span className="rounded-md bg-zinc-900/85 px-2 py-0.5 text-center text-[11px] text-white/90 shadow">
        {v.hint} <span className="text-white/60">(Alt+← / → switches)</span>
      </span>
    </div>
  );
}

/** Variant C: the Edit routes toggle, in the bottom drawer's peek row. */
export function EditRoutesToggle() {
  const variant = usePins((s) => s.variant);
  const edit = usePins((s) => s.editMode);
  const on = useRoutesUi((s) => s.routesOn);
  if (variant !== "C") return null;
  return (
    <Toggle variant="outline" pressed={edit} disabled={!on} onPressedChange={(v) => {
        pinsStore.getState().set({ editMode: v, selectedPin: null });
        if (v) sessionStore.getState().setTool("select");
      }}>
      <HugeiconsIcon icon={PinIcon} />
      Edit routes
    </Toggle>
  );
}

/** Variant C: a banner while Edit routes is on. */
export function EditRoutesBanner() {
  const variant = usePins((s) => s.variant);
  const edit = usePins((s) => s.editMode);
  if (variant !== "C" || !edit) return null;
  return (
    <div className="pointer-events-auto fixed top-14 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-lg border bg-background px-3 py-1.5 text-sm shadow-md">
      <HugeiconsIcon icon={PinIcon} className="size-4 text-muted-foreground" />
      <span>
        Editing routes. Drag a <b>+</b> to add a Waypoint, drag a ◆ or a box to move it. Drawing is paused.
      </span>
      <Button size="sm" onClick={() => pinsStore.getState().set({ editMode: false, selectedPin: null })}>
        Done
      </Button>
    </div>
  );
}

/** "Pinned 3 cables · Undo", for a few seconds after each pin change. */
export function PinToast() {
  const toast = usePins((s) => s.toast);
  const routing = usePins((s) => s.routing);
  const [, tick] = useState(0);
  useEffect(() => {
    if (toast === null) return;
    const id = window.setTimeout(() => tick((n) => n + 1), 6000);
    return () => clearTimeout(id);
  }, [toast]);
  if (toast === null || Date.now() - toast.at > 6000) return null;
  const canUndo = !toast.label.startsWith("Undid");
  return (
    <div className="pointer-events-auto fixed bottom-[calc(var(--status-h)+60px)] left-4 z-40 flex items-center gap-2 rounded-lg border bg-popover px-3 py-1.5 text-sm text-popover-foreground shadow-md">
      <span>{routing ? "Re-routing…" : toast.label}</span>
      {canUndo && (
        <Button variant="ghost" size="xs" onClick={undoPin}>
          Undo <Kbd>⌘Z</Kbd>
        </Button>
      )}
    </div>
  );
}

const sameSpot = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => a.x === b.x && a.y === b.y && a.z === b.z;

/** The Inspector's pin section: the picked Waypoint, the pinned box, keep-out Warnings. */
export function PinsInspector({ boxId }: { boxId: string | null }) {
  const r = useRoutes();
  const sel = usePins((s) => s.selectedPin);
  if (r === null) return null;
  const box = boxId === null ? undefined : r.boxes.find((b) => b.id === boxId);
  const atSpot = sel === null ? [] : r.cables.filter((c) => c.waypoints.some((w) => sameSpot(w, sel)));
  const keepOut = r.keepOutHits.length;
  return (
    <div className="flex flex-col gap-2">
      {keepOut > 0 && (
        <Alert variant="destructive" className="py-2">
          <AlertTitle className="text-sm">Route through keep-out</AlertTitle>
          <AlertDescription className="text-xs">
            {keepOut === 1 ? "A Waypoint sits" : `${keepOut} Waypoints sit`} in the Chimney (Keep-out area). The cables go through it because you pinned them there. Move the Waypoint out, or keep it.
          </AlertDescription>
        </Alert>
      )}
      {sel !== null && atSpot.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-md border p-2">
          <div className="flex items-center gap-2 text-sm font-medium">
            <span className="inline-block size-2.5 rotate-45 border-2 border-foreground bg-background" />
            {sel.z === r.ceilingMm ? "Drill point · moved by you" : "Waypoint"}
            <Muted className="text-xs font-normal">{sel.z === r.ceilingMm ? "the Drop goes up here" : sel.z === r.planeMm ? "attic plane" : "wall zone"}</Muted>
          </div>
          <Muted className="text-xs">
            {atSpot.length} {atSpot.length === 1 ? "cable is" : "cables are"} pinned through here. Drag it to move; drag it back onto the route, or press <Kbd>Delete</Kbd>, to remove.
          </Muted>
          <div className="flex gap-1.5">
            <Button variant="outline" size="xs" onClick={() => removeWaypoint(sel)}>
              {sel.z === r.ceilingMm ? "Put the Drill point back" : "Remove Waypoint"}
            </Button>
          </div>
        </div>
      )}
      {box?.pinned === true && (
        <div className="flex items-center gap-2 rounded-md border p-2 text-xs">
          <HugeiconsIcon icon={PinIcon} className="size-3.5" />
          <span className="flex-1">Moved by you, so pinned here. The router won't move it.</span>
          <Button variant="outline" size="xs" onClick={() => unpinBox(box.id)}>
            Unpin
          </Button>
        </div>
      )}
    </div>
  );
}

/** On a cable row: its Waypoints count, and a way to clear them. */
export function CablePinBadge({ c }: { c: CableRun }) {
  if (c.waypoints.length === 0) return null;
  return (
    <span className="flex items-center gap-1">
      <Badge variant="secondary" className="h-4 gap-1 px-1 text-[10px]">
        <HugeiconsIcon icon={PinIcon} className="size-2.5" />
        {c.waypoints.length}
      </Badge>
    </span>
  );
}

export function CablePinActions({ c }: { c: CableRun }) {
  if (c.waypoints.length === 0) return null;
  return (
    <div className="flex items-center gap-2 pl-6 text-xs">
      <Muted className="text-xs">
        {c.waypoints.length} {c.waypoints.length === 1 ? "Waypoint" : "Waypoints"}
      </Muted>
      <Button
        variant="ghost"
        size="xs"
        className={cn("h-5 px-1.5")}
        onClick={() => {
          clearCablePins(c.key);
          routesStore.getState().set({ cable: c.id });
        }}
      >
        Remove all
      </Button>
    </div>
  );
}

export type { RouteResult };
