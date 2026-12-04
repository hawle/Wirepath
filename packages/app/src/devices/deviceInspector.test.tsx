import { applyEdit, createMemoryFolder, createProject, type Project } from "@wirepath/engine";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../keymap/useGlobalKeys.ts";
import { sessionStore } from "../session/store.ts";
import { deviceOptions } from "../tools/device/state.ts";
import { Inspector } from "../workbench/Inspector.tsx";
import { StatusBar } from "../workbench/StatusBar.tsx";

/**
 * One Level (ceiling 2700) with the Kitchen (inner faces wall-face-1..4 clockwise from the top,
 * outer ring wall-face-5..8) holding three sockets on the top face (device-1..3, at 600, 1600 and
 * 2600 mm), a switch (device-4, at 3400) and a ceiling light (device-5).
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
    faces: [...ring(0, 0, 4000, 3000), ...ring(-200, -200, 4200, 3200)],
  });
  plan = applyEdit(plan, {
    type: "addRoom",
    levelId: "level-1",
    point: { x: 2000, y: 1500 },
    name: "Kitchen",
  });
  for (const [deviceType, offsetMm] of [
    ["socket", 600],
    ["socket", 1600],
    ["socket", 2600],
    ["switch", 3400],
  ] as const) {
    plan = applyEdit(plan, {
      type: "addDevice",
      deviceType,
      mount: "wall",
      wallFaceId: "wall-face-1",
      offsetMm,
    });
  }
  plan = applyEdit(plan, {
    type: "addDevice",
    deviceType: "light-ceiling",
    mount: "ceiling",
    levelId: "level-1",
    position: { x: 2000, y: 2200 },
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
  deviceOptions.getState().setType("socket");
  state().setTool("select");
});

const canvas = () => screen.getByRole("img", { name: "Ground floor plan" });
const at = (x: number, y: number, extra: object = {}) => ({
  button: 0,
  pointerId: 1,
  clientX: x / 10,
  clientY: y / 10,
  ...extra,
});
const click = (x: number, y: number, extra: object = {}) => {
  fireEvent.pointerMove(canvas(), at(x, y, extra));
  fireEvent.pointerDown(canvas(), at(x, y, extra));
  fireEvent.pointerUp(canvas(), at(x, y, extra));
};
const device = (id: string) => state().plan!.devices.find((d) => d.id === id)! as Record<string, unknown>;
const select = (...ids: string[]) =>
  act(() => state().select(ids.map((id) => ({ kind: "device" as const, id }))));
const field = (name: string) => screen.getByRole("textbox", { name });

describe("a device's catalog values in the inspector", () => {
  it("shows the catalog's value in grey, marked 'from catalog', with no override", () => {
    select("device-1");
    render(<Editor />);
    expect(field("Design load (W)")).toHaveValue("200");
    expect(field("Design load (W)")).toHaveAttribute("data-inherited");
    expect(screen.getAllByText("from catalog").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Reset" })).not.toBeInTheDocument();
  });

  it("marks an override with a dot and the catalog value, and Reset restores the catalog value", async () => {
    select("device-1");
    render(<Editor />);
    await userEvent.clear(field("Design load (W)"));
    await userEvent.type(field("Design load (W)"), "350{Enter}");
    expect(device("device-1")).toMatchObject({ designLoadW: 350 });
    expect(field("Design load (W)")).toHaveValue("350");
    expect(field("Design load (W)")).not.toHaveAttribute("data-inherited");
    expect(screen.getByText(/overridden, catalog 200/)).toBeInTheDocument();
    expect(screen.getByText("●")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect("designLoadW" in device("device-1")).toBe(false);
    expect(field("Design load (W)")).toHaveValue("200");
    expect(field("Design load (W)")).toHaveAttribute("data-inherited");
    expect(screen.queryByText("●")).not.toBeInTheDocument();
  });

  it("overrides a yes/no value and the ending, each as one undo step", async () => {
    select("device-1");
    render(<Editor />);
    await userEvent.click(screen.getByRole("checkbox", { name: "Dedicated circuit" }));
    expect(device("device-1")).toMatchObject({ dedicated: true });
    await userEvent.click(screen.getByRole("button", { name: "Hardwired" }));
    expect(device("device-1")).toMatchObject({ ending: "hardwired" });
    act(() => state().undo());
    expect("ending" in device("device-1")).toBe(false);
    act(() => state().undo());
    expect("dedicated" in device("device-1")).toBe(false);
  });

  it("is not an override when typed back to the catalog value", async () => {
    select("device-1");
    render(<Editor />);
    await userEvent.clear(field("Gangs"));
    await userEvent.type(field("Gangs"), "2{Enter}");
    expect(device("device-1")).toMatchObject({ gangs: 2 });
    await userEvent.clear(field("Gangs"));
    await userEvent.type(field("Gangs"), "1{Enter}");
    expect("gangs" in device("device-1")).toBe(false);
  });

  it("refuses text that is not a whole number or is out of range, changing nothing", async () => {
    select("device-1");
    render(<Editor />);
    await userEvent.clear(field("Gangs"));
    await userEvent.type(field("Gangs"), "9{Enter}");
    expect("gangs" in device("device-1")).toBe(false);
    await userEvent.clear(field("Design load (W)"));
    await userEvent.type(field("Design load (W)"), "lots{Enter}");
    expect("designLoadW" in device("device-1")).toBe(false);
  });
});

describe("several devices at once", () => {
  it("adds a device of the same type with Shift-click, but not one of another type", () => {
    render(<Editor />);
    click(600, 40);
    click(1600, 40, { shiftKey: true });
    click(2600, 40, { shiftKey: true });
    expect(state().selection).toEqual([
      { kind: "device", id: "device-1" },
      { kind: "device", id: "device-2" },
      { kind: "device", id: "device-3" },
    ]);
    // The switch is another type than the sockets.
    click(3400, 40, { shiftKey: true });
    expect(state().selection).toHaveLength(3);
    expect(screen.getByRole("heading", { name: "3 devices" })).toBeInTheDocument();
  });

  it("changes a field of three sockets in one undo step", async () => {
    select("device-1", "device-2", "device-3");
    render(<Editor />);
    await userEvent.clear(field("Design load (W)"));
    await userEvent.type(field("Design load (W)"), "500{Enter}");
    for (const id of ["device-1", "device-2", "device-3"]) {
      expect(device(id)).toMatchObject({ designLoadW: 500 });
    }
    await userEvent.clear(field("Height above floor"));
    await userEvent.type(field("Height above floor"), "1200{Enter}");
    expect(["device-1", "device-2", "device-3"].map((id) => device(id).heightMm)).toEqual([1200, 1200, 1200]);

    act(() => state().undo());
    expect(["device-1", "device-2", "device-3"].map((id) => device(id).heightMm)).toEqual([300, 300, 300]);
    expect(device("device-2")).toMatchObject({ designLoadW: 500 });
    act(() => state().undo());
    for (const id of ["device-1", "device-2", "device-3"]) expect("designLoadW" in device(id)).toBe(false);
  });

  it("resets an override on all of them, and shows one that any of them has", async () => {
    select("device-1", "device-2");
    render(<Editor />);
    await userEvent.click(screen.getByRole("checkbox", { name: "Continuous load" }));
    expect(device("device-1")).toMatchObject({ continuous: true });
    expect(device("device-2")).toMatchObject({ continuous: true });
    await userEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect("continuous" in device("device-1")).toBe(false);
    expect("continuous" in device("device-2")).toBe(false);
  });

  it("leaves out the position fields, and says when the types differ", () => {
    select("device-1", "device-2");
    const { unmount } = render(<Editor />);
    expect(screen.queryByRole("textbox", { name: "Along face" })).not.toBeInTheDocument();
    unmount();
    select("device-1", "device-4");
    render(<Editor />);
    expect(screen.getByText(/different types/)).toBeInTheDocument();
  });

  it("keeps one device's position fields for a ceiling light", () => {
    select("device-5");
    render(<Editor />);
    expect(field("X")).toHaveValue("2000 mm");
    expect(screen.queryByRole("textbox", { name: "Gangs" })).not.toBeInTheDocument();
  });
});

describe("the main board", () => {
  it("is placed once: its catalog chip greys out and another type is armed", async () => {
    state().setTool("device");
    deviceOptions.getState().setType("board");
    render(<Editor />);
    expect(screen.getByRole("button", { name: /^Main board/ })).toBeEnabled();
    fireEvent.pointerMove(canvas(), at(3000, 2960));
    fireEvent.pointerDown(canvas(), at(3000, 2960));
    fireEvent.pointerUp(canvas(), at(3000, 2960));
    expect(state().plan!.devices.filter((d) => d.type === "board")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^Main board/ })).toBeDisabled();
    expect(deviceOptions.getState().typeId).not.toBe("board");
  });

  it("is refused a second time with a hint, even when armed some other way", () => {
    act(() => {
      state().applyEdit({
        type: "addDevice",
        deviceType: "board",
        mount: "wall",
        wallFaceId: "wall-face-2",
        offsetMm: 1000,
      });
      state().setTool("device");
    });
    deviceOptions.getState().setType("board");
    render(<Editor />);
    fireEvent.pointerMove(canvas(), at(1000, 2960));
    fireEvent.pointerDown(canvas(), at(1000, 2960));
    expect(state().plan!.devices.filter((d) => d.type === "board")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("already has its main board");
  });
});
