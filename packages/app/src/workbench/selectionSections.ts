import type { Plan } from "@wirepath/engine";
import { createElement, type ComponentType } from "react";
import { AtticAreaSection } from "../attic/AtticAreaSection.tsx";
import { OutdoorSection } from "../outdoor/OutdoorSection.tsx";
import { RoomSection } from "../rooms/RoomSection.tsx";
import type { SelectionItem } from "../session/selection.ts";
import { useSession } from "../session/store.ts";
import { DeviceGroupSection, isGroupSelection } from "../devices/DeviceGroupSection.tsx";
import { DeviceSection, isDeviceSelection } from "../devices/DeviceSection.tsx";
import { DividerSection } from "../tools/divider/DividerSection.tsx";
import { isOpeningSelection, OpeningSection } from "../tools/opening/OpeningSection.tsx";
import { FaceSection } from "./selection/FaceSection.tsx";
import { WallSection } from "./selection/WallSection.tsx";

/** The inspector's panel for a kind of selection. */
export interface SelectionSection {
  /** Unique; also the React key. */
  readonly id: string;
  /** Whether this section shows the selection (in the Plan on screen). */
  readonly matches: (selection: readonly SelectionItem[], plan: Plan) => boolean;
  /** Reads the selection from the session store, renders a `<section>` (or nothing). */
  readonly Component: ComponentType;
}

/** Exactly one object of `kind` is selected. */
export const one =
  (kind: SelectionItem["kind"]) =>
  (selection: readonly SelectionItem[]): boolean =>
    selection.length === 1 && selection[0]!.kind === kind;

/** Exactly one room is selected (not the Outdoor area, which has its own section). */
const oneRoom = (selection: readonly SelectionItem[], plan: Plan): boolean =>
  one("space")(selection) && plan.spaces.some((s) => s.id === selection[0]!.id && s.kind === "room");

function SelectedRoom() {
  const id = useSession((s) => s.selection[0]?.id);
  return id === undefined ? null : createElement(RoomSection, { spaceId: id });
}

const oneOutdoor = (selection: readonly SelectionItem[], plan: Plan): boolean =>
  one("space")(selection) && plan.spaces.some((s) => s.id === selection[0]!.id && s.kind === "outdoor");

function SelectedOutdoor() {
  const id = useSession((s) => s.selection[0]?.id);
  return id === undefined ? null : createElement(OutdoorSection, { spaceId: id });
}

function SelectedAtticArea() {
  const id = useSession((s) => s.selection[0]?.id);
  return id === undefined ? null : createElement(AtticAreaSection, { areaId: id });
}

/**
 * The inspector's panels for a selection; the first that matches it is shown, and a selection
 * none matches is listed by kind and ID. To add one (devices, dividers, the Outdoor area), write
 * a component that renders a `<section className={styles.panel}>` named by its heading and add a
 * line here.
 */
export const SELECTION_SECTIONS: readonly SelectionSection[] = [
  { id: "deviceGroup", matches: isGroupSelection, Component: DeviceGroupSection },
  { id: "device", matches: isDeviceSelection, Component: DeviceSection },
  { id: "openings", matches: isOpeningSelection, Component: OpeningSection },
  { id: "room", matches: oneRoom, Component: SelectedRoom },
  { id: "outdoor", matches: oneOutdoor, Component: SelectedOutdoor },
  { id: "face", matches: one("face"), Component: FaceSection },
  { id: "wall", matches: one("wall"), Component: WallSection },
  { id: "divider", matches: one("divider"), Component: DividerSection },
  { id: "atticArea", matches: one("attic-area"), Component: SelectedAtticArea },
];
