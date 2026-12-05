import { isPlacedBox } from "@wirepath/engine";
import { useStore } from "zustand";
import { useSession } from "../../session/store.ts";
import { committedPlan } from "../../warnings/useWarnings.ts";
import { boxDraft } from "./state.ts";

/** What the Box tool draws over the plan: the boxes on this Level, and the one a click would place. */
export function BoxOverlay({ scale }: { scale: number }) {
  const ghost = useStore(boxDraft, (s) => s.ghost);
  const plan = useSession(committedPlan);
  const levelId = useSession((s) => s.activeLevelId);
  if (plan === null || levelId === null) return null;
  const size = 12 / scale;
  const spaces = new Set(plan.spaces.filter((s) => s.levelId === levelId).map((s) => s.id));
  const square = (x: number, y: number, key: string, className: string, dashed = false) => (
    <rect
      key={key}
      x={x - size / 2}
      y={y - size / 2}
      width={size}
      height={size}
      className={className}
      strokeWidth={1.5}
      strokeDasharray={dashed ? "3 2" : undefined}
      vectorEffect="non-scaling-stroke"
    />
  );
  return (
    <g data-tool-overlay="box">
      {plan.boxes
        .filter((b) => b.type === "room-junction" && spaces.has(b.spaceId))
        .map((b) =>
          isPlacedBox(b)
            ? square(b.position.x, b.position.y, b.id, "fill-(--color-paper-3) stroke-(--color-ink)", true)
            : square(b.position.x, b.position.y, b.id, "fill-(--color-paper-3) stroke-(--color-ink-2)"),
        )}
      {ghost !== null &&
        square(
          ghost.position.x,
          ghost.position.y,
          "ghost",
          "fill-(--color-accent)/30 stroke-(--color-accent)",
        )}
    </g>
  );
}
