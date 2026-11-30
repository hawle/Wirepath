import type { Plan } from "@wirepath/engine";
import { useStore } from "zustand";
import { SnapGuides } from "../../canvas/SnapGuides.tsx";
import { OpeningGlyph } from "../../canvas/OpeningGlyph.tsx";
import { openingShape } from "../../canvas/openingShape.ts";
import { besideStretch, Label } from "../../canvas/marks.tsx";
import { useSession } from "../../session/store.ts";
import { formatLength } from "../../units/length.ts";
import { committedPlan } from "../../warnings/useWarnings.ts";
import { armedType, effectiveHingeSwing, openingDraft, openingOptions } from "./state.ts";

type Opening = Plan["openings"][number];

/**
 * What the Opening tool draws over the plan: the Opening that would be placed (amber when the
 * engine would refuse it) and the distances from its jambs to both ends of the face, with its width.
 */
export function OpeningOverlay({ scale }: { scale: number }) {
  const ghost = useStore(openingDraft, (s) => s.ghost);
  const options = useStore(openingOptions);
  const plan = useSession(committedPlan);
  if (ghost === null || plan === null) return null;
  const face = plan.wallFaces.find((f) => f.id === ghost.faceId);
  const type = armedType(plan, options.typeId);
  if (face === undefined || type === undefined) return null;

  const { hinge, swing } = effectiveHingeSwing(type, options);
  const base = {
    id: "opening-draft",
    wallFaceId: face.id,
    type: type.id,
    kind: type.kind,
    offsetMm: ghost.offsetMm,
    widthMm: ghost.widthMm,
    heightMm: type.heightMm,
    sillMm: type.sillMm,
  };
  const opening: Opening = hinge === "none" ? { ...base, hinge } : { ...base, hinge, swing };
  const shape = openingShape(plan, opening);
  if (shape === null) return null;

  const unit = plan.preferences.lengthUnit;
  const length = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);
  const end = ghost.offsetMm + ghost.widthMm;
  const labels = [
    { span: { fromMm: 0, toMm: ghost.offsetMm }, text: ghost.offsetMm, side: 22 },
    { span: { fromMm: end, toMm: length }, text: Math.round(length - end), side: 22 },
    { span: { fromMm: ghost.offsetMm, toMm: end }, text: ghost.widthMm, side: -22 },
  ].filter(({ span }) => span.toMm - span.fromMm >= 1);
  return (
    <g data-tool-overlay="opening">
      <OpeningGlyph
        shape={shape}
        window={opening.kind === "window"}
        tone={ghost.refusal === null ? "draft" : "refused"}
      />
      <SnapGuides snap={ghost.snap} scale={scale} />
      {labels.map(({ span, text, side }, i) => (
        <Label
          key={i}
          at={besideStretch(face, span, side, scale)}
          text={formatLength(text, unit)}
          scale={scale}
          tone={ghost.refusal === null ? "draft" : "warn"}
        />
      ))}
    </g>
  );
}
