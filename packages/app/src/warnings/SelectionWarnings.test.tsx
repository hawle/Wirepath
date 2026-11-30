import { createMemoryFolder, createProjectFromSample, type Plan, type Warning } from "@wirepath/engine";
import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { warningEntries } from "./entries.ts";
import { SelectionWarningsList, warningsOfSelection } from "./SelectionWarnings.tsx";

let sample: Plan;
beforeAll(async () => {
  sample = (await createProjectFromSample(createMemoryFolder())).plan;
});

const warnings: Warning[] = [
  {
    ruleId: "a",
    severity: "warning",
    objectIds: ["device-1", "opening-1"],
    message: "Device sits inside an Opening",
  },
  { ruleId: "b", severity: "info", objectIds: ["device-2"], message: "A note about device 2" },
  { ruleId: "c", severity: "warning", objectIds: [], message: "Project-wide" },
];
const entries = () => warningEntries(sample, warnings, {});

describe("warningsOfSelection", () => {
  it("keeps the Warnings that name a selected object, by any of their objects", () => {
    const only = (kind: "device" | "opening", id: string) =>
      warningsOfSelection(entries(), [{ kind, id }]).map((e) => e.warning.ruleId);
    expect(only("device", "device-1")).toEqual(["a"]);
    expect(only("opening", "opening-1")).toEqual(["a"]);
    expect(only("device", "device-2")).toEqual(["b"]);
    expect(only("device", "device-3")).toEqual([]);
  });

  it("keeps the Warnings of several selected objects", () => {
    const selection = [
      { kind: "device", id: "device-1" },
      { kind: "device", id: "device-2" },
    ] as const;
    expect(warningsOfSelection(entries(), selection).map((e) => e.warning.ruleId)).toEqual(["a", "b"]);
  });
});

describe("SelectionWarningsList", () => {
  it("shows each Warning's text", () => {
    render(<SelectionWarningsList entries={entries().slice(0, 2)} />);
    const section = screen.getByRole("region", { name: "Warnings of the selection" });
    expect(section).toHaveTextContent("Device sits inside an Opening");
    expect(section).toHaveTextContent("A note about device 2");
  });

  it("shows nothing when there are none", () => {
    const { container } = render(<SelectionWarningsList entries={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
