// PROTOTYPE (throwaway, branch prototype/circuit-list-shadcn), round 8: the locator map in the
// diagram's docked inspector. A read-only plan outline sized to read: the focused room outlined and
// named larger, the selected box and its devices marked, the shown Circuit's run drawn box to box;
// lights clickable while picking for a gang.
import { cn } from "@/lib/utils";
import { labelPoint } from "../canvas/geometry.ts";
import { useSession } from "../session/store.ts";
import type { Point } from "../view/matrix.ts";
import type { Topology } from "./topology.ts";
import { useShownCircuit } from "./WiringOverlay.tsx";
import { selectDevice, Tip, useSelectedDeviceId } from "./parts.tsx";
import { actions, useWiring } from "./wiringStore.ts";

const NS = "[vector-effect:non-scaling-stroke]";
const run = (a: Point, b: Point) => `M${a.x} ${a.y}H${b.x}V${b.y}`;

export function MiniMap({
  t,
  focusSpaceId,
  boxId,
  deviceIds,
}: {
  t: Topology;
  focusSpaceId?: string;
  boxId?: string;
  deviceIds?: string[];
}) {
  const plan = useSession((st) => st.plan);
  const levelId = useSession((st) => st.activeLevelId);
  const shown = useShownCircuit(t);
  const picking = useWiring((st) => st.picking);
  const sel = useSelectedDeviceId();
  if (plan === null) return null;
  const rooms = plan.spaces.filter(
    (sp): sp is Extract<typeof sp, { kind: "room" | "attic" }> =>
      sp.levelId === levelId && sp.kind !== "outdoor",
  );
  const pts = rooms.flatMap((r) => r.polygon.outline);
  if (pts.length === 0) return null;
  const pad = 300;
  const minX = Math.min(...pts.map((p) => p.x)) - pad,
    maxX = Math.max(...pts.map((p) => p.x)) + pad;
  const minY = Math.min(...pts.map((p) => p.y)) - pad,
    maxY = Math.max(...pts.map((p) => p.y)) + pad;
  const u = (maxX - minX) / 288; // one pixel at the inspector's width
  const c = t.circuits.find((x) => x.id === shown);
  const marked = new Set(deviceIds ?? (boxId === undefined ? (c?.deviceIds ?? []) : []));
  const at = (id: string): Point => t.boxes.get(id)?.at ?? t.devices.get(id)!.at;
  const runs: string[] = [];
  if (c !== undefined && t.board !== null && boxId === undefined) {
    if (c.directDeviceId !== null) runs.push(run(t.board.at, at(c.directDeviceId)));
    c.hops.forEach((h, i) => runs.push(run(i === 0 ? t.board!.at : at(c.hops[i - 1]!.boxId), at(h.boxId))));
  }
  const gang =
    picking === null
      ? undefined
      : t.gangs.find((g) => g.switchId === picking.switchId && g.gang === picking.gang);
  const boxes = boxId !== undefined ? [boxId] : (c?.hops.map((h) => h.boxId) ?? []);
  return (
    <svg
      className="block h-auto w-full"
      viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`}
      role="img"
      aria-label="Locator map"
    >
      {rooms.map((r) => (
        <path
          key={r.id}
          className={cn(
            NS,
            "fill-muted/50 stroke-foreground/15 [stroke-width:1] dark:fill-muted/25",
            r.id === focusSpaceId && "fill-muted stroke-foreground [stroke-width:2] dark:fill-muted/70",
          )}
          d={`M${r.polygon.outline.map((p) => `${p.x} ${p.y}`).join("L")}Z`}
        />
      ))}
      {runs.map((d, i) => (
        <path
          key={i}
          className={`${NS} fill-none stroke-foreground/70 [stroke-linejoin:round] [stroke-width:1.75]`}
          d={d}
        />
      ))}
      {rooms.map((r) => {
        const p = labelPoint(r.polygon);
        const on = r.id === focusSpaceId;
        // Shrink a name to fit its room's width.
        const xs = r.polygon.outline.map((q) => q.x);
        const room = Math.max(...xs) - Math.min(...xs);
        const size = Math.min(u * (on ? 11 : 8.5), (room * 0.9) / (r.name.length * 0.56));
        return (
          <text
            key={r.id}
            className={cn(
              "pointer-events-none [dominant-baseline:middle] [text-anchor:middle]",
              on ? "fill-foreground font-semibold" : "fill-muted-foreground",
            )}
            x={p.x}
            y={p.y}
            fontSize={size}
          >
            {r.name}
          </text>
        );
      })}
      {boxes.map((id) => {
        const b = t.boxes.get(id);
        if (b === undefined) return null;
        const s = boxId !== undefined ? 7 : 4;
        return (
          <rect
            key={id}
            className={cn(
              NS,
              "fill-background stroke-foreground",
              boxId !== undefined ? "[stroke-width:2.5]" : "[stroke-width:1.5]",
            )}
            x={b.at.x - u * s}
            y={b.at.y - u * s}
            width={u * s * 2}
            height={u * s * 2}
            rx={u * 1.5}
          />
        );
      })}
      {t.board !== null && (
        <rect
          className="fill-foreground"
          x={t.board.at.x - u * 4}
          y={t.board.at.y - u * 4}
          width={u * 8}
          height={u * 8}
          rx={u}
        />
      )}
      {[...t.devices.values()].map((d) => {
        if (d.kind === "board") return null;
        const linked = gang?.lightIds.includes(d.id) ?? false;
        const pickable = picking !== null && d.kind === "light";
        const on = marked.has(d.id) || sel === d.id;
        if (!on && !pickable) return null;
        return (
          <Tip key={d.id} text={`${d.name}, ${d.roomName}`}>
            <circle
              className={cn(
                "cursor-pointer fill-foreground",
                sel === d.id && cn(NS, "stroke-background [stroke-width:2]"),
                pickable &&
                  cn(
                    NS,
                    "[stroke-width:2]",
                    linked
                      ? "fill-foreground/30 stroke-foreground"
                      : "fill-transparent stroke-muted-foreground [stroke-dasharray:3_3]",
                  ),
              )}
              cx={d.at.x}
              cy={d.at.y}
              r={u * (pickable ? 8 : sel === d.id ? 5 : 3.5)}
              onClick={() => {
                if (pickable) {
                  const ids = gang?.lightIds ?? [];
                  actions.setLink(
                    picking.switchId,
                    picking.gang,
                    linked ? ids.filter((x) => x !== d.id) : [...ids, d.id],
                  );
                } else selectDevice(t, d.id, false);
              }}
            />
          </Tip>
        );
      })}
    </svg>
  );
}
