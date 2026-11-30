import type { Plan } from "@wirepath/engine";
import { useMemo } from "react";
import { useSession } from "../session/store.ts";
import { jambHandles } from "../tools/selectTool.ts";
import { OpeningGlyph } from "./OpeningGlyph.tsx";
import styles from "./openings.module.css";
import { openingShape } from "./openingShape.ts";

/** Size of a jamb handle, in pixels. */
const HANDLE_PX = 8;

/**
 * The Openings of a Level, read from the Plan; Select highlights the selected ones and gives the
 * one selected Opening a handle on each jamb. Floor mode only.
 */
export function OpeningsLayer({ plan, levelId, scale }: { plan: Plan; levelId: string; scale: number }) {
  const selection = useSession((s) => s.selection);
  const selecting = useSession((s) => s.tool === "select");
  const shapes = useMemo(() => {
    const onLevel = new Set(plan.wallFaces.filter((f) => f.levelId === levelId).map((f) => f.id));
    return plan.openings.flatMap((opening) => {
      if (!onLevel.has(opening.wallFaceId)) return [];
      const shape = openingShape(plan, opening);
      return shape === null ? [] : [{ opening, shape }];
    });
  }, [plan, levelId]);
  const selected = new Set(selection.filter((i) => i.kind === "opening").map((i) => i.id));
  const handles = selecting ? jambHandles(plan, selection) : null;
  const size = HANDLE_PX / scale;
  return (
    <g>
      {shapes.map(({ opening, shape }) => (
        <OpeningGlyph
          key={opening.id}
          id={opening.id}
          shape={shape}
          window={opening.kind === "window"}
          tone={selected.has(opening.id) ? "selected" : "normal"}
        />
      ))}
      {handles !== null &&
        (["start", "end"] as const).map((end) => (
          <rect
            key={end}
            className={styles.handle}
            data-jamb-handle={end}
            x={handles[end].x - size / 2}
            y={handles[end].y - size / 2}
            width={size}
            height={size}
          />
        ))}
    </g>
  );
}
