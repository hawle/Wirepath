import { describe, expect, it } from "vitest";
import { createMemoryFolder, createProject, openProject } from "../src/index.ts";

const text = async (folder: ReturnType<typeof createMemoryFolder>, path: string) => {
  const bytes = await folder.read(path);
  return bytes === undefined ? undefined : new TextDecoder().decode(bytes);
};

const groundFloor = {
  name: "Ground floor",
  elevationMm: 0,
  ceilingHeightMm: 2700,
  roof: { kind: "gable", pitchDegrees: 30, ridgeAxis: "x", ridgeOffsetMm: 4550 },
} as const;

describe("project API", () => {
  it("saves an opened project unchanged as byte-identical files", async () => {
    const folder = createMemoryFolder();
    const created = await createProject(folder, { name: "Test house" });
    created.addLevel(groundFloor);
    await created.save();
    const before = await text(folder, "plan.json");

    const project = await openProject(folder);
    await project.save();

    expect(await text(folder, "plan.json")).toBe(before);
    expect(before!.endsWith("}\n")).toBe(true);
  });

  it("writes stable, readable JSON with schemaVersion first and arrays sorted by ID", async () => {
    const folder = createMemoryFolder();
    const project = await createProject(folder, { name: "Test house" });
    for (let i = 0; i < 10; i++) project.addLevel({ ...groundFloor, elevationMm: i * 2800 });
    await project.save();

    const json = JSON.parse((await text(folder, "plan.json"))!);
    expect(Object.keys(json)[0]).toBe("schemaVersion");
    expect(json.schemaVersion).toBe(1);
    expect(json.levels.map((l: { id: string }) => l.id)).toEqual([
      "level-1",
      "level-2",
      "level-3",
      "level-4",
      "level-5",
      "level-6",
      "level-7",
      "level-8",
      "level-9",
      "level-10",
    ]);
    expect((await text(folder, "plan.json"))!).toContain('\n  "levels": [\n    {\n      "id": "level-1"');
  });

  it("never reuses a deleted Level ID, and the counter survives save and open", async () => {
    const folder = createMemoryFolder();
    const project = await createProject(folder, { name: "Test house" });
    const first = project.addLevel(groundFloor);
    const second = project.addLevel({ ...groundFloor, name: "Upper", elevationMm: 2800 });
    expect([first, second]).toEqual(["level-1", "level-2"]);

    project.removeLevel(second);
    expect(project.addLevel(groundFloor)).toBe("level-3");
    project.removeLevel("level-3");
    await project.save();

    const reopened = await openProject(folder);
    expect(reopened.plan.levels.map((l) => l.id)).toEqual(["level-1"]);
    expect(reopened.addLevel(groundFloor)).toBe("level-4");
  });

  it("refuses to open a folder without plan.json", async () => {
    await expect(openProject(createMemoryFolder())).rejects.toThrow(/plan\.json/);
  });
});
