import * as THREE from "three";

/** The 3D view's colours, read once from the Workbench tokens (`tokens.css`). */
export interface Palette {
  readonly paper: THREE.Color;
  readonly slab: THREE.Color;
  readonly wall: THREE.Color;
  readonly ceiling: THREE.Color;
  readonly glass: THREE.Color;
  readonly room: THREE.Color;
  readonly device: THREE.Color;
  readonly accent: THREE.Color;
  readonly warn: THREE.Color;
  readonly trunk: THREE.Color;
  readonly avoid: THREE.Color;
  readonly keepout: THREE.Color;
  /** A light a selected switch turns on. */
  readonly linked: THREE.Color;
}

/** Each palette entry as a CSS colour expression over the tokens. */
const TOKENS: Record<keyof Palette, string> = {
  paper: "var(--color-paper)",
  slab: "var(--color-paper-3)",
  wall: "var(--point-mid)",
  ceiling: "var(--point-lo)",
  glass: "var(--point-hi)",
  room: "color-mix(in oklab, var(--point-lo) 34%, var(--color-paper-2))",
  device: "var(--point-hi)",
  accent: "var(--color-accent)",
  warn: "var(--warn)",
  trunk: "var(--color-success)",
  avoid: "var(--warn)",
  keepout: "var(--keepout)",
  linked: "var(--linked)",
};

/**
 * Resolve the tokens to sRGB through the browser: the tokens are oklch, which three.js can't parse,
 * so each one is painted into a 1×1 canvas and read back.
 */
export function readPalette(): Palette {
  const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const el = document.createElement("div");
  document.body.appendChild(el);
  const resolve = (expr: string) => {
    el.style.color = expr;
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = "#000";
    probe.fillStyle = getComputedStyle(el).color;
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
    return new THREE.Color().setRGB(r! / 255, g! / 255, b! / 255, THREE.SRGBColorSpace);
  };
  const palette = Object.fromEntries(
    Object.entries(TOKENS).map(([name, expr]) => [name, resolve(expr)]),
  ) as unknown as Palette;
  el.remove();
  return palette;
}
