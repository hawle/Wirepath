import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { projectSettingsStore, useProjectSettings } from "./projectSettingsStore.ts";
import { PROJECT_SETTINGS_SECTIONS, type ProjectSettingsSectionId } from "./sections.ts";

/**
 * Project settings: one dialog, a tab per section of `PROJECT_SETTINGS_SECTIONS` down the side.
 * Opened from the project menu or a link (`projectSettingsStore.openAt(section)`).
 */
export function ProjectSettingsDialog() {
  const open = useProjectSettings((s) => s.open);
  const section = useProjectSettings((s) => s.section);
  const hasPlan = useSession((s) => s.plan !== null);
  // Closed with its owner (the top bar), so a project opens with it closed.
  useEffect(() => () => projectSettingsStore.getState().close(), []);
  if (!hasPlan) return null;
  const store = projectSettingsStore.getState();
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? store.openAt(section) : store.close())}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("projectSettings.title")}</DialogTitle>
          <DialogDescription>{t("projectSettings.description")}</DialogDescription>
        </DialogHeader>
        <Tabs
          orientation="vertical"
          value={section}
          onValueChange={(value) => store.setSection(value as ProjectSettingsSectionId)}
          className="items-start gap-4"
        >
          <TabsList variant="line" aria-label={t("projectSettings.sections")} className="w-32 shrink-0">
            {PROJECT_SETTINGS_SECTIONS.map(({ id, label }) => (
              <TabsTrigger key={id} value={id}>
                {t(label)}
              </TabsTrigger>
            ))}
          </TabsList>
          {PROJECT_SETTINGS_SECTIONS.map(({ id, Component }) => (
            <TabsContent key={id} value={id} className="min-w-0">
              <Component />
            </TabsContent>
          ))}
        </Tabs>
        <DialogFooter>
          <Button onClick={() => store.close()}>{t("projectSettings.done")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
