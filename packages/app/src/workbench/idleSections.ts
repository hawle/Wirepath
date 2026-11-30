import type { ComponentType } from "react";
import type { Mode } from "../keymap/registry.ts";
import { LevelSection } from "./LevelSection.tsx";
import { UnderlaySection } from "../underlay/UnderlaySection.tsx";
import { ToolSection } from "./ToolSection.tsx";

/** One panel of the inspector shown when nothing is selected. */
export interface InspectorSection {
  /** Unique; also the React key. */
  readonly id: string;
  /** The modes the section is shown in; all of them when left out. */
  readonly modes?: readonly Mode[];
  /** Reads what it needs from the session store, renders a `<section>` (or nothing). */
  readonly Component: ComponentType;
}

/**
 * The sections of the inspector with nothing selected, top to bottom. To add one, write a
 * component that renders a `<section className={styles.panel}>` and add a line here: the tool
 * catalog (Opening and Device types) after the tool, the Underlay with `modes: ["floor"]`, and
 * the roof and attic with `modes: ["attic"]`.
 */
export const IDLE_SECTIONS: readonly InspectorSection[] = [
  { id: "tool", Component: ToolSection },
  { id: "level", Component: LevelSection },
  { id: "underlay", modes: ["floor"], Component: UnderlaySection },
];
