// Generates src/sample-input.ts (the sample house's input tier) and src/sample-image.ts (the floor
// plan image, base64) from prototypes/route-model.js and docs/example-floorplan.png.
// Run with `pnpm sample`; the outputs are committed so the engine needs no file system at runtime.
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../../../", import.meta.url);
const model: any = await import(new URL("prototypes/route-model.js", root).href);
const mm = (metres: number) => Math.round(metres * 1000);
const rect = (r: { x0: number; x1: number; y0: number; y1: number }) => [
  { x: mm(r.x0), y: mm(r.y0) }, { x: mm(r.x1), y: mm(r.y0) }, { x: mm(r.x1), y: mm(r.y1) }, { x: mm(r.x0), y: mm(r.y1) },
];
const LEVEL = "level-1";

// Spaces: the nine rooms, then the two Outdoor areas. IDs follow this order (space-1 ... space-11).
const spaceOf: Record<string, string> = {};
const roomTypes: Record<string, string> = {
  kitchen: "kitchen", living: "living", bed3: "bedroom", bed2: "bedroom", corridor: "hallway", laundry: "utility",
  hall: "hallway", bath: "bathroom", bed1: "bedroom", terrace: "outdoor", carport: "outdoor",
};
const spaces = [...model.ROOMS, ...model.OUTDOOR].map((r: any, i: number) => {
  spaceOf[r.id] = `space-${i + 1}`;
  return { id: `space-${i + 1}`, levelId: LEVEL, kind: "room", roomType: roomTypes[r.id], name: r.name, polygon: rect(r) };
});

// Wall faces: the room edges, with shared and overlapping edges merged into one straight face per run.
type Seg = [number, number];
const merge = (list: Seg[]): Seg[] => {
  const out: Seg[] = [];
  for (const [a, b] of [...list].sort((p, q) => p[0] - q[0])) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
};
const horizontal = new Map<number, Seg[]>();
const vertical = new Map<number, Seg[]>();
const add = (m: Map<number, Seg[]>, k: number, s: Seg) => m.set(k, [...(m.get(k) ?? []), s]);
for (const r of model.ROOMS) {
  add(horizontal, mm(r.y0), [mm(r.x0), mm(r.x1)]); add(horizontal, mm(r.y1), [mm(r.x0), mm(r.x1)]);
  add(vertical, mm(r.x0), [mm(r.y0), mm(r.y1)]); add(vertical, mm(r.x1), [mm(r.y0), mm(r.y1)]);
}
const faces: { id: string; levelId: string; polyline: { x: number; y: number }[]; axis: "x" | "y"; at: number; run: Seg }[] = [];
const faceOf = (axis: "x" | "y", at: number, [a, b]: Seg) => {
  const polyline = axis === "x" ? [{ x: a, y: at }, { x: b, y: at }] : [{ x: at, y: a }, { x: at, y: b }];
  faces.push({ id: `wall-face-${faces.length + 1}`, levelId: LEVEL, polyline, axis, at, run: [a, b] });
};
for (const y of [...horizontal.keys()].sort((a, b) => a - b)) for (const s of merge(horizontal.get(y)!)) faceOf("x", y, s);
for (const x of [...vertical.keys()].sort((a, b) => a - b)) for (const s of merge(vertical.get(x)!)) faceOf("y", x, s);

// Openings: doors read off the floor plan image by eye (the prototype has none); centre in metres.
const DOOR_WIDTH = 900;
const doors: [number, number][] = [[10.8, 4.6], [13.85, 4.6], [10.5, 5.8], [7.3, 5.8], [4.05, 9.1]];
const openings = doors.map(([x, y], i) => {
  const face = faces.find((f) => (f.axis === "x" ? f.at === mm(y) && mm(x) >= f.run[0] && mm(x) <= f.run[1] : f.at === mm(x) && mm(y) >= f.run[0] && mm(y) <= f.run[1]))!;
  const centre = face.axis === "x" ? mm(x) : mm(y);
  return { id: `opening-${i + 1}`, wallFaceId: face.id, kind: "door", offsetMm: centre - face.run[0] - DOOR_WIDTH / 2, widthMm: DOOR_WIDTH, heightMm: 2100, sillMm: 0 };
});

// Attic areas.
const kinds: [string, any[]][] = [["trunk", model.AREAS.trunk], ["avoid", model.AREAS.avoid], ["keep-out", model.AREAS.keepout]];
const atticAreas = kinds.flatMap(([kind, list]) => list.map((r) => ({ kind, polygon: rect(r) })))
  .map((a, i) => ({ id: `attic-area-${i + 1}`, levelId: LEVEL, ...a }));

// Devices, from the prototype's terminals and wall runs.
const T = model.TERMINALS;
const devices: any[] = [];
const dev = (type: string, room: string, x: number, y: number, z: number, mount: string) =>
  devices.push({ id: `device-${devices.length + 1}`, type, spaceId: spaceOf[room], position: { x: mm(x), y: mm(y), z: mm(z) }, mount });
for (const t of Object.values<any>(T)) if (t.kind === "light") dev("light-ceiling", t.room, t.x, t.y, t.z, "ceiling");
for (const t of Object.values<any>(T)) if (t.kind === "light-wall") dev("light-wall", t.room, t.x, t.y, t.z, "exterior-wall");
for (const run of model.WALL_RUNS) {
  if (!run.sockets) continue;
  for (const [x, y, z] of run.sockets) dev("socket", run.room, x, y, z, "wall");
}
for (const run of model.WALL_RUNS) if (run.switchAt) dev("switch", run.room, run.switchAt[0], run.switchAt[1], run.switchAt[2], "wall");
for (const [id, type] of [["cooktop", "cooktop"], ["oven", "oven"], ["dishwasher", "dishwasher"], ["washer", "washing-machine"]] as const) {
  dev(type, T[id].room, T[id].x, T[id].y, T[id].z, "wall");
}

const counters: Record<string, number> = { level: 1, space: spaces.length, "wall-face": faces.length, opening: openings.length, "attic-area": atticAreas.length, device: devices.length };

const input = {
  schemaVersion: 1,
  name: "Sample house",
  supply: { phases: 3, voltageV: 230, mainFuseA: 25 },
  defaults: { ceilingHeightMm: mm(model.CEILING), wallThicknessMm: 100 },
  preferences: { noMixingCrossSections: true, neutralAtSwitch: true },
  counters,
  // Calibrated on the interior top edge of the house: pointA is the plan origin (x 0, y 0).
  underlay: { file: "floorplan.jpg", calibration: { pointA: { x: 148, y: 165 }, pointB: { x: 778, y: 165 }, realLengthMm: mm(model.FOOT.x1) }, opacity: 0.5 },
  levels: [{
    id: LEVEL, name: "Ground floor", elevationMm: 0, ceilingHeightMm: mm(model.CEILING),
    roof: { kind: "gable", pitchDegrees: 25, ridgeAxis: "x", ridgeOffsetMm: mm(model.RIDGE_Y) },
    atticCablePlaneMm: mm(model.ATTIC),
  }],
  spaces,
  wallFaces: faces.map(({ id, levelId, polyline }) => ({ id, levelId, polyline })),
  roomDividers: [],
  openings,
  atticAreas,
  devices,
  circuitGroups: [],
  waypoints: [],
  walls: [],
  boxes: [],
  circuits: [],
  switchedOutputs: [],
  cables: [],
  routes: [],
  segments: [],
  dismissedCrossings: [],
};

const header = "// Generated by scripts/generate-sample.ts from prototypes/route-model.js. Do not edit.\n";
writeFileSync(
  new URL("packages/engine/src/sample-input.ts", root),
  `${header}import type { Plan } from "./schema.ts";\n\n/** The sample house's input tier; the catalog and rule set are copied in from the defaults. */\nexport type SampleInput = Omit<Plan, "catalog" | "ruleSet">;\n\nexport const SAMPLE_INPUT: SampleInput = ${JSON.stringify(input, null, 2)};\n`,
);
const base64 = readFileSync(new URL("docs/example-floorplan.png", root)).toString("base64");
writeFileSync(
  new URL("packages/engine/src/sample-image.ts", root),
  `${header}/** docs/example-floorplan.png (JPEG data despite the extension), base64. */\nexport const FLOORPLAN_BASE64 =\n  "${base64}";\n`,
);
console.log(`spaces ${spaces.length}, wall faces ${faces.length}, openings ${openings.length}, attic areas ${atticAreas.length}, devices ${devices.length}`);
