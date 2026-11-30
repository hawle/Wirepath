import type { Plan } from "@wirepath/engine";
import { memo, useId, useMemo, type ReactNode } from "react";
import { headroomShading } from "./headroomShading.ts";

interface Props {
  plan: Plan;
  levelId: string;
}

const BAND_FILL = { none: "var(--hd-lo)", crawl: "var(--hd-mid)", walk: "var(--hd-hi)" } as const;

/**
 * The Headroom shading of the attic, in plan mm, under everything else: three bands (below
 * 0.5 m, 0.5 to 1.2 m, above 1.2 m) inside the building. Each band is one rectangle masked by
 * thick lines along the Eave faces (a stroke of twice the band's distance is exactly the set of
 * points within it), so the browser does the clipping and nothing is computed per cell.
 */
export const HeadroomLayer = memo(function HeadroomLayer({ plan, levelId }: Props) {
  const shading = useMemo(() => headroomShading(plan, levelId), [plan, levelId]);
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  if (shading === null) return null;

  const { minX, minY, maxX, maxY } = shading.bounds;
  const box = { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  const clip = `hd-clip-${id}`;
  const clipPath = (
    <clipPath id={clip}>
      {shading.footprint.map((polygon, i) => (
        <polygon key={i} points={polygon.map((p) => `${p.x},${p.y}`).join(" ")} />
      ))}
    </clipPath>
  );

  if (shading.kind === "uniform") {
    return (
      <g data-headroom="uniform" pointerEvents="none">
        <defs>{clipPath}</defs>
        <g clipPath={`url(#${clip})`}>
          <rect {...box} data-band={shading.band} fill={BAND_FILL[shading.band]} />
        </g>
      </g>
    );
  }

  const { eaves, noAccessRadiusMm, crawlRadiusMm } = shading;
  const lines = (radius: number, colour: string) =>
    radius <= 0
      ? null
      : eaves.map((f, i) => (
          <line
            key={i}
            x1={f.a.x}
            y1={f.a.y}
            x2={f.b.x}
            y2={f.b.y}
            stroke={colour}
            strokeWidth={2 * radius}
            strokeLinecap="round"
          />
        ));
  // Masks are in the rectangle's own space; white shows the band, black cuts it out.
  const mask = (name: string, children: ReactNode) => (
    <mask id={`hd-${name}-${id}`} maskUnits="userSpaceOnUse" {...box}>
      {children}
    </mask>
  );
  const white = <rect {...box} fill="white" />;
  return (
    <g data-headroom="eaves" pointerEvents="none">
      <defs>
        {clipPath}
        {mask(
          "walk",
          <>
            {white}
            {lines(crawlRadiusMm, "black")}
          </>,
        )}
        {mask(
          "crawl",
          <>
            {lines(crawlRadiusMm, "white")}
            {lines(noAccessRadiusMm, "black")}
          </>,
        )}
        {mask("none", lines(noAccessRadiusMm, "white"))}
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect {...box} data-band="walk" fill={BAND_FILL.walk} mask={`url(#hd-walk-${id})`} />
        {crawlRadiusMm > 0 && (
          <rect {...box} data-band="crawl" fill={BAND_FILL.crawl} mask={`url(#hd-crawl-${id})`} />
        )}
        {noAccessRadiusMm > 0 && (
          <rect {...box} data-band="none" fill={BAND_FILL.none} mask={`url(#hd-none-${id})`} />
        )}
      </g>
    </g>
  );
});
