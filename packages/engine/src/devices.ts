import { inBuilding } from "./building.ts";
import { faceLength, pointAlongFace } from "./openings.ts";
import { JOIN_TOLERANCE_MM, roomAt } from "./rooms.ts";
import type { Plan } from "./schema.ts";

/*
 * Where a device is. A ceiling device stores a plan position; a wall or exterior-wall device an
 * offset along its Wall face and a height, like an Opening, so whatever moves or reshapes the face
 * carries the device with it. The Space a device belongs to is never picked: `assignDeviceSpaces`
 * derives it, and every edit that can change what is where calls it.
 */

type Device = Plan["devices"][number];

/** How far beside a face its two sides are probed for the room: clear of the joining tolerance, inside any Wall. */
const PROBE_MM = 3 * JOIN_TOLERANCE_MM;

const outdoorSpaceOf = (plan: Plan, levelId: string) =>
  plan.spaces.find((s) => s.kind === "outdoor" && s.levelId === levelId)?.id;

/**
 * The room beside a point of a face, and the unit normal of the side it is on (the left of the
 * face when it has none). A Wall band beside the face holds no room, so only the inner side has one.
 */
function roomBesideFace(
  plan: Plan,
  face: Plan["wallFaces"][number],
  offsetMm: number,
): { roomId: string | null; normal: { x: number; y: number } } {
  const length = faceLength(face);
  if (length === 0) return { roomId: null, normal: { x: 0, y: -1 } };
  const at = pointAlongFace(face, Math.min(Math.max(offsetMm, 0), length));
  const left = { x: -(face.b.y - face.a.y) / length, y: (face.b.x - face.a.x) / length };
  const probe = (sign: number) =>
    roomAt(plan, face.levelId, { x: at.x + left.x * PROBE_MM * sign, y: at.y + left.y * PROBE_MM * sign });
  const onLeft = probe(1);
  if (onLeft !== null) return { roomId: onLeft, normal: left };
  const onRight = probe(-1);
  if (onRight !== null) return { roomId: onRight, normal: { x: -left.x, y: -left.y } };
  return { roomId: null, normal: left };
}

/**
 * Which way a wall device faces, as a unit vector in the plan: into the room it is in; for an
 * exterior-wall device away from the building (the side that is not in a room or a Wall band, the
 * left side when both are clear). Null for a ceiling device or when its face is gone.
 */
export function deviceFacing(plan: Plan, device: Device): { x: number; y: number } | null {
  if (device.mount === "ceiling") return null;
  const face = plan.wallFaces.find((f) => f.id === device.wallFaceId);
  if (face === undefined) return null;
  if (device.mount === "wall") return roomBesideFace(plan, face, device.offsetMm).normal;
  return awayFromBuilding(plan, face, device.offsetMm);
}

/** The unit normal of the side of a face that is outside the building (the left side when neither is in it). */
function awayFromBuilding(
  plan: Plan,
  face: Plan["wallFaces"][number],
  offsetMm: number,
): { x: number; y: number } {
  const length = faceLength(face);
  if (length === 0) return { x: 0, y: -1 };
  const at = pointAlongFace(face, Math.min(Math.max(offsetMm, 0), length));
  const left = { x: -(face.b.y - face.a.y) / length, y: (face.b.x - face.a.x) / length };
  const side = (sign: number) => ({
    x: at.x + left.x * PROBE_MM * sign,
    y: at.y + left.y * PROBE_MM * sign,
  });
  if (inBuilding(plan, face.levelId, side(1)) && !inBuilding(plan, face.levelId, side(-1)))
    return { x: -left.x, y: -left.y };
  return left;
}

/**
 * The Space a device belongs to, from where it is now: the room under a ceiling device, the room
 * on the inner side of a wall device's face, the Level's Outdoor area for an exterior-wall device
 * and for anything outside every room (which `derive` then warns about). Undefined when the
 * device's face or Level can't be found, so a broken reference keeps its old Space.
 */
export function deviceSpaceId(plan: Plan, device: Device): string | undefined {
  if (device.mount === "ceiling") {
    const levelId = plan.spaces.find((s) => s.id === device.spaceId)?.levelId;
    if (levelId === undefined) return undefined;
    return roomAt(plan, levelId, device.position) ?? outdoorSpaceOf(plan, levelId);
  }
  const face = plan.wallFaces.find((f) => f.id === device.wallFaceId);
  if (face === undefined) return undefined;
  if (device.mount === "exterior-wall") return outdoorSpaceOf(plan, face.levelId);
  return roomBesideFace(plan, face, device.offsetMm).roomId ?? outdoorSpaceOf(plan, face.levelId);
}

/**
 * The Plan with every device's Space derived again. Call it inside every edit that moves Wall
 * faces, Room dividers, rooms or devices, after the rooms are re-traced. Returns the Plan itself
 * when no device changes Space.
 */
export function assignDeviceSpaces(plan: Plan): Plan {
  let changed = false;
  const devices = plan.devices.map((device) => {
    const spaceId = deviceSpaceId(plan, device);
    if (spaceId === undefined || spaceId === device.spaceId) return device;
    changed = true;
    return { ...device, spaceId };
  });
  return changed ? { ...plan, devices } : plan;
}

/**
 * The Plan with the wall devices of the given faces pulled back onto them: a device past the end
 * of its face moves back to the end. Returns the same Plan when nothing needs it.
 *
 * Hook for the edits that shorten a face (the move / set-length edits of the Wall face tickets):
 * call it with the faces they changed, before `assignDeviceSpaces`. Clamping is quiet: the app
 * tells the user once in the status bar, and it is not a Warning.
 */
export function clampDevices(plan: Plan, faceIds: readonly string[]): Plan {
  let changed = false;
  const devices = plan.devices.map((device) => {
    if (device.mount === "ceiling" || !faceIds.includes(device.wallFaceId)) return device;
    const face = plan.wallFaces.find((f) => f.id === device.wallFaceId);
    if (face === undefined) return device;
    const offsetMm = Math.min(device.offsetMm, Math.floor(faceLength(face)));
    if (offsetMm === device.offsetMm) return device;
    changed = true;
    return { ...device, offsetMm };
  });
  return changed ? { ...plan, devices } : plan;
}
