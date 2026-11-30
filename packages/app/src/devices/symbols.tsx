import type { Plan } from "@wirepath/engine";
import styles from "./devices.module.css";

type DeviceType = Plan["catalog"]["deviceTypes"][number];

/*
 * Installation plan symbols after DIN EN 60617-11 (the successor of DIN 40717), drawn by Wirepath
 * as SVG in screen pixels: the origin is where the device meets its face or the ceiling, and the
 * symbol grows towards negative y, so turning it by `devicePose().angleDeg` faces it into the room.
 *
 * verify: the shapes follow the prototype's reading of the standard and have not been checked
 * against the standard itself. Marked here until they are.
 */

/** A symbol's drawing, by the kind and mount of a catalog type; gangs only show on sockets and switches. */
function shapes(type: DeviceType, gangs: number) {
  const ceiling = type.mounts[0] === "ceiling";
  switch (type.kind) {
    case "light":
      // verify: ceiling light is a circle with a cross; a wall light stands on a stem.
      return ceiling ? (
        <>
          <circle className={styles.sym} r="7" />
          <path className={styles.sym} d="M-5,-5L5,5M5,-5L-5,5" />
        </>
      ) : (
        <>
          <path className={styles.sym} d="M0,0V-3" />
          <circle className={styles.sym} cx="0" cy="-9" r="6" />
          <path className={styles.sym} d="M-4.2,-13.2L4.2,-4.8M4.2,-13.2L-4.2,-4.8" />
        </>
      );
    case "socket":
      // verify: a half circle on a bar (the socket-outlet symbol); one tick per extra gang.
      return (
        <>
          <path className={styles.sym} d="M0,0V-4M-7,-4H7M-7,-4A7,7 0 0 1 7,-4" />
          {gangs > 1 && <path className={styles.sym} d="M-3,-11.5V-14M3,-11.5V-14" />}
        </>
      );
    case "switch":
      // verify: a dot with a lever; a second lever for a second gang.
      return (
        <>
          <circle className={styles.solid} cx="0" cy="-6" r="2.6" />
          <path className={styles.sym} d="M0,-6L6,-14L9,-12" />
          {gangs > 1 && <path className={styles.sym} d="M0,-6L-6,-14L-9,-12" />}
        </>
      );
    case "board":
      // verify: a box with its lower triangle filled (the distribution board symbol).
      return (
        <>
          <rect className={styles.sym} x="-10" y="-8" width="20" height="8" />
          <path className={styles.solid} d="M-10,0L10,-8L10,0Z" />
        </>
      );
    case "appliance":
      // verify: a box on a stem for a hardwired consumer.
      return (
        <>
          <path className={styles.sym} d="M0,0V-3" />
          <rect className={styles.sym} x="-7" y="-13" width="14" height="10" />
          <path className={styles.sym} d="M-7,-3L7,-13" />
        </>
      );
  }
}

/** The symbol of a catalog device type, at the origin and unturned, in pixels. */
export function DeviceSymbol({ type, gangs }: { type: DeviceType; gangs?: number }) {
  return <>{shapes(type, gangs ?? type.gangs)}</>;
}

/** Half the width of a symbol's warning ring, in pixels. */
export const RING_RADIUS_PX = 13;

/** Where a symbol's middle is, in pixels from its origin along its facing: a wall symbol stands out from the face. */
export const wallCentrePx = 7;
