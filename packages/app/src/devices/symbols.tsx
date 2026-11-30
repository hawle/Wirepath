import type { Plan } from "@wirepath/engine";
import styles from "./devices.module.css";
import { symbolShapes } from "./symbolShapes.ts";

type DeviceType = Plan["catalog"]["deviceTypes"][number];

/*
 * Installation plan symbols after DIN EN 60617-11 (the successor of DIN 40717), drawn by Wirepath
 * as SVG in screen pixels: the origin is where the device meets its face or the ceiling, and the
 * symbol grows towards negative y, so turning it by `devicePose().angleDeg` faces it into the room.
 *
 * verify: the shapes follow the prototype's reading of the standard and have not been checked
 * against the standard itself. Marked in `symbolShapes.ts` until they are.
 */

/** A symbol's drawing as SVG elements (the shapes themselves are in `symbolShapes.ts`). */
function shapes(type: DeviceType, gangs: number) {
  return symbolShapes(type, gangs).map((s, i) => {
    switch (s.t) {
      case "path":
        return <path key={i} className={s.solid ? styles.solid : styles.sym} d={s.d} />;
      case "circle":
        return <circle key={i} className={s.solid ? styles.solid : styles.sym} cx={s.cx} cy={s.cy} r={s.r} />;
      case "rect":
        return <rect key={i} className={styles.sym} x={s.x} y={s.y} width={s.width} height={s.height} />;
    }
  });
}

/** The symbol of a catalog device type, at the origin and unturned, in pixels. */
export function DeviceSymbol({ type, gangs }: { type: DeviceType; gangs?: number }) {
  return <>{shapes(type, gangs ?? type.gangs)}</>;
}

/** Half the width of a symbol's warning ring, in pixels. */
export const RING_RADIUS_PX = 13;

/** Where a symbol's middle is, in pixels from its origin along its facing: a wall symbol stands out from the face. */
export const wallCentrePx = 7;
