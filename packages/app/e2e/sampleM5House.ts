import { FACE, MM_PER_PX, THICKNESS_MM } from "./exampleHouse.ts";
import { P, ceilingLight, h, outside, v, wall, type M4Area, type M4Device } from "./m4Trace.ts";
import type { M4HandEdits } from "./m4Acceptance.ts";

/*
 * The sample house (docs/example-floorplan.png) for Milestone 5 (#258): traced again from the image
 * with Milestone 4's room-by-room device rule (PRD #172 "Testing Decisions" → End to end →
 * Devices) and its four hand edits, as the acceptance house the Milestone 5 checks build on. The
 * Walls, rooms, Openings and roof are the image's measurements (exampleHouse.ts); the devices,
 * attic areas and hand edits are written here from the image. Image pixels, as there.
 *
 * - The Garage is a detached building: v1 routes no cable between buildings, so it gets no devices.
 * - The house has no hallway room (the Living runs down the hall to the entrance), so no
 *   two-way switches.
 * - The Kitchen opens onto the Living with no door: its switch goes on its bottom Wall beside the
 *   opening. Its left Wall has two windows, so the appliances and sockets go between them.
 */

const F = FACE;
const PX = (mm: number) => mm / MM_PER_PX;
/** The room sides of Walls the table draws from the other side. */
const laundryInside = F.laundryX - PX(THICKNESS_MM.bedrooms);
const between23Inside = F.between23 + PX(THICKNESS_MM.thin);

export const DEVICES: readonly M4Device[] = [
  // The board stays where the sample has it.
  wall("board", v(F.left), 440, 1, "Laundry", "the board"),

  ceilingLight("Living", P(410, 262)),
  wall("switch", h(F.bottom), 352, -1, "Living", "switch beside the front door"),
  wall("socket", v(F.bedroomsX), 300, -1, "Living", "socket on a long wall (Bedroom 3's)"),
  wall("socket", h(F.lowerY), 412, -1, "Living", "socket on a long wall (along the hall)"),

  ceilingLight("Kitchen", P(220, 284)),
  wall("switch", h(F.laundryY), 282, -1, "Kitchen", "switch beside its opening to the Living (no door)"),
  wall("cooktop", v(F.left), 258, 1, "Kitchen", "appliance"),
  wall("oven", v(F.left), 280, 1, "Kitchen", "appliance"),
  wall("dishwasher", h(F.laundryY), 222, -1, "Kitchen", "appliance"),
  wall("socket", v(F.left), 238, 1, "Kitchen", "socket 1 of 4"),
  wall("socket", v(F.left), 378, 1, "Kitchen", "socket 2 of 4"),
  wall("socket", h(F.laundryY), 176, -1, "Kitchen", "socket 3 of 4"),
  wall("socket", h(F.laundryY), 258, -1, "Kitchen", "socket 4 of 4"),

  ceilingLight("Laundry", P(219, 474)),
  wall("switch", v(laundryInside), 478, -1, "Laundry", "switch beside its door"),

  ceilingLight("Bathroom", P(455, 476)),
  wall("switch", h(F.lowerYInside), 490, 1, "Bathroom", "switch beside its door"),
  wall("socket", v(F.bathroomRight), 490, -1, "Bathroom", "bathroom socket"),

  ceilingLight("Bedroom 1", P(657, 478)),
  wall("switch", h(F.lowerYInside), 635, 1, "Bedroom 1", "switch beside its door"),
  wall("socket", h(F.lowerYInside), 745, 1, "Bedroom 1", "socket on a long wall (top)"),
  wall("socket", h(F.bottom), 660, -1, "Bedroom 1", "socket on a long wall (bottom)"),

  ceilingLight("Bedroom 3", P(601, 261)),
  wall("switch", h(F.bedroomsYInside), 575, -1, "Bedroom 3", "switch beside its door"),
  wall("socket", v(F.bedroomsXInside), 270, 1, "Bedroom 3", "socket on a long wall (left)"),
  wall("socket", v(F.between23), 270, -1, "Bedroom 3", "socket on a long wall (right)"),

  ceilingLight("Bedroom 2", P(724, 261)),
  wall("switch", h(F.bedroomsYInside), 713, -1, "Bedroom 2", "switch beside its door"),
  wall("socket", v(F.right), 270, -1, "Bedroom 2", "socket on a long wall (right)"),
  wall("socket", v(between23Inside), 270, 1, "Bedroom 2", "socket on a long wall (left)"),

  outside("light-wall", h(F.outerBottom), 355, 1, "outdoor light, beside the front door"),
  outside("socket", h(F.outerTop), 320, -1, "outdoor socket, on the terrace"),
];

/** A Trunk area along the hall, an Avoid area over the Bathroom, a Keep-out area for the attic hatch in the Living. */
export const AREAS: readonly M4Area[] = [
  {
    kind: "trunk",
    over: "the hall in front of the bedrooms",
    polygon: [P(310, 370), P(770, 370), P(770, 398), P(310, 398)],
  },
  { kind: "avoid", over: "the Bathroom", polygon: [P(385, 415), P(525, 415), P(525, 535), P(385, 535)] },
  {
    kind: "keep-out",
    over: "the attic hatch, in the Living",
    polygon: [P(440, 300), P(480, 300), P(480, 330), P(440, 330)],
  },
];

/**
 * The hand edits: Bedroom 1's sockets on a Circuit of their own, the Kitchen and Laundry lights
 * two-way from both rooms' switches, a Room junction box placed in Bedroom 3, a dragged Waypoint; the Bedroom 2
 * light is the device moved.
 */
export const HAND_EDITS: M4HandEdits = {
  circuit: { name: "Bedroom 1 sockets", socketsFrom: "Bedroom 1" },
  switchLink: { rooms: ["Kitchen", "Laundry"] },
  box: { in: "Bedroom 3" },
  moveLightIn: "Bedroom 2",
};

/**
 * The rule check Warnings (#274) the house raises as drawn: IP20 devices in wet and outdoor rooms (red, Set IP44 fixes them);
 * the main fuse: the oven's phase carries 3.5 kW + a third of the cooktop, 25.7 A on 25 A, and
 * no placement of the phases fits.
 */
export const RULE_WARNINGS: readonly string[] = [
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Bathroom is IP20, needs IP44 (Bathroom light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Laundry is IP20, needs IP44 (Laundry light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Main board in Laundry is IP20, needs IP44 (Laundry board)",
  "ip-rating-by-room-type: IP rating too low: Socket in Bathroom is IP20, needs IP44 (Bathroom socket)",
  "ip-rating-by-room-type: IP rating too low: Socket in Outdoor is IP20, needs IP44 (Outdoor socket)",
  "ip-rating-by-room-type: IP rating too low: Switch in Bathroom is IP20, needs IP44 (Bathroom switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Laundry is IP20, needs IP44 (Laundry switch)",
  "main-fuse-exceeded: Main fuse exceeded: the main Meter's L1 carries 25.7 A on 25 A",
];

/** The Warnings the finished sample house has: its rule check Warnings, as drawn (RULE_WARNINGS). */
export const WARNINGS: readonly string[] = [
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Bathroom is IP20, needs IP44 (Bathroom light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Ceiling light in Laundry is IP20, needs IP44 (Laundry light-ceiling)",
  "ip-rating-by-room-type: IP rating too low: Main board in Laundry is IP20, needs IP44 (Laundry board)",
  "ip-rating-by-room-type: IP rating too low: Socket in Bathroom is IP20, needs IP44 (Bathroom socket)",
  "ip-rating-by-room-type: IP rating too low: Socket in Outdoor is IP20, needs IP44 (Outdoor socket)",
  "ip-rating-by-room-type: IP rating too low: Switch in Bathroom is IP20, needs IP44 (Bathroom switch)",
  "ip-rating-by-room-type: IP rating too low: Switch in Laundry is IP20, needs IP44 (Laundry switch)",
  "main-fuse-exceeded: Main fuse exceeded: the main Meter's L1 carries 25.7 A on 25 A",
];

/* ---------- Milestone 5 acceptance (#277) ---------- */

/** The IP Warnings, the first rows of the list: each fixed with its Set IP44. */
export const IP_WARNINGS = 7;

/**
 * What is left once the IP Warnings are fixed: the sample house has no trigger edit, so this is what
 * the untouched proposal raises by itself, each row with its reason for the user to review.
 */
export const FINAL_WARNINGS: readonly string[] = [
  // The default main Meter is 3 × 25 A (#270). The cooktop (7.2 kW on all three phases) and the
  // oven (3.5 kW on one) put 2.4 + 3.5 kW on L1: 25.7 A. The rule adds every Circuit's assessed
  // load with no diversity between Circuits (research §3.2), so no placement of the phases fits.
  "main-fuse-exceeded: Main fuse exceeded: the main Meter's L1 carries 25.7 A on 25 A",
];
