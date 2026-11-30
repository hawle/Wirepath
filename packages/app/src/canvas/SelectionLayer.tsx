import { useSession } from "../session/store.ts";
import { regionPath, wallBandPolygon } from "./geometry.ts";
import styles from "./SelectionLayer.module.css";

/** The selection drawn over the plan in the accent colour: selected rooms, Wall bands and Wall faces. */
export function SelectionLayer({ levelId }: { levelId: string }) {
  const plan = useSession((s) => s.plan);
  const selection = useSession((s) => s.selection);
  if (plan === null || selection.length === 0) return null;
  const selected = (kind: string) => new Set(selection.filter((i) => i.kind === kind).map((i) => i.id));
  const faces = selected("face");
  const spaces = selected("space");
  const walls = selected("wall");
  const faceById = new Map(plan.wallFaces.map((f) => [f.id, f]));
  return (
    <g className={styles.selection}>
      {plan.spaces.map((s) =>
        s.levelId === levelId && s.kind !== "outdoor" && spaces.has(s.id) ? (
          <path
            key={s.id}
            data-selected-room={s.id}
            className={styles.room}
            fillRule="evenodd"
            d={regionPath(s.polygon)}
          />
        ) : null,
      )}
      {plan.walls.map((w) => {
        const band = walls.has(w.id) ? wallBandPolygon(w, faceById) : null;
        if (band === null || faceById.get(w.faceIds[0])?.levelId !== levelId) return null;
        return (
          <polygon
            key={w.id}
            data-selected-wall={w.id}
            className={styles.band}
            points={band.map((p) => `${p.x},${p.y}`).join(" ")}
          />
        );
      })}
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
