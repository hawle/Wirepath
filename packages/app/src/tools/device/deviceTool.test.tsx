import { applyEdit, createMemoryFolder, createProject, type Project } from "@wirepath/engine";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../../keymap/useGlobalKeys.ts";
import { sessionStore } from "../../session/store.ts";
import { Inspector } from "../../workbench/Inspector.tsx";
import { StatusBar } from "../../workbench/StatusBar.tsx";
import { deviceOptions } from "./state.ts";

/**
 * One Level (ceiling 2700) with the Kitchen: a room 4000 x 3000 inside paired 200 mm walls (inner
 * faces wall-face-1..4 clockwise from the top, outer ring wall-face-5..8), and a window in the top Wall.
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
  project.setPlan(
    applyEdit(plan, {
      type: "addOpening",
      wallFaceId: "wall-face-1",
      openingType: "window-120",
      offsetMm: 2500,
    }),
  );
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
  state().setTool("device");
});

const canvas = () => screen.getByRole("img", { name: "Ground floor plan" });
const at = (x: number, y: number) => ({ button: 0, pointerId: 1, clientX: x / 10, clientY: y / 10 });
const move = (x: number, y: number) => fireEvent.pointerMove(canvas(), at(x, y));
const down = (x: number, y: number) => fireEvent.pointerDown(canvas(), at(x, y));
const up = (x: number, y: number) => fireEvent.pointerUp(canvas(), at(x, y));
const click = (x: number, y: number) => {
  move(x, y);
  down(x, y);
  up(x, y);
};
const devices = () => state().plan!.devices;
const arm = (name: RegExp) => userEvent.click(screen.getByRole("button", { name }));

describe("Device tool", () => {
  it("lists the catalog grouped by kind in the inspector", () => {
    render(<Editor />);
    for (const group of ["Board", "Sockets", "Switches", "Lights", "Appliances"]) {
      expect(screen.getByRole("group", { name: group })).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: /^Socket/ })).toHaveTextContent("at 300 mm");
    expect(screen.getByRole("button", { name: /^Ceiling light/ })).toHaveTextContent("ceiling");
  });

  it("puts a socket on an inner face at the catalog height of 300 mm, as one undo step", () => {
    render(<Editor />);
    click(1230, 90);
    expect(devices()).toEqual([
      {
        id: "device-1",
        type: "socket",
        spaceId: "space-2",
        mount: "wall",
        wallFaceId: "wall-face-1",
        offsetMm: 1250,
        heightMm: 300,
      },
    ]);
    act(() => state().undo());
    expect(devices()).toEqual([]);
  });

  it("puts a ceiling light inside a room, at the ceiling", async () => {
    render(<Editor />);
    await arm(/^Ceiling light/);
    click(1000, 1000);
    expect(devices()).toMatchObject([
      { type: "light-ceiling", mount: "ceiling", position: { x: 1000, y: 1000 }, spaceId: "space-2" },
    ]);
    expect(state().tool).toBe("device");
  });

  it("shows the distances to both face ends while placing a wall device", () => {
    const { container } = render(<Editor />);
    move(1230, 90);
    expect(container.querySelector("[data-tool-overlay='device']")).not.toBeNull();
    expect(container.textContent).toContain("1250 mm");
    expect(container.textContent).toContain("2750 mm");
  });

  it("snaps a socket placed beside a socket into a Device group, the ghost showing the group it makes", () => {
    const { container } = render(<Editor />);
    click(1230, 90);
    move(1280, 90);
    const overlay = container.querySelector("[data-tool-overlay='device']")!;
    expect(overlay.querySelector("[data-device-group]")).not.toBeNull();
    expect(overlay.querySelector("[data-group-count]")?.textContent).toBe("2");
    // The socket it joins is drawn by the ghost now, not twice.
    expect(container.querySelector("[data-devices] [data-device='device-1']")).toBeNull();
    down(1280, 90);
    up(1280, 90);
    expect(devices().map((d) => (d.mount === "ceiling" ? null : d.offsetMm))).toEqual([1250, 1321]);
    expect(state().plan!.deviceGroups).toMatchObject([
      { alignment: "horizontal", deviceIds: ["device-1", "device-2"] },
    ]);
  });

  it("places freely with Alt held, even beside a device", () => {
    render(<Editor />);
    click(1230, 90);
    const alt = { ...at(1280, 90), altKey: true };
    fireEvent.pointerMove(canvas(), alt);
    fireEvent.pointerDown(canvas(), alt);
    fireEvent.pointerUp(canvas(), alt);
    expect(devices()).toHaveLength(2);
    expect(state().plan!.deviceGroups).toEqual([]);
  });

  it("refuses a mount the type does not allow, with a hint, and changes nothing", () => {
    render(<Editor />);
    click(2000, 1500);
    expect(devices()).toEqual([]);
    expect(screen.getByRole("status")).toHaveTextContent("Socket goes on a wall");
  });

  it("puts a device clicked on an Opening above its head, and refuses a click outside everything", async () => {
    render(<Editor />);
    await arm(/^Switch/);
    // The window spans 2500..3700 on the top face, 900..2100 mm high; a switch (1050 mm) goes above it.
    click(3000, 90);
    expect(devices()).toMatchObject([{ type: "switch", heightMm: 2300 }]);
    click(9000, 9000);
    expect(devices()).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("Click inside a room");
    // A socket (300 mm) sits below the sill: it keeps its height.
    await arm(/^Socket/);
    click(3400, 90);
    expect(devices()).toMatchObject([{ heightMm: 2300 }, { type: "socket", heightMm: 300 }]);
  });

  it("places an exterior-wall device on an outer face, listed under the Outdoor area", async () => {
    render(<Editor />);
    click(2000, -190);
    expect(devices()).toMatchObject([
      { type: "socket", mount: "exterior-wall", wallFaceId: "wall-face-5", spaceId: "space-1" },
    ]);
    state().setTool("select");
    const outdoor = sessionStore.getState().plan!.spaces.find((s) => s.kind === "outdoor")!;
    act(() => state().select([{ kind: "space", id: outdoor.id }]));
    expect(screen.getByRole("list")).toHaveTextContent("Socket");
  });

  it("refuses a click outside the building off an outer face, with a hint", () => {
    render(<Editor />);
    click(2000, -1500);
    expect(devices()).toEqual([]);
    expect(screen.getByRole("status")).toHaveTextContent("outer face");
  });
});

describe("Select with devices", () => {
  const withSocketAndLight = () => {
    let plan = applyEdit(project.plan, {
      type: "addDevice",
      deviceType: "socket",
      mount: "wall",
      wallFaceId: "wall-face-1",
      offsetMm: 1000,
    });
    plan = applyEdit(plan, {
      type: "addDevice",
      deviceType: "light-ceiling",
      mount: "ceiling",
      levelId: "level-1",
      position: { x: 1000, y: 1500 },
    });
    state().closeProject();
    const next = { ...project };
    Object.defineProperty(next, "plan", { value: plan });
    state().openProject(next as Project);
    sessionStore.setState({ view: { scale: 0.1, x: 0, y: 0 }, needsFit: false });
    state().setTool("select");
  };

  it("selects a device on click and shows its fields", () => {
    withSocketAndLight();
    render(<Editor />);
    click(1000, 1500);
    expect(state().selection).toEqual([{ kind: "device", id: "device-2" }]);
    expect(screen.getByRole("textbox", { name: "X" })).toHaveValue("1000 mm");
    click(1000, 40);
    expect(state().selection).toEqual([{ kind: "device", id: "device-1" }]);
    expect(screen.getByRole("textbox", { name: "Along face" })).toHaveValue("1000 mm");
    expect(screen.getByRole("textbox", { name: "Height above floor" })).toHaveValue("300 mm");
  });

  it("selects a whole Device group on a click on it, and slides it as one", () => {
    withSocketAndLight();
    act(() => {
      state().applyEdit({
        type: "addDevice",
        deviceType: "switch",
        mount: "wall",
        wallFaceId: "wall-face-1",
        offsetMm: 1000,
        groupWith: "device-1",
      });
    });
    render(<Editor />);
    click(1000, 60);
    expect(state().selection.map((i) => i.id)).toEqual(["device-1", "device-3"]);
    expect(screen.getByRole("region", { name: "Device group" })).toBeInTheDocument();
    down(1000, 60);
    move(1500, 60);
    up(1500, 60);
    expect(devices().map((d) => (d.mount === "ceiling" ? null : [d.offsetMm, d.heightMm]))).toEqual([
      [1500, 300],
      null,
      [1500, 1050],
    ]);
  });

  it("slides a Horizontal group by as far as the pointer went, wherever it was pressed", () => {
    withSocketAndLight();
    act(() => {
      state().applyEdit({
        type: "addDevice",
        deviceType: "socket",
        mount: "wall",
        wallFaceId: "wall-face-1",
        offsetMm: 1100,
        groupWith: "device-1",
      });
    });
    render(<Editor />);
    // Pressed at the group's middle (between 1000 and 1071), moved 500 mm along the face.
    down(1035, 60);
    move(1335, 60);
    move(1535, 60);
    up(1535, 60);
    expect(devices().map((d) => (d.mount === "ceiling" ? null : d.offsetMm))).toEqual([1500, null, 1571]);
  });

  /** Add wall devices to the open plan: [type, wallFaceId, offsetMm, groupWith?]. */
  const addWall = (...placed: [string, string, number, string?][]) =>
    act(() => {
      for (const [deviceType, wallFaceId, offsetMm, groupWith] of placed)
        state().applyEdit({
          type: "addDevice",
          deviceType,
          mount: "wall",
          wallFaceId,
          offsetMm,
          ...(groupWith === undefined ? {} : { groupWith }),
        });
    });
  const spots = () =>
    devices().map((d) => (d.mount === "ceiling" ? null : [d.wallFaceId, d.offsetMm, d.heightMm]));

  it("joins a plain switch dragged onto a socket: a Vertical group, at the switch's height, one undo step", () => {
    withSocketAndLight();
    addWall(["switch", "wall-face-1", 2000]);
    const { container } = render(<Editor />);
    down(2000, 40);
    move(1500, 40);
    move(1040, 40);
    // The plan shows the group it would make while the pointer is there.
    expect(container.querySelector("[data-devices] [data-device-group]")).not.toBeNull();
    up(1040, 40);
    expect(spots()[2]).toEqual(["wall-face-1", 1000, 1050]);
    expect(state().plan!.deviceGroups).toEqual([
      { id: "device-group-1", alignment: "vertical", deviceIds: ["device-1", "device-3"] },
    ]);
    // The group it joined is selected whole.
    expect(
      state()
        .selection.map((i) => i.id)
        .sort(),
    ).toEqual(["device-1", "device-3"]);
    act(() => state().undo());
    expect(spots()[2]).toEqual(["wall-face-1", 2000, 1050]);
    expect(state().plan!.deviceGroups).toEqual([]);
  });

  it("pulls the member pressed out of its group with Alt: a group of 3 keeps 2, a group of 2 dissolves", () => {
    withSocketAndLight();
    // Three sockets side by side at 1000, 1071 and 1142: one symbol at the middle, the count "3".
    addWall(["socket", "wall-face-1", 1100, "device-1"], ["socket", "wall-face-1", 1200, "device-3"]);
    render(<Editor />);
    const alt = (x: number, y: number) => ({ ...at(x, y), altKey: true });
    // Pressed near the far end of the symbol, the far member comes out, alone where it is dropped.
    fireEvent.pointerDown(canvas(), alt(1130, 60));
    fireEvent.pointerMove(canvas(), alt(1600, 60));
    fireEvent.pointerMove(canvas(), alt(2013, 60));
    expect(state().selection).toEqual([{ kind: "device", id: "device-4" }]);
    fireEvent.pointerUp(canvas(), alt(2013, 60));
    expect(spots()).toEqual([
      ["wall-face-1", 1000, 300],
      null,
      ["wall-face-1", 1071, 300],
      ["wall-face-1", 2013, 300],
    ]);
    expect(state().plan!.deviceGroups).toEqual([
      { id: "device-group-1", alignment: "horizontal", deviceIds: ["device-1", "device-3"] },
    ]);
    expect(state().selection).toEqual([{ kind: "device", id: "device-4" }]);
    // Out of a group of two: both are plain devices.
    fireEvent.pointerDown(canvas(), alt(1010, 60));
    fireEvent.pointerMove(canvas(), alt(3000, 60));
    fireEvent.pointerUp(canvas(), alt(3000, 60));
    expect(spots()[0]).toEqual(["wall-face-1", 3000, 300]);
    expect(state().plan!.deviceGroups).toEqual([]);
    // Each pull is one undo step.
    act(() => state().undo());
    expect(spots()[0]).toEqual(["wall-face-1", 1000, 300]);
    expect(state().plan!.deviceGroups).toHaveLength(1);
  });

  it("moves a whole group onto another face, keeping its alignment and heights, as one undo step", () => {
    withSocketAndLight();
    addWall(["switch", "wall-face-1", 1000, "device-1"]);
    render(<Editor />);
    down(1000, 60);
    move(2500, 800);
    move(3960, 1500);
    up(3960, 1500);
    expect(spots()).toEqual([["wall-face-2", 1500, 300], null, ["wall-face-2", 1500, 1050]]);
    expect(state().plan!.deviceGroups).toEqual([
      { id: "device-group-1", alignment: "vertical", deviceIds: ["device-1", "device-3"] },
    ]);
    act(() => state().undo());
    expect(spots()).toEqual([["wall-face-1", 1000, 300], null, ["wall-face-1", 1000, 1050]]);
  });

  it("stops a group at the face's end, like a lone device", () => {
    withSocketAndLight();
    addWall(["socket", "wall-face-1", 1100, "device-1"]);
    render(<Editor />);
    down(1035, 60);
    move(3000, 60);
    move(4300, 60);
    up(4300, 60);
    expect(spots().map((s) => s?.[1])).toEqual([3929, undefined, 4000]);
  });

  it("refuses a group onto a face shorter than the group, with a hint", () => {
    withSocketAndLight();
    // Five sockets side by side: 284 mm from the first centre to the last.
    addWall(
      ...[1, 3, 4, 5].map((n): [string, string, number, string] => [
        "socket",
        "wall-face-1",
        1300,
        `device-${n}`,
      ]),
    );
    // A 200 mm face standing in the room.
    act(() => {
      state().applyEdit({
        type: "addWallFaces",
        levelId: "level-1",
        faces: [{ a: { x: 1000, y: 1500 }, b: { x: 1200, y: 1500 } }],
      });
    });
    const short = state().plan!.wallFaces.at(-1)!.id;
    render(<Editor />);
    down(1142, 60);
    move(1100, 900);
    move(1100, 1460);
    expect(screen.getByRole("status")).toHaveTextContent("longer than that Wall face");
    up(1100, 1460);
    expect(spots().some((s) => s?.[0] === short)).toBe(false);
  });

  it("refuses a group where any member would stand in an Opening", () => {
    withSocketAndLight();
    // A switch above a socket: at the window (2500 to 3700 along, from 900 mm up) the switch is in
    // it, though the socket (300 mm) is below the sill.
    addWall(["switch", "wall-face-1", 1000, "device-1"]);
    render(<Editor />);
    down(1000, 60);
    move(3000, 60);
    expect(screen.getByRole("status")).toHaveTextContent("inside an Opening");
    up(3000, 60);
    expect(spots().map((s) => s?.[1])).toEqual([1000, undefined, 1000]);
  });

  it("refuses a switch dragged onto a full frame of sockets, with the hint, and leaves it where it was", () => {
    withSocketAndLight();
    addWall(
      ...[1, 3, 4, 5].map((n): [string, string, number, string] => [
        "socket",
        "wall-face-1",
        1300,
        `device-${n}`,
      ]),
      ["switch", "wall-face-1", 2500],
    );
    render(<Editor />);
    expect(state().plan!.deviceGroups[0]!.deviceIds).toHaveLength(5);
    down(2500, 40);
    move(1800, 40);
    move(1350, 40);
    expect(screen.getByRole("status")).toHaveTextContent("A frame holds 5 positions at most");
    up(1350, 40);
    expect(spots()[6]).toEqual(["wall-face-1", 2500, 1050]);
    expect(state().plan!.deviceGroups[0]!.deviceIds).toHaveLength(5);
  });

  it("slides a wall device along its face, as one undo step", () => {
    withSocketAndLight();
    render(<Editor />);
    down(1000, 40);
    move(1500, 40);
    move(2000, 40);
    up(2000, 40);
    expect(devices()[0]).toMatchObject({ wallFaceId: "wall-face-1", offsetMm: 2000 });
    act(() => state().undo());
    expect(devices()[0]).toMatchObject({ offsetMm: 1000 });
  });

  it("moves a ceiling device freely, and out of the room puts it in the Outdoor area", () => {
    withSocketAndLight();
    render(<Editor />);
    down(1000, 1500);
    move(1150, 1250);
    up(1150, 1250);
    expect(devices()[1]).toMatchObject({ position: { x: 1150, y: 1250 }, spaceId: "space-2" });
    down(1150, 1250);
    move(5000, 1250);
    up(5000, 1250);
    expect(devices()[1]).toMatchObject({ position: { x: 5000, y: 1250 }, spaceId: "space-1" });
  });

  it("snaps a dragged ceiling device to the room's ⅓ and ½ guides, and shows the others faintly", () => {
    withSocketAndLight();
    const { container } = render(<Editor />);
    down(1000, 1500);
    move(1310, 1490);
    expect(container.querySelectorAll("[data-snap-guide='⅓'], [data-snap-guide='½']")).toHaveLength(2);
    expect(container.querySelectorAll("[data-snap-hint]").length).toBeGreaterThan(0);
    up(1310, 1490);
    expect(devices()[1]).toMatchObject({ position: { x: 1333, y: 1500 } });
  });

  it("edits a wall device's height in the inspector, and refuses one above the ceiling", async () => {
    withSocketAndLight();
    render(<Editor />);
    click(1000, 40);
    const height = screen.getByRole("textbox", { name: "Height above floor" });
    await userEvent.clear(height);
    await userEvent.type(height, "1200{Enter}");
    expect(devices()[0]).toMatchObject({ heightMm: 1200 });
    await userEvent.clear(height);
    await userEvent.type(height, "3000{Enter}");
    expect(devices()[0]).toMatchObject({ heightMm: 1200 });
  });

  it("deletes the selected device with Delete", async () => {
    withSocketAndLight();
    render(<Editor />);
    click(1000, 1500);
    await userEvent.keyboard("{Delete}");
    expect(devices().map((d) => d.id)).toEqual(["device-1"]);
  });

  it("rings a device outside any room and clears the ring when it moves back", () => {
    withSocketAndLight();
    const { container } = render(<Editor />);
    expect(container.querySelector("[data-warning-device]")).toBeNull();
    down(1000, 1500);
    move(5000, 1100);
    up(5000, 1100);
    expect(container.querySelector("[data-warning-device='device-2']")).not.toBeNull();
    act(() => state().undo());
    expect(container.querySelector("[data-warning-device]")).toBeNull();
  });
});
