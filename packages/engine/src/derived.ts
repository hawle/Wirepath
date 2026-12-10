import { z } from "zod";
import type { Edit } from "./edit.ts";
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

/** A Wago lever connector by its number of slots: 221-412, 221-413, 221-415. */
export const WagoSize = z.union([z.literal(2), z.literal(3), z.literal(5)]);

/**
 * Where the conductors of one Circuit and one role meet in a box (PRD #256 stories 11–13). ID:
 * `joint:<location>:<circuit>:<n>`. Derived by `boxesAndJoints(plan)` (joints.ts), never saved.
 */
export const Joint = z.object({
  id: z.string(),
  /** The box it is in (a Room junction box or a derived box ID), or a ceiling light's Device ID. */
  location: z.string(),
  circuitId: z.string(),
  role: ConductorRole,
  /** The Switched output of an Ls, Lp or Traveler joint. */
  outputId: z.string().optional(),
  /** A Traveler's number within its output: Traveler 1 of one switch meets Traveler 1 of the next. */
  traveler: z.int().positive().optional(),
  /** The cable conductors that meet here (Spare cores are never joined). */
  conductorIds: z.array(z.string()),
  /** A short lead from the connector to the device's own terminal (a Deep box's third conductor). */
  lead: z.boolean(),
  /** What the connector holds: the cable conductors plus the lead. */
  conductors: z.int().positive(),
  /**
   * The Wagos: none when the conductor goes straight onto the device's terminal (or a ceiling
   * light's), one Wago-2 for a conductor capped alone, two or more linked by jumpers past 5.
   */
  wagos: z.array(WagoSize),
  jumpers: z.int().nonnegative(),
});

/**
 * One fix a Warning offers: a Plan edit the user applies with one click (one undo step). `id`
 * names the kind of fix for the UI's message catalog (`warningFix.<id>`), `label` is the English
 * fallback. A Warning offers at most two. Keep `edit` plain data: it crosses the routing Worker.
 */
export const WarningFix = z.object({
  id: z.string(),
  label: z.string(),
  /** Values the UI's message catalog fills into `warningFix.<id>`: "B10", 2.5, "RCD 2". */
  params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
  edit: z.custom<Edit>(),
});

export const Warning = z.object({
  ruleId: z.string(),
  severity: z.enum(["info", "warning", "error"]),
  objectIds: z.array(z.string()),
  /** Values the UI's message catalog fills into the text for `ruleId`. */
  params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
  /** English fallback text. */
  message: z.string(),
  /** What the user can do about it: at most two fixes, each one Plan edit. Absent: none to offer. */
  suggestedFix: z.array(WarningFix).max(2).optional(),
  /**
   * From a `verify` rule the project has not confirmed (glossary: Unverified rule): the UI shows a
   * dashed "Unverified" tag. Absent when the rule is confirmed or needs no confirming.
   */
  unverified: z.literal(true).optional(),
});

export const RouteSummary = z.object({
  totalLengthMm: z.int().nonnegative(),
  lengthByCircuitMm: z.record(z.string(), z.int().nonnegative()),
  trunkLengthMm: z.int().nonnegative(),
  drillPoints: z.array(Point3),
});

export type WarningFix = z.infer<typeof WarningFix>;
export type ConductorColour = z.infer<typeof ConductorColour>;
export type ConductorRole = z.infer<typeof ConductorRole>;
export type Conductor = z.infer<typeof Conductor>;
export type Joint = z.infer<typeof Joint>;
export type WagoSize = z.infer<typeof WagoSize>;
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
