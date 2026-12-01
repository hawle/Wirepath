import { createProject, createProjectFromSample, type Folder, type Project } from "@wirepath/engine";
import { useEffect, useRef, useState } from "react";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { zipStorage } from "../storage/mode.ts";
import type { FsDirectoryHandle } from "../storage/directoryFolder.ts";
import {
  FolderNotEmptyError,
  createFolderProject,
  folderPickerSupported,
  openFolderProject,
  pickDirectory,
} from "../storage/openFolder.ts";
import { describeOpenFailure, openZipProject, type OpenFailure } from "../storage/openZip.ts";
import { indexedDbRecent, type RecentProject, type RecentStore } from "../storage/recentProject.ts";
import { describeSaveError } from "../storage/saveError.ts";
import { createZipFolder } from "../storage/zipFolder.ts";
import { Button } from "../ui/Button.tsx";
import { Logomark } from "../ui/Logomark.tsx";
import { Menu } from "../ui/Menu.tsx";
import { Wordmark } from "../ui/Wordmark.tsx";
import { view3dStore } from "../view3d/view3dStore.ts";
import { OpenErrorPage } from "./OpenErrorPage.tsx";
import styles from "./StartScreen.module.css";

/** A new empty project: one Ground floor Level, nothing drawn. */
async function createEmptyProject(folder: Folder): Promise<Project> {
  const project = await createProject(folder, { name: t("start.emptyName") });
  project.addLevel({
    name: t("start.level"),
    elevationMm: 0,
    ceilingHeightMm: project.plan.defaults.ceilingHeightMm,
  });
  return project;
}

/** An empty project has nothing to show in 3D yet, so it opens with only the 2D panel on. */
const opensIn2dOnly = (create: (folder: Folder) => Promise<Project>) => create === createEmptyProject;

/** The small down arrow on a menu button. */
function Chevron() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path
        d="M2 3.5 5 6.5 8 3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface Props {
  /** Where the recent project is kept; a test hands in its own. */
  recent?: RecentStore;
}

export function StartScreen({ recent = indexedDbRecent }: Props) {
  const openProject = useSession((s) => s.openProject);
  const folderMode = folderPickerSupported();
  const [recentProject, setRecentProject] = useState<RecentProject | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ failure: OpenFailure; fileName: string } | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (folderMode) void recent.load().then(setRecentProject);
  }, [folderMode, recent]);

  /** Open the project in a folder (a click gave us permission to ask for access) and remember it. */
  const openFolder = async (handle: FsDirectoryHandle) => {
    setError(null);
    try {
      const { project, storage, upgraded } = await openFolderProject(handle);
      openProject(project, { storage, ...(upgraded && { notice: "notice.upgraded" }) });
      void recent.save({ handle, projectName: project.plan.name });
    } catch (e) {
      const failure = describeOpenFailure(e);
      if (failure.kind === "other") setError(t("start.openFolderError", { reason: describeSaveError(e) }));
      else setFailed({ failure, fileName: handle.name });
    }
  };

  const pickAndOpen = async () => {
    try {
      const handle = await pickDirectory();
      if (handle !== undefined) await openFolder(handle);
    } catch (e) {
      setError(t("start.openFolderError", { reason: describeSaveError(e) }));
    }
  };

  /** A new project in a folder the user picks; it has to be empty, so that nothing is overwritten. */
  const startInFolder = (create: (folder: Folder) => Promise<Project>) => async () => {
    setError(null);
    try {
      const handle = await pickDirectory();
      if (handle === undefined) return;
      const { project, storage } = await createFolderProject(handle, create);
      openProject(project, { storage });
      if (opensIn2dOnly(create)) view3dStore.getState().showOnly("2d");
      void recent.save({ handle, projectName: project.plan.name });
    } catch (e) {
      setError(
        e instanceof FolderNotEmptyError
          ? t("start.folderNotEmpty")
          : t("start.error", { reason: describeSaveError(e) }),
      );
    }
  };

  /** A new project lives in a zip Folder in this tab until it is downloaded. */
  const start = (create: (folder: Folder) => Promise<Project>) => async () => {
    try {
      const folder = createZipFolder();
      openProject(await create(folder), { storage: zipStorage(folder) });
      if (opensIn2dOnly(create)) view3dStore.getState().showOnly("2d");
    } catch (e) {
      setError(t("start.error", { reason: e instanceof Error ? e.message : String(e) }));
    }
  };

  const openZip = async (file: File) => {
    setError(null);
    try {
      const { project, storage, upgraded } = await openZipProject(new Uint8Array(await file.arrayBuffer()));
      openProject(project, { storage, ...(upgraded && { notice: "notice.upgraded", unsaved: true }) });
    } catch (e) {
      setFailed({ failure: describeOpenFailure(e), fileName: file.name });
    }
  };

  if (failed !== null) {
    return <OpenErrorPage {...failed} onBack={() => setFailed(null)} />;
  }

  return (
    <main className={styles.start}>
      <div className={styles.inner}>
        <header className={styles.bar}>
          <Logomark className={styles.logomark} />
          <Wordmark className={styles.wordmark} />
        </header>
        <div className={styles.hero}>
          <div className={styles.copy}>
            <h1 className={styles.headline}>{t("app.tagline")}</h1>
            {recentProject !== undefined && (
              <section className={styles.group} aria-labelledby="recent-project">
                <h2 id="recent-project" className={styles.label}>
                  {t("start.recent")}
                </h2>
                <div className={styles.actions}>
                  <Button
                    variant="primary"
                    className={styles.big}
                    onClick={() => void openFolder(recentProject.handle)}
                  >
                    {t("start.recentOpen", { name: recentProject.projectName })}
                  </Button>
                  <Button
                    variant="link"
                    className={styles.quiet}
                    onClick={() => {
                      void recent.clear();
                      setRecentProject(undefined);
                    }}
                  >
                    {t("start.recentForget")}
                  </Button>
                </div>
                <p className={styles.hint}>
                  {t("start.recentFolder", { folder: recentProject.handle.name })}
                </p>
              </section>
            )}
            <div className={styles.paths}>
              <Menu
                label={t("start.newProject")}
                triggerClassName={recentProject === undefined ? styles.newTrigger : styles.openTrigger}
                trigger={
                  <>
                    {t("start.newProject")}
                    <Chevron />
                  </>
                }
              >
                {(close) => (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        void start((folder) => createProjectFromSample(folder))();
                      }}
                    >
                      {t("start.fromSample")}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        void start(createEmptyProject)();
                      }}
                    >
                      {t("start.empty")}
                    </button>
                    <p className={styles.note}>{t("start.newProjectHint")}</p>
                    {folderMode && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            close();
                            void startInFolder(createEmptyProject)();
                          }}
                        >
                          {t("start.newInFolder")}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            close();
                            void startInFolder((folder) => createProjectFromSample(folder))();
                          }}
                        >
                          {t("start.sampleInFolder")}
                        </button>
                        <p className={styles.note}>{t("start.newInFolderHint")}</p>
                      </>
                    )}
                  </>
                )}
              </Menu>
              <Menu
                label={t("start.openProject")}
                triggerClassName={styles.openTrigger}
                trigger={
                  <>
                    {t("start.openProject")}
                    <Chevron />
                  </>
                }
              >
                {(close) => (
                  <>
                    {folderMode && (
                      <button
                        type="button"
                        onClick={() => {
                          close();
                          void pickAndOpen();
                        }}
                      >
                        {t("start.openFolder")}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        picker.current?.click();
                      }}
                    >
                      {t("start.openZip")}
                    </button>
                    <p className={styles.note}>
                      {folderMode
                        ? `${t("start.openFolderHint")} ${t("start.openZipHint")}`
                        : t("start.openZipHint")}
                    </p>
                  </>
                )}
              </Menu>
              <input
                ref={picker}
                type="file"
                accept=".zip,application/zip"
                hidden
                aria-label={t("start.openZipLabel")}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  // Cleared so that choosing the same file again (after fixing it) opens it again.
                  e.target.value = "";
                  if (file !== undefined) void openZip(file);
                }}
              />
            </div>
            {error !== null && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
          </div>
          <figure className={styles.shot}>
            <img src="/start/sample-house.jpg" width={2000} height={1250} alt={t("start.shotAlt")} />
          </figure>
        </div>
      </div>
    </main>
  );
}
