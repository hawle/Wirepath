import { z } from "zod";

/** Lengths and positions are integer millimetres. */
const mm = z.int();

export const SCHEMA_VERSION = 3;

/** An ID of a user-created object: `<type>-<n>`. */
export const idOf = (type: string) => z.string().regex(new RegExp(`^${type}-[1-9]\\d*$`));

export const Point = z.object({ x: mm, y: mm });
export const Point3 = z.object({ x: mm, y: mm, z: mm });
const Polygon = z.array(Point).min(3);
const Polyline = z.array(Point).min(2);

/**
 * One pitch and one Knee wall height for the whole roof; a flat roof uses neither pitch nor Eave
 * faces. What the tool reads is `levelRoof` (roof.ts): this is only what the user set.
 */
export const Roof = z.object({
  kind: z.enum(["gable", "flat"]),
  pitchDegrees: z.number().min(0).max(90),
  /** Clear height at the Eave faces, measured from the attic cable plane. */
  kneeWallMm: mm,
  /**
   * The outer Wall faces of this Level that carry a roof eave, as the user picked them: Locked, so
   * wall edits keep them. Absent while the tool proposes them (`proposedEaveFaces`). The other
   * outer faces are gable ends.
   */
  eaveWallFaceIds: z.array(z.string()).optional(),
});

/** The attic cable plane's default height above the ceiling. */
export const ATTIC_CABLE_PLANE_ABOVE_CEILING_MM = 250;

export const Level = z.object({
  id: idOf("level"),
  name: z.string(),
  elevationMm: mm,
  ceilingHeightMm: mm.positive(),
  /**
   * The roof's values the user set; only the top Level has a roof. Absent there until the user
   * changes one: the tool then proposes `DEFAULT_ROOF` (see `levelRoof`).
   */
  roof: Roof.optional(),
  /**
   * Height of the attic cable plane above this Level's floor, in mm (the routers' trunk level);
   * by default 250 mm above the ceiling.
   */
  atticCablePlaneMm: mm.positive(),
});

/** The Meters a project may have, in the order Project settings → Supply and the board list them. */
export const METER_IDS = ["main", "night", "h-tariff", "other"] as const;
export const MeterId = z.enum(METER_IDS);

/**
 * One metered supply into the main board (glossary: Meter), with its own tariff, phases and main
 * fuse. Every project has the main Meter; Night, H-tariff and Other are optional, at most one each.
 * All are sections of the one main board, so cables still start there.
 */
export const Meter = z.object({
  id: MeterId,
  phases: z.union([z.literal(1), z.literal(3)]),
  mainFuseA: z.int().positive(),
});

/** The main Meter first, then the others in `METER_IDS` order, each at most once. */
export const Meters = z
  .array(Meter)
  .refine(
    (meters) =>
      meters[0]?.id === "main" &&
      meters.every((m, i) => i === 0 || METER_IDS.indexOf(meters[i - 1]!.id) < METER_IDS.indexOf(m.id)),
    {
      message: "needs the main Meter first, then Night, H-tariff and Other at most once each, in that order",
    },
  );

export const Defaults = z.object({
  ceilingHeightMm: mm.positive(),
  wallThicknessMm: mm.positive(),
});

/**
 * A Conduit type's mechanical duty (EN 61386 compression class), which names its HU grade:
 * `medium` is MÜ I (750 N), `light` MÜ II (320 N), `very-light` MÜ III (125 N).
 */
export const ConduitDuty = z.enum(["very-light", "light", "medium"]);

/**
 * The project's BOM defaults (Project settings → BOM): slack added at each end of a cable piece
 * and the waste on top. Lengths in mm, waste in percent.
 */
export const BomSettings = z.object({
  /** Slack at each box end of a piece (Room junction boxes and the boxes behind devices). */
  boxSlackMm: mm.nonnegative(),
  /** Slack at the board end of a piece. */
  boardSlackMm: mm.nonnegative(),
  /** Added on top of route + slack for every cable piece. */
  cableWastePercent: z.number().nonnegative(),
  /** Added on top of the Conduit metres per diameter. */
  conduitWastePercent: z.number().nonnegative(),
  /** Fill ratio limits (docs/reference/conduit-fill.md): one round item, two, three or more. */
  fillLimitOnePercent: z.number().positive().max(100),
  fillLimitTwoPercent: z.number().positive().max(100),
  fillLimitThreePlusPercent: z.number().positive().max(100),
  /** The Conduit grade (by duty) in the attic, on Crossings and on Ceiling runs. */
  atticConduitDuty: ConduitDuty,
  /** The Conduit grade (by duty) in Drops, Wall zones and Device stubs. */
  wallConduitDuty: ConduitDuty,
});

export const DEFAULT_BOM_SETTINGS: z.infer<typeof BomSettings> = {
  boxSlackMm: 200,
  boardSlackMm: 1000,
  cableWastePercent: 10,
  conduitWastePercent: 10,
  fillLimitOnePercent: 53,
  fillLimitTwoPercent: 31,
  fillLimitThreePlusPercent: 40,
  atticConduitDuty: "medium",
  wallConduitDuty: "light",
};

/** How a room's walls carry cables: vertical zones only, or with the upper or the lower horizontal zone. */
export const WallZoneMode = z.enum(["vertical", "vertical+upper", "vertical+lower"]);

/**
 * Weights shared by both router stages. Costs are integer mm-equivalents added per item; factors
 * are integer percent of the length cost (40 is ×0.4), so the router stays in integers.
 */
const stageWeights = {
  /** An edge already carrying another cable. */
  sharedEdgePercent: z.int().positive(),
  /** Added per Drill point. */
  drillPoint: z.int().nonnegative(),
  bend45: z.int().nonnegative(),
  bend90: z.int().nonnegative(),
};

/**
 * How the router uses attic that no Trunk, Avoid or Keep-out area covers: `neutral` at plain length
 * cost; `avoid` like an Avoid area, at its cost; `keep-out` never, except the short way from the
 * nearest Trunk or Avoid area to each Drop, priced like a Crossing.
 */
export const AtticOutsideAreas = z.enum(["neutral", "avoid", "keep-out"]);

/**
 * The router's cost table (PRD #172 "Cost model"); length itself always costs 1 per mm. The attic
 * stage also holds its two area settings (#314), so changing them re-routes everything too.
 */
export const RoutingWeights = z.object({
  attic: z.object({
    ...stageWeights,
    trunkAreaPercent: z.int().positive(),
    avoidAreaPercent: z.int().positive(),
    /** Headroom under 0.5 m. */
    headroomBelow500Percent: z.int().positive(),
    /** Headroom from 0.5 m to under 1.2 m. */
    headroomBelow1200Percent: z.int().positive(),
    /** Attic outside any area. */
    outsideAreas: AtticOutsideAreas.default("neutral"),
    /** Crossings of Avoid areas allowed; off, the router uses every drawn Avoid area like a Keep-out area. */
    allowCrossings: z.boolean().default(true),
  }),
  room: z.object(stageWeights),
});

export const DEFAULT_ROUTING_WEIGHTS: z.infer<typeof RoutingWeights> = {
  attic: {
    sharedEdgePercent: 40,
    drillPoint: 3000,
    bend45: 150,
    bend90: 300,
    trunkAreaPercent: 50,
    avoidAreaPercent: 1000,
    headroomBelow500Percent: 150,
    headroomBelow1200Percent: 120,
    outsideAreas: "neutral",
    allowCrossings: true,
  },
  room: { sharedEdgePercent: 90, drillPoint: 1500, bend45: 150, bend90: 300 },
};

export const Preferences = z.object({
  /** Keep 1.5 mm² and 2.5 mm² circuits in separate Room junction boxes. */
  noMixingCrossSections: z.boolean(),
  /** Run a neutral to every switch. */
  neutralAtSwitch: z.boolean(),
  /** How lengths are shown, and how a bare typed number is read. Lengths are always stored in mm. */
  lengthUnit: z.enum(["mm", "cm", "m"]),
  /** Edited in the Routing section of project settings; a change re-routes everything. */
  routingWeights: RoutingWeights.default(() => structuredClone(DEFAULT_ROUTING_WEIGHTS)),
  /** The project's Wall-zone mode; a room's `wallZoneMode` overrides it. */
  wallZoneDefault: WallZoneMode.default("vertical+upper"),
});

/** Last issued number per object type (never decreases; deleted numbers are not reused). */
export const Counters = z.record(z.string(), z.int().nonnegative());

export const RoomType = z.enum([
  "kitchen",
  "dining",
  "living",
  "bedroom",
  "bathroom",
  "wc",
  "hallway",
  "stairs",
  "pantry",
  "office",
  "utility",
  "laundry",
  "closet",
  "workshop",
  "garage",
  "shed",
  "outdoor",
  "other",
]);

/** Two points on the image, in pixels, and the real distance between them. */
const ImageMeasurement = z.object({ pointA: Point, pointB: Point, realLengthMm: mm.positive() });

/**
 * A Level's floor plan image: a separate file in the project folder, referenced by name. At most
 * one per Level. Placing or recalibrating it never moves the plan origin.
 */
export const Underlay = z.object({
  levelId: z.string(),
  file: z
    .string()
    .regex(/^[^/\\]+$/)
    .refine((n) => n !== "." && n !== ".." && n !== "plan.json", "invalid file name"),
  /** Sets the image's scale: real length over the pixel distance from A to B. */
  calibration: ImageMeasurement,
  /** A second known edge that verifies the calibration; absent when skipped. */
  checkMeasurement: ImageMeasurement.optional(),
  /** Where the image's top-left pixel lies in the plan, in mm. */
  offset: Point,
  /** A pixel on the image that marks the same spot on every Level (a stair, a chimney); used to align Levels. */
  alignmentPoint: Point.optional(),
  opacity: z.number().min(0).max(1),
});

/** An outline with the rooms inside it cut out as holes. */
export const Region = z.object({ outline: Polygon, holes: z.array(Polygon) });

export const Space = z.discriminatedUnion("kind", [
  z.object({
    id: idOf("space"),
    levelId: z.string(),
    kind: z.enum(["room", "attic"]),
    roomType: RoomType,
    name: z.string(),
    polygon: Region,
    /** Per-room override of the project default. */
    wallZoneMode: WallZoneMode.optional(),
  }),
  /** The Level's Outdoor area: exactly one per Level, never drawn, so it has no polygon. */
  z.object({
    id: idOf("space"),
    levelId: z.string(),
    kind: z.literal("outdoor"),
    roomType: z.literal("outdoor"),
    name: z.string(),
  }),
]);

/** One straight segment from `a` to `b`; positions along it (Openings, devices, Wall spans) are measured from `a`. */
export const WallFace = z.object({ id: idOf("wall-face"), levelId: z.string(), a: Point, b: Point });

export const RoomDivider = z.object({ id: idOf("room-divider"), levelId: z.string(), polyline: Polyline });

/**
 * How an Opening opens: hinged on its left or right jamb (seen from the face it is on), swinging
 * toward that face's side or the partner face's; or not hinged at all (passage, fixed glazing),
 * with no swing.
 */
const hinged = {
  hinge: z.enum(["left", "right"]),
  swing: z.enum(["face", "partner"]),
};
const unhinged = { hinge: z.literal("none") };

const openingFields = {
  id: idOf("opening"),
  wallFaceId: z.string(),
  /** Catalog Opening type ID; it supplies the defaults, every value below may differ from it. */
  type: z.string(),
  kind: z.enum(["door", "window"]),
  /** Along the face, from its `a`. */
  offsetMm: mm.nonnegative(),
  widthMm: mm.positive(),
  heightMm: mm.positive(),
  sillMm: mm.nonnegative(),
};

/** A door or window, positioned along a Wall face (Walls are recomputed from faces). */
export const Opening = z.discriminatedUnion("hinge", [
  z.object({ ...openingFields, ...hinged }),
  z.object({ ...openingFields, ...unhinged }),
]);

export const AtticArea = z.object({
  id: idOf("attic-area"),
  levelId: z.string(),
  kind: z.enum(["trunk", "avoid", "keep-out"]),
  polygon: Polygon,
});

export const Mount = z.enum(["wall", "ceiling", "exterior-wall"]);

/** Overrides of the catalog type's values. */
const deviceOverrides = {
  gangs: z.int().min(1).max(4).optional(),
  designLoadW: z.int().nonnegative().optional(),
  continuous: z.boolean().optional(),
  ipRating: z.int().optional(),
  dedicated: z.boolean().optional(),
  direct: z.boolean().optional(),
  ending: z.enum(["socket", "hardwired"]).optional(),
};

/**
 * A device, by mount. `spaceId` is derived from where it sits (an exterior-wall device belongs to
 * its Level's Outdoor Space), never picked by the user.
 */
export const Device = z.discriminatedUnion("mount", [
  /** Sits at the Level's ceiling, so only its plan position is stored. */
  z.object({
    id: idOf("device"),
    /** Catalog device type ID. */
    type: z.string(),
    spaceId: z.string(),
    mount: z.literal("ceiling"),
    position: Point,
    ...deviceOverrides,
  }),
  /** Attached to a Wall face, like an Opening, and moves with it. */
  z.object({
    id: idOf("device"),
    /** Catalog device type ID. */
    type: z.string(),
    spaceId: z.string(),
    mount: z.enum(["wall", "exterior-wall"]),
    wallFaceId: z.string(),
    /** Along the face, from its `a`. */
    offsetMm: mm.nonnegative(),
    /** Above the Level's floor. */
    heightMm: mm.nonnegative(),
    ...deviceOverrides,
  }),
]);

/**
 * A **Device group**'s **Alignment**, where its members sit: `horizontal` side by side along the
 * face at one height, one box apart, in one frame; `vertical` on one line (one offset), each at
 * its own height. A BOM frame's orientation takes the same values.
 */
export const DeviceGroupAlignment = z.enum(["horizontal", "vertical"]);

/**
 * Two or more wall devices on one spot (a switch above a socket, sockets side by side in one
 * frame). Members stay ordinary devices with their own type, gangs, Circuit, Device box and stored
 * position; the group only says how they sit, and its edits keep them there (device-groups.ts).
 * `deviceIds` is in slot order: along the face from its `a` (Horizontal), from the floor up
 * (Vertical). All members are wall or exterior-wall devices on one Wall face, each device is in
 * one group at most, and a group left with one member is gone (the device stays where it is).
 */
export const DeviceGroup = z.object({
  id: idOf("device-group"),
  alignment: DeviceGroupAlignment,
  deviceIds: z.array(z.string()).min(2),
});

export const Breaker = z.object({
  curve: z.enum(["B", "C"]),
  ratingA: z.int().positive(),
  poles: z.union([z.literal(1), z.literal(3)]),
});

export const CircuitGroup = z.object({
  id: idOf("circuit-group"),
  name: z.string(),
  kind: z.enum(["lights", "sockets"]),
  roomTypes: z.array(RoomType),
  breaker: Breaker,
  crossSectionMm2: z.number().positive(),
});

/**
 * A locked point a single cable's route must pass through. It is kept when its cable is gone
 * (Warning "Waypoint has no cable"), so `cableId` may name no Cable.
 */
export const Waypoint = z.object({
  id: idOf("waypoint"),
  cableId: z.string(),
  position: Point3,
  /** For a Waypoint at ceiling height that moves a Drop: the end of the cable whose Drop it moves. */
  end: z.enum(["from", "to"]).optional(),
});

export const DeviceType = z.object({
  id: z.string().min(1),
  name: z.string(),
  kind: z.enum(["board", "socket", "switch", "light", "appliance"]),
  gangs: z.int().min(1).max(4),
  designLoadW: z.int().nonnegative(),
  continuous: z.boolean(),
  ipRating: z.int(),
  dedicated: z.boolean(),
  direct: z.boolean(),
  ending: z.enum(["socket", "hardwired"]),
  phases: z.union([z.literal(1), z.literal(3)]),
  /** The curve of the MCB its dedicated Circuit gets (C for the AC unit); B when absent. */
  breakerCurve: z.enum(["B", "C"]).optional(),
  /** Where a device of this type may be placed. */
  mounts: z.array(Mount).min(1),
  /** Default height above the floor for wall and exterior-wall mounts. */
  wallHeightMm: mm.nonnegative().optional(),
});

/**
 * A cable or wire the shop sells. `sheathed` is a multi-core cable (MBCu / NYM-J), the only kind
 * the tool proposes; `single-core` is one insulated wire (MCu / H07V-U) per core, laid in conduit,
 * which the user may choose for a cable. Milestone 7 adds a data kind (Ethernet) beside them.
 */
export const CableType = z.object({
  id: z.string().min(1),
  /** Hungarian trade name first, e.g. "MBCu (NYM-J) 3×1.5". */
  name: z.string(),
  kind: z.enum(["sheathed", "single-core"]),
  cores: z.int().positive(),
  crossSectionMm2: z.number().positive(),
  /** Manufacturer-specific; drives conduit fill. */
  outerDiameterMm: z.number().positive(),
  /** What one ring (or drum) holds, in metres; the BOM rounds to it. */
  soldLengthM: z.number().positive(),
  /** True for a value not yet checked against a datasheet. */
  verify: z.boolean().optional(),
});

/**
 * A rigid PVC Conduit size the shop sells (docs/research/mu-conduit-sizes.md). MÜ I and MÜ II are
 * named by their outer Ø, MÜ III by its inner Ø, so `nominalMm` is never compared across grades:
 * fill uses `innerDiameterMm`, the drill size `outerDiameterMm`.
 */
export const ConduitType = z.object({
  id: z.string().min(1),
  /** "MÜ II 20". */
  name: z.string(),
  duty: ConduitDuty,
  nominalMm: z.number().positive(),
  innerDiameterMm: z.number().positive(),
  outerDiameterMm: z.number().positive(),
  /** One stick's length, in metres; the BOM counts sticks of it. */
  soldLengthM: z.number().positive(),
});

const openingTypeFields = {
  id: z.string().min(1),
  name: z.string(),
  kind: z.enum(["door", "window"]),
  widthMm: mm.positive(),
  heightMm: mm.positive(),
  sillMm: mm.nonnegative(),
};

export const OpeningType = z.discriminatedUnion("hinge", [
  z.object({ ...openingTypeFields, ...hinged }),
  z.object({ ...openingTypeFields, ...unhinged }),
]);

export const Catalog = z.object({
  deviceTypes: z.array(DeviceType),
  openingTypes: z.array(OpeningType),
  cableTypes: z.array(CableType),
  conduitTypes: z.array(ConduitType),
});

export const Rule = z.object({
  id: z.string().min(1),
  scope: z.enum(["circuit", "device", "route", "project"]),
  /** Name of the check function (implemented in a later milestone). */
  check: z.string(),
  params: z.record(z.string(), z.union([z.number(), z.string(), z.boolean(), z.array(z.string())])),
  message: z.string(),
  source: z.string(),
  /** True until the user confirms the reference against the standard. */
  verify: z.boolean(),
});

export const RuleSet = z.object({
  name: z.string(),
  /** Shared numeric parameters, e.g. diversity factors. */
  parameters: z.record(z.string(), z.number()),
  rules: z.array(Rule),
  /**
   * The project's own values for rule numbers, apart from the defaults above so those can show in
   * grey: keyed by parameter name (`diversitySockets`) or `<rule id>.<param>`
   * (`outlets-per-circuit.maxOutletsGeneral`). See rule-numbers.ts.
   */
  overrides: z.record(z.string(), z.number()).default({}),
  /** "RCD groups | RCBO per circuit" (Project settings → Rules): true gives every Circuit its own RCBO. */
  rcboPerCircuit: z.boolean().default(false),
  /**
   * The ids of the `verify` rules this project has confirmed (Project settings → Rules → Confirm),
   * in rule set order. A `verify` rule not listed is Unverified, and so are its Warnings.
   */
  confirmed: z.array(z.string()).default(() => []),
});

/* Accepted-result tier: recalculated by the tool, kept as last accepted. `locked` objects survive recalculation. */

/** Derived IDs (see derived-ids.ts) are plain strings: `<type>:<parts>`. */
const derivedId = (type: string) => z.string().regex(new RegExp(`^${type}:\\S+$`));

/** A paired Wall: 1 or 2 Wall face IDs. Locked by default, so thickness and material survive edits to other faces. */
/** A stretch along a Wall face, in mm from its `a`. */
export const Span = z.object({ fromMm: mm.nonnegative(), toMm: mm.nonnegative() });

export const Wall = z
  .object({
    id: derivedId("wall"),
    faceIds: z.union([z.tuple([z.string()]), z.tuple([z.string(), z.string()])]),
    /** The Wall's stretch along each of its faces, in the order of `faceIds`. */
    spans: z.union([z.tuple([Span]), z.tuple([Span, Span])]),
    thicknessMm: mm.positive(),
    heightMm: mm.positive(),
    material: z.string(),
    locked: z.boolean().default(true),
  })
  .refine((w) => w.spans.length === w.faceIds.length, {
    path: ["spans"],
    message: "needs one span per face",
  });

/**
 * A Room junction box is locked once proposed; the user may unlock it so the tool proposes again.
 * A proposed box has a derived ID (derived-ids.ts); a box the user placed has a counter ID `box-<n>`.
 */
export const Box = z.object({
  id: z.union([derivedId("box"), idOf("box")]),
  /** Only Room junction boxes are saved; Device, Deep and Connection boxes are derived (joints.ts). */
  type: z.enum(["room-junction"]),
  position: Point3,
  spaceId: z.string(),
  /** The cross-section the box serves; absent when mixing is allowed. */
  crossSectionMm2: z.number().positive().optional(),
  locked: z.boolean().default(true),
  /** A proposed box the user dragged here (shown Locked); Unlock clears it. */
  moved: z.literal(true).optional(),
});

/**
 * A Circuit's fields with a proposal and a lock of their own: Meter, 30 mA, Breaker, Cross-section
 * (set by hand or by a Suggested fix such as "Use 2.5 mm²"), Phase.
 */
export const CIRCUIT_FIELDS = ["meter", "rcd", "breaker", "crossSection", "phase"] as const;
export const CircuitField = z.enum(CIRCUIT_FIELDS);

export const Circuit = z.object({
  id: idOf("circuit"),
  /** What the user reads on the board, e.g. "L3". */
  label: z.string(),
  /** The name the user gave it; absent, the Circuit group's (or the dedicated device's) name shows. */
  name: z.string().optional(),
  /** Added by the user: kept while it has no devices, and the only kind that can be deleted. */
  user: z.boolean().optional(),
  groupId: z.string().optional(),
  /** The Meter it is on: the main Meter until the user moves it there (which Locks it). */
  meterId: MeterId.default("main"),
  /**
   * Its MCB: proposed (lights B10 and sockets B16 from the group, a dedicated Circuit by its load,
   * see protection.ts), or the user's when Locked. Poles follow the Circuit: 3 for a 3-phase device.
   */
  breaker: Breaker,
  /**
   * The Cross-section of its cables: its Circuit group's, or for a dedicated device the one its
   * breaker rating needs (2.5 mm² up to B16, 4 mm² for B20 and B25).
   */
  crossSectionMm2: z.number().positive(),
  /**
   * Its 30 mA protection (glossary: RCD group): under an RCD group (`rcdGroup`), its own RCBO, or
   * none. The proposal gives RCD groups, or an RCBO each when the rule set says RCBO per circuit;
   * any other choice is the user's, Locked (field "rcd"). See rcd-groups.ts.
   */
  rcd: z.enum(["group", "rcbo", "none"]).default("group"),
  /** The RCD group it is under when `rcd` is "group": one of its own Meter. */
  rcdGroup: z.string().optional(),
  /** Its phase on its Meter (1 on a 1-phase Meter); absent on a 3-phase Circuit, which takes all three. */
  phase: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  deviceIds: z.array(z.string()),
  /** Devices the user assigned to this Circuit by hand; recalculation keeps them here. */
  lockedDeviceIds: z.array(z.string()),
  /** The protection fields the user set (each edit Locks only its field), in `CIRCUIT_FIELDS` order. */
  lockedFields: z.array(CircuitField).default(() => []),
  starWiring: z.boolean(),
  /**
   * The wiring order the user set; absent until locked, and the topology never overrides it.
   * `boxIds` is the Feeder / Hub link order from the board. Each chain runs from its box through
   * `deviceIds` in order; a chain split at a socket is two chains from the same box.
   */
  lockedOrder: z
    .object({
      boxIds: z.array(z.string()),
      chains: z.array(z.object({ boxId: z.string(), deviceIds: z.array(z.string()) })),
    })
    .optional(),
});

/**
 * A 30 mA type A RCD and the Circuits under it (glossary: RCD group), on one Meter. Proposed by
 * rcd-groups.ts and sticky: it stays while it has Circuits or its Meter needs it. `locked`: the
 * user set its rating, so Re-optimize keeps it. Poles follow the Meter: 2P on 1-phase, 4P on 3-phase.
 */
export const RcdGroup = z.object({
  id: idOf("rcd"),
  /** "RCD 1", "RCD 2"…: the number of its id. */
  name: z.string(),
  meterId: MeterId,
  ratingA: z.number().positive(),
  locked: z.boolean().default(false),
});

export const SwitchedOutput = z.object({
  id: idOf("switched-output"),
  circuitId: z.string(),
  lightIds: z.array(z.string()),
  /** The switch gangs that control these lights; a gang is on at most one Switched output. */
  switches: z.array(z.object({ deviceId: z.string(), gang: z.int().min(1).max(4) })),
  mode: z.enum(["travelers", "impulse-relay"]),
  /** Set by the user's switch links; the topology keeps a locked output as it is, even with no lights. */
  locked: z.boolean().default(false),
});

export const CableKind = z.enum(["feeder", "hub-link", "chain-hop", "switch-cable", "direct"]);

/**
 * A Proposal: the type is the catalog Sheathed cable with the fewest cores that carries the
 * cable's roles (cable-cores.ts), in its Circuit's Cross-section. `locked` means the user picked
 * the type, which the proposal then keeps. Cores past the largest catalog cable go on parallel
 * Cables of their own, with the same ends and ids derived from the first (`parallel` 2, 3…).
 * Roles and core count are derived, never saved; routing ignores the type.
 */
export const Cable = z.object({
  id: derivedId("cable"),
  /** Catalog cable type ID. */
  type: z.string(),
  circuitId: z.string(),
  kind: CableKind,
  /** Box or Device ID. */
  from: z.string(),
  /** Box or Device ID. */
  to: z.string(),
  locked: z.boolean().default(false),
});

/**
 * Owned by one Cable; its ID follows the Cable's. Route legs are listed in route order. Waypoints and
 * locked boxes are the only routing locks, so a Route itself is never locked.
 */
export const Route = z.object({
  id: derivedId("route"),
  cableId: z.string(),
  legIds: z.array(z.string()),
  waypointIds: z.array(z.string()),
});

/**
 * One leg of a Route, as an integer-mm 3D polyline. A Ceiling run is a `wall-zone` Route leg.
 * Drill points and Crossings are derived from the paths, never saved; there are no Trunk objects.
 */
export const RouteLeg = z.object({
  id: derivedId("leg"),
  routeId: z.string(),
  kind: z.enum(["attic", "drop", "wall-zone", "device-stub"]),
  path: z.array(Point3).min(2),
});

/** The Working state: the content of plan.json. Key order here is the serialized key order. */
export const Plan = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  name: z.string(),
  meters: Meters,
  defaults: Defaults,
  bomSettings: BomSettings.default(() => ({ ...DEFAULT_BOM_SETTINGS })),
  preferences: Preferences,
  counters: Counters,
  underlays: z.array(Underlay),
  levels: z.array(Level),
  spaces: z.array(Space),
  wallFaces: z.array(WallFace),
  roomDividers: z.array(RoomDivider),
  openings: z.array(Opening),
  atticAreas: z.array(AtticArea),
  devices: z.array(Device),
  deviceGroups: z.array(DeviceGroup).default(() => []),
  circuitGroups: z.array(CircuitGroup),
  waypoints: z.array(Waypoint),
  catalog: Catalog,
  ruleSet: RuleSet,
  walls: z.array(Wall),
  boxes: z.array(Box),
  circuits: z.array(Circuit),
  rcdGroups: z.array(RcdGroup).default(() => []),
  switchedOutputs: z.array(SwitchedOutput),
  cables: z.array(Cable),
  routes: z.array(Route),
  routeLegs: z.array(RouteLeg),
  /** ID of the Snapshot the Working state last came from (saved or restored); absent before the first Snapshot. */
  lastSnapshotId: idOf("snap").optional(),
});

export type Roof = z.infer<typeof Roof>;
export type Level = z.infer<typeof Level>;
export type Underlay = z.infer<typeof Underlay>;
export type AtticArea = z.infer<typeof AtticArea>;
export type Catalog = z.infer<typeof Catalog>;
export type CableType = z.infer<typeof CableType>;
export type ConduitType = z.infer<typeof ConduitType>;
export type ConduitDuty = z.infer<typeof ConduitDuty>;
export type OpeningType = z.infer<typeof OpeningType>;
export type RuleSet = z.infer<typeof RuleSet>;
export type Plan = z.infer<typeof Plan>;
export type DeviceGroup = z.infer<typeof DeviceGroup>;
export type DeviceGroupAlignment = z.infer<typeof DeviceGroupAlignment>;
export type CableKind = z.infer<typeof CableKind>;
export type Preferences = z.infer<typeof Preferences>;
export type BomSettings = z.infer<typeof BomSettings>;
export type RoutingWeights = z.infer<typeof RoutingWeights>;
export type WallZoneMode = z.infer<typeof WallZoneMode>;
export type AtticOutsideAreas = z.infer<typeof AtticOutsideAreas>;
export type RoomType = z.infer<typeof RoomType>;
export type CircuitGroup = z.infer<typeof CircuitGroup>;
export type Circuit = z.infer<typeof Circuit>;
export type CircuitField = z.infer<typeof CircuitField>;
export type Meter = z.infer<typeof Meter>;
export type RcdGroup = z.infer<typeof RcdGroup>;
export type MeterId = z.infer<typeof MeterId>;
