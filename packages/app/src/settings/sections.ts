import type { ComponentType } from "react";
import type { MessageKey } from "../messages/t.ts";
import { RoutingSettingsSection } from "../routing/RoutingSettingsSection.tsx";
import { BomSettingsSection } from "./BomSettingsSection.tsx";

/**
 * The sections of Project settings, in the order the dialog lists them. To add one (Rules, Supply),
 * write its component, add its id to `ProjectSettingsSectionId` and one entry here, with its tab
 * label in `messages/en.ts`. Every change a section makes is one Plan edit (one undo step).
 */
export type ProjectSettingsSectionId = "routing" | "bom";

export interface ProjectSettingsSection {
  readonly id: ProjectSettingsSectionId;
  readonly label: MessageKey;
  readonly Component: ComponentType;
}

export const PROJECT_SETTINGS_SECTIONS: readonly ProjectSettingsSection[] = [
  { id: "routing", label: "projectSettings.routing", Component: RoutingSettingsSection },
  { id: "bom", label: "projectSettings.bom", Component: BomSettingsSection },
];
