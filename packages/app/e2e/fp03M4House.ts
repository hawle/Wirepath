import { MM_PER_PX } from "./fp03House.ts";
import { P, ceilingLight, h, outside, v, wall, type M4Area, type M4Device } from "./m4Trace.ts";
import type { M4HandEdits } from "./m4Acceptance.ts";

/*
 * docs/fp-03.png for Milestone 4 (#193): its devices from the one device rule (PRD #172 "Testing
 * Decisions" → End to end → Devices) and its attic areas, on the First floor. The Walls, rooms,
 * Openings, Levels and roof are the Milestone 3 table's (fp03House.ts), traced again. Image
 * pixels of each floor, as there; the face lines below are that table's (it keeps them private).
 *
 * - The Entry (ground) and the Landing (first) are the hallways: two-way switches at both ends.
 * - The stairs: a switch at the foot (Staircase) and one at the head (Stairwell); the spec links
 *   them across the two Levels, so both switch both stair lights.
 * - The Garage is attached (the board is in it), so it gets its light and switch.
 * - Store and Bed 1 have no door: Bed 1 opens onto the Landing, the Store onto the Entry side.
 */

const I = 90 / MM_PER_PX; // an inner Wall, 9 cm
const O = 240 / MM_PER_PX; // an outer Wall, 24 cm

/** The ground floor's faces (fp03House.ts `G`), and the room sides drawn from the other side. */
const G = {
  top: 250,
  right: 936,
  garageBottom: 917,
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
  left: 1063,
  ensEast: 1198,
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

  ceilingLight("Dining/Kitchen", P(600, 350)),
  wall("switch", v(G.outdoorEast), 435, 1, "Dining/Kitchen", "switch beside the sliding door"),
  wall("dishwasher", h(G.top), 580, 1, "Dining/Kitchen", "appliance"),
  wall("cooktop", h(G.garageTop), 712, -1, "Dining/Kitchen", "appliance"),
  wall("oven", h(G.garageTop), 765, -1, "Dining/Kitchen", "appliance"),
  wall("socket", h(G.top), 500, 1, "Dining/Kitchen", "socket 1 of 4"),
  wall("socket", h(G.top), 780, 1, "Dining/Kitchen", "socket 2 of 4"),
  wall("socket", h(G.garageTop), 600, -1, "Dining/Kitchen", "socket 3 of 4"),
  wall("socket", h(G.garageTop), 820, -1, "Dining/Kitchen", "socket 4 of 4"),

  ceilingLight("Laundry", P(870, 310)),
  wall("switch", h(G.laundryBottom), 890, -1, "Laundry", "switch beside its door"),

  ceilingLight("Garage", P(730, 700)),
  wall("switch", v(G.garageWestOutside), 600, 1, "Garage", "switch beside its door from the house"),

  ceilingLight("PWD", P(480, 660)),
  wall("switch", v(G.pwdWest), 630, 1, "PWD", "switch beside its door"),

  ceilingLight("Entry", P(308, 835)),
  wall("switch", v(G.entryWest), 770, 1, "Entry", "two-way switch at the stairs end"),
  wall("switch", v(G.entryWest), 895, 1, "Entry", "two-way switch at the front door end"),

  ceilingLight("Home office", P(160, 900)),
  wall("switch", v(G.officeEast), 880, -1, "Home office", "switch beside its door"),

  ceilingLight("Store", P(160, 772)),
  wall("switch", v(G.officeEast), 770, -1, "Store", "switch on its Entry side (no door)"),

  ceilingLight("Staircase", P(440, 860)),
  wall(
    "switch",
    v(G.stairsWestOutside),
    840,
    1,
    "Staircase",
    "stairs switch at the foot (two-way with the head)",
  ),

  ceilingLight("Living", P(250, 620)),
  wall("switch", v(G.pwdWest - I), 720, -1, "Living", "switch where the stairs come in (no door)"),
  wall("socket", h(G.livingBottom), 200, -1, "Living", "socket on its long wall (bottom)"),
  wall("socket", v(G.left), 600, 1, "Living", "socket on the left wall (the other long side is open)"),

  outside("light-wall", v(G.stairsWest - O), 955, -1, "outdoor light, on the porch by the front door"),
  outside("socket", h(G.livingTop - O), 150, -1, "outdoor socket, at the Outdoor living"),
];

export const FIRST_DEVICES: readonly M4Device[] = [
  ceilingLight("Bed 1", P(1200, 830)),
  wall("switch", h(F.bedTop + I), 1330, 1, "Bed 1", "switch where it opens to the Landing (no door)"),
  wall("socket", v(F.left), 850, 1, "Bed 1", "socket on a long wall (left)"),
  wall("socket", v(F.wirEast), 900, -1, "Bed 1", "socket on a long wall (right)"),

  ceilingLight("Ens", P(1130, 560)),
  wall("switch", h(F.bedTop), 1110, -1, "Ens", "switch beside its door"),
  wall("socket", v(F.left), 560, 1, "Ens", "bathroom socket"),

  ceilingLight("WIR", P(1280, 560)),
  wall("switch", h(F.bedTop), 1300, -1, "WIR", "switch beside its doorway"),

  ceilingLight("Bed 4", P(1480, 560)),
  wall("switch", h(F.bedTop), 1515, -1, "Bed 4", "switch beside its door"),
  wall("socket", h(F.top), 1480, 1, "Bed 4", "socket on a long wall (top, under the window)"),
  wall("socket", h(F.bedTop), 1420, -1, "Bed 4", "socket on a long wall (bottom)"),

  ceilingLight("WC", P(1645, 520)),
  wall("switch", v(F.bed4East + I), 560, 1, "WC", "switch beside its door"),

  ceilingLight("Bed 3", P(1810, 560)),
  wall("switch", v(F.longWall + I), 580, 1, "Bed 3", "switch beside its door"),
  wall("socket", h(F.top), 1810, 1, "Bed 3", "socket on a long wall (top, under the window)"),
  wall("socket", h(F.bedTop), 1810, -1, "Bed 3", "socket on a long wall (bottom)"),

  ceilingLight("Bed 2", P(1810, 820)),
  wall("switch", v(F.longWall + I), 760, 1, "Bed 2", "switch beside its door"),
  wall("socket", v(F.right), 800, -1, "Bed 2", "socket on a long wall (right)"),
  wall("socket", v(F.longWall + I), 880, 1, "Bed 2", "socket on a long wall (left)"),

  ceilingLight("Bath", P(1600, 850)),
  wall("switch", h(F.stairsTop + I), 1620, 1, "Bath", "switch beside its door"),
  wall("socket", v(F.stepEast + I), 850, 1, "Bath", "bathroom socket"),

  ceilingLight("Stairwell", P(1440, 870)),
  wall("switch", v(F.wirEast + I), 770, 1, "Stairwell", "stairs switch at the head (two-way with the foot)"),

  ceilingLight("Landing", P(1500, 712)),
  wall("switch", h(F.bedTop + I), 1370, 1, "Landing", "two-way switch at the west end"),
  wall("switch", v(F.bed4East + I), 640, 1, "Landing", "two-way switch at the east end"),
];

/** The ticks that make the stairs two-way across the Levels (Circuit edit dialog → Switch links). */
export const STAIRS_LINKS = [
  "Staircase switch turns on Stairwell ceiling light",
  "Stairwell switch turns on Staircase ceiling light",
];

/** On the First floor: a Trunk along the Landing, Avoid over the Bath, a Keep-out for the hatch. */
export const AREAS: readonly M4Area[] = [
  {
    kind: "trunk",
    over: "the attic along the Landing, across the house",
    polygon: [P(1100, 700), P(1900, 700), P(1900, 730), P(1100, 730)],
  },
  { kind: "avoid", over: "the Bath", polygon: [P(1540, 780), P(1670, 780), P(1670, 950), P(1540, 950)] },
  {
    kind: "keep-out",
    over: "the attic hatch, over the Landing's east end",
    polygon: [P(1615, 600), P(1675, 600), P(1675, 660), P(1615, 660)],
  },
];

/**
 * The acceptance test's hand edits (#194): Bed 2's sockets on a Circuit of their own, the WC
 * and Bath lights two-way from both rooms' switches, a box placed in Bed 3, a dragged Waypoint
 * (all on the First floor, the Level the trace ends on); the Bed 4 light is the device moved.
 */
export const HAND_EDITS: M4HandEdits = {
  circuit: { name: "Bed 2 sockets", socketsFrom: "Bed 2" },
  switchLink: { rooms: ["WC", "Bath"] },
  box: { in: "Bed 3" },
  moveLightIn: "Bed 4",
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
  "voltage-drop: Voltage drop on L2: 3.05 %, over its 3 % limit",
];

/**
 * The Warnings the finished fp-03 has: its rule check Warnings, as drawn (RULE_WARNINGS), and the
 * dragged Waypoint left without its cable once the accepted Re-optimize splits the groups again.
 */
export const WARNINGS: readonly string[] = [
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
  "voltage-drop: Voltage drop on L2: 3.05 %, over its 3 % limit",
  "waypoint-has-no-cable: Waypoint has no cable",
];
