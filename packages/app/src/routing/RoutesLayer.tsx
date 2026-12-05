import type { Plan, RoutingResult } from "@wirepath/engine";
import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { Label } from "../canvas/marks.tsx";
import { circuitColors } from "../circuits/colors.ts";
import { t } from "../messages/t.ts";
import { levelHeights, routeLines, type RouteLine } from "./routeLines.ts";
import { useRouting } from "./routingStore.ts";

/** Screen pixels between two cables side by side. */
const LANE_PX = 3;
const ATTIC_WIDTH_PX = 2.2;
const WALL_WIDTH_PX = 1.6;
const DASH_PX = [5, 3] as const;
const DRILL_RADIUS_PX = 3.5;
const CROSSING_WIDTH_PX = 12;
const BOX_PX = 8;
/** A cable being re-routed: its old route stays drawn this faint (the prototype's 0.4). */
const REROUTING_OPACITY = 0.4;
/** A cable of another Circuit than the one lit in the legend. */
const UNLIT_OPACITY = 0.2;
/** Both dims multiply; undefined when the cable is drawn at full strength. */
const opacityOf = (unlit: boolean, rerouting: boolean) =>
  unlit || rerouting ? (unlit ? UNLIT_OPACITY : 1) * (rerouting ? REROUTING_OPACITY : 1) : undefined;

const AREA_TINT = {
  trunk: "fill-emerald-500/10 stroke-emerald-600/60",
  avoid: "fill-amber-400/15 stroke-amber-500/70",
  "keep-out": "fill-red-500/20 stroke-red-500/70",
} as const;

/**
 * The Routes layer on the plan (PRD #172 "App: routes in the views", stories 34 and 35), drawn
 * from the Plan's saved Routes plus the last routing result's Drill points and Crossings:
 *
 * - each cable in its Circuit's colour, side by side where cables share a run; attic runs solid,
 *   wall-zone runs dashed;
 * - Drill points as rings, Crossings as amber bands "Crossing · N", attic areas tinted (in floor
 *   mode; the attic mode draws its own), Room junction boxes as small squares.
 *
 * Widths are screen pixels (`scale` is pixels per mm). It sits under the devices and does not take
 * the pointer yet (picking a run is #184).
 */
export function RoutesLayer({
  plan,
  levelId,
  mode,
  scale,
}: {
  plan: Plan;
  levelId: string;
  mode: "floor" | "attic";
  scale: number;
}) {
  const on = useRouting((s) => s.routesOn);
  const result = useRouting((s) => s.result);
  const affected = useRouting((s) => s.affected);
  const proposal = useRouting((s) => s.proposal);
  const rerouting = useMemo(() => new Set(affected), [affected]);
  // Re-optimize's proposal is drawn over the current routes, which dim (#189).
  const dimmed = useMemo(() => new Set(plan.cables.map((c) => c.id)), [plan.cables]);
  const proposed = useMemo(
    () =>
      proposal === null
        ? null
        : { ...plan, routes: proposal.result.routes, segments: proposal.result.segments },
    [plan, proposal],
  );
  if (!on) return null;
  return (
    <>
      <Routes
        plan={plan}
        levelId={levelId}
        mode={mode}
        scale={scale}
        result={result}
        rerouting={proposal === null ? rerouting : dimmed}
      />
      {proposed !== null && (
        <Routes
          plan={proposed}
          levelId={levelId}
          mode={mode}
          scale={scale}
          result={proposal!.result}
          rerouting={NONE}
          preview
        />
      )}
    </>
  );
}

/**
 * One SVG path per cable and kind (attic or wall), each stretch moved sideways to its lane: a few
 * dozen elements for a house instead of one per stretch, so a new result renders quickly.
 */
function pathsOf(lines: readonly RouteLine[], scale: number) {
  const paths = new Map<
    string,
    { key: string; cableId: string; circuitId: string; kind: RouteLine["kind"]; d: string[] }
  >();
  for (const line of lines) {
    const dx = line.b.x - line.a.x;
    const dy = line.b.y - line.a.y;
    const length = Math.hypot(dx, dy) || 1;
    const off = ((line.slot - (line.count - 1) / 2) * LANE_PX) / scale;
    const nx = (-dy / length) * off;
    const ny = (dx / length) * off;
    const key = `${line.kind}:${line.cableId}`;
    let path = paths.get(key);
    if (path === undefined) {
      path = { key, cableId: line.cableId, circuitId: line.circuitId, kind: line.kind, d: [] };
      paths.set(key, path);
    }
    path.d.push(`M${line.a.x + nx} ${line.a.y + ny}L${line.b.x + nx} ${line.b.y + ny}`);
  }
  return [...paths.values()].map((p) => ({ ...p, d: p.d.join("") }));
}

const NONE: ReadonlySet<string> = new Set();

function Routes({
  plan,
  levelId,
  mode,
  scale,
  result,
  rerouting,
  preview = false,
}: {
  plan: Plan;
  levelId: string;
  mode: "floor" | "attic";
  scale: number;
  result: RoutingResult | null;
  /** Cables being re-routed: their old routes are drawn dimmed until the result arrives. */
  rerouting: ReadonlySet<string>;
  /** Re-optimize's proposal over the current routes: only the cables, Drill points and Crossings. */
  preview?: boolean;
}) {
  const px = (n: number) => n / scale;
  const hiddenIds = useRouting((s) => s.hiddenCircuits);
  const hover = useRouting((s) => s.hoverCircuit);
  const lines = routeLines(plan, levelId);
  const cablePaths = useMemo(() => pathsOf(lines, scale), [lines, scale]);
  const hiddenCables = useMemo(
    () => new Set(plan.cables.filter((c) => hiddenIds.includes(c.circuitId)).map((c) => c.id)),
    [plan.cables, hiddenIds],
  );
  const stillShown = (cableIds: readonly string[]) => cableIds.some((id) => !hiddenCables.has(id));
  const colors = circuitColors(plan);
  const heights = levelHeights(plan, levelId);
  const onLevel = (z: number) => heights !== null && z >= heights.low && z < heights.high;
  const drills = (result?.drillPoints ?? [])
    .filter((d) => stillShown(d.cableIds))
    .filter((d) => (d.kind === "ceiling" ? d.surfaceId === levelId : onLevel(d.position.z)));
  const crossings = (result?.crossings ?? [])
    .filter((c) => stillShown(c.cableIds))
    .map((c) => ({ ...c, pieces: c.pieces.filter(([a]) => onLevel(a.z)) }))
    .filter((c) => c.pieces.length > 0);
  const boxes = useMemo(() => {
    const levelOf = new Map(plan.spaces.map((s) => [s.id, s.levelId]));
    return plan.boxes.filter((b) => levelOf.get(b.spaceId) === levelId);
  }, [plan, levelId]);

  return (
    <g
      data-routes-layer={preview ? "preview" : ""}
      aria-label={preview ? t("reoptimize.preview") : t("routes.layer")}
      className="pointer-events-none"
    >
      {mode === "floor" &&
        !preview &&
        plan.atticAreas
          .filter((a) => a.levelId === levelId)
          .map((a) => (
            <polygon
              key={a.id}
              points={a.polygon.map((p) => `${p.x},${p.y}`).join(" ")}
              className={cn(
                "[stroke-dasharray:6_4] [stroke-width:1] [vector-effect:non-scaling-stroke]",
                AREA_TINT[a.kind],
              )}
            />
          ))}
      {crossings.flatMap((c) =>
        c.pieces.map(([a, b], i) => (
          <line
            key={`${c.id}:${i}`}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            className="stroke-amber-400/45"
            strokeWidth={px(CROSSING_WIDTH_PX)}
          />
        )),
      )}
      {cablePaths
        .filter((c) => !hiddenIds.includes(c.circuitId))
        .map((c) => (
          <path
            key={c.key}
            data-cable={c.cableId}
            data-kind={c.kind}
            data-rerouting={rerouting.has(c.cableId) || undefined}
            d={c.d}
            fill="none"
            stroke={colors.get(c.circuitId) ?? "currentColor"}
            strokeWidth={px(c.kind === "attic" ? ATTIC_WIDTH_PX : WALL_WIDTH_PX)}
            strokeDasharray={c.kind === "wall" ? `${px(DASH_PX[0])} ${px(DASH_PX[1])}` : undefined}
            strokeLinecap={c.kind === "attic" ? "round" : "butt"}
            data-lit={hover === null ? undefined : hover === c.circuitId ? "on" : "off"}
            opacity={opacityOf(hover !== null && hover !== c.circuitId, rerouting.has(c.cableId))}
          />
        ))}
      {(preview ? [] : boxes).map((b) => (
        <rect
          key={b.id}
          data-box={b.id}
          x={b.position.x - px(BOX_PX / 2)}
          y={b.position.y - px(BOX_PX / 2)}
          width={px(BOX_PX)}
          height={px(BOX_PX)}
          rx={px(1.5)}
          className="fill-amber-400 stroke-amber-700 [stroke-width:1] [vector-effect:non-scaling-stroke]"
        />
      ))}
      {drills.map((d) => (
        <circle
          key={d.id}
          data-drill-point={d.id}
          cx={d.position.x}
          cy={d.position.y}
          r={px(DRILL_RADIUS_PX)}
          className="fill-background stroke-foreground/70 [stroke-width:1.2] [vector-effect:non-scaling-stroke]"
        />
      ))}
      {crossings.map((c) => {
        const [a, b] = c.pieces[Math.floor(c.pieces.length / 2)]!;
        const at = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - px(CROSSING_WIDTH_PX + 4) };
        return (
          <Label key={c.id} at={at} text={t("routes.crossing", { count: c.cableIds.length })} scale={scale} />
        );
      })}
    </g>
  );
}
