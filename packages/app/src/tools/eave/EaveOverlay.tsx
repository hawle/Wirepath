import { useStore } from "zustand";
import { useSession } from "../../session/store.ts";
import { eaveHover } from "./hover.ts";
import styles from "./EaveOverlay.module.css";

/** The Wall face under the pointer, drawn in the accent colour (the Eave faces themselves are in the plan). */
export function EaveOverlay() {
  const { faceId } = useStore(eaveHover);
  const face = useSession((s) => s.plan?.wallFaces.find((f) => f.id === faceId));
  if (face === undefined) return null;
  return (
    <g className={styles.overlay} data-tool-overlay="eave">
      <line
        className={styles.hover}
        data-hover={face.id}
        x1={face.a.x}
        y1={face.a.y}
        x2={face.b.x}
        y2={face.b.y}
      />
    </g>
  );
}
