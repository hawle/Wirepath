import { describe, expect, it } from "vitest";
import { groundLevel, levelsByElevation, type Plan } from "../src/index.ts";

const plan = {
  levels: [
    { id: "b", elevationMm: 2700 },
    { id: "a", elevationMm: 0 },
    { id: "c", elevationMm: 5400 },
  ],
} as unknown as Plan;

describe("Level order", () => {
  it("orders Levels from the lowest floor up without changing the plan", () => {
    expect(levelsByElevation(plan).map((l) => l.id)).toEqual(["a", "b", "c"]);
    expect(plan.levels.map((l) => l.id)).toEqual(["b", "a", "c"]);
  });
  it("names the lowest Level the ground Level", () => {
    expect(groundLevel(plan).id).toBe("a");
  });
});
