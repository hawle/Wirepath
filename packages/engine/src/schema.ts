import { z } from "zod";

/** Lengths and positions are integer millimetres. */
const mm = z.int();

export const SCHEMA_VERSION = 1;

export const Roof = z.object({
  kind: z.enum(["gable", "flat"]),
  pitchDegrees: z.number().min(0).max(90),
  /** Axis the ridge runs along. */
  ridgeAxis: z.enum(["x", "y"]),
  /** Ridge position on the other axis, in mm. */
  ridgeOffsetMm: mm,
});

export const Level = z.object({
  id: z.string().regex(/^level-[1-9]\d*$/),
  name: z.string(),
  elevationMm: mm,
  ceilingHeightMm: mm.positive(),
  roof: Roof.optional(),
});

export const Supply = z.object({
  phases: z.union([z.literal(1), z.literal(3)]),
  voltageV: z.int().positive(),
  mainFuseA: z.int().positive(),
});

export const Defaults = z.object({
  ceilingHeightMm: mm.positive(),
  wallThicknessMm: mm.positive(),
});

export const Preferences = z.object({
  /** Keep 1.5 mm² and 2.5 mm² circuits in separate Room junction boxes. */
  noMixingCrossSections: z.boolean(),
  /** Run a neutral to every switch. */
  neutralAtSwitch: z.boolean(),
});

/** Last issued number per object type (never decreases; deleted numbers are not reused). */
export const Counters = z.record(z.string(), z.int().nonnegative());

/** The Working state: the content of plan.json. Key order here is the serialized key order. */
export const Plan = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  name: z.string(),
  supply: Supply,
  defaults: Defaults,
  preferences: Preferences,
  counters: Counters,
  levels: z.array(Level),
  /** ID of the Snapshot the Working state last came from (saved or restored); absent before the first Snapshot. */
  lastSnapshotId: z.string().regex(/^snap-[1-9]\d*$/).optional(),
});

export type Roof = z.infer<typeof Roof>;
export type Level = z.infer<typeof Level>;
export type Plan = z.infer<typeof Plan>;
