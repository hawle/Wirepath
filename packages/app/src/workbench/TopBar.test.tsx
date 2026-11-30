import { createMemoryFolder, createProjectFromSample } from "@wirepath/engine";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { TopBar } from "./TopBar.tsx";

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
beforeEach(() => {
  state().closeProject();
  state().openProject({
    ...sample,
    plan: {
      ...sample.plan,
      levels: [
        ...sample.plan.levels,
        {
          id: "level-2",
          name: "First floor",
          elevationMm: 2700,
          ceilingHeightMm: 2700,
          atticCablePlaneMm: 2950,
        },
      ],
    },
  });
});

describe("top bar", () => {
  it("shows the project name and the active Level", () => {
    render(<TopBar />);
    expect(screen.getByRole("button", { name: /Sample house|Edited/ })).toHaveTextContent("Sample house");
    expect(screen.getByRole("button", { name: /Ground floor|First floor/ })).toHaveTextContent(
      "Ground floor",
    );
  });

  it("closes the project from the project menu", async () => {
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: /Sample house|Edited/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Close project" }));
    expect(state().plan).toBeNull();
  });

  it("switches Level and goes into the attic from the Level menu", async () => {
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: /Ground floor|First floor/ }));
    expect(screen.getByRole("menuitem", { name: /Ground floor/ })).toHaveAttribute("aria-current", "true");
    await userEvent.click(screen.getByRole("menuitem", { name: /First floor, attic/ }));
    expect(state().activeLevelId).toBe("level-2");
    expect(state().mode).toBe("attic");
    expect(screen.getByRole("button", { name: /Ground floor|First floor/ })).toHaveTextContent(
      "First floor, attic",
    );
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("offers the attic only above the top Level", async () => {
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: /Ground floor|First floor/ }));
    expect(screen.queryByRole("menuitem", { name: /Ground floor, attic/ })).not.toBeInTheDocument();
  });

  it("closes the menu with Escape", async () => {
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: /Ground floor|First floor/ }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("undoes and redoes from its buttons, which are off when there is nothing to do", async () => {
    render(<TopBar />);
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Redo" })).toBeDisabled();
    act(() => state().commitPlan({ ...state().plan!, name: "Edited" }));
    expect(screen.getByRole("button", { name: /Sample house|Edited/ })).toHaveTextContent("Edited");
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(state().plan?.name).toBe("Sample house");
    expect(screen.getByRole("button", { name: "Redo" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Redo" }));
    expect(state().plan?.name).toBe("Edited");
  });

  it("opens the shortcut sheet", async () => {
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: /Shortcuts/ }));
    expect(state().shortcutsOpen).toBe(true);
  });
});
