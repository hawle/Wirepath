import { MM_PER_PX } from "./fp03House.ts";
import { P, ceilingLight, h, outside, v, wall, type M4Area, type M4Device } from "./m4Trace.ts";
import type { M4HandEdits } from "./m4Acceptance.ts";

/*
 * docs/fp-03.png for Milestone 5 (#258): traced again from the image with Milestone 4's
 * room-by-room device rule (PRD #172 "Testing Decisions" → End to end → Devices) and its four hand
 * edits, the attic areas on the First floor. The Walls, rooms, Openings, Levels and roof are the
 * image's measurements (fp03House.ts); the devices, attic areas and hand edits are written here
 * from the image. Image pixels of each floor, as there; the face lines below are that table's (it
 * keeps them private).
 *
 * - The Entry (ground) and the Landing (first) are the hallways: two-way switches at both ends.
 * - The stairs: a switch at the foot (Staircase) and one at the head (Stairwell); the spec links
 *   them across the two Levels, so both switch both stair lights.
 * - The Garage is attached (the board is in it), so it gets its light and switch.
 * - No door: the Store opens onto the Entry side, the Living onto the stairs, Bed 1 onto the Landing.
 */

const I = 90 / MM_PER_PX; // an inner Wall, 9 cm
const O = 240 / MM_PER_PX; // an outer Wall, 24 cm

/** The ground floor's faces (fp03House.ts `G`), and the room sides drawn from the other side. */
const G = {
  top: 250,
  right: 936,
  stairsWest: 359,
  officeEast: 258,
  left: 61,
  livingTop: 460,
  outdoorEast: 290,
  garageWestOutside: 527,
  garageTop: 503,
  laundryBottom: 372,
  pwdWest: 442,
  livingBottom: 746,
  entryWest: 258 + I,
  entryEast: 353,
  stairsWestOutside: 353 + I,
} as const;

/** The first floor's faces (fp03House.ts `F`). */
const F = {
  top: 460,
  right: 1939,
  bottomRight: 957,
  left: 1063,
  bedTop: 667,
  wirEast: 1355,
  bed4East: 1599,
  longWall: 1682,
  stairsTop: 749,
  stepEast: 1522,
} as const;

export const GROUND_DEVICES: readonly M4Device[] = [
  // The board stays where the Milestone 3 trace has it.
  wall("board", v(G.right), 650, -1, "Garage", "the board"),

  ceilingLight("Dining/Kitchen", P(560, 370)),
  wall("switch", v(G.outdoorEast), 430, 1, "Dining/Kitchen", "switch beside the sliding door"),
  wall("dishwasher", h(G.top), 600, 1, "Dining/Kitchen", "appliance, beside the sink"),
  wall("cooktop", h(G.garageTop), 712, -1, "Dining/Kitchen", "appliance, the hob on the back bench"),
  wall("oven", h(G.garageTop), 760, -1, "Dining/Kitchen", "appliance, under the back bench"),
  wall("socket", h(G.top), 480, 1, "Dining/Kitchen", "socket 1 of 4"),
  wall("socket", h(G.top), 770, 1, "Dining/Kitchen", "socket 2 of 4"),
  wall("socket", h(G.garageTop), 600, -1, "Dining/Kitchen", "socket 3 of 4"),
  wall("socket", h(G.garageTop), 800, -1, "Dining/Kitchen", "socket 4 of 4"),

  ceilingLight("Laundry", P(871, 311)),
  wall("switch", h(G.laundryBottom), 885, -1, "Laundry", "switch beside its door"),

  ceilingLight("Garage", P(731, 713)),
  wall("switch", v(G.garageWestOutside), 590, 1, "Garage", "switch beside its door from the house"),

  ceilingLight("PWD", P(481, 668)),
  wall("switch", v(G.pwdWest), 638, 1, "PWD", "switch beside its door"),

  ceilingLight("Entry", P(309, 835)),
  wall("switch", v(G.entryWest), 770, 1, "Entry", "two-way switch at the stairs end"),
  wall("switch", v(G.entryEast), 885, -1, "Entry", "two-way switch at the front door end"),

  ceilingLight("Home office", P(160, 894)),
  wall("switch", v(G.officeEast), 880, -1, "Home office", "switch beside its door"),

  ceilingLight("Store", P(160, 771)),
  wall("switch", v(G.officeEast), 772, -1, "Store", "switch on its Entry side (no door)"),

  ceilingLight("Staircase", P(440, 860)),
  wall(
    "switch",
    v(G.stairsWestOutside),
    845,
    1,
    "Staircase",
    "stairs switch at the foot (two-way with the head)",
  ),

  ceilingLight("Living", P(250, 603)),
  wall("switch", v(G.pwdWest - I), 720, -1, "Living", "switch where the stairs come in (no door)"),
  wall("socket", h(G.livingBottom), 200, -1, "Living", "socket on its long wall (bottom)"),
  wall("socket", v(G.left), 600, 1, "Living", "socket on the left wall (the top side is open)"),

  outside("light-wall", v(G.stairsWest - O), 955, -1, "outdoor light, on the porch by the front door"),
  outside("socket", h(G.livingTop - O), 150, -1, "outdoor socket, at the Outdoor living"),
];

export const FIRST_DEVICES: readonly M4Device[] = [
  ceilingLight("Bed 1", P(1209, 832)),
  wall("switch", v(F.wirEast), 780, -1, "Bed 1", "switch where it opens to the Landing (no door)"),
  wall("socket", v(F.left), 830, 1, "Bed 1", "socket on a long wall (left)"),
  wall("socket", v(F.wirEast), 900, -1, "Bed 1", "socket on a long wall (right)"),

  ceilingLight("Ens", P(1130, 563)),
  wall("switch", h(F.bedTop), 1118, -1, "Ens", "switch beside its door"),
  wall("socket", v(F.left), 580, 1, "Ens", "bathroom socket, by the basin"),

  ceilingLight("WIR", P(1280, 563)),
  wall("switch", h(F.bedTop), 1290, -1, "WIR", "switch beside its doorway"),

  ceilingLight("Bed 4", P(1480, 563)),
  wall("switch", h(F.bedTop), 1518, -1, "Bed 4", "switch beside its door"),
  wall("socket", h(F.top), 1580, 1, "Bed 4", "socket on a long wall (top, beside the window)"),
  wall("socket", h(F.bedTop), 1420, -1, "Bed 4", "socket on a long wall (bottom)"),

  ceilingLight("WC", P(1644, 523)),
  wall("switch", v(F.bed4East + I), 560, 1, "WC", "switch beside its door"),

  ceilingLight("Bed 3", P(1814, 563)),
  wall("switch", v(F.longWall + I), 585, 1, "Bed 3", "switch beside its door"),
  wall("socket", h(F.top), 1705, 1, "Bed 3", "socket on a long wall (top, beside the window)"),
  wall("socket", h(F.bedTop), 1814, -1, "Bed 3", "socket on a long wall (bottom)"),

  ceilingLight("Bed 2", P(1814, 815)),
  wall("switch", v(F.longWall + I), 750, 1, "Bed 2", "switch beside its door"),
  wall("socket", h(F.bedTop + I), 1814, 1, "Bed 2", "socket on a long wall (top)"),
  wall("socket", h(F.bottomRight), 1720, -1, "Bed 2", "socket on a long wall (bottom, beside the window)"),

  ceilingLight("Bath", P(1605, 856)),
  wall("switch", h(F.stairsTop + I), 1610, 1, "Bath", "switch beside its door"),
  wall("socket", v(F.stepEast + I), 930, 1, "Bath", "bathroom socket, by the basin"),

  ceilingLight("Stairwell", P(1441, 870)),
  wall("switch", v(F.wirEast + I), 770, 1, "Stairwell", "stairs switch at the head (two-way with the foot)"),

  ceilingLight("Landing", P(1500, 711)),
  wall("switch", h(F.bedTop + I), 1370, 1, "Landing", "two-way switch at the west end"),
  wall("switch", v(F.bed4East + I), 635, 1, "Landing", "two-way switch at the east end"),
];

/** The ticks that make the stairs two-way across the Levels (Circuit edit dialog → Switch links). */
export const STAIRS_LINKS = [
  "Staircase switch turns on Stairwell ceiling light",
  "Stairwell switch turns on Staircase ceiling light",
];

/** On the First floor: a Trunk area along the Landing, an Avoid area over the Bath, a Keep-out area for the hatch. */
export const AREAS: readonly M4Area[] = [
  {
    kind: "trunk",
    over: "the attic along the Landing, across the house",
    polygon: [P(1090, 698), P(1910, 698), P(1910, 728), P(1090, 728)],
  },
  { kind: "avoid", over: "the Bath", polygon: [P(1535, 765), P(1675, 765), P(1675, 950), P(1535, 950)] },
  {
    kind: "keep-out",
    over: "the attic hatch, over the Landing's east end",
    polygon: [P(1612, 605), P(1672, 605), P(1672, 655), P(1612, 655)],
  },
];

/**
 * The hand edits: Bed 3's sockets on a Circuit of their own, the Ens and Bath lights two-way from
 * both rooms' switches, a Room junction box placed in Bed 4, a dragged Waypoint (all on the First floor, the
 * Level the trace ends on); the Bed 2 light is the device moved.
 */
export const HAND_EDITS: M4HandEdits = {
  circuit: { name: "Bed 3 sockets", socketsFrom: "Bed 3" },
  switchLink: { rooms: ["Ens", "Bath"] },
  box: { in: "Bed 4" },
  moveLightIn: "Bed 2",
};

/**
 * The rule check Warnings (#274) the house raises as drawn: IP20 devices in wet and outdoor rooms (red, Set IP44 fixes them);
 * the main fuse: the oven's phase carries 3.5 kW + a third of the cooktop, 25.7 A on 25 A, and
 * no placement of the phases fits;
 * the voltage drop of L2, the longest lighting run, just over its 3 % limit.
 */
export const RULE_WARNINGS: readonly string[] = [
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Bath is IP20, needs IP44 (Bath light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Ens is IP20, needs IP44 (Ens light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Garage is IP20, needs IP44 (Garage light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Laundry is IP20, needs IP44 (Laundry light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Store is IP20, needs IP44 (Store light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Main board in Garage is IP20, needs IP44 (Garage board)",
  "ip-rating-by-room-type: IP rating too low: Socket in Bath is IP20, needs IP44 (Bath socket)",
  "ip-rating-by-room-type: IP rating too low: Socket in Ens is IP20, needs IP44 (Ens socket)",
  "ip-rating-by-room-type: IP rating too low: Socket in Outdoor is IP20, needs IP44 (Outdoor socket)",
  "ip-rating-by-room-type: IP rating too low: Switch in Bath is IP20, needs IP44 (Bath switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Ens is IP20, needs IP44 (Ens switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Garage is IP20, needs IP44 (Garage switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Laundry is IP20, needs IP44 (Laundry switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Store is IP20, needs IP44 (Store switch)",
  "main-fuse-exceeded: Main fuse exceeded: the main Meter's L1 carries 25.7 A on 25 A",
  "voltage-drop: Voltage drop on L2: 3.07 %, over its 3 % limit",
];

/**
 * The Warnings the finished fp-03 has: its RULE_WARNINGS, and the Ens and Bath two-way's Ls and Travelers ride the Hub
 * links between the two rooms, and with the Staircase two-way on the Stairwell → Staircase link
 * that link needs 9 cores, more than the biggest 1.5 mm² cable (7) holds.
 */
export const WARNINGS: readonly string[] = [
  "cable-core-overflow: Cable core overflow: the Hub link needs 9 cores, laid as 2 parallel cables",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Bath is IP20, needs IP44 (Bath light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Ens is IP20, needs IP44 (Ens light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Garage is IP20, needs IP44 (Garage light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Laundry is IP20, needs IP44 (Laundry light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Store is IP20, needs IP44 (Store light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Main board in Garage is IP20, needs IP44 (Garage board)",
  "ip-rating-by-room-type: IP rating too low: Socket in Bath is IP20, needs IP44 (Bath socket)",
  "ip-rating-by-room-type: IP rating too low: Socket in Ens is IP20, needs IP44 (Ens socket)",
  "ip-rating-by-room-type: IP rating too low: Socket in Outdoor is IP20, needs IP44 (Outdoor socket)",
  "ip-rating-by-room-type: IP rating too low: Switch in Bath is IP20, needs IP44 (Bath switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Ens is IP20, needs IP44 (Ens switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Garage is IP20, needs IP44 (Garage switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Laundry is IP20, needs IP44 (Laundry switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Store is IP20, needs IP44 (Store switch)",
  "main-fuse-exceeded: Main fuse exceeded: the main Meter's L1 carries 25.7 A on 25 A",
  "voltage-drop: Voltage drop on L2: 3.07 %, over its 3 % limit",
  // Re-optimize (accepted) splits the groups again from scratch, Waypoints or not: the dragged
  // Waypoint's cable is gone after it.
  "waypoint-has-no-cable: Waypoint has no cable",
];

/* ---------- Milestone 5 acceptance (#277) ---------- */

/** The IP Warnings, the first rows of the list: each fixed with its Set IP44. */
export const IP_WARNINGS = 14;

/**
 * After the IP fixes and the four trigger edits (see fp03-m5.e2e.ts): an AC unit on a new H-tariff
 * Meter set to No RCD; the main fuse raised to 32 A, then the main Meter's appliances (hob, oven,
 * dishwasher) all Locked onto L1; the lights' drop limit lowered to between L3 and the next lights
 * Circuit; the stair lights and the Circuit's two other two-way lights on Impulse relays.
 */
export const TRIGGERED_WARNINGS: readonly string[] = [
  // The relays' Ls and Lp lines ride the lights Circuit's Feeder: 9 cores, more than 7.
  "cable-core-overflow: Cable core overflow: the Feeder needs 9 cores, laid as 2 parallel cables",
  // Hob 2.4 kW + oven 3.5 kW + dishwasher 2 kW on L1, all three Locked there by hand.
  "main-fuse-exceeded: Main fuse exceeded: the main Meter's L1 carries 34.3 A on 32 A",
  "meter-without-rcd: The H-tariff Meter has no RCD",
  "phase-imbalance: Phases of the main Meter differ by 5.0 kVA (max 4.6 kVA)",
  // The untouched L2 (3.07 % on the 3 % limit) still over the lowered limit.
  "voltage-drop: Voltage drop on L2: 3.07 %, over its 1.65 % limit",
  "voltage-drop: Voltage drop on L3: 1.68 %, over its 1.65 % limit",
  // The acceptance's dragged Waypoint, its cable gone after the accepted Re-optimize.
  "waypoint-has-no-cable: Waypoint has no cable",
];

/**
 * After each trigger Warning's first fix (Add to RCD n, Use 2.5 mm² on L3 and on L2, Rebalance
 * phases, which keeps the Locked L1s).
 */
export const FINAL_WARNINGS: readonly string[] = [
  // No fix offered (the ticket's "no fix" rows): the Feeder overflow from the three Impulse relays.
  "cable-core-overflow: Cable core overflow: the Feeder needs 9 cores, laid as 2 parallel cables",
  // No fix offered: the main-Meter appliances Locked onto L1.
  "main-fuse-exceeded: Main fuse exceeded: the main Meter's L1 carries 34.3 A on 32 A",
  // L2 on 2.5 mm²: a smaller drop, still over the lowered 1.65 % limit (the 1 % upstream drop is most of it).
  "voltage-drop: Voltage drop on L2: 2.22 %, over its 1.65 % limit",
  // The acceptance's dragged Waypoint, its cable gone after the accepted Re-optimize.
  "waypoint-has-no-cable: Waypoint has no cable",
  // L2 on 2.5 mm² moves its cables to the rooms' 2.5 mm² boxes: the three Waypoints on its old
  // cables have no cable now.
  "waypoint-has-no-cable: Waypoint has no cable",
  "waypoint-has-no-cable: Waypoint has no cable",
  "waypoint-has-no-cable: Waypoint has no cable",
];
