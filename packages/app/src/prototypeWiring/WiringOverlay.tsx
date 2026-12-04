// PROTOTYPE (throwaway, branch prototype/circuit-list-shadcn): the topology on the 2D plan: every Room junction box, and the focused
// Circuit's Feeder, Hub links, chains and switch cables as straight lines (no routes yet).
import type { Plan } from "@wirepath/engine";
import type { PointerEvent } from "react";
import { cn } from "@/lib/utils";
import { insideRegion } from "../canvas/geometry.ts";
import { useSession } from "../session/store.ts";
import type { Point } from "../view/matrix.ts";
import type { TCircuit, Topology } from "./topology.ts";
import { useRoutesUi } from "./routesStore.ts";
import { actions, useTopology, useWiring, wiringStore } from "./wiringStore.ts";

/* Canvas colours: the plan keeps its own palette (tokens.css), so these read on it in light and dark. */
const LINE: Record<string, string> = {
  feeder: "fill-none [vector-effect:non-scaling-stroke] stroke-(--color-accent) [stroke-linecap:round] [stroke-width:3]",
  hub_link: "fill-none [vector-effect:non-scaling-stroke] stroke-(--color-accent) [stroke-width:2] [stroke-dasharray:8_4]",
  chain: "fill-none [vector-effect:non-scaling-stroke] stroke-(--color-ink-2) [stroke-linecap:round] [stroke-width:1.5]",
  switch: "fill-none [vector-effect:non-scaling-stroke] stroke-(--color-ink-2) [stroke-width:1.2] [stroke-dasharray:2_4]",
};
const BOX = "[vector-effect:non-scaling-stroke] [stroke-width:1.5]";

/** The Circuit to draw: hover, then focus, then the selected device's. */
export function useShownCircuit(t: Topology | null): string | null {
  const hover = useWiring((s) => s.hover);
  const focus = useWiring((s) => s.focus);
  const selection = useSession((s) => s.selection);
  if (t === null) return null;
  if (hover !== null) return hover;
  if (focus !== null) return focus;
  const dev = selection.length === 1 && selection[0]!.kind === "device" ? t.devices.get(selection[0]!.id) : undefined;
  return dev?.circuitId ?? null;
}

function CircuitLines({ t, c, scale, faint }: { t: Topology; c: TCircuit; scale: number; faint: boolean }) {
  const px = (n: number) => n / scale;
  const at = (id: string): Point => t.boxes.get(id)?.at ?? t.devices.get(id)!.at;
  const lines: { a: Point; b: Point; kind: string }[] = [];
  if (t.board !== null) {
    if (c.directDeviceId !== null) lines.push({ a: t.board.at, b: at(c.directDeviceId), kind: "feeder" });
    c.hops.forEach((hop, i) => {
      lines.push({ a: i === 0 ? t.board!.at : at(c.hops[i - 1]!.boxId), b: at(hop.boxId), kind: hop.kind });
    });
  }
  for (const hop of c.hops) {
    for (const ch of hop.chains) {
      let from = at(hop.boxId);
      for (const id of ch.deviceIds) {
        lines.push({ a: from, b: at(id), kind: "chain" });
        from = at(id);
      }
    }
    for (const sw of hop.switchIds) lines.push({ a: at(hop.boxId), b: at(sw), kind: "switch" });
  }
  const first = c.hops[0] !== undefined ? at(c.hops[0].boxId) : c.directDeviceId !== null ? at(c.directDeviceId) : null;
  return (
    <g className={faint ? "opacity-35" : undefined}>
      {lines.map((l, i) => (
        <line key={i} className={LINE[l.kind.replace("-", "_")]} x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} />
      ))}
      {!faint && first !== null && t.board !== null && (
        <text className="fill-(--color-accent) [text-anchor:middle]" x={(t.board.at.x + first.x) / 2} y={(t.board.at.y + first.y) / 2 - px(6)} fontSize={px(12)}>
          {c.label}
        </text>
      )}
    </g>
  );
}

/** Nearest Wall face point and the Space on the clicked side. */
function snapBox(plan: Plan, levelId: string, p: Point, reach: number): { at: Point; spaceId: string } | null {
  let best: { at: Point; d: number; n: Point } | null = null;
  for (const f of plan.wallFaces) {
    if (f.levelId !== levelId) continue;
    const dx = f.b.x - f.a.x, dy = f.b.y - f.a.y;
    const l = Math.hypot(dx, dy) || 1;
    const tt = Math.max(0, Math.min(1, ((p.x - f.a.x) * dx + (p.y - f.a.y) * dy) / (l * l)));
    const q = { x: f.a.x + tt * dx, y: f.a.y + tt * dy };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (best === null || d < best.d) best = { at: q, d, n: d === 0 ? { x: -dy / l, y: dx / l } : { x: (p.x - q.x) / d, y: (p.y - q.y) / d } };
  }
  if (best === null || best.d > reach) return null;
  const at = { x: best.at.x + best.n.x * 160, y: best.at.y + best.n.y * 160 };
  const room = plan.spaces.find((s) => s.levelId === levelId && s.kind !== "outdoor" && insideRegion(s.polygon, at));
  const outdoor = plan.spaces.find((s) => s.levelId === levelId && s.kind === "outdoor");
  const spaceId = room?.id ?? outdoor?.id;
  return spaceId === undefined ? null : { at, spaceId };
}

export function WiringOverlay({ plan, levelId, scale }: { plan: Plan; levelId: string; scale: number }) {
  const t = useTopology();
  const shown = useShownCircuit(t);
  const showAll = useWiring((s) => s.showAll);
  const picking = useWiring((s) => s.picking);
  const placingBox = useWiring((s) => s.placingBox);
  // #162: with Routes on, the real routes replace the straight box-to-box lines.
  const routesOn = useRoutesUi((s) => s.routesOn);
  if (t === null) return null;
  const px = (n: number) => n / scale;
  const shownCircuit = t.circuits.find((c) => c.id === shown);
  const boxIdsShown = new Set(shownCircuit?.hops.map((h) => h.boxId) ?? []);

  const place = (e: PointerEvent<SVGRectElement>) => {
    e.stopPropagation();
    const g = (e.currentTarget.parentNode as SVGGElement).getScreenCTM();
    if (g === null) return;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(g.inverse());
    const snap = snapBox(plan, levelId, { x: pt.x, y: pt.y }, 24 / scale);
    if (snap !== null) actions.addBox(snap.spaceId, snap.at, placingBox!);
    wiringStore.getState().set({ placingBox: null });
  };

  return (
    <g data-wiring-overlay="">
      {!routesOn && showAll && t.circuits.filter((c) => c.id !== shown).map((c) => <CircuitLines key={c.id} t={t} c={c} scale={scale} faint />)}
      {!routesOn && shownCircuit !== undefined && <CircuitLines t={t} c={shownCircuit} scale={scale} faint={false} />}
      {[...t.boxes.values()].map((b) => (
        <g key={b.id} data-box={b.id}>
          <rect x={b.at.x - px(6)} y={b.at.y - px(6)} width={px(12)} height={px(12)} className={cn(BOX, boxIdsShown.has(b.id) ? "fill-(--color-accent) stroke-(--color-accent-ink)" : b.cross < 2 ? "fill-(--color-paper-3) stroke-(--color-ink-2)" : "fill-(--color-paper-3) stroke-(--warn)")} />
          {b.user && <rect x={b.at.x - px(9)} y={b.at.y - px(9)} width={px(18)} height={px(18)} className="fill-none stroke-(--color-ink) [stroke-dasharray:3_2] [vector-effect:non-scaling-stroke]" />}
        </g>
      ))}
      {picking !== null &&
        [...t.devices.values()]
          .filter((d) => d.kind === "light")
          .map((d) => {
            const gang = t.gangs.find((g) => g.switchId === picking.switchId && g.gang === picking.gang);
            const on = gang?.lightIds.includes(d.id) ?? false;
            return (
              <circle
                key={d.id}
                className={cn("cursor-pointer [vector-effect:non-scaling-stroke] [stroke-width:2]", on ? "fill-(--color-accent)/25 stroke-(--color-accent)" : "fill-transparent stroke-(--color-muted) [stroke-dasharray:3_3]")}
                cx={d.at.x}
                cy={d.at.y}
                r={px(14)}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const ids = gang?.lightIds ?? [];
                  actions.setLink(picking.switchId, picking.gang, on ? ids.filter((x) => x !== d.id) : [...ids, d.id]);
                }}
              />
            );
          })}
      {placingBox !== null && (
        <rect className="cursor-crosshair fill-transparent" x={-1e6} y={-1e6} width={2e6} height={2e6} onPointerDown={place} />
      )}
    </g>
  );
}
