import { applyEdit, createMemoryFolder, createProject, type Project } from "@wirepath/engine";
import { act, render, screen, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { Inspector } from "./Inspector.tsx";

/** A 200 mm Wall 3.8 m long (wall-face-1 is 4 m, so it has a 200 mm unpaired stretch). */
let project: Project;
beforeAll(async () => {
  project = await createProject(createMemoryFolder(), { name: "House" });
  project.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
  project.setPlan(
    applyEdit(project.plan, {
      type: "addWallFaces",
      levelId: "level-1",
      faces: [
        { a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } },
        { a: { x: 0, y: 200 }, b: { x: 3800, y: 200 } },
      ],
    }),
  );
});

const state = () => sessionStore.getState();

beforeEach(() => {
  state().closeProject();
  state().openProject(project);
});

describe("the inspector with a Wall face or Wall band selected", () => {
  it("shows the selected face: its length and the Walls it is in", () => {
    render(<Inspector />);
    act(() => state().select([{ kind: "face", id: "wall-face-1" }]));
    const panel = screen.getByRole("region", { name: "Wall face" });
    expect(within(panel).getByRole("heading", { name: "Wall face" })).toBeInTheDocument();
    expect(panel).toHaveTextContent("wall-face-1");
    expect(panel).toHaveTextContent("Length4000 mm");
    expect(panel).toHaveTextContent("200 mm thick");
    expect(panel).toHaveTextContent("200 mm unpaired");
  });

  it("shows the selected Wall band: thickness, length, height and its faces, in the project unit", () => {
    render(<Inspector />);
    const wall = state().plan!.walls.find((w) => w.faceIds.length === 2)!;
    act(() => state().select([{ kind: "wall", id: wall.id }]));
    act(() => {
      state().applyEdit({ type: "setPreferences", preferences: { lengthUnit: "cm" } });
    });
    const panel = screen.getByRole("region", { name: "Wall" });
    expect(panel).toHaveTextContent("Thickness20 cm");
    expect(panel).toHaveTextContent("Length380 cm");
    expect(panel).toHaveTextContent("Height270 cm");
    expect(panel).toHaveTextContent("wall-face-1");
    expect(panel).toHaveTextContent("wall-face-2");
  });
});
