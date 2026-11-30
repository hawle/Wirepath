import { applyEdit, createMemoryFolder, createProject, type Project } from "@wirepath/engine";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { Inspector } from "./Inspector.tsx";
import { StatusBar } from "./StatusBar.tsx";

/**
 * A 200 mm Wall 3.8 m long (wall-face-1 is 4 m, so it has a 200 mm unpaired stretch), and
 * wall-face-3 joined to wall-face-1's end b, running down from (4000, 0) to (4000, 3000).
 */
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
        { a: { x: 4000, y: 0 }, b: { x: 4000, y: 3000 } },
      ],
    }),
  );
});

const state = () => sessionStore.getState();
const face = (id: string) => state().plan!.wallFaces.find((f) => f.id === id)!;
const pairedWall = () => state().plan!.walls.find((w) => w.faceIds.length === 2)!;

beforeEach(() => {
  state().closeProject();
  state().openProject(project);
});

/** Replace a field's text and press Enter. */
async function type(field: HTMLElement, text: string) {
  await userEvent.clear(field);
  await userEvent.type(field, `${text}{Enter}`);
}

describe("the inspector with a Wall face or Wall band selected", () => {
  it("shows the selected face: its length, direction and the Walls it is in", () => {
    render(<Inspector />);
    act(() => state().select([{ kind: "face", id: "wall-face-1" }]));
    const panel = screen.getByRole("region", { name: "Wall face" });
    expect(within(panel).getByRole("heading", { name: "Wall face" })).toBeInTheDocument();
    expect(panel).toHaveTextContent("wall-face-1");
    expect(within(panel).getByRole("textbox", { name: "Length" })).toHaveValue("4000 mm");
    expect(within(panel).getByRole("textbox", { name: "Direction" })).toHaveValue("0°");
    expect(within(panel).getByRole("textbox", { name: "Wall with wall-face-2" })).toHaveValue("200 mm");
    expect(panel).toHaveTextContent("200 mm unpaired");
  });

  it("shows the selected Wall band: thickness, length, height and its faces, in the project unit", () => {
    render(<Inspector />);
    act(() => state().select([{ kind: "wall", id: pairedWall().id }]));
    act(() => {
      state().applyEdit({ type: "setPreferences", preferences: { lengthUnit: "cm" } });
    });
    const panel = screen.getByRole("region", { name: "Wall" });
    expect(within(panel).getByRole("textbox", { name: "Thickness" })).toHaveValue("20 cm");
    expect(panel).toHaveTextContent("Length380 cm");
    expect(panel).toHaveTextContent("Height270 cm");
    expect(panel).toHaveTextContent("wall-face-1");
    expect(panel).toHaveTextContent("wall-face-2");
  });
});

describe("typing exact sizes in the inspector", () => {
  it("sets a face's length in any unit, moving its end b with the face joined there, as one undo step", async () => {
    render(<Inspector />);
    act(() => state().select([{ kind: "face", id: "wall-face-1" }]));
    const length = screen.getByRole("textbox", { name: "Length" });

    await type(length, "4.5m");
    expect(face("wall-face-1").b).toEqual({ x: 4500, y: 0 });
    expect(face("wall-face-3").a).toEqual({ x: 4500, y: 0 });
    expect(length).toHaveValue("4500 mm");

    await type(length, "380cm");
    expect(face("wall-face-1").b).toEqual({ x: 3800, y: 0 });
    await type(length, "3900");
    expect(face("wall-face-1").b).toEqual({ x: 3900, y: 0 });

    act(() => state().undo());
    expect(face("wall-face-1").b).toEqual({ x: 3800, y: 0 });
  });

  it("sets a face's direction in degrees, counter-clockwise from the plan's x axis", async () => {
    render(<Inspector />);
    act(() => state().select([{ kind: "face", id: "wall-face-1" }]));

    await type(screen.getByRole("textbox", { name: "Direction" }), "90");

    expect(face("wall-face-1").b).toEqual({ x: 0, y: -4000 });
    expect(screen.getByRole("textbox", { name: "Direction" })).toHaveValue("90°");
  });

  it("refuses a direction that is not a number, changing nothing", async () => {
    render(<Inspector />);
    act(() => state().select([{ kind: "face", id: "wall-face-1" }]));
    const before = state().plan;

    await type(screen.getByRole("textbox", { name: "Direction" }), "north");

    expect(state().plan).toBe(before);
    expect(screen.getByRole("region", { name: "Wall face" })).toHaveTextContent(
      "north is not a direction in degrees",
    );
  });

  it("sets a Wall's thickness from the face: the selected face stays and its partner moves parallel", async () => {
    render(<Inspector />);
    act(() => state().select([{ kind: "face", id: "wall-face-1" }]));

    await type(screen.getByRole("textbox", { name: "Wall with wall-face-2" }), "30cm");

    expect(face("wall-face-1").a).toEqual({ x: 0, y: 0 });
    expect(face("wall-face-2")).toMatchObject({ a: { x: 0, y: 300 }, b: { x: 3800, y: 300 } });
    expect(pairedWall().thicknessMm).toBe(300);
  });

  it("sets a Wall band's thickness, keeping the face chosen to stay in place", async () => {
    render(<Inspector />);
    act(() => state().select([{ kind: "wall", id: pairedWall().id }]));
    const panel = screen.getByRole("region", { name: "Wall" });
    // With no room traced, both faces count as outer; the first is the default.
    const keep = within(panel).getByRole("group", { name: "Stays in place" });
    expect(within(keep).getByRole("button", { name: /wall-face-1/ })).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(within(keep).getByRole("button", { name: /wall-face-2/ }));
    await type(within(panel).getByRole("textbox", { name: "Thickness" }), "120");

    expect(face("wall-face-2").a).toEqual({ x: 0, y: 200 });
    expect(face("wall-face-1")).toMatchObject({ a: { x: 0, y: 80 }, b: { x: 4000, y: 80 } });
    // The re-paired Wall is still selected and shows its new thickness.
    expect(
      within(screen.getByRole("region", { name: "Wall" })).getByRole("textbox", { name: "Thickness" }),
    ).toHaveValue("120 mm");
  });

  it("refuses a thickness the faces would not pair at, with the reason", async () => {
    render(<Inspector />);
    act(() => state().select([{ kind: "face", id: "wall-face-1" }]));
    const before = state().plan;

    await type(screen.getByRole("textbox", { name: "Wall with wall-face-2" }), "80cm");

    expect(state().plan).toBe(before);
    expect(screen.getByRole("region", { name: "Wall face" })).toHaveTextContent("5–70 cm");
  });

  it("says once in the status bar when a shorter face pulled an Opening back onto it", async () => {
    render(
      <>
        <Inspector />
        <StatusBar />
      </>,
    );
    act(() => {
      state().applyEdit({
        type: "addOpening",
        wallFaceId: "wall-face-1",
        offsetMm: 3000,
        openingType: "door-80",
      });
      state().select([{ kind: "face", id: "wall-face-1" }]);
    });

    await type(screen.getByRole("textbox", { name: "Length" }), "3000");

    expect(state().plan!.openings[0]!.offsetMm).toBe(2200);
    expect(screen.getByRole("contentinfo")).toHaveTextContent("moved back onto");
  });
});

describe("the inspector with the Outdoor area selected", () => {
  const outdoor = () => state().plan!.spaces.find((s) => s.kind === "outdoor")!;

  it("renames it as one undo step, keeping the room type, and lists no devices yet", async () => {
    render(<Inspector />);
    act(() => state().select([{ kind: "space", id: outdoor().id }]));
    const panel = screen.getByRole("region", { name: "Outdoor area" });
    expect(panel).toHaveTextContent("No devices outside.");
    await type(within(panel).getByRole("textbox", { name: "Name" }), "Garden");
    expect(outdoor().name).toBe("Garden");
    expect(outdoor().roomType).toBe("outdoor");
    act(() => state().undo());
    expect(outdoor().name).not.toBe("Garden");
  });
});
