import { FACE, MM_PER_PX, THICKNESS_MM } from "./exampleHouse.ts";
import { P, ceilingLight, h, outside, v, wall, type M4Area, type M4Device } from "./m4Trace.ts";
import type { M4HandEdits } from "./m4Acceptance.ts";

/*
 * The sample house (docs/example-floorplan.png) for Milestone 4 (#193): its devices from the one
 * device rule (PRD #172 "Testing Decisions" → End to end → Devices) and its attic areas. The
 * Walls, rooms, Openings and roof are the Milestone 2 table's (exampleHouse.ts), traced again.
 * Image pixels, as there.
 *
 * - The Garage is a detached building: v1 has no runs between buildings, so it gets no devices.
 * - The house has no hallway room (the Living runs down the hall to the entrance), so no
 *   two-way switches.
 */

const F = FACE;
const PX = (mm: number) => mm / MM_PER_PX;
/** The room sides of Walls the table draws from the other side. */
const laundryInside = F.laundryX - PX(THICKNESS_MM.bedrooms);
const between23Inside = F.between23 + PX(THICKNESS_MM.thin);

export const DEVICES: readonly M4Device[] = [
  // The board stays where the sample has it.
  wall("board", v(F.left), 440, 1, "Laundry", "the board"),

  ceilingLight("Living", P(420, 250)),
  wall("switch", h(F.bottom), 350, -1, "Living", "switch beside the front door"),
  wall("socket", v(F.bedroomsX), 250, -1, "Living", "socket on a long wall (Bedroom 3's)"),
  wall("socket", h(F.lowerY), 700, -1, "Living", "socket on a long wall (along the hall)"),

  ceilingLight("Kitchen", P(220, 280)),
  wall("switch", h(F.laundryY), 275, -1, "Kitchen", "switch beside its opening to the Living"),
  wall("cooktop", v(F.left), 270, 1, "Kitchen", "appliance"),
  wall("oven", v(F.left), 245, 1, "Kitchen", "appliance"),
  wall("dishwasher", h(F.laundryY), 230, -1, "Kitchen", "appliance"),
  wall("socket", v(F.left), 385, 1, "Kitchen", "socket 1 of 4"),
  wall("socket", h(F.top), 160, 1, "Kitchen", "socket 2 of 4"),
  wall("socket", h(F.laundryY), 180, -1, "Kitchen", "socket 3 of 4"),
  wall("socket", h(F.laundryY), 255, -1, "Kitchen", "socket 4 of 4"),

  ceilingLight("Laundry", P(200, 450)),
  wall("switch", v(laundryInside), 480, -1, "Laundry", "switch beside its door"),

  ceilingLight("Bathroom", P(455, 470)),
  wall("switch", h(F.lowerYInside), 485, 1, "Bathroom", "switch beside its door"),
  wall("socket", v(F.bathroomRight), 480, -1, "Bathroom", "bathroom socket"),

  ceilingLight("Bedroom 1", P(660, 470)),
  wall("switch", h(F.lowerYInside), 640, 1, "Bedroom 1", "switch beside its door"),
  wall("socket", h(F.lowerYInside), 740, 1, "Bedroom 1", "socket on a long wall (top)"),
  wall("socket", h(F.bottom), 660, -1, "Bedroom 1", "socket on a long wall (bottom)"),

  ceilingLight("Bedroom 2", P(720, 250)),
  wall("switch", h(F.bedroomsYInside), 712, -1, "Bedroom 2", "switch beside its door"),
  wall("socket", v(F.right), 260, -1, "Bedroom 2", "socket on a long wall (right)"),
  wall("socket", v(between23Inside), 260, 1, "Bedroom 2", "socket on a long wall (left)"),

  ceilingLight("Bedroom 3", P(600, 250)),
  wall("switch", h(F.bedroomsYInside), 570, -1, "Bedroom 3", "switch beside its door"),
  wall("socket", v(F.bedroomsXInside), 260, 1, "Bedroom 3", "socket on a long wall (left)"),
  wall("socket", v(F.between23), 260, -1, "Bedroom 3", "socket on a long wall (right)"),

  outside("light-wall", h(F.outerBottom), 360, 1, "outdoor light, by the front door"),
  outside("socket", h(F.outerTop), 300, -1, "outdoor socket, on the terrace"),
];

/** A Trunk along the hall, a Keep-out for the attic hatch in the Living, Avoid over the Bathroom. */
export const AREAS: readonly M4Area[] = [
  {
    kind: "trunk",
    over: "the hall in front of the bedrooms",
    polygon: [P(300, 368), P(770, 368), P(770, 400), P(300, 400)],
  },
  {
    kind: "keep-out",
    over: "the attic hatch, in the Living",
    polygon: [P(470, 300), P(510, 300), P(510, 330), P(470, 330)],
  },
  { kind: "avoid", over: "the Bathroom", polygon: [P(390, 420), P(520, 420), P(520, 530), P(390, 530)] },
];

/**
 * The acceptance test's hand edits (#194): Bedroom 3's sockets on a Circuit of their own, the
 * Kitchen and Laundry lights two-way from both rooms' switches, a box placed in Bedroom 2, a dragged Waypoint; the
 * Bathroom light is the device moved.
 */
export const HAND_EDITS: M4HandEdits = {
  circuit: { name: "Bedroom 3 sockets", socketsFrom: "Bedroom 3" },
  switchLink: { rooms: ["Kitchen", "Laundry"] },
  box: { in: "Bedroom 2" },
  moveLightIn: "Bathroom",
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
