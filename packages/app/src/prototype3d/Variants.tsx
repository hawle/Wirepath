/*
 * PROTOTYPE (throwaway, branch prototype/3d-view): three layouts of the 3D view in the Workbench,
 * switchable via ?variant=A|B|C on the Workbench itself.
 *   A  View switch: 2D | 3D in the top bar; 3D replaces the canvas; the rail becomes a 3D rail.
 *   B  Split: 2D and 3D side by side, both live; the full tool rail stays.
 *   D  A + B: 2D and 3D are panels, each can be turned off (the chosen direction).
 *   C  Dock: 2D stays large; 3D lives in a floating dock and can swap to large (2D goes in the dock).
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { PlanCanvas } from "../canvas/PlanCanvas.tsx";
import { sessionStore } from "../session/store.ts";
import { Notice } from "../workbench/Notice.tsx";
import { ToolRail } from "../workbench/ToolRail.tsx";
import { Controls3D, PresetButtons } from "./Controls3D.tsx";
import { Scene3D } from "./Scene3D.tsx";
import { useView3d, variantParam, view3dStore } from "./view3dStore.ts";
import styles from "./Variants.module.css";

export const VARIANTS = [
  { key: "A", name: "View switch" },
  { key: "B", name: "Split view" },
  { key: "C", name: "3D dock" },
  { key: "D", name: "2D + 3D panels" },
] as const;

/** Arming a 2D tool while in 3D goes back to 2D (variant A and C). */
function useToolLeaves3d() {
  useEffect(
    () =>
      sessionStore.subscribe((s, prev) => {
        if (s.tool !== prev.tool && s.tool !== "select" && s.tool !== "pan") view3dStore.getState().setView("2d");
      }),
    [],
  );
}

/** Rail and stage for the chosen variant. */
export function RailAndStage() {
  const v = variantParam();
  if (v === "B") return <VariantB />;
  if (v === "C") return <VariantC />;
  if (v === "D") return <VariantD />;
  return <VariantA />;
}

function Rail3D() {
  const st = view3dStore.getState();
  return (
    <nav className={styles.rail3d} aria-label="3D view">
      <p className={styles.railNote}>View only. Editing is in 2D.</p>
      <button
        type="button"
        className={styles.railBtn}
        onClick={() => (variantParam() === "D" ? st.toggle("2d") : st.setView("2d"))}
      >
        {variantParam() === "D" ? "Show 2D" : "Back to 2D"}
      </button>
      <hr />
      <span className={styles.railHead}>Camera</span>
      <div className={styles.railPresets}>
        <PresetButtons />
      </div>
      <button type="button" className={styles.railBtn} onClick={() => st.frame()}>
        Frame <kbd>F</kbd>
      </button>
    </nav>
  );
}

function VariantA() {
  const view = useView3d((s) => s.view);
  useToolLeaves3d();
  return (
    <>
      {view === "3d" ? <Rail3D /> : <ToolRail />}
      <main className={styles.stage}>
        {view === "3d" ? (
          <Scene3D>
            <Controls3D presets={false} />
          </Scene3D>
        ) : (
          <PlanCanvas />
        )}
        <Notice />
      </main>
    </>
  );
}

function VariantB() {
  const [split, setSplit] = useState(0.5);
  const ref = useRef<HTMLElement>(null);
  const drag = (e: React.PointerEvent) => {
    const el = ref.current!;
    const r = el.getBoundingClientRect();
    const move = (ev: PointerEvent) => setSplit(Math.min(0.8, Math.max(0.2, (ev.clientX - r.left) / r.width)));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    e.preventDefault();
  };
  return (
    <>
      <ToolRail />
      <main ref={ref} className={styles.split} style={{ gridTemplateColumns: `${split}fr 6px ${1 - split}fr` }}>
        <div className={styles.pane}>
          <PlanCanvas />
          <Notice />
        </div>
        <div className={styles.divider} onPointerDown={drag} role="separator" aria-orientation="vertical" />
        <div className={styles.pane3d}>
          <Controls3D docked />
          <Scene3D />
        </div>
      </main>
    </>
  );
}

/** Arming a 2D tool while the 2D panel is off turns it back on (variant D). */
function useToolShows2d() {
  useEffect(
    () =>
      sessionStore.subscribe((s, prev) => {
        const st = view3dStore.getState();
        if (s.tool !== prev.tool && s.tool !== "select" && s.tool !== "pan" && !st.show2d) st.toggle("2d");
      }),
    [],
  );
}

function VariantD() {
  const show2d = useView3d((s) => s.show2d);
  const show3d = useView3d((s) => s.show3d);
  const [split, setSplit] = useState(0.5);
  const ref = useRef<HTMLElement>(null);
  useToolShows2d();
  const drag = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const move = (ev: PointerEvent) => setSplit(Math.min(0.8, Math.max(0.2, (ev.clientX - r.left) / r.width)));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    e.preventDefault();
  };
  const both = show2d && show3d;
  return (
    <>
      {show2d ? <ToolRail /> : <Rail3D />}
      <main
        ref={ref}
        className={styles.split}
        style={{ gridTemplateColumns: both ? `${split}fr 6px ${1 - split}fr` : "1fr" }}
      >
        {show2d && (
          <div className={styles.pane}>
            <PlanCanvas />
            <Notice />
          </div>
        )}
        {both && <div className={styles.divider} onPointerDown={drag} role="separator" aria-orientation="vertical" />}
        {show3d && (
          <div className={styles.pane3d}>
            <Controls3D docked presets={show2d} />
            <Scene3D />
          </div>
        )}
      </main>
    </>
  );
}

function VariantC() {
  const view = useView3d((s) => s.view);
  const [collapsed, setCollapsed] = useState(false);
  useToolLeaves3d();
  const st = view3dStore.getState();
  const big3d = view === "3d";
  const large: ReactNode = big3d ? (
    <Scene3D>
      <Controls3D />
    </Scene3D>
  ) : (
    <PlanCanvas />
  );
  const small: ReactNode = big3d ? <PlanCanvas /> : <Scene3D compact />;
  return (
    <>
      <ToolRail />
      <main className={styles.stage}>
        {large}
        <Notice />
        <aside className={styles.dock} data-collapsed={collapsed || undefined}>
          <header className={styles.dockBar}>
            <span>{big3d ? "2D plan" : "3D"}</span>
            <span className={styles.dockActions}>
              <button type="button" onClick={() => st.setView(big3d ? "2d" : "3d")} title="Swap large and small">
                Swap ⇄
              </button>
              <button type="button" onClick={() => setCollapsed(!collapsed)} title={collapsed ? "Show" : "Hide"}>
                {collapsed ? "▴" : "▾"}
              </button>
            </span>
          </header>
          {!collapsed && <div className={styles.dockBody}>{small}</div>}
        </aside>
      </main>
    </>
  );
}

/** The floating prototype bar: ← variant →. Not part of the design. */
export function PrototypeSwitcher() {
  const current = variantParam();
  const i = Math.max(0, VARIANTS.findIndex((v) => v.key === current));
  const go = (d: number) => {
    const next = VARIANTS[(i + d + VARIANTS.length) % VARIANTS.length]!;
    const url = new URL(location.href);
    url.searchParams.set("variant", next.key);
    location.assign(url); // reload: each variant mounts its own layout from scratch
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      if ((e.target as HTMLElement).closest("input, textarea, [contenteditable]")) return;
      go(e.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const v = VARIANTS[i]!;
  return (
    <div className={styles.switcher} role="toolbar" aria-label="Prototype variants">
      <button type="button" onClick={() => go(-1)} aria-label="Previous variant">
        ←
      </button>
      <span>
        {v.key} ({v.name})
      </span>
      <button type="button" onClick={() => go(1)} aria-label="Next variant">
        →
      </button>
      <span className={styles.switchHint}>Alt ← →</span>
    </div>
  );
}
