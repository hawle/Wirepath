import type { Plan } from "./schema.ts";
import { EditError, type EditHandler, type EditHandlers } from "./edits/common.ts";
import { atticAreaEdits } from "./edits/attic-areas.ts";
import { circuitEdits } from "./edits/circuits.ts";
import { cableEdits } from "./edits/cables.ts";
import { catalogEdits } from "./edits/catalog.ts";
import { deviceEdits } from "./edits/devices.ts";
import { deviceGroupArrangementEdits } from "./edits/device-group-arrangement.ts";
import { deviceGroupMembershipEdits } from "./edits/device-group-membership.ts";
import { faceSizeEdits } from "./edits/face-sizes.ts";
import { floorThicknessEdits } from "./edits/floor-thickness.ts";
import { levelEdits } from "./edits/levels.ts";
import { openingEdits } from "./edits/openings.ts";
import { pointEdits } from "./edits/points.ts";
import { projectSettingsEdits } from "./edits/project-settings.ts";
import { protectionEdits } from "./edits/protection.ts";
import { roofEdits } from "./edits/roof.ts";
import { roomDividerEdits } from "./edits/room-dividers.ts";
import { routeEdits } from "./edits/routes.ts";
import { spaceEdits } from "./edits/spaces.ts";
import { switchLinkEdits } from "./edits/switch-links.ts";
import { wiringOrderEdits } from "./edits/wiring-order.ts";
import { underlayEdits } from "./edits/underlays.ts";
import { wallFaceEdits } from "./edits/wall-faces.ts";
import { wallJoinEdits } from "./edits/wall-joins.ts";
import { waypointEdits } from "./edits/waypoints.ts";
import { withoutLoneGroups } from "./device-groups.ts";
import { mergeCounters } from "./snapshot.ts";
import { withTopology } from "./topology.ts";

/*
 * Every change to a Plan is an edit: plain data with a `type`, applied by `applyEdit`.
 *
 * To add an edit kind, write one handler in the `src/edits/` file of the objects it changes
 * (or a new file there, spread into EDITS below). The handler is the whole definition: its
 * name is the edit's `type`, its second parameter is the edit's data, and the `Edit` union
 * picks both up. Handlers must not mutate the Plan, should share every part they leave
 * unchanged, and throw EditError to refuse. Each enforces its own rules; the full
 * validatePlan runs on load and save only. After every handler, `applyEdit` proposes the cable
 * topology again (topology.ts) when the edit changed what it reads, so no handler does that itself.
 */
const EDITS = {
  ...levelEdits,
  ...floorThicknessEdits,
  ...underlayEdits,
  ...catalogEdits,
  ...circuitEdits,
  ...switchLinkEdits,
  ...wiringOrderEdits,
  ...cableEdits,
  ...projectSettingsEdits,
  ...protectionEdits,
  ...spaceEdits,
  ...wallFaceEdits,
  ...wallJoinEdits,
  ...roofEdits,
  ...openingEdits,
  ...atticAreaEdits,
  ...pointEdits,
  ...deviceEdits,
  ...deviceGroupArrangementEdits,
  ...deviceGroupMembershipEdits,
  ...roomDividerEdits,
  ...faceSizeEdits,
  ...routeEdits,
  ...waypointEdits,
} satisfies EditHandlers;

type Handlers = typeof EDITS;
type DataOf<H> = H extends EditHandler<infer Data> ? Data : never;

/** One edit of each kind, by `type`; edit types must be unique across the handler files. */
type SingleEdit = { [K in keyof Handlers]: { type: K } & DataOf<Handlers[K]> }[keyof Handlers];

/** Several edits applied in order as one: all of them, or none when any is refused. */
export interface BatchEdit {
  type: "batch";
  edits: Edit[];
}

/** A change to a Plan, as plain data. */
export type Edit = SingleEdit | BatchEdit;

/**
 * Apply an edit and return the new Plan. The input Plan is never changed and the result shares
 * every part the edit leaves alone. Throws EditError when the edit is refused. After the handler,
 * the cable topology (topology.ts) is proposed again when anything it reads changed.
 */
export function applyEdit(plan: Plan, edit: Edit): Plan {
  if (edit.type === "batch") return edit.edits.reduce(applyEdit, plan);
  const handler = (EDITS as EditHandlers)[edit.type];
  if (handler === undefined) throw new EditError(`unknown edit type: ${edit.type}`);
  const handled = handler(plan, edit);
  // A Device group left with one member (the others deleted) is gone; the device stays put.
  const next = handled.deviceGroups === plan.deviceGroups ? handled : withoutLoneGroups(handled);
  return topologyInputChanged(plan, next) ? withTopology(next) : next;
}

/** The parts of a Plan the topology reads. */
const topologyInputChanged = (before: Plan, after: Plan) =>
  before.devices !== after.devices ||
  before.spaces !== after.spaces ||
  before.circuitGroups !== after.circuitGroups ||
  before.circuits !== after.circuits ||
  // Meters and their phases.
  before.meters !== after.meters ||
  // RCD groups: their ratings and locks.
  before.rcdGroups !== after.rcdGroups ||
  before.catalog !== after.catalog ||
  // Boxes, order and Cables (wiring.ts) also read where things are.
  before.boxes !== after.boxes ||
  before.openings !== after.openings ||
  before.wallFaces !== after.wallFaces ||
  before.walls !== after.walls ||
  before.levels !== after.levels ||
  before.switchedOutputs !== after.switchedOutputs ||
  // A cable type the user picked or unlocked.
  before.cables !== after.cables ||
  before.preferences !== after.preferences ||
  // The Outlet limit, the load margin and the Diversity factors split Circuits (confirming a rule
  // changes no number).
  ruleNumbersChanged(before.ruleSet, after.ruleSet);

const ruleNumbersChanged = (before: Plan["ruleSet"], after: Plan["ruleSet"]) => {
  if (before === after) return false;
  const { confirmed: _before, ...beforeNumbers } = before;
  const { confirmed: _after, ...afterNumbers } = after;
  return (Object.keys(afterNumbers) as (keyof typeof afterNumbers)[]).some(
    (key) => beforeNumbers[key] !== afterNumbers[key],
  );
};

/**
 * The undo path: the Plan to put in place of `current` when undoing (or redoing) to `target`.
 * It has `target`'s content, but keeps `current`'s bookkeeping: ID counters never go down, so
 * no ID is issued twice, and the Snapshot the Working state came from stays. Returns `target`
 * itself when it already has both.
 */
export function restorePlan(current: Plan, target: Plan): Plan {
  const counters = mergeCounters(target.counters, current.counters);
  const raised = Object.entries(counters).some(([type, n]) => target.counters[type] !== n);
  if (!raised && target.lastSnapshotId === current.lastSnapshotId) return target;
  const { lastSnapshotId: _target, ...content } = target;
  return {
    ...content,
    counters: raised ? counters : target.counters,
    ...(current.lastSnapshotId === undefined ? {} : { lastSnapshotId: current.lastSnapshotId }),
  };
}

export { EditError };
