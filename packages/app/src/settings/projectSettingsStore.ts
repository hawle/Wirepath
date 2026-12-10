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

/** The first section of PROJECT_SETTINGS_SECTIONS (not imported: its components read this store). */
const FIRST_SECTION: ProjectSettingsSectionId = "supply";

export const projectSettingsStore = createStore<ProjectSettingsState>()((set) => ({
  open: false,
  section: FIRST_SECTION,
  openAt: (section = FIRST_SECTION) => set({ open: true, section }),
  setSection: (section) => set({ section }),
  close: () => set({ open: false }),
}));

export const useProjectSettings = <T>(selector: (s: ProjectSettingsState) => T): T =>
  useStore(projectSettingsStore, selector);
