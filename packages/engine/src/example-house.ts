/*
 * The house of docs/example-floorplan.png (800 x 595 px), measured once on the image: where its
 * Walls, rooms, Openings, devices, eaves and attic areas go. The Milestone 2 acceptance test traces
 * it through the UI (packages/app/e2e/acceptance.e2e.ts); the sample project is the same table
 * turned into engine edits (scripts/sample-build.ts).
 *
 * Everything is in image pixels. `imageToPlan` turns a pixel into plan mm the way the app places
 * the calibrated image (Calibration point A on the plan origin); the tools then put points on
 * whole mm. Thicknesses and widths are real lengths, as typed.
 *
 * Not exact architecture: the Kitchen counter stub and the small window by the entrance are left
 * out, the Living room runs down the hall to the entrance, and the carport is a walled Garage.
 * Plain data and small pure helpers only: no Playwright, no app imports. Its own subpath export of
 * the engine package (`@wirepath/engine/example-house`), not part of the engine's public API.
 */

export interface Px {
  readonly x: number;
  readonly y: number;
}
export const P = (x: number, y: number): Px => ({ x, y });

export const EXAMPLE_IMAGE = { file: "docs/example-floorplan.png", width: 800, height: 595 };

/** The Calibration: Bedroom 1's inner width, 5.5 m on the image's label, 239 px across. */
export const CALIBRATION = { pointA: P(541, 480), pointB: P(780, 480), realLengthMm: 5500 };
/** The check measurement: Bedroom 3's inner depth, 4.4 m on its label, 192 px. */
export const CHECK_MEASUREMENT = { pointA: P(600, 165), pointB: P(600, 357), realLengthMm: 4400 };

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

/** The Wall thicknesses, as the wall-pair tool takes them. */
export const THICKNESS_MM = {
  outer: 280,
  bedrooms: 160,
  thin: 100,
  bathroom: 140,
  lower: 120,
  laundryTop: 90,
};

/**
 * Where the faces lie, in pixels: y of the horizontal ones, x of the vertical ones. The faces
 * drawn are the ones listed in WALLS; their partners lie a thickness away on the side given there.
 */
export const FACE = {
  // The inner faces of the outer Walls (the image's dark bands are 12 px, about 28 cm).
  top: 165,
  bottom: 545,
  left: 148,
  right: 781,
  outerTop: 165 - PX(THICKNESS_MM.outer),
  outerBottom: 545 + PX(THICKNESS_MM.outer),
  // Bedrooms 2 and 3: the Living room side of their L-shaped Wall, its partner on the bedroom
  // side of the long part, and the Wall between them.
  bedroomsX: 533,
  bedroomsXInside: 533 + PX(THICKNESS_MM.bedrooms),
  bedroomsY: 362,
  bedroomsYInside: 362 - PX(THICKNESS_MM.thin),
  between23: 663,
  // The Bathroom and Bedroom 1: the Living room side of their L, the rooms' side of its long
  // part, and the Wall between them.
  lowerX: 377,
  lowerY: 406,
  lowerYInside: 406 + PX(THICKNESS_MM.lower),
  bathroomRight: 533,
  // The Laundry: the Kitchen side of its top Wall, the Laundry side of it, the Living room side
  // of its right Wall.
  laundryY: 403,
  laundryYInside: 403 + PX(THICKNESS_MM.laundryTop),
  laundryX: 291,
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
}

const t = THICKNESS_MM;
export const WALLS: readonly WallChain[] = [
  {
    // Inner faces clockwise from the top, partners outside. Starting mid-wall closes the loop on a
    // straight stretch, so every corner is trimmed (the top is two faces, split at x 510).
    name: "outer Walls",
    points: [
      P(510, FACE.top),
      P(FACE.right, FACE.top),
      P(FACE.right, FACE.bottom),
      P(FACE.left, FACE.bottom),
      P(FACE.left, FACE.top),
      P(510, FACE.top),
    ],
    sides: [UP, RIGHT, DOWN, LEFT, UP],
    thicknessMm: [t.outer, t.outer, t.outer, t.outer, t.outer],
  },
  {
    name: "Bedrooms 2 and 3, to the Living room",
    points: [P(FACE.bedroomsX, FACE.top), P(FACE.bedroomsX, FACE.bedroomsY), P(FACE.right, FACE.bedroomsY)],
    sides: [RIGHT, UP],
    thicknessMm: [t.bedrooms, t.thin],
  },
  {
    name: "between Bedrooms 2 and 3",
    points: [P(FACE.between23, FACE.top), P(FACE.between23, FACE.bedroomsYInside)],
    sides: [RIGHT],
    thicknessMm: [t.thin],
  },
  {
    name: "Bathroom and Bedroom 1, to the Living room",
    points: [P(FACE.lowerX, FACE.bottom), P(FACE.lowerX, FACE.lowerY), P(FACE.right, FACE.lowerY)],
    sides: [RIGHT, DOWN],
    thicknessMm: [t.bathroom, t.lower],
  },
  {
    name: "between the Bathroom and Bedroom 1",
    points: [P(FACE.bathroomRight, FACE.lowerYInside), P(FACE.bathroomRight, FACE.bottom)],
    sides: [RIGHT],
    thicknessMm: [t.bedrooms],
  },
  {
    name: "the Laundry, from the left outer Wall to the bottom one",
    points: [P(FACE.left, FACE.laundryY), P(FACE.laundryX, FACE.laundryY), P(FACE.laundryX, FACE.bottom)],
    sides: [DOWN, LEFT],
    thicknessMm: [t.laundryTop, t.bedrooms],
  },
];

export type RoomType = "kitchen" | "living" | "bedroom" | "bathroom" | "utility" | "laundry" | "garage";

/** The rooms closed by WALLS, each from a point inside it. */
export const ROOMS: readonly { name: string; roomType: RoomType; at: Px }[] = [
  { name: "Living", roomType: "living", at: P(420, 250) },
  { name: "Laundry", roomType: "laundry", at: P(220, 470) },
  { name: "Bathroom", roomType: "bathroom", at: P(455, 480) },
  { name: "Bedroom 1", roomType: "bedroom", at: P(660, 480) },
  { name: "Bedroom 2", roomType: "bedroom", at: P(720, 260) },
  { name: "Bedroom 3", roomType: "bedroom", at: P(600, 260) },
];

/** The Room divider that splits the Kitchen off the open-plan Living room, and the room it makes. */
export const KITCHEN_DIVIDER = {
  polyline: [P(FACE.laundryX, FACE.top), P(FACE.laundryX, FACE.laundryY)],
  room: { name: "Kitchen", roomType: "kitchen" as RoomType },
};

/**
 * The Garage over the carport: a rectangle room of single faces (kept over 70 cm from the house,
 * so its Walls never pair with the house's), whose faces then get partners `partnerMm` outside.
 */
export const GARAGE = {
  from: P(12, 300),
  to: P(95, 540),
  partnerMm: 120,
  room: { name: "Garage", roomType: "garage" as RoomType },
};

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

/** The Openings, from the gaps in the image's walls: catalog type, face, middle, and width when not the type's. */
export const OPENINGS: readonly { type: string; face: FaceLine; along: number; widthMm?: number }[] = [
  { type: "door-90", face: h(FACE.bottom), along: 318 },
  { type: "door-90", face: v(FACE.laundryX), along: 445 },
  { type: "door-80", face: h(FACE.lowerY), along: 459 },
  { type: "door-90", face: h(FACE.lowerY), along: 605 },
  { type: "door-90", face: h(FACE.bedroomsY), along: 605 },
  { type: "door-90", face: h(FACE.bedroomsY), along: 743 },
  { type: "patio-door", face: h(FACE.top), along: 438, widthMm: 2200 },
  { type: "window-120", face: h(FACE.top), along: 221, widthMm: 2200 },
  { type: "window-120", face: h(FACE.top), along: 601 },
  { type: "window-120", face: h(FACE.top), along: 723 },
  { type: "window-120", face: v(FACE.left), along: 198 },
  { type: "window-120", face: v(FACE.left), along: 325 },
  { type: "window-120", face: h(FACE.bottom), along: 608 },
  { type: "window-120", face: h(FACE.bottom), along: 710 },
  { type: "window-60", face: h(FACE.bottom), along: 502 },
  { type: "window-60", face: h(FACE.bottom), along: 255 },
];

/**
 * The devices: every catalog type at least once. A wall device hangs on `face` at `along`, on the
 * room side `into` (+1: toward larger x or y); an exterior-wall one on an outer face, outside.
 * A ceiling device sits at `at`. Height overrides are listed where the house sets one.
 */
export type ExampleDevice =
  | { type: string; mount: "ceiling"; at: Px; room: string }
  | {
      type: string;
      mount: "wall" | "exterior-wall";
      face: FaceLine;
      along: number;
      into: 1 | -1;
      room: string;
      heightMm?: number;
    };

const wall = (type: string, face: FaceLine, along: number, into: 1 | -1, room: string): ExampleDevice => ({
  type,
  mount: "wall",
  face,
  along,
  into,
  room,
});
const ceiling = (room: string, at: Px): ExampleDevice => ({
  type: "light-ceiling",
  mount: "ceiling",
  at,
  room,
});

export const DEVICES: readonly ExampleDevice[] = [
  wall("board", v(FACE.left), 440, 1, "Laundry"),
  wall("washing-machine", h(FACE.laundryYInside), 230, 1, "Laundry"),
  wall("cooktop", v(FACE.left), 270, 1, "Kitchen"),
  wall("oven", v(FACE.left), 245, 1, "Kitchen"),
  wall("dishwasher", h(FACE.laundryY), 230, -1, "Kitchen"),
  ceiling("Kitchen", P(220, 280)),
  ceiling("Living", P(420, 250)),
  ceiling("Laundry", P(200, 450)),
  ceiling("Bathroom", P(455, 470)),
  ceiling("Bedroom 1", P(660, 470)),
  ceiling("Bedroom 2", P(720, 250)),
  ceiling("Bedroom 3", P(600, 250)),
  ceiling("Garage", P(55, 420)),
  wall("socket", v(FACE.bedroomsX), 250, -1, "Living"),
  wall("socket", v(FACE.right), 480, -1, "Bedroom 1"),
  wall("socket", v(FACE.right), 260, -1, "Bedroom 2"),
  wall("socket", v(FACE.bedroomsXInside), 260, 1, "Bedroom 3"),
  wall("socket", v(FACE.left), 380, 1, "Kitchen"),
  wall("socket", v(FACE.bathroomRight), 480, -1, "Bathroom"),
  { type: "socket", mount: "exterior-wall", face: h(FACE.outerTop), along: 300, into: -1, room: "Outdoor" },
  wall("switch", h(FACE.bottom), 350, -1, "Living"),
  wall("switch", h(FACE.lowerYInside), 640, 1, "Bedroom 1"),
  wall("switch", h(FACE.bedroomsYInside), 570, -1, "Bedroom 3"),
  wall("switch", h(FACE.lowerYInside), 485, 1, "Bathroom"),
  // The test places it at the catalog height, then sets 2.2 m in the inspector.
  {
    type: "light-wall",
    mount: "wall",
    face: h(FACE.top),
    along: 500,
    into: 1,
    room: "Living",
    heightMm: 2200,
  },
  {
    type: "light-wall",
    mount: "exterior-wall",
    face: h(FACE.outerBottom),
    along: 360,
    into: 1,
    room: "Outdoor",
  },
];

/** The roof of the (only) Level, and its Eave faces: the outer faces of the long Walls. */
export const ROOF = { kind: "gable" as const, pitchDegrees: 40, kneeWallMm: 600 };
export const EAVES: readonly { face: FaceLine; along: number }[] = [
  { face: h(FACE.outerTop), along: 300 },
  { face: h(FACE.outerTop), along: 650 },
  { face: h(FACE.outerBottom), along: 450 },
];

/** The attic areas: a Trunk along the ridge, Avoid over the Bathroom, Keep-out in Bedroom 3. */
export const ATTIC_AREAS: readonly { kind: "trunk" | "avoid" | "keep-out"; polygon: readonly Px[] }[] = [
  { kind: "trunk", polygon: [P(200, 330), P(760, 330), P(760, 380), P(200, 380)] },
  { kind: "avoid", polygon: [P(390, 420), P(520, 420), P(520, 530), P(390, 530)] },
  { kind: "keep-out", polygon: [P(560, 200), P(640, 200), P(640, 250), P(560, 250)] },
];
