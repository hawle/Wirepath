export { createMemoryFolder, type Folder } from "./folder.ts";
export {
  createProject,
  createProjectFromSample,
  openProject,
  type NewLevel,
  type Project,
  type ProjectOptions,
} from "./project.ts";
export { applyEdit, EditError, restorePlan, type BatchEdit, type Edit } from "./edit.ts";
export {
  clampOpenings,
  heightClearOfOpenings,
  OPENING_CLEARANCE_MM,
  openingAt,
  distanceAlongFace,
  faceLength,
  openingEnds,
  openingPlacement,
  pointAlongFace,
} from "./openings.ts";
export { assignDeviceSpaces, clampDevices, deviceFacing, deviceSpaceId } from "./devices.ts";
export {
  DEVICE_BOX_PITCH_MM,
  FRAME_POSITIONS,
  GROUP_SNAP_MM,
  deviceGroupOf,
  deviceGroupSlot,
  deviceGroupTarget,
  boxPositions,
  framePositions,
  groupMembers,
  groupPlacements,
  isGangedKind,
  isGroupableType,
  neighbourSpacingMm,
  type GroupLayout,
  type GroupLayoutResult,
  type GroupMoveRefusal,
  type GroupSlot,
  type GroupSlotRefusal,
  type WallDevice,
  type WallSpot,
} from "./device-groups.ts";
export { alignedGroup, type AlignRefusal } from "./device-group-layout.ts";
export { withDeviceType } from "./edits/devices.ts";
export type { DeviceGroup, DeviceGroupAlignment } from "./schema.ts";
export { clampedOnFaces, type PointMove } from "./edits/points.ts";
export { alignUnderlayBlocker, mmPerPixel, originOffset, type AlignBlocker } from "./edits/underlays.ts";
export { checkMeasurementOffPercent } from "./rules/check-measurement.ts";
export { PlanVersionError } from "./migrate.ts";
export { PlanInvalidError, parsePlan, serializePlan } from "./serialize.ts";
export { Plan, Level, Roof, Underlay, Catalog, CableType, RuleSet, SCHEMA_VERSION } from "./schema.ts";
export type { AtticArea, ConduitDuty, ConduitType } from "./schema.ts";
export {
  BomSettings,
  DEFAULT_BOM_SETTINGS,
  AtticOutsideAreas,
  DEFAULT_ROUTING_WEIGHTS,
  Preferences,
  RoutingWeights,
  WallZoneMode,
  Waypoint,
} from "./schema.ts";
export { cableCores, singleCoreTypeId, type CableCores, type Core } from "./cable-cores.ts";
export { conductors } from "./conductors.ts";
export {
  boardOrder,
  circuitSummary,
  suggestedCircuits,
  feedsOfDevice,
  devicesNotOnACircuit,
  proposeTopology,
  withTopology,
  type CircuitFeeds,
  type CircuitSummary,
  type Topology,
} from "./topology.ts";
export {
  circuitLoad,
  circuitLoads,
  deviceLoad,
  loadRules,
  type CircuitLoad,
  type DeviceLoad,
  type LoadRules,
} from "./circuit-load.ts";
export { circuitLength, circuitLengths, type CircuitLength } from "./circuit-length.ts";
export { COPPER_RESISTIVITY, voltageDrop, voltageDrops, type VoltageDrop } from "./voltage-drop.ts";
export {
  DEDICATED_BREAKERS,
  MAX_CATALOG_RATING_A,
  dedicatedCrossSection,
  meterLoads,
  type MeterLoad,
} from "./protection.ts";
export {
  CIRCUIT_FIELDS,
  METER_IDS,
  type CircuitField,
  type Meter,
  type MeterId,
  type RcdGroup,
} from "./schema.ts";
export {
  MAIN_SWITCH_RATING_A,
  boardProtection,
  leastFullRcdGroup,
  nextRcdName,
  rcdClash,
  rcdPoles,
  rcdRules,
  type MeterBoard,
  type RcdBracket,
  type RcdRules,
} from "./rcd-groups.ts";
export { MAIN_METER, NEW_METER } from "./defaults.ts";
export {
  ruleNumber,
  ruleNumberDefault,
  ruleNumberOverridden,
  ruleNumberProblem,
  ruleOf,
  ruleUnverified,
  verifyRules,
} from "./rule-numbers.ts";
export { breakerRatings, cableCrossSections, minCrossSection } from "./rules/protection-checks.ts";
export {
  ADD_SWITCH_HEIGHT_MM,
  addSwitchSpot,
  switchGangs,
  switchLinks,
  toggleSwitchLink,
  type AddSwitchSpot,
} from "./switch-links.ts";
export { supplyPath } from "./supply-path.ts";
export { BOX_BELOW_CEILING_MM, circuitWiring, type CircuitWiring } from "./wiring.ts";
export { defaultCircuitGroups } from "./defaults.ts";
export type { CircuitGroup, RoomType } from "./schema.ts";
export { sameContent, type SnapshotInfo } from "./snapshot.ts";
export { Wall, Box, Circuit, SwitchedOutput, Cable, CableKind, Route, RouteLeg } from "./schema.ts";
export {
  Conductor,
  ConductorColour,
  ConductorRole,
  Joint,
  WagoSize,
  Warning,
  WarningFix,
  RouteSummary,
  type Derived,
} from "./derived.ts";
export { WARNING_FIX_IDS } from "./warning-fixes.ts";
export { bom, type Bom } from "./bom/bom.ts";
export type { CablePiece, CableSection, CableTypeTotal } from "./bom/cables.ts";
export type { UnroutedCable } from "./bom/routed.ts";
export {
  fitConduit,
  type ConduitFit,
  type ConduitPiece,
  type ConduitSection,
  type ConduitTotal,
  type FillLimits,
} from "./bom/conduit.ts";
export {
  DRILL_KINDS,
  type BomDrillPoint,
  type DrillKind,
  type DrillRow,
  type DrillSection,
} from "./bom/drills.ts";
export type {
  Segment,
  SegmentCables,
  SegmentKind,
  SegmentPlace,
  SegmentSection,
  WallSide,
} from "./bom/segments.ts";
export { BOX_KIND_ORDER } from "./bom/devices.ts";
export type {
  BoxRow,
  DeviceRow,
  FrameRow,
  DeviceRowKind,
  DeviceRowVariant,
  DevicesSection,
} from "./bom/devices.ts";
export type { JointBox, JointBoxRef, JointCircuit, JointLine, JointsSection } from "./bom/joints.ts";
export type {
  MeterProtection,
  ProtectionPart,
  ProtectionPartKind,
  ProtectionSection,
} from "./bom/protection.ts";
export {
  boxesAndJoints,
  wagosFor,
  JOINT_ROLE_ORDER,
  type BoxKind,
  type BoxesAndJoints,
  type WiringBox,
} from "./joints.ts";
export { derive } from "./derive.ts";
export {
  outerWallFaceIds,
  pointInside,
  roomAt,
  roomLoopAt,
  roomMerges,
  roomsNotEnclosed,
  type RoomMerge,
  JOIN_TOLERANCE_MM,
  type Region,
  type RoomLoop,
} from "./rooms.ts";
export { roomNameCounter } from "./edits/spaces.ts";
export { isPlacedBox } from "./edits/wiring-order.ts";
export { roomBoundary, type RoomBoundary } from "./room-boundary.ts";
export { FACES_ON_FACES } from "./edits/wall-faces.ts";
export { isDividerEnd } from "./edits/room-dividers.ts";
export {
  CRAWL_BELOW_MM,
  NO_ACCESS_BELOW_MM,
  eaveSegments,
  headroomAt,
  headroomBand,
  type HeadroomBand,
} from "./headroom.ts";
export { buildingClosed, buildingFootprint, inBuilding, outdoorAt } from "./building.ts";
export {
  buildingModel,
  GROUND_SLAB_MM,
  type BuildingModel,
  type FloorSlab,
  type GlassPane,
  type LevelModel,
  type OpeningHole,
  type WallBand,
} from "./building-model.ts";
export {
  ROOF_CUTOFF_MM,
  type AtticAreaShape,
  type RoofModel,
  type RoofShellWall,
  type RoofSurface,
} from "./roof-model.ts";
export { groundLevel, levelsByElevation } from "./levels.ts";
export { floorThicknesses, type FloorThicknesses } from "./edits/floor-thickness.ts";
export { MIN_ATTIC_AREA_MM2 } from "./edits/attic-areas.ts";
export { DEFAULT_ROOF, levelRoof, type LevelRoof } from "./roof.ts";
export {
  cableId,
  conductorId,
  deriveId,
  deviceBoxId,
  jointId,
  roomJunctionBoxId,
  routeId,
  routeLegId,
  underlayId,
  wallId,
  type CableEnds,
} from "./derived-ids.ts";
export { compareIds } from "./ids.ts";
export { sampleProjectFiles, type SampleFile } from "./sample.ts";
export { cornerOf, partnerEnds, trimToLast, type FaceEnds } from "./wall-pair.ts";
export { wallJoinAt, type WallJoin } from "./wall-joins.ts";
export {
  buildRoutingInput,
  routingInputOf,
  type RoutingCable,
  type RoutingInput,
  type RoutingLevel,
  type RoutingStretch,
  type RoutingTerminal,
  type RoutingWaypoint,
} from "./routing/input.ts";
export {
  route,
  createRoutingCache,
  type RoutingCache,
  type Crossing,
  type DrillPoint,
  type PreviousRoutes,
  type RoutingResult,
  type RoutingSummary,
} from "./routing/route.ts";
export {
  cablePath,
  cableWaypoints,
  dropEnds,
  keepOutAt,
  onAtticPlane,
  placeWaypoint,
  snapWaypoint,
  WAYPOINT_LATTICE_MM,
  waypointSlot,
  type DropEnd,
} from "./waypoints.ts";
export { rerouteScope, type FullRouteReason, type RerouteScope } from "./routing/scope.ts";
