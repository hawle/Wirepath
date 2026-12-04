import type { Plan } from "@wirepath/engine";
import { useLayoutEffect, useRef, useState } from "react";
import { DeviceSymbol } from "./symbols.tsx";

type DeviceType = Plan["catalog"]["deviceTypes"][number];

/** Room around the drawing, in symbol pixels. */
const PAD = 2;

/**
 * A device type's plan symbol as a small icon, centred on its own drawing. Symbols are drawn from
 * where they meet the wall, so a fixed viewBox would sit wall symbols high and ceiling ones low.
 */
export function DeviceGlyph({
  type,
  gangs,
  className,
}: {
  type: DeviceType;
  /** A device's own gang count, when it overrides the type's. */
  gangs?: number;
  className?: string;
}) {
  const group = useRef<SVGGElement>(null);
  const [viewBox, setViewBox] = useState("-12 -16 24 24");
  useLayoutEffect(() => {
    const box = group.current?.getBBox?.();
    if (box === undefined || box.width === 0) return; // jsdom has no layout: keep the default
    const size = Math.max(box.width, box.height) + 2 * PAD;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    setViewBox(`${cx - size / 2} ${cy - size / 2} ${size} ${size}`);
  }, [type, gangs]);
  return (
    <svg className={className ?? "size-4"} viewBox={viewBox} aria-hidden="true">
      <g ref={group}>
        <DeviceSymbol type={type} gangs={gangs} />
      </g>
    </svg>
  );
}
