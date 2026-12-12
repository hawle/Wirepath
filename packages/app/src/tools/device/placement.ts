import {
  deviceGroupOf,
  deviceGroupSlot,
  deviceGroupTarget,
  distanceAlongFace,
  faceLength,
  FRAME_POSITIONS,
  heightClearOfOpenings,
  openingAt,
  outerWallFaceIds,
  roomAt,
  type DeviceGroupAlignment,
  type Edit,
  type GroupSlotRefusal,
  type Plan,
  type WallSpot,
} from "@wirepath/engine";
import { snapCeiling } from "../../canvas/ceilingSnap.ts";
import { labelPoint } from "../../canvas/geometry.ts";
import { roomGuides } from "../../canvas/roomGuides.ts";
import { faceAt } from "../../canvas/hitTest.ts";
import type { SnapResult } from "../../canvas/snapping.ts";
import { devicePosition, devicesOnLevel } from "../../devices/geometry.ts";
import { t } from "../../messages/t.ts";
import type { Point } from "../../view/matrix.ts";

type DeviceType = Plan["catalog"]["deviceTypes"][number];
type Face = Plan["wallFaces"][number];

/** How near a face the pointer must be, in mm, for a device to snap onto it (about 30 cm). */
export const FACE_REACH_MM = 300;
/** Offsets along a face move in steps of this many mm (5 cm); Alt turns it off. */
export const OFFSET_STEP_MM = 50;
/** How near, in pixels, the pointer must be to a ceiling snap target to take it. */
export const CEILING_SNAP_RADIUS_PX = 10;

export interface PlacementPointer {
  readonly point: Point;
  /** Pixels per millimetre. */
  readonly scale: number;
  /** Alt is held: whole millimetres, no snaps. */
  readonly alt: boolean;
}

/** What would be placed where: a device on a face, or on the ceiling, as the canvas draws it. */
export interface Ghost {
  readonly mount: "wall" | "exterior-wall" | "ceiling";
  readonly deviceType: string;
  /** Where it is in the plan, in mm. */
  readonly point: Point;
  /** The face and the offset along it, for a wall device. */
  readonly faceId?: string;
  readonly offsetMm?: number;
  readonly heightMm?: number;
  /** The ceiling snap that put it here, for the canvas mark; null when free. */
  readonly snap: SnapResult | null;
  /** Why the engine would refuse it, in the status bar's words; null when it is fine. */
  readonly refusal: string | null;
  /** The Device group it would join (or start), when it snapped to a wall device. */
  readonly group?: GhostGroup;
}

/** The Device group a ghost would join: its members now, and the ghost's slot among them. */
export interface GhostGroup {
  readonly alignment: DeviceGroupAlignment;
  /** The members it joins, in slot order (one device when it starts a group). */
  readonly deviceIds: readonly string[];
  /** The ghost's place in that order. */
  readonly index: number;
}

export interface Placement {
  /** The edit that places it; null when it cannot be placed here. */
  readonly edit: Edit | null;
  readonly ghost: Ghost | null;
  /** Why not (the status-bar hint); null when it can be placed. */
  readonly refusal: string | null;
}

/**
 * The offset along `face` of the pointer (less `behindMm`: a dragged group's grab), in 5 cm steps
 * unless Alt is held, kept on the face.
 */
export function offsetOn(face: Face, point: Point, alt: boolean, behindMm = 0): number {
  const length = faceSpanMm(face);
  const along = distanceAlongFace(face, point) - behindMm;
  const stepped = alt ? Math.round(along) : Math.round(along / OFFSET_STEP_MM) * OFFSET_STEP_MM;
  return Math.max(0, Math.min(length, stepped));
}

/** The furthest offset along a face a device may take, in whole mm. */
export const faceSpanMm = (face: Face): number => Math.floor(faceLength(face));

/** The nearest Wall face within reach and the offset along it. */
export function faceTarget(
  plan: Plan,
  levelId: string,
  { point, alt }: Pick<PlacementPointer, "point" | "alt">,
): { face: Face; offsetMm: number } | null {
  const id = faceAt(plan.wallFaces, levelId, point, FACE_REACH_MM);
  const face = plan.wallFaces.find((f) => f.id === id);
  return face === undefined ? null : { face, offsetMm: offsetOn(face, point, alt) };
}

/**
 * The snapped ceiling position for a pointer in a room: the room centre, the room's ½, ⅓ and ¼
 * guides, or in line with other devices.
 */
export function ceilingTarget(
  plan: Plan,
  levelId: string,
  { point, scale, alt }: PlacementPointer,
  ignoreDeviceId?: string,
): { roomId: string | null; snap: SnapResult } {
  const roomId = roomAt(plan, levelId, point);
  const room = plan.spaces.find((s) => s.id === roomId);
  const others = devicesOnLevel(plan, levelId).flatMap((d) => {
    const at = d.id === ignoreDeviceId ? null : devicePosition(plan, d);
    return at === null ? [] : [at];
  });
  const indoors = room !== undefined && room.kind !== "outdoor" ? room : null;
  const snap = snapCeiling(point, {
    centre: indoors === null ? null : labelPoint(indoors.polygon),
    guides: indoors === null ? [] : roomGuides(indoors.polygon),
    others,
    radiusMm: CEILING_SNAP_RADIUS_PX / scale,
    off: alt,
  });
  return { roomId, snap };
}

/** Whether the project already has its main board: a device of a board type is placed. */
export function hasMainBoard(plan: Plan): boolean {
  const boards = new Set(plan.catalog.deviceTypes.filter((d) => d.kind === "board").map((d) => d.id));
  return plan.devices.some((d) => boards.has(d.type));
}

/** Whether a wall device of this type at this offset would stand in an Opening (height counted). */
export const inOpening = (plan: Plan, faceId: string, offsetMm: number, heightMm: number): boolean =>
  openingAt(plan, faceId, offsetMm, heightMm) !== undefined;

/** The ghost of a wall device of `type` at a spot on a face. */
function wallGhost(
  plan: Plan,
  type: DeviceType,
  mount: "wall" | "exterior-wall",
  spot: WallSpot,
  refusal: string | null,
): Ghost {
  const point = devicePosition(plan, { id: "", type: type.id, spaceId: "", mount, ...spot })!;
  return {
    mount,
    deviceType: type.id,
    point,
    faceId: spot.wallFaceId,
    offsetMm: spot.offsetMm,
    heightMm: spot.heightMm,
    snap: null,
    refusal,
  };
}

/** The status-bar hint for a slot the engine refuses (a type that never groups just places apart). */
const SLOT_REFUSALS: Record<Exclude<GroupSlotRefusal, "not-groupable">, () => string> = {
  "frame-full": () => t("device.refuse.frameFull", { count: FRAME_POSITIONS }),
  "no-room": () => t("device.refuse.noRoom"),
};

/** The hint for a slot the engine refuses, placing or dragging a device into a Device group. */
export const slotRefusal = (reason: Exclude<GroupSlotRefusal, "not-groupable">): string =>
  SLOT_REFUSALS[reason]();

/**
 * Placing a wall device (any but the main board) within about 10 cm of another on the same face
 * (`deviceGroupTarget`): it
 * joins that device's Device group, or starts one with it, in the slot the engine would give it
 * (`deviceGroupSlot`), which the ghost shows. A full frame is refused with a hint. Null when no
 * device is near enough.
 */
function groupPlacement(
  plan: Plan,
  type: DeviceType,
  mount: "wall" | "exterior-wall",
  wallFaceId: string,
  offsetMm: number,
): Placement | null {
  const withId = deviceGroupTarget(plan, { deviceType: type.id, wallFaceId, offsetMm });
  if (withId === null) return null;
  const slot = deviceGroupSlot(plan, { deviceType: type.id }, withId, offsetMm);
  if (!slot.ok) {
    if (slot.reason === "not-groupable") return null;
    const refusal = slotRefusal(slot.reason);
    const heightMm = type.wallHeightMm ?? 0;
    return {
      edit: null,
      ghost: wallGhost(plan, type, mount, { wallFaceId, offsetMm, heightMm }, refusal),
      refusal,
    };
  }
  const group = deviceGroupOf(plan, withId);
  return {
    edit: {
      type: "addDevice",
      deviceType: type.id,
      mount,
      wallFaceId,
      offsetMm: slot.spot.offsetMm,
      groupWith: withId,
    },
    ghost: {
      ...wallGhost(plan, type, mount, slot.spot, null),
      group: { alignment: slot.alignment, deviceIds: group?.deviceIds ?? [withId], index: slot.index },
    },
    refusal: null,
  };
}

/**
 * Where a click with the armed `type` would place a device, and what the engine would say to it.
 * The click decides the mount: near an inner Wall face (about 30 cm) it hangs on that face, near
 * an outer one it is an exterior-wall device, at the catalog's height and in 5 cm steps along it;
 * else inside a room it goes on the ceiling. A type that does not allow the mount the click asks
 * for falls back to the ceiling when the pointer is in a room, else is refused with a hint, as is
 * a click outside the building off an outer face, a second main board, and a spot inside an
 * Opening. Pure.
 */
export function placementAt(
  plan: Plan,
  levelId: string,
  type: DeviceType,
  pointer: PlacementPointer,
): Placement {
  const refused = (refusal: string): Placement => ({ edit: null, ghost: null, refusal });
  if (type.kind === "board" && hasMainBoard(plan)) return refused(t("device.refuse.secondBoard"));
  const target = faceTarget(plan, levelId, pointer);
  let wallRefusal: string | null = null;

  if (target !== null) {
    const { face, offsetMm } = target;
    const mount = outerWallFaceIds(plan, levelId).has(face.id) ? "exterior-wall" : "wall";
    if (!type.mounts.includes(mount)) {
      wallRefusal = t(mount === "wall" ? "device.refuse.noWall" : "device.refuse.noExterior", {
        type: type.name,
      });
    } else if (type.wallHeightMm === undefined) {
      wallRefusal = t("device.refuse.noHeight", { type: type.name });
    } else {
      const grouped = pointer.alt ? null : groupPlacement(plan, type, mount, face.id, offsetMm);
      if (grouped !== null) return grouped;
      // Over a door or window the device goes above its head (or below a window's sill).
      const lifted = heightClearOfOpenings(plan, face.id, offsetMm, type.wallHeightMm);
      const heightMm = lifted ?? type.wallHeightMm;
      const refusal = lifted === null ? t("device.refuse.opening") : null;
      return {
        edit:
          refusal !== null
            ? null
            : { type: "addDevice", deviceType: type.id, mount, wallFaceId: face.id, offsetMm, heightMm },
        ghost: wallGhost(plan, type, mount, { wallFaceId: face.id, offsetMm, heightMm }, refusal),
        refusal,
      };
    }
  }

  const { roomId, snap } = ceilingTarget(plan, levelId, pointer);
  if (roomId === null) return refused(wallRefusal ?? t("device.refuse.outside"));
  if (!type.mounts.includes("ceiling"))
    return refused(wallRefusal ?? t("device.refuse.noCeiling", { type: type.name }));
  return {
    edit: { type: "addDevice", deviceType: type.id, mount: "ceiling", levelId, position: snap.point },
    ghost: { mount: "ceiling", deviceType: type.id, point: snap.point, snap, refusal: null },
    refusal: null,
  };
}
