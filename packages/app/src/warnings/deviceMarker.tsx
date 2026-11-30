import { devicePose } from "../devices/geometry.ts";
import { RING_RADIUS_PX, wallCentrePx } from "../devices/symbols.tsx";
import symbols from "../devices/devices.module.css";
import type { WarningUi } from "./types.ts";

/**
 * The marker of a device Warning (outside any room, inside an Opening): an amber ring round the
 * device's symbol. Only the devices the Warning names get one (the Opening of "inside an Opening"
 * has its own marker rule, not this one).
 */
export const deviceMarker: NonNullable<WarningUi["marker"]> = (entry, { plan, scale }) =>
  entry.warning.objectIds.flatMap((id) => {
    const device = plan.devices.find((d) => d.id === id);
    const pose = device === undefined ? null : devicePose(plan, device);
    if (device === undefined || pose === null) return [];
    // A wall symbol stands out from its face; its middle is a little way along its facing.
    const radians = (pose.angleDeg * Math.PI) / 180;
    const reach = device.mount === "ceiling" ? 0 : wallCentrePx / scale;
    return [
      <circle
        key={id}
        data-warning-device={id}
        className={symbols.ring}
        cx={pose.at.x + Math.sin(radians) * reach}
        cy={pose.at.y - Math.cos(radians) * reach}
        r={RING_RADIUS_PX / scale}
      />,
    ];
  });
