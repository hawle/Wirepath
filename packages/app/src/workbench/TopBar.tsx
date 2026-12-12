import { Fragment, useState } from "react";
import { Tip } from "../ui/Tip.tsx";
import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { BINDINGS, currentPlatform, displayKeys } from "../keymap/registry.ts";
import { t } from "../messages/t.ts";
import { sortedLevels, isTopLevel } from "../session/levels.ts";
import { isDirty, sessionStore, useSession, type SaveToFolderResult } from "../session/store.ts";
import { folderPickerSupported } from "../storage/openFolder.ts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { usePlanApartFromRoutes } from "../routing/sameUnlessRoutes.ts";
import { whenRouted } from "../routing/routingStore.ts";
import { formatLength, LENGTH_UNITS, type LengthUnit } from "../units/length.ts";
import { Wordmark } from "../ui/Wordmark.tsx";
import { useEscapeShield } from "../ui/useEscapeShield.ts";
import { TextInput } from "../ui/TextInput.tsx";
import { WarningsButton } from "../warnings/WarningsButton.tsx";
import { SnapshotsPopover } from "./SnapshotsPopover.tsx";
import { ProjectSettingsDialog } from "../settings/ProjectSettingsDialog.tsx";
import { projectSettingsStore } from "../settings/projectSettingsStore.ts";
import { TopBarViews } from "./MainTabs.tsx";
import { ThemeToggle } from "../theme/ThemeToggle.tsx";

const DOWNLOAD_BINDING = BINDINGS.find((b) => b.id === "project.download")!;

/** Wordmark, project menu (with Units), Level switcher, the main tabs with Plan | Both | 3D, Undo / Redo and the shortcut sheet. */
export function TopBar() {
  const plan = usePlanApartFromRoutes();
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

  const saveToFolder = useSession((s) => s.saveToFolder);
  const [folderIssue, setFolderIssue] = useState<SaveToFolderResult | null>(null);
  /** Pick a folder and move the zip project there; a refused folder opens the dialog. */
  const runSaveToFolder = async () => {
    const result = await saveToFolder();
    setFolderIssue(result.kind === "notEmpty" || result.kind === "error" ? result : null);
  };
  const [projectOpen, setProjectOpen] = useState(false);
  const [levelOpen, setLevelOpen] = useState(false);
  useEscapeShield(projectOpen, () => setProjectOpen(false));
  useEscapeShield(levelOpen, () => setLevelOpen(false));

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
      // The last edit's Routes arrive from the Worker a moment later: save them too.
      await whenRouted();
      await saveProject();
      if (isDirty(sessionStore.getState()) && !window.confirm(t("bar.closeNotSaved"))) return;
    }
    closeProject();
  };

  const chevron = <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} data-icon="inline-end" />;

  return (
    <header className="relative flex min-w-0 items-center gap-2 border-b px-3 [grid-area:bar]">
      <Wordmark className="text-xl" />
      <DropdownMenu open={projectOpen} onOpenChange={setProjectOpen}>
        <Tip text={t("bar.projectMenu")}>
          <DropdownMenuTrigger render={<Button variant="ghost" className="min-w-0 shrink" />}>
            {/* A long name truncates, so the tabs and the Plan-tab items keep their room. */}
            <span className="max-w-40 truncate">{plan.name}</span>
            {unsaved && storageKind === "zip" && (
              <span role="img" aria-label={t("bar.unsaved")} className="size-2 rounded-full bg-primary" />
            )}
            {chevron}
          </DropdownMenuTrigger>
        </Tip>
        <DropdownMenuContent align="start" className="w-64" aria-label={t("bar.projectMenu")}>
          {/* Typing in the field must not drive the menu's own arrow keys and type-ahead. */}
          <div className="flex flex-col gap-1.5 px-2 py-1.5" onKeyDown={(e) => e.stopPropagation()}>
            <Label htmlFor="project-name" className="text-muted-foreground">
              {t("bar.projectName")}
            </Label>
            <TextInput
              id="project-name"
              label={t("bar.projectName")}
              value={plan.name}
              onCommit={(name) => applyEdit({ type: "setProjectName", name })}
            />
          </div>
          {storageKind === "zip" && (
            <p className="px-2 py-1 text-xs text-muted-foreground">{t("bar.zipMode")}</p>
          )}
          {storage?.kind === "folder" && (
            <p className="px-2 py-1 text-xs text-muted-foreground">
              {t("bar.folderMode", { name: storage.name })}
            </p>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem
              onClick={() => {
                setProjectOpen(false);
                void downloadZip();
              }}
            >
              {t("bar.downloadZip")}
              {storageKind === "zip" && (
                <Kbd className="ml-auto">{displayKeys(DOWNLOAD_BINDING, currentPlatform())}</Kbd>
              )}
            </DropdownMenuItem>
            {storageKind === "zip" && folderPickerSupported() && (
              <DropdownMenuItem
                onClick={() => {
                  setProjectOpen(false);
                  void runSaveToFolder();
                }}
              >
                {t("bar.saveToFolder")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              onClick={() => {
                setProjectOpen(false);
                void close();
              }}
            >
              {t("bar.closeProject")}
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => {
              setProjectOpen(false);
              projectSettingsStore.getState().openAt();
            }}
          >
            {t("projectSettings.open")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <Tip text={t("bar.unitsHint")} side="right">
              <DropdownMenuLabel>{t("bar.units")}</DropdownMenuLabel>
            </Tip>
            <DropdownMenuRadioGroup
              value={plan.preferences.lengthUnit}
              onValueChange={(unit) => {
                setProjectOpen(false);
                applyEdit({ type: "setPreferences", preferences: { lengthUnit: unit as LengthUnit } });
              }}
            >
              {LENGTH_UNITS.map((unit) => (
                <DropdownMenuRadioItem key={unit} value={unit}>
                  {unit}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={folderIssue !== null} onOpenChange={(open) => open || setFolderIssue(null)}>
        <AlertDialogContent className="data-[size=default]:sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {folderIssue?.kind === "notEmpty"
                ? t("saveToFolder.notEmptyTitle")
                : t("saveToFolder.errorTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {folderIssue?.kind === "error"
                ? t("saveToFolder.errorBody", { reason: folderIssue.reason })
                : t("saveToFolder.notEmptyBody")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("saveToFolder.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void runSaveToFolder()}>
              {t("saveToFolder.pickAnother")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <DropdownMenu open={levelOpen} onOpenChange={setLevelOpen}>
        <Tip text={t("bar.levelMenu")}>
          <DropdownMenuTrigger render={<Button variant="ghost" />}>
            {active === undefined ? "" : mode === "attic" ? levelName(active.name) : active.name}
            <span className="text-muted-foreground">{t("inspector.level")}</span>
            {chevron}
          </DropdownMenuTrigger>
        </Tip>
        <DropdownMenuContent align="start" className="w-64" aria-label={t("bar.levelMenu")}>
          <DropdownMenuGroup>
            {levels.map((level) => (
              <Fragment key={level.id}>
                <DropdownMenuItem
                  className="aria-[current=true]:bg-muted aria-[current=true]:font-medium"
                  aria-current={level.id === activeLevelId && mode === "floor"}
                  onClick={() => {
                    setLevelOpen(false);
                    setActiveLevel(level.id);
                  }}
                >
                  <span>{level.name}</span>
                  <span className="ml-auto text-muted-foreground">
                    {formatLength(level.elevationMm, plan.preferences.lengthUnit)}
                  </span>
                </DropdownMenuItem>
                {isTopLevel(plan, level.id) && (
                  <DropdownMenuItem
                    className="aria-[current=true]:bg-muted aria-[current=true]:font-medium"
                    aria-current={level.id === activeLevelId && mode === "attic"}
                    onClick={() => {
                      setLevelOpen(false);
                      setActiveLevel(level.id);
                      setMode("attic");
                    }}
                  >
                    <span>{levelName(level.name)}</span>
                    <span className="ml-auto text-muted-foreground">{t("canvas.attic")}</span>
                  </DropdownMenuItem>
                )}
              </Fragment>
            ))}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem
              onClick={() => {
                setLevelOpen(false);
                addLevelAbove();
              }}
            >
              <span>{t("bar.addLevel")}</span>
              <span className="ml-auto text-muted-foreground">{t("bar.addLevelHint")}</span>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <TopBarViews />
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <WarningsButton />
        <SnapshotsPopover />
        <Button variant="ghost" disabled={!canUndo} onClick={undo}>
          {t("bar.undo")}
        </Button>
        <Button variant="ghost" disabled={!canRedo} onClick={redo}>
          {t("bar.redo")}
        </Button>
        <Button variant="ghost" onClick={() => setShortcutsOpen(true)}>
          {t("bar.shortcuts")} <Kbd>?</Kbd>
        </Button>
        <Separator orientation="vertical" className="mx-1 h-4 self-center" />
        <ThemeToggle />
      </div>
      <ProjectSettingsDialog />
    </header>
  );
}
