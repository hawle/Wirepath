import { FACE } from "./fp01House.ts";
import { P, ceilingLight, h, outside, v, wall, type M4Area, type M4Device } from "./m4Trace.ts";
import type { M4HandEdits } from "./m4Acceptance.ts";

/*
 * docs/fp-01.png for Milestone 4 (#193): its devices from the one device rule (PRD #172 "Testing
 * Decisions" → End to end → Devices) and its attic areas. The Walls, rooms, Openings and roof are
 * the Milestone 3 table's (fp01House.ts), traced again. Image pixels, as there.
 *
 * - No hallway room (the bedrooms open onto the Family room, Dining area and Kitchen), so no
 *   two-way switches.
 * - The Dining area and the Kitchen are open-plan parts with no door: their switches go beside the
 *   front door and on the Kitchen's side of the open plan.
 */

const F = FACE;

export const DEVICES: readonly M4Device[] = [
  // The board stays where the Milestone 3 trace has it.
  wall("board", v(F.utilityFar), 950, 1, "Closet", "the board"),

  ceilingLight("Bedroom #2", P(391, 540)),
  wall("switch", h(F.hall), 430, -1, "Bedroom #2", "switch beside its door"),
  wall("socket", v(F.left), 300, 1, "Bedroom #2", "socket on a long wall (left)"),
  wall("socket", v(F.bedroom2), 600, -1, "Bedroom #2", "socket on a long wall (right)"),

  ceilingLight("Bedroom #2 closet", P(639, 387)),
  wall("switch", v(F.bedroom2Far), 300, 1, "Bedroom #2 closet", "switch beside its doorway"),

  ceilingLight("Bedroom #3 closet", P(639, 645)),
  wall("switch", v(F.bedroom3Far), 750, -1, "Bedroom #3 closet", "switch beside its doorway"),

  ceilingLight("Bedroom #3", P(884, 540)),
  wall("switch", h(F.hall), 905, -1, "Bedroom #3", "switch beside its door"),
  wall("socket", v(F.bedroom3), 400, 1, "Bedroom #3", "socket on a long wall (left)"),
  wall("socket", v(F.bath), 500, -1, "Bedroom #3", "socket on a long wall (right)"),

  ceilingLight("Bathroom", P(1178, 540)),
  wall("switch", h(F.hall), 1150, -1, "Bathroom", "switch beside its door"),
  wall("socket", v(F.bathFar), 650, 1, "Bathroom", "bathroom socket"),

  ceilingLight("Master Bedroom", P(1542, 540)),
  wall("switch", h(F.hall), 1440, -1, "Master Bedroom", "switch beside its door"),
  wall("socket", h(F.top), 1350, 1, "Master Bedroom", "socket on a long wall (top)"),
  wall("socket", h(F.hall), 1550, -1, "Master Bedroom", "socket on a long wall (bottom)"),

  ceilingLight("Closet", P(1677, 925)),
  wall("switch", h(F.hallFar), 1740, 1, "Closet", "switch beside its door"),

  ceilingLight("Washroom", P(1677, 1215)),
  wall("switch", v(F.utilityFar), 1205, 1, "Washroom", "switch beside its door from the Kitchen"),

  ceilingLight("Linen closet", P(1677, 1407)),
  wall("switch", h(F.linenFar), 1585, 1, "Linen closet", "switch beside its doorway"),

  ceilingLight("Family room", P(526, 1116)),
  wall("switch", h(F.bottom), 700, -1, "Family room", "switch beside the front door"),
  wall("socket", v(F.left), 850, 1, "Family room", "socket on a long wall (left)"),
  wall("socket", h(F.hallFar), 400, 1, "Family room", "socket on a long wall (top)"),

  ceilingLight("Dining area", P(1002, 1116)),
  wall("switch", h(F.bottom), 860, -1, "Dining area", "switch beside the front door (no door of its own)"),

  ceilingLight("Kitchen", P(1351, 1116)),
  wall("switch", h(F.hallFar), 1285, 1, "Kitchen", "switch where it opens to the Dining area (no door)"),
  wall("cooktop", v(F.utility), 1065, -1, "Kitchen", "appliance"),
  wall("dishwasher", h(F.bottom), 1260, -1, "Kitchen", "appliance"),
  wall("socket", v(F.utility), 880, -1, "Kitchen", "socket 1 of 4"),
  wall("socket", v(F.utility), 1150, -1, "Kitchen", "socket 2 of 4"),
  wall("socket", h(F.bottom), 1480, -1, "Kitchen", "socket 3 of 4"),
  wall("socket", h(F.hallFar), 1480, 1, "Kitchen", "socket 4 of 4"),

  outside("light-wall", h(F.outerBottom), 870, 1, "outdoor light, by the front door"),
  outside("socket", h(F.outerBottom), 1200, 1, "outdoor socket"),
];

/** A Trunk along the open plan under the bedroom row, Avoid over the Bathroom, a Keep-out for the hatch. */
export const AREAS: readonly M4Area[] = [
  {
    kind: "trunk",
    over: "the attic along the bedroom row, across the house",
    polygon: [P(260, 838), P(1740, 838), P(1740, 878), P(260, 878)],
  },
  { kind: "avoid", over: "the Bathroom", polygon: [P(1100, 300), P(1255, 300), P(1255, 740), P(1100, 740)] },
  {
    kind: "keep-out",
    over: "the attic hatch, in the Dining area",
    polygon: [P(950, 1300), P(1050, 1300), P(1050, 1380), P(950, 1380)],
  },
];

/**
 * The acceptance test's hand edits (#194): Master Bedroom's sockets on a Circuit of their own,
 * the Kitchen and Dining area lights two-way from both rooms' switches (they are one open plan),
 * a box placed outdoors beside the outdoor light (the one house with an outdoor box), a dragged
 * Waypoint.
 */
export const HAND_EDITS: M4HandEdits = {
  circuit: { name: "Master Bedroom sockets", socketsFrom: "Master Bedroom" },
  switchLink: { rooms: ["Kitchen", "Dining area"] },
  box: { in: "Outdoor" },
};

/**
 * The rule check Warnings (#274) the house raises as drawn: IP20 devices in wet and outdoor rooms (red, Set IP44 fixes them).
 */
export const RULE_WARNINGS: readonly string[] = [
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Bathroom is IP20, needs IP44 (Bathroom light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Washroom is IP20, needs IP44 (Washroom light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Socket in Bathroom is IP20, needs IP44 (Bathroom socket)",
  "ip-rating-by-room-type: IP rating too low: Socket in Outdoor is IP20, needs IP44 (Outdoor socket)",
  "ip-rating-by-room-type: IP rating too low: Switch in Bathroom is IP20, needs IP44 (Bathroom switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Washroom is IP20, needs IP44 (Washroom switch)",
];

/** The Warnings the finished fp-01 has: its rule check Warnings, as drawn (RULE_WARNINGS). */
export const WARNINGS: readonly string[] = [
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Bathroom is IP20, needs IP44 (Bathroom light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Washroom is IP20, needs IP44 (Washroom light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Socket in Bathroom is IP20, needs IP44 (Bathroom socket)",
  "ip-rating-by-room-type: IP rating too low: Socket in Outdoor is IP20, needs IP44 (Outdoor socket)",
  "ip-rating-by-room-type: IP rating too low: Switch in Bathroom is IP20, needs IP44 (Bathroom switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Washroom is IP20, needs IP44 (Washroom switch)",
];
