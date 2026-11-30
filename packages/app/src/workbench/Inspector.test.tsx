import { createMemoryFolder, createProjectFromSample } from "@wirepath/engine";
import { act, render, screen, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { Inspector } from "./Inspector.tsx";

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
beforeEach(() => {
  state().closeProject();
  state().openProject(sample);
});

describe("inspector", () => {
  it("with nothing selected shows the active tool with its key and hint", () => {
    render(<Inspector />);
    const panel = screen.getByRole("region", { name: "Select" });
    expect(within(panel).getByRole("heading", { name: "Select" })).toBeInTheDocument();
    expect(panel).toHaveTextContent("V");
    expect(panel).toHaveTextContent("Click anything on the plan to select it.");
    act(() => state().setTool("opening"));
    expect(screen.getByRole("heading", { name: "Opening" })).toBeInTheDocument();
  });

  it("shows the Level's elevation and ceiling height in the project's length unit", () => {
    render(<Inspector />);
    const level = screen.getByRole("region", { name: "Level" });
    expect(level).toHaveTextContent("Ground floor");
    expect(level).toHaveTextContent("0 mm");
    expect(level).toHaveTextContent("2700 mm");
    act(() =>
      state().commitPlan({ ...sample.plan, preferences: { ...sample.plan.preferences, lengthUnit: "m" } }),
    );
    expect(screen.getByRole("region", { name: "Level" })).toHaveTextContent("2.70 m");
  });

  it("lists the selected objects", () => {
    render(<Inspector />);
    act(() => state().select([{ kind: "face", id: "wall-face-1" }]));
    expect(screen.getByText("wall-face-1")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Level" })).not.toBeInTheDocument();
  });
});
