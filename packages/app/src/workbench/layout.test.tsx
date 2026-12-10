import { createMemoryFolder, createProjectFromSample } from "@wirepath/engine";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { resetView3d, view3dStore } from "../view3d/view3dStore.ts";
import { layoutStore, resetLayout } from "./layoutStore.ts";
import { openingOptions } from "../tools/opening/state.ts";
import { Workbench } from "./Workbench.tsx";

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
beforeEach(() => {
  resetView3d();
  resetLayout();
  state().closeProject();
  state().openProject(sample);
});

const plan2d = () => screen.queryByTestId("panel-2d");
const view3d = () => screen.queryByTestId("panel-3d");
const tab = (name: string) => screen.getByRole("tab", { name });
const layout = (name: "Plan" | "Both" | "3D") =>
  within(screen.getByRole("group", { name: "Plan or 3D" })).getByRole("button", { name });

describe("main tabs", () => {
  it("opens on Plan, with Circuits, Circuit diagram and BOM beside it", () => {
    render(<Workbench />);
    expect(tab("Plan")).toHaveAttribute("aria-selected", "true");
    expect(tab("Circuits")).toHaveAttribute("aria-selected", "false");
    expect(tab("Circuit diagram")).toHaveAttribute("aria-selected", "false");
    expect(tab("BOM")).toHaveAttribute("aria-selected", "false");
    expect(plan2d()).toBeInTheDocument();
  });

  it("gives Circuits, Circuit diagram and BOM the whole page, and back to Plan", async () => {
    render(<Workbench />);
    await userEvent.click(tab("Circuits"));
    expect(screen.getByRole("tabpanel", { name: "Circuits" })).toBeInTheDocument();
    expect(plan2d()).not.toBeInTheDocument();
    expect(view3d()).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Tools" })).not.toBeInTheDocument();
    await userEvent.click(tab("Circuit diagram"));
    expect(screen.getByRole("tabpanel", { name: "Circuit diagram" })).toBeInTheDocument();
    await userEvent.click(tab("BOM"));
    expect(screen.getByRole("tabpanel", { name: "BOM" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Bill of materials" })).toBeInTheDocument();
    await userEvent.click(tab("Plan"));
    expect(plan2d()).toBeInTheDocument();
  });

  it("goes back to Plan when a drawing tool is armed by its key", async () => {
    render(<Workbench />);
    await userEvent.click(tab("Circuits"));
    fireEvent.keyDown(document, { key: "o", code: "KeyO" });
    expect(state().tool).toBe("opening");
    expect(tab("Plan")).toHaveAttribute("aria-selected", "true");
  });
});

describe("Plan | Both | 3D", () => {
  it("opens on Both: 2D on the left of the divider, 3D on the right", () => {
    render(<Workbench />);
    expect(layout("Both")).toHaveAttribute("aria-pressed", "true");
    const stage = screen.getByRole("main");
    const children = [...stage.children].map((c) => c.getAttribute("data-testid") ?? c.getAttribute("role"));
    expect(children).toEqual(["panel-2d", "separator", "panel-3d"]);
  });

  it("shows only the plan, only 3D, or both", async () => {
    render(<Workbench />);
    await userEvent.click(layout("Plan"));
    expect(plan2d()).toBeInTheDocument();
    expect(view3d()).not.toBeInTheDocument();
    expect(screen.queryByRole("separator", { name: "Resize the 2D and 3D panels" })).not.toBeInTheDocument();
    await userEvent.click(layout("3D"));
    expect(plan2d()).not.toBeInTheDocument();
    expect(view3d()).toBeInTheDocument();
    expect(layout("3D")).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(layout("Both"));
    expect(plan2d()).toBeInTheDocument();
    expect(view3d()).toBeInTheDocument();
  });

  it("keeps the tool rail in 3D, and arming a drawing tool brings the plan back", async () => {
    render(<Workbench />);
    await userEvent.click(layout("3D"));
    expect(screen.getByRole("navigation", { name: "Tools" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "o", code: "KeyO" });
    expect(plan2d()).toBeInTheDocument();
  });

  it("shows the 3D help text in the status bar while only 3D is shown", async () => {
    render(<Workbench />);
    await userEvent.click(layout("3D"));
    expect(
      within(screen.getByRole("contentinfo")).getByText(
        "3D view: drag orbits, right-drag or Shift-drag pans, scroll zooms. Click a run to edit its route; drawing is in 2D.",
      ),
    ).toBeInTheDocument();
  });

  it("has no 2D / 3D keys any more: Alt+2 and Alt+3 do nothing", () => {
    render(<Workbench />);
    fireEvent.keyDown(document, { key: "£", code: "Digit3", altKey: true });
    fireEvent.keyDown(document, { key: "™", code: "Digit2", altKey: true });
    expect(view3dStore.getState()).toMatchObject({ show2d: true, show3d: true });
    act(() => state().setShortcutsOpen(true));
    const sheet = screen.getByRole("dialog", { name: "Keyboard shortcuts" });
    expect(within(sheet).queryByText("Show or hide the 3D view")).not.toBeInTheDocument();
    expect(within(sheet).queryByText(/Alt\+3|⌥3/)).not.toBeInTheDocument();
  });

  it("has no 3D rail, and the Inspector is a drawer that can be closed", async () => {
    render(<Workbench />);
    await userEvent.click(layout("3D"));
    expect(screen.queryByRole("navigation", { name: "3D view" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Inspector" }));
    await userEvent.click(screen.getByRole("button", { name: "Close the Inspector" }));
    expect(screen.queryByRole("complementary", { name: "Inspector" })).not.toBeInTheDocument();
  });
});

const inspector = () => screen.queryByRole("complementary", { name: "Inspector" });
const firstRoom = () => state().plan!.spaces.find((s) => s.kind === "room")!;

describe("the Inspector drawer", () => {
  const close = async () => {
    await userEvent.click(screen.getByRole("button", { name: "Inspector" }));
    await userEvent.click(screen.getByRole("button", { name: "Close the Inspector" }));
  };

  it("starts closed, so the plan has the full width", () => {
    render(<Workbench />);
    expect(inspector()).not.toBeInTheDocument();
  });

  it("opens from the Inspector button with nothing selected, showing the idle sections", async () => {
    render(<Workbench />);
    await userEvent.click(screen.getByRole("button", { name: "Inspector" }));
    expect(within(inspector()!).getByRole("region", { name: "Level" })).toBeInTheDocument();
  });

  it("opens again when something is selected", async () => {
    render(<Workbench />);
    await close();
    expect(inspector()).not.toBeInTheDocument();
    act(() => state().select([{ kind: "space", id: firstRoom().id }]));
    expect(inspector()).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Inspector" })).toBeInTheDocument();
  });

  it("opens again when a drawing tool is armed, with the tool's section in it", async () => {
    render(<Workbench />);
    await close();
    fireEvent.keyDown(document, { key: "o", code: "KeyO" });
    expect(within(inspector()!).getByRole("heading", { name: "Opening" })).toBeInTheDocument();
  });

  it("stays closed for Select and Pan", async () => {
    render(<Workbench />);
    await close();
    act(() => state().setTool("pan"));
    act(() => state().setTool("select"));
    expect(inspector()).not.toBeInTheDocument();
  });

  it("closes with its ×; Esc and clearing the selection leave it open", async () => {
    render(<Workbench />);
    act(() => state().select([{ kind: "space", id: firstRoom().id }]));
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    expect(state().selection).toEqual([]);
    expect(inspector()).toBeInTheDocument();
    await close();
    expect(inspector()).not.toBeInTheDocument();
  });

  it("leaves focus where it was when it opens", async () => {
    render(<Workbench />);
    await close();
    const before = document.activeElement;
    act(() => state().select([{ kind: "space", id: firstRoom().id }]));
    expect(document.activeElement).toBe(before);
  });
});

const peek = () => screen.getByRole("toolbar", { name: "View controls" });

describe("the bottom drawer's peek", () => {
  it("holds Roof (off when the plan first opens), Isolate and Show Levels up to …", async () => {
    render(<Workbench />);
    const roof = within(peek()).getByRole("button", { name: "Roof" });
    expect(roof).toHaveAttribute("aria-pressed", "false");
    expect(within(peek()).getByRole("button", { name: "Isolate" })).toBeDisabled();
    const ground = state().plan!.levels[0]!;
    await userEvent.selectOptions(within(peek()).getByLabelText("Show Levels up to"), ground.id);
    expect(view3dStore.getState().upTo).toBe(ground.id);
    await userEvent.click(roof);
    expect(view3dStore.getState().roof).toBe(true);
  });

  it("stays with the plan on Plan, Both and 3D, and is not on the other tabs", async () => {
    render(<Workbench />);
    await userEvent.click(layout("3D"));
    expect(within(peek()).getByRole("button", { name: "Roof" })).toBeInTheDocument();
    await userEvent.click(tab("Circuits"));
    expect(screen.queryByRole("toolbar", { name: "View controls" })).not.toBeInTheDocument();
  });

  it("keeps Roof as it was when the project is opened again in the session", async () => {
    const { unmount } = render(<Workbench />);
    await userEvent.click(within(peek()).getByRole("button", { name: "Roof" }));
    unmount();
    state().closeProject();
    state().openProject(sample);
    render(<Workbench />);
    expect(within(peek()).getByRole("button", { name: "Roof" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("the Circuit legend in the bottom drawer", () => {
  it("peeks as a line, opens to the legend, and the legend hides a Circuit", async () => {
    render(<Workbench />);
    expect(within(peek()).getByTestId("legend-summary")).toHaveTextContent(/^all \d+ shown$/);
    expect(layoutStore.getState().drawerOpen).toBe(false);
    await userEvent.click(within(peek()).getByRole("button", { name: "Circuits" }));
    expect(layoutStore.getState().drawerOpen).toBe(true);
    const legend = within(screen.getByRole("region", { name: "Circuit legend" }));
    await userEvent.click(legend.getAllByRole("button", { pressed: true })[0]!);
    expect(within(peek()).getByTestId("legend-summary")).toHaveTextContent(/^\d+ of \d+ shown$/);
  });

  it("does not open while Routes is off", async () => {
    render(<Workbench />);
    await userEvent.click(within(peek()).getByRole("button", { name: "Routes" }));
    expect(screen.queryByRole("button", { name: "Circuits" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Circuit legend" })).not.toBeInTheDocument();
    await userEvent.click(within(peek()).getByRole("button", { name: "Routes" }));
  });
});

const camera = () => screen.getByRole("toolbar", { name: "3D camera" });

describe("the 3D camera row", () => {
  it("is ISO ▾ / Top / Front, and ISO repeats the last isometric view chosen", async () => {
    render(<Workbench />);
    for (const name of ["Top", "Front"])
      expect(within(camera()).getByRole("button", { name })).toBeInTheDocument();
    expect(within(camera()).queryByRole("button", { name: "Frame" })).not.toBeInTheDocument();
    expect(within(camera()).getByRole("button", { name: "ISO SE" })).toBeInTheDocument();
    await userEvent.click(within(camera()).getByRole("button", { name: "Isometric views" }));
    await screen.findByRole("menuitemradio", { name: /^SW/ });
    expect(screen.getAllByRole("menuitemradio").map((i) => i.textContent?.slice(0, 2))).toEqual([
      "SW",
      "SE",
      "NE",
      "NW",
    ]);
    await userEvent.click(screen.getByRole("menuitemradio", { name: /^NW/ }));
    expect(view3dStore.getState().presetRequest?.preset).toBe("nw");
    await userEvent.click(within(camera()).getByRole("button", { name: "Top" }));
    expect(view3dStore.getState().presetRequest?.preset).toBe("top");
    await userEvent.click(within(camera()).getByRole("button", { name: "ISO NW" }));
    expect(view3dStore.getState().presetRequest?.preset).toBe("nw");
  });

  it("shows with only 3D too", async () => {
    render(<Workbench />);
    await userEvent.click(layout("3D"));
    expect(within(camera()).getByRole("button", { name: "ISO SE" })).toBeInTheDocument();
  });
});

const veil = () => screen.queryByTestId("isolate-veil");

describe("Isolate a room", () => {
  it("isolates the selected room: a veil over the rest of the plan, until pressed again", async () => {
    render(<Workbench />);
    const room = firstRoom();
    act(() => state().select([{ kind: "space", id: room.id }]));
    const isolate = within(peek()).getByRole("button", { name: `Isolate ${room.name}` });
    expect(veil()).not.toBeInTheDocument();
    await userEvent.click(isolate);
    const on = within(peek()).getByRole("button", { name: `Isolated: ${room.name}` });
    expect(on).toHaveAttribute("aria-pressed", "true");
    expect(veil()).toBeInTheDocument();
    // It stays isolated when the selection changes.
    act(() => state().clearSelection());
    expect(veil()).toBeInTheDocument();
    await userEvent.click(within(peek()).getByRole("button", { name: `Isolated: ${room.name}` }));
    expect(veil()).not.toBeInTheDocument();
    expect(within(peek()).getByRole("button", { name: "Isolate" })).toBeDisabled();
  });

  it("isolates the selected device's room", async () => {
    render(<Workbench />);
    const device = state().plan!.devices.find((d) =>
      state().plan!.spaces.some((s) => s.id === d.spaceId && s.kind === "room"),
    )!;
    const room = state().plan!.spaces.find((s) => s.id === device.spaceId)!;
    act(() => state().select([{ kind: "device", id: device.id }]));
    await userEvent.click(within(peek()).getByRole("button", { name: `Isolate ${room.name}` }));
    expect(veil()).toBeInTheDocument();
  });

  it("shows nothing isolated once the room is gone (an Undo can take it away)", () => {
    render(<Workbench />);
    act(() => layoutStore.getState().setIsolate({ kind: "room", spaceId: "space-gone" }));
    expect(veil()).not.toBeInTheDocument();
    expect(within(peek()).getByRole("button", { name: "Isolate" })).toHaveAttribute("aria-pressed", "false");
  });
});

describe("kept from Milestone 3", () => {
  it("keeps F as the swing flip while placing an Opening with both panes on", () => {
    render(<Workbench />);
    fireEvent.keyDown(document, { key: "o", code: "KeyO" });
    openingOptions.getState().setSwing("face");
    const frameRequest = view3dStore.getState().frameRequest;
    fireEvent.keyDown(document, { key: "f", code: "KeyF" });
    expect(openingOptions.getState().swing).toBe("partner");
    expect(view3dStore.getState().frameRequest).toBe(frameRequest);
  });

  it("does not change Show Levels up to … with the 2D active Level", () => {
    render(<Workbench />);
    const first = state().plan!.levels[0]!.id;
    view3dStore.getState().setUpTo(first);
    act(() => state().setActiveLevel(first));
    expect(view3dStore.getState()).toMatchObject({ upTo: first, roof: false });
  });
});
