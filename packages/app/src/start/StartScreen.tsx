import { createMemoryFolder, createProject, createProjectFromSample, type Project } from "@wirepath/engine";
import { useState } from "react";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { Button } from "../ui/Button.tsx";
import styles from "./StartScreen.module.css";

/** A new empty project: one Ground floor Level, nothing drawn. The project lives in memory for now. */
async function createEmptyProject(): Promise<Project> {
  const project = await createProject(createMemoryFolder(), { name: t("start.emptyName") });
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

  const start = (create: () => Promise<Project>) => async () => {
    try {
      openProject(await create());
    } catch (e) {
      setError(t("start.error", { reason: e instanceof Error ? e.message : String(e) }));
    }
  };

  return (
    <main className={styles.start}>
      <div className={styles.inner}>
        <header className={styles.head}>
          <span className={styles.wordmark}>{t("app.name")}</span>
          <p className={styles.tagline}>{t("app.tagline")}</p>
        </header>
        <section className={styles.card} aria-labelledby="new-project">
          <h2 id="new-project">{t("start.newProject")}</h2>
          <div className={styles.actions}>
            <Button variant="line" onClick={start(createEmptyProject)}>
              {t("start.empty")}
            </Button>
            <Button variant="line" onClick={start(() => createProjectFromSample(createMemoryFolder()))}>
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
