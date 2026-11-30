// PROTOTYPE (throwaway): Show Levels up to, Roof, camera presets, Frame.
import { useSession } from "../session/store.ts";
import { useView3d, view3dStore, type Preset } from "./view3dStore.ts";
import styles from "./Scene3D.module.css";

export function Controls3D({ docked = false, presets = true }: { docked?: boolean; presets?: boolean }) {
  const plan = useSession((s) => s.plan)!;
  const upTo = useView3d((s) => s.upTo);
  const roof = useView3d((s) => s.roof);
  const st = view3dStore.getState();
  const levels = [...plan.levels].sort((a, b) => a.elevationMm - b.elevationMm);
  return (
    <div className={styles.controls} data-docked={docked || undefined}>
      <label>
        Show Levels up to
        <select value={upTo ?? ""} onChange={(e) => st.setUpTo(e.target.value === "" ? null : e.target.value)}>
          <option value="">All</option>
          {levels.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className={styles.chip} aria-pressed={roof} onClick={() => st.setRoof(!roof)}>
        Roof {roof ? "on" : "off"}
      </button>
      {presets && (
        <>
          <span className={styles.sep} />
          <PresetButtons />
          <button type="button" className={styles.chip} onClick={() => st.frame()}>
            Frame<kbd>F</kbd>
          </button>
        </>
      )}
    </div>
  );
}

export function PresetButtons() {
  const st = view3dStore.getState();
  const items: [Preset, string][] = [
    ["oblique", "Oblique"],
    ["top", "Top"],
    ["front", "Front"],
  ];
  return (
    <span className={styles.seg}>
      {items.map(([p, name]) => (
        <button key={p} type="button" onClick={() => st.preset(p)}>
          {name}
        </button>
      ))}
    </span>
  );
}

/** The 2D | 3D switch. */
export function ViewSwitch() {
  const view = useView3d((s) => s.view);
  const st = view3dStore.getState();
  return (
    <span className={styles.seg} role="group" aria-label="View">
      <button type="button" aria-pressed={view === "2d"} onClick={() => st.setView("2d")}>
        2D
      </button>
      <button type="button" aria-pressed={view === "3d"} onClick={() => st.setView("3d")}>
        3D
      </button>
    </span>
  );
}

/** Variant D: two panel toggles, like VS Code's layout buttons. Turning off the last one swaps to the other. */
export function PanelToggles() {
  const show2d = useView3d((s) => s.show2d);
  const show3d = useView3d((s) => s.show3d);
  const st = view3dStore.getState();
  return (
    <span className={styles.seg} role="group" aria-label="Panels">
      <button type="button" aria-pressed={show2d} title="Show or hide the 2D plan" onClick={() => st.toggle("2d")}>
        ▣ 2D
      </button>
      <button type="button" aria-pressed={show3d} title="Show or hide the 3D view" onClick={() => st.toggle("3d")}>
        ◧ 3D
      </button>
    </span>
  );
}
