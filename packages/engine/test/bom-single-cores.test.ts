import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyEdit, bom, type Plan } from "../src/index.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * The BOM's Single cores rows (PRD #256 story 17; spec "Bill of materials" → 1): a Single cores
 * type gets a row per Cross-section and colour ("MCu 1.5 blue 42 m"), metres = piece length × the
 * wires of that colour; each piece lists its Conductors with their colours.
 */

const sample: Plan = deepFreeze(
  parseAnyPlan(JSON.parse(readFileSync(new URL("./fixtures/m5/sample-plan.json", import.meta.url), "utf8")))
    .plan,
);

const FEEDER = "cable:circuit-1:feeder:device-1:box%3Aspace-2%3Aroom-junction%3A1.5:1"; // L N PE
const SWITCH = "cable:circuit-1:switch-cable:box%3Aspace-2%3Aroom-junction%3A1.5:device-3:1"; // L N PE Ls
const TRAVELERS = "cable:circuit-3:switch-cable:box%3Aspace-8%3Aroom-junction%3A1.5:device-7:1"; // L N PE t t

/** The plan with these cables laid as Single cores. */
const single = (...cableIds: string[]): Plan =>
  cableIds.reduce((plan, cableId) => applyEdit(plan, { type: "setSingleCores", cableId, on: true }), sample);
const pieceOf = (plan: Plan, cableId: string) => bom(plan).cable.pieces.find((p) => p.cableId === cableId)!;
const rows = (plan: Plan) => bom(plan).cable.types.filter((t) => t.kind === "single-core");
const wholeMetres = (mm: number) => Math.ceil(mm / 1000 - 1e-9);

describe("BOM: Single cores", () => {
  it("has one row per Cross-section and colour, named like MCu 1.5 blue", () => {
    expect(rows(single(FEEDER, SWITCH)).map((t) => t.name)).toEqual([
      "MCu 1.5 brown",
      "MCu 1.5 blue",
      "MCu 1.5 green-yellow",
      "MCu 1.5 black",
    ]);
  });

  it("lists the Single cores rows after the Sheathed ones", () => {
    const kinds = bom(single(FEEDER)).cable.types.map((t) => t.kind);
    expect(kinds).toEqual([...kinds].sort((a, b) => Number(a !== "sheathed") - Number(b !== "sheathed")));
  });

  it("counts a wire of each colour for every piece", () => {
    const plan = single(FEEDER, SWITCH);
    const feeder = pieceOf(plan, FEEDER);
    const sw = pieceOf(plan, SWITCH);
    const blue = rows(plan).find((t) => t.name === "MCu 1.5 blue")!;
    expect(blue.metres).toBe(wholeMetres(feeder.lengthMm + sw.lengthMm));
    expect(blue.colour).toBe("blue");
    const black = rows(plan).find((t) => t.name === "MCu 1.5 black")!;
    expect(black.metres).toBe(wholeMetres(sw.lengthMm));
    expect(black.pieces.map((p) => p.cableId)).toEqual([SWITCH]);
  });

  it("counts two wires of one colour in a piece twice (both Travelers are grey)", () => {
    const plan = single(TRAVELERS);
    const grey = rows(plan).find((t) => t.name === "MCu 1.5 grey")!;
    expect(grey.metres).toBe(wholeMetres(2 * pieceOf(plan, TRAVELERS).lengthMm));
  });

  it("buys each colour as its own ring hint", () => {
    const plan = single(FEEDER);
    for (const row of rows(plan)) expect(row.rings * row.soldLengthM + row.cutM).toBe(row.metres);
  });

  it("each piece lists its Conductors with their colours", () => {
    expect(pieceOf(single(SWITCH), SWITCH).conductors.map((c) => `${c.role} ${c.colour}`)).toEqual([
      "L brown",
      "N blue",
      "PE green-yellow",
      "Ls black",
    ]);
    expect(pieceOf(sample, FEEDER).conductors.map((c) => c.colour)).toEqual([
      "brown",
      "blue",
      "green-yellow",
    ]);
  });

  it("takes the cables on Single cores out of the Sheathed rows and leaves the rest as they were", () => {
    const before = bom(sample).cable.types.find((t) => t.typeId === "nym-j-3x1.5")!;
    const after = bom(single(FEEDER)).cable.types.find((t) => t.typeId === "nym-j-3x1.5")!;
    expect(after.pieces).toHaveLength(before.pieces.length - 1);
    expect(bom(sample).cable.types.some((t) => t.kind === "single-core")).toBe(false);
  });

  it("is the same from shuffled input", () => {
    const plan = single(FEEDER, SWITCH, TRAVELERS);
    const shuffled: Plan = {
      ...plan,
      cables: [...plan.cables].reverse(),
      routes: [...plan.routes].reverse(),
      routeLegs: [...plan.routeLegs].reverse(),
      catalog: { ...plan.catalog, cableTypes: [...plan.catalog.cableTypes].reverse() },
    };
    expect(bom(shuffled)).toEqual(bom(plan));
  });
});
