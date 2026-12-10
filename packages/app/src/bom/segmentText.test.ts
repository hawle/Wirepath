import { fitConduit, Plan, type Segment } from "@wirepath/engine";
import { describe, expect, it } from "vitest";
import sampleM5 from "../../../engine/test/fixtures/m5/sample-plan.json?raw";
import { calcText } from "./segmentText.ts";

/* A Segment row's calculation when its cables need more than one Conduit (#265). */

const plan = Plan.parse(JSON.parse(sampleM5));

describe("calcText", () => {
  it("over the largest size, reads the fullest Conduit's share so the numbers add up", () => {
    const threeByTwoFive = plan.catalog.cableTypes.find(
      (c) => c.kind !== "single-core" && c.cores === 3 && c.crossSectionMm2 === 2.5,
    )!;
    const medium = plan.catalog.conduitTypes.filter((c) => c.duty === "medium");
    const fit = fitConduit(Array(10).fill(threeByTwoFive.outerDiameterMm), medium, {
      one: 53,
      two: 31,
      threePlus: 40,
    })!;
    const segment = {
      kind: "attic",
      lengthMm: 4000,
      cables: [{ typeId: threeByTwoFive.id, cables: 10, wires: 10 }],
      duty: "medium",
      conduit: fit,
    } as unknown as Segment;
    expect(calcText(plan, segment)).toBe(
      "Attic run · 4.0 m · 10 × 3×2.5 · 2 × Ø 40 MÜ I (inner Ø 35.4), the fullest holds 369 mm²: 38 % of 984 mm² (limit 40 %)",
    );
  });
});
