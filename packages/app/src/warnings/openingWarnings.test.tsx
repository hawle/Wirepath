import { applyEdit, createMemoryFolder, createProject, derive, type Plan } from "@wirepath/engine";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { warningEntries } from "./entries.ts";
import { WarningMarkers } from "./WarningMarkers.tsx";

/** One Level with a 6 m face whose middle 2 m (2000..4000) are paired 24 cm away. */
const project = await createProject(createMemoryFolder(), { name: "House" });
project.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
const base: Plan = applyEdit(project.plan, {
  type: "addWallFaces",
  levelId: "level-1",
  faces: [
    { a: { x: 0, y: 0 }, b: { x: 6000, y: 0 } },
    { a: { x: 2000, y: 240 }, b: { x: 4000, y: 240 } },
  ],
});

const add = (plan: Plan, type: string, offsetMm: number, values: object = {}) =>
  applyEdit(plan, { type: "addOpening", wallFaceId: "wall-face-1", openingType: type, offsetMm, ...values });
const entriesOf = (plan: Plan, ruleId: string) =>
  warningEntries(plan, derive(plan).warnings).filter((e) => e.warning.ruleId === ruleId);
const draw = (plan: Plan) =>
  render(
    <svg>
      <WarningMarkers
        plan={plan}
        entries={warningEntries(plan, derive(plan).warnings)}
        levelId="level-1"
        mode="floor"
        scale={0.1}
      />
    </svg>,
  );

describe("Opening straddles two Walls", () => {
  const plan = add(base, "door-90", 1700);

  it("outlines the Opening in amber on the canvas", () => {
    const { container } = draw(plan);
    const marker = container.querySelector('[data-warning="opening-straddles-walls"]')!;
    expect(marker.querySelector('[data-warning-opening="opening-1"] [data-tone]')).toHaveAttribute(
      "data-tone",
      "warning",
    );
    expect(marker.querySelector("line[class*='outline'], polygon[class*='outline']")).not.toBeNull();
  });

  it("is listed with the catalog text and selects the Opening, not the Walls", () => {
    const [entry] = entriesOf(plan, "opening-straddles-walls");
    expect(entry!.text).toBe("Opening straddles two Walls");
    expect(entry!.selection).toEqual([{ kind: "opening", id: "opening-1" }]);
    expect(entry!.at).toEqual({ x: 2150, y: 0 });
  });
});

describe("Openings overlap", () => {
  // Both Openings in the paired middle; the second written over the first the way a face edit would.
  const plan = (() => {
    const two = add(add(base, "door-90", 2100), "door-90", 3000);
    return { ...two, openings: [two.openings[0]!, { ...two.openings[1]!, offsetMm: 2600 }] };
  })();

  it("outlines both Openings", () => {
    const { container } = draw(plan);
    const marker = container.querySelector('[data-warning="openings-overlap"]')!;
    expect(
      [...marker.querySelectorAll("[data-warning-opening]")].map((g) =>
        g.getAttribute("data-warning-opening"),
      ),
    ).toEqual(["opening-1", "opening-2"]);
    // In the paired Wall the outline is the cut through it.
    expect(marker.querySelectorAll("polygon[class*='outline']")).toHaveLength(2);
  });

  it("is listed with its text and selects both Openings", () => {
    const [entry] = entriesOf(plan, "openings-overlap");
    expect(entry!.text).toBe("Openings overlap");
    expect(entry!.selection).toEqual([
      { kind: "opening", id: "opening-1" },
      { kind: "opening", id: "opening-2" },
    ]);
  });
});

describe("Opening taller than the room", () => {
  const plan = add(base, "window-120", 2300, { heightMm: 2000 });

  it("is listed with its text and marked on the Opening", () => {
    const [entry] = entriesOf(plan, "opening-taller-than-room");
    expect(entry!.text).toBe("Opening taller than the room");
    expect(entry!.selection).toEqual([{ kind: "opening", id: "opening-1" }]);
    const { container } = draw(plan);
    expect(
      container.querySelector('[data-warning="opening-taller-than-room"] [data-warning-opening="opening-1"]'),
    ).not.toBeNull();
  });

  it("is not marked once the Level's ceiling is high enough", () => {
    const higher = applyEdit(plan, {
      type: "updateLevel",
      levelId: "level-1",
      changes: { ceilingHeightMm: 3000 },
    });
    const { container } = draw(higher);
    expect(container.querySelector('[data-warning="opening-taller-than-room"]')).toBeNull();
  });
});
