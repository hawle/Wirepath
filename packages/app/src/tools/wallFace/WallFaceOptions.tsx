import { useStore } from "zustand";
import { Separator } from "@/components/ui/separator";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { t } from "../../messages/t.ts";
import { useSession } from "../../session/store.ts";
import { formatLength } from "../../units/length.ts";
import { wallFaceDraft } from "./draft.ts";
import { useWallFaceOptions, wallFaceOptions, type WallFaceMode } from "./mode.ts";
import { choosePreset } from "./pairMode.ts";
import { PRESETS_CM } from "./partner.ts";

const MODES: readonly { mode: WallFaceMode; label: "wallFace.pair" | "wallFace.single" }[] = [
  { mode: "pair", label: "wallFace.pair" },
  { mode: "single", label: "wallFace.single" },
];

/**
 * The Wall face tool's options bar: the mode (wall pair or single face) and, in wall-pair mode,
 * the partner presets. Choosing a preset while the partner is being set places it at once.
 */
export function WallFaceOptions() {
  const mode = useWallFaceOptions((s) => s.mode);
  const chosen = useWallFaceOptions((s) => s.preset);
  const partner = useStore(wallFaceDraft, (s) => s.partner);
  const unit = useSession((s) => s.plan?.preferences.lengthUnit ?? "mm");

  return (
    <>
      <ToggleGroup
        aria-label={t("wallFace.mode")}
        value={[mode]}
        onValueChange={(value) => {
          const next = MODES.find((m) => m.mode === (value[0] ?? mode));
          if (next !== undefined) wallFaceOptions.getState().setMode(next.mode);
        }}
        spacing={1}
      >
        {MODES.map((m) => (
          <ToggleGroupItem
            key={m.mode}
            value={m.mode}
            className="text-muted-foreground aria-pressed:text-foreground"
          >
            {t(m.label)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {mode === "pair" && (
        <>
          <Separator orientation="vertical" className="h-4" />
          <div className="inline-flex items-center gap-1" role="group" aria-label={t("wallFace.presets")}>
            <span className="px-1 whitespace-nowrap">{t("wallFace.partnerAt")}</span>
            {PRESETS_CM.map((cm) => (
              <Toggle
                key={cm}
                pressed={partner === null ? chosen === cm : partner.offsetMm === cm * 10}
                onPressedChange={() => choosePreset(cm)}
                className="tabular-nums text-muted-foreground aria-pressed:text-foreground"
              >
                {formatLength(cm * 10, unit)}
              </Toggle>
            ))}
          </div>
        </>
      )}
    </>
  );
}
