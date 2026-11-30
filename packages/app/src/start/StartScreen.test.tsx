import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { StartScreen } from "./StartScreen.tsx";

beforeEach(() => sessionStore.getState().closeProject());

describe("start screen", () => {
  it("offers a new project, empty or from the sample house", () => {
    render(<StartScreen />);
    expect(screen.getByRole("heading", { name: "New project" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Empty" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "From the sample house" })).toBeInTheDocument();
  });

  it("opens the sample house with its Wall faces and rooms", async () => {
    render(<StartScreen />);
    await userEvent.click(screen.getByRole("button", { name: "From the sample house" }));
    await waitFor(() => expect(sessionStore.getState().plan).not.toBeNull());
    const plan = sessionStore.getState().plan!;
    expect(plan.name).toBe("Sample house");
    expect(plan.wallFaces).toHaveLength(13);
    expect(plan.spaces.filter((s) => s.kind === "room")).toHaveLength(9);
    expect(sessionStore.getState().activeLevelId).toBe("level-1");
  });

  it("opens an empty project with one Level and nothing drawn", async () => {
    render(<StartScreen />);
    await userEvent.click(screen.getByRole("button", { name: "Empty" }));
    await waitFor(() => expect(sessionStore.getState().plan).not.toBeNull());
    const plan = sessionStore.getState().plan!;
    expect(plan.levels).toHaveLength(1);
    expect(plan.levels[0]).toMatchObject({ name: "Ground floor", elevationMm: 0 });
    expect(plan.wallFaces).toHaveLength(0);
    expect(plan.spaces.filter((s) => s.kind === "room")).toHaveLength(0);
    expect(sessionStore.getState().activeLevelId).toBe(plan.levels[0]!.id);
  });
});
