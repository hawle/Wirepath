// Generates src/sample-input.ts (the sample house's input tier) and src/sample-image.ts (the floor
// plan image, base64) from prototypes/route-model.js and docs/example-floorplan.png.
// Run with `pnpm generate:sample`; the outputs are committed so the engine needs no file system at runtime.
import { readFileSync, writeFileSync } from "node:fs";
import { defaultCatalog, defaultRuleSet } from "../src/defaults.ts";
import { migrateJson } from "../src/migrate.ts";
import { pairWalls } from "../src/pairing.ts";
import { validatePlan } from "../src/serialize.ts";
import type { CableKind } from "../src/schema.ts";
import { cableId, roomJunctionBoxId, routeId, segmentId } from "../src/derived-ids.ts";

const root = new URL("../../../", import.meta.url);
const model: any = await import(new URL("prototypes/route-model.js", root).href);
const mm = (metres: number) => Math.round(metres * 1000);
const rect = (r: { x0: number; x1: number; y0: number; y1: number }) => [
  { x: mm(r.x0), y: mm(r.y0) },
  { x: mm(r.x1), y: mm(r.y0) },
  { x: mm(r.x1), y: mm(r.y1) },
  { x: mm(r.x0), y: mm(r.y1) },
];
const LEVEL = "level-1";

// Spaces: the nine rooms, then the two Outdoor areas. IDs follow this order (space-1 ... space-11).
const spaceOf: Record<string, string> = {};
const roomTypes: Record<string, string> = {
  kitchen: "kitchen",
  living: "living",
  bed3: "bedroom",
  bed2: "bedroom",
  corridor: "hallway",
  laundry: "utility",
  hall: "hallway",
  bath: "bathroom",
  bed1: "bedroom",
  terrace: "outdoor",
  carport: "outdoor",
};
const spaces = [...model.ROOMS, ...model.OUTDOOR].map((r: any, i: number) => {
  spaceOf[r.id] = `space-${i + 1}`;
  return {
    id: `space-${i + 1}`,
    levelId: LEVEL,
    kind: "room",
    roomType: roomTypes[r.id],
    name: r.name,
    polygon: rect(r),
  };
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
  add(horizontal, mm(r.y0), [mm(r.x0), mm(r.x1)]);
  add(horizontal, mm(r.y1), [mm(r.x0), mm(r.x1)]);
  add(vertical, mm(r.x0), [mm(r.y0), mm(r.y1)]);
  add(vertical, mm(r.x1), [mm(r.y0), mm(r.y1)]);
}
const faces: {
  id: string;
  levelId: string;
  polyline: { x: number; y: number }[];
  axis: "x" | "y";
  at: number;
  run: Seg;
}[] = [];
const faceOf = (axis: "x" | "y", at: number, [a, b]: Seg) => {
  const polyline =
    axis === "x"
      ? [
          { x: a, y: at },
          { x: b, y: at },
        ]
      : [
          { x: at, y: a },
          { x: at, y: b },
        ];
  faces.push({ id: `wall-face-${faces.length + 1}`, levelId: LEVEL, polyline, axis, at, run: [a, b] });
};
for (const y of [...horizontal.keys()].sort((a, b) => a - b))
  for (const s of merge(horizontal.get(y)!)) faceOf("x", y, s);
for (const x of [...vertical.keys()].sort((a, b) => a - b))
  for (const s of merge(vertical.get(x)!)) faceOf("y", x, s);

// Openings: doors read off the floor plan image by eye (the prototype has none); centre in metres.
const DOOR_WIDTH = 900;
// The last four stand where the Room junction boxes of the kitchen, living room, hallway, laundry and
// bathroom sit above a door (the prototype has box positions but no doors).
const doors: [number, number][] = [
  [10.8, 4.6],
  [13.85, 4.6],
  [10.5, 5.8],
  [7.3, 5.8],
  [4.05, 9.1],
  [3.2, 4.725],
  [4.775, 5.8],
  [3.3, 7.9],
  [5.4, 6.475],
];
const openings = doors.map(([x, y], i) => {
  const face = faces.find((f) =>
    f.axis === "x"
      ? f.at === mm(y) && mm(x) >= f.run[0] && mm(x) <= f.run[1]
      : f.at === mm(x) && mm(y) >= f.run[0] && mm(y) <= f.run[1],
  )!;
  const centre = face.axis === "x" ? mm(x) : mm(y);
  return {
    id: `opening-${i + 1}`,
    wallFaceId: face.id,
    kind: "door",
    offsetMm: centre - face.run[0] - DOOR_WIDTH / 2,
    widthMm: DOOR_WIDTH,
    heightMm: 2100,
    sillMm: 0,
  };
});

// Attic areas.
const kinds: [string, any[]][] = [
  ["trunk", model.AREAS.trunk],
  ["avoid", model.AREAS.avoid],
  ["keep-out", model.AREAS.keepout],
];
const atticAreas = kinds
  .flatMap(([kind, list]) => list.map((r) => ({ kind, polygon: rect(r) })))
  .map((a, i) => ({ id: `attic-area-${i + 1}`, levelId: LEVEL, ...a }));

// Devices, from the prototype's terminals and wall runs.
const T = model.TERMINALS;
const devices: any[] = [];
const dev = (type: string, room: string, x: number, y: number, z: number, mount: string): string => {
  const id = `device-${devices.length + 1}`;
  devices.push({ id, type, spaceId: spaceOf[room], position: { x: mm(x), y: mm(y), z: mm(z) }, mount });
  return id;
};
// Prototype terminal ID (or `socket:<x>,<y>` / `switch:<wall run ID>`) -> device ID, for the wiring below.
const deviceOf: Record<string, string> = {};
for (const t of Object.values<any>(T))
  if (t.kind === "light") deviceOf[t.id] = dev("light-ceiling", t.room, t.x, t.y, t.z, "ceiling");
for (const t of Object.values<any>(T))
  if (t.kind === "light-wall") deviceOf[t.id] = dev("light-wall", t.room, t.x, t.y, t.z, "exterior-wall");
for (const run of model.WALL_RUNS) {
  if (!run.sockets) continue;
  for (const [x, y, z] of run.sockets)
    deviceOf[`socket:${mm(x)},${mm(y)}`] = dev("socket", run.room, x, y, z, "wall");
}
for (const run of model.WALL_RUNS)
  if (run.switchAt)
    deviceOf[`switch:${run.id}`] = dev(
      "switch",
      run.room,
      run.switchAt[0],
      run.switchAt[1],
      run.switchAt[2],
      "wall",
    );
for (const [id, type] of [
  ["cooktop", "cooktop"],
  ["oven", "oven"],
  ["dishwasher", "dishwasher"],
  ["washer", "washing-machine"],
] as const) {
  deviceOf[id] = dev(type, T[id].room, T[id].x, T[id].y, T[id].z, "wall");
}
// The Board is a Device of the catalog type `board` (the Box types are only device, deep and room-junction).
deviceOf.board = dev("board", "hall", T.board.x, T.board.y, T.board.z, "wall");

// ---------- accepted-result tier: Boxes, Circuits, Switched outputs, Cables, Routes, Segments ----------
// BASELINE, NOT VERIFIED ROUTER OUTPUT: the routes below are what the milestone 0 prototype's router
// produced (route-model.js route(): trunk areas on, walkway crossings allowed, no re-optimize passes)
// plus its wall runs, converted to mm. The prototype router is not the engine's router (milestone 4).
const BOX_Z = mm(model.BOX_Z),
  ATTIC = mm(model.ATTIC),
  CEILING = mm(model.CEILING);
type P3 = [number, number, number];
const p3 = (x: number, y: number, z: number): P3 => [mm(x), mm(y), z];

// One 1.5 mm² and one 2.5 mm² Room junction box per room that has them in the prototype (8 rooms), all Pinned.
const boxes: any[] = [];
const boxOf: Record<string, string> = {};
for (const t of Object.values<any>(T).filter((t) => t.kind === "box")) {
  const crossSection = t.id.endsWith(".15") ? 1.5 : 2.5;
  const id = roomJunctionBoxId(spaceOf[t.room]!, crossSection);
  boxOf[t.id] = id;
  boxes.push({
    id,
    type: "room-junction",
    position: { x: mm(t.x), y: mm(t.y), z: BOX_Z },
    spaceId: spaceOf[t.room],
    crossSectionMm2: crossSection,
    pinned: true,
  });
}
const endpoint = (terminal: string) => boxOf[terminal] ?? deviceOf[terminal];

// Circuits L1 ... D4 get circuit-1 ... circuit-13.
const circuitOf: Record<string, string> = {};
const circuits = model.CIRCUITS.map((c: any, i: number) => {
  circuitOf[c.id] = `circuit-${i + 1}`;
  const [, curve, rating, threePole] = c.breaker.match(/^([BC])(\d+)( 3P)?$/);
  const deviceIds: string[] = [];
  const own = (id: string) => {
    if (!deviceIds.includes(id)) deviceIds.push(id);
  };
  for (const k of model.CONNECTIONS)
    if (k.circuit === c.id && (k.role === "Light" || k.role === "Direct")) own(deviceOf[k.to]!);
  for (const run of model.WALL_RUNS)
    if (run.circuit === c.id && run.sockets)
      for (const [x, y] of run.sockets) own(deviceOf[`socket:${mm(x)},${mm(y)}`]!);
  return {
    id: circuitOf[c.id],
    label: c.id,
    breaker: { curve, ratingA: Number(rating), poles: threePole ? 3 : 1 },
    deviceIds,
    pinnedDeviceIds: [],
    starWiring: false,
  };
});

// One Switched output per switch: the ceiling lights of the switch's room.
const switchedOutputs = model.WALL_RUNS.filter((r: any) => r.switchAt).map((r: any, i: number) => ({
  id: `switched-output-${i + 1}`,
  circuitId: circuitOf[r.circuit],
  lightIds: Object.values<any>(T)
    .filter((t) => t.kind === "light" && t.room === r.room)
    .map((t) => deviceOf[t.id]),
  switchIds: [deviceOf[`switch:${r.id}`]],
  mode: "travelers",
}));

const cables: any[] = [],
  routes: any[] = [],
  segments: any[] = [];
// The one Pinned run: the L2 Feeder (board to the hallway's 1.5 mm² box), its Cable, Route and Segments.
const isPinnedRun = (circuit: string, kind: CableKind) => circuit === "L2" && kind === "feeder";
interface RunSeg {
  kind: string;
  path: P3[];
  trunkId?: string;
  drill?: P3[];
}
function addRun(circuit: string, kind: CableKind, type: string, from: string, to: string, segs: RunSeg[]) {
  const circuitId = circuitOf[circuit]!;
  const cid = cableId({ circuitId, kind, from, to });
  const rid = routeId(cid);
  const pinned = isPinnedRun(circuit, kind);
  const seen: Record<string, number> = {};
  const ids = segs.map((s) => segmentId(rid, s.kind, (seen[s.kind] = (seen[s.kind] ?? 0) + 1)));
  cables.push({ id: cid, type: `nym-j-${type.replace("×", "x")}`, circuitId, kind, from, to, pinned });
  routes.push({ id: rid, cableId: cid, segmentIds: ids, waypointIds: [], pinnedTrunkIds: [], pinned });
  segs.forEach((s, i) =>
    segments.push({
      id: ids[i],
      routeId: rid,
      kind: s.kind,
      path: s.path.map(([x, y, z]) => ({ x, y, z })),
      ...(s.trunkId ? { trunkId: s.trunkId } : {}),
      drillPoints: (s.drill ?? []).map(([x, y, z]) => ({ x, y, z })),
      pinned,
    }),
  );
}

// Attic runs: the router's grid path, split into trunk and crossing segments; a trunk segment inside a
// Trunk area names it (trunk areas are attic-area-1 and -2, in AREAS order).
const routed = model.route({ useTrunk: true, dismissCrossings: false, passes: 0 });
const inRect = (x: number, y: number, r: any, strict: boolean) =>
  strict ? x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1 : x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
function atticSegments(connId: string): RunSeg[] {
  const pts: [number, number][] = routed.cableInfo[connId].path.map((n: number) => routed.grid.pos(n));
  const out: (RunSeg & { key: string })[] = [];
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1]!, pts[i]!];
    const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const crossing = model.AREAS.avoid.some((r: any) => inRect(mx, my, r, true));
    const trunk = crossing ? -1 : model.AREAS.trunk.findIndex((r: any) => inRect(mx, my, r, false));
    const key = crossing ? "crossing" : `trunk:${trunk}`;
    const last = out[out.length - 1];
    if (last && last.key === key) last.path.push(p3(b[0], b[1], ATTIC));
    else
      out.push({
        key,
        kind: crossing ? "crossing" : "trunk",
        path: [p3(a[0], a[1], ATTIC), p3(b[0], b[1], ATTIC)],
        ...(trunk >= 0 ? { trunkId: `attic-area-${trunk + 1}` } : {}),
      });
  }
  // Keep corners only.
  return out.map(({ key, path, ...rest }) => ({
    ...rest,
    path: path.filter(
      (q, i) =>
        i === 0 ||
        i === path.length - 1 ||
        !(
          (path[i - 1]![0] === q[0] && q[0] === path[i + 1]![0]) ||
          (path[i - 1]![1] === q[1] && q[1] === path[i + 1]![1])
        ),
    ),
  }));
}
// The vertical piece at a terminal, from the terminal up to the attic plane (reverse it for the far end).
// Boxes and the Board: one drop. Ceiling lights: a drop from the ceiling. Wall devices: a drop from the
// ceiling plus the Device stub below it. Every drop passes a Drill point in the ceiling.
function verticals(terminal: string): RunSeg[] {
  const t = T[terminal];
  const [x, y] = [mm(t.x), mm(t.y)];
  const drill: P3[] = [[x, y, CEILING]];
  if (t.kind === "box" || t.kind === "board")
    return [
      {
        kind: "drop",
        path: [
          [x, y, mm(t.topZ)],
          [x, y, ATTIC],
        ],
        drill,
      },
    ];
  const drop: RunSeg = {
    kind: "drop",
    path: [
      [x, y, CEILING],
      [x, y, ATTIC],
    ],
    drill,
  };
  return mm(t.z) === CEILING
    ? [drop]
    : [
        {
          kind: "device-stub",
          path: [
            [x, y, mm(t.z)],
            [x, y, CEILING],
          ],
        },
        drop,
      ];
}
const reversed = (s: RunSeg): RunSeg => ({ ...s, path: [...s.path].reverse() });
const KIND: Record<string, CableKind> = {
  Feeder: "feeder",
  "Hub link": "hub-link",
  Light: "chain-hop",
  Direct: "direct",
};

for (const c of model.CIRCUITS) {
  for (const k of model.CONNECTIONS.filter((k: any) => k.circuit === c.id)) {
    addRun(c.id, KIND[k.role]!, k.type, endpoint(k.from)!, endpoint(k.to)!, [
      ...verticals(k.from),
      ...atticSegments(k.id),
      ...verticals(k.to).reverse().map(reversed),
    ]);
  }
  for (const run of model.WALL_RUNS.filter((r: any) => r.circuit === c.id)) {
    if (run.switchAt) {
      // Switch cable: straight down the wall from the room's 1.5 mm² box to the switch.
      const [[bx, by], [sx, sy, sz]] = run.stubs[0];
      addRun(c.id, "switch-cable", run.type, boxOf[`${run.room}.15`]!, deviceOf[`switch:${run.id}`]!, [
        { kind: "device-stub", path: [p3(bx, by, BOX_Z), p3(sx, sy, mm(sz))] },
      ]);
      continue;
    }
    // Socket chain: one Chain hop per socket. Each runs along the wall zone at box height, with a Device
    // stub down to its socket (and, after the first, up from the previous one).
    const horizontal: P3[] = run.horizontal.map(([x, y]: number[]) => p3(x!, y!, BOX_Z));
    let from = boxOf[run.id.split(":")[1]]!,
      reach = 0,
      prev: P3 | undefined;
    for (const [sx, sy] of run.stubs.map((st: number[][]) => st[0]!)) {
      const at = horizontal.findIndex((h, i) => i >= reach && h[0] === mm(sx!) && h[1] === mm(sy!));
      if (at < 0) throw new Error(`socket at ${sx},${sy} is not on the wall run ${run.id}`);
      const device = deviceOf[`socket:${mm(sx!)},${mm(sy!)}`]!;
      const socket = run.sockets.find(([x, y]: number[]) => mm(x!) === mm(sx!) && mm(y!) === mm(sy!));
      const segs: RunSeg[] = [];
      if (prev) segs.push({ kind: "device-stub", path: [prev, [prev[0], prev[1], BOX_Z]] });
      if (at > reach) segs.push({ kind: "wall-zone", path: horizontal.slice(reach, at + 1) });
      const here = p3(socket[0], socket[1], mm(socket[2]));
      segs.push({ kind: "device-stub", path: [[here[0], here[1], BOX_Z], here] });
      addRun(c.id, "chain-hop", run.type, from, device, segs);
      from = device;
      reach = at;
      prev = here;
    }
  }
}

const counters: Record<string, number> = {
  level: 1,
  space: spaces.length,
  "wall-face": faces.length,
  opening: openings.length,
  "attic-area": atticAreas.length,
  device: devices.length,
  circuit: circuits.length,
  "switched-output": switchedOutputs.length,
};

// The house is built in the shape of schema v1 (Milestone 1), as it was first shipped, and then upgraded
// through the shipped migrations, so the sample always equals the Milestone 1 sample opened today.
const v1 = {
  schemaVersion: 1,
  name: "Sample house",
  supply: { phases: 3, voltageV: 230, mainFuseA: 25 },
  defaults: { ceilingHeightMm: mm(model.CEILING), wallThicknessMm: 100 },
  preferences: { noMixingCrossSections: true, neutralAtSwitch: true },
  counters,
  // Calibrated on the interior top edge of the house: pointA is the plan origin (x 0, y 0).
  underlay: {
    file: "floorplan.jpg",
    calibration: { pointA: { x: 148, y: 165 }, pointB: { x: 778, y: 165 }, realLengthMm: mm(model.FOOT.x1) },
    opacity: 0.5,
  },
  levels: [
    {
      id: LEVEL,
      name: "Ground floor",
      elevationMm: 0,
      ceilingHeightMm: mm(model.CEILING),
      roof: { kind: "gable", pitchDegrees: 25, ridgeAxis: "x", ridgeOffsetMm: mm(model.RIDGE_Y) },
      atticCablePlaneMm: mm(model.ATTIC),
    },
  ],
  spaces,
  wallFaces: faces.map(({ id, levelId, polyline }) => ({ id, levelId, polyline })),
  roomDividers: [],
  openings,
  atticAreas,
  devices,
  circuitGroups: [],
  waypoints: [],
  // Milestone 1 had no pairing; the Walls are paired below, after the upgrade.
  walls: [],
  boxes,
  circuits,
  switchedOutputs,
  cables,
  routes,
  segments,
  dismissedCrossings: [],
  catalog: defaultCatalog(),
  ruleSet: defaultRuleSet(),
};
// Milestone 1 never paired Walls, so the upgraded sample has none. Pair every face once, as the
// first edit to touch them would (the same step every Wall face edit runs), so the shipped
// sample opens with its Walls and unpaired stretches.
const upgraded = validatePlan(migrateJson(v1));
const paired = pairWalls(
  upgraded,
  upgraded,
  upgraded.wallFaces.map((f) => f.id),
);
const { catalog: _catalog, ruleSet: _ruleSet, ...input } = validatePlan(paired);

const header = "// Generated by scripts/generate-sample.ts from prototypes/route-model.js. Do not edit.\n";
writeFileSync(
  new URL("packages/engine/src/sample-input.ts", root),
  `${header}// Built in the shape of schema v1, upgraded through the shipped migrations, then its Walls paired.\nimport type { Plan } from "./schema.ts";\n\n/** The sample house's input tier; the catalog and rule set are copied in from the defaults. */\nexport type SampleInput = Omit<Plan, "catalog" | "ruleSet">;\n\nexport const SAMPLE_INPUT: SampleInput = ${JSON.stringify(input, null, 2)};\n`,
);
const base64 = readFileSync(new URL("docs/example-floorplan.png", root)).toString("base64");
writeFileSync(
  new URL("packages/engine/src/sample-image.ts", root),
  `${header}/** docs/example-floorplan.png (JPEG data despite the extension), base64. */\nexport const FLOORPLAN_BASE64 =\n  "${base64}";\n`,
);
console.log(
  `spaces ${spaces.length}, wall faces ${faces.length}, openings ${openings.length}, attic areas ${atticAreas.length}, devices ${devices.length}, boxes ${boxes.length}, circuits ${circuits.length}, cables ${cables.length}, segments ${segments.length}`,
);
