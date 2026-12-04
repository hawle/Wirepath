import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { t } from "../messages/t.ts";
import type { OpenFailure } from "../storage/openZip.ts";

interface Props {
  failure: OpenFailure;
  /** The name of the file that would not open. */
  fileName: string;
  onBack(): void;
}

/** A project that would not open: what is wrong with it, and the way back to the start screen. */
export function OpenErrorPage({ failure, fileName, onBack }: Props) {
  return (
    <main className="flex h-full items-center justify-center overflow-y-auto bg-background p-4">
      <Alert variant="destructive" className="max-w-xl gap-3 p-4">
        <AlertTitle role="heading" aria-level={1} className="text-base">
          {t("openError.title")}
        </AlertTitle>
        <AlertDescription className="flex flex-col gap-3 text-foreground">
          <p className="text-muted-foreground">{t("openError.file", { file: fileName })}</p>
          {failure.kind === "invalid" && (
            <>
              <p>{t("openError.invalid")}</p>
              <ul className="flex list-disc flex-col gap-1 pl-4 font-mono">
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
            <Button variant="outline" onClick={onBack}>
              {t("openError.back")}
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    </main>
  );
}
