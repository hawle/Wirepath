/*
 * The house of docs/fp-01.png (1934 x 1586 px), measured once on the image: a single-storey
 * three-bedroom house, 40' x 30' in imperial units. Where its Walls, rooms, Openings, devices,
 * eaves and attic areas go. fp01.e2e.ts traces it through the UI, like the Milestone 2 acceptance
 * test does the example house (packages/engine/src/example-house.ts has the same shape).
 *
 * Everything is in image pixels. A face lies on the boundary between two pixel columns (or rows):
 * a wall band drawn in pixels 248 to 270 has its faces at y 248 and y 271. Widths and heights are
 * real lengths, as typed. The app has no feet unit, so the 40' line is typed as 12192 mm.
 *
 * Not exact architecture: the closets are "Closet / wardrobe" rooms, the Washroom
 * (washer and dryer) is "Laundry", the bi-fold closet doors are Passages (no bi-fold type), and the
 * Room dividers of the open-plan space sit near, not on, the label sizes (the left one just right
 * of the front door, the right one just left of the Bathroom door). The small linen closet behind
 * the bi-fold doors at the bottom of the Washroom is unlabelled on the image but drawn as a room.
 * Plain data and small pure helpers only: no Playwright, no app imports.
 */

export interface Px {
  readonly x: number;
  readonly y: number;
}
export const P = (x: number, y: number): Px => ({ x, y });

export const FP01_IMAGE = { file: "docs/fp-01.png", width: 1934, height: 1586 };

/** The Calibration: the 40' dimension line at the top, between its tick marks, 1633 px. */
export const CALIBRATION = { pointA: P(184, 135), pointB: P(1817, 135), realLengthMm: 12192 };
/** The check measurement: the 30' dimension line at the left, 1219 px. */
export const CHECK_MEASUREMENT = { pointA: P(71, 249), pointB: P(71, 1468), realLengthMm: 9144 };

/** Plan mm per image pixel. */
export const MM_PER_PX =
  CALIBRATION.realLengthMm /
  Math.hypot(CALIBRATION.pointB.x - CALIBRATION.pointA.x, CALIBRATION.pointB.y - CALIBRATION.pointA.y);

/**
 * Where the faces lie, in pixels: y of the horizontal ones, x of the vertical ones. Each Wall is
 * a dark band; `X` is the face drawn, `XFar` the band's other edge, where its partner goes.
 */
export const FACE = {
  // The outer Walls (bands 23-24 px, about 17 cm): inner faces drawn, outer faces their partners.
  top: 271,
  outerTop: 248,
  bottom: 1446,
  outerBottom: 1469,
  left: 207,
  outerLeft: 183,
  right: 1795,
  outerRight: 1818,
  // The long Wall between the bedroom row and the open-plan space (17 px, about 13 cm).
  hall: 769,
  hallFar: 786,
  // Bedroom #2 | its closet, Bedroom #3's closet | Bedroom #3, and the Wall between the closets.
  bedroom2: 576,
  bedroom2Far: 593,
  bedroom3: 703,
  bedroom3Far: 686,
  closets: 504,
  closetsFar: 521,
  // Bedroom #3 | Bathroom, Bathroom | Master Bedroom.
  bath: 1065,
  bathFar: 1082,
  master: 1274,
  masterFar: 1290,
  // The kitchen side of the Closet and Washroom block, and the Walls across the block.
  utility: 1542,
  utilityFar: 1559,
  closet: 1063,
  closetFar: 1079,
  linen: 1351,
  linenFar: 1368,
} as const;

/** A side of a face, as a unit step in image pixels. */
export const UP = P(0, -1);
export const DOWN = P(0, 1);
export const LEFT = P(-1, 0);
export const RIGHT = P(1, 0);

/**
 * A wall-pair chain: faces through `points`; face i's partner goes on the far edge of the wall
 * band, at `far[i]` (the y of a horizontal face's far edge, the x of a vertical one's). The
 * partner is set by moving the cursor onto that edge, where it snaps to the image.
 */
export interface WallChain {
  readonly name: string;
  readonly points: readonly Px[];
  readonly far: readonly number[];
}

const F = FACE;
export const WALLS: readonly WallChain[] = [
  {
    // Inner faces clockwise from the top, partners outside. Starting mid-wall (over the
    // Bathroom, where the top has no window) closes the loop on a straight stretch, so every
    // corner is trimmed; the top is two faces, split at x 1170.
    name: "outer Walls",
    points: [
      P(1170, F.top),
      P(F.right, F.top),
      P(F.right, F.bottom),
      P(F.left, F.bottom),
      P(F.left, F.top),
      P(1170, F.top),
    ],
    far: [F.outerTop, F.outerRight, F.outerBottom, F.outerLeft, F.outerTop],
  },
  { name: "bedroom row | open plan", points: [P(F.left, F.hall), P(F.right, F.hall)], far: [F.hallFar] },
  {
    name: "Bedroom #2 | closets",
    points: [P(F.bedroom2, F.top), P(F.bedroom2, F.hall)],
    far: [F.bedroom2Far],
  },
  {
    name: "closets | Bedroom #3",
    points: [P(F.bedroom3, F.top), P(F.bedroom3, F.hall)],
    far: [F.bedroom3Far],
  },
  {
    name: "between the closets",
    points: [P(F.bedroom2Far, F.closets), P(F.bedroom3Far, F.closets)],
    far: [F.closetsFar],
  },
  { name: "Bedroom #3 | Bathroom", points: [P(F.bath, F.top), P(F.bath, F.hall)], far: [F.bathFar] },
  {
    name: "Bathroom | Master Bedroom",
    points: [P(F.master, F.top), P(F.master, F.hall)],
    far: [F.masterFar],
  },
  {
    name: "Kitchen | Closet and Washroom",
    points: [P(F.utility, F.hallFar), P(F.utility, F.bottom)],
    far: [F.utilityFar],
  },
  {
    name: "Closet | Washroom",
    points: [P(F.utilityFar, F.closet), P(F.right, F.closet)],
    far: [F.closetFar],
  },
  {
    name: "Washroom | linen closet",
    points: [P(F.utilityFar, F.linen), P(F.right, F.linen)],
    far: [F.linenFar],
  },
];

/** A face's thickness in mm as the image draws it: the band from the face to its far edge. */
export const thicknessMm = (chain: WallChain, i: number): number => {
  const [a, b] = [chain.points[i]!, chain.points[i + 1]!];
  const line = a.y === b.y ? a.y : a.x;
  return Math.abs(chain.far[i]! - line) * MM_PER_PX;
};

export type RoomType =
  "kitchen" | "dining" | "living" | "bedroom" | "bathroom" | "utility" | "laundry" | "closet" | "other";

/** The rooms closed by WALLS, each from a point inside it (also where its ceiling light goes). */
export const ROOMS: readonly { name: string; roomType: RoomType; at: Px }[] = [
  { name: "Bedroom #2", roomType: "bedroom", at: P(391, 540) },
  { name: "Bedroom #2 closet", roomType: "closet", at: P(639, 387) },
  { name: "Bedroom #3 closet", roomType: "closet", at: P(639, 645) },
  { name: "Bedroom #3", roomType: "bedroom", at: P(884, 540) },
  { name: "Bathroom", roomType: "bathroom", at: P(1178, 540) },
  { name: "Master Bedroom", roomType: "bedroom", at: P(1542, 540) },
  { name: "Closet", roomType: "closet", at: P(1677, 925) },
  { name: "Washroom", roomType: "laundry", at: P(1677, 1215) },
  { name: "Linen closet", roomType: "closet", at: P(1677, 1407) },
  // The whole open-plan space at first; the dividers split the Kitchen and the Dining area off it.
  { name: "Family room", roomType: "living", at: P(526, 1116) },
];

/**
 * The Room dividers across the open-plan space, in the order drawn. A divider's room keeps its
 * larger part, so the Kitchen's divider goes first (it splits off the Kitchen), then the Dining
 * area's (it splits the Dining area off the Family room).
 */
export const DIVIDERS: readonly {
  polyline: readonly Px[];
  room: { name: string; roomType: RoomType; at: Px };
}[] = [
  {
    polyline: [P(1160, F.hallFar), P(1160, F.bottom)],
    room: { name: "Kitchen", roomType: "kitchen", at: P(1351, 1116) },
  },
  {
    polyline: [P(845, F.hallFar), P(845, F.bottom)],
    room: { name: "Dining area", roomType: "dining", at: P(1002, 1116) },
  },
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
 * A door's leaf as the image draws it: which end of the gap it turns on ("start": the smaller x
 * or y, "end": the larger) and the side it opens to. `side` is the side of the face it is placed on,
 * the one away from the face's partner.
 */
export interface Leaf {
  readonly side: Px;
  readonly hingeEnd: "start" | "end";
  readonly opensTo: Px;
}

/** The Openings: catalog type, face, middle of the image's gap and its width, and a door's leaf. */
export interface Fp01Opening {
  readonly name: string;
  readonly type: string;
  readonly face: FaceLine;
  readonly along: number;
  readonly widthMm: number;
  readonly leaf?: Leaf;
}

const into = (side: Px, hingeEnd: "start" | "end", opensTo: Px): Leaf => ({ side, hingeEnd, opensTo });

export const OPENINGS: readonly Fp01Opening[] = [
  // Doors, hinged where the image draws the leaf. All but the side door open into the room behind them.
  {
    name: "Bedroom #2",
    type: "door-80",
    face: h(F.hall),
    along: 506.5,
    widthMm: 770,
    leaf: into(UP, "end", UP),
  },
  {
    name: "Bedroom #3",
    type: "door-80",
    face: h(F.hall),
    along: 980.5,
    widthMm: 770,
    leaf: into(UP, "end", UP),
  },
  {
    name: "Bathroom",
    type: "door-80",
    face: h(F.hall),
    along: 1220.5,
    widthMm: 710,
    leaf: into(UP, "end", UP),
  },
  {
    name: "Master Bedroom",
    type: "door-90",
    face: h(F.hall),
    along: 1362,
    widthMm: 880,
    leaf: into(UP, "start", UP),
  },
  {
    name: "Closet",
    type: "door-80",
    face: h(F.hall),
    along: 1678.5,
    widthMm: 590,
    leaf: into(UP, "end", UP),
  },
  {
    name: "Washroom",
    type: "door-80",
    face: v(F.utility),
    along: 1275.5,
    widthMm: 750,
    leaf: into(LEFT, "start", RIGHT),
  },
  {
    name: "front door",
    type: "door-90",
    face: h(F.bottom),
    along: 778.5,
    widthMm: 920,
    leaf: into(UP, "end", UP),
  },
  {
    name: "side door",
    type: "door-90",
    face: v(F.right),
    along: 1260,
    widthMm: 870,
    leaf: into(LEFT, "end", RIGHT),
  },
  // The bi-fold closet doors, as Passages (no hinge).
  { name: "Bedroom #2 closet", type: "passage", face: v(F.bedroom2), along: 396.5, widthMm: 1110 },
  { name: "Bedroom #3 closet", type: "passage", face: v(F.bedroom3), along: 648.5, widthMm: 1110 },
  { name: "linen closet", type: "passage", face: h(F.linen), along: 1686, widthMm: 1190 },
  // Windows: the thin double lines in the outer Walls.
  { name: "Bedroom #3", type: "window-120", face: h(F.top), along: 883, widthMm: 1480 },
  { name: "Master Bedroom, top", type: "window-120", face: h(F.top), along: 1551, widthMm: 1930 },
  { name: "Bedroom #2", type: "window-120", face: v(F.left), along: 513, widthMm: 2910 },
  { name: "Family room, left", type: "window-120", face: v(F.left), along: 1126, widthMm: 2910 },
  { name: "Master Bedroom, right", type: "window-120", face: v(F.right), along: 509, widthMm: 2910 },
  { name: "Family room, bottom", type: "window-120", face: h(F.bottom), along: 488.5, widthMm: 1160 },
  { name: "Dining area", type: "window-120", face: h(F.bottom), along: 1000.5, widthMm: 1160 },
  { name: "Kitchen", type: "window-120", face: h(F.bottom), along: 1380.5, widthMm: 1010 },
];

/**
 * A door's hinge and swing in the Plan's terms. Seen from the side its face is on (looking at the
 * Wall, so on screen the viewer's left is (-side.y, side.x)), `hinge` names the jamb the leaf turns
 * on; `swing: "face"` opens toward the face's side, "partner" toward the other.
 */
export function hingeSwing(
  leaf: Leaf,
  face: FaceLine,
): { hinge: "left" | "right"; swing: "face" | "partner" } {
  const left = P(-leaf.side.y, leaf.side.x);
  const toHinge =
    face.axis === "h" ? P(leaf.hingeEnd === "end" ? 1 : -1, 0) : P(0, leaf.hingeEnd === "end" ? 1 : -1);
  const hinge = left.x * toHinge.x + left.y * toHinge.y > 0 ? "left" : "right";
  const swing = leaf.opensTo.x * leaf.side.x + leaf.opensTo.y * leaf.side.y > 0 ? "face" : "partner";
  return { hinge, swing };
}

/**
 * The devices. A wall device hangs on `face` at `along`, on the room side `into` (+1: toward
 * larger x or y); an exterior-wall one on an outer face, outside. A ceiling device sits at `at`.
 */
export type Fp01Device =
  | { type: string; mount: "ceiling"; at: Px; room: string }
  | {
      type: string;
      mount: "wall" | "exterior-wall";
      face: FaceLine;
      along: number;
      into: 1 | -1;
      room: string;
    };

const wall = (type: string, face: FaceLine, along: number, into: 1 | -1, room: string): Fp01Device => ({
  type,
  mount: "wall",
  face,
  along,
  into,
  room,
});
const outside = (type: string, face: FaceLine, along: number, into: 1 | -1): Fp01Device => ({
  type,
  mount: "exterior-wall",
  face,
  along,
  into,
  room: "Outdoor",
});

const ALL_ROOMS = [...ROOMS.map((r) => ({ name: r.name, at: r.at })), ...DIVIDERS.map((d) => d.room)];

export const DEVICES: readonly Fp01Device[] = [
  wall("board", v(F.utilityFar), 950, 1, "Closet"),
  wall("washing-machine", h(F.closetFar), 1622, 1, "Washroom"),
  wall("cooktop", v(F.utility), 1065, -1, "Kitchen"),
  wall("dishwasher", h(F.bottom), 1260, -1, "Kitchen"),
  // A ceiling light in every room.
  ...ALL_ROOMS.map((r): Fp01Device => ({ type: "light-ceiling", mount: "ceiling", at: r.at, room: r.name })),
  wall("socket", h(F.hall), 300, -1, "Bedroom #2"),
  wall("socket", h(F.hall), 800, -1, "Bedroom #3"),
  wall("socket", v(F.bathFar), 650, 1, "Bathroom"),
  wall("socket", v(F.masterFar), 560, 1, "Master Bedroom"),
  wall("socket", v(F.left), 850, 1, "Family room"),
  wall("socket", h(F.hallFar), 880, 1, "Dining area"),
  wall("socket", v(F.utility), 880, -1, "Kitchen"),
  wall("socket", v(F.utilityFar), 1120, 1, "Washroom"),
  outside("socket", h(F.outerBottom), 1200, 1),
  wall("switch", h(F.hall), 430, -1, "Bedroom #2"),
  wall("switch", h(F.hall), 905, -1, "Bedroom #3"),
  wall("switch", h(F.hall), 1150, -1, "Bathroom"),
  wall("switch", h(F.hall), 1440, -1, "Master Bedroom"),
  wall("switch", h(F.hallFar), 1740, 1, "Closet"),
  wall("switch", v(F.utilityFar), 1205, 1, "Washroom"),
  wall("switch", h(F.bottom), 700, -1, "Family room"),
  wall("switch", h(F.hallFar), 1100, 1, "Dining area"),
  wall("switch", v(F.utility), 820, -1, "Kitchen"),
  outside("light-wall", h(F.outerBottom), 870, 1),
  outside("light-wall", v(F.outerRight), 1180, 1),
];

/** A gable roof over the 40' length; its eaves are the outer faces of the top and bottom Walls. */
export const ROOF = { kind: "gable" as const, pitchDegrees: 25, kneeWallMm: 300 };
export const EAVES: readonly { face: FaceLine; along: number }[] = [
  { face: h(F.outerTop), along: 600 },
  { face: h(F.outerTop), along: 1500 },
  { face: h(F.outerBottom), along: 1000 },
];

/** The attic areas: a Trunk along the ridge, Avoid over the Bathroom, Keep-out over the Closet. */
export const ATTIC_AREAS: readonly { kind: "trunk" | "avoid" | "keep-out"; polygon: readonly Px[] }[] = [
  { kind: "trunk", polygon: [P(260, 838), P(1740, 838), P(1740, 878), P(260, 878)] },
  { kind: "avoid", polygon: [P(1100, 300), P(1255, 300), P(1255, 740), P(1100, 740)] },
  { kind: "keep-out", polygon: [P(1580, 800), P(1780, 800), P(1780, 1040), P(1580, 1040)] },
];
