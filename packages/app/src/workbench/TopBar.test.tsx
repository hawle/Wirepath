import { createMemoryFolder, createProjectFromSample } from "@wirepath/engine";
import { act, render, screen, waitFor } from "@testing-library/react";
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
      counters: { ...sample.plan.counters, level: 2 },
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

  it("switches the length unit from the project menu, changing what is shown and nothing stored", async () => {
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: /Sample house/ }));
    expect(await screen.findByRole("menuitemradio", { name: "mm" })).toBeChecked();
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "m" }));
    expect(state().plan!.preferences.lengthUnit).toBe("m");

    await userEvent.click(screen.getByRole("button", { name: /Ground floor|First floor/ }));
    expect(await screen.findByRole("menuitem", { name: /First floor\s*2\.70 m/ })).toBeInTheDocument();
    expect(state().plan!.levels[1]!.elevationMm).toBe(2700);

    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: /Sample house/ }));
    expect(await screen.findByRole("menuitemradio", { name: "m" })).toBeChecked();
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "cm" }));
    await userEvent.click(screen.getByRole("button", { name: /Ground floor|First floor/ }));
    expect(await screen.findByRole("menuitem", { name: /First floor\s*270 cm/ })).toBeInTheDocument();
  });

  it("opens the Routing settings from the project menu", async () => {
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: /Sample house/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Routing settings…" }));
    expect(await screen.findByRole("dialog", { name: "Routing settings" })).toBeInTheDocument();
  });

  it("closes the project from the project menu", async () => {
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: /Sample house|Edited/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Close project" }));
    expect(state().plan).toBeNull();
  });

  it("renames the project from the project menu, and undo brings the old name back", async () => {
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: /Sample house/ }));
    const field = await screen.findByRole("textbox", { name: "Project name" });
    expect(field).toHaveValue("Sample house");
    await userEvent.clear(field);
    await userEvent.type(field, "  Lake cabin {Enter}");
    expect(state().plan!.name).toBe("Lake cabin");
    expect(screen.getByRole("button", { name: /Lake cabin/ })).toBeInTheDocument();

    act(() => state().undo());
    expect(state().plan!.name).toBe("Sample house");
  });

  it("keeps the project name when the field is emptied or Esc is pressed", async () => {
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: /Sample house/ }));
    const field = await screen.findByRole("textbox", { name: "Project name" });
    await userEvent.clear(field);
    await userEvent.type(field, "{Enter}");
    expect(state().plan!.name).toBe("Sample house");
    await userEvent.type(field, " draft{Escape}");
    expect(state().plan!.name).toBe("Sample house");
  });

  it("switches Level and goes into the attic from the Level menu", async () => {
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: /Ground floor|First floor/ }));
    expect(await screen.findByRole("menuitem", { name: /Ground floor/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: /First floor, attic/ }));
    expect(state().activeLevelId).toBe("level-2");
    expect(state().mode).toBe("attic");
    expect(screen.getByRole("button", { name: /Ground floor|First floor/ })).toHaveTextContent(
      "First floor, attic",
    );
    // The menu animates out; under a full parallel run that can take longer than waitFor's 1 s.
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument(), { timeout: 5000 });
  });

  it("lists the Levels sorted by elevation, whatever order the Plan keeps them in", async () => {
    const plan = state().plan!;
    act(() => state().commitPlan({ ...plan, levels: [...plan.levels].reverse() }));
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: /Ground floor|First floor/ }));
    const names = (await screen.findAllByRole("menuitem")).map(
      (item) => item.querySelector("span")?.textContent,
    );
    expect(names).toEqual(["Ground floor", "First floor", "First floor, attic", "Add Level above"]);
  });

  it("adds a Level above the top one, goes to it, and undoes in one step", async () => {
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: /Ground floor|First floor/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Add Level above/ }));
    // The menu animates out; under a full parallel run that can take longer than waitFor's 1 s.
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument(), { timeout: 5000 });
    const plan = state().plan!;
    expect(plan.levels).toHaveLength(3);
    const added = plan.levels[2]!;
    expect(added).toMatchObject({ name: "Level 3", elevationMm: 5400 });
    expect(state().activeLevelId).toBe(added.id);
    expect(screen.getByRole("button", { name: /Level 3/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(state().plan!.levels).toHaveLength(2);
  });

  it("offers the attic only above the top Level", async () => {
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: /Ground floor|First floor/ }));
    expect(screen.queryByRole("menuitem", { name: /Ground floor, attic/ })).not.toBeInTheDocument();
  });

  it("closes the menu with Escape", async () => {
    render(<TopBar />);
    const trigger = screen.getByRole("button", { name: /Ground floor|First floor/ });
    await userEvent.click(trigger);
    // Wait for the menu to be open before pressing Escape. The old test pressed Escape at
    // once: the menu often wasn't open yet (so the test passed without closing anything), and
    // when it opened late the press was lost and the test hung until its timeout.
    await screen.findByRole("menu");
    await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "true"));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "false"));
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
