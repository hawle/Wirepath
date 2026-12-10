import { z } from "zod";
import { Point3 } from "./schema.ts";

/*
 * Derived tier (ADR-0003): recomputed on load, never part of Plan, never written to plan.json.
 * The types live here; `derive` (derive.ts) computes them.
 */

export const ConductorRole = z.enum(["L", "L1", "L2", "L3", "N", "PE", "Ls", "Lp", "traveler"]);

/** A core's insulation colour (HD 308, research note hu-cable-types.md section 4). */
export const ConductorColour = z.enum(["brown", "blue", "green-yellow", "black", "grey"]);

/**
 * One per core of a Cable, Spare cores included (a Spare core has no role). ID:
 * `conductor:<cable body>:<role or spare>:<n>`. Derived by `conductors(plan)` (conductors.ts).
 */
export const Conductor = z.object({
  id: z.string(),
  cableId: z.string(),
  /** Position in the cable's list, 1-based: roles in core order, then Spare cores. */
  core: z.int().positive(),
  /** Absent for a Spare core. */
  role: ConductorRole.optional(),
  spare: z.boolean(),
  colour: ConductorColour,
  /** The number printed on a numbered black core of a 7-core or bigger Sheathed cable. */
  number: z.int().positive().optional(),
  /** The colour a numbered core is marked with: blue on the N core. */
  mark: ConductorColour.optional(),
  /** How the installer finds the core: its colour name, or "1 · N (mark blue)" on a numbered core. */
  label: z.string(),
  crossSectionMm2: z.number().positive(),
});

const Connector = z.enum(["wago-2", "wago-3", "wago-5", "terminal"]);

/** Where Conductors are joined. ID: `joint:<location>:<circuit>:<n>`. */
export const Joint = z.object({
  id: z.string(),
  /** A Box ID, or a Device ID for a joint at device terminals. */
  location: z.string(),
  conductorIds: z.array(z.string()),
  connector: Connector,
});

export const Warning = z.object({
  ruleId: z.string(),
  severity: z.enum(["info", "warning", "error"]),
  objectIds: z.array(z.string()),
  /** Values the UI's message catalog fills into the text for `ruleId`. */
  params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
  /** English fallback text. */
  message: z.string(),
  suggestedFix: z.string().optional(),
});

export const RouteSummary = z.object({
  totalLengthMm: z.int().nonnegative(),
  lengthByCircuitMm: z.record(z.string(), z.int().nonnegative()),
  trunkLengthMm: z.int().nonnegative(),
  drillPoints: z.array(Point3),
});

export type ConductorColour = z.infer<typeof ConductorColour>;
export type ConductorRole = z.infer<typeof ConductorRole>;
export type Conductor = z.infer<typeof Conductor>;
export type Joint = z.infer<typeof Joint>;
export type Warning = z.infer<typeof Warning>;
export type RouteSummary = z.infer<typeof RouteSummary>;

/**
 * Everything `derive` recomputes from a Plan. Milestone 2 derives Warnings only; Conductors,
 * Joints and the Route summary join as their milestones compute them. The BOM is its own derived
 * function, `bom(plan)` (bom/bom.ts), so Warnings do not wait on it.
 */
export interface Derived {
  warnings: Warning[];
}
