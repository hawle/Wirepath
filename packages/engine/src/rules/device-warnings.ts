import type { Warning } from "../derived.ts";
import { openingAt } from "../openings.ts";
import type { Plan } from "../schema.ts";

/**
 * A device whose derived Space is its Level's Outdoor area although it is not an exterior-wall
 * device: a ceiling device outside every room, or a wall device on a face with no room beside it.
 * Raised once per device.
 */
export function deviceOutsideRoom(plan: Plan): Warning[] {
  const outdoor = new Set(plan.spaces.filter((s) => s.kind === "outdoor").map((s) => s.id));
  return plan.devices.flatMap((device): Warning[] => {
    if (device.mount === "exterior-wall" || !outdoor.has(device.spaceId)) return [];
    return [
      {
        ruleId: "device-outside-room",
        severity: "warning",
        objectIds: [device.id],
        message: "Device outside any room",
      },
    ];
  });
}

/**
 * A wall device that stands inside an Opening (an Opening was placed or moved over it): inside its
 * jambs along the face and between its sill and head. Placing a device there is refused; this
 * catches the Openings that come later. Its objects are the device, then the Opening.
 */
export function deviceInOpening(plan: Plan): Warning[] {
  return plan.devices.flatMap((device): Warning[] => {
    if (device.mount === "ceiling") return [];
    const opening = openingAt(plan, device.wallFaceId, device.offsetMm, device.heightMm);
    if (opening === undefined) return [];
    return [
      {
        ruleId: "device-in-opening",
        severity: "warning",
        objectIds: [device.id, opening.id],
        message: "Device inside an Opening",
      },
    ];
  });
}
