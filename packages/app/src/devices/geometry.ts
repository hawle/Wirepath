import { deviceFacing, pointAlongFace, type Plan } from "@wirepath/engine";
import type { Point } from "../view/matrix.ts";

type Device = Plan["devices"][number];

/** Where a device is in the plan, in mm: a ceiling device's position, or the point on its face. Null when its face is gone. */
export function devicePosition(plan: Plan, device: Device): Point | null {
  if (device.mount === "ceiling") return device.position;
  const face = plan.wallFaces.find((f) => f.id === device.wallFaceId);
  return face === undefined ? null : pointAlongFace(face, device.offsetMm);
}

/**
 * How a device is drawn: where, and the angle in degrees to turn its symbol so that it faces into
 * the room (a symbol is drawn with its back at the origin and its front towards negative y). A
 * ceiling device is not turned.
 */
export function devicePose(plan: Plan, device: Device): { at: Point; angleDeg: number } | null {
  const at = devicePosition(plan, device);
  if (at === null) return null;
  const facing = deviceFacing(plan, device);
  if (facing === null) return { at, angleDeg: 0 };
  return { at, angleDeg: (Math.atan2(facing.x, -facing.y) * 180) / Math.PI };
}

/** The devices standing on a Level: ceiling devices by their Space, wall devices by their face. */
export function devicesOnLevel(plan: Plan, levelId: string): Device[] {
  const spaces = new Set(plan.spaces.filter((s) => s.levelId === levelId).map((s) => s.id));
  const faces = new Set(plan.wallFaces.filter((f) => f.levelId === levelId).map((f) => f.id));
  return plan.devices.filter((d) =>
    d.mount === "ceiling" ? spaces.has(d.spaceId) : faces.has(d.wallFaceId),
  );
}
