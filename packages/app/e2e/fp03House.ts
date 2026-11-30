/*
 * The house of docs/fp-03.png (2000 x 1333 px), measured once on the image: a two-storey house,
 * the ground floor on the left half of the image and the first floor on the right. The fp03 spec
 * (fp03.e2e.ts) traces it through the UI from an empty project, the way fp02.e2e.ts traces the
 * single-storey house. Plain data and small pure helpers only: no Playwright, no app imports.
 *
 * The same image is the Underlay of both Levels, calibrated on each: the Garage's inner width
 * (5.6 m, 409 px) for the ground floor, Bed 1's inner width (4.0 m, 292 px) for the first floor.
 * Both come out at 13.7 mm per pixel. The two floors are drawn 1000 px apart on the image, so the
 * first floor's image is moved by its Alignment point: both floors' stairs have a corner where the
 * stairs' west wall meets the south wall, which becomes the Alignment point of each image. The first
 * floor is traced after the Align button has put its image over the ground floor's.
 *
 * Everything is in image pixels of the floor it belongs to. The faces lie on the edges of the
 * image's dark bands (the outer Walls are 17 px = 24 cm thick, the inner ones 6 or 7 px = 9 cm).
 * Each chain draws the faces on one side of its Walls and types the thickness of the other side.
 * Every chain here goes with its partner faces on its left (looking along the face on screen), and
 * where a chain closes on its first point, that point lies in the middle of a face.
 *
 * Not exact architecture: furniture, the kitchen bench, the Outdoor living and the Porch (open
 * to the weather, no Walls) and the little robes below Bed 3 are left out; the stairs are rooms
 * with their top closed by a Room divider.
 */

export interface Px {
  readonly x: number;
  readonly y: number;
}
export const P = (x: number, y: number): Px => ({ x, y });

export const FP03_IMAGE = { file: "docs/fp-03.png", width: 2000, height: 1333 };

export interface Measure {
  readonly pointA: Px;
  readonly pointB: Px;
  readonly realLengthMm: number;
}

/** Plan mm per image pixel, from the ground floor's Calibration (the first floor's agrees). */
const GROUND_CALIBRATION: Measure = { pointA: P(527, 700), pointB: P(936, 700), realLengthMm: 5600 };
export const MM_PER_PX = GROUND_CALIBRATION.realLengthMm / (936 - 527);
const PX = (mm: number) => mm / MM_PER_PX;

export interface FloorImage {
  readonly calibration: Measure;
  readonly check: Measure;
  /** The pixel of this floor's image that both images share: the stairs' south-west inner corner. */
  readonly alignment: Px;
}

/** Calibration on the Garage's inner width (label 5.6 x 5.5), checked on the Home office (2.7 wide). */
export const GROUND_IMAGE: FloorImage = {
  calibration: GROUND_CALIBRATION,
  check: { pointA: P(61, 900), pointB: P(258, 900), realLengthMm: 2700 },
  alignment: P(359, 992),
};
/** Calibration on Bed 1's inner width (label 4.0 x 4.3), checked on Bed 3 (3.4 wide). */
export const FIRST_IMAGE: FloorImage = {
  calibration: { pointA: P(1063, 830), pointB: P(1355, 830), realLengthMm: 4000 },
  check: { pointA: P(1689, 600), pointB: P(1939, 600), realLengthMm: 3400 },
  alignment: P(1361, 991),
};

export const LEVELS = {
  ground: { name: "Ground floor", ceilingHeightMm: 2700 },
  /** The Level above is added at the ground ceiling; its floor is thickened to this. */
  first: { name: "First floor", ceilingHeightMm: 2550, floorThicknessMm: 300 },
} as const;

export const THICKNESS_MM = { outer: 240, inner: 90 };
const OUT = THICKNESS_MM.outer;
const IN = THICKNESS_MM.inner;
const I = PX(IN);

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
}

/** A single face: from `a` to `b`, its partner `side` away at `thicknessMm`. */
const face = (name: string, a: Px, b: Px, side: Px, thicknessMm = IN): WallChain => ({
  name,
  points: [a, b],
  sides: [side],
  thicknessMm: [thicknessMm],
});

export type RoomType =
  | "kitchen"
  | "living"
  | "bedroom"
  | "bathroom"
  | "wc"
  | "hallway"
  | "stairs"
  | "pantry"
  | "office"
  | "utility"
  | "laundry"
  | "closet"
  | "garage";

export interface RoomSpec {
  readonly name: string;
  readonly roomType: RoomType;
}

/** A face of the table: horizontal at y = line, or vertical at x = line. */
export interface FaceLine {
  readonly axis: "h" | "v";
  readonly line: number;
}
const h = (line: number): FaceLine => ({ axis: "h", line });
const v = (line: number): FaceLine => ({ axis: "v", line });

/** The point `along` (x for a horizontal face, y for a vertical one) on a face, `off` px to one side. */
export const onFace = (f: FaceLine, along: number, off = 0): Px =>
  f.axis === "h" ? P(along, f.line + off) : P(f.line + off, along);

export interface Opening {
  readonly name: string;
  readonly type: string;
  readonly face: FaceLine;
  readonly along: number;
  readonly widthMm?: number;
}

export type Device =
  | { type: string; mount: "ceiling"; at: Px; room: string }
  | { type: string; mount: "wall"; face: FaceLine; along: number; into: 1 | -1; room: string };

const wall = (type: string, f: FaceLine, along: number, into: 1 | -1, room: string): Device => ({
  type,
  mount: "wall",
  face: f,
  along,
  into,
  room,
});
const ceiling = (room: string, at: Px): Device => ({ type: "light-ceiling", mount: "ceiling", at, room });

export type AtticKind = "trunk" | "avoid" | "keep-out";

/** Everything on one floor, in the pixels of that floor's image. */
export interface Floor {
  readonly walls: readonly WallChain[];
  /** Rooms made from a point inside them, in order; a Room divider splits a part off the room before it. */
  readonly rooms: readonly (RoomSpec & { at: Px })[];
  readonly dividers: readonly { polyline: readonly Px[]; room: RoomSpec }[];
  readonly openings: readonly Opening[];
  readonly devices: readonly Device[];
}

/* ===================== The ground floor ===================== */

/** Where the ground floor's faces lie, in pixels. */
const G = {
  top: 250,
  right: 936,
  garageBottom: 917,
  stairsEast: 520,
  bottom: 992,
  stairsWest: 359,
  officeEast: 258,
  left: 61,
  livingTop: 460,
  outdoorEast: 290,
  garageWestOutside: 527, // the Garage side of its west Wall
  garageTop: 503,
  laundryWest: 806,
  laundryBottom: 372,
  pwdWest: 442,
  pwdTop: 591,
  livingBottom: 746,
  officeTop: 796,
  entryWest: 258 + I,
  entryEast: 353,
  stairsWestOutside: 353 + I,
} as const;

const GROUND_WALLS: readonly WallChain[] = [
  {
    // The outer Walls' inner faces, from the middle of the top Wall once around, partners outside.
    name: "outer Walls",
    points: [
      P(600, G.top),
      P(G.right, G.top),
      P(G.right, G.garageBottom),
      P(G.stairsEast, G.garageBottom),
      P(G.stairsEast, G.bottom),
      P(G.stairsWest, G.bottom),
      P(G.stairsWest, G.garageBottom),
      P(G.officeEast, G.garageBottom),
      P(G.officeEast, G.bottom),
      P(G.left, G.bottom),
      P(G.left, G.livingTop),
      P(G.outdoorEast, G.livingTop),
      P(G.outdoorEast, G.top),
      P(600, G.top),
    ],
    sides: [UP, RIGHT, DOWN, RIGHT, DOWN, LEFT, DOWN, RIGHT, DOWN, LEFT, UP, LEFT, UP],
    thicknessMm: Array(13).fill(OUT) as number[],
  },
  face("Garage's west Wall", P(G.stairsEast, 448), P(G.stairsEast, G.garageBottom), RIGHT),
  face("Garage's top Wall", P(G.garageWestOutside, G.garageTop), P(G.right, G.garageTop), DOWN),
  {
    name: "Laundry",
    points: [P(G.right, G.laundryBottom), P(G.laundryWest, G.laundryBottom), P(G.laundryWest, G.top)],
    sides: [DOWN, LEFT],
    thicknessMm: [IN, IN],
  },
  {
    name: "PWD",
    points: [
      P(G.stairsEast, G.livingBottom),
      P(G.pwdWest, G.livingBottom),
      P(G.pwdWest, G.pwdTop),
      P(G.stairsEast, G.pwdTop),
    ],
    sides: [DOWN, LEFT, UP],
    thicknessMm: [IN, IN, IN],
  },
  face("Living's south Wall", P(G.left, G.livingBottom), P(G.stairsWestOutside, G.livingBottom), DOWN),
  face("Home office's top Wall", P(G.left, G.officeTop), P(G.officeEast, G.officeTop), UP),
  face("Entry and Home office", P(G.officeEast, G.livingBottom + I), P(G.officeEast, G.garageBottom), RIGHT),
  face("Entry and Stairs", P(G.entryEast, G.livingBottom + I), P(G.entryEast, G.garageBottom), RIGHT),
];

const GROUND_ROOMS: readonly (RoomSpec & { at: Px })[] = [
  // The open-plan room first: before the dividers it runs from the Kitchen over the Living and the Stairs.
  { name: "Dining/Kitchen", roomType: "kitchen", at: P(600, 350) },
  { name: "Laundry", roomType: "laundry", at: P(870, 320) },
  { name: "Garage", roomType: "garage", at: P(730, 700) },
  { name: "PWD", roomType: "wc", at: P(480, 660) },
  { name: "Entry", roomType: "hallway", at: P(308, 835) },
  { name: "Home office", roomType: "office", at: P(160, 900) },
  { name: "Store", roomType: "utility", at: P(130, 770) },
];

const GROUND_DIVIDERS: readonly { polyline: readonly Px[]; room: RoomSpec }[] = [
  // The Stairs' open top.
  {
    polyline: [P(G.stairsWestOutside, G.livingBottom), P(G.pwdWest - I, G.livingBottom)],
    room: { name: "Staircase", roomType: "stairs" },
  },
  // Living | Dining and Kitchen.
  {
    polyline: [P(G.outdoorEast, G.livingTop), P(G.stairsEast, G.livingTop)],
    room: { name: "Living", roomType: "living" },
  },
];

const GROUND_OPENINGS: readonly Opening[] = [
  { name: "front door", type: "door-90", face: h(G.garageBottom), along: 308 },
  { name: "Garage door", type: "passage", face: h(G.garageBottom), along: 732, widthMm: 4800 },
  { name: "Garage to house", type: "door-80", face: v(G.garageWestOutside), along: 546 },
  { name: "Dining", type: "window-120", face: h(G.top), along: 405, widthMm: 1400 },
  { name: "Kitchen", type: "window-120", face: h(G.top), along: 662 },
  { name: "Kitchen, east", type: "window-60", face: h(G.top), along: 842, widthMm: 900 },
  { name: "Living, north", type: "window-60", face: v(G.left), along: 491 },
  { name: "Living, south", type: "window-60", face: v(G.left), along: 713 },
  { name: "Home office", type: "window-120", face: h(G.bottom), along: 196, widthMm: 1400 },
  { name: "sliding door", type: "patio-door", face: v(G.outdoorEast), along: 351, widthMm: 1800 },
  { name: "PWD", type: "door-80", face: v(G.pwdWest), along: 682 },
  { name: "Laundry", type: "door-80", face: h(G.laundryBottom), along: 840 },
  { name: "Home office door", type: "door-90", face: v(G.officeEast), along: 830 },
  { name: "Entry to Stairs", type: "passage", face: v(G.entryEast), along: 790, widthMm: 950 },
];

const GROUND_DEVICES: readonly Device[] = [
  wall("board", v(G.right), 650, -1, "Garage"),
  wall("socket", v(G.right), 560, -1, "Garage"),
  wall("socket", v(G.right), 850, -1, "Garage"),
  wall("switch", v(G.garageWestOutside), 590, 1, "Garage"),
  wall("socket", v(G.left), 600, 1, "Living"),
  wall("socket", v(G.left), 530, 1, "Living"),
  wall("switch", v(G.left), 560, 1, "Living"),
  wall("socket", h(G.top), 500, 1, "Dining/Kitchen"),
  wall("socket", h(G.top), 780, 1, "Dining/Kitchen"),
  wall("dishwasher", h(G.top), 580, 1, "Dining/Kitchen"),
  wall("cooktop", h(G.garageTop), 712, -1, "Dining/Kitchen"),
  wall("oven", h(G.garageTop), 765, -1, "Dining/Kitchen"),
  wall("socket", v(G.laundryWest), 300, 1, "Laundry"),
  wall("washing-machine", h(G.laundryBottom), 900, -1, "Laundry"),
  wall("switch", h(G.laundryBottom), 880, -1, "Laundry"),
  wall("switch", h(G.garageBottom), 348, -1, "Entry"),
  wall("socket", v(G.entryWest), 870, 1, "Entry"),
  wall("socket", v(G.left), 900, 1, "Home office"),
  wall("switch", v(G.officeEast), 880, -1, "Home office"),
  wall("switch", v(G.pwdWest), 640, 1, "PWD"),
  ceiling("Living", P(250, 620)),
  ceiling("Dining/Kitchen", P(420, 350)),
  ceiling("Dining/Kitchen", P(700, 350)),
  ceiling("Laundry", P(870, 310)),
  ceiling("Garage", P(730, 700)),
  ceiling("PWD", P(475, 665)),
  ceiling("Entry", P(308, 835)),
  ceiling("Home office", P(160, 900)),
  ceiling("Store", P(160, 772)),
  ceiling("Staircase", P(440, 860)),
];

export const GROUND: Floor = {
  walls: GROUND_WALLS,
  rooms: GROUND_ROOMS,
  dividers: GROUND_DIVIDERS,
  openings: GROUND_OPENINGS,
  devices: GROUND_DEVICES,
};

/* ===================== The first floor ===================== */

const F = {
  top: 460,
  right: 1939,
  bottomRight: 957,
  bottomLeft: 991,
  stepEast: 1522,
  left: 1063,
  ensEast: 1198,
  bedTop: 667, // the Wall under the Ens, the WIR and Bed 4, and over Bed 1
  wirEast: 1355,
  bed4East: 1599,
  wcBottom: 587,
  longWall: 1682,
  stairsTop: 749,
} as const;
const afterWall = (x: number) => x + I;

const FIRST_WALLS: readonly WallChain[] = [
  {
    name: "outer Walls",
    points: [
      P(1300, F.top),
      P(F.right, F.top),
      P(F.right, F.bottomRight),
      P(F.stepEast, F.bottomRight),
      P(F.stepEast, F.bottomLeft),
      P(F.left, F.bottomLeft),
      P(F.left, F.top),
      P(1300, F.top),
    ],
    sides: [UP, RIGHT, DOWN, RIGHT, DOWN, LEFT, UP],
    thicknessMm: Array(7).fill(OUT) as number[],
  },
  face("under the Ens, WIR and Bed 4", P(F.left, F.bedTop), P(afterWall(F.bed4East), F.bedTop), DOWN),
  face("Ens east", P(F.ensEast, F.top), P(F.ensEast, F.bedTop), RIGHT),
  face("WIR and Bed 4", P(F.wirEast, F.top), P(F.wirEast, F.bedTop), RIGHT),
  face("Bed 4 east", P(F.bed4East, F.top), P(F.bed4East, F.bedTop), RIGHT),
  face("WC bottom", P(afterWall(F.bed4East), F.wcBottom), P(F.longWall, F.wcBottom), DOWN),
  face("long Wall", P(F.longWall, F.top), P(F.longWall, F.bottomRight), RIGHT),
  face("under Bed 3", P(afterWall(F.longWall), F.bedTop), P(F.right, F.bedTop), DOWN),
  face("Bath top", P(afterWall(F.stepEast), F.stairsTop), P(F.longWall, F.stairsTop), DOWN),
  face("Stairwell west", P(F.wirEast, F.stairsTop), P(F.wirEast, F.bottomLeft), RIGHT),
  face("Stairwell and Bath", P(F.stepEast, F.stairsTop), P(F.stepEast, F.bottomRight), RIGHT),
];

const FIRST_ROOMS: readonly (RoomSpec & { at: Px })[] = [
  // The first room is made from a point in Bed 1, but it is the Stairwell that keeps its name when the
  // divider splits it (the divider below names Bed 1): names follow what the app does, not the plan.
  { name: "Stairwell", roomType: "stairs", at: P(1200, 830) },
  { name: "Ens", roomType: "bathroom", at: P(1130, 560) },
  { name: "WIR", roomType: "closet", at: P(1280, 560) },
  { name: "Bed 4", roomType: "bedroom", at: P(1480, 560) },
  { name: "WC", roomType: "wc", at: P(1645, 520) },
  { name: "Bed 3", roomType: "bedroom", at: P(1810, 560) },
  { name: "Bed 2", roomType: "bedroom", at: P(1810, 820) },
  { name: "Bath", roomType: "bathroom", at: P(1600, 850) },
];

const FIRST_DIVIDERS: readonly { polyline: readonly Px[]; room: RoomSpec }[] = [
  // The Stairwell and Landing are split off Bed 1 together (the part named first), then told apart.
  // Bed 1's divider runs on in line with its face of the Stairwell's west Wall.
  {
    polyline: [P(F.wirEast, F.bedTop + I), P(F.wirEast, F.stairsTop)],
    room: { name: "Bed 1", roomType: "bedroom" },
  },
  {
    polyline: [P(afterWall(F.wirEast), F.stairsTop), P(F.stepEast, F.stairsTop)],
    room: { name: "Landing", roomType: "hallway" },
  },
];

const FIRST_OPENINGS: readonly Opening[] = [
  { name: "Ens", type: "window-60", face: h(F.top), along: 1166 },
  { name: "Bed 4", type: "window-120", face: h(F.top), along: 1478, widthMm: 2400 },
  { name: "WC", type: "window-60", face: h(F.top), along: 1642 },
  { name: "Bed 3", type: "window-120", face: h(F.top), along: 1812, widthMm: 2400 },
  { name: "Bed 2", type: "window-120", face: h(F.bottomRight), along: 1812, widthMm: 2000 },
  { name: "Bath", type: "window-60", face: h(F.bottomRight), along: 1637, widthMm: 800 },
  { name: "Stairwell", type: "window-60", face: h(F.bottomLeft), along: 1441, widthMm: 800 },
  { name: "Bed 1", type: "window-120", face: h(F.bottomLeft), along: 1203, widthMm: 2100 },
  { name: "Bed 1 to Ens", type: "door-80", face: h(F.bedTop), along: 1160 },
  { name: "Bed 1 to WIR", type: "passage", face: h(F.bedTop), along: 1238, widthMm: 1000 },
  { name: "Bed 4", type: "door-80", face: h(F.bedTop), along: 1562 },
  { name: "WIR to Bed 4", type: "passage", face: v(F.wirEast), along: 554, widthMm: 1400 },
  { name: "WC", type: "door-80", face: h(F.wcBottom), along: 1643 },
  { name: "Bed 3", type: "door-80", face: v(F.longWall), along: 629 },
  { name: "Bed 2", type: "door-80", face: v(afterWall(F.longWall)), along: 708 },
  { name: "Bath", type: "door-80", face: h(F.stairsTop), along: 1565 },
];

const FIRST_DEVICES: readonly Device[] = [
  wall("socket", v(F.left), 850, 1, "Bed 1"),
  wall("socket", v(F.left), 760, 1, "Bed 1"),
  wall("switch", h(F.bedTop + I), 1100, 1, "Bed 1"),
  wall("socket", v(F.left), 560, 1, "Ens"),
  wall("switch", h(F.bedTop), 1110, -1, "Ens"),
  wall("socket", v(F.bed4East), 560, -1, "Bed 4"),
  wall("socket", v(F.wirEast + I), 640, 1, "Bed 4"),
  wall("switch", h(F.bedTop), 1515, -1, "Bed 4"),
  wall("socket", v(F.right), 560, -1, "Bed 3"),
  wall("socket", v(F.right), 800, -1, "Bed 2"),
  wall("socket", h(F.bottomRight), 1710, -1, "Bed 2"),
  wall("socket", h(F.top), 1610, 1, "WC"),
  wall("switch", v(F.bed4East + I), 540, 1, "WC"),
  wall("switch", v(afterWall(F.longWall)), 790, 1, "Bed 2"),
  wall("socket", v(F.stepEast + I), 850, 1, "Bath"),
  wall("light-wall", v(afterWall(F.wirEast)), 870, 1, "Stairwell"),
  wall("socket", v(F.ensEast + I), 500, 1, "WIR"),
  ceiling("Bed 1", P(1200, 830)),
  ceiling("Ens", P(1130, 560)),
  ceiling("WIR", P(1280, 560)),
  ceiling("Bed 4", P(1480, 560)),
  ceiling("WC", P(1645, 520)),
  ceiling("Bed 3", P(1810, 560)),
  ceiling("Landing", P(1500, 712)),
  ceiling("Bed 2", P(1810, 820)),
  ceiling("Bath", P(1600, 880)),
  ceiling("Stairwell", P(1440, 870)),
];

export const FIRST: Floor = {
  walls: FIRST_WALLS,
  rooms: FIRST_ROOMS,
  dividers: FIRST_DIVIDERS,
  openings: FIRST_OPENINGS,
  devices: FIRST_DEVICES,
};

/* ===================== The roof and the attic ===================== */

/** A gable roof over the first floor, its eaves on the four outer faces that run lengthwise. */
export const ROOF = { kind: "gable" as const, pitchDegrees: 25, kneeWallMm: 150 };
const OUTER = PX(OUT);
export const EAVES: readonly { face: FaceLine; along: number }[] = [
  { face: h(F.top - OUTER), along: 1180 },
  { face: h(F.top - OUTER), along: 1700 },
  { face: h(F.bottomRight + OUTER), along: 1730 },
  { face: h(F.bottomLeft + OUTER), along: 1300 },
];

/** A Trunk along the Landing, Avoid over the Bath, Keep-out over Bed 3. */
export const ATTIC_AREAS: readonly { kind: AtticKind; polygon: readonly Px[] }[] = [
  { kind: "trunk", polygon: [P(1100, 700), P(1900, 700), P(1900, 730), P(1100, 730)] },
  { kind: "avoid", polygon: [P(1540, 780), P(1670, 780), P(1670, 950), P(1540, 950)] },
  { kind: "keep-out", polygon: [P(1700, 500), P(1850, 500), P(1850, 600), P(1700, 600)] },
];
