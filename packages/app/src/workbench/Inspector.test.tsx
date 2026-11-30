import { createMemoryFolder, createProjectFromSample, type Plan } from "@wirepath/engine";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { Inspector } from "./Inspector.tsx";

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
const plan = (): Plan => state().plan!;

/** The sample with a second Level above its only one. */
const twoLevels = () => ({
  ...sample,
  plan: {
    ...sample.plan,
    levels: [
      ...sample.plan.levels,
      {
        id: "level-2",
        name: "First floor",
        elevationMm: 2700,
        ceilingHeightMm: 2500,
        atticCablePlaneMm: 2750,
      },
    ],
  },
});

beforeEach(() => {
  state().closeProject();
  state().openProject(sample);
});

const levelPanel = () => screen.getByRole("region", { name: "Level" });
const field = (name: string) => within(levelPanel()).getByRole("textbox", { name });

describe("inspector with nothing selected", () => {
  it("shows the active tool with its key and hint", () => {
    render(<Inspector />);
    const panel = screen.getByRole("region", { name: "Select" });
    expect(within(panel).getByRole("heading", { name: "Select" })).toBeInTheDocument();
    expect(panel).toHaveTextContent("V");
    expect(panel).toHaveTextContent("Click anything on the plan to select it.");
    act(() => state().setTool("opening"));
    expect(screen.getByRole("heading", { name: "Opening" })).toBeInTheDocument();
  });

  it("shows the Level's name, elevation and ceiling height in the project's length unit", () => {
    render(<Inspector />);
    expect(levelPanel()).toHaveTextContent("Ground floor");
    expect(field("Name")).toHaveValue("Ground floor");
    expect(field("Elevation")).toHaveValue("0 mm");
    expect(field("Ceiling height")).toHaveValue("2700 mm");
    act(() => {
      state().applyEdit({ type: "setPreferences", preferences: { lengthUnit: "m" } });
    });
    expect(field("Elevation")).toHaveValue("0.00 m");
    expect(field("Ceiling height")).toHaveValue("2.70 m");
    // only the display changed
    expect(plan().levels[0]!.ceilingHeightMm).toBe(2700);
  });

  it("shows the Level that is active", () => {
    state().openProject(twoLevels());
    render(<Inspector />);
    act(() => state().setActiveLevel("level-2"));
    expect(field("Name")).toHaveValue("First floor");
    expect(field("Elevation")).toHaveValue("2700 mm");
  });

  describe("Floor thickness", () => {
    const thick = () => {
      const p = twoLevels();
      p.plan.levels[1]!.elevationMm = 3000; // 300 mm above the ground Level's ceiling
      return p;
    };

    it("is not shown for the ground Level", () => {
      state().openProject(thick());
      render(<Inspector />);
      expect(within(levelPanel()).queryByRole("textbox", { name: "Floor thickness" })).toBeNull();
    });

    it("shows the derived value and sets it by typing, moving the Levels above, undone in one step", async () => {
      state().openProject(thick());
      render(<Inspector />);
      act(() => state().setActiveLevel("level-2"));
      expect(field("Floor thickness")).toHaveValue("300 mm");
      await userEvent.clear(field("Floor thickness"));
      await userEvent.type(field("Floor thickness"), "50cm{Enter}");
      expect(plan().levels[1]!.elevationMm).toBe(3200);
      expect(field("Floor thickness")).toHaveValue("500 mm");
      act(() => state().undo());
      expect(plan().levels[1]!.elevationMm).toBe(3000);
    });

    it("shows the Attic floor thickness on the top Level and sets it", async () => {
      state().openProject(thick());
      render(<Inspector />);
      act(() => state().setActiveLevel("level-2"));
      const roof = screen.getByLabelText("Roof and attic");
      const attic = within(roof).getByRole("textbox", { name: "Attic floor thickness" });
      expect(attic).toHaveValue("250 mm");
      await userEvent.clear(attic);
      await userEvent.type(attic, "30cm{Enter}");
      expect(plan().levels[1]!.atticCablePlaneMm).toBe(2800);
      act(() => state().undo());
      expect(plan().levels[1]!.atticCablePlaneMm).toBe(2750);
    });
  });

  it("renames the Level", async () => {
    render(<Inspector />);
    await userEvent.clear(field("Name"));
    await userEvent.type(field("Name"), "Basement{Enter}");
    expect(plan().levels[0]!.name).toBe("Basement");
  });

  it("sets the elevation and the ceiling height from typed lengths, in one undo step each", async () => {
    render(<Inspector />);
    await userEvent.clear(field("Elevation"));
    await userEvent.type(field("Elevation"), "-0,5m{Enter}");
    expect(plan().levels[0]!.elevationMm).toBe(-500);
    await userEvent.clear(field("Ceiling height"));
    await userEvent.type(field("Ceiling height"), "240cm{Enter}");
    expect(plan().levels[0]!.ceilingHeightMm).toBe(2400);

    act(() => state().undo());
    expect(plan().levels[0]!.ceilingHeightMm).toBe(2700);
    expect(plan().levels[0]!.elevationMm).toBe(-500);
    act(() => state().undo());
    expect(plan().levels[0]!.elevationMm).toBe(0);
  });

  it("reads a bare number in the project unit", async () => {
    act(() => {
      state().applyEdit({ type: "setPreferences", preferences: { lengthUnit: "cm" } });
    });
    render(<Inspector />);
    await userEvent.clear(field("Ceiling height"));
    await userEvent.type(field("Ceiling height"), "250{Enter}");
    expect(plan().levels[0]!.ceilingHeightMm).toBe(2500);
  });

  it("refuses a ceiling height that is not above zero, and text that is not a length", async () => {
    render(<Inspector />);
    await userEvent.clear(field("Ceiling height"));
    await userEvent.type(field("Ceiling height"), "0{Enter}");
    expect(field("Ceiling height")).toHaveAttribute("aria-invalid", "true");
    await userEvent.clear(field("Ceiling height"));
    await userEvent.type(field("Ceiling height"), "high{Enter}");
    expect(field("Ceiling height")).toHaveAttribute("aria-invalid", "true");
    expect(plan().levels[0]!.ceilingHeightMm).toBe(2700);
    expect(state().canUndo).toBe(false);
  });

  it("keeps the Level name when it is emptied", async () => {
    render(<Inspector />);
    await userEvent.clear(field("Name"));
    await userEvent.tab();
    expect(plan().levels[0]!.name).toBe("Ground floor");
    expect(field("Name")).toHaveValue("Ground floor");
  });

  it("removes the Level after a confirmation, in one undo step, and can be cancelled", async () => {
    state().openProject(twoLevels());
    render(<Inspector />);
    act(() => state().setActiveLevel("level-2"));
    await userEvent.click(screen.getByRole("button", { name: "Remove Level" }));
    expect(screen.getByText(/everything on it/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Keep" }));
    expect(plan().levels).toHaveLength(2);

    await userEvent.click(screen.getByRole("button", { name: "Remove Level" }));
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(plan().levels.map((l) => l.id)).toEqual(["level-1"]);
    expect(state().activeLevelId).toBe("level-1");
    act(() => state().undo());
    expect(plan().levels).toHaveLength(2);
  });

  it("cannot remove the only Level", () => {
    render(<Inspector />);
    expect(screen.getByRole("button", { name: "Remove Level" })).toBeDisabled();
  });
});

describe("inspector with a selection", () => {
  it("lists the selected objects", () => {
    render(<Inspector />);
    act(() => state().select([{ kind: "face", id: "wall-face-1" }]));
    expect(screen.getByText("wall-face-1")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Level" })).not.toBeInTheDocument();
  });
});
