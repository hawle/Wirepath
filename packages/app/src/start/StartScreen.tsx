import {
  createProject,
  createProjectFromSample,
  parsePlan,
  type Folder,
  type Project,
} from "@wirepath/engine";
import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item";
import { ThemeToggle } from "../theme/ThemeToggle.tsx";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { zipFileName, zipStorage } from "../storage/mode.ts";
import { downloadFile } from "../storage/download.ts";
import { indexedDbRecovery, type Recovery, type RecoveryStore } from "../storage/recovery.ts";
import type { FsDirectoryHandle } from "../storage/directoryFolder.ts";
import {
  FolderNotEmptyError,
  createFolderProject,
  folderPickerSupported,
  moveToFolder,
  openFolderProject,
  pickDirectory,
} from "../storage/openFolder.ts";
import { createDirectoryFolder, ensureReadWrite } from "../storage/directoryFolder.ts";
import { folderZip } from "../storage/folderStorage.ts";
import { describeOpenFailure, openZipProject, type OpenFailure } from "../storage/openZip.ts";
import { indexedDbRecent, type RecentProject, type RecentStore } from "../storage/recentProject.ts";
import { describeSaveError } from "../storage/saveError.ts";
import { createZipFolder } from "../storage/zipFolder.ts";
import { Logomark } from "../ui/Logomark.tsx";
import { Wordmark } from "../ui/Wordmark.tsx";
import { view3dStore } from "../view3d/view3dStore.ts";
import { OpenErrorPage } from "./OpenErrorPage.tsx";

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

interface Props {
  /** Where the recent project is kept; a test hands in its own. */
  recent?: RecentStore;
  /** Where the copy of unsaved work is kept; a test hands in its own. */
  recovery?: RecoveryStore;
}

/** When the last change was copied: the time of day for today, else with the date. */
function whenText(at: number): string {
  const date = new Date(at);
  const sameDay = date.toDateString() === new Date().toDateString();
  return sameDay
    ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

export function StartScreen({ recent = indexedDbRecent, recovery = indexedDbRecovery }: Props) {
  const openProject = useSession((s) => s.openProject);
  const folderMode = folderPickerSupported();
  const [recentProject, setRecentProject] = useState<RecentProject | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ failure: OpenFailure; fileName: string } | null>(null);
  const [copies, setCopies] = useState<Recovery[]>([]);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void recovery.list().then(setCopies);
  }, [recovery]);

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

  /** Done with one copy of unsaved work: it is restored, saved, downloaded or discarded. Others stay. */
  const dropCopy = async (id: string) => {
    await recovery.clear(id);
    setCopies((all) => all.filter((c) => c.id !== id));
  };

  /** Reopen the project with its unsaved changes, still unsaved (a folder project saves into its folder). */
  const restore = async (c: Recovery) => {
    setError(null);
    try {
      if (c.source.kind === "zip") {
        const { project, storage } = await openZipProject(c.source.zip);
        await dropCopy(c.id);
        openProject(project, { storage, unsaved: true, recoveryId: c.id });
      } else {
        const { project, storage } = await openFolderProject(c.source.handle);
        project.setPlan(parsePlan(c.source.plan));
        await dropCopy(c.id);
        openProject(project, { storage, unsaved: true, recoveryId: c.id });
      }
    } catch (e) {
      setError(t("start.recoveryError", { reason: describeSaveError(e) }));
    }
  };

  /** Move the unsaved zip project into a folder the user picks, without opening it first. */
  const saveCopyToFolder = async (c: Recovery) => {
    if (c.source.kind !== "zip") return;
    const zip = c.source.zip;
    setError(null);
    try {
      const handle = await pickDirectory();
      if (handle === undefined) return;
      const { project, storage } = await openZipProject(zip);
      if (storage.kind !== "zip" || storage.folder === undefined) return;
      const moved = await moveToFolder(handle, storage.folder, project, project.plan, recent);
      if (moved.kind === "notEmpty") return setError(t("start.folderNotEmpty"));
      if (moved.kind === "error") throw moved.error;
      await dropCopy(c.id);
      openProject(moved.project, { storage: moved.storage, recoveryId: c.id });
    } catch (e) {
      setError(t("start.recoveryError", { reason: describeSaveError(e) }));
    }
  };

  /**
   * Hand over the copy as a .zip. A folder copy holds the Plan only: the zip is that Plan plus the
   * files the folder still grants (images, Snapshots); when access is lost it holds the Plan alone.
   */
  const downloadCopy = async (c: Recovery) => {
    let zip: Uint8Array;
    if (c.source.kind === "zip") {
      zip = c.source.zip;
    } else {
      const handle = c.source.handle;
      try {
        await ensureReadWrite(handle);
      } catch {
        // No access: the zip then holds the Plan alone.
      }
      zip = await folderZip(createDirectoryFolder(handle), c.source.plan);
    }
    downloadFile(zip, zipFileName(c.projectName));
    await dropCopy(c.id);
  };

  if (failed !== null) {
    return <OpenErrorPage {...failed} onBack={() => setFailed(null)} />;
  }

  return (
    <main className="h-full overflow-y-auto bg-background text-foreground">
      <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col gap-8 px-4 sm:px-8">
        <header className="flex items-center gap-2 py-4">
          <Logomark className="size-9" />
          <Wordmark className="text-2xl" />
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </header>
        <div className="grid flex-1 content-center items-center gap-8 pb-12 lg:grid-cols-[5fr_7fr] lg:gap-12">
          <div className="flex min-w-0 flex-col gap-6">
            <h1 className="font-display text-4xl leading-tight font-medium tracking-tight text-balance break-words sm:text-5xl">
              {t("app.tagline")}
            </h1>
            {copies.length > 0 && (
              <Card size="sm">
                <CardHeader>
                  <CardTitle id="unsaved-copy" role="heading" aria-level={2}>
                    {t("start.recovery")}
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-2">
                  {copies.map((copy) => (
                    <Item key={copy.id} variant="muted" size="sm">
                      <ItemContent>
                        <ItemTitle>
                          {t("start.recoveryBody", { name: copy.projectName, time: whenText(copy.savedAt) })}
                        </ItemTitle>
                        {copy.source.kind === "folder" && (
                          <ItemDescription>
                            {t("start.recoveryFolder", { folder: copy.source.handle.name })}
                          </ItemDescription>
                        )}
                      </ItemContent>
                      <ItemActions className="flex-wrap">
                        <Button onClick={() => void restore(copy)}>{t("start.recoveryRestore")}</Button>
                        {copy.source.kind === "zip" && folderMode && (
                          <Button variant="outline" onClick={() => void saveCopyToFolder(copy)}>
                            {t("start.recoverySaveToFolder")}
                          </Button>
                        )}
                        <Button variant="outline" onClick={() => void downloadCopy(copy)}>
                          {t("start.recoveryDownload")}
                        </Button>
                        <Button variant="ghost" onClick={() => void dropCopy(copy.id)}>
                          {t("start.recoveryDiscard")}
                        </Button>
                      </ItemActions>
                    </Item>
                  ))}
                </CardContent>
              </Card>
            )}
            {recentProject !== undefined && (
              <Card size="sm">
                <CardHeader>
                  <CardTitle id="recent-project" role="heading" aria-level={2}>
                    {t("start.recent")}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Item variant="muted" size="sm">
                    <ItemContent>
                      <ItemTitle>{recentProject.projectName}</ItemTitle>
                      <ItemDescription>
                        {t("start.recentFolder", { folder: recentProject.handle.name })}
                      </ItemDescription>
                    </ItemContent>
                    <ItemActions>
                      <Button onClick={() => void openFolder(recentProject.handle)}>
                        {t("start.recentOpen", { name: recentProject.projectName })}
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => {
                          void recent.clear();
                          setRecentProject(undefined);
                        }}
                      >
                        {t("start.recentForget")}
                      </Button>
                    </ItemActions>
                  </Item>
                </CardContent>
              </Card>
            )}
            <div className="flex flex-wrap gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button size="lg" variant={recentProject === undefined ? "default" : "outline"} />}
                >
                  {t("start.newProject")}
                  <HugeiconsIcon
                    icon={ArrowDown01Icon}
                    strokeWidth={2}
                    data-icon="inline-end"
                    aria-hidden="true"
                  />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-72">
                  <DropdownMenuGroup>
                    <DropdownMenuItem
                      onClick={() => void start((folder) => createProjectFromSample(folder))()}
                    >
                      {t("start.fromSample")}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => void start(createEmptyProject)()}>
                      {t("start.empty")}
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                  <p className="px-2 py-1.5 text-muted-foreground">{t("start.newProjectHint")}</p>
                  {folderMode && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuGroup>
                        <DropdownMenuItem onClick={() => void startInFolder(createEmptyProject)()}>
                          {t("start.newInFolder")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => void startInFolder((folder) => createProjectFromSample(folder))()}
                        >
                          {t("start.sampleInFolder")}
                        </DropdownMenuItem>
                      </DropdownMenuGroup>
                      <p className="px-2 py-1.5 text-muted-foreground">{t("start.newInFolderHint")}</p>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button size="lg" variant="outline" />}>
                  {t("start.openProject")}
                  <HugeiconsIcon
                    icon={ArrowDown01Icon}
                    strokeWidth={2}
                    data-icon="inline-end"
                    aria-hidden="true"
                  />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-72">
                  <DropdownMenuGroup>
                    {folderMode && (
                      <DropdownMenuItem onClick={() => void pickAndOpen()}>
                        {t("start.openFolder")}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onClick={() => picker.current?.click()}>
                      {t("start.openZip")}
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                  <p className="px-2 py-1.5 text-muted-foreground">
                    {folderMode
                      ? `${t("start.openFolderHint")} ${t("start.openZipHint")}`
                      : t("start.openZipHint")}
                  </p>
                </DropdownMenuContent>
              </DropdownMenu>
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
              <Alert variant="destructive">
                <AlertDescription className="text-destructive">{error}</AlertDescription>
              </Alert>
            )}
          </div>
          <figure className="m-0 min-w-0">
            <img
              src="/start/sample-house.jpg"
              width={2000}
              height={1250}
              alt={t("start.shotAlt")}
              className="block h-auto w-full rounded-xl border shadow-lg"
            />
          </figure>
        </div>
      </div>
    </main>
  );
}
