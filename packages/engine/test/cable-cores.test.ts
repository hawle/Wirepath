import { readdirSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { defaultCatalog } from "../src/defaults.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import {
  applyEdit,
  cableCores,
  createMemoryFolder,
  createProject,
  derive,
  withTopology,
  type Plan,
} from "../src/index.ts";
import { deepFreeze, planErrors } from "./helpers.ts";

/**
 * A frozen plan with one Level (level-1, ceiling 2700) and three rooms of type "other" in a row,
 * 200 mm partitions between them, inside a 300 mm exterior Wall, and the main board (device-1) on
 * the Hall's left wall at (0, 1500):
 * - space-2 "Hall", x 0..3000. Faces wall-face-1 top (0,0)→(3000,0), 2 right, 3 bottom, 4 left.
 * - space-3 "Mid", x 3200..6200. Faces wall-face-5 top (3200,0)→(6200,0), 6, 7, 8.
 * - space-4 "Landing", x 6400..9400. Faces wall-face-9 top (6400,0)→(9400,0), 10, 11, 12.
 * All rooms are y 0..3000, so the Feeder goes to the Hall's box, then Hub links to Mid and Landing.
 */
let base: Plan;
beforeAll(async () => {
  const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  const rect = (x0: number, x1: number, y0: number, y1: number) => [
    { a: { x: x0, y: y0 }, b: { x: x1, y: y0 } },
    { a: { x: x1, y: y0 }, b: { x: x1, y: y1 } },
    { a: { x: x1, y: y1 }, b: { x: x0, y: y1 } },
    { a: { x: x0, y: y1 }, b: { x: x0, y: y0 } },
  ];
  let plan = applyEdit(empty, {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
  });
  plan = applyEdit(plan, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [
      ...rect(0, 3000, 0, 3000),
      ...rect(3200, 6200, 0, 3000),
      ...rect(6400, 9400, 0, 3000),
      ...rect(-300, 9700, -300, 3300),
    ],
  });
  for (const [x, name] of [
    [1500, "Hall"],
    [4700, "Mid"],
    [7900, "Landing"],
  ] as const)
    plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: { x, y: 1500 }, name });
  plan = wall(plan, "wall-face-4", 1500, "board");
  base = deepFreeze(plan);
});

const HALL = "space-2";
const MID = "space-3";
const LANDING = "space-4";
const BOARD = "device-1";
const box = (space: string, crossSection = 1.5) => `box:${space}:room-junction:${crossSection}`;

function wall(plan: Plan, wallFaceId: string, offsetMm: number, deviceType = "socket", gangs?: number): Plan {
  const next = applyEdit(plan, { type: "addDevice", deviceType, mount: "wall", wallFaceId, offsetMm });
  if (gangs === undefined) return next;
  const deviceId = next.devices.at(-1)!.id;
  return applyEdit(next, { type: "updateDevice", deviceId, changes: { overrides: { gangs } } });
}
const light = (plan: Plan, x: number, y = 1500) =>
  applyEdit(plan, {
    type: "addDevice",
    deviceType: "light-ceiling",
    mount: "ceiling",
    levelId: "level-1",
    position: { x, y },
  });
const link = (plan: Plan, deviceId: string, gang: number, lightIds: string[]) =>
  applyEdit(plan, { type: "setSwitchLink", deviceId, gang, lightIds });
const relay = (plan: Plan) =>
  plan.switchedOutputs.reduce(
    (p, o) => applyEdit(p, { type: "setSwitchedOutputMode", outputId: o.id, mode: "impulse-relay" }),
    plan,
  );

const cablesFrom = (plan: Plan, kind: string, from: string, to: string) =>
  plan.cables.filter((c) => c.kind === kind && c.from === from && c.to === to);
/** The one cable with these ends. */
function cable(plan: Plan, kind: string, from: string, to: string) {
  const [c, ...more] = cablesFrom(plan, kind, from, to);
  if (c === undefined || more.length > 0) throw new Error(`no single ${kind} ${from} → ${to}`);
  return c;
}
/** A cable's roles in core order, e.g. "L N PE Ls", and its type. */
const coresOf = (plan: Plan, kind: string, from: string, to: string) => {
  const c = cable(plan, kind, from, to);
  const cores = cableCores(plan).get(c.id)!;
  return { roles: cores.cores.map((x) => x.role).join(" "), type: c.type, spare: cores.spareCores };
};
const warnings = (plan: Plan, ruleId: string) => derive(plan).warnings.filter((w) => w.ruleId === ruleId);

describe("Roles per cable kind", () => {
  it("gives socket chain hops L, N, PE in 3×2.5 and light chain hops Ls, N, PE in 3×1.5", () => {
    let plan = wall(base, "wall-face-1", 1000); // device-2
    plan = wall(plan, "wall-face-1", 2000); // device-3
    plan = light(plan, 1500); // device-4
    const hops = plan.cables.filter((c) => c.kind === "chain-hop");
    const sockets = hops.filter((c) => c.type === "nym-j-3x2.5");
    expect(sockets).toHaveLength(2);
    for (const c of sockets)
      expect(
        cableCores(plan)
          .get(c.id)!
          .cores.map((x) => x.role),
      ).toEqual(["L", "N", "PE"]);
    expect(coresOf(plan, "chain-hop", box(HALL), "device-4")).toEqual({
      roles: "N PE Ls",
      type: "nym-j-3x1.5",
      spare: 0,
    });
    expect(coresOf(plan, "feeder", BOARD, box(HALL, 2.5)).roles).toBe("L N PE");
  });

  it("gives a one-way switch L, N, PE, Ls: 5×1.5 with a Spare core, as there is no 4-core", () => {
    let plan = light(base, 1500); // device-2
    plan = wall(plan, "wall-face-1", 500, "switch"); // device-3
    expect(coresOf(plan, "switch-cable", box(HALL), "device-3")).toEqual({
      roles: "L N PE Ls",
      type: "nym-j-5x1.5",
      spare: 1,
    });
    // Without neutral at the switch: L, PE, Ls.
    const noN = applyEdit(plan, { type: "setPreferences", preferences: { neutralAtSwitch: false } });
    expect(coresOf(noN, "switch-cable", box(HALL), "device-3")).toEqual({
      roles: "L PE Ls",
      type: "nym-j-3x1.5",
      spare: 0,
    });
  });

  it("gives a 2-gang switch an Ls per linked gang", () => {
    let plan = light(base, 1000); // device-2
    plan = light(plan, 2000); // device-3
    plan = wall(plan, "wall-face-1", 500, "switch", 2); // device-4
    plan = link(plan, "device-4", 2, ["device-3"]);
    expect(coresOf(plan, "switch-cable", box(HALL), "device-4")).toMatchObject({
      roles: "L N PE Ls Ls",
      type: "nym-j-5x1.5",
    });
  });

  it("gives two-way switches a common, 2 Travelers, PE and N, and an intermediate one 4 Travelers", () => {
    let plan = light(base, 1500); // device-2
    plan = wall(plan, "wall-face-1", 500, "switch"); // device-3
    plan = wall(plan, "wall-face-3", 500, "switch"); // device-4
    // Two switches in one room: two-way.
    expect(coresOf(plan, "switch-cable", box(HALL), "device-3")).toMatchObject({
      roles: "L N PE traveler traveler",
      type: "nym-j-5x1.5",
    });
    expect(coresOf(plan, "switch-cable", box(HALL), "device-4")).toMatchObject({
      roles: "N PE Ls traveler traveler",
      type: "nym-j-5x1.5",
    });
    plan = wall(plan, "wall-face-4", 2500, "switch"); // device-5: between them, intermediate
    const middle = coresOf(plan, "switch-cable", box(HALL), "device-4");
    expect(middle).toMatchObject({ roles: "N PE traveler traveler traveler traveler", type: "nym-j-7x1.5" });
    const travelers = cableCores(plan)
      .get(cable(plan, "switch-cable", box(HALL), "device-4").id)!
      .cores.flatMap((c) => c.traveler ?? []);
    expect(travelers).toEqual([1, 2, 3, 4]);
  });

  it("gives an Impulse relay's pushbutton L, N, PE, Lp", () => {
    let plan = light(base, 1500); // device-2
    plan = wall(plan, "wall-face-1", 500, "switch"); // device-3
    plan = relay(plan);
    expect(coresOf(plan, "switch-cable", box(HALL), "device-3")).toMatchObject({
      roles: "L N PE Lp",
      type: "nym-j-5x1.5",
    });
  });

  it("gives a 3-phase device L1, L2, L3, N, PE in 5×2.5", () => {
    const plan = wall(base, "wall-face-1", 1000, "cooktop"); // device-2: direct
    expect(coresOf(plan, "direct", BOARD, "device-2")).toEqual({
      roles: "L1 L2 L3 N PE",
      type: "nym-j-5x2.5",
      spare: 0,
    });
  });
});

describe("Riding cores", () => {
  it("runs a Switched line along the Hub links from the switch's box to the light's: 5×1.5", () => {
    let plan = wall(base, "wall-face-1", 500, "switch"); // device-2 in the Hall
    plan = light(plan, 4700); // device-3 in Mid
    plan = light(plan, 7900); // device-4 on the Landing
    plan = link(plan, "device-2", 1, ["device-4"]);
    expect(coresOf(plan, "feeder", BOARD, box(HALL)).roles).toBe("L N PE");
    expect(coresOf(plan, "hub-link", box(HALL), box(MID))).toMatchObject({
      roles: "L N PE Ls",
      type: "nym-j-5x1.5",
    });
    expect(coresOf(plan, "hub-link", box(MID), box(LANDING))).toMatchObject({
      roles: "L N PE Ls",
      type: "nym-j-5x1.5",
    });
    expect(coresOf(plan, "switch-cable", box(HALL), "device-2").roles).toBe("L N PE Ls");
  });

  it("meets two-way Travelers in the lights' box", () => {
    let plan = wall(base, "wall-face-1", 500, "switch"); // device-2 in the Hall
    plan = light(plan, 4700); // device-3 in Mid
    plan = wall(plan, "wall-face-9", 2500, "switch"); // device-4 on the Landing
    plan = link(plan, "device-2", 1, ["device-3"]);
    plan = link(plan, "device-4", 1, ["device-3"]);
    expect(plan.switchedOutputs).toHaveLength(1);
    // The Hall switch takes the L; its Travelers ride to Mid. The Landing switch's Travelers and
    // its common (the Ls) ride back to Mid.
    expect(coresOf(plan, "hub-link", box(HALL), box(MID))).toMatchObject({
      roles: "L N PE traveler traveler",
      type: "nym-j-5x1.5",
    });
    expect(coresOf(plan, "hub-link", box(MID), box(LANDING))).toMatchObject({
      roles: "L N PE Ls traveler traveler",
      type: "nym-j-7x1.5",
    });
    const numbers = (from: string, to: string) =>
      cableCores(plan)
        .get(cable(plan, "hub-link", from, to).id)!
        .cores.flatMap((c) => (c.role === "traveler" ? [`${c.outputId}:${c.traveler}`] : []));
    expect(numbers(box(HALL), box(MID))).toEqual(numbers(box(MID), box(LANDING)));
  });

  it("keeps the Travelers of two switches on one box in that box; only the Ls rides", () => {
    let plan = wall(base, "wall-face-1", 500, "switch"); // device-2 in the Hall
    plan = wall(plan, "wall-face-3", 500, "switch"); // device-3 in the Hall
    plan = light(plan, 7900); // device-4 on the Landing
    plan = link(plan, "device-2", 1, ["device-4"]);
    plan = link(plan, "device-3", 1, ["device-4"]);
    expect(coresOf(plan, "hub-link", box(HALL), box(LANDING))).toMatchObject({
      roles: "L N PE Ls",
      type: "nym-j-5x1.5",
    });
    expect(coresOf(plan, "switch-cable", box(HALL), "device-3").roles).toBe("N PE Ls traveler traveler");
  });

  it("gives the two-way switch in the lights' box the Ls, so no Ls rides", () => {
    let plan = light(base, 1500); // device-2 in the Hall
    plan = wall(plan, "wall-face-1", 500, "switch"); // device-3 in the Hall
    plan = light(plan, 4700); // device-4 in Mid
    plan = wall(plan, "wall-face-5", 500, "switch"); // device-5 in Mid
    plan = link(plan, "device-5", 1, ["device-2"]);
    expect(coresOf(plan, "switch-cable", box(HALL), "device-3").roles).toBe("N PE Ls traveler traveler");
    expect(coresOf(plan, "hub-link", box(HALL), box(MID)).roles).toBe("L N PE traveler traveler");
  });

  it("carries an Impulse relay's Ls and Lp on the Feeder and Hub links from the board", () => {
    let plan = light(base, 4700); // device-2 in Mid
    plan = wall(plan, "wall-face-9", 2500, "switch"); // device-3 on the Landing
    plan = link(plan, "device-3", 1, ["device-2"]);
    plan = relay(plan);
    expect(coresOf(plan, "feeder", BOARD, box(MID)).roles).toBe("L N PE Ls Lp");
    expect(coresOf(plan, "hub-link", box(MID), box(LANDING)).roles).toBe("L N PE Lp");
    expect(coresOf(plan, "switch-cable", box(LANDING), "device-3").roles).toBe("L N PE Lp");
    expect(coresOf(plan, "chain-hop", box(MID), "device-2").roles).toBe("N PE Ls");
  });
});

describe("Overflow", () => {
  /** Four Impulse relays: a 4-gang pushbutton and four lights on the Landing, and a Hall light. */
  const fourRelays = () => {
    let plan = light(base, 1500); // device-2 in the Hall
    for (const x of [7000, 7600, 8200, 8800]) plan = light(plan, x); // device-3 … device-6
    plan = wall(plan, "wall-face-9", 1500, "switch", 4); // device-7
    for (let gang = 1; gang <= 4; gang++) plan = link(plan, "device-7", gang, [`device-${gang + 2}`]);
    return relay(plan);
  };

  it("splits 11 roles at 1.5 mm² into 7×1.5 (L, N, PE, 4 Ls) and 5×1.5 (PE, 4 Lp)", () => {
    const plan = fourRelays();
    const hubs = cablesFrom(plan, "hub-link", box(HALL), box(LANDING));
    expect(hubs.map((c) => c.type)).toEqual(["nym-j-7x1.5", "nym-j-5x1.5"]);
    expect(hubs.map((c) => c.id.at(-1))).toEqual(["1", "2"]);
    expect(
      hubs.map((c) =>
        cableCores(plan)
          .get(c.id)!
          .cores.map((x) => x.role)
          .join(" "),
      ),
    ).toEqual(["L N PE Ls Ls Ls Ls", "PE Lp Lp Lp Lp"]);
    expect(cablesFrom(plan, "feeder", BOARD, box(HALL)).map((c) => c.type)).toEqual([
      "nym-j-7x1.5",
      "nym-j-5x1.5",
    ]);
  });

  it("raises Cable core overflow, naming each cable kind", () => {
    const plan = fourRelays();
    expect(warnings(plan, "cable-core-overflow").map((w) => [w.params?.kind, w.message])).toEqual([
      ["feeder", "Cable core overflow: the Feeder needs 11 cores, laid as 2 parallel cables"],
      ["hub-link", "Cable core overflow: the Hub link needs 11 cores, laid as 2 parallel cables"],
    ]);
    // Back under the limit, the parallel cables and the Warning go.
    let fewer = applyEdit(plan, { type: "setSwitchLink", deviceId: "device-7", gang: 4, lightIds: [] });
    fewer = applyEdit(fewer, { type: "setSwitchLink", deviceId: "device-7", gang: 3, lightIds: [] });
    expect(cablesFrom(fewer, "feeder", BOARD, box(HALL))).toHaveLength(1);
    expect(warnings(fewer, "cable-core-overflow")).toEqual([]);
  });
});

describe("A type by hand", () => {
  it("keeps a bigger type the user picks, Locked, with its Spare cores", () => {
    let plan = light(base, 1500); // device-2
    const hop = cable(plan, "chain-hop", box(HALL), "device-2");
    expect(cableCores(plan).get(hop.id)).toMatchObject({
      proposedTypeId: "nym-j-3x1.5",
      fittingTypeIds: ["nym-j-3x1.5", "nym-j-5x1.5", "nym-j-7x1.5"],
    });
    plan = applyEdit(plan, { type: "setCableType", cableId: hop.id, typeId: "nym-j-5x1.5" });
    expect(cable(plan, "chain-hop", box(HALL), "device-2")).toMatchObject({
      type: "nym-j-5x1.5",
      locked: true,
    });
    expect(cableCores(plan).get(hop.id)!.spareCores).toBe(2);
    plan = light(plan, 4700); // another edit re-proposes the wiring
    expect(cable(plan, "chain-hop", box(HALL), "device-2")).toMatchObject({
      type: "nym-j-5x1.5",
      locked: true,
    });
    plan = applyEdit(plan, { type: "unlockCable", cableId: hop.id });
    expect(cable(plan, "chain-hop", box(HALL), "device-2")).toMatchObject({
      type: "nym-j-3x1.5",
      locked: false,
    });
  });

  it("keeps a type with too few cores and raises Cable has too few cores", () => {
    let plan = light(base, 1500); // device-2
    plan = wall(plan, "wall-face-1", 500, "switch"); // device-3
    const sw = cable(plan, "switch-cable", box(HALL), "device-3");
    plan = applyEdit(plan, { type: "setCableType", cableId: sw.id, typeId: "nym-j-3x1.5" });
    expect(cable(plan, "switch-cable", box(HALL), "device-3").type).toBe("nym-j-3x1.5");
    expect(warnings(plan, "cable-too-few-cores")).toEqual([
      expect.objectContaining({ objectIds: [sw.id], params: { cores: 4, typeCores: 3 } }),
    ]);
    expect(() => applyEdit(plan, { type: "setCableType", cableId: sw.id, typeId: "nym-j-9x9" })).toThrow(
      /no cable type/,
    );
  });
});

describe("Switch on two Circuits", () => {
  it("carries an L from each Circuit and raises its Warning", () => {
    let plan = applyEdit(base, {
      type: "setRoomTypeAndName",
      spaceId: LANDING,
      roomType: "bedroom",
      name: "Bedroom",
    });
    plan = light(plan, 1500); // device-2 in the Hall
    plan = light(plan, 7900); // device-3 in the Bedroom: another lights group
    plan = wall(plan, "wall-face-1", 500, "switch", 2); // device-4 in the Hall
    plan = link(plan, "device-4", 2, ["device-3"]);
    const circuits = [
      plan.circuits.find((c) => c.deviceIds.includes("device-2"))!.id,
      plan.circuits.find((c) => c.deviceIds.includes("device-3"))!.id,
    ];
    expect(circuits[0]).not.toBe(circuits[1]);
    const sw = cable(plan, "switch-cable", box(HALL), "device-4");
    const ls = cableCores(plan)
      .get(sw.id)!
      .cores.filter((c) => c.role === "L")
      .map((c) => c.circuitId);
    expect(ls).toEqual(circuits);
    expect(warnings(plan, "switch-on-two-circuits")).toEqual([
      expect.objectContaining({ objectIds: ["device-4", ...circuits] }),
    ]);
  });

  it("warns for the far switch of a two-way pair whose other gang lights another Circuit", () => {
    let plan = applyEdit(base, {
      type: "setRoomTypeAndName",
      spaceId: LANDING,
      roomType: "bedroom",
      name: "Bedroom",
    });
    plan = light(plan, 1500); // device-2 in the Hall
    plan = light(plan, 7900); // device-3 in the Bedroom
    plan = wall(plan, "wall-face-1", 500, "switch"); // device-4 in the Hall
    plan = wall(plan, "wall-face-3", 500, "switch", 2); // device-5 in the Hall: two-way with device-4
    plan = link(plan, "device-5", 2, ["device-3"]);
    const sw = cable(plan, "switch-cable", box(HALL), "device-5");
    // The Ls common of the Hall's lights, and an L for the Bedroom's.
    expect(
      cableCores(plan)
        .get(sw.id)!
        .cores.filter((c) => c.role === "L"),
    ).toHaveLength(1);
    expect(warnings(plan, "switch-on-two-circuits").map((w) => w.objectIds[0])).toEqual(["device-5"]);
  });
});

describe("Determinism", () => {
  it("gives the same cables and roles twice and from shuffled input", () => {
    let plan = wall(base, "wall-face-1", 500, "switch"); // device-2
    plan = light(plan, 4700); // device-3
    plan = wall(plan, "wall-face-9", 2500, "switch"); // device-4
    plan = wall(plan, "wall-face-5", 1000); // device-5
    plan = link(plan, "device-2", 1, ["device-3"]);
    plan = link(plan, "device-4", 1, ["device-3"]);
    const shuffled: Plan = {
      ...plan,
      devices: [...plan.devices].reverse(),
      circuits: [...plan.circuits].reverse(),
      switchedOutputs: [...plan.switchedOutputs].reverse(),
      cables: [...plan.cables].reverse(),
    };
    const summary = (p: Plan) =>
      [...p.cables]
        .sort((a, b) => (a.id < b.id ? -1 : 1))
        .map(
          (c) =>
            `${c.id} ${c.type} ${cableCores(p)
              .get(c.id)!
              .cores.map((x) => keyOf(x))
              .join(",")}`,
        );
    expect(summary(withTopology(plan))).toEqual(summary(plan));
    expect(summary(withTopology(shuffled))).toEqual(summary(plan));
  });

  it("gives the same roles, types and overflow Warning whatever order the Plan lists cables and types in", () => {
    const fp03 = parseAnyPlan(
      JSON.parse(readFileSync(new URL("./fixtures/m5/fp03-plan.json", import.meta.url), "utf8")),
    ).plan;
    // Two 7-core 1.5 mm² types: the tie goes to the lower id, not the catalog's order.
    const twin = { ...fp03.catalog.cableTypes.find((t) => t.cores === 7 && t.crossSectionMm2 === 1.5)! };
    const plan: Plan = {
      ...fp03,
      catalog: { ...fp03.catalog, cableTypes: [...fp03.catalog.cableTypes, { ...twin, id: `${twin.id}-b` }] },
    };
    const shuffled: Plan = {
      ...plan,
      cables: [...plan.cables].reverse(),
      catalog: { ...plan.catalog, cableTypes: [...plan.catalog.cableTypes].reverse() },
    };
    const sorted = (p: Plan) => [...cableCores(p)].sort(([a], [b]) => (a < b ? -1 : 1));
    expect(sorted(shuffled)).toEqual(sorted(plan));
    const overflow = (p: Plan) => warnings(p, "cable-core-overflow");
    expect(overflow(plan).length).toBeGreaterThan(0);
    expect(overflow(shuffled)).toEqual(overflow(plan));
  });
});

describe("the committed plan files", () => {
  const dirs = ["./fixtures/", "./fixtures/m4/", "./fixtures/m5/", "../../app/e2e/fixtures/houses/"];
  const files = dirs.flatMap((dir) =>
    readdirSync(new URL(dir, import.meta.url))
      // plan-v7.json is the plan from a newer Wirepath, refused on purpose.
      .filter((f) => f.endsWith(".json") && f !== "plan-v7.json")
      .map((f) => new URL(dir + f, import.meta.url)),
  );
  const known = new Set(defaultCatalog().cableTypes.map((t) => t.id));

  it.each(files.map((url) => [url.pathname.split("/test/").pop() ?? url.pathname, url]))(
    "%s loads, with the default cable types and every cable on one of them",
    (_name, url) => {
      const { plan, upgraded } = parseAnyPlan(JSON.parse(readFileSync(url, "utf8")));
      const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
      expect([...plan.catalog.cableTypes].sort(byId)).toEqual(defaultCatalog().cableTypes.sort(byId));
      for (const cable of plan.cables) expect(known.has(cable.type), cable.type).toBe(true);
      // A current file's saved cable types hold their cores (an older file's saved cables are an
      // old topology, proposed again on the first edit).
      if (!upgraded) for (const c of cableCores(plan).values()) expect(c.missingCores, c.cableId).toBe(0);
    },
  );
});

describe("a plan with a stale cable type", () => {
  const sample = () =>
    JSON.parse(readFileSync(new URL("./fixtures/m5/sample-plan.json", import.meta.url), "utf8"));
  const open = (json: unknown) => planErrors(Promise.resolve().then(() => parseAnyPlan(json)));

  it("is refused as invalid, naming the fields, when saved before cable kinds (no crash)", async () => {
    const json = sample();
    for (const t of json.catalog.cableTypes) delete t.kind;
    expect(await open(json)).toContain(
      'catalog.cableTypes[0].kind: Invalid option: expected one of "sheathed"|"single-core"',
    );
  });

  it("is refused as invalid when a cable names a type its catalog does not have", async () => {
    const json = sample();
    json.cables[0].type = "nym-j-4x1.5";
    expect(await open(json)).toContain("cables[0].type: nym-j-4x1.5 does not exist");
  });

  it("keeps a locked cable on a type the default catalog dropped, when the plan's catalog has it", () => {
    const json = sample();
    json.catalog.cableTypes.push({
      id: "nym-j-4x1.5",
      name: "4×1.5",
      cores: 4,
      crossSectionMm2: 1.5,
      outerDiameterMm: 9.2,
      kind: "sheathed",
      soldLengthM: 100,
    });
    const cable = json.cables.find((c: { kind: string }) => c.kind === "feeder");
    Object.assign(cable, { type: "nym-j-4x1.5", locked: true });
    const { plan } = parseAnyPlan(json);
    const cores = cableCores(withTopology(plan)).get(cable.id)!;
    expect(cores.typeId).toBe("nym-j-4x1.5");
    expect(cores.spareCores + cores.cores.length - cores.missingCores).toBe(4);
  });
});

const keyOf = (c: { role: string; circuitId: string; outputId?: string; traveler?: number }) =>
  `${c.role}:${c.circuitId}:${c.outputId ?? ""}:${c.traveler ?? ""}`;
