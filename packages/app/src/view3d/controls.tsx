import { levelsByElevation } from "@wirepath/engine";
import { BINDINGS, currentPlatform, displayKeys } from "../keymap/registry.ts";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { useView3d, view3dStore, type Preset } from "./view3dStore.ts";
import styles from "./view3d.module.css";

const keysOf = (id: string) =>
  displayKeys(
    BINDINGS.find((b) => b.id === id)!,
    currentPlatform(),
  );

/** 2D and 3D in the top bar. Turning off the last panel on switches to the other. */
export function PanelToggles() {
  const show2d = useView3d((s) => s.show2d);
  const show3d = useView3d((s) => s.show3d);
  const { toggle } = view3dStore.getState();
  return (
    <span className={styles.seg} role="group" aria-label={t("panels.label")}>
      <button
        type="button"
        aria-pressed={show2d}
        aria-keyshortcuts={keysOf("panel.toggle2d")}
        title={`${t("panels.2dTitle")} (${keysOf("panel.toggle2d")})`}
        onClick={() => toggle("2d")}
      >
        {t("panels.2d")}
      </button>
      <button
        type="button"
        aria-pressed={show3d}
        aria-keyshortcuts={keysOf("panel.toggle3d")}
        title={`${t("panels.3dTitle")} (${keysOf("panel.toggle3d")})`}
        onClick={() => toggle("3d")}
      >
        {t("panels.3d")}
      </button>
    </span>
  );
}

const PRESETS: readonly [Preset, "view3d.oblique" | "view3d.top" | "view3d.front"][] = [
  ["oblique", "view3d.oblique"],
  ["top", "view3d.top"],
  ["front", "view3d.front"],
];

/** Oblique / Top / Front: an animated camera move (instant under reduced motion). */
export function PresetButtons() {
  return (
    <span className={styles.seg}>
      {PRESETS.map(([preset, label]) => (
        <button key={preset} type="button" onClick={() => view3dStore.getState().preset(preset)}>
          {t(label)}
        </button>
      ))}
    </span>
  );
}

/** Frame: mouse only, there is no key for it (F is the Opening tool's swing flip). */
export function FrameButton() {
  return (
    <button
      type="button"
      className={styles.chip}
      title={t("view3d.frameTitle")}
      onClick={() => view3dStore.getState().frame()}
    >
      {t("view3d.frame")}
    </button>
  );
}

/**
 * The 3D panel header. With 2D off the presets and Frame are on the 3D rail instead. Later slices
 * add Show Levels up to … and the Roof switch here (shown with 2D on or off).
 */
export function Header3D() {
  const show2d = useView3d((s) => s.show2d);
  return (
    <div className={styles.header} role="toolbar" aria-label={t("view3d.cameraToolbar")}>
      {show2d && (
        <>
          <PresetButtons />
          <FrameButton />
        </>
      )}
      <LevelsUpTo />
      <RoofSwitch />
    </div>
  );
}

/** Show Levels up to …: independent of the 2D active Level and of Floor / Attic mode. */
function LevelsUpTo() {
  const plan = useSession((s) => s.plan);
  const upTo = useView3d((s) => s.upTo);
  const sorted = plan === null ? [] : levelsByElevation(plan);
  // A removed Level reads as All (the scene does the same).
  const value = sorted.some((l) => l.id === upTo) ? upTo! : "";
  return (
    <label className={styles.levelsUpTo}>
      {t("view3d.showLevels")}
      <select value={value} onChange={(e) => view3dStore.getState().setUpTo(e.target.value || null)}>
        <option value="">{t("view3d.allLevels")}</option>
        {sorted.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function RoofSwitch() {
  const roof = useView3d((s) => s.roof);
  return (
    <button
      type="button"
      className={styles.chip}
      aria-pressed={roof}
      title={t("view3d.roofTitle")}
      onClick={() => view3dStore.getState().setRoof(!roof)}
    >
      {t("view3d.roof")}
    </button>
  );
}

/** The rail while 2D is off: editing is in 2D, so it offers the way back and the camera. */
export function Rail3D() {
  return (
    <nav className={styles.rail} aria-label={t("view3d.rail")}>
      <p className={styles.railNote}>{t("view3d.viewOnly")}</p>
      <button type="button" className={styles.chip} onClick={() => view3dStore.getState().show("2d")}>
        {t("view3d.show2d")}
      </button>
      <hr />
      <span className={styles.railHead}>{t("view3d.camera")}</span>
      <PresetButtons />
      <FrameButton />
    </nav>
  );
}
