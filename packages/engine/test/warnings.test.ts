import { describe, expect, it } from "vitest";
import {
  createMemoryFolder,
  createProject,
  createProjectFromSample,
  derive,
  type Plan,
} from "../src/index.ts";

describe("Warning: no main board", () => {
  it("is raised as an info note when the Plan has no main board, and clears when there is one", async () => {
    const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;
    const warning = derive(empty).warnings.find((w) => w.ruleId === "no-main-board");
    expect(warning).toMatchObject({ severity: "info", objectIds: [] });
    expect(warning?.message).toBe("No main board");

    const sample = (await createProjectFromSample(createMemoryFolder())).plan;
    expect(derive(sample).warnings.map((w) => w.ruleId)).not.toContain("no-main-board");
  });

  it("is raised again when the only main board is removed", async () => {
    const sample = (await createProjectFromSample(createMemoryFolder())).plan;
    const boardIds = new Set(sample.catalog.deviceTypes.filter((d) => d.kind === "board").map((d) => d.id));
    const without: Plan = { ...sample, devices: sample.devices.filter((d) => !boardIds.has(d.type)) };
    expect(derive(without).warnings.map((w) => w.ruleId)).toContain("no-main-board");
  });
});
