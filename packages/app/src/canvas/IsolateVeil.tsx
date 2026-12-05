import type { Plan } from "@wirepath/engine";
import { useSupplyPath } from "../routing/useSupplyPath.ts";
import { useLayout } from "../workbench/layoutStore.ts";
import { isolatedRoom } from "../workbench/isolate.ts";

/** Far enough out (mm) to cover any plan at any zoom. */
const FAR = 1e7;

const ring = (points: readonly { x: number; y: number }[]) =>
  `M${points.map((p) => `${p.x} ${p.y}`).join("L")}Z`;

/**
 * Isolate in 2D: a veil over everything outside the isolated room (the room's holes included).
 * On another Level the whole plan is under it. It never takes a click.
 */
export function IsolateVeil({ plan, levelId }: { plan: Plan; levelId: string }) {
  const target = useLayout((s) => s.isolate);
  const room = isolatedRoom(plan, target);
  if (room === undefined) return null;
  const outside = `M${-FAR} ${-FAR}H${FAR}V${FAR}H${-FAR}Z`;
  const d =
    room.levelId === levelId
      ? [outside, ring(room.polygon.outline), ...room.polygon.holes.map(ring)].join(" ")
      : outside;
  return (
    <path
      d={d}
      fillRule="evenodd"
      className="pointer-events-none fill-background/75"
      data-testid="isolate-veil"
    />
  );
}

/**
 * Isolate → Supply path in 2D (#187): a veil over the whole plan, drawn under the Routes layer and
 * the devices, so the path's cables and the devices stay clear while the walls and rooms fade (the
 * Routes layer fades the other cables itself). It never takes a click.
 */
export function SupplyPathVeil() {
  const supply = useSupplyPath();
  if (supply === null) return null;
  return (
    <rect
      x={-FAR}
      y={-FAR}
      width={2 * FAR}
      height={2 * FAR}
      className="pointer-events-none fill-background/75"
      data-testid="supply-path-veil"
    />
  );
}
