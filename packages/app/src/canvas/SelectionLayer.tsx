import type { Plan } from "@wirepath/engine";
import type { SelectionItem } from "../session/selection.ts";
import { useSession } from "../session/store.ts";
import { usePlanApartFromRoutes } from "../routing/sameUnlessRoutes.ts";
import type { Point } from "../view/matrix.ts";
import { regionPath, wallBandPolygon } from "./geometry.ts";
import styles from "./SelectionLayer.module.css";

const points = (ring: readonly Point[]) => ring.map((p) => `${p.x},${p.y}`).join(" ");

/** A Wall's outline: its band, or for a Wall of one face (no band) its stretch of the face. */
function WallMark({ plan, wall, levelId }: { plan: Plan; wall: Plan["walls"][number]; levelId: string }) {
  const faces = new Map(plan.wallFaces.filter((f) => f.levelId === levelId).map((f) => [f.id, f]));
  const band = wallBandPolygon(wall, faces);
  if (band !== null)
    return <polygon data-selected-wall={wall.id} className={styles.band} points={points(band)} />;
  const face = faces.get(wall.faceIds[0]);
  if (face === undefined) return null;
  const length = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);
  const at = (mm: number) => ({
    x: face.a.x + ((face.b.x - face.a.x) * mm) / length,
    y: face.a.y + ((face.b.y - face.a.y) * mm) / length,
  });
  const [from, to] = [at(wall.spans[0].fromMm), at(wall.spans[0].toMm)];
  return (
    <line data-selected-wall={wall.id} className={styles.face} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
  );
}

/** The selection drawn over the plan in the accent colour: Wall faces, Walls, dividers and rooms. */
export function SelectionLayer({ levelId }: { levelId: string }) {
  const plan = usePlanApartFromRoutes();
  const selection = useSession((s) => s.selection);
  if (plan === null || selection.length === 0) return null;
  const ids = (kind: SelectionItem["kind"]) =>
    new Set(selection.filter((i) => i.kind === kind).map((i) => i.id));
  const faces = ids("face");
  const walls = ids("wall");
  const dividers = ids("divider");
  const rooms = ids("space");
  return (
    <g className={styles.selection}>
      {plan.spaces
        .filter((s) => s.levelId === levelId && s.kind !== "outdoor" && rooms.has(s.id))
        .map((s) =>
          s.kind === "outdoor" ? null : (
            <path
              key={s.id}
              data-selected-room={s.id}
              className={styles.room}
              fillRule="evenodd"
              d={regionPath(s.polygon)}
            />
          ),
        )}
      {plan.walls
        .filter((w) => walls.has(w.id))
        .map((w) => (
          <WallMark key={w.id} plan={plan} wall={w} levelId={levelId} />
        ))}
      {plan.roomDividers
        .filter((d) => d.levelId === levelId && dividers.has(d.id))
        .map((d) => (
          <polyline
            key={d.id}
            data-selected-divider={d.id}
            className={styles.divider}
            points={points(d.polyline)}
          />
        ))}
      {plan.wallFaces
        .filter((f) => f.levelId === levelId && faces.has(f.id))
        .map((f) => (
          <line
            key={f.id}
            data-selected-face={f.id}
            className={styles.face}
            x1={f.a.x}
            y1={f.a.y}
            x2={f.b.x}
            y2={f.b.y}
          />
        ))}
    </g>
  );
}
