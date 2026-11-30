/*
 * The house of docs/fp-02.jpg (1400 x 2100 px), measured once on the image: a narrow single-storey
 * four-bedroom house with an attached garage and a porch. The fp02 spec (fp02.e2e.ts) traces it
 * through the UI from an empty project, the way packages/app/e2e/acceptance.e2e.ts traces the
 * example house (see packages/engine/src/example-house.ts for the shape this table follows).
 *
 * Everything is in image pixels. The plan has no overall dimension lines, only room sizes in
 * metres, rounded to 10 cm: it is calibrated on the Garage's inner length (5.6 m) and checked on
 * Bed 1's inner width (3.4 m). `imageToPlan` turns a pixel into plan mm the way the app places the
 * calibrated image (Calibration point A on the plan origin).
 *
 * Faces lie on the edges of the image's dark bands (a band from pixel 612 to 620 has its faces at
 * 612 and 621). Each chain draws the faces on one side of its Walls and types the thickness of the
 * other side; the partner faces that land a thickness away are derived here from the typed
 * thickness, so the chains that start or end on them start or end exactly there.
 *
 * Not exact architecture: the kitchen bench, the island, the shower screen and the robe shelves
 * are left out; the robe, linen and REF fronts are drawn as thin lines on the image and become
 * Walls as thick as their end stubs with a wide Opening (a Passage, the catalog has no sliding
 * door), or a Room divider for REF, which is open to the kitchen; the walk-through between Bed 1
 * and the Ens is part of the Ens; the porch columns are left out. Plain data and small pure helpers
 * only: no Playwright, no app imports.
 */

export interface Px {
  readonly x: number;
  readonly y: number;
}
export const P = (x: number, y: number): Px => ({ x, y });

export const FP02_IMAGE = { file: "docs/fp-02.jpg", width: 1400, height: 2100 };

/** The Calibration: the Garage's inner length, 5.6 m on its label (3.0 x 5.6), 545 px. */
export const CALIBRATION = { pointA: P(950, 1352), pointB: P(950, 1897), realLengthMm: 5600 };
/** The check measurement: Bed 1's inner width, 3.4 m on its label (3.4 x 3.5), 333 px (3.42 m). */
export const CHECK_MEASUREMENT = { pointA: P(335, 1720), pointB: P(668, 1720), realLengthMm: 3400 };

/** Plan mm per image pixel. */
export const MM_PER_PX =
  CALIBRATION.realLengthMm /
  Math.hypot(CALIBRATION.pointB.x - CALIBRATION.pointA.x, CALIBRATION.pointB.y - CALIBRATION.pointA.y);
const PX = (mm: number) => mm / MM_PER_PX;

/** The plan point (mm) of an image pixel, with the image placed as its first Calibration places it. */
export function imageToPlan(px: Px): Px {
  const offset = {
    x: Math.round(-CALIBRATION.pointA.x * MM_PER_PX) || 0,
    y: Math.round(-CALIBRATION.pointA.y * MM_PER_PX) || 0,
  };
  return { x: offset.x + px.x * MM_PER_PX, y: offset.y + px.y * MM_PER_PX };
}

/**
 * The Wall thicknesses, as typed in the wall-pair tool. The outer bands are 23 px (24 cm), the
 * inner ones 8 or 9 px (9 cm), the wet wall between the Ens and the Entry 16 px (16 cm).
 */
export const THICKNESS_MM = { outer: 240, inner: 90, wet: 160 };
const OUT = PX(THICKNESS_MM.outer);
const IN = PX(THICKNESS_MM.inner);
const WET = PX(THICKNESS_MM.wet);

/** Where the faces lie, in pixels: y of the horizontal ones, x of the vertical ones. */
export const FACE = {
  // The inner faces of the outer Walls, and their outer faces a thickness away.
  left: 335,
  top: 48,
  right: 1016,
  bottom: 1994,
  outerLeft: 335 - OUT,
  outerTop: 48 - OUT,
  outerRight: 1016 + OUT,
  outerBottom: 1994 + OUT,
  // The Entry (hallway), as its own faces: the Living side of Bed 3's top Wall, the corridor side
  // of the Walls of Bed 3, the Linen and Bed 4, the nook in front of the Linen and the Laundry,
  // the Bed 4 / Garage Wall's underside, the Garage's corridor side, the front door's Wall, the
  // WIR's east Wall, the WIR's top Wall, and the west Wall down from the kitchen.
  bed3Top: 495,
  corridorEast: 717,
  nookTop: 863,
  nookEast: 818,
  nookBottom: 964,
  garageTop: 1352,
  garageWestCorridor: 802,
  front: 1838,
  corridorLowEast: 676,
  wirTop: 1486,
  corridorWest: 621,
  ensSplit: 1337,
  wipTop: 622,
  // Their partners: the room sides.
  bed3TopInside: 495 + IN,
  corridorEastInside: 717 + IN,
  bed3Bottom: 863 - IN,
  nookEastInside: 818 + IN,
  linenTop: 964 + IN,
  bed4Bottom: 1352 - IN,
  garageWest: 802 + IN,
  frontOutside: 1838 + OUT,
  bed1East: 676 - IN,
  wirTopInside: 1486 + IN,
  ensEast: 621 - WET,
  westRooms: 621 - IN,
  // The Garage: its inner faces, and the outer faces of its three outer Walls.
  garageRight: 1103,
  garageBottom: 1897,
  garageOuterTop: 1352 - OUT,
  garageOuterRight: 1103 + OUT,
  garageOuterBottom: 1897 + OUT,
  porchWest: 676 - IN + OUT,
  garagePier: 802 + IN - OUT,
  // Bed 3's robe, the Laundry, Bed 4 and its robe.
  robe3Top: 796,
  robe3TopInside: 796 + IN,
  robe3West: 818 + IN,
  bed4Top: 1029,
  bed4TopOutside: 1029 - IN,
  robe4Top: 1152,
  robe4TopInside: 1152 + IN,
  robe4Front: 783,
  robe4FrontInside: 783 - IN,
  // The WIP and REF, the Bath, Bed 2 and its robe, the Ens, the WC, the WIR, Bed 1.
  wipTopInside: 622 + IN,
  wipRef: 510,
  wipRefInside: 510 - IN,
  bathTop: 704,
  bathTopInside: 704 + IN,
  bathBottom: 974,
  bed2Top: 974 + IN,
  robe2Top: 1274,
  robe2TopInside: 1274 + IN,
  robe2East: 509,
  robe2EastInside: 509 - IN,
  ensTop: 1333,
  ensTopInside: 1333 + IN,
  wcTop: 1486,
  wcTopInside: 1486 + IN,
  wcEast: 429,
  wcEastInside: 429 - IN,
  wirWest: 524,
  wirWestOutside: 524 - IN,
  bed1Top: 1653,
  bed1TopOutside: 1653 - IN,
} as const;

/** A side of a face, as a unit step in image pixels. */
export const UP = P(0, -1);
export const DOWN = P(0, 1);
export const LEFT = P(-1, 0);
export const RIGHT = P(1, 0);

/** A wall-pair chain: faces through `points`; face i's partner lies `thicknessMm[i]` away on side `sides[i]`. */
export interface WallChain {
  readonly name: string;
  readonly points: readonly Px[];
  readonly sides: readonly Px[];
  readonly thicknessMm: readonly number[];
  /**
   * The points clicked with Alt held, so nothing snaps: there an alignment snap would pull the
   * click onto the line of another Wall a few pixels away (the Garage's outer face, the Linen's
   * top Wall), as these lines run across the whole house.
   */
  readonly noSnap?: readonly number[];
}

const F = FACE;
const { outer: o, inner: i, wet: w } = THICKNESS_MM;

/** In drawing order: a chain that starts or ends on another chain's face comes after it. */
export const WALLS: readonly WallChain[] = [
  {
    // Around the Entry, partners away from it, so every corner is trimmed. It starts on the line of
    // the right outer Wall's inner face, drawn next.
    name: "around the Entry",
    points: [
      P(F.right, F.bed3Top),
      P(F.corridorEast, F.bed3Top),
      P(F.corridorEast, F.nookTop),
      P(F.nookEast, F.nookTop),
      P(F.nookEast, F.nookBottom),
      P(F.corridorEast, F.nookBottom),
      P(F.corridorEast, F.garageTop),
      P(F.garageWestCorridor, F.garageTop),
      P(F.garageWestCorridor, F.front),
      P(F.corridorLowEast, F.front),
      P(F.corridorLowEast, F.wirTop),
      P(F.corridorWest, F.wirTop),
      P(F.corridorWest, F.ensSplit),
      P(F.corridorWest, F.wipTop),
    ],
    sides: [DOWN, RIGHT, UP, RIGHT, DOWN, RIGHT, UP, RIGHT, DOWN, LEFT, DOWN, LEFT, LEFT],
    thicknessMm: [i, i, i, i, i, i, i, i, o, i, i, w, i],
    noSnap: [12],
  },
  {
    // The outer Walls' inner faces, counterclockwise from below the right one (a few pixels into
    // the Garage's top Wall), ending on the front door Wall's outer corner. Partners outside.
    name: "outer Walls",
    points: [
      P(F.right, F.garageTop),
      P(F.right, F.top),
      P(F.left, F.top),
      P(F.left, F.bottom),
      P(F.bed1East, F.bottom),
      P(F.bed1East, F.frontOutside),
    ],
    sides: [RIGHT, UP, LEFT, DOWN, RIGHT],
    thicknessMm: [o, o, o, o, o],
  },
  {
    // From the porch corner of the front door Wall around the Garage; its top is two faces, as
    // its Wall is outer past the house and inner under Bed 4.
    name: "the Garage",
    points: [
      P(F.garageWest, F.frontOutside),
      P(F.garageWest, F.garageBottom),
      P(F.garageRight, F.garageBottom),
      P(F.garageRight, F.garageTop),
      P(F.outerRight, F.garageTop),
      P(F.garageWest, F.garageTop),
    ],
    sides: [LEFT, DOWN, RIGHT, UP, UP],
    thicknessMm: [o, o, o, o, i],
  },
  {
    name: "Bed 3's robe",
    points: [P(F.nookEast, F.bed3Bottom), P(F.nookEast, F.robe3Top), P(F.right, F.robe3Top)],
    sides: [RIGHT, DOWN],
    thicknessMm: [i, i],
  },
  {
    name: "the Laundry's top",
    points: [P(F.right, F.nookTop), P(F.nookEastInside, F.nookTop)],
    sides: [UP],
    thicknessMm: [i],
  },
  {
    name: "Bed 4's top",
    points: [P(F.corridorEastInside, F.bed4Top), P(F.right, F.bed4Top)],
    sides: [UP],
    thicknessMm: [i],
  },
  {
    name: "between the Linen and the Laundry",
    points: [P(F.nookEast, F.linenTop), P(F.nookEast, F.bed4TopOutside)],
    sides: [RIGHT],
    thicknessMm: [i],
  },
  {
    name: "Bed 4's robe",
    points: [P(F.corridorEastInside, F.robe4Top), P(F.robe4Front, F.robe4Top), P(F.robe4Front, F.bed4Bottom)],
    sides: [DOWN, LEFT],
    thicknessMm: [i, i],
    noSnap: [1],
  },
  {
    name: "the Bath's top",
    points: [P(F.left, F.bathTop), P(F.westRooms, F.bathTop)],
    sides: [DOWN],
    thicknessMm: [i],
  },
  {
    name: "the WIP",
    points: [P(F.left, F.wipTop), P(F.wipRef, F.wipTop), P(F.wipRef, F.bathTop)],
    sides: [DOWN, LEFT],
    thicknessMm: [i, i],
  },
  {
    name: "between the Bath and Bed 2",
    points: [P(F.left, F.bathBottom), P(F.westRooms, F.bathBottom)],
    sides: [DOWN],
    thicknessMm: [i],
    noSnap: [0, 1],
  },
  {
    name: "the Ens's top",
    points: [P(F.left, F.ensTop), P(F.westRooms, F.ensTop)],
    sides: [DOWN],
    thicknessMm: [i],
    noSnap: [0, 1],
  },
  {
    name: "Bed 2's robe",
    points: [P(F.left, F.robe2Top), P(F.robe2East, F.robe2Top), P(F.robe2East, F.ensTop)],
    sides: [DOWN, LEFT],
    thicknessMm: [i, i],
    noSnap: [1],
  },
  {
    name: "Bed 1's top",
    points: [P(F.left, F.bed1Top), P(F.bed1East, F.bed1Top)],
    sides: [UP],
    thicknessMm: [i],
  },
  {
    name: "the WC",
    points: [P(F.left, F.wcTop), P(F.wcEast, F.wcTop), P(F.wcEast, F.bed1TopOutside)],
    sides: [DOWN, LEFT],
    thicknessMm: [i, i],
  },
  {
    // From the WIR side of its top Wall, continuing the Entry chain's partner there.
    name: "the WIR",
    points: [P(F.ensEast, F.wirTopInside), P(F.wirWest, F.wirTopInside), P(F.wirWest, F.bed1TopOutside)],
    sides: [UP, LEFT],
    thicknessMm: [i, i],
  },
];

export type RoomType =
  | "kitchen"
  | "dining"
  | "living"
  | "bedroom"
  | "bathroom"
  | "wc"
  | "hallway"
  | "pantry"
  | "utility"
  | "laundry"
  | "closet"
  | "garage"
  | "other";

export interface RoomSpec {
  readonly name: string;
  readonly roomType: RoomType;
}

/**
 * The open-plan room, made first from a point in the kitchen: before the Room dividers it runs
 * from the Dining area down the whole Entry. Each divider then splits a part off it, which gets
 * its name; the room keeps the largest part, so the order matters (the Kitchen part is the largest
 * left at the end).
 */
export const OPEN_PLAN: RoomSpec & { at: Px } = { name: "Kitchen", roomType: "kitchen", at: P(560, 470) };

export const DIVIDERS: readonly { polyline: readonly Px[]; room: RoomSpec; at: Px }[] = [
  {
    // REF: the fridge niche, open to the kitchen.
    polyline: [P(F.wipRef, F.wipTop), P(F.westRooms, F.wipTop)],
    room: { name: "REF", roomType: "pantry" },
    at: P(560, 665),
  },
  {
    polyline: [P(F.westRooms, F.wipTop), P(F.corridorEast, F.wipTop)],
    room: { name: "Entry", roomType: "hallway" },
    at: P(740, 1600),
  },
  {
    polyline: [P(F.corridorEast, F.top), P(F.corridorEast, F.bed3Top)],
    room: { name: "Living", roomType: "living" },
    at: P(860, 300),
  },
  {
    polyline: [P(F.left, 320), P(F.corridorEast, 320)],
    room: { name: "Dining", roomType: "dining" },
    at: P(500, 230),
  },
];

/** The other rooms, each from a point inside it. */
export const ROOMS: readonly (RoomSpec & { at: Px })[] = [
  { name: "WIP", roomType: "pantry", at: P(420, 680) },
  { name: "Bath", roomType: "bathroom", at: P(480, 760) },
  { name: "Bed 2", roomType: "bedroom", at: P(450, 1180) },
  { name: "Robe (Bed 2)", roomType: "closet", at: P(420, 1310) },
  { name: "Ens", roomType: "bathroom", at: P(400, 1420) },
  { name: "WC", roomType: "wc", at: P(370, 1560) },
  { name: "WIR", roomType: "closet", at: P(600, 1570) },
  { name: "Bed 1", roomType: "bedroom", at: P(500, 1900) },
  { name: "Bed 3", roomType: "bedroom", at: P(870, 700) },
  { name: "Robe (Bed 3)", roomType: "closet", at: P(920, 830) },
  { name: "Ldry", roomType: "laundry", at: P(900, 900) },
  { name: "Linen", roomType: "closet", at: P(770, 1000) },
  { name: "Bed 4", roomType: "bedroom", at: P(900, 1250) },
  { name: "Robe (Bed 4)", roomType: "closet", at: P(750, 1250) },
  { name: "Garage", roomType: "garage", at: P(950, 1600) },
];

/** A face of the table: horizontal at y = line, or vertical at x = line. */
export interface FaceLine {
  readonly axis: "h" | "v";
  readonly line: number;
}
const h = (line: number): FaceLine => ({ axis: "h", line });
const v = (line: number): FaceLine => ({ axis: "v", line });

/** The point `along` (x for a horizontal face, y for a vertical one) on a face, `off` px to one side. */
export const onFace = (face: FaceLine, along: number, off = 0): Px =>
  face.axis === "h" ? P(along, face.line + off) : P(face.line + off, along);

/**
 * The Openings, from the gaps in the image's walls: catalog type, face, middle, width when not the
 * type's, and the hinge when not the type's (left). Doors go on the face of the room they open
 * into (their swing is the type's: toward that face). The image draws doors as plain gaps, with
 * no swing arcs, so the hinges are a guess.
 */
export interface FP02Opening {
  readonly type: string;
  readonly face: FaceLine;
  readonly along: number;
  readonly widthMm?: number;
  readonly hinge?: "right";
  readonly name: string;
}
export const OPENINGS: readonly FP02Opening[] = [
  { name: "front door", type: "door-90", face: h(F.front), along: 739, widthMm: 1000 },
  { name: "Garage to Entry", type: "door-80", face: v(F.garageWestCorridor), along: 1412, hinge: "right" },
  { name: "Bath", type: "door-80", face: v(F.westRooms), along: 839 },
  { name: "Bed 2", type: "door-80", face: v(F.westRooms), along: 1285, hinge: "right" },
  { name: "Bed 3", type: "door-80", face: h(F.bed3Bottom), along: 770 },
  { name: "Bed 4", type: "door-80", face: v(F.corridorEastInside), along: 1076, hinge: "right" },
  { name: "Ldry", type: "door-80", face: v(F.nookEastInside), along: 910 },
  { name: "WIP", type: "door-80", face: h(F.wipTopInside), along: 454 },
  { name: "WC", type: "door-80", face: v(F.wcEastInside), along: 1538, hinge: "right" },
  { name: "Bed 1", type: "door-80", face: v(F.bed1East), along: 1700 },
  { name: "WIR", type: "passage", face: v(F.wirWestOutside), along: 1538 },
  { name: "Bed 1 to Ens", type: "passage", face: h(F.bed1Top), along: 472 },
  { name: "Linen", type: "passage", face: h(F.nookBottom), along: 770, widthMm: 700 },
  { name: "Robe (Bed 2)", type: "passage", face: h(F.robe2Top), along: 420, widthMm: 1300 },
  { name: "Robe (Bed 3)", type: "passage", face: h(F.robe3Top), along: 920, widthMm: 1500 },
  { name: "Robe (Bed 4)", type: "passage", face: v(F.robe4Front), along: 1252, widthMm: 1600 },
  { name: "Garage door", type: "passage", face: h(F.garageBottom), along: 950, widthMm: 2400 },
  { name: "sliding door", type: "patio-door", face: h(F.top), along: 689, widthMm: 2150 },
  { name: "Dining", type: "window-120", face: h(F.top), along: 473, widthMm: 1500 },
  { name: "Living", type: "window-120", face: h(F.top), along: 904, widthMm: 1500 },
  { name: "Bath", type: "window-120", face: v(F.left), along: 797 },
  { name: "Bed 2", type: "window-120", face: v(F.left), along: 1137, widthMm: 1500 },
  { name: "Ens", type: "window-60", face: v(F.left), along: 1430 },
  { name: "WC", type: "window-60", face: v(F.left), along: 1535 },
  { name: "Bed 1", type: "window-120", face: h(F.bottom), along: 556, widthMm: 1800 },
  { name: "Bed 3", type: "window-120", face: v(F.right), along: 642, widthMm: 1500 },
  { name: "Ldry", type: "window-60", face: v(F.right), along: 910, widthMm: 900 },
  { name: "Bed 4", type: "window-120", face: v(F.right), along: 1184, widthMm: 1500 },
];

/**
 * The devices. A wall device hangs on `face` at `along`, on the room side `into` (+1: toward
 * larger x or y); an exterior-wall one on an outer face, outside. A ceiling device sits at `at`.
 */
export type FP02Device =
  | { type: string; mount: "ceiling"; at: Px; room: string }
  | {
      type: string;
      mount: "wall" | "exterior-wall";
      face: FaceLine;
      along: number;
      into: 1 | -1;
      room: string;
    };

const wall = (type: string, face: FaceLine, along: number, into: 1 | -1, room: string): FP02Device => ({
  type,
  mount: "wall",
  face,
  along,
  into,
  room,
});
const ceiling = (room: string, at: Px): FP02Device => ({ type: "light-ceiling", mount: "ceiling", at, room });
const outside = (type: string, face: FaceLine, along: number, into: 1 | -1): FP02Device => ({
  type,
  mount: "exterior-wall",
  face,
  along,
  into,
  room: "Outdoor",
});

export const DEVICES: readonly FP02Device[] = [
  wall("board", v(F.garageWest), 1600, 1, "Garage"),
  wall("washing-machine", v(F.right), 990, -1, "Ldry"),
  wall("cooktop", v(F.left), 470, 1, "Kitchen"),
  wall("oven", v(F.left), 520, 1, "Kitchen"),
  wall("dishwasher", h(F.wipTop), 370, -1, "Kitchen"),
  // A ceiling light in every room.
  ceiling("Dining", P(500, 180)),
  ceiling("Living", P(866, 270)),
  ceiling("Kitchen", P(560, 470)),
  ceiling("Entry", P(668, 1100)),
  ceiling("REF", P(560, 665)),
  ceiling("WIP", P(420, 668)),
  ceiling("Bath", P(474, 843)),
  ceiling("Bed 2", P(474, 1128)),
  ceiling("Robe (Bed 2)", P(418, 1308)),
  ceiling("Ens", P(470, 1414)),
  ceiling("WC", P(378, 1569)),
  ceiling("WIR", P(596, 1569)),
  ceiling("Bed 1", P(502, 1824)),
  ceiling("Bed 3", P(870, 650)),
  ceiling("Robe (Bed 3)", P(920, 830)),
  ceiling("Ldry", P(920, 940)),
  ceiling("Linen", P(770, 996)),
  ceiling("Bed 4", P(900, 1186)),
  ceiling("Robe (Bed 4)", P(750, 1252)),
  ceiling("Garage", P(956, 1625)),
  wall("socket", v(F.right), 300, -1, "Living"),
  wall("socket", v(F.left), 200, 1, "Dining"),
  wall("socket", v(F.left), 400, 1, "Kitchen"),
  wall("socket", v(F.corridorWest), 1100, 1, "Entry"),
  wall("socket", v(F.left), 1800, 1, "Bed 1"),
  wall("socket", v(F.left), 1020, 1, "Bed 2"),
  wall("socket", v(F.right), 530, -1, "Bed 3"),
  wall("socket", v(F.right), 1300, -1, "Bed 4"),
  wall("socket", h(F.bathTopInside), 500, 1, "Bath"),
  wall("socket", v(F.garageRight), 1500, -1, "Garage"),
  wall("switch", v(F.bed1East), 1760, -1, "Bed 1"),
  wall("switch", v(F.westRooms), 1230, -1, "Bed 2"),
  wall("switch", v(F.corridorEastInside), 830, 1, "Bed 3"),
  wall("switch", v(F.corridorEastInside), 1130, 1, "Bed 4"),
  wall("switch", v(F.westRooms), 892, -1, "Bath"),
  wall("switch", h(F.front), 796, -1, "Entry"),
  wall("switch", v(F.garageWest), 1470, 1, "Garage"),
  wall("switch", v(F.left), 600, 1, "Kitchen"),
  // Outside: a light by the front door on the porch, a socket on the Garage's side.
  outside("light-wall", v(F.porchWest), 1920, 1),
  outside("socket", v(F.garageOuterRight), 1600, 1),
];

/** The roof: a gable over the long house, its eaves along the long outer Walls' outer faces. */
export const ROOF = { kind: "gable" as const, pitchDegrees: 25, kneeWallMm: 150 };
export const EAVES: readonly { face: FaceLine; along: number }[] = [
  { face: v(F.outerLeft), along: 1000 },
  { face: v(F.outerRight), along: 700 },
  { face: v(F.garageOuterRight), along: 1600 },
];

/** The attic areas: a Trunk along the Entry under the ridge, Avoid over the Bath, Keep-out over the Garage. */
export const ATTIC_AREAS: readonly { kind: "trunk" | "avoid" | "keep-out"; polygon: readonly Px[] }[] = [
  { kind: "trunk", polygon: [P(640, 560), P(700, 560), P(700, 1800), P(640, 1800)] },
  { kind: "avoid", polygon: [P(360, 730), P(590, 730), P(590, 960), P(360, 960)] },
  { kind: "keep-out", polygon: [P(850, 1400), P(1070, 1400), P(1070, 1850), P(850, 1850)] },
];
