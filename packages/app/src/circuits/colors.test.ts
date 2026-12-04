import { createMemoryFolder, createProjectFromSample, type Plan } from "@wirepath/engine";
import { beforeAll, describe, expect, it } from "vitest";
import { CIRCUIT_COLORS, circuitColors } from "./colors.ts";

let plan: Plan;
beforeAll(async () => {
  plan = (await createProjectFromSample(createMemoryFolder())).plan;
});

describe("Circuit colours", () => {
  it("gives the Circuits the palette in board order, round the palette", () => {
    const byLabel = Object.fromEntries(plan.circuits.map((c) => [c.label, circuitColors(plan).get(c.id)]));
    expect(byLabel.L1).toBe("#e5484d");
    expect(byLabel.L2).toBe("#3e63dd");
    expect(byLabel.S1).toBe("#12a594"); // the sixth Circuit
    expect(byLabel.D1).toBe("#e5484d"); // the eleventh, round the palette
    expect(new Set(CIRCUIT_COLORS).size).toBe(CIRCUIT_COLORS.length);
  });
});
