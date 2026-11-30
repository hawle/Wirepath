import type { Plan } from "@wirepath/engine";
import * as THREE from "three";
import { symbolShapes } from "../../devices/symbolShapes.ts";
import type { Materials } from "./materials.ts";

type DeviceType = Plan["catalog"]["deviceTypes"][number];

/** Pixels of a symbol's canvas per pixel of the 2D symbol's drawing, and the drawing's width in 2D pixels. */
const CANVAS_WIDTH = 128;
const SYMBOL_SPAN = 34;
/** The 2D symbol's middle, from its origin (a wall symbol stands out from its face; a ceiling one is centred). */
const WALL_CENTRE_Y = -7;

/** The materials of device faces by symbol, per palette's materials; one canvas texture per symbol. */
const cache = new WeakMap<Materials, Map<string, THREE.Material>>();

/**
 * The material of a box's front face with the device's 2D symbol on it, made once per symbol
 * (kind, mount, gangs and the face's proportions) for a set of materials.
 */
export function symbolMaterial(
  materials: Materials,
  type: DeviceType,
  gangs: number,
  aspect: number,
): THREE.Material {
  const key = `${type.kind}|${type.mounts[0]}|${gangs}|${aspect.toFixed(3)}`;
  let byKey = cache.get(materials);
  if (byKey === undefined) cache.set(materials, (byKey = new Map()));
  let material = byKey.get(key);
  if (material === undefined) {
    const texture = symbolTexture(materials, type, gangs, aspect);
    material = new THREE.MeshBasicMaterial({ map: texture, color: 0xffffff });
    byKey.set(key, material);
  }
  return material;
}

/** Light backgrounds get dark lines and the other way round. */
function inkFor(background: THREE.Color): string {
  const { r, g, b } = background;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? "#14181c" : "#f4f1ea";
}

function symbolTexture(materials: Materials, type: DeviceType, gangs: number, aspect: number): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_WIDTH;
  canvas.height = Math.max(8, Math.round(CANVAS_WIDTH / aspect));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  // No canvas support (a test without one): the texture stays blank.
  const g = canvas.getContext("2d");
  if (g === null || g === undefined) return texture;
  const background = materials.palette.device;
  g.fillStyle = `#${background.getHexString(THREE.SRGBColorSpace)}`;
  g.fillRect(0, 0, canvas.width, canvas.height);
  const ink = inkFor(background);
  g.strokeStyle = ink;
  g.fillStyle = ink;
  const scale = CANVAS_WIDTH / SYMBOL_SPAN;
  g.lineWidth = 1.6 * scale * 0.6;
  g.lineCap = "round";
  g.lineJoin = "round";
  const ceiling = type.mounts[0] === "ceiling";
  g.translate(canvas.width / 2, canvas.height / 2);
  g.scale(scale, scale);
  g.translate(0, ceiling ? 0 : -WALL_CENTRE_Y);
  for (const s of symbolShapes(type, gangs)) {
    switch (s.t) {
      case "path": {
        const p = new Path2D(s.d);
        if (s.solid) g.fill(p);
        else g.stroke(p);
        break;
      }
      case "circle":
        g.beginPath();
        g.arc(s.cx, s.cy, s.r, 0, Math.PI * 2);
        if (s.solid) g.fill();
        else g.stroke();
        break;
      case "rect":
        g.strokeRect(s.x, s.y, s.width, s.height);
        break;
    }
  }
  return texture;
}
