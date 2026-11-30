import { describeSnap } from "../../canvas/snapLabel.ts";
import type { SnapResult } from "../../canvas/snapping.ts";
import { sessionStore } from "../../session/store.ts";
import { toolStatus } from "../status.ts";
import type { CanvasTool, ToolPointer } from "../types.ts";
import { DeviceOverlay } from "./DeviceOverlay.tsx";
import { placementAt, type Placement } from "./placement.ts";
import { armedDeviceType, deviceDraft, deviceOptions, EMPTY_DEVICE_DRAFT } from "./state.ts";

const session = () => sessionStore.getState();
const status = () => toolStatus.getState();

const FREE: SnapResult = { point: { x: 0, y: 0 }, kind: null, also: null, angle: null, guides: [] };

/** Name the snap in the status bar ("Room centre", "Snapping off"), or clear it. */
export function showDeviceSnap(snap: SnapResult | null, alt: boolean) {
  status().setSnap(describeSnap(snap ?? FREE, alt));
}

/** Where the armed type would go under the pointer, or null when there is no Plan, Level or type. */
function placementUnder(pointer: ToolPointer): Placement | null {
  const { plan, activeLevelId } = session();
  if (plan === null || activeLevelId === null) return null;
  const type = armedDeviceType(plan, deviceOptions.getState().typeId);
  if (type === undefined) return null;
  return placementAt(plan, activeLevelId, type, pointer);
}

/** Show what is under the pointer: the ghost, the hint when it would be refused, the snap. */
function refresh(pointer: ToolPointer) {
  const placement = placementUnder(pointer);
  if (placement === null) return;
  deviceDraft.setState({ ghost: placement.ghost });
  status().setRefusal(placement.refusal);
  showDeviceSnap(placement.ghost?.snap ?? null, pointer.alt);
}

/** The main board is placed once: its chip greys out, so arm the first other type instead. */
function leaveBoardType() {
  const { plan } = session();
  if (plan === null) return;
  const armed = armedDeviceType(plan, deviceOptions.getState().typeId);
  if (armed?.kind !== "board") return;
  const other = plan.catalog.deviceTypes.find((d) => d.kind !== "board");
  if (other !== undefined) deviceOptions.getState().setType(other.id);
}

/**
 * The Device tool: the armed catalog type (picked in the inspector) goes where the click is. The
 * click decides the mount: near an inner Wall face (about 30 cm) it hangs on that face at the
 * catalog's height, with the distance to both face ends shown; inside a room it goes on the
 * ceiling, snapping to the room centre and in line with other devices; near an outer face it is an
 * exterior-wall device, in the Level's Outdoor area. A mount the type does not
 * allow, a spot inside an Opening, a second main board, or a click outside the building off an
 * outer face is refused with a hint in the status bar and changes nothing.
 * Each click is one undo step; the type stays armed.
 */
export const deviceTool: CanvasTool = {
  pointerMove: refresh,
  pointerDown(pointer) {
    const placement = placementUnder(pointer);
    if (placement === null) return;
    if (placement.edit === null) {
      status().setRefusal(placement.refusal);
      return;
    }
    const refusal = session().applyEdit(placement.edit);
    if (refusal === null) leaveBoardType();
    // Nothing under the pointer until it moves: it is over the new device.
    deviceDraft.setState(EMPTY_DEVICE_DRAFT);
    status().clear();
    status().setRefusal(refusal);
  },
  reset() {
    deviceDraft.setState(EMPTY_DEVICE_DRAFT);
    status().clear();
  },
  cursor: "crosshair",
  Overlay: DeviceOverlay,
};
