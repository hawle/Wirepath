import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { createMemoryFolder, openProject, sampleProjectFiles } from "../src/index.ts";

const dec = new TextDecoder();

async function sampleFolder() {
  const folder = createMemoryFolder();
  for (const file of sampleProjectFiles()) await folder.write(file.path, file.content);
  return folder;
}

describe("sample project, input tier", () => {
  it("opens through the public API, so it is shape- and reference-valid", async () => {
    const project = await openProject(await sampleFolder());
    expect(project.plan.name).toBe("Sample house");
  });

  it("is accepted by the committed JSON Schema", async () => {
    const schema = JSON.parse(readFileSync(new URL("../schema/plan.schema.json", import.meta.url), "utf8"));
    const folder = await sampleFolder();
    const plan = JSON.parse(dec.decode((await folder.read("plan.json"))!));
    const validate = new Ajv2020({ strict: false }).compile(schema);
    expect(validate(plan), JSON.stringify(validate.errors)).toBe(true);
  });

  it("saves unchanged to identical bytes, and ships the floor plan image next to plan.json", async () => {
    const folder = await sampleFolder();
    const before = await folder.read("plan.json");
    const project = await openProject(folder);
    await project.save();
    expect(await folder.read("plan.json")).toEqual(before);
    const image = await folder.read(project.plan.underlay!.file);
    expect(image!.length).toBeGreaterThan(30_000);
  });

  it("holds the prototype's house in millimetres", async () => {
    const { plan } = await openProject(await sampleFolder());
    const names = plan.spaces.map((s) => s.name);
    expect(names).toEqual([
      "Kitchen and dining", "Living", "Bedroom 3", "Bedroom 2", "Corridor", "Laundry", "Hallway", "Bathroom", "Bedroom 1",
      "Terrace", "Carport",
    ]);
    expect(plan.spaces.filter((s) => s.roomType === "outdoor").map((s) => s.name)).toEqual(["Terrace", "Carport"]);
    const kitchen = plan.spaces[0]!;
    expect(kitchen.roomType).toBe("kitchen");
    expect(kitchen.polygon).toEqual([{ x: 0, y: 0 }, { x: 3200, y: 0 }, { x: 3200, y: 5600 }, { x: 0, y: 5600 }]);

    const level = plan.levels[0]!;
    expect(level.ceilingHeightMm).toBe(2700);
    expect(level.atticCablePlaneMm).toBe(2950);
    expect(level.roof).toMatchObject({ kind: "gable", ridgeAxis: "x", ridgeOffsetMm: 4550 });

    const avoid = plan.atticAreas.filter((a) => a.kind === "avoid");
    expect(avoid).toHaveLength(1);
    expect(avoid[0]!.polygon).toEqual([{ x: 2000, y: 3700 }, { x: 13000, y: 3700 }, { x: 13000, y: 4400 }, { x: 2000, y: 4400 }]);
    expect(plan.atticAreas.filter((a) => a.kind === "trunk")).toHaveLength(2);
    expect(plan.atticAreas.filter((a) => a.kind === "keep-out")).toHaveLength(2);
  });

  it("holds the prototype's devices by type", async () => {
    const { plan } = await openProject(await sampleFolder());
    const count: Record<string, number> = {};
    for (const d of plan.devices) count[d.type] = (count[d.type] ?? 0) + 1;
    expect(count).toEqual({
      "light-ceiling": 11, "light-wall": 2, socket: 19, switch: 8,
      cooktop: 1, oven: 1, dishwasher: 1, "washing-machine": 1,
    });
    const cooktop = plan.devices.find((d) => d.type === "cooktop")!;
    expect(cooktop.position).toEqual({ x: 80, y: 2300, z: 800 });
  });

  it("calibrates the floor plan so the underlay lines up with the prototype's coordinates", async () => {
    const { plan } = await openProject(await sampleFolder());
    expect(plan.underlay!.calibration.realLengthMm).toBe(14700);
  });
});
