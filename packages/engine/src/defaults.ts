import {
  DEFAULT_BOM_SETTINGS,
  DEFAULT_ROUTING_WEIGHTS,
  SCHEMA_VERSION,
  type CableType,
  type Catalog,
  type ConduitType,
  type CircuitGroup,
  type Meter,
  type RoomType,
  type OpeningType,
  type Plan,
  type RuleSet,
} from "./schema.ts";

/** A hinged door type: 2100 mm high, no sill, hinged left, swinging toward the face it is placed on. */
const door = (id: string, name: string, widthMm: number): OpeningType => ({
  id,
  name,
  kind: "door",
  widthMm,
  heightMm: 2100,
  sillMm: 0,
  hinge: "left",
  swing: "face",
});
/** A hinged window type, hinged left, swinging toward the face it is placed on. */
const window = (
  id: string,
  name: string,
  widthMm: number,
  heightMm: number,
  sillMm: number,
): OpeningType => ({
  id,
  name,
  kind: "window",
  widthMm,
  heightMm,
  sillMm,
  hinge: "left",
  swing: "face",
});

/**
 * Built-in generic catalog (spec: "Catalog"). Copied into every new project;
 * all values are editable there. Diameters vary by manufacturer.
 */
/** A default MBCu (NYM-J) Sheathed cable, e.g. `MBCu (NYM-J) 3×1.5`. */
const sheathed = (cores: number, crossSectionMm2: number, outerDiameterMm: number): CableType => ({
  id: `nym-j-${cores}x${crossSectionMm2}`,
  name: `MBCu (NYM-J) ${cores}×${crossSectionMm2}`,
  kind: "sheathed",
  cores,
  crossSectionMm2,
  outerDiameterMm,
  soldLengthM: 100,
});

/** A default MCu (H07V-U) single core wire, e.g. `MCu (H07V-U) 1.5`. */
const singleCore = (crossSectionMm2: number, outerDiameterMm: number): CableType => ({
  id: `h07v-u-${crossSectionMm2}`,
  name: `MCu (H07V-U) ${crossSectionMm2}`,
  kind: "single-core",
  cores: 1,
  crossSectionMm2,
  outerDiameterMm,
  soldLengthM: 100,
});

/** A default MÜ III Conduit (very light, named by its inner Ø, 2.5 m sticks), e.g. `MÜ III 13.5`. */
const mu3 = (nominalMm: number, outerDiameterMm: number): ConduitType => ({
  id: `mu3-${nominalMm}`,
  name: `MÜ III ${nominalMm}`,
  duty: "very-light",
  nominalMm,
  innerDiameterMm: nominalMm,
  outerDiameterMm,
  soldLengthM: 2.5,
});

/** A default MÜ II (light) or MÜ I (medium) Conduit, named by its outer Ø, 3 m sticks: `MÜ II 20`. */
const metric = (duty: "light" | "medium", nominalMm: number, innerDiameterMm: number): ConduitType => ({
  id: `${duty === "medium" ? "mu1" : "mu2"}-${nominalMm}`,
  name: `${duty === "medium" ? "MÜ I" : "MÜ II"} ${nominalMm}`,
  duty,
  nominalMm,
  innerDiameterMm,
  outerDiameterMm: nominalMm,
  soldLengthM: 3,
});

const CATALOG: Catalog = {
  deviceTypes: [
    {
      id: "board",
      name: "Main board",
      kind: "board",
      gangs: 1,
      designLoadW: 0,
      continuous: false,
      ipRating: 20,
      dedicated: false,
      direct: false,
      ending: "hardwired",
      phases: 3,
      mounts: ["wall"],
      wallHeightMm: 1400,
    },
    {
      id: "light-ceiling",
      name: "Ceiling light",
      kind: "light",
      gangs: 1,
      designLoadW: 60,
      continuous: false,
      ipRating: 20,
      dedicated: false,
      direct: false,
      ending: "hardwired",
      phases: 1,
      mounts: ["ceiling"],
    },
    {
      id: "light-wall",
      name: "Wall light",
      kind: "light",
      gangs: 1,
      designLoadW: 60,
      continuous: false,
      ipRating: 44,
      dedicated: false,
      direct: false,
      ending: "hardwired",
      phases: 1,
      mounts: ["wall", "exterior-wall"],
      wallHeightMm: 2000,
    },
    {
      id: "socket",
      name: "Socket",
      kind: "socket",
      gangs: 1,
      designLoadW: 200,
      continuous: false,
      ipRating: 20,
      dedicated: false,
      direct: false,
      ending: "socket",
      phases: 1,
      mounts: ["wall", "exterior-wall"],
      wallHeightMm: 300,
    },
    {
      id: "switch",
      name: "Switch",
      kind: "switch",
      gangs: 1,
      designLoadW: 0,
      continuous: false,
      ipRating: 20,
      dedicated: false,
      direct: false,
      ending: "hardwired",
      phases: 1,
      mounts: ["wall"],
      wallHeightMm: 1050,
    },
    {
      id: "cooktop",
      name: "Cooktop (3-phase)",
      kind: "appliance",
      gangs: 1,
      designLoadW: 7200,
      continuous: false,
      ipRating: 20,
      dedicated: true,
      direct: true,
      ending: "hardwired",
      phases: 3,
      mounts: ["wall"],
      wallHeightMm: 800,
    },
    {
      id: "oven",
      name: "Oven",
      kind: "appliance",
      gangs: 1,
      designLoadW: 3500,
      continuous: false,
      ipRating: 20,
      dedicated: true,
      direct: true,
      ending: "hardwired",
      phases: 1,
      mounts: ["wall"],
      wallHeightMm: 600,
    },
    {
      id: "dishwasher",
      name: "Dishwasher",
      kind: "appliance",
      gangs: 1,
      designLoadW: 2000,
      continuous: false,
      ipRating: 20,
      dedicated: true,
      direct: true,
      ending: "socket",
      phases: 1,
      mounts: ["wall"],
      wallHeightMm: 300,
    },
    {
      id: "washing-machine",
      name: "Washing machine",
      kind: "appliance",
      gangs: 1,
      designLoadW: 2300,
      continuous: false,
      ipRating: 20,
      dedicated: true,
      direct: false,
      ending: "socket",
      phases: 1,
      mounts: ["wall"],
      wallHeightMm: 500,
    },
    {
      // The indoor unit, hardwired through a Connection box; often on an H-tariff Meter.
      id: "ac-unit",
      name: "AC unit",
      kind: "appliance",
      gangs: 1,
      designLoadW: 2500,
      continuous: true,
      ipRating: 20,
      dedicated: true,
      direct: true,
      ending: "hardwired",
      phases: 1,
      breakerCurve: "C",
      mounts: ["wall"],
      wallHeightMm: 2200,
    },
    {
      // An electric water heater, often on a Night Meter; splash-proof, as it hangs in wet rooms.
      id: "boiler",
      name: "Boiler",
      kind: "appliance",
      gangs: 1,
      designLoadW: 2000,
      continuous: true,
      ipRating: 44,
      dedicated: true,
      direct: true,
      ending: "hardwired",
      phases: 1,
      breakerCurve: "B",
      mounts: ["wall"],
      wallHeightMm: 1800,
    },
  ],
  openingTypes: [
    door("door-90", "Door 90", 900),
    door("door-80", "Door 80", 800),
    { id: "passage", name: "Passage", kind: "door", widthMm: 900, heightMm: 2100, sillMm: 0, hinge: "none" },
    window("window-120", "Window 120", 1200, 1200, 900),
    window("window-60", "Window 60", 600, 1200, 900),
    window("patio-door", "Patio door", 900, 2100, 0),
    {
      id: "fixed-glazing",
      name: "Fixed glazing",
      kind: "window",
      widthMm: 1200,
      heightMm: 1200,
      sillMm: 900,
      hinge: "none",
    },
  ],
  // MBCu (NYM-J) with Prysmian HU outer diameters, no 4-core (it has no blue core), and MCu
  // (H07V-U) single cores (docs/research/hu-cable-types.md). Sold in 100 m rings.
  cableTypes: [
    sheathed(3, 1.5, 8.5),
    sheathed(5, 1.5, 9.9),
    sheathed(7, 1.5, 11.6),
    sheathed(3, 2.5, 9.7),
    sheathed(5, 2.5, 11.4),
    sheathed(7, 2.5, 13.9),
    sheathed(3, 4, 11.8),
    sheathed(5, 4, 14.3),
    singleCore(1.5, 2.8),
    singleCore(2.5, 3.4),
    { ...singleCore(4, 3.9), verify: true },
  ],
  // Rigid PVC only (docs/research/mu-conduit-sizes.md): MÜ III by inner Ø in 2.5 m sticks, MÜ II and
  // MÜ I by outer Ø in 3 m sticks; inner Ø from the smallest-bore maker, so fill errs on the safe side.
  conduitTypes: [
    mu3(13.5, 14.6),
    mu3(16, 17.2),
    mu3(23, 24.4),
    mu3(29, 30.8),
    mu3(36, 38.2),
    metric("light", 16, 13.7),
    metric("light", 20, 17.4),
    metric("light", 25, 22.1),
    metric("light", 32, 28.6),
    metric("light", 40, 35.8),
    metric("light", 50, 45.1),
    metric("medium", 16, 13.0),
    metric("medium", 20, 16.8),
    metric("medium", 25, 21.4),
    metric("medium", 32, 27.8),
    metric("medium", 40, 35.4),
    metric("medium", 50, 44.3),
  ],
};

/**
 * Rule set "HU default" (spec: "Rules and validation"). Each rule's check is code, keyed by `check`
 * (rules/protection-checks.ts and the other modules `derive` runs).
 */
const RULE_SET: RuleSet = {
  name: "HU default",
  parameters: {
    diversitySockets: 0.5,
    diversityLights: 1,
    diversityDedicated: 1,
    maxCircuitsPerRcd: 6,
    rcdRatingA: 40,
    spareModulesPercent: 20,
    upstreamDropPercent: 1,
    conduitMaxFillPercent1Cable: 53,
    conduitMaxFillPercent2Cables: 31,
    conduitMaxFillPercent3PlusCables: 40,
  },
  rules: [
    {
      id: "breaker-vs-cross-section",
      scope: "circuit",
      check: "breakerVsCrossSection",
      params: {
        minCrossSectionMm2ForB10: 1.5,
        minCrossSectionMm2ForB16: 2.5,
        minCrossSectionMm2ForB20: 4,
        minCrossSectionMm2ForB25: 4,
      },
      message: "Breaker rating is too high for the cable cross-section",
      source: "MSZ HD 60364-4-43",
      verify: true,
    },
    {
      id: "voltage-drop",
      scope: "circuit",
      check: "voltageDrop",
      params: { maxDropPercentLighting: 3, maxDropPercentOther: 5 },
      message: "Voltage drop exceeds the limit",
      source: "MSZ HD 60364-5-52 Annex G",
      verify: true,
    },
    {
      id: "assessed-load-vs-breaker",
      scope: "circuit",
      check: "assessedLoadVsBreaker",
      params: { voltageV: 230, loadFactor: 0.8 },
      message: "Assessed load exceeds the breaker rating",
      source: "Spec v0.2",
      verify: false,
    },
    {
      // Two phases of one Meter may differ by at most 4.6 kVA (20 A): the German TAB rule, not a
      // Hungarian source, so it is `verify` (PRD #256 story 69).
      id: "phase-balance",
      scope: "project",
      check: "phaseBalance",
      params: { maxImbalanceKva: 4.6 },
      message: "Two phases of one Meter differ by more than the imbalance limit",
      source: "German TAB (VDE-AR-N 4100): at most 4.6 kVA (20 A) between phases",
      verify: true,
    },
    {
      // The other half of "Phase balance and main fuse, per Meter": a rule of its own, so the
      // imbalance limit's `verify` does not mark the main fuse Unverified.
      id: "main-fuse",
      scope: "project",
      check: "mainFuse",
      params: {},
      message: "A phase's current exceeds the Meter's main fuse",
      source: "Spec v0.2",
      verify: false,
    },
    {
      id: "outlets-per-circuit",
      scope: "circuit",
      check: "outletsPerCircuit",
      params: { maxOutletsGeneral: 6 },
      message: "Too many outlets on one circuit",
      source: "Common practice",
      verify: true,
    },
    {
      id: "rcd-30ma",
      scope: "circuit",
      check: "rcd30mA",
      params: { maxSocketCircuitRatingA: 32, outdoorMaxMa: 100 },
      message: "Circuit needs a 30 mA RCD",
      source: "MSZ HD 60364-4-41:2018, clause 411.3.3/411.3.4",
      verify: true,
    },
    {
      id: "ip-rating-by-room-type",
      scope: "device",
      check: "ipRatingByRoomType",
      params: {
        ip44RoomTypes: ["outdoor", "bathroom", "utility", "laundry", "garage", "workshop", "shed"],
        ipOther: 20,
        ipWet: 44,
      },
      message: "Device IP rating is below the minimum for its room type",
      source: "Common practice",
      verify: true,
    },
    {
      id: "topology",
      scope: "route",
      check: "topology",
      params: {},
      message:
        "Box in the attic, route through an opening or keep-out area, no route found, or feeder core overflow",
      source: "Spec v0.2",
      verify: false,
    },
  ],
  overrides: {},
  rcboPerCircuit: false,
  confirmed: [],
};

/** Default protection (spec: "Circuits and board"): lights B10 + 1.5 mm², sockets B16 + 2.5 mm². */
const LIGHTS = { breaker: { curve: "B", ratingA: 10, poles: 1 }, crossSectionMm2: 1.5 } as const;
export const SOCKETS = { breaker: { curve: "B", ratingA: 16, poles: 1 }, crossSectionMm2: 2.5 } as const;

/**
 * The pre-filled Circuit group table (spec: "Circuit proposal"), in board order. Every room type
 * is in one lights group and one sockets group, so no device is left off a Circuit by default.
 */
const CIRCUIT_GROUPS: [string, "lights" | "sockets", RoomType[]][] = [
  ["Lighting – Kitchen/Dining", "lights", ["kitchen", "dining", "pantry", "utility", "laundry", "closet"]],
  ["Lighting – Living/Bath", "lights", ["living", "bathroom", "wc", "hallway", "stairs"]],
  ["Lighting – Bedrooms", "lights", ["bedroom", "office"]],
  ["Lighting – Outdoor", "lights", ["outdoor"]],
  ["Lighting – Other", "lights", ["garage", "shed", "workshop", "other"]],
  ["Sockets – Kitchen", "sockets", ["kitchen"]],
  ["Sockets – Living/Dining", "sockets", ["living", "dining", "hallway", "stairs", "closet"]],
  ["Sockets – Bedrooms", "sockets", ["bedroom", "office"]],
  ["Sockets – Bathroom", "sockets", ["bathroom", "wc"]],
  ["Sockets – Utility", "sockets", ["utility", "laundry", "pantry"]],
  ["Sockets – Other", "sockets", ["garage", "shed", "workshop", "outdoor", "other"]],
];

/** The Circuit groups a new project starts with, `circuit-group-1` onwards. */
export const defaultCircuitGroups = (): CircuitGroup[] =>
  CIRCUIT_GROUPS.map(([name, kind, roomTypes], i) => ({
    id: `circuit-group-${i + 1}`,
    name,
    kind,
    roomTypes: [...roomTypes],
    ...structuredClone(kind === "lights" ? LIGHTS : SOCKETS),
  }));

export const defaultCatalog = (): Catalog => structuredClone(CATALOG);
export const defaultRuleSet = (): RuleSet => structuredClone(RULE_SET);

/** The main Meter a new project starts with: 3 × 25 A. */
export const MAIN_METER: Meter = { id: "main", phases: 3, mainFuseA: 25 };

/** What an added Meter (Night, H-tariff, Other) starts with: 1 × 16 A. */
export const NEW_METER: Omit<Meter, "id"> = { phases: 1, mainFuseA: 16 };

/** A new, empty project: default settings, no drawn objects, the catalog and rule set copied in. */
export const newPlan = (name: string): Plan => ({
  schemaVersion: SCHEMA_VERSION,
  name,
  meters: [{ ...MAIN_METER }],
  defaults: { ceilingHeightMm: 2700, wallThicknessMm: 100 },
  bomSettings: { ...DEFAULT_BOM_SETTINGS },
  preferences: {
    noMixingCrossSections: true,
    neutralAtSwitch: true,
    lengthUnit: "mm",
    routingWeights: structuredClone(DEFAULT_ROUTING_WEIGHTS),
    wallZoneDefault: "vertical+upper",
  },
  counters: { "circuit-group": CIRCUIT_GROUPS.length },
  underlays: [],
  levels: [],
  spaces: [],
  wallFaces: [],
  roomDividers: [],
  openings: [],
  atticAreas: [],
  devices: [],
  deviceGroups: [],
  circuitGroups: defaultCircuitGroups(),
  waypoints: [],
  catalog: defaultCatalog(),
  ruleSet: defaultRuleSet(),
  walls: [],
  boxes: [],
  circuits: [],
  rcdGroups: [],
  switchedOutputs: [],
  cables: [],
  routes: [],
  routeLegs: [],
});
