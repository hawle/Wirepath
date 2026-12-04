import type { Plan } from "@wirepath/engine";
import { InspectorError, InspectorPanel, InspectorRow, Muted } from "@/components/inspector";
import { parseDegrees } from "../../attic/RoofSection.tsx";
import { t } from "../../messages/t.ts";
import { useSession } from "../../session/store.ts";
import { LengthInput } from "../../ui/LengthInput.tsx";
import { TextInput } from "../../ui/TextInput.tsx";
import { formatLength } from "../../units/length.ts";
import { useSizeEdit } from "./useSizeEdit.ts";

type WallFace = Plan["wallFaces"][number];

/** The face's direction in degrees, 0 to under 360, counter-clockwise on screen from the plan's x axis. */
export function faceDirection(face: WallFace): number {
  const degrees = (Math.atan2(-(face.b.y - face.a.y), face.b.x - face.a.x) * 180) / Math.PI;
  const tenths = Math.round(((degrees + 360) % 360) * 10) / 10;
  return tenths === 360 ? 0 : tenths;
}

/**
 * The selected Wall face: its length and direction, and the Walls it is in, each paired Wall with
 * its thickness. Typing a length or direction moves the face's end b (joined faces follow); typing
 * a thickness keeps this face where it is and puts the partner face parallel at that distance.
 * Each is one undo step.
 */
export function FaceSection() {
  const plan = useSession((s) => s.plan);
  const id = useSession((s) => s.selection[0]?.id);
  const { run, error, setError } = useSizeEdit();
  const face = plan?.wallFaces.find((f) => f.id === id);
  if (plan === null || face === undefined) return null;
  const unit = plan.preferences.lengthUnit;
  const length = Math.round(Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y));
  const walls = plan.walls.filter((w) => w.faceIds.includes(face.id));
  const direction = `${faceDirection(face)}°`;

  return (
    <InspectorPanel
      aria-labelledby="face-section-title"
      title={<span id="face-section-title">{t("selection.face")}</span>}
      action={<Muted>{face.id}</Muted>}
    >
      <InspectorRow label={t("selection.length")} htmlFor="face-length">
        <LengthInput
          id="face-length"
          label={t("selection.length")}
          valueMm={length}
          unit={unit}
          validate={(mm) => mm > 0}
          onCommit={(lengthMm) => run({ type: "setFaceLength", faceId: face.id, lengthMm })}
        />
      </InspectorRow>
      <InspectorRow label={t("selection.direction")} htmlFor="face-direction">
        <TextInput
          id="face-direction"
          label={t("selection.direction")}
          value={direction}
          onCommit={(text) => {
            const angleDeg = parseDegrees(text);
            if (angleDeg === null) setError(t("selection.notADirection", { value: text }));
            else run({ type: "setFaceDirection", faceId: face.id, angleDeg });
          }}
        />
      </InspectorRow>
      {walls.map((w) => {
        if (w.faceIds.length === 2) {
          const partner = w.faceIds.find((f) => f !== face.id)!;
          const label = t("selection.wallWith", { face: partner });
          return (
            <InspectorRow key={w.id} label={label} htmlFor={`face-wall-${w.id}`}>
              <LengthInput
                id={`face-wall-${w.id}`}
                label={label}
                valueMm={w.thicknessMm}
                unit={unit}
                validate={(mm) => mm > 0}
                onCommit={(thicknessMm) =>
                  run({ type: "setWallThickness", wallId: w.id, keepFaceId: face.id, thicknessMm })
                }
              />
            </InspectorRow>
          );
        }
        return (
          <p key={w.id} className="m-0 text-muted-foreground">
            {t("selection.unpaired", { length: formatLength(w.spans[0].toMm - w.spans[0].fromMm, unit) })}
          </p>
        );
      })}
      {error !== null && <InspectorError>{error}</InspectorError>}
      <p className="m-0 text-muted-foreground">{t("selection.sizesNote")}</p>
    </InspectorPanel>
  );
}
