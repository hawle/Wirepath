import { useRoomToolState } from "./roomToolState.ts";
import styles from "./RoomOverlay.module.css";

/** Where the last click found no closed loop: an amber ring on each free end of the gap. */
export function RoomOverlay({ scale }: { scale: number }) {
  const freeEnds = useRoomToolState((s) => s.freeEnds);
  return (
    <g className={styles.overlay}>
      {freeEnds.map((end) => (
        <circle
          key={`${end.x},${end.y}`}
          data-free-end=""
          className={styles.freeEnd}
          cx={end.x}
          cy={end.y}
          r={7 / scale}
        />
      ))}
    </g>
  );
}
