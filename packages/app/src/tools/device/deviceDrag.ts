import {
  applyEdit,
  deviceGroupOf,
  deviceGroupSlot,
  deviceGroupTarget,
  distanceAlongFace,
  groupMembers,
  heightClearOfOpenings,
  outerWallFaceIds,
  type Edit,
  type Plan,
  type WallDevice,
} from "@wirepath/engine";
import { deviceAt } from "../../canvas/hitTest.ts";
import type { SnapResult } from "../../canvas/snapping.ts";
import { memberAt, shownGroupDrawing } from "../../devices/groupDrawing.ts";
import { selectsExactly } from "../../devices/groupSelection.ts";
import { memberEditor } from "../../devices/memberEditor.ts";
import { t } from "../../messages/t.ts";
import type { SelectionItem } from "../../session/selection.ts";
import { sessionStore } from "../../session/store.ts";
import { cancelEdit, commitEdit, previewEdit } from "../gesture.ts";
import { dragSnap } from "../opening/jambSnap.ts";
import { toolStatus } from "../status.ts";
import type { ToolPointer } from "../types.ts";
import { showDeviceSnap } from "./deviceTool.ts";
import { ceilingTarget, faceSpanMm, faceTarget, inOpening, offsetOn, slotRefusal } from "./placement.ts";

type Device = Plan["devices"][number];

/** How near, in pixels, a click must be to a device's symbol to take it. */
export const DEVICE_RADIUS_PX = 11;
/** A press moves a device only after the pointer has gone this far, in pixels. */
const DRAG_PX = 3;

/**
 * A device being dragged: where the press went down, and whether it has moved far enough to count.
 * `id` is the device pressed (a Device group's first member: moving it moves the group), and
 * `memberId` the member under the press, which Alt pulls out of its group (`id` for a lone device).
 * `grabMm` is how far along the face from `id` the press was: a group is pressed anywhere in its
 * drawing, and slides by as far as the pointer goes rather than jumping to it.
 */
interface Drag {
  readonly id: string;
  readonly memberId: string;
  readonly origin: { x: number; y: number };
  readonly moved: boolean;
  readonly grabMm: number;
}

/** What a drag does with the pointer where it is: the edit, the hint if refused, the snap it took. */
interface DragEdit {
  readonly edit: Edit | null;
  readonly refusal: string | null;
  readonly snap: SnapResult | null;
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
 *
 * A Device group member moves its whole group, which stops at the face's ends like a lone device
 * and is refused when any member would stand in an Opening, or on a face shorter than the group. A plain wall device dropped within
 * about 10 cm of another on the face joins its group, or starts one, in the slot placing it there
 * would give (`joinDeviceGroup`), refused with the placing hint when there is none; Alt drops it
 * apart.
 */
export function deviceDragEdit(
  plan: Plan,
  levelId: string,
  device: Device,
  pointer: ToolPointer,
  grabMm = 0,
): DragEdit {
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
  const group = deviceGroupOf(plan, device.id);
  // Every member keeps its distance along the face from the dragged one.
  const members = group === undefined ? [device] : groupMembers(plan, group);
  const along = members.map((m) => m.offsetMm - device.offsetMm);
  const lowest = -Math.min(...along);
  const highest = faceSpanMm(face) - Math.max(...along);
  if (lowest > highest) return { edit: null, refusal: t("device.refuse.groupTooLong"), snap: null };
  const offsetMm = Math.max(lowest, Math.min(highest, offsetOn(face, pointer.point, alt, grabMm)));
  if (group === undefined && !alt) {
    const joined = joinEdit(plan, device, face.id, offsetMm);
    if (joined !== null) return joined;
  }
  // A plain device dragged over a door or window rises above its head (or drops below a window's
  // sill) while it is there; the drag starts from the device's own height, so it comes back down off it.
  const heightMm =
    group === undefined ? heightClearOfOpenings(plan, face.id, offsetMm, device.heightMm) : device.heightMm;
  if (
    heightMm === null ||
    (group !== undefined &&
      members.some((m, i) => inOpening(plan, face.id, offsetMm + along[i]!, m.heightMm)))
  ) {
    return { edit: null, refusal: t("device.refuse.opening"), snap: null };
  }
  const lift = heightMm === device.heightMm ? {} : { heightMm };
  const changes = face.id === current.id ? { offsetMm, ...lift } : { wallFaceId: face.id, offsetMm, ...lift };
  return { edit: { type: "updateDevice", deviceId: device.id, changes }, refusal: null, snap: null };
}

/**
 * A plain wall device dropped `offsetMm` along a face: joining the device it lands by
 * (`deviceGroupTarget`, never itself), or why it cannot; null when it lands by none.
 */
function joinEdit(plan: Plan, device: WallDevice, wallFaceId: string, offsetMm: number): DragEdit | null {
  const moving = { deviceType: device.type, gangs: device.gangs, deviceId: device.id };
  const withDeviceId = deviceGroupTarget(plan, { ...moving, wallFaceId, offsetMm });
  if (withDeviceId === null) return null;
  const slot = deviceGroupSlot(plan, moving, withDeviceId, offsetMm);
  if (!slot.ok) {
    if (slot.reason === "not-groupable") return null;
    return { edit: null, refusal: slotRefusal(slot.reason), snap: null };
  }
  return {
    edit: { type: "joinDeviceGroup", deviceId: device.id, withDeviceId, offsetMm },
    refusal: null,
    snap: null,
  };
}

/**
 * What a drag does (`deviceDragEdit`), and the device it drags. With Alt held on a group member,
 * that member leaves its group (`leaveDeviceGroup`) and moves alone, as a plain device dropped
 * apart; otherwise the pressed device moves, a group member with its whole group.
 */
function gestureEdit(
  plan: Plan,
  levelId: string,
  d: Drag,
  pointer: ToolPointer,
): DragEdit & { deviceId: string } {
  if (pointer.alt && deviceGroupOf(plan, d.memberId) !== undefined) {
    const leave: Edit = { type: "leaveDeviceGroup", deviceId: d.memberId };
    const apart = applyEdit(plan, leave);
    const member = apart.devices.find((x) => x.id === d.memberId)!;
    const moved = deviceDragEdit(apart, levelId, member, pointer);
    const edit: Edit | null = moved.edit === null ? null : { type: "batch", edits: [leave, moved.edit] };
    return { ...moved, edit, deviceId: d.memberId };
  }
  const device = plan.devices.find((x) => x.id === d.id);
  if (device === undefined) return { edit: null, refusal: null, snap: null, deviceId: d.id };
  return { ...deviceDragEdit(plan, levelId, device, pointer, d.grabMm), deviceId: d.id };
}

/** The device whose symbol is under the pointer, Device groups drawn as the selection shows them (`deviceAt`). */
const pressed = (plan: Plan, levelId: string, pointer: ToolPointer, selection: readonly SelectionItem[]) =>
  deviceAt(plan, levelId, pointer.point, DEVICE_RADIUS_PX / pointer.scale, selection);

/** Whether a Device group's drawing is under the pointer: a press there takes a member (with Alt, out of it). */
export function groupUnder(plan: Plan, levelId: string, pointer: ToolPointer): boolean {
  const id = pressed(plan, levelId, pointer, session().selection);
  return id !== null && deviceGroupOf(plan, id) !== undefined;
}

/**
 * A press on a device's symbol (Floor mode): selects it (a Device group whole) and starts a drag
 * that becomes a move once the pointer has gone a few pixels; moving a group member moves the
 * whole group (the engine's `updateDevice`), and with Alt only the member pressed. A press on a
 * member's icon of the selected group (drawn expanded) also opens that member's own editor in the
 * Inspector (`memberEditor`), as its Edit button does; the group stays selected. With Shift it
 * adds a device of the same type to the selection instead. Returns whether a device was under the
 * pointer.
 */
export function startDeviceDrag(plan: Plan, levelId: string, pointer: ToolPointer): boolean {
  const selected = session().selection;
  const id = pressed(plan, levelId, pointer, selected);
  if (id === null) return false;
  if (pointer.shift === true && selected.length > 0 && selected.every((i) => i.kind === "device")) {
    // Shift adds a device of the same catalog type only (the inspector edits them together).
    const type = plan.devices.find((d) => d.id === id)?.type;
    const sameType = selected.every((i) => plan.devices.find((d) => d.id === i.id)?.type === type);
    if (sameType && !selected.some((i) => i.id === id))
      session().select([...selected, { kind: "device", id }]);
    return true;
  }
  // The member under the press, in the group's drawing as it was when pressed.
  const memberId = memberUnder(plan, id, pointer, selected);
  const group = deviceGroupOf(plan, id);
  // A device of a Device group selects the whole group (the session adds the other members); a
  // member of the group already selected opens its own editor.
  if (!selectsExactly(selected, group?.deviceIds ?? [id])) session().select([{ kind: "device", id }]);
  else if (group !== undefined) memberEditor.getState().open({ groupId: group.id, deviceId: memberId });
  drag = {
    id,
    memberId,
    origin: pointer.point,
    moved: false,
    grabMm: grabOf(plan, id, pointer.point),
  };
  return true;
}

/** The device under the pointer: a Device group's member under it (`memberAt`); null for none. */
export function deviceUnder(plan: Plan, levelId: string, pointer: ToolPointer): string | null {
  const selection = session().selection;
  const id = pressed(plan, levelId, pointer, selection);
  return id === null ? null : memberUnder(plan, id, pointer, selection);
}

/** How far along its face from a grouped wall device a press at `point` was; 0 for a lone device. */
function grabOf(plan: Plan, id: string, point: ToolPointer["point"]): number {
  const device = plan.devices.find((d) => d.id === id);
  if (device === undefined || device.mount === "ceiling" || deviceGroupOf(plan, id) === undefined) return 0;
  const face = plan.wallFaces.find((f) => f.id === device.wallFaceId);
  return face === undefined ? 0 : distanceAlongFace(face, point) - device.offsetMm;
}

/**
 * The member of `id`'s Device group under the press (`memberAt`), in its drawing as `selection`
 * shows it; `id` itself for a lone device.
 */
function memberUnder(
  plan: Plan,
  id: string,
  pointer: ToolPointer,
  selection: readonly SelectionItem[],
): string {
  const group = deviceGroupOf(plan, id);
  if (group === undefined) return id;
  const members = groupMembers(plan, group);
  const drawing = shownGroupDrawing(plan, group, members, selection);
  return drawing === null ? id : memberAt(plan, drawing, members, pointer.point, pointer.scale).id;
}

/**
 * Select the dragged device as the Plan on screen has it: with its whole Device group when it is
 * in one (joined), alone when it left one. Leaves a selection that already is that alone.
 */
function selectDragged(id: string) {
  const plan = session().plan;
  if (plan === null) return;
  if (!selectsExactly(session().selection, deviceGroupOf(plan, id)?.deviceIds ?? [id]))
    session().select([{ kind: "device", id }]);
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
  if (plan === null || levelId === null) return true;
  const { edit, refusal, snap, deviceId } = gestureEdit(plan, levelId, drag, pointer);
  dragSnap.setState({ snap });
  showDeviceSnap(snap, pointer.alt);
  const engineRefusal = previewEdit(session(), edit);
  status().setRefusal(refusal ?? engineRefusal);
  selectDragged(deviceId);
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
  if (plan === null || levelId === null) {
    cancelEdit(session());
    return true;
  }
  const { edit, refusal, deviceId } = gestureEdit(plan, levelId, d, pointer);
  if (edit === null) {
    cancelEdit(session());
    status().setRefusal(refusal);
  } else {
    status().setRefusal(commitEdit(session(), edit));
  }
  selectDragged(deviceId);
  return true;
}

/** Esc (or a tool or Level change) during a drag: back to where it began. True when one was moving. */
export function cancelDeviceDrag(): boolean {
  const d = drag;
  drag = null;
  dragSnap.setState({ snap: null });
  if (d?.moved !== true) return false;
  cancelEdit(session());
  selectDragged(d.id);
  return true;
}
