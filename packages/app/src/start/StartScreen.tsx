import { createProject, createProjectFromSample, type Project } from "@wirepath/engine";
import { useRef, useState } from "react";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { zipStorage } from "../storage/mode.ts";
import { describeOpenFailure, openZipProject, type OpenFailure } from "../storage/openZip.ts";
import { createZipFolder, type ZipFolder } from "../storage/zipFolder.ts";
import { Button } from "../ui/Button.tsx";
import { OpenErrorPage } from "./OpenErrorPage.tsx";
import styles from "./StartScreen.module.css";

/** A new empty project: one Ground floor Level, nothing drawn. */
async function createEmptyProject(folder: ZipFolder): Promise<Project> {
  const project = await createProject(folder, { name: t("start.emptyName") });
  project.addLevel({
    name: t("start.level"),
    elevationMm: 0,
    ceilingHeightMm: project.plan.defaults.ceilingHeightMm,
  });
  return project;
}

export function StartScreen() {
  const openProject = useSession((s) => s.openProject);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ failure: OpenFailure; fileName: string } | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  /** A new project lives in a zip Folder in this tab until it is downloaded. */
  const start = (create: (folder: ZipFolder) => Promise<Project>) => async () => {
    try {
      const folder = createZipFolder();
      openProject(await create(folder), { storage: zipStorage(folder) });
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
        <header className={styles.head}>
          <span className={styles.wordmark}>{t("app.name")}</span>
          <p className={styles.tagline}>{t("app.tagline")}</p>
        </header>
        <section className={styles.card} aria-labelledby="open-project">
          <h2 id="open-project">{t("start.openProject")}</h2>
          <div className={styles.actions}>
            <Button variant="line" onClick={() => picker.current?.click()}>
              {t("start.openZip")}
            </Button>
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
          <p className={styles.hint}>{t("start.openZipHint")}</p>
        </section>
        <section className={styles.card} aria-labelledby="new-project">
          <h2 id="new-project">{t("start.newProject")}</h2>
          <div className={styles.actions}>
            <Button variant="line" onClick={start(createEmptyProject)}>
              {t("start.empty")}
            </Button>
            <Button variant="line" onClick={start((folder) => createProjectFromSample(folder))}>
              {t("start.fromSample")}
            </Button>
          </div>
          <p className={styles.hint}>{t("start.newProjectHint")}</p>
        </section>
        {error !== null && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
      </div>
    </main>
  );
}
