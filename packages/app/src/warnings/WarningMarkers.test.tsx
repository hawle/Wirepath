import { createMemoryFolder, createProjectFromSample, type Plan, type Warning } from "@wirepath/engine";
import { render, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { warningEntries } from "./entries.ts";
import type { WarningUiRegistry } from "./types.ts";
import { WarningMarkers } from "./WarningMarkers.tsx";

let sample: Plan;
beforeAll(async () => {
  sample = (await createProjectFromSample(createMemoryFolder())).plan;
});

const warning = (ruleId: string, objectIds: string[]): Warning => ({
  ruleId,
  severity: "warning",
  objectIds,
  message: "m",
});

/** A rule whose marker is a ring at the Warning's place. */
const ui: WarningUiRegistry = {
  ring: {
    marker: (entry, { scale }) => (
      <circle data-testid="ring" cx={entry.at?.x} cy={entry.at?.y} r={13 / scale} />
    ),
  },
  attic: { mode: "attic", marker: () => <rect data-testid="attic-marker" /> },
};

const draw = (warnings: Warning[], mode: "floor" | "attic" = "floor", scale = 0.1) =>
  render(
    <svg>
      <WarningMarkers
        plan={sample}
        entries={warningEntries(sample, warnings, ui)}
        levelId="level-1"
        mode={mode}
        scale={scale}
        ui={ui}
      />
    </svg>,
  );

describe("WarningMarkers", () => {
  it("draws the marker its rule registered, handing it the Warning's place and the scale", () => {
    // device-6 is the Kitchen's ceiling light.
    const light = sample.devices.find((d) => d.id === "device-6")!;
    expect(light.mount).toBe("ceiling");
    const { getByTestId } = draw([warning("ring", ["device-6"])]);
    const ring = getByTestId("ring");
    expect(ring.getAttribute("cx")).toBe(String(light.mount === "ceiling" ? light.position.x : null));
    expect(ring.getAttribute("cy")).toBe(String(light.mount === "ceiling" ? light.position.y : null));
    expect(ring.getAttribute("r")).toBe("130");
  });

  it("draws one marker per Warning", () => {
    const { getAllByTestId } = draw([warning("ring", ["device-1"]), warning("ring", ["device-2"])]);
    expect(getAllByTestId("ring")).toHaveLength(2);
  });

  it("draws nothing for a rule with no marker, and nothing for a project-wide Warning", () => {
    const { container } = draw([warning("unregistered", ["device-1"]), warning("ring", [])]);
    expect(container.querySelector("[data-warning]")).toBeNull();
  });

  it("shows only the markers of the active mode", () => {
    const warnings = [warning("ring", ["device-1"]), warning("attic", ["attic-area-1"])];
    const floor = draw(warnings, "floor");
    expect(within(floor.container).queryByTestId("attic-marker")).toBeNull();
    expect(within(floor.container).queryByTestId("ring")).not.toBeNull();
    floor.unmount();
    const attic = draw(warnings, "attic");
    expect(within(attic.container).queryByTestId("attic-marker")).not.toBeNull();
    expect(within(attic.container).queryByTestId("ring")).toBeNull();
  });

  it("shows only the markers of the active Level", () => {
    const other = { ...sample, devices: sample.devices.map((d) => d) };
    const entries = warningEntries(other, [warning("ring", ["device-1"])], ui).map((e) => ({
      ...e,
      levelId: "level-2",
    }));
    const { queryByTestId } = render(
      <svg>
        <WarningMarkers plan={other} entries={entries} levelId="level-1" mode="floor" scale={0.1} ui={ui} />
      </svg>,
    );
    expect(queryByTestId("ring")).toBeNull();
  });
});
