import type { ComponentType } from "react";
import type { MessageKey } from "../messages/t.ts";
import { RoutingSettingsSection } from "../routing/RoutingSettingsSection.tsx";
import { BomSettingsSection } from "./BomSettingsSection.tsx";
import { RulesSettingsSection } from "./RulesSettingsSection.tsx";

/**
 * The sections of Project settings, in the order the dialog lists them (PRD #256: Supply, Rules,
 * BOM, Routing). The dialog opens on the first unless told. To add one (Supply),
 * write its component, add its id to `ProjectSettingsSectionId` and one entry here, with its tab
 * label in `messages/en.ts`. Every change a section makes is one Plan edit (one undo step).
 */
export type ProjectSettingsSectionId = "rules" | "bom" | "routing";

export interface ProjectSettingsSection {
  readonly id: ProjectSettingsSectionId;
  readonly label: MessageKey;
  readonly Component: ComponentType;
}

export const PROJECT_SETTINGS_SECTIONS: readonly ProjectSettingsSection[] = [
  { id: "rules", label: "projectSettings.rules", Component: RulesSettingsSection },
  { id: "bom", label: "projectSettings.bom", Component: BomSettingsSection },
  { id: "routing", label: "projectSettings.routing", Component: RoutingSettingsSection },
];
