import type { CableKind, Plan } from "@wirepath/engine";
import { t } from "../messages/t.ts";
import { createElement } from "react";
import { pickRoute } from "../routing/pickRoute.ts";
import { routingStore } from "../routing/routingStore.ts";
import { sameSpot } from "../routing/pins.ts";
import type { WarningEntry } from "./types.ts";
import { areaOutsideMarker } from "../attic/areaOutsideMarker.tsx";
import { deviceOptions } from "../tools/device/state.ts";
import { view3dStore } from "../view3d/view3dStore.ts";
import { underlayStore } from "../underlay/underlayStore.ts";
import { CheckMeasurementMarker } from "./CheckMeasurementMarker.tsx";
import { deviceMarker } from "./deviceMarker.tsx";
import { openingMarker } from "./openingMarker.tsx";
import type { WarningUiRegistry } from "./types.ts";
import { roomNotEnclosedMarker } from "./roomNotEnclosedMarker.tsx";
import { unpairedMarker } from "./unpairedMarker.tsx";

/**
 * The one place the UI learns about a Warning rule. The engine's `derive` raises Warnings by
 * `ruleId`; a ticket that adds a rule adds here, keyed by that `ruleId`:
 *
 * - `marker`: the canvas marker in the rule's own style (amber stretch, dashed room outline,
 *   device ring, amber Opening outline), drawn for the active Level and mode only.
 * - `action`: what the row does instead of select-and-pan (arm a tool, open Calibrate).
 * - `mode`: the view the Warning shows in, when its objects do not say (roof has no eaves: Attic).
 * - `fix`, `board`: how the Circuits tab shows it with its fix (see `WarningUi`).
 * - `marked: false`: no marker on the plan or in 3D (the switch-link Warnings live on the Circuits tab).
 *
 * The text goes in `messages/en.ts` as `warning.<ruleId>`, filled from the Warning's `params`.
 */
export const WARNING_UI: WarningUiRegistry = {
  "no-main-board": {
    // Arms the Device tool with the catalog's main board type.
    action: (_entry, session) => {
      const board = session.plan?.catalog.deviceTypes.find((d) => d.kind === "board");
      if (board !== undefined) deviceOptions.getState().setType(board.id);
      session.setTool("device");
    },
    fix: "warningFix.no-main-board",
    board: true,
  },
  // The row selects the boards (and pans to them).
  "more-than-one-board": { fix: "warningFix.more-than-one-board", board: true },
  "check-measurement-off": {
    marker: (_entry, { plan, levelId, scale }) =>
      createElement(CheckMeasurementMarker, { plan, levelId, scale }),
    // Opens Calibrate on the check measurement.
    action: (_entry, session) => {
      underlayStore.getState().setTarget("check");
      session.setTool("calibrate");
    },
  },
  "unpaired-wall-face": { marker: unpairedMarker },
  // The three Opening rules: the row selects the Opening(s) and pans to them; the canvas outlines them in amber.
  "opening-straddles-walls": { marker: openingMarker },
  "openings-overlap": { marker: openingMarker },
  "opening-taller-than-room": { marker: openingMarker },
  // The row goes to the Level's attic and arms the Eave face tool.
  "roof-no-eaves": { mode: "attic", action: (_entry, session) => session.setTool("eave") },
  // The roof is not drawn, so the row shows the roof (and every Level) in 3D and frames it; a Level is not selectable.
  "roof-too-steep": {
    action: (entry, session) => {
      session.clearSelection();
      const levelId = entry.warning.objectIds[0];
      if (levelId !== undefined) view3dStore.getState().revealRoof(levelId);
    },
  },
  "room-not-enclosed": { marker: roomNotEnclosedMarker },
  // The row selects the area (it is an Attic area, so it shows in Attic mode) and the area is outlined.
  "attic-area-outside-building": { mode: "attic", marker: areaOutsideMarker },
  // A ring round the device; the row selects the device (and pans to it).
  "device-outside-room": { marker: deviceMarker },
  "device-in-opening": { marker: deviceMarker },
  // Switch links (#178): no marker on the plan or in 3D (as in the prototype), and a row selects
  // the device. A Circuits card counts them in one note with Link switches and Add switch
  // (circuits/SwitchNote.tsx), and the diagram tags the light "no switch".
  "light-not-switched": { marked: false },
  "switch-gang-unlinked": { marked: false },
  // Drag and pin (#190): the ◆ is the marker (red in a Keep-out area); the row picks the Waypoint,
  // whose Inspector shows the Warning with its fix, Delete Waypoint.
  "route-through-keep-out": { marked: false, action: pickWaypoints },
  "waypoint-has-no-cable": { marked: false, action: pickWaypoints },
  // Cable types (#260): the row picks the cable, whose Inspector row shows its type and lock. The
  // switch on two Circuits selects the switch.
  "cable-core-overflow": {
    marked: false,
    action: pickCables,
    params: (w) => ({ kindName: t(`cableKind.${w.params?.kind as CableKind}`) }),
  },
  "cable-too-few-cores": { marked: false, action: pickCables },
  "switch-on-two-circuits": { marked: false },
};

/**
 * Picks the Warning's cables on their first Route leg (unrouted: at their box) and isolates the
 * first, so the Inspector shows its type. Turns Routes on.
 */
function pickCables(entry: WarningEntry, session: { readonly plan: Plan | null }): void {
  const plan = session.plan;
  if (plan === null) return;
  const ids = entry.warning.objectIds.filter((id) => plan.cables.some((c) => c.id === id));
  const cable = plan.cables.find((c) => c.id === ids[0]);
  if (cable === undefined) return;
  const legId = plan.routes.find((r) => r.cableId === cable.id)?.legIds[0];
  const leg = plan.routeLegs.find((l) => l.id === legId);
  const boxId = [cable.from, cable.to].find((id) => plan.boxes.some((b) => b.id === id));
  if (leg === undefined && boxId === undefined) return;
  routingStore.getState().setRoutesOn(true);
  pickRoute(
    leg === undefined
      ? { kind: "box", id: boxId! }
      : { kind: "run", legId: leg.id, a: leg.path[0]!, b: leg.path[1]!, cableIds: ids },
  );
  routingStore.getState().toggleIsolatedCable(cable.id);
}

/** Picks the Waypoints a Warning names, at the spot of the first. */
function pickWaypoints(entry: WarningEntry, session: { readonly plan: Plan | null }): void {
  const waypoints = session.plan?.waypoints ?? [];
  const p = waypoints.find((w) => entry.warning.objectIds.includes(w.id))?.position;
  if (p === undefined) return;
  const ids = waypoints.filter((w) => sameSpot(w.position, p)).map((w) => w.id);
  pickRoute({ kind: "waypoint", id: ids[0]!, ids });
}
