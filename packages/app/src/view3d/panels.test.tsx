import { createMemoryFolder, createProjectFromSample } from "@wirepath/engine";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { Workbench } from "../workbench/Workbench.tsx";
import { openingOptions } from "../tools/opening/state.ts";
import { resetView3d, view3dStore } from "./view3dStore.ts";

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
beforeEach(() => {
  resetView3d();
  state().closeProject();
  state().openProject(sample);
});

const toggle = (name: "2D" | "3D") =>
  within(screen.getByRole("group", { name: "Panels" })).getByRole("button", { name });
const plan2d = () => screen.queryByTestId("panel-2d");
const view3d = () => screen.queryByTestId("panel-3d");
const altDigit = (digit: 2 | 3) =>
  // On a Mac Alt+2 types "™": the key is read by its code.
  fireEvent.keyDown(document, { key: digit === 2 ? "™" : "£", code: `Digit${digit}`, altKey: true });

describe("2D and 3D panels", () => {
  it("opens with both panels on, 2D on the left of a divider", () => {
    render(<Workbench />);
    expect(toggle("2D")).toHaveAttribute("aria-pressed", "true");
    expect(toggle("3D")).toHaveAttribute("aria-pressed", "true");
    const stage = screen.getByRole("main");
    const children = [...stage.children].map((c) => c.getAttribute("data-testid") ?? c.getAttribute("role"));
    expect(children).toEqual(["panel-2d", "separator", "panel-3d"]);
  });

  it("turns a panel off and on with its toggle", async () => {
    render(<Workbench />);
    await userEvent.click(toggle("3D"));
    expect(view3d()).not.toBeInTheDocument();
    expect(screen.queryByRole("separator", { name: "Resize the 2D and 3D panels" })).not.toBeInTheDocument();
    expect(plan2d()).toBeInTheDocument();
    await userEvent.click(toggle("3D"));
    expect(view3d()).toBeInTheDocument();
  });

  it("keeps one panel on: turning off the last one switches to the other", async () => {
    render(<Workbench />);
    await userEvent.click(toggle("3D"));
    await userEvent.click(toggle("2D"));
    expect(plan2d()).not.toBeInTheDocument();
    expect(view3d()).toBeInTheDocument();
    expect(toggle("2D")).toHaveAttribute("aria-pressed", "false");
    expect(toggle("3D")).toHaveAttribute("aria-pressed", "true");
  });

  it("toggles 2D with Alt+2 and 3D with Alt+3, read by the key's code", () => {
    render(<Workbench />);
    altDigit(3);
    expect(view3d()).not.toBeInTheDocument();
    altDigit(3);
    expect(view3d()).toBeInTheDocument();
    altDigit(2);
    expect(plan2d()).not.toBeInTheDocument();
    altDigit(2);
    expect(plan2d()).toBeInTheDocument();
  });

  it("lists Alt+2 and Alt+3 in the shortcut sheet", () => {
    render(<Workbench />);
    act(() => state().setShortcutsOpen(true));
    const sheet = screen.getByRole("dialog", { name: "Keyboard shortcuts" });
    expect(within(sheet).getByText("Show or hide the 2D plan")).toBeInTheDocument();
    expect(within(sheet).getByText("Show or hide the 3D view")).toBeInTheDocument();
    expect(within(sheet).getByText(/Alt\+2|⌥2/)).toBeInTheDocument();
    expect(within(sheet).getByText(/Alt\+3|⌥3/)).toBeInTheDocument();
  });

  it("shows the 3D rail and the camera hint while 2D is off", async () => {
    render(<Workbench />);
    expect(screen.getByRole("navigation", { name: "Tools" })).toBeInTheDocument();
    await userEvent.click(toggle("2D"));
    expect(screen.queryByRole("navigation", { name: "Tools" })).not.toBeInTheDocument();
    const rail = screen.getByRole("navigation", { name: "3D view" });
    expect(within(rail).getByText("View only. Editing is in 2D.")).toBeInTheDocument();
    for (const name of ["Oblique", "Top", "Front", "Frame"])
      expect(within(rail).getByRole("button", { name })).toBeInTheDocument();
    const status = screen.getByRole("contentinfo");
    expect(within(status).getByText(/drag orbits/i)).toBeInTheDocument();
    expect(within(status).queryByText(/1 m =/)).not.toBeInTheDocument();
    await userEvent.click(within(rail).getByRole("button", { name: "Show 2D" }));
    expect(plan2d()).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Tools" })).toBeInTheDocument();
  });

  it("shows the presets and Frame in the 3D panel header while 2D is on", () => {
    render(<Workbench />);
    const header = screen.getByRole("toolbar", { name: "3D camera" });
    for (const name of ["Oblique", "Top", "Front", "Frame"])
      expect(within(header).getByRole("button", { name })).toBeInTheDocument();
  });

  it("turns 2D back on when a tool key arms a 2D tool", async () => {
    render(<Workbench />);
    await userEvent.click(toggle("2D"));
    expect(plan2d()).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: "o", code: "KeyO" });
    expect(state().tool).toBe("opening");
    expect(plan2d()).toBeInTheDocument();
  });

  it("keeps F as the swing flip while placing an Opening with both panels on", () => {
    render(<Workbench />);
    fireEvent.keyDown(document, { key: "o", code: "KeyO" });
    expect(state().tool).toBe("opening");
    openingOptions.getState().setSwing("face");
    const frameRequest = view3dStore.getState().frameRequest;
    fireEvent.keyDown(document, { key: "f", code: "KeyF" });
    expect(openingOptions.getState().swing).toBe("partner");
    expect(view3dStore.getState().frameRequest).toBe(frameRequest);
  });
});

describe("3D header: Show Levels up to … and Roof", () => {
  it("shows them with 2D on and off, and keeps the choice in the session store", async () => {
    render(<Workbench />);
    const header = () => screen.getByRole("toolbar", { name: "3D camera" });
    await userEvent.click(within(header()).getByRole("button", { name: "Roof" }));
    expect(view3dStore.getState().roof).toBe(false);
    await userEvent.click(toggle("2D"));
    expect(plan2d()).not.toBeInTheDocument();
    const select = within(header()).getByLabelText("Show Levels up to");
    expect(select).toHaveValue("");
    const ground = state().plan!.levels[0]!;
    await userEvent.selectOptions(select, ground.id);
    expect(view3dStore.getState().upTo).toBe(ground.id);
    expect(within(header()).getByRole("button", { name: "Roof" })).toHaveAttribute("aria-pressed", "false");
  });

  it("is not changed by the 2D active Level", () => {
    render(<Workbench />);
    const first = state().plan!.levels[0]!.id;
    view3dStore.getState().setUpTo(first);
    act(() => state().setActiveLevel(first));
    expect(view3dStore.getState()).toMatchObject({ upTo: first, roof: true });
  });
});
