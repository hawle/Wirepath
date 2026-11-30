// Builds the sample house the way the editor builds a house: by applying engine edits to an empty
// project, in the order and with the values the Milestone 2 acceptance test uses through the UI
// (the table in src/example-house.ts). So the Walls pair, the rooms trace and the devices find
// their Spaces exactly as they do when someone draws the house.
import { applyEdit, type Edit } from "../src/edit.ts";
import { newPlan } from "../src/defaults.ts";
import { distanceAlongFace, faceLength } from "../src/openings.ts";
import { originOffset } from "../src/edits/underlays.ts";
import type { Plan } from "../src/schema.ts";
import {
  ATTIC_AREAS,
  CALIBRATION,
  CHECK_MEASUREMENT,
  DEVICES,
  EAVES,
  GARAGE,
  KITCHEN_DIVIDER,
  OPENINGS,
  ROOF,
  ROOMS,
  WALLS,
  imageToPlan,
  type FaceLine,
  type Px,
} from "../src/example-house.ts";

/** The file name of the floor plan image in the sample project. */
export const SAMPLE_IMAGE_FILE = "floorplan.jpg";
export const SAMPLE_NAME = "Sample house";
const LEVEL = "level-1";

type Pt = { x: number; y: number };

/** The plan point of an image pixel, on whole mm as the tools put points. */
const mm = (px: Px): Pt => {
  const p = imageToPlan(px);
  return { x: Math.round(p.x) || 0, y: Math.round(p.y) || 0 };
};
const same = (p: Pt, q: Pt) => p.x === q.x && p.y === q.y;

/* ---------- The wall-pair tool's geometry (packages/app/src/tools/wallFace/partner.ts, pairMode.ts) ---------- */

/** The partner of face a-b, `thicknessMm` away on `side` (1: the face's left, normal (-uy, ux)). */
function partnerOf(a: Pt, b: Pt, side: 1 | -1, thicknessMm: number) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const n = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
  const shift = (p: Pt): Pt => ({
    x: Math.round(p.x + n.x * side * thicknessMm),
    y: Math.round(p.y + n.y * side * thicknessMm),
  });
  return { a: shift(a), b: shift(b) };
}

/** Where the lines of two faces meet on whole mm; null when (nearly) parallel. */
function cornerOf(first: { a: Pt; b: Pt }, next: { a: Pt; b: Pt }): Pt | null {
  const d1 = { x: first.b.x - first.a.x, y: first.b.y - first.a.y };
  const d2 = { x: next.b.x - next.a.x, y: next.b.y - next.a.y };
  const denominator = d1.x * d2.y - d1.y * d2.x;
  const lengths = Math.hypot(d1.x, d1.y) * Math.hypot(d2.x, d2.y);
  if (lengths === 0 || Math.abs(denominator) / lengths < 0.035) return null;
  const t = ((next.a.x - first.a.x) * d2.y - (next.a.y - first.a.y) * d2.x) / denominator;
  return { x: Math.round(first.a.x + d1.x * t), y: Math.round(first.a.y + d1.y * t) };
}

const lengthOf = (s: { a: Pt; b: Pt }) => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
const alongFrom = (s: { a: Pt; b: Pt }, p: Pt) =>
  ((p.x - s.a.x) * (s.b.x - s.a.x) + (p.y - s.a.y) * (s.b.y - s.a.y)) / lengthOf(s);

/** A pair's partner is trimmed to the last pair's only within this reach of the face start. */
const MAX_CORNER_REACH_MM = 3 * 700;

interface Last {
  partnerId: string;
  partner: { a: Pt; b: Pt };
  side: 1 | -1;
}

/** One wall-pair chain: a face per segment, each with its partner, trimmed to meet the last one's. */
function traceChain(start: Plan, chain: (typeof WALLS)[number]): Plan {
  let plan = start;
  let last: Last | null = null;
  for (let i = 1; i < chain.points.length; i++) {
    const a = mm(chain.points[i - 1]!);
    const b = mm(chain.points[i]!);
    const want = chain.sides[i - 1]!;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const side: 1 | -1 = want.x * (-(b.y - a.y) / length) + want.y * ((b.x - a.x) / length) < 0 ? -1 : 1;
    const partner = partnerOf(a, b, side, chain.thicknessMm[i - 1]!);

    const faces: { a: Pt; b: Pt }[] = [{ a, b }];
    let ends = partner;
    let trimmed: string | null = null;
    const before = last === null ? undefined : plan.wallFaces.find((f) => f.id === last!.partnerId);
    const corner = last === null ? null : cornerOf(last.partner, partner);
    if (
      last !== null &&
      before !== undefined &&
      corner !== null &&
      last.side === side &&
      same(before.a, last.partner.a) &&
      same(before.b, last.partner.b) &&
      Math.hypot(corner.x - a.x, corner.y - a.y) <= MAX_CORNER_REACH_MM &&
      alongFrom(last.partner, corner) > 0 &&
      alongFrom(partner, corner) < lengthOf(partner)
    ) {
      ends = { a: corner, b: partner.b };
      faces.push(ends, { a: before.a, b: corner });
      trimmed = before.id;
    } else faces.push(ends);

    if (trimmed !== null) plan = applyEdit(plan, { type: "deleteWallFaces", faceIds: [trimmed] });
    plan = applyEdit(plan, { type: "addWallFaces", levelId: LEVEL, faces });
    const added = plan.wallFaces.find((f) => same(f.a, ends.a) && same(f.b, ends.b))!;
    last = { partnerId: added.id, partner: ends, side };
  }
  return plan;
}

/* ---------- Finding what the table names ---------- */

const pointOn = (face: FaceLine, along: number): Pt =>
  mm(face.axis === "h" ? { x: along, y: face.line } : { x: face.line, y: along });

/** The Wall face of a table line that holds `along` (pixels along it): the one the tools were clicked on. */
function faceAt(plan: Plan, face: FaceLine, along: number) {
  const target = pointOn(face, along);
  const found = plan.wallFaces.filter((f) => {
    const horizontal = f.a.y === f.b.y;
    if (horizontal !== (face.axis === "h")) return false;
    const line = horizontal ? f.a.y : f.a.x;
    if (Math.abs(line - (horizontal ? target.y : target.x)) > 2) return false;
    const t = distanceAlongFace(f, target);
    return t >= 0 && t <= faceLength(f);
  });
  if (found.length !== 1) {
    throw new Error(
      `${found.length} Wall faces at ${face.axis} ${face.line} along ${along}, want exactly one`,
    );
  }
  return found[0]!;
}

/** The face at a table point, and the offset along it from its `a`. */
function offsetAlong(plan: Plan, face: FaceLine, along: number): { faceId: string; offsetMm: number } {
  const f = faceAt(plan, face, along);
  return { faceId: f.id, offsetMm: Math.round(distanceAlongFace(f, pointOn(face, along))) };
}

/** A room's name number, for a suggested "Bedroom 2". */
const numberOf = (name: string) => {
  const m = /\s(\d+)$/.exec(name);
  return m === null ? undefined : Number(m[1]);
};

/* ---------- The house ---------- */

export function buildSampleHouse(): Plan {
  const apply = (plan: Plan, edit: Edit): Plan => applyEdit(plan, edit);
  const room = (plan: Plan, point: Pt, name: string, roomType: string, nameNumber?: number): Plan =>
    apply(plan, {
      type: "addRoom",
      levelId: LEVEL,
      point,
      name,
      roomType: roomType as never,
      ...(nameNumber === undefined ? {} : { nameNumber }),
    });

  let plan = apply(newPlan(SAMPLE_NAME), {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
  });

  // The floor plan image, calibrated on Bedroom 1's inner width (point A on the plan origin).
  const calibration = {
    pointA: { ...CALIBRATION.pointA },
    pointB: { ...CALIBRATION.pointB },
    realLengthMm: CALIBRATION.realLengthMm,
  };
  plan = apply(plan, {
    type: "setUnderlay",
    underlay: {
      levelId: LEVEL,
      file: SAMPLE_IMAGE_FILE,
      calibration,
      offset: originOffset(calibration),
      opacity: 0.5,
    },
  });
  plan = apply(plan, {
    type: "setCheckMeasurement",
    levelId: LEVEL,
    measurement: {
      pointA: { ...CHECK_MEASUREMENT.pointA },
      pointB: { ...CHECK_MEASUREMENT.pointB },
      realLengthMm: CHECK_MEASUREMENT.realLengthMm,
    },
  });

  // Walls: double-line faces, paired.
  for (const chain of WALLS) plan = traceChain(plan, chain);

  // Rooms, the Kitchen split off the Living room by its divider, then the Garage.
  for (const r of ROOMS) plan = room(plan, mm(r.at), r.name, r.roomType, numberOf(r.name));
  const before = new Set(plan.spaces.map((s) => s.id));
  plan = apply(plan, { type: "addRoomDivider", levelId: LEVEL, polyline: KITCHEN_DIVIDER.polyline.map(mm) });
  const kitchen = plan.spaces.find((s) => !before.has(s.id) && s.kind === "room")!;
  plan = apply(plan, {
    type: "setRoomTypeAndName",
    spaceId: kitchen.id,
    roomType: KITCHEN_DIVIDER.room.roomType,
    name: KITCHEN_DIVIDER.room.name,
  });

  // The Garage: a rectangle room of four single faces, whose faces then get partners outside.
  const [g0, g1] = [mm(GARAGE.from), mm(GARAGE.to)];
  const rect = {
    x0: Math.min(g0.x, g1.x),
    x1: Math.max(g0.x, g1.x),
    y0: Math.min(g0.y, g1.y),
    y1: Math.max(g0.y, g1.y),
  };
  const ring = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
  const inner = ring(rect.x0, rect.y0, rect.x1, rect.y1);
  plan = apply(plan, {
    type: "addWallFaces",
    levelId: LEVEL,
    faces: inner.map((a, i) => ({ a, b: inner[(i + 1) % 4]! })),
  });
  plan = room(
    plan,
    { x: Math.round((rect.x0 + rect.x1) / 2), y: Math.round((rect.y0 + rect.y1) / 2) },
    GARAGE.room.name,
    GARAGE.room.roomType,
  );
  const out = GARAGE.partnerMm;
  const outer = ring(rect.x0 - out, rect.y0 - out, rect.x1 + out, rect.y1 + out);
  for (const [i, a] of outer.entries()) {
    plan = apply(plan, { type: "addWallFaces", levelId: LEVEL, faces: [{ a, b: outer[(i + 1) % 4]! }] });
  }

  // Doors and windows, centred on the table's point.
  for (const o of OPENINGS) {
    const type = plan.catalog.openingTypes.find((t) => t.id === o.type)!;
    const { faceId, offsetMm } = offsetAlong(plan, o.face, o.along);
    plan = apply(plan, {
      type: "addOpening",
      wallFaceId: faceId,
      openingType: o.type,
      offsetMm: offsetMm - Math.round((o.widthMm ?? type.widthMm) / 2),
      ...(o.widthMm === undefined ? {} : { widthMm: o.widthMm }),
    });
  }

  // Devices: every catalog type at least once.
  for (const d of DEVICES) {
    if (d.mount === "ceiling") {
      plan = apply(plan, {
        type: "addDevice",
        deviceType: d.type,
        mount: "ceiling",
        levelId: LEVEL,
        position: mm(d.at),
      });
      continue;
    }
    const { faceId, offsetMm } = offsetAlong(plan, d.face, d.along);
    plan = apply(plan, {
      type: "addDevice",
      deviceType: d.type,
      mount: d.mount,
      wallFaceId: faceId,
      offsetMm,
      ...(d.heightMm === undefined ? {} : { heightMm: d.heightMm }),
    });
  }

  // The roof, its Eave faces and the Attic areas.
  plan = apply(plan, {
    type: "setRoof",
    levelId: LEVEL,
    changes: { kind: ROOF.kind, pitchDegrees: ROOF.pitchDegrees, kneeWallMm: ROOF.kneeWallMm },
  });
  for (const e of EAVES) {
    plan = apply(plan, { type: "setEaveFace", faceId: faceAt(plan, e.face, e.along).id, eave: true });
  }
  for (const area of ATTIC_AREAS) {
    plan = apply(plan, {
      type: "addAtticArea",
      levelId: LEVEL,
      kind: area.kind,
      polygon: area.polygon.map(mm),
    });
  }
  return plan;
}
