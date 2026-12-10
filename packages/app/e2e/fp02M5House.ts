import { FACE } from "./fp02House.ts";
import { P, ceilingLight, h, outside, v, wall, type M4Area, type M4Device } from "./m4Trace.ts";
import type { M4HandEdits } from "./m4Acceptance.ts";

/*
 * docs/fp-02.jpg for Milestone 5 (#258): traced again from the image with Milestone 4's
 * room-by-room device rule (PRD #172 "Testing Decisions" → End to end → Devices) and its four hand
 * edits. The Walls, rooms, Openings and roof are the image's measurements (fp02House.ts); the
 * devices, attic areas and hand edits are written here from the image. Image pixels, as there.
 *
 * - The Entry is the hallway: two-way switches at its kitchen end and by the front door.
 * - The open-plan parts have no door: the Dining's and the Living's switches go either side of the
 *   sliding door, the Kitchen's where the Entry comes in, REF's at its open side.
 * - The Living's left side is open to the Dining, so its second socket is on its bottom wall;
 *   Bed 4's left side is its door and robe front, so its second socket is on its bottom wall.
 * - The kitchen bench runs along the left Wall: the appliances and three sockets go on it.
 */

const F = FACE;

export const DEVICES: readonly M4Device[] = [
  // The board stays where the Milestone 3 trace has it.
  wall("board", v(F.garageWest), 1600, 1, "Garage", "the board"),

  ceilingLight("Dining", P(526, 184)),
  wall("switch", h(F.top), 570, 1, "Dining", "switch beside the sliding door (no door of its own)"),

  ceilingLight("Living", P(866, 272)),
  wall("switch", h(F.top), 808, 1, "Living", "switch beside the sliding door (no door of its own)"),
  wall("socket", v(F.right), 300, -1, "Living", "socket on its long wall (right)"),
  wall("socket", h(F.bed3Top), 900, -1, "Living", "socket on the bottom wall (the left side is open)"),

  ceilingLight("Kitchen", P(528, 471)),
  wall("switch", v(F.corridorEast), 600, -1, "Kitchen", "switch where the Entry comes in (no door)"),
  wall("cooktop", v(F.left), 455, 1, "Kitchen", "appliance, on the bench"),
  wall("oven", v(F.left), 500, 1, "Kitchen", "appliance, on the bench"),
  wall("dishwasher", v(F.left), 545, 1, "Kitchen", "appliance, on the bench"),
  wall("socket", v(F.left), 340, 1, "Kitchen", "socket 1 of 4"),
  wall("socket", v(F.left), 410, 1, "Kitchen", "socket 2 of 4"),
  wall("socket", v(F.left), 590, 1, "Kitchen", "socket 3 of 4"),
  wall("socket", v(F.corridorEast), 540, -1, "Kitchen", "socket 4 of 4"),

  ceilingLight("REF", P(561, 663)),
  wall("switch", v(F.wipRef), 645, 1, "REF", "switch at its open side (no door)"),

  ceilingLight("WIP", P(418, 668)),
  wall("switch", h(F.wipTopInside), 400, 1, "WIP", "switch beside its door"),

  ceilingLight("Bath", P(474, 843)),
  wall("switch", v(F.westRooms), 890, -1, "Bath", "switch beside its door"),
  wall("socket", h(F.bathTopInside), 490, 1, "Bath", "bathroom socket, by the basins"),

  ceilingLight("Bed 2", P(474, 1128)),
  wall("switch", v(F.westRooms), 1235, -1, "Bed 2", "switch beside its door"),
  wall("socket", v(F.left), 1030, 1, "Bed 2", "socket on a long wall (left)"),
  wall("socket", v(F.westRooms), 1110, -1, "Bed 2", "socket on a long wall (right)"),

  ceilingLight("Robe (Bed 2)", P(418, 1308)),
  wall("switch", h(F.robe2TopInside), 492, 1, "Robe (Bed 2)", "switch beside its doorway"),

  ceilingLight("Ens", P(470, 1414)),
  wall("switch", v(F.wcEast), 1620, 1, "Ens", "switch beside its doorway from Bed 1"),
  wall("socket", v(F.left), 1375, 1, "Ens", "bathroom socket"),

  ceilingLight("WC", P(378, 1569)),
  wall("switch", v(F.wcEastInside), 1600, -1, "WC", "switch beside its door"),

  ceilingLight("WIR", P(565, 1569)),
  wall("switch", v(F.wirWest), 1600, 1, "WIR", "switch beside its doorway"),

  ceilingLight("Bed 1", P(501, 1824)),
  wall("switch", v(F.bed1East), 1752, -1, "Bed 1", "switch beside its door"),
  wall("socket", v(F.left), 1820, 1, "Bed 1", "socket on a long wall (left)"),
  wall("socket", v(F.bed1East), 1900, -1, "Bed 1", "socket on a long wall (right)"),

  ceilingLight("Entry", P(669, 1100)),
  wall("switch", v(F.corridorWest), 640, 1, "Entry", "two-way switch at the kitchen end"),
  wall("switch", h(F.front), 798, -1, "Entry", "two-way switch at the front door end"),

  ceilingLight("Bed 3", P(871, 679)),
  wall("switch", v(F.corridorEastInside), 830, 1, "Bed 3", "switch beside its door"),
  wall("socket", v(F.right), 545, -1, "Bed 3", "socket on a long wall (right)"),
  wall("socket", v(F.corridorEastInside), 650, 1, "Bed 3", "socket on a long wall (left)"),

  ceilingLight("Robe (Bed 3)", P(921, 830)),
  wall("switch", h(F.robe3TopInside), 1003, 1, "Robe (Bed 3)", "switch beside its doorway"),

  ceilingLight("Ldry", P(921, 942)),
  wall("switch", v(F.nookEastInside), 990, 1, "Ldry", "switch beside its door"),

  ceilingLight("Linen", P(768, 996)),
  wall("switch", v(F.nookEast), 1000, -1, "Linen", "switch beside its doorway"),

  ceilingLight("Bed 4", P(895, 1186)),
  wall("switch", v(F.corridorEastInside), 1130, 1, "Bed 4", "switch beside its door"),
  wall("socket", v(F.right), 1290, -1, "Bed 4", "socket on its long wall (right)"),
  wall(
    "socket",
    h(F.bed4Bottom),
    900,
    -1,
    "Bed 4",
    "socket on the bottom wall (the left side is door and robe)",
  ),

  ceilingLight("Robe (Bed 4)", P(750, 1252)),
  wall("switch", h(F.robe4TopInside), 750, 1, "Robe (Bed 4)", "switch beside its doorway"),

  ceilingLight("Garage", P(957, 1625)),
  wall("switch", v(F.garageWest), 1465, 1, "Garage", "switch beside its door from the Entry"),

  outside("light-wall", v(F.porchWest), 1920, 1, "outdoor light, on the porch"),
  outside("socket", v(F.outerRight), 300, 1, "outdoor socket, outside the Living"),
];

/** A Trunk area along the Entry, an Avoid area over the Bath, a Keep-out area for the attic hatch in the Garage. */
export const AREAS: readonly M4Area[] = [
  {
    kind: "trunk",
    over: "the hallway (Entry)",
    polygon: [P(640, 570), P(700, 570), P(700, 1790), P(640, 1790)],
  },
  { kind: "avoid", over: "the Bath", polygon: [P(350, 720), P(600, 720), P(600, 965), P(350, 965)] },
  {
    kind: "keep-out",
    over: "the attic hatch, at the back of the Garage",
    polygon: [P(980, 1700), P(1060, 1700), P(1060, 1780), P(980, 1780)],
  },
];

/**
 * The hand edits: Bed 3's sockets on a Circuit of their own, the Kitchen and Dining lights two-way
 * from both rooms' switches (they are one open plan), a Room junction box placed in Bed 2, a dragged Waypoint.
 */
export const HAND_EDITS: M4HandEdits = {
  circuit: { name: "Bed 3 sockets", socketsFrom: "Bed 3" },
  switchLink: { rooms: ["Kitchen", "Dining"] },
  box: { in: "Bed 2" },
};

/**
 * The rule check Warnings (#274) the house raises as drawn: IP20 devices in wet and outdoor rooms (red, Set IP44 fixes them);
 * the main fuse: the oven's phase carries 3.5 kW + a third of the cooktop, 25.7 A on 25 A, and
 * no placement of the phases fits.
 */
export const RULE_WARNINGS: readonly string[] = [
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Bath is IP20, needs IP44 (Bath light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Ens is IP20, needs IP44 (Ens light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Garage is IP20, needs IP44 (Garage light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Ldry is IP20, needs IP44 (Ldry light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Main board in Garage is IP20, needs IP44 (Garage board)",
  "ip-rating-by-room-type: IP rating too low: Socket in Bath is IP20, needs IP44 (Bath socket)",
  "ip-rating-by-room-type: IP rating too low: Socket in Ens is IP20, needs IP44 (Ens socket)",
  "ip-rating-by-room-type: IP rating too low: Socket in Outdoor is IP20, needs IP44 (Outdoor socket)",
  "ip-rating-by-room-type: IP rating too low: Switch in Bath is IP20, needs IP44 (Bath switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Ens is IP20, needs IP44 (Ens switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Garage is IP20, needs IP44 (Garage switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Garage is IP20, needs IP44 (Garage switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Ldry is IP20, needs IP44 (Ldry switch)",
  "main-fuse-exceeded: Main fuse exceeded: the main Meter's L1 carries 25.7 A on 25 A",
];

/** The Warnings the finished fp-02 has: its rule check Warnings, as drawn (RULE_WARNINGS). */
export const WARNINGS: readonly string[] = [
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Bath is IP20, needs IP44 (Bath light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Ens is IP20, needs IP44 (Ens light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Garage is IP20, needs IP44 (Garage light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Ldry is IP20, needs IP44 (Ldry light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Main board in Garage is IP20, needs IP44 (Garage board)",
  "ip-rating-by-room-type: IP rating too low: Socket in Bath is IP20, needs IP44 (Bath socket)",
  "ip-rating-by-room-type: IP rating too low: Socket in Ens is IP20, needs IP44 (Ens socket)",
  "ip-rating-by-room-type: IP rating too low: Socket in Outdoor is IP20, needs IP44 (Outdoor socket)",
  "ip-rating-by-room-type: IP rating too low: Switch in Bath is IP20, needs IP44 (Bath switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Ens is IP20, needs IP44 (Ens switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Garage is IP20, needs IP44 (Garage switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Garage is IP20, needs IP44 (Garage switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Ldry is IP20, needs IP44 (Ldry switch)",
  "main-fuse-exceeded: Main fuse exceeded: the main Meter's L1 carries 25.7 A on 25 A",
];

/* ---------- Milestone 5 acceptance (#277) ---------- */

/** The IP Warnings, the first rows of the list: each fixed with its Set IP44. */
export const IP_WARNINGS = 13;

/** After the IP fixes and the four trigger edits (see fp02-m5.e2e.ts). */
export const TRIGGERED_WARNINGS: readonly string[] = [
  // Trigger: the oven and dishwasher locked onto the Kitchen sockets Circuit.
  "assessed-load-vs-breaker: Load over the breaker: S2 has 3.1 kW, B16 carries 2.9 kW",
  // Side effect of the 2-gang Entry switch: each gang runs two-way, so its Switch cable needs 8 cores.
  "cable-core-overflow: Cable core overflow: the Switch cable needs 8 cores, laid as 2 parallel cables",
  // Trigger: the Kitchen–Dining two-way Hub link set to a 3-core cable.
  "cable-too-few-cores: Cable has too few cores: 6 roles on a 3-core cable",
  // Trigger: the seven bedroom sockets on one user Circuit.
  "outlets-per-circuit: Too many Outlets: S4 has 7 (max 6)",
  // Trigger: the Entry switch's second gang drives the Garage light, on another Circuit.
  "switch-on-two-circuits: Switch on two Circuits (Entry switch)",
  // Side effect of the load trigger: oven and dishwasher on a 2.5 mm² sockets run.
  "voltage-drop: Voltage drop on S2: 6.71 %, over its 5 % limit",
  // Side effect of the edits: three acceptance Waypoints end up with no cable through them.
  "waypoint-has-no-cable: Waypoint has no cable",
  "waypoint-has-no-cable: Waypoint has no cable",
  "waypoint-has-no-cable: Waypoint has no cable",
];

/** After each trigger Warning's first fix (Split circuit, twice). */
export const FINAL_WARNINGS: readonly string[] = [
  // No fix offered (the ticket's "no fix" rows) and their side effects stay listed.
  "cable-core-overflow: Cable core overflow: the Switch cable needs 8 cores, laid as 2 parallel cables",
  "cable-too-few-cores: Cable has too few cores: 6 roles on a 3-core cable",
  "switch-on-two-circuits: Switch on two Circuits (Entry switch)",
  "waypoint-has-no-cable: Waypoint has no cable",
  "waypoint-has-no-cable: Waypoint has no cable",
  "waypoint-has-no-cable: Waypoint has no cable",
];
