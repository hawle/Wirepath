import { createStore, useStore } from "zustand";
import type { ProjectSettingsSectionId } from "./sections.ts";

/** Whether Project settings is open, and at which section. Session only. */
export interface ProjectSettingsState {
  readonly open: boolean;
  readonly section: ProjectSettingsSectionId;
  /** Open the dialog, at a section (the first one when none is given). */
  openAt(section?: ProjectSettingsSectionId): void;
  setSection(section: ProjectSettingsSectionId): void;
  close(): void;
}

export const projectSettingsStore = createStore<ProjectSettingsState>()((set) => ({
  open: false,
  section: "routing",
  openAt: (section = "routing") => set({ open: true, section }),
  setSection: (section) => set({ section }),
  close: () => set({ open: false }),
}));

export const useProjectSettings = <T>(selector: (s: ProjectSettingsState) => T): T =>
  useStore(projectSettingsStore, selector);
