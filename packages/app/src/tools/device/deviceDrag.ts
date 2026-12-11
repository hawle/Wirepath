import { deviceGroupOf, distanceAlongFace, outerWallFaceIds, type Edit, type Plan } from "@wirepath/engine";
import { deviceAt } from "../../canvas/hitTest.ts";
import type { SnapResult } from "../../canvas/snapping.ts";
import { t } from "../../messages/t.ts";
import { sessionStore } from "../../session/store.ts";
import { cancelEdit, commitEdit, previewEdit } from "../gesture.ts";
import { dragSnap } from "../opening/jambSnap.ts";
import { toolStatus } from "../status.ts";
import type { ToolPointer } from "../types.ts";
import { showDeviceSnap } from "./deviceTool.ts";
import { ceilingTarget, faceTarget, inOpening, offsetOn } from "./placement.ts";

type Device = Plan["devices"][number];

/** How near, in pixels, a click must be to a device's symbol to take it. */
export const DEVICE_RADIUS_PX = 11;
/** A press moves a device only after the pointer has gone this far, in pixels. */
const DRAG_PX = 3;

/**
 * A device being dragged: where the press went down, and whether it has moved far enough to count.
 * `grabMm` is how far along the face from the device the press was: a Device group is pressed
 * anywhere in its drawing, and slides by as far as the pointer goes rather than jumping to it.
 */
interface Drag {
  readonly id: string;
  readonly origin: { x: number; y: number };
  readonly moved: boolean;
  readonly grabMm: number;
}

let drag: Drag | null = null;

const session = () => sessionStore.getState();
const status = () => toolStatus.getState();
/** The Plan a drag began from: the previewed Plan already has the device moved. */
const basePlan = (): Plan | null => session().history?.gestureBase ?? session().plan;

/**
 * The edit a drag makes with the pointer at `pointer`, the hint if it would be refused, and the
 * snap it took. A wall device slides along its face (5 cm steps), and onto another face when the
 * pointer is near one of the same kind (inner for a wall device); a ceiling device follows the
 * pointer, snapping to the room centre, the room's ½, ⅓ and ¼ guides and in line with other
 * devices, and may leave the rooms (a Warning then). Alt turns the snaps off. A wall device
 * stands `grabMm` before the pointer along the face (see `Drag`).
 */
export function deviceDragEdit(
  plan: Plan,
  levelId: string,
  device: Device,
  pointer: ToolPointer,
  grabMm = 0,
): { edit: Edit | null; refusal: string | null; snap: SnapResult | null } {
  const alt = pointer.alt;
  if (device.mount === "ceiling") {
    const { snap } = ceilingTarget(plan, levelId, pointer, device.id);
    return {
      edit: { type: "updateDevice", deviceId: device.id, changes: { position: snap.point } },
      refusal: null,
      snap,
    };
  }
  const current = plan.wallFaces.find((f) => f.id === device.wallFaceId);
  if (current === undefined) return { edit: null, refusal: null, snap: null };
  const outer = outerWallFaceIds(plan, levelId);
  const target = faceTarget(plan, levelId, { point: pointer.point, alt });
  const sameKind = target !== null && outer.has(target.face.id) === (device.mount === "exterior-wall");
  const face = sameKind ? target.face : current;
  const offsetMm = offsetOn(face, pointer.point, alt, grabMm);
  if (inOpening(plan, face.id, offsetMm, device.heightMm)) {
    return { edit: null, refusal: t("device.refuse.opening"), snap: null };
  }
  const changes = face.id === current.id ? { offsetMm } : { wallFaceId: face.id, offsetMm };
  return { edit: { type: "updateDevice", deviceId: device.id, changes }, refusal: null, snap: null };
}

/**
 * A press on a device's symbol (Floor mode): selects it (a Device group whole) and starts a drag
 * that becomes a move once the pointer has gone a few pixels; moving a group member moves the
 * whole group (the engine's `updateDevice`). With Shift it adds a device of the same type to the
 * selection instead. Returns whether a device was under the pointer.
 */
export function startDeviceDrag(plan: Plan, levelId: string, pointer: ToolPointer): boolean {
  const id = deviceAt(plan, levelId, pointer.point, DEVICE_RADIUS_PX / pointer.scale);
  if (id === null) return false;
  const selected = session().selection;
  if (pointer.shift === true && selected.length > 0 && selected.every((i) => i.kind === "device")) {
    // Shift adds a device of the same catalog type only (the inspector edits them together).
    const type = plan.devices.find((d) => d.id === id)?.type;
    const sameType = selected.every((i) => plan.devices.find((d) => d.id === i.id)?.type === type);
    if (sameType && !selected.some((i) => i.id === id))
      session().select([...selected, { kind: "device", id }]);
    return true;
  }
  // A device of a Device group selects the whole group (the session adds the other members).
  const memberIds = deviceGroupOf(plan, id)?.deviceIds ?? [id];
  const alreadySelected =
    selected.length === memberIds.length && selected.every((i) => memberIds.includes(i.id));
  if (!alreadySelected) session().select([{ kind: "device", id }]);
  drag = { id, origin: pointer.point, moved: false, grabMm: grabOf(plan, id, pointer.point) };
  return true;
}

/** How far along its face from a grouped wall device a press at `point` was; 0 for a lone device. */
function grabOf(plan: Plan, id: string, point: ToolPointer["point"]): number {
  const device = plan.devices.find((d) => d.id === id);
  if (device === undefined || device.mount === "ceiling" || deviceGroupOf(plan, id) === undefined) return 0;
  const face = plan.wallFaces.find((f) => f.id === device.wallFaceId);
  return face === undefined ? 0 : distanceAlongFace(face, point) - device.offsetMm;
}

/** Move the dragged device, previewed from the engine. False when no device is being dragged. */
export function moveDeviceDrag(pointer: ToolPointer): boolean {
  if (drag === null) return false;
  if (!drag.moved) {
    const { origin } = drag;
    if (Math.hypot(pointer.point.x - origin.x, pointer.point.y - origin.y) * pointer.scale <= DRAG_PX)
      return true;
    drag = { ...drag, moved: true };
  }
  const plan = basePlan();
  const levelId = session().activeLevelId;
  const device = plan?.devices.find((d) => d.id === drag!.id);
  if (plan === null || levelId === null || device === undefined) return true;
  const { edit, refusal, snap } = deviceDragEdit(plan, levelId, device, pointer, drag.grabMm);
  dragSnap.setState({ snap });
  showDeviceSnap(snap, pointer.alt);
  const engineRefusal = previewEdit(session(), edit);
  status().setRefusal(refusal ?? engineRefusal);
  return true;
}

/** The button went up: commit a move as one undo step. True when a device press ended here. */
export function endDeviceDrag(pointer: ToolPointer): boolean {
  const d = drag;
  drag = null;
  dragSnap.setState({ snap: null });
  if (d === null) return false;
  if (!d.moved) return true;
  const plan = basePlan();
  const levelId = session().activeLevelId;
  const device = plan?.devices.find((x) => x.id === d.id);
  if (plan === null || levelId === null || device === undefined) {
    cancelEdit(session());
    return true;
  }
  const { edit, refusal } = deviceDragEdit(plan, levelId, device, pointer, d.grabMm);
  if (edit === null) {
    cancelEdit(session());
    status().setRefusal(refusal);
    return true;
  }
  status().setRefusal(commitEdit(session(), edit));
  return true;
}

/** Esc (or a tool or Level change) during a drag: back to where it began. True when one was moving. */
export function cancelDeviceDrag(): boolean {
  const d = drag;
  drag = null;
  dragSnap.setState({ snap: null });
  if (d?.moved !== true) return false;
  cancelEdit(session());
  return true;
}
