import { useSession } from "../session/store.ts";
import styles from "./SelectionLayer.module.css";

/** The selection drawn over the plan in the accent colour: selected Wall faces for now. */
export function SelectionLayer({ levelId }: { levelId: string }) {
  const plan = useSession((s) => s.plan);
  const selection = useSession((s) => s.selection);
  if (plan === null || selection.length === 0) return null;
  const selected = new Set(selection.filter((i) => i.kind === "face").map((i) => i.id));
  return (
    <g className={styles.selection}>
      {plan.wallFaces
        .filter((f) => f.levelId === levelId && selected.has(f.id))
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
