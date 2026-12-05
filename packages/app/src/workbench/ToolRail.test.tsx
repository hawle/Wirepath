import { createMemoryFolder, createProjectFromSample } from "@wirepath/engine";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { ToolRail } from "./ToolRail.tsx";

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
beforeEach(() => {
  state().closeProject();
  state().openProject(sample);
});

describe("tool rail", () => {
  it("lists the floor tools with their keys", () => {
    render(<ToolRail />);
    const rail = screen.getByRole("navigation", { name: "Tools" });
    const names = within(rail)
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual([
      "Select",
      "Pan",
      "Calibrate",
      "Wall face",
      "Rectangle room",
      "Room divider",
      "Room",
      "Opening",
      "Device",
      "Box",
    ]);
    expect(screen.getByRole("button", { name: "Wall face" })).toHaveAttribute("aria-keyshortcuts", "W");
    expect(screen.getByRole("button", { name: "Select" })).toHaveTextContent("V");
  });

  it("arms the tool that is clicked and shows which is armed", async () => {
    render(<ToolRail />);
    expect(screen.getByRole("button", { name: "Select" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Opening" }));
    expect(state().tool).toBe("opening");
    expect(screen.getByRole("button", { name: "Opening" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Select" })).toHaveAttribute("aria-pressed", "false");
  });

  it("lists the attic tools in Attic mode, without the floor tools", () => {
    render(<ToolRail />);
    act(() => state().setMode("attic"));
    expect(screen.getByRole("button", { name: "Eave face" })).toHaveAttribute("aria-keyshortcuts", "E");
    expect(screen.getByRole("button", { name: "Keep-out area" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Wall face" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Device" })).not.toBeInTheDocument();
  });
});
