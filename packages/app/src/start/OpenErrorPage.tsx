import { t } from "../messages/t.ts";
import type { OpenFailure } from "../storage/openZip.ts";
import { Button } from "../ui/Button.tsx";
import styles from "./OpenErrorPage.module.css";

interface Props {
  failure: OpenFailure;
  /** The name of the file that would not open. */
  fileName: string;
  onBack(): void;
}

/** A project that would not open: what is wrong with it, and the way back to the start screen. */
export function OpenErrorPage({ failure, fileName, onBack }: Props) {
  return (
    <main className={styles.page}>
      <div role="alert" className={styles.inner}>
        <h1>{t("openError.title")}</h1>
        <p className={styles.file}>{t("openError.file", { file: fileName })}</p>
        {failure.kind === "invalid" && (
          <>
            <p>{t("openError.invalid")}</p>
            <ul className={styles.errors}>
              {failure.errors.map((error, i) => (
                <li key={i}>{error}</li>
              ))}
            </ul>
          </>
        )}
        {failure.kind === "newer" && (
          <p>
            {t("openError.newer", {
              fileVersion: failure.fileVersion,
              supportedVersion: failure.supportedVersion,
            })}
          </p>
        )}
        {failure.kind === "other" && <p>{failure.message}</p>}
        <div>
          <Button variant="line" onClick={onBack}>
            {t("openError.back")}
          </Button>
        </div>
      </div>
    </main>
  );
}
