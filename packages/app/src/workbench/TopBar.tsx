import { Fragment } from "react";
import { BINDINGS, currentPlatform, displayKeys } from "../keymap/registry.ts";
import { t } from "../messages/t.ts";
import { sortedLevels, isTopLevel } from "../session/levels.ts";
import { isDirty, sessionStore, useSession } from "../session/store.ts";
import { formatLength, LENGTH_UNITS } from "../units/length.ts";
import { Button } from "../ui/Button.tsx";
import { Wordmark } from "../ui/Wordmark.tsx";
import { Menu } from "../ui/Menu.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import { SnapshotsPopover } from "./SnapshotsPopover.tsx";
import { PanelToggles } from "../view3d/controls.tsx";
import styles from "./TopBar.module.css";
import { WiringToggle } from "../prototypeWiring/Variants.tsx";

const DOWNLOAD_BINDING = BINDINGS.find((b) => b.id === "project.download")!;

/** Wordmark, project menu (with Units), Level switcher, the 2D / 3D panels, Undo / Redo and the shortcut sheet. */
export function TopBar() {
  const plan = useSession((s) => s.plan);
  const activeLevelId = useSession((s) => s.activeLevelId);
  const mode = useSession((s) => s.mode);
  const canUndo = useSession((s) => s.canUndo);
  const canRedo = useSession((s) => s.canRedo);
  const undo = useSession((s) => s.undo);
  const redo = useSession((s) => s.redo);
  const closeProject = useSession((s) => s.closeProject);
  const applyEdit = useSession((s) => s.applyEdit);
  const addLevelAbove = useSession((s) => s.addLevelAbove);
  const saveProject = useSession((s) => s.saveProject);
  const downloadZip = useSession((s) => s.downloadZip);
  const storage = useSession((s) => s.storage);
  const storageKind = storage?.kind;
  const unsaved = useSession(isDirty);
  const setActiveLevel = useSession((s) => s.setActiveLevel);
  const setMode = useSession((s) => s.setMode);
  const setShortcutsOpen = useSession((s) => s.setShortcutsOpen);

  if (plan === null) return null;
  const levels = sortedLevels(plan);
  const active = levels.find((l) => l.id === activeLevelId);
  const levelName = (name: string) => t("bar.levelAttic", { level: name });
  /**
   * A zip project lives in the tab: closing it with changes not downloaded asks first. A folder
   * project is saved first (its autosave may still be waiting); it asks only if that did not work.
   */
  const close = async () => {
    if (unsaved && storageKind === "zip" && !window.confirm(t("bar.closeUnsaved"))) return;
    if (unsaved && storageKind === "folder") {
      await saveProject();
      if (isDirty(sessionStore.getState()) && !window.confirm(t("bar.closeNotSaved"))) return;
    }
    closeProject();
  };

  return (
    <header className={styles.bar}>
      <Wordmark className={styles.wordmark} />
      <Menu
        label={t("bar.projectMenu")}
        trigger={
          <>
            {plan.name}
            {unsaved && storageKind === "zip" && (
              <span role="img" aria-label={t("bar.unsaved")} className={styles.dot} />
            )}
          </>
        }
      >
        {(closeMenu) => (
          <>
            <div className={styles.nameField}>
              <label htmlFor="project-name">{t("bar.projectName")}</label>
              <TextInput
                id="project-name"
                label={t("bar.projectName")}
                value={plan.name}
                onCommit={(name) => applyEdit({ type: "setProjectName", name })}
              />
            </div>
            {storageKind === "zip" && <span className={styles.menuNote}>{t("bar.zipMode")}</span>}
            {storage?.kind === "folder" && (
              <span className={styles.menuNote}>{t("bar.folderMode", { name: storage.name })}</span>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closeMenu();
                void downloadZip();
              }}
            >
              {t("bar.downloadZip")}
              {storageKind === "zip" && <kbd>{displayKeys(DOWNLOAD_BINDING, currentPlatform())}</kbd>}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closeMenu();
                void close();
              }}
            >
              {t("bar.closeProject")}
            </button>
            <div className={styles.menuHeading} title={t("bar.unitsHint")}>
              {t("bar.units")}
            </div>
            {LENGTH_UNITS.map((unit) => (
              <button
                key={unit}
                type="button"
                role="menuitemradio"
                aria-checked={unit === plan.preferences.lengthUnit}
                onClick={() => {
                  closeMenu();
                  applyEdit({ type: "setPreferences", preferences: { lengthUnit: unit } });
                }}
              >
                {unit}
              </button>
            ))}
          </>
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
        {(close) => (
          <>
            {levels.map((level) => (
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
            ))}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                addLevelAbove();
              }}
            >
              <span>{t("bar.addLevel")}</span>
              <span className={styles.muted}>{t("bar.addLevelHint")}</span>
            </button>
          </>
        )}
      </Menu>
      <PanelToggles />
      <WiringToggle />
      <div className={styles.end}>
        <SnapshotsPopover />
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
