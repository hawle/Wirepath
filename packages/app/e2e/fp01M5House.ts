import { FACE } from "./fp01House.ts";
import { P, ceilingLight, h, outside, v, wall, type M4Area, type M4Device } from "./m4Trace.ts";
import type { M4HandEdits } from "./m4Acceptance.ts";

/*
 * docs/fp-01.png for Milestone 5 (#258): traced again from the image with Milestone 4's
 * room-by-room device rule (PRD #172 "Testing Decisions" → End to end → Devices) and its four hand
 * edits. The Walls, rooms, Openings and roof are the image's measurements (fp01House.ts); the
 * devices, attic areas and hand edits are written here from the image. Image pixels, as there.
 *
 * - No hallway room (the bedrooms open onto the Family room, Dining area and Kitchen), so no
 *   two-way switches.
 * - A door's switch goes on its latch side, away from the hinge the image draws.
 * - The Dining area and the Kitchen are open-plan parts with no door: the Dining area's switch goes
 *   beside the front door, the Kitchen's on its top Wall (the Bathroom and Master Bedroom doors
 *   take most of it, so it sits between them).
 * - The Family room's right side is open to the Dining area, so its second socket is on its top Wall.
 */

const F = FACE;

export const DEVICES: readonly M4Device[] = [
  // The board stays where the Milestone 3 trace has it.
  wall("board", v(F.utilityFar), 950, 1, "Closet", "the board"),

  ceilingLight("Bedroom #2", P(391, 520)),
  wall("switch", h(F.hall), 440, -1, "Bedroom #2", "switch beside its door"),
  wall("socket", v(F.left), 295, 1, "Bedroom #2", "socket on a long wall (left)"),
  wall("socket", v(F.bedroom2), 620, -1, "Bedroom #2", "socket on a long wall (right)"),

  ceilingLight("Bedroom #2 closet", P(639, 387)),
  wall("switch", v(F.bedroom2Far), 488, 1, "Bedroom #2 closet", "switch beside its doorway"),

  ceilingLight("Bedroom #3 closet", P(639, 645)),
  wall("switch", v(F.bedroom3Far), 745, -1, "Bedroom #3 closet", "switch beside its doorway"),

  ceilingLight("Bedroom #3", P(884, 520)),
  wall("switch", h(F.hall), 912, -1, "Bedroom #3", "switch beside its door"),
  wall("socket", v(F.bedroom3), 420, 1, "Bedroom #3", "socket on a long wall (left)"),
  wall("socket", v(F.bath), 560, -1, "Bedroom #3", "socket on a long wall (right)"),

  ceilingLight("Bathroom", P(1178, 520)),
  wall("switch", h(F.hall), 1160, -1, "Bathroom", "switch beside its door"),
  wall("socket", v(F.bathFar), 650, 1, "Bathroom", "bathroom socket, by the basin"),

  ceilingLight("Master Bedroom", P(1542, 520)),
  wall("switch", h(F.hall), 1440, -1, "Master Bedroom", "switch beside its door"),
  wall("socket", h(F.top), 1360, 1, "Master Bedroom", "socket on a long wall (top)"),
  wall("socket", h(F.hall), 1560, -1, "Master Bedroom", "socket on a long wall (bottom)"),

  ceilingLight("Closet", P(1677, 925)),
  wall("switch", h(F.hallFar), 1622, 1, "Closet", "switch beside its door"),

  ceilingLight("Washroom", P(1677, 1215)),
  wall("switch", v(F.utilityFar), 1200, 1, "Washroom", "switch beside its door from the Kitchen"),

  ceilingLight("Linen closet", P(1677, 1407)),
  wall("switch", h(F.linenFar), 1585, 1, "Linen closet", "switch beside its doorway"),

  ceilingLight("Family room", P(526, 1116)),
  wall("switch", h(F.bottom), 700, -1, "Family room", "switch beside the front door"),
  wall("socket", v(F.left), 860, 1, "Family room", "socket on its long wall (left)"),
  wall("socket", h(F.hallFar), 380, 1, "Family room", "socket on the top wall (the right side is open)"),

  ceilingLight("Dining area", P(1002, 1116)),
  wall("switch", h(F.bottom), 862, -1, "Dining area", "switch beside the front door (no door of its own)"),

  ceilingLight("Kitchen", P(1351, 1116)),
  wall(
    "switch",
    h(F.hallFar),
    1286,
    1,
    "Kitchen",
    "switch on its top wall, between the Bathroom and Master Bedroom doors (no door)",
  ),
  wall("cooktop", v(F.utility), 1065, -1, "Kitchen", "appliance, the range"),
  wall("dishwasher", h(F.bottom), 1270, -1, "Kitchen", "appliance, beside the sink"),
  wall("socket", v(F.utility), 880, -1, "Kitchen", "socket 1 of 4"),
  wall("socket", v(F.utility), 1150, -1, "Kitchen", "socket 2 of 4"),
  wall("socket", h(F.bottom), 1495, -1, "Kitchen", "socket 3 of 4"),
  wall("socket", h(F.hallFar), 1460, 1, "Kitchen", "socket 4 of 4"),

  outside("light-wall", h(F.outerBottom), 870, 1, "outdoor light, beside the front door"),
  outside("socket", v(F.outerLeft), 880, -1, "outdoor socket, on the Family room's side"),
];

/** A Trunk area along the bedroom row, an Avoid area over the Bathroom, a Keep-out area for the hatch in the Family room. */
export const AREAS: readonly M4Area[] = [
  {
    kind: "trunk",
    over: "the attic along the bedroom row, across the house",
    polygon: [P(260, 836), P(1740, 836), P(1740, 876), P(260, 876)],
  },
  { kind: "avoid", over: "the Bathroom", polygon: [P(1095, 300), P(1260, 300), P(1260, 745), P(1095, 745)] },
  {
    kind: "keep-out",
    over: "the attic hatch, in the Family room",
    polygon: [P(400, 1250), P(480, 1250), P(480, 1320), P(400, 1320)],
  },
];

/**
 * The hand edits: Bedroom #3's sockets on a Circuit of their own, the Kitchen and Dining area
 * lights two-way from both rooms' switches (they are one open plan), a Room junction box placed outdoors beside
 * the outdoor light (the one house with an outdoor one), a dragged Waypoint.
 */
export const HAND_EDITS: M4HandEdits = {
  circuit: { name: "Bedroom #3 sockets", socketsFrom: "Bedroom #3" },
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

/* ---------- Milestone 5 acceptance (#277) ---------- */

/** The IP Warnings, the first rows of the list: each fixed with its Set IP44. */
export const IP_WARNINGS = 6;

/**
 * After the IP fixes and the two trigger edits: the Kitchen lights Circuit set to B16 by hand on
 * its 1.5 mm², and the Bathroom socket's Circuit set to No RCD. The untouched proposal raises
 * nothing by itself here. `kitchen` and `bathroom` are those Circuits' labels.
 */
export const triggeredWarnings = (kitchen: string, bathroom: string): readonly string[] => [
  `breaker-vs-cross-section: Breaker too big for the cable: ${kitchen} has B16 on 1.5 mm²`,
  `rcd-30ma: No 30 mA RCD: ${bathroom} needs one`,
];

/** After each trigger Warning's first fix (Use B10, Add to RCD n): nothing left. */
export const FINAL_WARNINGS: readonly string[] = [];
