import { InspectorChoice, InspectorRow, Muted } from "@/components/inspector";
import { t } from "../../messages/t.ts";
import { HINGES, type Hinge, type Swing } from "./state.ts";

/** Hinge (left, right, none) and swing (this face, far face) as two button groups; a type with no hinge has no swing. */
export function HingeSwingControls({
  hinge,
  swing,
  onHinge,
  onSwing,
}: {
  hinge: Hinge;
  swing: Swing;
  onHinge(hinge: Hinge): void;
  onSwing(swing: Swing): void;
}) {
  return (
    <>
      <InspectorChoice
        label={t("opening.hinge")}
        value={hinge}
        options={HINGES.map((h) => ({ value: h, label: t(`opening.hinge.${h}`) }))}
        onChange={onHinge}
      />
      {hinge === "none" ? (
        <InspectorRow label={t("opening.swing")}>
          <Muted>{t("opening.noSwing")}</Muted>
        </InspectorRow>
      ) : (
        <InspectorChoice
          label={t("opening.swing")}
          value={swing}
          options={(["face", "partner"] as const).map((s) => ({ value: s, label: t(`opening.swing.${s}`) }))}
          onChange={onSwing}
        />
      )}
    </>
  );
}
