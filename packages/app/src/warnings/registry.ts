import type { CableKind, MeterId, Plan, Warning } from "@wirepath/engine";
import { meterName } from "../circuits/protection.ts";
import { t } from "../messages/t.ts";
import { createElement } from "react";
import { pickCables } from "../routing/pickCables.ts";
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
/** Watts as kW with one decimal, for Warning texts: 2900 → "2.9". */
const kW = (watts: unknown) => (Number(watts) / 1000).toFixed(1);

export const WARNING_UI: WarningUiRegistry = {
  "no-main-board": {
    // Arms the Device tool with the catalog's main board type.
    action: (_entry, session) => {
      const board = session.plan?.catalog.deviceTypes.find((d) => d.kind === "board");
      if (board !== undefined) deviceOptions.getState().setType(board.id);
      session.setTool("device");
    },
    fix: "warningFix.no-main-board",
    board: "page",
  },
  // The row selects the boards (and pans to them).
  "more-than-one-board": { fix: "warningFix.more-than-one-board", board: "page" },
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
    action: pickWarningCables,
    params: (w) => ({ kindName: t(`cableKind.${w.params?.kind as CableKind}`) }),
  },
  "cable-too-few-cores": { marked: false, action: pickWarningCables },
  "switch-on-two-circuits": { marked: false },
  // Splitting (#268): a Circuit Warning, shown on its card; its "Split circuit" fix comes with #274.
  "locked-order-over-limit": {
    marked: false,
    screen: "circuits",
    params: (w) => {
      const p = w.params ?? {};
      return {
        over:
          p.limit === "outlets"
            ? t("warning.locked-order-over-limit.outlets", {
                outlets: p.outlets ?? 0,
                maxOutlets: p.maxOutlets ?? 0,
              })
            : t("warning.locked-order-over-limit.load", { loadKW: kW(p.loadW), limitKW: kW(p.limitW) }),
      };
    },
  },
  // Protection (#270): a dedicated Circuit whose load needs more than B25 (red, Safety); on its card.
  "no-catalog-cable": {
    marked: false,
    screen: "circuits",
    params: (w) => {
      const p = w.params ?? {};
      return { loadKW: kW(p.loadW), limitKW: kW(p.limitW) };
    },
  },
  // Rule checks (#274). Circuit Warnings show on their card and in the Circuit's Inspector; a row
  // goes to the Circuits page with the Circuit picked.
  "breaker-vs-cross-section": { marked: false, screen: "circuits" },
  "voltage-drop": { marked: false, screen: "circuits" },
  "assessed-load-vs-breaker": {
    marked: false,
    screen: "circuits",
    params: (w) => ({ loadKW: kW(w.params?.loadW), limitKW: kW(w.params?.limitW) }),
  },
  "outlets-per-circuit": { marked: false, screen: "circuits" },
  "rcd-30ma": { marked: false, screen: "circuits" },
  // Meter and RCD Warnings: board notes on the Meter's board strip (their `objectIds` start with
  // the Meter's id); a row goes to the Circuits page.
  "main-fuse-exceeded": {
    board: "meter",
    marked: false,
    screen: "circuits",
    params: (w) => {
      const phase = String(w.params?.phase ?? "");
      return {
        where:
          phase === ""
            ? t("protection.meterTitle", { meter: meterParam(w) })
            : t("protection.meterPhaseTitle", { meter: meterParam(w), phase }),
      };
    },
  },
  "phase-imbalance": {
    board: "meter",
    marked: false,
    screen: "circuits",
    params: (w) => ({ meterName: meterParam(w) }),
  },
  "meter-without-rcd": {
    board: "meter",
    marked: false,
    screen: "circuits",
    params: (w) => ({ meterName: meterParam(w) }),
  },
  "rcd-only-one": { board: "meter", marked: false, screen: "circuits" },
  "rcd-too-many": { board: "meter", marked: false, screen: "circuits" },
  "rcd-lights-sockets-share": { board: "meter", marked: false, screen: "circuits" },
  // IP rating: a ring round the device; the row selects it on the plan.
  "ip-rating-by-room-type": { marker: deviceMarker },
};

/** A Meter Warning's Meter, by name ("Main", "H-tariff"). */
function meterParam(w: Warning): string {
  return meterName(String(w.params?.meter ?? "main") as MeterId);
}

/** A board note: a Warning about a Meter's section of the board, shown on that Meter's strip. */
export const isBoardNote = (entry: WarningEntry): boolean => entry.ui?.board === "meter";

/** Picks the Warning's cables (see `pickCables`). */
function pickWarningCables(entry: WarningEntry, session: { readonly plan: Plan | null }): void {
  if (session.plan !== null) pickCables(session.plan, entry.warning.objectIds);
}

/** Picks the Waypoints a Warning names, at the spot of the first. */
function pickWaypoints(entry: WarningEntry, session: { readonly plan: Plan | null }): void {
  const waypoints = session.plan?.waypoints ?? [];
  const p = waypoints.find((w) => entry.warning.objectIds.includes(w.id))?.position;
  if (p === undefined) return;
  const ids = waypoints.filter((w) => sameSpot(w.position, p)).map((w) => w.id);
  pickRoute({ kind: "waypoint", id: ids[0]!, ids });
}
