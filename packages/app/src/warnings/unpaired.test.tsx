import { applyEdit, createMemoryFolder, createProject, derive, type Plan } from "@wirepath/engine";
import { render } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { warningEntries } from "./entries.ts";
import { WarningMarkers } from "./WarningMarkers.tsx";

/** One Level with a 6 m face whose middle 2 m are paired 24 cm away. */
let plan: Plan;
beforeAll(async () => {
  const project = await createProject(createMemoryFolder(), { name: "House" });
  project.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
  plan = applyEdit(project.plan, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [
      { a: { x: 0, y: 0 }, b: { x: 6000, y: 0 } },
      { a: { x: 2000, y: 240 }, b: { x: 4000, y: 240 } },
    ],
  });
});

const draw = (p: Plan) =>
  render(
    <svg>
      <WarningMarkers
        plan={p}
        entries={warningEntries(p, derive(p).warnings)}
        levelId="level-1"
        mode="floor"
        scale={0.1}
      />
    </svg>,
  );

describe("unpaired Wall face stretch", () => {
  it("is marked on the canvas as a dashed line over each unpaired stretch", () => {
    const { container } = draw(plan);
    const lines = [...container.querySelectorAll('[data-warning="unpaired-wall-face"] line')].map((l) =>
      ["x1", "y1", "x2", "y2"].map((a) => Number(l.getAttribute(a))),
    );
    expect(lines).toEqual([
      [0, 0, 2000, 0],
      [4000, 0, 6000, 0],
    ]);
  });

  it("selects the stretch and pans to its middle from the list", () => {
    const entries = warningEntries(plan, derive(plan).warnings).filter(
      (e) => e.warning.ruleId === "unpaired-wall-face",
    );
    expect(entries.map((e) => e.text)).toEqual(["Unpaired Wall face stretch", "Unpaired Wall face stretch"]);
    expect(entries[0]!.selection).toEqual([{ kind: "wall", id: "wall:wall-face-1:0:2000" }]);
    expect(entries[0]!.at).toEqual({ x: 1000, y: 0 });
  });
});
