import { createMemoryFolder, createProjectFromSample, type Plan, type Warning } from "@wirepath/engine";
import { beforeAll, describe, expect, it } from "vitest";
import { warningEntries, type WarningUiRegistry } from "./entries.ts";
import { buttonTone, countWarnings, warningKindGroups } from "./list.ts";

let sample: Plan;
beforeAll(async () => {
  sample = (await createProjectFromSample(createMemoryFolder())).plan;
});

const noUi: WarningUiRegistry = {};
const warning = (ruleId: string, severity: Warning["severity"], objectIds: string[] = []): Warning => ({
  ruleId,
  severity,
  objectIds,
  message: `English text of ${ruleId}`,
});
const entriesOf = (...warnings: Warning[]) => warningEntries(sample, warnings, noUi);

describe("warningKindGroups", () => {
  it("lists Safety Warnings first, then warnings, then notes, each kind in one group", () => {
    const groups = warningKindGroups(
      entriesOf(
        warning("note-a", "info"),
        warning("amber-a", "warning", ["device-1"]),
        warning("red-a", "error", ["device-1"]),
        warning("amber-a", "warning", ["device-2"]),
        warning("amber-b", "warning"),
      ),
    );
    expect(groups.map((g) => [g.ruleId, g.safety, g.entries.length])).toEqual([
      ["red-a", true, 1],
      ["amber-a", false, 2],
      ["amber-b", false, 1],
      ["note-a", false, 1],
    ]);
  });

  it("puts every Safety Warning before any other, even when its kind also has warnings", () => {
    const groups = warningKindGroups(
      entriesOf(warning("x", "warning"), warning("x", "error"), warning("y", "error")),
    );
    expect(groups.map((g) => [g.ruleId, g.safety])).toEqual([
      ["x", true],
      ["y", true],
      ["x", false],
    ]);
  });

  it("keeps the order the Warnings came in within a tie, and gives the same list for the same input twice", () => {
    const entries = entriesOf(warning("b", "warning"), warning("a", "warning"));
    expect(warningKindGroups(entries).map((g) => g.ruleId)).toEqual(["b", "a"]);
    expect(warningKindGroups(entries)).toEqual(warningKindGroups(entries));
  });

  it("titles a kind with the catalog's kind name, else the text of its first Warning", () => {
    const [known, unknown] = warningKindGroups(
      entriesOf(warning("no-route-found", "warning"), warning("zz", "info")),
    );
    expect(known!.title).toBe("No route found");
    expect(unknown!.title).toBe("English text of zz");
  });
});

describe("countWarnings and buttonTone", () => {
  it("counts every Warning and picks red for a Safety Warning, amber for the rest, neutral for none or notes", () => {
    expect(countWarnings(entriesOf())).toBe(0);
    expect(buttonTone(entriesOf())).toBe("none");
    expect(buttonTone(entriesOf(warning("n", "info")))).toBe("none");
    expect(buttonTone(entriesOf(warning("n", "info"), warning("w", "warning")))).toBe("warning");
    const mixed = entriesOf(warning("w", "warning"), warning("e", "error"));
    expect(countWarnings(mixed)).toBe(2);
    expect(buttonTone(mixed)).toBe("safety");
  });
});
