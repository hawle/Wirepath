import type { Plan } from "@wirepath/engine";

type DeviceType = Plan["catalog"]["deviceTypes"][number];

/**
 * One stroke or fill of a symbol, in pixels from the symbol's origin (the 2D layer draws them as
 * SVG, the 3D view paints them on a canvas). `solid` fills the shape; otherwise it is an outline.
 */
export type SymbolShape =
  | { readonly t: "path"; readonly d: string; readonly solid?: true }
  | {
      readonly t: "circle";
      readonly cx: number;
      readonly cy: number;
      readonly r: number;
      readonly solid?: true;
    }
  | {
      readonly t: "rect";
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    };

const path = (d: string, solid?: true): SymbolShape => (solid ? { t: "path", d, solid } : { t: "path", d });
const circle = (cx: number, cy: number, r: number, solid?: true): SymbolShape =>
  solid ? { t: "circle", cx, cy, r, solid } : { t: "circle", cx, cy, r };

/** A symbol's drawing, by the kind and mount of a catalog type; gangs only show on sockets and switches. */
export function symbolShapes(type: DeviceType, gangs: number): SymbolShape[] {
  const ceiling = type.mounts[0] === "ceiling";
  switch (type.kind) {
    case "light":
      // verify: ceiling light is a circle with a cross; a wall light stands on a stem.
      return ceiling
        ? [circle(0, 0, 7), path("M-5,-5L5,5M5,-5L-5,5")]
        : [path("M0,0V-3"), circle(0, -9, 6), path("M-4.2,-13.2L4.2,-4.8M4.2,-13.2L-4.2,-4.8")];
    case "socket":
      // verify: a half circle on a bar (the socket-outlet symbol); one tick per extra gang.
      return [
        path("M0,0V-4M-7,-4H7M-7,-4A7,7 0 0 1 7,-4"),
        ...(gangs > 1 ? [path("M-3,-11.5V-14M3,-11.5V-14")] : []),
      ];
    case "switch":
      // verify: a dot with a lever; a second lever for a second gang.
      return [
        circle(0, -6, 2.6, true),
        path("M0,-6L6,-14L9,-12"),
        ...(gangs > 1 ? [path("M0,-6L-6,-14L-9,-12")] : []),
      ];
    case "board":
      // verify: a box with its lower triangle filled (the distribution board symbol).
      return [{ t: "rect", x: -10, y: -8, width: 20, height: 8 }, path("M-10,0L10,-8L10,0Z", true)];
    case "appliance":
      // verify: a box on a stem for a hardwired consumer.
      return [path("M0,0V-3"), { t: "rect", x: -7, y: -13, width: 14, height: 10 }, path("M-7,-3L7,-13")];
  }
}
