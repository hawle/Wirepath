// PROTOTYPE (throwaway): builds the two-storey house of docs/fp-03.png as a Wirepath plan for the
// 3D-view prototype, by applying engine edits (the way scripts/sample-build.ts does). Roughly
// right, not exact architecture: robes, furniture, the kitchen bench, outdoor living and the porch
// are left out. Run: node packages/engine/scripts/prototype-fp03-build.ts
// Writes prototypes/3d-view/fp03/plan.json and copies the image next to it.
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { applyEdit, type Edit } from "../src/edit.ts";
import { newPlan } from "../src/defaults.ts";
import { distanceAlongFace, faceLength } from "../src/openings.ts";
import { originOffset } from "../src/edits/underlays.ts";
import { partnerEnds, trimToLast } from "../src/wall-pair.ts";
import { serializePlan } from "../src/serialize.ts";
import { createMemoryFolder } from "../src/folder.ts";
import { openProject } from "../src/project.ts";
import { derive } from "../src/derive.ts";
import type { Plan } from "../src/schema.ts";

type Pt = { x: number; y: number };
const IMAGE_FILE = "fp-03.png";

/* ---------- Calibration: Garage inner width 5.6 m = 410 px (ground), Bed 1 inner width 4.0 m = 293 px (first) ---------- */
const GROUND_CAL = { pointA: { x: 527, y: 700 }, pointB: { x: 937, y: 700 }, realLengthMm: 5600 };
const S = GROUND_CAL.realLengthMm / 410; // mm per pixel, both floors
const FIRST_CAL = { pointA: { x: 1062, y: 830 }, pointB: { x: 1355, y: 830 }, realLengthMm: Math.round(293 * S) };
const OFF0 = originOffset(GROUND_CAL);
/** The first floor is drawn 1000 px right of the ground floor; its stairwell sits over the ground stairs. */
const SHIFT = 1000;
const OFF1 = { x: Math.round(OFF0.x - SHIFT * S), y: OFF0.y };

interface Ctx {
  id: string;
  X: (px: number) => number;
  Y: (px: number) => number;
}
const G: Ctx = { id: "level-1", X: (px) => Math.round(OFF0.x + px * S), Y: (px) => Math.round(OFF0.y + px * S) };
const F: Ctx = { id: "level-2", X: (px) => Math.round(OFF1.x + px * S), Y: (px) => Math.round(OFF1.y + px * S) };

const OUT = 240;
const IN = 90;

/* ---------- Wall drawing ---------- */

/** A closed chain of inner faces, clockwise on screen, with partners outside (corners trimmed). */
function chain(start: Plan, ctx: Ctx, points: Pt[], thickness: number): Plan {
  let plan = start;
  let last: { partnerId: string; partner: { a: Pt; b: Pt }; side: 1 | -1 } | null = null;
  const same = (p: Pt, q: Pt) => p.x === q.x && p.y === q.y;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const side = -1 as const;
    const partner = partnerEnds({ a, b }, side, thickness);
    const before = last === null ? undefined : plan.wallFaces.find((f) => f.id === last!.partnerId);
    const trimmed = last === null ? null : trimToLast(last, before, a, { partner, side });
    const ends = trimmed === null ? partner : trimmed.ends;
    const faces = trimmed === null ? [{ a, b }, ends] : [{ a, b }, ends, trimmed.shortened];
    if (trimmed !== null && before !== undefined) {
      plan = applyEdit(plan, { type: "deleteWallFaces", faceIds: [before.id] });
    }
    plan = applyEdit(plan, { type: "addWallFaces", levelId: ctx.id, faces });
    const added = plan.wallFaces.find((f) => f.levelId === ctx.id && same(f.a, ends.a) && same(f.b, ends.b))!;
    last = { partnerId: added.id, partner: ends, side };
  }
  return plan;
}

/** A straight partition: faces at `line` and `line + t` (mm), from `from` to `to` along the other axis. */
function band(plan: Plan, ctx: Ctx, axis: "h" | "v", line: number, t: number, from: number, to: number): Plan {
  const seg = (l: number) =>
    axis === "h"
      ? { a: { x: from, y: l }, b: { x: to, y: l } }
      : { a: { x: l, y: from }, b: { x: l, y: to } };
  return applyEdit(plan, { type: "addWallFaces", levelId: ctx.id, faces: [seg(line), seg(line + t)] });
}

/** The Wall face on a line (mm) that holds `along` (mm). Prefers the shortest match when several overlap. */
function faceAt(plan: Plan, ctx: Ctx, axis: "h" | "v", line: number, along: number) {
  const found = plan.wallFaces.filter((f) => {
    if (f.levelId !== ctx.id) return false;
    const horizontal = Math.abs(f.a.y - f.b.y) <= 2;
    if (horizontal !== (axis === "h")) return false;
    if (Math.abs((horizontal ? f.a.y : f.a.x) - line) > 3) return false;
    const target = axis === "h" ? { x: along, y: line } : { x: line, y: along };
    const t = distanceAlongFace(f, target);
    return t >= 0 && t <= faceLength(f);
  });
  if (found.length === 0) throw new Error(`no face at ${ctx.id} ${axis} ${line} along ${along}`);
  return found.sort((p, q) => faceLength(p) - faceLength(q))[0]!;
}

const at = (axis: "h" | "v", line: number, along: number) => ({ axis, line, along });
type Spot = ReturnType<typeof at>;

function opening(plan: Plan, ctx: Ctx, type: string, s: Spot, widthMm?: number): Plan {
  const t = plan.catalog.openingTypes.find((o) => o.id === type)!;
  const f = faceAt(plan, ctx, s.axis, s.line, s.along);
  const target = s.axis === "h" ? { x: s.along, y: s.line } : { x: s.line, y: s.along };
  const w = widthMm ?? t.widthMm;
  return applyEdit(plan, {
    type: "addOpening",
    wallFaceId: f.id,
    openingType: type,
    offsetMm: Math.round(distanceAlongFace(f, target) - w / 2),
    ...(widthMm === undefined ? {} : { widthMm }),
  });
}

function wallDevice(plan: Plan, ctx: Ctx, type: string, s: Spot, mount: "wall" | "exterior-wall" = "wall"): Plan {
  const f = faceAt(plan, ctx, s.axis, s.line, s.along);
  const target = s.axis === "h" ? { x: s.along, y: s.line } : { x: s.line, y: s.along };
  return applyEdit(plan, {
    type: "addDevice",
    deviceType: type,
    mount,
    wallFaceId: f.id,
    offsetMm: Math.round(distanceAlongFace(f, target)),
  });
}

const ceilingLight = (plan: Plan, ctx: Ctx, px: Pt): Plan =>
  applyEdit(plan, {
    type: "addDevice",
    deviceType: "light-ceiling",
    mount: "ceiling",
    levelId: ctx.id,
    position: { x: ctx.X(px.x), y: ctx.Y(px.y) },
  });

const room = (plan: Plan, ctx: Ctx, px: Pt, name: string, roomType: string, nameNumber?: number): Plan =>
  applyEdit(plan, {
    type: "addRoom",
    levelId: ctx.id,
    point: { x: ctx.X(px.x), y: ctx.Y(px.y) },
    name,
    roomType: roomType as never,
    ...(nameNumber === undefined ? {} : { nameNumber }),
  });

const p = (x: number, y: number): Pt => ({ x, y });

/* ---------- The house ---------- */

export function buildFp03(): Plan {
  const apply = (plan: Plan, edit: Edit): Plan => applyEdit(plan, edit);
  let plan = apply(newPlan("FP-03 two-storey (prototype)"), {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
  });
  plan = apply(plan, {
    type: "addLevel",
    level: { name: "First floor", elevationMm: 3000, ceilingHeightMm: 2550 },
  });

  // Underlays: the same image on both Levels, the first floor offset 1000 px left so the stairs line up.
  plan = apply(plan, {
    type: "setUnderlay",
    underlay: { levelId: G.id, file: IMAGE_FILE, calibration: GROUND_CAL, offset: OFF0, opacity: 0.5 },
  });
  plan = apply(plan, {
    type: "setUnderlay",
    underlay: { levelId: F.id, file: IMAGE_FILE, calibration: FIRST_CAL, offset: OFF1, opacity: 0.5 },
  });
  plan = apply(plan, {
    type: "setCheckMeasurement",
    levelId: G.id,
    measurement: { pointA: p(63, 900), pointB: p(258, 900), realLengthMm: 2700 }, // Home office 2.7 wide
  });
  plan = apply(plan, {
    type: "setCheckMeasurement",
    levelId: F.id,
    measurement: { pointA: p(1361, 560), pointB: p(1598, 560), realLengthMm: 3200 }, // Bed 4 3.2 wide
  });

  /* ===== GROUND FLOOR ===== */
  const gx = G.X;
  const gy = G.Y;
  const DY = gy(745); // Living's south wall face, the stairs' top
  const STW = gx(353); // stair west partition, Entry side
  const STW_E = STW + IN; // stairs side
  plan = chain(
    plan,
    G,
    [
      p(gx(600), gy(250)),
      p(gx(937), gy(250)),
      p(gx(937), gy(917)),
      p(gx(511), gy(917)),
      p(gx(511), gy(990)),
      p(STW_E, gy(990)),
      p(STW_E, gy(917)),
      p(gx(258), gy(917)),
      p(gx(258), gy(993)),
      p(gx(63), gy(993)),
      p(gx(63), gy(460)),
      p(gx(290), gy(460)),
      p(gx(290), gy(250)),
      p(gx(600), gy(250)),
    ],
    OUT,
  );
  plan = band(plan, G, "v", gx(511), OUT, gy(450), gy(917)); // Garage west wall
  plan = band(plan, G, "h", gy(492), OUT, gx(511), gx(937)); // Garage top wall
  plan = band(plan, G, "v", gx(800), IN, gy(250), gy(375)); // Laundry west
  plan = band(plan, G, "h", gy(375), IN, gx(800), gx(937)); // Laundry south
  plan = band(plan, G, "h", gy(585), IN, gx(435), gx(511)); // PWD top
  plan = band(plan, G, "v", gx(435), IN, gy(585), DY); // PWD west
  plan = band(plan, G, "h", DY - IN, IN, gx(435), gx(511)); // PWD bottom (hi face on DY)
  plan = band(plan, G, "h", DY, IN, gx(63), STW_E); // Living south wall
  plan = band(plan, G, "v", gx(258), IN, DY, gy(917)); // Entry / Home office
  plan = band(plan, G, "v", STW, IN, DY, gy(917)); // Entry / Stairs
  plan = band(plan, G, "h", gy(793), IN, gx(63), gx(258)); // Home office top (Store below Living)

  // Rooms. Dividers first: Living | Dining+Kitchen, and the stairs' open top.
  plan = apply(plan, {
    type: "addRoomDivider",
    levelId: G.id,
    polyline: [p(gx(290), gy(460)), p(gx(511), gy(460))],
  });
  plan = apply(plan, {
    type: "addRoomDivider",
    levelId: G.id,
    polyline: [p(STW_E, DY), p(gx(435), DY)],
  });
  plan = room(plan, G, p(200, 600), "Living", "living");
  plan = room(plan, G, p(600, 350), "Dining/Kitchen", "kitchen");
  plan = room(plan, G, p(870, 320), "Laundry", "utility");
  plan = room(plan, G, p(730, 700), "Garage", "garage");
  plan = room(plan, G, p(480, 660), "PWD", "wc");
  plan = room(plan, G, p(308, 830), "Entry", "hallway");
  plan = room(plan, G, p(160, 900), "Home office", "office");
  plan = room(plan, G, p(130, 770), "Store", "utility");
  plan = room(plan, G, p(440, 850), "Stairs", "stairs");

  // Openings
  plan = opening(plan, G, "door-90", at("h", gy(917), gx(308))); // front door
  plan = opening(plan, G, "passage", at("h", gy(917), gx(732)), 4800); // garage door
  plan = opening(plan, G, "door-90", at("v", gx(511) + OUT, gy(545))); // garage -> house
  plan = opening(plan, G, "window-120", at("h", gy(250), gx(387)));
  plan = opening(plan, G, "window-120", at("h", gy(250), gx(661)));
  plan = opening(plan, G, "window-60", at("h", gy(250), gx(842)));
  plan = opening(plan, G, "window-60", at("v", gx(63), gy(491)));
  plan = opening(plan, G, "window-60", at("v", gx(63), gy(712)));
  plan = opening(plan, G, "window-120", at("h", gy(993), gx(196)), 1500);
  plan = opening(plan, G, "patio-door", at("v", gx(290), gy(350)), 1800);
  plan = opening(plan, G, "door-80", at("h", DY - IN, gx(473))); // PWD
  plan = opening(plan, G, "door-80", at("h", gy(375), gx(850))); // Laundry
  plan = opening(plan, G, "door-80", at("v", gx(258), gy(815))); // Home office
  plan = opening(plan, G, "passage", at("v", STW, gy(830))); // Entry -> Stairs
  plan = opening(plan, G, "passage", at("h", DY + IN, gx(309))); // Entry -> Living

  // Devices
  plan = wallDevice(plan, G, "board", at("v", gx(937), gy(650)));
  plan = wallDevice(plan, G, "socket", at("v", gx(937), gy(560)));
  plan = wallDevice(plan, G, "socket", at("v", gx(937), gy(850)));
  plan = wallDevice(plan, G, "switch", at("v", gx(511) + OUT, gy(590)));
  plan = wallDevice(plan, G, "socket", at("v", gx(63), gy(600)));
  plan = wallDevice(plan, G, "socket", at("v", gx(63), gy(530)));
  plan = wallDevice(plan, G, "switch", at("v", gx(63), gy(560)));
  plan = wallDevice(plan, G, "socket", at("h", gy(250), gx(500)));
  plan = wallDevice(plan, G, "socket", at("h", gy(250), gx(780)));
  plan = wallDevice(plan, G, "dishwasher", at("h", gy(250), gx(650)));
  plan = wallDevice(plan, G, "cooktop", at("h", gy(492), gx(712)));
  plan = wallDevice(plan, G, "oven", at("h", gy(492), gx(765)));
  plan = wallDevice(plan, G, "socket", at("v", gx(800) + IN, gy(300)));
  plan = wallDevice(plan, G, "washing-machine", at("h", gy(375), gx(900)));
  plan = wallDevice(plan, G, "switch", at("h", gy(375), gx(880)));
  plan = wallDevice(plan, G, "switch", at("h", gy(917), gx(348))); // by the front door
  plan = wallDevice(plan, G, "socket", at("v", gx(258) + IN, gy(870)));
  plan = wallDevice(plan, G, "socket", at("v", gx(63), gy(900)));
  plan = wallDevice(plan, G, "switch", at("v", gx(258), gy(880)));
  plan = wallDevice(plan, G, "switch", at("v", gx(435) + IN, gy(640)));
  for (const [x, y] of [
    [250, 620],
    [420, 350],
    [700, 350],
    [870, 310],
    [730, 700],
    [475, 665],
    [308, 835],
    [160, 900],
    [160, 775],
    [440, 860],
  ] as const) {
    plan = ceilingLight(plan, G, p(x, y));
  }

  /* ===== FIRST FLOOR ===== */
  const fx = F.X;
  const fy = F.Y;
  const XD = fx(1354) + IN; // the hall's west edge: Bed 4's west partition east face
  const LONG = fx(1682); // west face of the long wall between WC/Hall/Bath and Bed 3/Bed 2
  plan = chain(
    plan,
    F,
    [
      p(fx(1300), fy(460)),
      p(fx(1937), fy(460)),
      p(fx(1937), fy(962)),
      p(fx(1525), fy(962)),
      p(fx(1525), fy(992)),
      p(fx(1062), fy(992)),
      p(fx(1062), fy(460)),
      p(fx(1300), fy(460)),
    ],
    OUT,
  );
  plan = band(plan, F, "v", fx(1198), IN, fy(460), fy(667)); // Ens east
  plan = band(plan, F, "h", fy(667), IN, fx(1062), XD); // Bed 1 top
  plan = band(plan, F, "v", fx(1354), IN, fy(460), fy(667)); // WIR / Bed 4
  plan = band(plan, F, "v", fx(1598), IN, fy(460), fy(667) + IN); // Bed 4 east / WC west
  plan = band(plan, F, "h", fy(667), IN, XD, fx(1598) + IN); // Bed 4 bottom
  plan = band(plan, F, "h", fy(588), IN, fx(1598) + IN, LONG); // WC bottom
  plan = band(plan, F, "v", LONG, IN, fy(460), fy(962)); // long wall
  plan = band(plan, F, "h", fy(667), IN, LONG, fx(1937)); // Bed 3 bottom
  plan = band(plan, F, "v", fx(1354), IN, fy(745), fy(992)); // stairwell west
  plan = band(plan, F, "v", fx(1525), IN, fy(745), fy(962)); // stairwell east / Bath west
  plan = band(plan, F, "h", fy(745), IN, fx(1354), LONG); // stairwell and Bath top

  plan = apply(plan, {
    type: "addRoomDivider",
    levelId: F.id,
    polyline: [p(XD, fy(667) + IN), p(XD, fy(745))],
  });
  plan = room(plan, F, p(1200, 830), "Bed 1", "bedroom", 1);
  plan = room(plan, F, p(1130, 560), "Ens", "bathroom");
  plan = room(plan, F, p(1280, 560), "WIR", "other");
  plan = room(plan, F, p(1480, 560), "Bed 4", "bedroom", 4);
  plan = room(plan, F, p(1645, 520), "WC", "wc");
  plan = room(plan, F, p(1810, 560), "Bed 3", "bedroom", 3);
  plan = room(plan, F, p(1500, 710), "Landing", "hallway");
  plan = room(plan, F, p(1810, 820), "Bed 2", "bedroom", 2);
  plan = room(plan, F, p(1600, 850), "Bath", "bathroom");
  plan = room(plan, F, p(1440, 870), "Stairwell", "stairs");

  // Openings
  plan = opening(plan, F, "window-60", at("h", fy(460), fx(1172)));
  plan = opening(plan, F, "window-120", at("h", fy(460), fx(1480)), 2400);
  plan = opening(plan, F, "window-60", at("h", fy(460), fx(1645)));
  plan = opening(plan, F, "window-120", at("h", fy(460), fx(1814)), 2500);
  plan = opening(plan, F, "window-120", at("h", fy(962), fx(1832)), 2500);
  plan = opening(plan, F, "window-60", at("h", fy(962), fx(1640)));
  plan = opening(plan, F, "window-60", at("h", fy(992), fx(1442)));
  plan = opening(plan, F, "window-120", at("h", fy(992), fx(1212)), 2400);
  plan = opening(plan, F, "door-80", at("h", fy(667) + IN, fx(1130))); // Bed 1 -> Ens
  plan = opening(plan, F, "passage", at("h", fy(667) + IN, fx(1260)), 1000); // Bed 1 -> WIR
  plan = opening(plan, F, "door-90", at("h", fy(667) + IN, fx(1520))); // Bed 4
  plan = opening(plan, F, "door-80", at("h", fy(588) + IN, fx(1640))); // WC
  plan = opening(plan, F, "door-90", at("v", LONG, fy(640))); // Bed 3
  plan = opening(plan, F, "door-90", at("v", LONG, fy(710))); // Bed 2
  plan = opening(plan, F, "door-80", at("h", fy(745), fx(1580))); // Bath
  plan = opening(plan, F, "passage", at("h", fy(745), fx(1485)), 1100); // Stairwell top

  // Devices
  for (const [x, y] of [
    [1200, 830],
    [1130, 560],
    [1280, 560],
    [1480, 560],
    [1645, 520],
    [1810, 560],
    [1500, 710],
    [1810, 820],
    [1600, 880],
    [1440, 870],
  ] as const) {
    plan = ceilingLight(plan, F, p(x, y));
  }
  plan = wallDevice(plan, F, "socket", at("v", fx(1062), fy(850)));
  plan = wallDevice(plan, F, "socket", at("v", fx(1062), fy(760)));
  plan = wallDevice(plan, F, "switch", at("h", fy(667) + IN, fx(1180)));
  plan = wallDevice(plan, F, "socket", at("v", fx(1062), fy(560)));
  plan = wallDevice(plan, F, "switch", at("h", fy(667), fx(1160)));
  plan = wallDevice(plan, F, "socket", at("h", fy(460), fx(1420)));
  plan = wallDevice(plan, F, "socket", at("h", fy(460), fx(1560)));
  plan = wallDevice(plan, F, "switch", at("h", fy(667), fx(1560)));
  plan = wallDevice(plan, F, "socket", at("v", fx(1937), fy(560)));
  plan = wallDevice(plan, F, "socket", at("v", fx(1937), fy(800)));
  plan = wallDevice(plan, F, "socket", at("h", fy(962), fx(1780)));
  plan = wallDevice(plan, F, "switch", at("v", LONG + IN, fy(590)));
  plan = wallDevice(plan, F, "switch", at("v", LONG + IN, fy(755)));
  plan = wallDevice(plan, F, "socket", at("v", LONG, fy(780)));
  plan = wallDevice(plan, F, "socket", at("h", fy(460), fx(1612)));
  plan = wallDevice(plan, F, "switch", at("v", fx(1598) + IN, fy(540)));
  plan = wallDevice(plan, F, "switch", at("h", fy(745), fx(1620)));
  plan = wallDevice(plan, F, "socket", at("v", fx(1525) + IN, fy(850)));
  plan = wallDevice(plan, F, "light-wall", at("v", fx(1354), fy(850)));
  plan = wallDevice(plan, F, "socket", at("v", fx(1198) + IN, fy(500)));

  // Roof on the top Level: gable, 25 degrees, eaves on the two long (horizontal) outer faces.
  plan = apply(plan, { type: "setRoof", levelId: F.id, changes: { kind: "gable", pitchDegrees: 25 } });
  const outerTop = fy(460) - OUT;
  const outerBottoms = [fy(962) + OUT, fy(992) + OUT];
  for (const f of plan.wallFaces.filter((f) => f.levelId === F.id && Math.abs(f.a.y - f.b.y) <= 2)) {
    const y = f.a.y;
    if (Math.abs(y - outerTop) <= 3 || outerBottoms.some((b) => Math.abs(y - b) <= 3)) {
      plan = apply(plan, { type: "setEaveFace", faceId: f.id, eave: true });
    }
  }
  const poly = (...pts: [number, number][]) => pts.map(([x, y]) => ({ x: fx(x), y: fy(y) }));
  plan = apply(plan, {
    type: "addAtticArea",
    levelId: F.id,
    kind: "trunk",
    polygon: poly([1100, 700], [1900, 700], [1900, 730], [1100, 730]),
  });
  plan = apply(plan, {
    type: "addAtticArea",
    levelId: F.id,
    kind: "avoid",
    polygon: poly([1540, 760], [1670, 760], [1670, 950], [1540, 950]),
  });
  plan = apply(plan, {
    type: "addAtticArea",
    levelId: F.id,
    kind: "keep-out",
    polygon: poly([1700, 500], [1850, 500], [1850, 600], [1700, 600]),
  });
  return plan;
}

/* ---------- Run: write the files, read them back, print counts ---------- */
const root = new URL("../../../", import.meta.url);
const outDir = new URL("prototypes/3d-view/fp03/", root);
mkdirSync(outDir, { recursive: true });
const built = buildFp03();
const text = serializePlan(built);
writeFileSync(new URL("plan.json", outDir), text);
copyFileSync(new URL("docs/fp-03.png", root), new URL(IMAGE_FILE, outDir));

const folder = createMemoryFolder();
await folder.write("plan.json", new TextEncoder().encode(text));
const plan = (await openProject(folder)).plan;
const derived = derive(plan);
console.log("levels", plan.levels.length, plan.levels.map((l) => `${l.name} @${l.elevationMm}`).join(", "));
console.log("wallFaces", plan.wallFaces.length, "walls", plan.walls.length);
for (const l of plan.levels) {
  const rooms = plan.spaces.filter((s) => s.levelId === l.id && s.kind === "room");
  console.log(`rooms ${l.name}: ${rooms.length}`, rooms.map((r) => r.name).join(", "));
}
console.log("openings", plan.openings.length, "devices", plan.devices.length, "attic areas", plan.atticAreas.length);
const warnings = (derived as { warnings?: { ruleId: string; message: string }[] }).warnings ?? [];
console.log("warnings", warnings.length);
for (const w of warnings) console.log(" -", w.ruleId, w.message);
