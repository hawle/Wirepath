import type { ComponentType } from "react";
import { LevelsUpTo, RoofToggle, AtticAreasToggle } from "../../view3d/controls.tsx";
import { RoutesToggle } from "../../routing/RoutesToggle.tsx";
import { CircuitLegend, CircuitsPeekLine, useLegendCanOpen } from "../../circuits/CircuitLegend.tsx";
import { IsolateToggle } from "./IsolateToggle.tsx";

/**
 * What the bottom drawer holds. Later tickets add to these lists; the drawer itself stays as it is.
 *
 * - `PEEK_ITEMS`: the controls in the 48 px peek, left to right. The Routes toggle goes first
 *   (PRD #172 story 4: Routes, Roof, Isolate, Show Levels up to …).
 * - `PEEK_LINE`: what fills the rest of the peek row after a divider: the Circuits line
 *   ("Circuits ●●● all 21 shown"). Null shows nothing.
 * - `DRAWER_BODY`: what the drawer shows when it is pulled open: the Circuit legend. While it is
 *   null the drawer only peeks. Its `useCanOpen` says whether it can open now (the legend needs
 *   Routes on); the line opens the drawer with `layoutStore.getState().setDrawerOpen(true)`.
 */
export interface DrawerItem {
  readonly id: string;
  readonly Component: ComponentType;
}

export interface DrawerBody extends DrawerItem {
  readonly useCanOpen: () => boolean;
}

export const PEEK_ITEMS: readonly DrawerItem[] = [
  { id: "routes", Component: RoutesToggle },
  { id: "roof", Component: RoofToggle },
  { id: "attic-areas", Component: AtticAreasToggle },
  { id: "isolate", Component: IsolateToggle },
  { id: "levels", Component: LevelsUpTo },
];

export const PEEK_LINE: DrawerItem | null = { id: "circuits", Component: CircuitsPeekLine };

export const DRAWER_BODY: DrawerBody | null = {
  id: "legend",
  Component: CircuitLegend,
  useCanOpen: useLegendCanOpen,
};
