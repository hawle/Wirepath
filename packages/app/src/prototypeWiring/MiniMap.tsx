// PROTOTYPE (throwaway, branch prototype/circuit-list-shadcn): the locator map. Read-only plan
// outline with devices and boxes; the shown Circuit's cables as straight lines; lights clickable
// while picking for a gang.
import { cn } from "@/lib/utils";
import { useSession } from "../session/store.ts";
import type { Point } from "../view/matrix.ts";
import type { Topology } from "./topology.ts";
import { useShownCircuit } from "./WiringOverlay.tsx";
import { selectDevice, useSelectedDeviceId } from "./parts.tsx";
import { actions, useWiring } from "./wiringStore.ts";

const NS = "[vector-effect:non-scaling-stroke]";
const LINE: Record<string, string> = {
  feeder: `${NS} stroke-primary [stroke-width:2.5]`,
  hub_link: `${NS} stroke-primary [stroke-width:1.75] [stroke-dasharray:6_3]`,
  chain: `${NS} stroke-muted-foreground [stroke-width:1.25]`,
  switch: `${NS} stroke-muted-foreground [stroke-width:1] [stroke-dasharray:2_3]`,
};

export function MiniMap({ t }: { t: Topology }) {
  const plan = useSession((st) => st.plan);
  const levelId = useSession((st) => st.activeLevelId);
  const shown = useShownCircuit(t);
  const picking = useWiring((st) => st.picking);
  const sel = useSelectedDeviceId();
  if (plan === null) return null;
  const rooms = plan.spaces.filter((sp) => sp.levelId === levelId && sp.kind !== "outdoor");
  const pts = rooms.flatMap((r) => (r.kind === "outdoor" ? [] : r.polygon.outline));
  if (pts.length === 0) return null;
  const pad = 800;
  const minX = Math.min(...pts.map((p) => p.x)) - pad, maxX = Math.max(...pts.map((p) => p.x)) + pad;
  const minY = Math.min(...pts.map((p) => p.y)) - pad, maxY = Math.max(...pts.map((p) => p.y)) + pad;
  const u = (maxX - minX) / 300; // one "pixel" at about 300 px wide
  const c = t.circuits.find((x) => x.id === shown);
  const on = new Set(c?.deviceIds ?? []);
  const at = (id: string): Point => t.boxes.get(id)?.at ?? t.devices.get(id)!.at;
  const lines: { a: Point; b: Point; k: string }[] = [];
  if (c !== undefined && t.board !== null) {
    if (c.directDeviceId !== null) lines.push({ a: t.board.at, b: at(c.directDeviceId), k: "feeder" });
    c.hops.forEach((h, i) => {
      lines.push({ a: i === 0 ? t.board!.at : at(c.hops[i - 1]!.boxId), b: at(h.boxId), k: h.kind === "feeder" ? "feeder" : "hub_link" });
      for (const ch of h.chains) {
        let from = at(h.boxId);
        for (const id of ch.deviceIds) {
          lines.push({ a: from, b: at(id), k: "chain" });
          from = at(id);
        }
      }
      for (const sw of h.switchIds) lines.push({ a: at(h.boxId), b: at(sw), k: "switch" });
    });
  }
  const gang = picking === null ? undefined : t.gangs.find((g) => g.switchId === picking.switchId && g.gang === picking.gang);
  return (
    <svg
      className="block h-auto w-full rounded-md border bg-muted/40"
      viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`}
      role="img"
      aria-label="Locator map"
    >
      {rooms.map((r) =>
        r.kind === "outdoor" ? null : (
          <g key={r.id}>
            <path className={`${NS} fill-background stroke-border [stroke-width:1]`} d={`M${r.polygon.outline.map((p) => `${p.x} ${p.y}`).join("L")}Z`} />
            <text
              className="fill-muted-foreground [text-anchor:middle]"
              x={r.polygon.outline.reduce((a, p) => a + p.x, 0) / r.polygon.outline.length}
              y={r.polygon.outline.reduce((a, p) => a + p.y, 0) / r.polygon.outline.length}
              fontSize={u * 10}
            >
              {r.name}
            </text>
          </g>
        ),
      )}
      {lines.map((l, i) => (
        <line key={i} className={LINE[l.k]} x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} />
      ))}
      {[...t.boxes.values()].map((b) => (
        <rect
          key={b.id}
          className={cn(NS, "[stroke-width:1]", c?.hops.some((h) => h.boxId === b.id) ? "fill-primary stroke-primary" : "fill-background stroke-muted-foreground")}
          x={b.at.x - u * 4}
          y={b.at.y - u * 4}
          width={u * 8}
          height={u * 8}
        />
      ))}
      {[...t.devices.values()].map((d) => {
        const linked = gang?.lightIds.includes(d.id) ?? false;
        const pickable = picking !== null && d.kind === "light";
        return (
          <circle
            key={d.id}
            className={cn(
              "cursor-pointer",
              on.has(d.id) || d.kind === "board" ? "fill-foreground" : "fill-muted-foreground/60",
              sel === d.id && "fill-primary stroke-ring [stroke-width:2]",
              pickable && cn(NS, "[stroke-width:2]", linked ? "fill-primary/30 stroke-primary" : "fill-transparent stroke-muted-foreground [stroke-dasharray:3_3]"),
            )}
            cx={d.at.x}
            cy={d.at.y}
            r={u * (pickable ? 9 : d.kind === "board" ? 6 : 4)}
            onClick={() => {
              if (pickable) {
                const ids = gang?.lightIds ?? [];
                actions.setLink(picking.switchId, picking.gang, linked ? ids.filter((x) => x !== d.id) : [...ids, d.id]);
              } else selectDevice(t, d.id, false);
            }}
          >
            <title>{`${d.name}, ${d.roomName}`}</title>
          </circle>
        );
      })}
    </svg>
  );
}
