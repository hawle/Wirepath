import { Line } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { useBomUi } from "../bom/bomUiStore.ts";
import { segmentNo } from "../bom/segmentText.ts";
import { useRouting } from "../routing/routingStore.ts";
import { V } from "./scene/geometry.ts";

/** The Segment's yellow, as on the 2D plan (yellow-400). */
const MARK_COLOR = "#facc15";
/** How far above the Segment's longest piece its number floats (mm). */
const LABEL_ABOVE_MM = 150;
const LABEL_CLASS =
  "pointer-events-none absolute top-0 left-0 z-[6] rounded border border-foreground/25 bg-highlight px-1 font-mono text-[11px] font-bold whitespace-nowrap text-foreground shadow-sm select-none";

/**
 * The Segment shown from the BOM (Show on plan, 2D + 3D), in 3D: its pieces in yellow over the
 * cables and its number beside its longest piece, while its run pick stands (the same data the 2D
 * `SegmentMark` draws). A Segment with no length (a Drop seen end on) still gets a dot.
 *
 * The number is a plain element over the canvas, placed on every frame (as the Crossing labels,
 * not drei's `<Html>`).
 */
export function SegmentMark3D() {
  const shown = useBomUi((s) => s.shown);
  const picked = useRouting((s) => s.picked);
  const { gl, camera, size, invalidate } = useThree();
  const connected = useThree((s) => s.events.connected as HTMLElement | null | undefined);
  const parent = connected ?? gl.domElement.parentElement;
  const segment = shown !== null && picked === shown.pick ? shown.segment : null;
  const at = useRef<THREE.Vector3 | null>(null);
  const label = useRef<HTMLSpanElement | null>(null);
  const v = useRef(new THREE.Vector3());

  const place = () => {
    const el = label.current;
    if (el === null || at.current === null) return;
    const p = v.current.copy(at.current).project(camera);
    const x = ((p.x + 1) / 2) * size.width;
    const y = ((1 - p.y) / 2) * size.height;
    el.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-100%)`;
    el.style.visibility = p.z > 1 ? "hidden" : "";
  };

  useLayoutEffect(() => {
    if (segment === null || parent === null) {
      label.current?.remove();
      label.current = null;
      at.current = null;
      invalidate();
      return;
    }
    const { a, b } = segment.longest;
    at.current = V((a.x + b.x) / 2, (a.y + b.y) / 2, Math.max(a.z, b.z) + LABEL_ABOVE_MM);
    let el = label.current;
    if (el === null) {
      el = document.createElement("span");
      el.className = LABEL_CLASS;
      parent.appendChild(el);
      label.current = el;
    }
    el.setAttribute("data-segment-mark-3d", String(segment.number));
    el.textContent = segmentNo(segment.number);
    place();
    invalidate();
  });
  useEffect(
    () => () => {
      label.current?.remove();
      label.current = null;
    },
    [],
  );
  useFrame(place);

  if (segment === null) return null;
  const lines = segment.pieces.filter(([a, b]) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 1);
  const { a, b } = segment.longest;
  return (
    <group name={`segment-mark:${segment.number}`} renderOrder={10}>
      {lines.map(([p, q], i) => (
        <Line
          key={i}
          points={[V(p.x, p.y, p.z), V(q.x, q.y, q.z)]}
          color={MARK_COLOR}
          lineWidth={10}
          transparent
          opacity={0.6}
          depthTest={false}
        />
      ))}
      {lines.length === 0 && (
        <mesh position={V((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)}>
          <sphereGeometry args={[0.08, 16, 12]} />
          <meshBasicMaterial color={MARK_COLOR} transparent opacity={0.6} depthTest={false} />
        </mesh>
      )}
    </group>
  );
}
