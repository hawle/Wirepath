import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyEdit, cableCores, conductors, type Conductor, type Plan } from "../src/index.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * Conductors (PRD #256 stories 7, 10, 17, 18; spec "Cable types and cores" → Colours): one per
 * core, Spare cores included, coloured by HD 308 for Sheathed cable and by role for Single cores.
 * Expected colours are the spec's literals, not recomputed.
 */

const load = (house: string): Plan =>
  deepFreeze(
    parseAnyPlan(
      JSON.parse(readFileSync(new URL(`./fixtures/m5/${house}-plan.json`, import.meta.url), "utf8")),
    ).plan,
  );
const sample = load("sample");

const FEEDER = "cable:circuit-1:feeder:device-1:box%3Aspace-2%3Aroom-junction%3A1.5:1"; // L N PE, 3×1.5
const SWITCH = "cable:circuit-1:switch-cable:box%3Aspace-2%3Aroom-junction%3A1.5:device-3:1"; // L N PE Ls, 5×1.5
const HOP = "cable:circuit-1:chain-hop:box%3Aspace-2%3Aroom-junction%3A1.5:device-2:1"; // N PE Ls, 3×1.5
const TRAVELERS = "cable:circuit-3:switch-cable:box%3Aspace-8%3Aroom-junction%3A1.5:device-7:1"; // L N PE t t, 5×1.5
const HUB =
  "cable:circuit-3:hub-link:box%3Aspace-3%3Aroom-junction%3A1.5:box%3Aspace-8%3Aroom-junction%3A1.5:1"; // L N PE Ls t t, 7×1.5
const THREE_PHASE = "cable:circuit-4:direct:device-1:device-8:1"; // L1 L2 L3 N PE, 5×2.5

/** The plan with a cable on another catalog type (a locked pick, as the Inspector makes). */
const typed = (cableId: string, type: string, plan: Plan = sample): Plan => ({
  ...plan,
  cables: plan.cables.map((c) => (c.id === cableId ? { ...c, type, locked: true } : c)),
});
const of = (plan: Plan, cableId: string): readonly Conductor[] => conductors(plan).get(cableId)!;
const view = (list: readonly Conductor[]) => list.map((c) => `${c.role ?? "spare"} ${c.colour}`);

describe("Conductors of a Sheathed cable", () => {
  it("a 3-core: L brown, N blue, PE green-yellow", () => {
    expect(view(of(sample, FEEDER))).toEqual(["L brown", "N blue", "PE green-yellow"]);
  });

  it("a switched live on a 3-core takes the one live colour left", () => {
    expect(view(of(sample, HOP))).toEqual(["N blue", "PE green-yellow", "Ls brown"]);
  });

  it("a 5-core adds black, then grey: Ls, then Travelers in order", () => {
    expect(view(of(sample, TRAVELERS))).toEqual([
      "L brown",
      "N blue",
      "PE green-yellow",
      "traveler black",
      "traveler grey",
    ]);
  });

  it("a 5-core with a Spare core lists it last, in the colour no role took", () => {
    const list = of(sample, SWITCH);
    expect(view(list)).toEqual(["L brown", "N blue", "PE green-yellow", "Ls black", "spare grey"]);
    expect(list.map((c) => c.spare)).toEqual([false, false, false, false, true]);
    expect(list.at(-1)!.role).toBeUndefined();
  });

  it("a 3-phase 5-core: L1 brown, L2 black, L3 grey, N blue, PE green-yellow", () => {
    expect(view(of(sample, THREE_PHASE))).toEqual([
      "L1 brown",
      "L2 black",
      "L3 grey",
      "N blue",
      "PE green-yellow",
    ]);
  });

  it("a 7-core is green-yellow plus numbered black cores, N on core 1 with a blue mark", () => {
    const list = of(sample, HUB);
    expect(list.map((c) => [c.role ?? "spare", c.colour, c.number ?? null, c.label])).toEqual([
      ["L", "black", 2, "2 · L"],
      ["N", "black", 1, "1 · N (mark blue)"],
      ["PE", "green-yellow", null, "green-yellow"],
      ["Ls", "black", 3, "3 · Ls"],
      ["traveler", "black", 4, "4 · Traveler"],
      ["traveler", "black", 5, "5 · Traveler"],
      ["spare", "black", 6, "6 · Spare"],
    ]);
    expect(list[1]!.mark).toBe("blue");
  });

  it("a locked type with too few cores has one conductor per core it has", () => {
    const list = of(typed(SWITCH, "nym-j-3x1.5"), SWITCH);
    expect(list).toHaveLength(3);
    expect(view(list)).toEqual(["L brown", "N blue", "PE green-yellow"]);
  });

  it("every conductor carries the type's Cross-section, its cable and a unique id", () => {
    const list = of(sample, THREE_PHASE);
    expect(new Set(list.map((c) => c.id)).size).toBe(list.length);
    expect(list.every((c) => c.cableId === THREE_PHASE && c.crossSectionMm2 === 2.5)).toBe(true);
  });
});

describe("Conductors of Single cores", () => {
  it("colours by role: L brown, N blue, PE green-yellow", () => {
    expect(view(of(typed(FEEDER, "h07v-u-1.5"), FEEDER))).toEqual(["L brown", "N blue", "PE green-yellow"]);
  });

  it("Ls black, Travelers grey", () => {
    expect(view(of(typed(TRAVELERS, "h07v-u-1.5"), TRAVELERS))).toEqual([
      "L brown",
      "N blue",
      "PE green-yellow",
      "traveler grey",
      "traveler grey",
    ]);
    expect(view(of(typed(HOP, "h07v-u-1.5"), HOP))).toEqual(["N blue", "PE green-yellow", "Ls black"]);
  });

  it("Lp is black, labelled Lp", () => {
    const relay = applyEdit(sample, {
      type: "setSwitchedOutputMode",
      outputId: "switched-output-1",
      mode: "impulse-relay",
    });
    const list = of(typed(SWITCH, "h07v-u-1.5", relay), SWITCH);
    const lp = list.find((c) => c.role === "Lp")!;
    expect(lp).toMatchObject({ colour: "black", label: "black (Lp)" });
    expect(list.find((c) => c.role === "L")!.colour).toBe("brown");
  });

  it("L1, L2, L3 are brown, black and grey", () => {
    expect(view(of(typed(THREE_PHASE, "h07v-u-2.5"), THREE_PHASE))).toEqual([
      "L1 brown",
      "L2 black",
      "L3 grey",
      "N blue",
      "PE green-yellow",
    ]);
  });

  it("is one wire per role with no Spare cores, whatever the type's own core count", () => {
    const plan = typed(SWITCH, "h07v-u-1.5");
    const list = of(plan, SWITCH);
    expect(list).toHaveLength(4);
    expect(list.some((c) => c.spare)).toBe(false);
    expect(cableCores(plan).get(SWITCH)).toMatchObject({ spareCores: 0, missingCores: 0 });
  });
});

describe("the Single cores switch", () => {
  it("lays the cable as the Circuit's Cross-section of Single cores and Locks it", () => {
    const plan = applyEdit(sample, { type: "setSingleCores", cableId: SWITCH, on: true });
    expect(plan.cables.find((c) => c.id === SWITCH)).toMatchObject({ type: "h07v-u-1.5", locked: true });
    expect(view(of(plan, SWITCH))).toEqual(["L brown", "N blue", "PE green-yellow", "Ls black"]);
  });

  it("uses the 2.5 Single cores for a 2.5 Circuit", () => {
    const plan = applyEdit(sample, { type: "setSingleCores", cableId: THREE_PHASE, on: true });
    expect(plan.cables.find((c) => c.id === THREE_PHASE)?.type).toBe("h07v-u-2.5");
  });

  it("survives the next proposal: the choice is Locked, the proposal itself stays Sheathed", () => {
    const on = applyEdit(sample, { type: "setSingleCores", cableId: SWITCH, on: true });
    // Any wiring edit proposes the cables again.
    const again = applyEdit(on, { type: "setPreferences", preferences: { neutralAtSwitch: true } });
    expect(again.cables.find((c) => c.id === SWITCH)).toMatchObject({ type: "h07v-u-1.5", locked: true });
    // Nothing else changed to Single cores: every other cable is still Sheathed.
    const others = again.cables.filter((c) => c.id !== SWITCH);
    expect(others.every((c) => c.type.startsWith("nym-j-"))).toBe(true);
  });

  it("off gives the cable back to the proposal, which is Sheathed again", () => {
    const on = applyEdit(sample, { type: "setSingleCores", cableId: SWITCH, on: true });
    const off = applyEdit(on, { type: "setSingleCores", cableId: SWITCH, on: false });
    expect(off.cables.find((c) => c.id === SWITCH)).toMatchObject({ type: "nym-j-5x1.5", locked: false });
  });

  it("is refused for a cable that does not exist", () => {
    expect(() => applyEdit(sample, { type: "setSingleCores", cableId: "cable:nope", on: true })).toThrow();
  });
});
