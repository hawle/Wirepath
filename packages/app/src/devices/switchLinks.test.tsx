import { applyEdit, createMemoryFolder, createProject, switchLinks, type Project } from "@wirepath/engine";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../keymap/useGlobalKeys.ts";
import { sessionStore } from "../session/store.ts";
import { Inspector } from "../workbench/Inspector.tsx";
import { StatusBar } from "../workbench/StatusBar.tsx";

/**
 * One Level (ceiling 2700) with two rooms side by side behind a 200 mm partition:
 * - the Kitchen, x 0..4000, y 0..3000 (inner faces wall-face-1..4 clockwise from the top), with a
 *   2-gang switch (device-1, bottom face at 500), two ceiling lights (device-2 at 1000,1500 and
 *   device-3 at 3000,1500) and a socket (device-5, top face at 2000);
 * - the Hall, x 4200..7000 (wall-face-5..8), with one ceiling light (device-4 at 5600,1500) and no
 *   switch.
 * Gang 1 of the switch turns on both Kitchen lights (proposed); gang 2 turns on nothing.
 */
let project: Project;
beforeAll(async () => {
  project = await createProject(createMemoryFolder(), { name: "House" });
  project.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
  const ring = (x0: number, y0: number, x1: number, y1: number) => [
    { a: { x: x0, y: y0 }, b: { x: x1, y: y0 } },
    { a: { x: x1, y: y0 }, b: { x: x1, y: y1 } },
    { a: { x: x1, y: y1 }, b: { x: x0, y: y1 } },
    { a: { x: x0, y: y1 }, b: { x: x0, y: y0 } },
  ];
  let plan = applyEdit(project.plan, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [...ring(0, 0, 4000, 3000), ...ring(4200, 0, 7000, 3000), ...ring(-200, -200, 7200, 3200)],
  });
  plan = applyEdit(plan, {
    type: "addRoom",
    levelId: "level-1",
    point: { x: 2000, y: 1500 },
    name: "Kitchen",
  });
  plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: { x: 5600, y: 1500 }, name: "Hall" });
  plan = applyEdit(plan, {
    type: "addDevice",
    deviceType: "switch",
    mount: "wall",
    wallFaceId: "wall-face-3",
    offsetMm: 500,
  });
  plan = applyEdit(plan, {
    type: "updateDevice",
    deviceId: "device-1",
    changes: { overrides: { gangs: 2 } },
  });
  for (const position of [
    { x: 1000, y: 1500 },
    { x: 3000, y: 1500 },
    { x: 5600, y: 1500 },
  ])
    plan = applyEdit(plan, {
      type: "addDevice",
      deviceType: "light-ceiling",
      mount: "ceiling",
      levelId: "level-1",
      position,
    });
  plan = applyEdit(plan, {
    type: "addDevice",
    deviceType: "socket",
    mount: "wall",
    wallFaceId: "wall-face-1",
    offsetMm: 2000,
  });
  project.setPlan(plan);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

const state = () => sessionStore.getState();

function Editor() {
  useGlobalKeys();
  return (
    <>
      <PlanCanvas />
      <Inspector />
      <StatusBar />
    </>
  );
}

beforeEach(() => {
  state().closeProject();
  state().openProject(project);
  sessionStore.setState({ view: { scale: 0.1, x: 0, y: 0 }, needsFit: false });
  state().setTool("select");
  act(() => state().select([{ kind: "device", id: "device-1" }]));
});

const links = () => screen.getByRole("region", { name: "Switch links" });
/** The lights listed for the gang on show, as "type · room". */
const listed = () =>
  within(links())
    .queryAllByRole("listitem")
    .map((li) => li.textContent);

describe("the Switch links of a selected switch in the Inspector", () => {
  it("lists the lights each gang turns on; the gang chips switch the list", async () => {
    render(<Editor />);
    expect(within(links()).getByRole("button", { name: "Gang 1" })).toHaveAttribute("aria-pressed", "true");
    expect(listed()).toEqual(["Ceiling light 1Kitchen", "Ceiling light 2Kitchen"]);
    await userEvent.click(within(links()).getByRole("button", { name: "Gang 2" }));
    expect(listed()).toEqual([]);
    expect(within(links()).getByText("Gang 2 turns on no light.")).toBeInTheDocument();
    expect(switchLinks(state().plan!).get("device-1:2")!.lightIds).toEqual([]);
  });

  it("Unlink and Add light each change the gang's link, locked, as one undo step", async () => {
    render(<Editor />);
    const link = () => switchLinks(state().plan!).get("device-1:1");
    const addLight = () => within(links()).getByRole("combobox", { name: "Add light" });
    /** The Add light choices, as "room: light". */
    const choices = () =>
      within(addLight())
        .queryAllByRole("group")
        .flatMap((g) =>
          within(g)
            .getAllByRole("option")
            .map((o) => `${g.getAttribute("label")}: ${o.textContent}`),
        );
    // Both Kitchen lights are on gang 1 already: only the Hall's is left to add.
    expect(choices()).toEqual(["Hall: Ceiling light"]);

    await userEvent.click(within(links()).getByRole("button", { name: "Unlink Ceiling light 1, Kitchen" }));
    expect(link()).toEqual({ lightIds: ["device-3"], locked: true });
    expect(listed()).toEqual(["Ceiling light 2Kitchen"]);
    expect(choices()).toEqual(["Kitchen: Ceiling light 1", "Hall: Ceiling light"]);

    await userEvent.selectOptions(addLight(), "Ceiling light");
    expect(link()).toEqual({ lightIds: ["device-3", "device-4"], locked: true });
    expect(listed()).toEqual(["Ceiling light 2Kitchen", "Ceiling lightHall"]);

    act(() => state().undo());
    expect(link()).toEqual({ lightIds: ["device-3"], locked: true });
    act(() => state().undo());
    expect(link()).toEqual({ lightIds: ["device-2", "device-3"], locked: false });
  });

  it("Pick on plan: a click on a light links or unlinks it in one undo step, the switch stays selected; Esc ends it", async () => {
    render(<Editor />);
    const canvas = () => screen.getByRole("img", { name: "Ground floor plan" });
    /** A click on the plan at (x, y) mm (the view is 0.1 px per mm from the origin). */
    const click = (x: number, y: number) => {
      const at = { button: 0, pointerId: 1, clientX: x / 10, clientY: y / 10 };
      fireEvent.pointerMove(canvas(), at);
      fireEvent.pointerDown(canvas(), at);
      fireEvent.pointerUp(canvas(), at);
    };
    const gang = (n: number) => switchLinks(state().plan!).get(`device-1:${n}`)!.lightIds;
    const switchOnly = [{ kind: "device", id: "device-1" }];

    await userEvent.click(within(links()).getByRole("button", { name: "Pick on plan" }));
    expect(within(links()).getByRole("button", { name: "Done" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("contentinfo")).toHaveTextContent(/link or unlink it for gang 1/);

    click(5600, 1500); // the Hall's light: linked
    expect(gang(1)).toEqual(["device-2", "device-3", "device-4"]);
    click(1000, 1500); // Kitchen light 1: unlinked
    expect(gang(1)).toEqual(["device-3", "device-4"]);
    expect(state().selection).toEqual(switchOnly);

    // Anything but a light does nothing: the socket, the floor.
    const before = state().plan;
    click(2000, 40);
    click(2000, 2500);
    expect(state().plan).toBe(before);
    expect(state().selection).toEqual(switchOnly);

    act(() => state().undo());
    expect(gang(1)).toEqual(["device-2", "device-3", "device-4"]);
    act(() => state().redo());

    // Picking follows the gang on show.
    await userEvent.click(within(links()).getByRole("button", { name: "Gang 2" }));
    click(1000, 1500);
    expect(gang(2)).toEqual(["device-2"]);

    // Esc ends it: the switch stays selected, and a click selects again.
    await userEvent.keyboard("{Escape}");
    expect(within(links()).getByRole("button", { name: "Pick on plan" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(state().selection).toEqual(switchOnly);
    click(5600, 1500);
    expect(state().selection).toEqual([{ kind: "device", id: "device-4" }]);
  });
});
