import type { BomSettings, Plan } from "../schema.ts";
import { cableSection, type CableSection } from "./cables.ts";
import { conduitSection, type ConduitSection } from "./conduit.ts";
import { devicesSection, type DevicesSection } from "./devices.ts";
import { jointsSection, type JointsSection } from "./joints.ts";
import { boxesAndJoints, boxesAndJointsOf } from "../joints.ts";
import { drillSection, type DrillSection } from "./drills.ts";
import { protectionSection, type ProtectionSection } from "./protection.ts";
import { routedCables, type UnroutedCable } from "./routed.ts";
import { segmentSection, type SegmentSection } from "./segments.ts";

/*
 * The bill of materials (PRD #256 stories 15–33, spec "Bill of materials"): derived tier
 * (ADR-0003), computed from the Plan's saved routes, never saved. Unrouted cables are left out of
 * every total and listed in `unrouted`; there are no estimated lengths.
 *
 * Each BOM section is one field here, computed by its own function from `routedCables(plan)` and
 * the settings. To add a section: write `<name>Section(plan, routed, settings)` in its own module,
 * add its field to `Bom` and one line in `bom()`. Its total, if it has one, lives in the section.
 */

export interface Bom {
  /** The project's BOM settings the numbers were computed with (Project settings → BOM). */
  readonly settings: BomSettings;
  /** Every cable in the Plan, routed or not ("From the current routes: 43 cables, 1 not routed"). */
  readonly cableCount: number;
  /** Cables with no route, in BOM order: left out of every total. */
  readonly unrouted: readonly UnroutedCable[];
  readonly cable: CableSection;
  readonly conduit: ConduitSection;
  readonly segments: SegmentSection;
  readonly devices: DevicesSection;
  readonly joints: JointsSection;
  readonly drills: DrillSection;
  /** Per Meter, the board parts from the protection suggestion. */
  readonly protection: ProtectionSection;
}

const cache = new WeakMap<Plan, Bom>();

/** The Plan's BOM. Cached per Plan value; pure and the same for the Plan's arrays in any order. */
export function bom(plan: Plan): Bom {
  const cached = cache.get(plan);
  if (cached !== undefined) return cached;
  const settings = plan.bomSettings;
  const routed = routedCables(plan);
  const segments = segmentSection(plan, routed, settings);
  const wiring =
    routed.unrouted.length === 0
      ? boxesAndJoints(plan)
      : boxesAndJointsOf(plan, new Set(routed.cables.map((c) => c.cable.id)));
  const result: Bom = {
    settings,
    cableCount: plan.cables.length,
    unrouted: routed.unrouted,
    cable: cableSection(plan, routed, settings),
    conduit: conduitSection(plan, segments.segments, settings),
    segments,
    devices: devicesSection(plan, wiring),
    joints: jointsSection(plan, wiring),
    drills: drillSection(plan, segments.segments),
    protection: protectionSection(plan),
  };
  cache.set(plan, result);
  return result;
}
