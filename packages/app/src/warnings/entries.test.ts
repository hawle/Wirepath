import {
  applyEdit,
  createMemoryFolder,
  createProjectFromSample,
  type Plan,
  type Warning,
} from "@wirepath/engine";
import { beforeAll, describe, expect, it } from "vitest";
import { countsFor, groupEntries, warningEntries, warningText, type WarningUiRegistry } from "./entries.ts";

let sample: Plan;
beforeAll(async () => {
  sample = (await createProjectFromSample(createMemoryFolder())).plan;
});

const warning = (
  ruleId: string,
  objectIds: string[],
  severity: Warning["severity"] = "warning",
): Warning => ({
  ruleId,
  severity,
  objectIds,
  message: `English text of ${ruleId}`,
});

const noUi: WarningUiRegistry = {};

describe("warningEntries", () => {
  it("places a Warning on the Level of its first object and selects the objects of that kind", () => {
    const [entry] = warningEntries(sample, [warning("x", ["device-1", "opening-1"])], noUi);
    expect(entry).toMatchObject({
      levelId: "level-1",
      mode: "floor",
      selection: [{ kind: "device", id: "device-1" }],
    });
  });

  it("selects every object when they are of one kind", () => {
    const [entry] = warningEntries(sample, [warning("x", ["opening-1", "opening-2"])], noUi);
    expect(entry!.selection).toEqual([
      { kind: "opening", id: "opening-1" },
      { kind: "opening", id: "opening-2" },
    ]);
  });

  it("finds where to pan to: a ceiling device's position, the middle of an Opening on its face", () => {
    // device-6 is the Kitchen's ceiling light.
    const light = sample.devices.find((d) => d.id === "device-6")!;
    expect(light.mount).toBe("ceiling");
    const entries = warningEntries(sample, [warning("x", ["device-6"]), warning("x", ["opening-1"])], noUi);
    expect(entries[0]!.at).toEqual(light.mount === "ceiling" ? light.position : null);
    // opening-1: a door, offset 10205, width 900 along wall-face-6 (5523,1496 to -9044,1496): middle at 10655.
    expect(entries[1]!.at).toEqual({ x: -5132, y: 1496 });
  });

  it("puts an Attic area's Warning in Attic mode", () => {
    const [entry] = warningEntries(sample, [warning("x", ["attic-area-3"])], noUi);
    expect(entry).toMatchObject({ levelId: "level-1", mode: "attic" });
  });

  it("takes the mode from the rule when it names one", () => {
    const [entry] = warningEntries(sample, [warning("roof", ["level-1"])], { roof: { mode: "attic" } });
    expect(entry).toMatchObject({ levelId: "level-1", mode: "attic", selection: [], at: null });
  });

  it("leaves a Warning with no objects on no Level", () => {
    const [entry] = warningEntries(sample, [warning("no-main-board", [], "info")], noUi);
    expect(entry).toMatchObject({ levelId: null, mode: "floor", selection: [], at: null });
  });

  it("uses the message catalog's text for the rule, and the engine's message when the catalog has none", () => {
    const [known, unknown] = warningEntries(
      sample,
      [warning("no-main-board", [], "info"), warning("some-future-rule", [])],
      noUi,
    );
    expect(known!.text).toBe("No main board");
    expect(unknown!.text).toBe("English text of some-future-rule");
  });

  it("gives each entry a key that is unique even for the same rule and objects", () => {
    const entries = warningEntries(sample, [warning("x", ["device-1"]), warning("x", ["device-1"])], noUi);
    expect(new Set(entries.map((e) => e.key)).size).toBe(2);
  });

  it("carries the rule's row action", () => {
    const action = () => {};
    const [entry] = warningEntries(sample, [warning("x", [])], { x: { action } });
    expect(entry!.action).toBe(action);
  });
});

describe("groupEntries and countsFor", () => {
  // Adding a Level above moves the attic areas to it, so the attic is now Upper floor's.
  let withSecondLevel: Plan;
  beforeAll(() => {
    withSecondLevel = applyEdit(sample, {
      type: "addLevel",
      level: { name: "Upper floor", elevationMm: 2800, ceilingHeightMm: 2500 },
    });
  });

  const entries = () =>
    warningEntries(
      withSecondLevel,
      [
        warning("a", ["attic-area-3"]),
        warning("b", ["device-1"]),
        warning("c", ["level-2"]),
        warning("d", [], "info"),
        warning("e", ["device-2"]),
      ],
      noUi,
    );

  it("groups project-wide Warnings first, then Levels from the lowest, floor before attic", () => {
    const groups = groupEntries(withSecondLevel, entries());
    expect(groups.map((g) => [g.levelId, g.mode, g.entries.map((e) => e.warning.ruleId)])).toEqual([
      [null, "floor", ["d"]],
      ["level-1", "floor", ["b", "e"]],

      ["level-2", "floor", ["c"]],
      ["level-2", "attic", ["a"]],
    ]);
  });

  it("names a group by its Level, 'attic' for the attic and 'Project' for project-wide Warnings", () => {
    const groups = groupEntries(withSecondLevel, entries());
    expect(groups.map((g) => g.title)).toEqual([
      "Project",
      "Ground floor",

      "Upper floor",
      "Upper floor, attic",
    ]);
  });

  it("counts warnings and notes separately, over everything or for one Level and mode", () => {
    expect(countsFor(entries())).toEqual({ warnings: 4, notes: 1 });
    expect(countsFor(entries(), { levelId: "level-1", mode: "floor" })).toEqual({ warnings: 2, notes: 0 });
    expect(countsFor(entries(), { levelId: "level-1", mode: "attic" })).toEqual({ warnings: 0, notes: 0 });
    expect(countsFor(entries(), { levelId: "level-2", mode: "attic" })).toEqual({ warnings: 1, notes: 0 });
  });
});

describe("the wiring Warnings' text (#260)", () => {
  it("names the cable kind that overflows", () => {
    const overflow: Warning = {
      ...warning("cable-core-overflow", []),
      params: { kind: "hub-link", cores: 11, cables: 2 },
    };
    expect(warningText(overflow)).toBe(
      "Cable core overflow: the Hub link needs 11 cores, laid as 2 parallel cables",
    );
  });

  it("words a Locked order over its limit by the limit it is over", () => {
    const params = { circuit: "S1", outlets: 7, maxOutlets: 6, loadW: 3940, limitW: 2944 };
    const over = (limit: string) =>
      warningText({ ...warning("locked-order-over-limit", []), params: { ...params, limit } });
    expect(over("outlets")).toBe("S1's Locked order is over its limit: 7 of 6 Outlets");
    expect(over("load")).toBe("S1's Locked order is over its limit: 3.9 of 2.9 kW");
  });
});
