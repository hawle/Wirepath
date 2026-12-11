import { useStore } from "zustand";
import { pointAlongFace, type Plan } from "@wirepath/engine";
import { Label } from "../../canvas/marks.tsx";
import { SnapGuides } from "../../canvas/SnapGuides.tsx";
import { DeviceGlyph, GroupGlyph } from "../../devices/DevicesLayer.tsx";
import { devicePose } from "../../devices/geometry.ts";
import { groupDrawing } from "../../devices/groupDrawing.ts";
import type { Ghost } from "./placement.ts";
import { useSession } from "../../session/store.ts";
import { formatLength } from "../../units/length.ts";
import { committedPlan } from "../../warnings/useWarnings.ts";
import { deviceDraft } from "./state.ts";

/**
 * What the Device tool draws over the plan: the device that would be placed (amber when it would
 * be refused), the snap that put it there, and for a wall device the distances from it to both
 * ends of its face.
 */
export function DeviceOverlay({ scale }: { scale: number }) {
  const ghost = useStore(deviceDraft, (s) => s.ghost);
  const plan = useSession(committedPlan);
  if (ghost === null || plan === null) return null;
  const type = plan.catalog.deviceTypes.find((d) => d.id === ghost.deviceType);
  if (type === undefined) return null;
  const face = ghost.faceId === undefined ? undefined : plan.wallFaces.find((f) => f.id === ghost.faceId);
  const device =
    ghost.mount === "ceiling" || face === undefined
      ? ({ id: "", type: type.id, spaceId: "", mount: "ceiling", position: ghost.point } as const)
      : ({
          id: "",
          type: type.id,
          spaceId: "",
          mount: ghost.mount,
          wallFaceId: face.id,
          offsetMm: ghost.offsetMm!,
          heightMm: ghost.heightMm ?? 0,
        } as const);
  const pose = devicePose(plan, device);
  if (pose === null) return null;
  const tone = ghost.refusal === null ? "draft" : "refused";
  const unit = plan.preferences.lengthUnit;

  const length = face === undefined ? 0 : Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);
  const labels =
    face === undefined || ghost.offsetMm === undefined
      ? []
      : [
          { span: { fromMm: 0, toMm: ghost.offsetMm }, text: ghost.offsetMm },
          { span: { fromMm: ghost.offsetMm, toMm: length }, text: Math.round(length - ghost.offsetMm) },
        ].filter(({ span }) => span.toMm - span.fromMm >= 1);

  const joined = device.mount === "ceiling" ? null : joinedDrawing(plan, ghost, device);

  return (
    <g data-tool-overlay="device">
      {face !== undefined &&
        labels.map(({ span, text }, i) => (
          <Label
            key={i}
            at={labelAt(face, span, pose.angleDeg, scale)}
            text={formatLength(text, unit)}
            scale={scale}
            tone={tone === "draft" ? "draft" : "warn"}
          />
        ))}
      <SnapGuides snap={ghost.snap} scale={scale} />
      {joined === null ? (
        <DeviceGlyph type={type} at={pose.at} angleDeg={pose.angleDeg} scale={scale} tone={tone} />
      ) : (
        <GroupGlyph drawing={joined} scale={scale} tone={tone} unit={unit} showHeights />
      )}
    </g>
  );
}

/**
 * The Device group the ghost would make, drawn whole (the plan leaves those members to the
 * overlay meanwhile): its members with the ghost in its slot. Null when it joins none.
 */
function joinedDrawing(
  plan: Plan,
  ghost: Ghost,
  device: Extract<Plan["devices"][number], { mount: "wall" | "exterior-wall" }>,
) {
  if (ghost.group === undefined) return null;
  const members = ghost.group.deviceIds.flatMap((id) => {
    const member = plan.devices.find((d) => d.id === id);
    return member === undefined || member.mount === "ceiling" ? [] : [member];
  });
  members.splice(ghost.group.index, 0, device);
  return groupDrawing(plan, members, ghost.group.arrangement);
}

/** The middle of a stretch of a face, a little out from it on the side the device faces. */
function labelAt(
  face: Parameters<typeof pointAlongFace>[0],
  span: { fromMm: number; toMm: number },
  angleDeg: number,
  scale: number,
) {
  const mid = pointAlongFace(face, (span.fromMm + span.toMm) / 2);
  const radians = (angleDeg * Math.PI) / 180;
  const reach = 22 / scale;
  return { x: mid.x + Math.sin(radians) * reach, y: mid.y - Math.cos(radians) * reach };
}
