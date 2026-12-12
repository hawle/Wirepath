// Builds the sample house the way the editor builds a house: by applying engine edits to an empty
// project, in the order and with the values the Milestone 2 acceptance test uses through the UI
// (the table in src/example-house.ts). So the Walls pair, the rooms trace and the devices find
// their Spaces exactly as they do when someone draws the house.
import { applyEdit, type Edit } from "../src/edit.ts";
import { newPlan } from "../src/defaults.ts";
import { distanceAlongFace, faceLength } from "../src/openings.ts";
import { originOffset } from "../src/edits/underlays.ts";
import { partnerEnds, trimToLast } from "../src/wall-pair.ts";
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

/* ---------- Wall-pair chains, as the wall-pair tool draws them (src/wall-pair.ts) ---------- */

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
    const partner = partnerEnds({ a, b }, side, chain.thicknessMm[i - 1]!);

    const before = last === null ? undefined : plan.wallFaces.find((f) => f.id === last!.partnerId);
    const trimmed: ReturnType<typeof trimToLast> =
      last === null ? null : trimToLast(last, before, a, { partner, side });
    const ends: { a: Pt; b: Pt } = trimmed === null ? partner : trimmed.ends;
    const faces = trimmed === null ? [{ a, b }, ends] : [{ a, b }, ends, trimmed.shortened];

    if (trimmed !== null && before !== undefined) {
      plan = applyEdit(plan, { type: "deleteWallFaces", faceIds: [before.id] });
    }
    plan = applyEdit(plan, { type: "addWallFaces", levelId: LEVEL, faces });
    const added: { id: string } = plan.wallFaces.find((f) => same(f.a, ends.a) && same(f.b, ends.b))!;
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
  plan = apply(plan, {
    type: "setEaveFaces",
    levelId: LEVEL,
    faceIds: EAVES.map((e) => faceAt(plan, e.face, e.along).id),
  });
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
