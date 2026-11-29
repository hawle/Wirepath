import type { Catalog, RuleSet } from "./schema.ts";

/**
 * Built-in generic catalog (spec: "Catalog"). Copied into every new project;
 * all values are editable there. Diameters vary by manufacturer.
 */
const CATALOG: Catalog = {
  deviceTypes: [
    { id: "board", name: "Main board", kind: "board", gangs: 1, designLoadW: 0, continuous: false, ipRating: 20, dedicated: false, direct: false, ending: "hardwired", phases: 3 },
    { id: "light-ceiling", name: "Ceiling light", kind: "light", gangs: 1, designLoadW: 60, continuous: false, ipRating: 20, dedicated: false, direct: false, ending: "hardwired", phases: 1 },
    { id: "light-wall", name: "Wall light", kind: "light", gangs: 1, designLoadW: 60, continuous: false, ipRating: 44, dedicated: false, direct: false, ending: "hardwired", phases: 1 },
    { id: "socket", name: "Socket", kind: "socket", gangs: 1, designLoadW: 200, continuous: false, ipRating: 20, dedicated: false, direct: false, ending: "socket", phases: 1 },
    { id: "switch", name: "Switch", kind: "switch", gangs: 1, designLoadW: 0, continuous: false, ipRating: 20, dedicated: false, direct: false, ending: "hardwired", phases: 1 },
    { id: "cooktop", name: "Cooktop (3-phase)", kind: "appliance", gangs: 1, designLoadW: 7200, continuous: false, ipRating: 20, dedicated: true, direct: true, ending: "hardwired", phases: 3 },
    { id: "oven", name: "Oven", kind: "appliance", gangs: 1, designLoadW: 3500, continuous: false, ipRating: 20, dedicated: true, direct: true, ending: "hardwired", phases: 1 },
    { id: "dishwasher", name: "Dishwasher", kind: "appliance", gangs: 1, designLoadW: 2000, continuous: false, ipRating: 20, dedicated: true, direct: true, ending: "socket", phases: 1 },
    { id: "washing-machine", name: "Washing machine", kind: "appliance", gangs: 1, designLoadW: 2300, continuous: false, ipRating: 20, dedicated: true, direct: true, ending: "socket", phases: 1 },
  ],
  cableTypes: [
    { id: "nym-j-3x1.5", name: "NYM-J 3x1.5", cores: 3, crossSectionMm2: 1.5, outerDiameterMm: 9 },
    { id: "nym-j-4x1.5", name: "NYM-J 4x1.5", cores: 4, crossSectionMm2: 1.5, outerDiameterMm: 10 },
    { id: "nym-j-5x1.5", name: "NYM-J 5x1.5", cores: 5, crossSectionMm2: 1.5, outerDiameterMm: 10.5 },
    { id: "nym-j-7x1.5", name: "NYM-J 7x1.5", cores: 7, crossSectionMm2: 1.5, outerDiameterMm: 12 },
    { id: "nym-j-3x2.5", name: "NYM-J 3x2.5", cores: 3, crossSectionMm2: 2.5, outerDiameterMm: 10 },
    { id: "nym-j-5x2.5", name: "NYM-J 5x2.5", cores: 5, crossSectionMm2: 2.5, outerDiameterMm: 12 },
  ],
  conduitTypes: [
    { id: "m20-corrugated", name: "M20 corrugated", nominalMm: 20, innerDiameterMm: 14.1, kind: "corrugated" },
    { id: "m25-corrugated", name: "M25 corrugated", nominalMm: 25, innerDiameterMm: 18.3, kind: "corrugated" },
    { id: "m32-corrugated", name: "M32 corrugated", nominalMm: 32, innerDiameterMm: 24.3, kind: "corrugated" },
    { id: "m40-corrugated", name: "M40 corrugated", nominalMm: 40, innerDiameterMm: 32, kind: "corrugated" },
    { id: "m50-corrugated", name: "M50 corrugated", nominalMm: 50, innerDiameterMm: 39.6, kind: "corrugated" },
    { id: "m20-rigid", name: "M20 rigid", nominalMm: 20, innerDiameterMm: 16.9, kind: "rigid" },
    { id: "m25-rigid", name: "M25 rigid", nominalMm: 25, innerDiameterMm: 20.4, kind: "rigid" },
    { id: "m32-rigid", name: "M32 rigid", nominalMm: 32, innerDiameterMm: 28.4, kind: "rigid" },
    { id: "m40-rigid", name: "M40 rigid", nominalMm: 40, innerDiameterMm: 36.4, kind: "rigid" },
    { id: "m50-rigid", name: "M50 rigid", nominalMm: 50, innerDiameterMm: 46.4, kind: "rigid" },
  ],
};

/** Rule set "HU default" (spec: "Rules and validation"). Checks are implemented in milestone 6. */
const RULE_SET: RuleSet = {
  name: "HU default",
  parameters: {
    diversitySockets: 0.5,
    diversityLights: 1,
    diversityDedicated: 1,
    maxCircuitsPerRcd: 6,
    spareModulesPercent: 20,
    upstreamDropPercent: 1,
    conduitMaxFillPercent1Cable: 53,
    conduitMaxFillPercent2Cables: 31,
    conduitMaxFillPercent3PlusCables: 40,
  },
  rules: [
    {
      id: "breaker-vs-cross-section", scope: "circuit", check: "breakerVsCrossSection",
      params: { minCrossSectionMm2ForB16: 2.5, minCrossSectionMm2ForB10: 1.5 },
      message: "Breaker rating is too high for the cable cross-section", source: "MSZ HD 60364-4-43", verify: true,
    },
    {
      id: "voltage-drop", scope: "circuit", check: "voltageDrop",
      params: { maxDropPercentLighting: 3, maxDropPercentOther: 5 },
      message: "Voltage drop exceeds the limit", source: "MSZ HD 60364-5-52 Annex G", verify: true,
    },
    {
      id: "assessed-load-vs-breaker", scope: "circuit", check: "assessedLoadVsBreaker",
      params: { voltageV: 230, loadFactor: 0.8 },
      message: "Assessed load exceeds the breaker rating", source: "Spec v0.2", verify: false,
    },
    {
      id: "phase-balance", scope: "project", check: "phaseBalance",
      params: {},
      message: "Phase load is unbalanced or exceeds the main fuse", source: "Spec v0.2", verify: false,
    },
    {
      id: "outlets-per-circuit", scope: "circuit", check: "outletsPerCircuit",
      params: { maxOutletsGeneral: 6, maxOutletsKitchenCounter: 4 },
      message: "Too many outlets on one circuit", source: "Common practice", verify: true,
    },
    {
      id: "rcd-30ma", scope: "circuit", check: "rcd30mA",
      params: { maxSocketCircuitRatingA: 32, outdoorMaxMa: 100 },
      message: "Circuit needs a 30 mA RCD", source: "MSZ HD 60364-4-41:2018, clause 411.3.3/411.3.4", verify: true,
    },
    {
      id: "ip-rating-by-room-type", scope: "device", check: "ipRatingByRoomType",
      params: {
        ip44RoomTypes: ["outdoor", "bathroom", "utility", "garage", "workshop", "shed"],
        ipOther: 20,
        ipWet: 44,
      },
      message: "Device IP rating is below the minimum for its room type", source: "Common practice", verify: true,
    },
    {
      id: "topology", scope: "route", check: "topology",
      params: {},
      message: "Box in the attic, route through an opening or keep-out area, no route found, or feeder core overflow",
      source: "Spec v0.2", verify: false,
    },
  ],
};

export const defaultCatalog = (): Catalog => structuredClone(CATALOG);
export const defaultRuleSet = (): RuleSet => structuredClone(RULE_SET);
