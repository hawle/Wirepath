import { Fragment } from "react";
import { t } from "../messages/t.ts";
import { sortedLevels, isTopLevel } from "../session/levels.ts";
import { useSession } from "../session/store.ts";
import { formatLength } from "../units/length.ts";
import { Button } from "../ui/Button.tsx";
import { Menu } from "../ui/Menu.tsx";
import styles from "./TopBar.module.css";

/** Wordmark, project menu, Level switcher, Undo / Redo and the shortcut sheet. */
export function TopBar() {
  const plan = useSession((s) => s.plan);
  const activeLevelId = useSession((s) => s.activeLevelId);
  const mode = useSession((s) => s.mode);
  const canUndo = useSession((s) => s.canUndo);
  const canRedo = useSession((s) => s.canRedo);
  const undo = useSession((s) => s.undo);
  const redo = useSession((s) => s.redo);
  const closeProject = useSession((s) => s.closeProject);
  const setActiveLevel = useSession((s) => s.setActiveLevel);
  const setMode = useSession((s) => s.setMode);
  const setShortcutsOpen = useSession((s) => s.setShortcutsOpen);

  if (plan === null) return null;
  const levels = sortedLevels(plan);
  const active = levels.find((l) => l.id === activeLevelId);
  const levelName = (name: string) => t("bar.levelAttic", { level: name });

  return (
    <header className={styles.bar}>
      <span className={styles.wordmark}>{t("app.name")}</span>
      <Menu label={t("bar.projectMenu")} trigger={plan.name}>
        {(close) => (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              closeProject();
            }}
          >
            {t("bar.closeProject")}
          </button>
        )}
      </Menu>
      <Menu
        label={t("bar.levelMenu")}
        trigger={
          <>
            {active === undefined ? "" : mode === "attic" ? levelName(active.name) : active.name}
            <span className={styles.muted}>{t("inspector.level")}</span>
          </>
        }
      >
        {(close) =>
          levels.map((level) => (
            <Fragment key={level.id}>
              <button
                type="button"
                role="menuitem"
                aria-current={level.id === activeLevelId && mode === "floor"}
                onClick={() => {
                  close();
                  setActiveLevel(level.id);
                }}
              >
                <span>{level.name}</span>
                <span className={styles.muted}>
                  {formatLength(level.elevationMm, plan.preferences.lengthUnit)}
                </span>
              </button>
              {isTopLevel(plan, level.id) && (
                <button
                  type="button"
                  role="menuitem"
                  aria-current={level.id === activeLevelId && mode === "attic"}
                  onClick={() => {
                    close();
                    setActiveLevel(level.id);
                    setMode("attic");
                  }}
                >
                  <span>{levelName(level.name)}</span>
                  <span className={styles.muted}>{t("canvas.attic")}</span>
                </button>
              )}
            </Fragment>
          ))
        }
      </Menu>
      <div className={styles.end}>
        <Button variant="link" disabled={!canUndo} onClick={undo}>
          {t("bar.undo")}
        </Button>
        <Button variant="link" disabled={!canRedo} onClick={redo}>
          {t("bar.redo")}
        </Button>
        <Button variant="link" onClick={() => setShortcutsOpen(true)}>
          {t("bar.shortcuts")} <kbd>?</kbd>
        </Button>
      </div>
    </header>
  );
}
