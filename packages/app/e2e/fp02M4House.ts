import { FACE } from "./fp02House.ts";
import { P, ceilingLight, h, outside, v, wall, type M4Area, type M4Device } from "./m4Trace.ts";
import type { M4HandEdits } from "./m4Acceptance.ts";

/*
 * docs/fp-02.jpg for Milestone 4 (#193): its devices from the one device rule (PRD #172 "Testing
 * Decisions" → End to end → Devices) and its attic areas. The Walls, rooms, Openings and roof are
 * the Milestone 3 table's (fp02House.ts), traced again. Image pixels, as there.
 *
 * - The Entry is the hallway: two-way switches at its kitchen end and by the front door.
 * - The open-plan parts (Dining, Living, Kitchen, REF) have no door: their switches go where they
 *   open onto the rest.
 * - The Living's second long side is open to the Dining, so its second socket is on its bottom wall;
 *   Bed 4's west side is its door and robe front, so its second socket is on its bottom wall.
 */

const F = FACE;

export const DEVICES: readonly M4Device[] = [
  // The board stays where the Milestone 3 trace has it.
  wall("board", v(F.garageWest), 1600, 1, "Garage", "the board"),

  ceilingLight("Dining", P(500, 180)),
  wall("switch", v(F.left), 300, 1, "Dining", "switch where it opens to the Kitchen (no door)"),

  ceilingLight("Living", P(866, 270)),
  wall("switch", h(F.bed3Top), 740, -1, "Living", "switch where the Entry comes in (no door)"),
  wall("socket", v(F.right), 300, -1, "Living", "socket on its long wall (right)"),
  wall("socket", h(F.bed3Top), 900, -1, "Living", "socket on the bottom wall (other long side is open)"),

  ceilingLight("Kitchen", P(560, 470)),
  wall("switch", v(F.corridorEast), 605, -1, "Kitchen", "switch where the Entry comes in (no door)"),
  wall("cooktop", v(F.left), 470, 1, "Kitchen", "appliance"),
  wall("oven", v(F.left), 520, 1, "Kitchen", "appliance"),
  wall("dishwasher", h(F.wipTop), 370, -1, "Kitchen", "appliance"),
  wall("socket", v(F.left), 400, 1, "Kitchen", "socket 1 of 4"),
  wall("socket", v(F.left), 570, 1, "Kitchen", "socket 2 of 4"),
  wall("socket", v(F.left), 345, 1, "Kitchen", "socket 3 of 4"),
  wall("socket", v(F.corridorEast), 560, -1, "Kitchen", "socket 4 of 4"),

  ceilingLight("REF", P(560, 665)),
  wall("switch", v(F.wipRef), 640, 1, "REF", "switch at its open side (no door)"),

  ceilingLight("WIP", P(420, 668)),
  wall("switch", h(F.wipTopInside), 400, 1, "WIP", "switch beside its door"),

  ceilingLight("Bath", P(474, 843)),
  wall("switch", v(F.westRooms), 892, -1, "Bath", "switch beside its door"),
  wall("socket", h(F.bathTopInside), 500, 1, "Bath", "bathroom socket"),

  ceilingLight("Bed 2", P(474, 1128)),
  wall("switch", v(F.westRooms), 1230, -1, "Bed 2", "switch beside its door"),
  wall("socket", v(F.left), 1020, 1, "Bed 2", "socket on a long wall (left)"),
  wall("socket", v(F.westRooms), 1100, -1, "Bed 2", "socket on a long wall (right)"),

  ceilingLight("Robe (Bed 2)", P(418, 1308)),
  wall("switch", h(F.robe2TopInside), 495, 1, "Robe (Bed 2)", "switch beside its doorway"),

  ceilingLight("Ens", P(470, 1414)),
  wall("switch", v(F.wcEast), 1620, 1, "Ens", "switch beside its doorway from Bed 1"),
  wall("socket", v(F.left), 1370, 1, "Ens", "bathroom socket"),

  ceilingLight("WC", P(378, 1569)),
  wall("switch", v(F.wcEastInside), 1600, -1, "WC", "switch beside its door"),

  ceilingLight("WIR", P(596, 1569)),
  wall("switch", v(F.wirWest), 1600, 1, "WIR", "switch beside its doorway"),

  ceilingLight("Bed 1", P(502, 1824)),
  wall("switch", v(F.bed1East), 1760, -1, "Bed 1", "switch beside its door"),
  wall("socket", v(F.left), 1800, 1, "Bed 1", "socket on a long wall (left)"),
  wall("socket", v(F.bed1East), 1900, -1, "Bed 1", "socket on a long wall (right)"),

  ceilingLight("Entry", P(668, 1100)),
  wall("switch", v(F.corridorWest), 650, 1, "Entry", "two-way switch at the kitchen end"),
  wall("switch", h(F.front), 796, -1, "Entry", "two-way switch at the front door end"),

  ceilingLight("Bed 3", P(870, 650)),
  wall("switch", v(F.corridorEastInside), 830, 1, "Bed 3", "switch beside its door"),
  wall("socket", v(F.right), 530, -1, "Bed 3", "socket on a long wall (right)"),
  wall("socket", v(F.corridorEastInside), 650, 1, "Bed 3", "socket on a long wall (left)"),

  ceilingLight("Robe (Bed 3)", P(920, 830)),
  wall("switch", h(F.robe3TopInside), 1005, 1, "Robe (Bed 3)", "switch beside its doorway"),

  ceilingLight("Ldry", P(920, 940)),
  wall("switch", v(F.nookEastInside), 985, 1, "Ldry", "switch beside its door"),

  ceilingLight("Linen", P(770, 996)),
  wall("switch", v(F.nookEast), 995, -1, "Linen", "switch beside its doorway"),

  ceilingLight("Bed 4", P(900, 1186)),
  wall("switch", v(F.corridorEastInside), 1130, 1, "Bed 4", "switch beside its door"),
  wall("socket", v(F.right), 1300, -1, "Bed 4", "socket on its long wall (right)"),
  wall("socket", h(F.bed4Bottom), 900, -1, "Bed 4", "socket on the bottom wall (west side is door and robe)"),

  ceilingLight("Robe (Bed 4)", P(750, 1252)),
  wall("switch", h(F.robe4TopInside), 760, 1, "Robe (Bed 4)", "switch beside its doorway"),

  ceilingLight("Garage", P(956, 1625)),
  wall("switch", v(F.garageWest), 1470, 1, "Garage", "switch beside its door from the Entry"),

  outside("light-wall", v(F.porchWest), 1920, 1, "outdoor light, on the porch"),
  outside("socket", v(F.garageOuterRight), 1600, 1, "outdoor socket, on the Garage's side"),
];

/** A Trunk along the Entry, Avoid over the Bath, a Keep-out for the attic hatch in the Garage. */
export const AREAS: readonly M4Area[] = [
  {
    kind: "trunk",
    over: "the hallway (Entry)",
    polygon: [P(640, 560), P(700, 560), P(700, 1800), P(640, 1800)],
  },
  { kind: "avoid", over: "the Bath", polygon: [P(360, 730), P(590, 730), P(590, 960), P(360, 960)] },
  {
    kind: "keep-out",
    over: "the attic hatch, in the Garage",
    polygon: [P(850, 1400), P(930, 1400), P(930, 1480), P(850, 1480)],
  },
];

/**
 * The acceptance test's hand edits (#194): Bed 4's sockets on a Circuit of their own, the
 * Kitchen and Dining lights two-way from both rooms' switches (they are one open plan), a box
 * placed in Bed 1, a dragged Waypoint.
 */
export const HAND_EDITS: M4HandEdits = {
  circuit: { name: "Bed 4 sockets", socketsFrom: "Bed 4" },
  switchLink: { rooms: ["Kitchen", "Dining"] },
  box: { in: "Bed 1" },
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
