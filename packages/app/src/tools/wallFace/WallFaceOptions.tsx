import { useStore } from "zustand";
import { t } from "../../messages/t.ts";
import { useSession } from "../../session/store.ts";
import { formatLength } from "../../units/length.ts";
import { wallFaceDraft } from "./draft.ts";
import { useWallFaceOptions, wallFaceOptions, type WallFaceMode } from "./mode.ts";
import { choosePreset } from "./pairMode.ts";
import { PRESETS_CM } from "./partner.ts";
import styles from "./WallFaceOptions.module.css";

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
      <div className={styles.group} role="group" aria-label={t("wallFace.mode")}>
        {MODES.map((m) => (
          <button
            key={m.mode}
            type="button"
            aria-pressed={mode === m.mode}
            onClick={() => wallFaceOptions.getState().setMode(m.mode)}
          >
            {t(m.label)}
          </button>
        ))}
      </div>
      {mode === "pair" && (
        <div className={styles.group} role="group" aria-label={t("wallFace.presets")}>
          <span className={styles.caption}>{t("wallFace.partnerAt")}</span>
          {PRESETS_CM.map((cm) => (
            <button
              key={cm}
              type="button"
              aria-pressed={partner === null ? chosen === cm : partner.offsetMm === cm * 10}
              onClick={() => choosePreset(cm)}
            >
              {formatLength(cm * 10, unit)}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
