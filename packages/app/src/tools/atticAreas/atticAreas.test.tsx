import { createMemoryFolder, createProject, derive, type Plan, type Project } from "@wirepath/engine";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCorner } from "../../attic/cornerSelection.ts";
import { PlanCanvas } from "../../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../../keymap/useGlobalKeys.ts";
import { sessionStore } from "../../session/store.ts";
import { resetView3d, view3dStore } from "../../view3d/view3dStore.ts";
import { Inspector } from "../../workbench/Inspector.tsx";
import { StatusBar } from "../../workbench/StatusBar.tsx";

/** A top Level with a 10 m by 6 m building: a room, so the attic has something to be outside of. */
let house: Project;
beforeAll(async () => {
  house = await createProject(createMemoryFolder(), { name: "House" });
  house.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
  const level = house.plan.levels[0]!;
  const room: Plan["spaces"][number] = {
    id: "space-90",
    levelId: level.id,
    kind: "room",
    roomType: "living",
    name: "Room",
    polygon: {
      outline: [
        { x: 0, y: 0 },
        { x: 10000, y: 0 },
        { x: 10000, y: 6000 },
        { x: 0, y: 6000 },
      ],
      holes: [],
    },
  };
  house.setPlan({
    ...house.plan,
    preferences: { ...house.plan.preferences, lengthUnit: "cm" },
    spaces: [...house.plan.spaces, room],
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

const state = () => sessionStore.getState();
const areas = () => state().plan!.atticAreas;
const polygons = () => areas().map((a) => a.polygon.map((p) => [p.x, p.y]));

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
  resetView3d();
  state().closeProject();
  clearCorner();
  state().openProject(house);
  state().setMode("attic");
  // 0.1 px per mm with the origin at the top left: client (x, y) is plan (10x, 10y).
  sessionStore.setState({ view: { scale: 0.1, x: 0, y: 0 }, needsFit: false });
});

const canvas = () => screen.getByRole("img", { name: "Ground floor plan" });
const at = (x: number, y: number, init: object = {}) => ({
  button: 0,
  pointerId: 1,
  clientX: x / 10,
  clientY: y / 10,
  ...init,
});
const move = (x: number, y: number, init: object = {}) => fireEvent.pointerMove(canvas(), at(x, y, init));
const down = (x: number, y: number, init: object = {}) => fireEvent.pointerDown(canvas(), at(x, y, init));
const up = (x: number, y: number, init: object = {}) => fireEvent.pointerUp(canvas(), at(x, y, init));
const click = (x: number, y: number, init: object = {}) => {
  move(x, y, init);
  down(x, y, init);
  up(x, y, init);
};
/** Press at one plan point, drag to another and release. */
const drag = (from: [number, number], to: [number, number], init: object = {}) => {
  move(...from, init);
  down(...from, init);
  move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, init);
  move(...to, init);
  up(...to, init);
};
const snapText = () => screen.queryByRole("status", { name: "Snap" })?.textContent ?? null;

/** Add an area with the engine, as a stand-in for having drawn it earlier. */
const addArea = (kind: "trunk" | "avoid" | "keep-out", polygon: { x: number; y: number }[]) =>
  act(() => {
    state().applyEdit({ type: "addAtticArea", levelId: state().activeLevelId!, kind, polygon });
  });
const box = (x: number, y: number, w: number, h: number) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];

describe("drawing areas", () => {
  it("draws a polygon by clicks, closing on the first corner, as one undo step", () => {
    render(<Editor />);
    act(() => state().setTool("trunk"));
    click(2000, 1000);
    click(5000, 1000);
    click(5000, 2500);
    click(2000, 2500);
    expect(areas()).toHaveLength(0);
    click(2000, 1000);

    expect(areas()).toMatchObject([{ kind: "trunk" }]);
    expect(polygons()).toEqual([
      [
        [2000, 1000],
        [5000, 1000],
        [5000, 2500],
        [2000, 2500],
      ],
    ]);
    act(() => state().undo());
    expect(areas()).toHaveLength(0);
  });

  it("closes the polygon on Enter and makes the kind of the tool", async () => {
    render(<Editor />);
    for (const [key, tool, kind] of [
      ["a", "avoid", "avoid"],
      ["k", "keepOut", "keep-out"],
    ] as const) {
      await userEvent.keyboard(key);
      expect(state().tool).toBe(tool);
      click(2000, 1000);
      click(3000, 1000);
      click(3000, 2000);
      await userEvent.keyboard("{Enter}");
      expect(areas().at(-1)).toMatchObject({ kind });
    }
    expect(areas()).toHaveLength(2);
  });

  it("draws a rectangle by pressing and dragging, stored as a polygon", () => {
    render(<Editor />);
    act(() => state().setTool("trunk"));
    drag([2000, 1000], [6000, 2000]);

    expect(polygons()).toEqual([
      [
        [2000, 1000],
        [6000, 1000],
        [6000, 2000],
        [2000, 2000],
      ],
    ]);
    act(() => state().undo());
    expect(areas()).toHaveLength(0);
  });

  it("shows the size of the rectangle while it is dragged", () => {
    render(<Editor />);
    act(() => state().setTool("trunk"));
    move(2000, 1000);
    down(2000, 1000);
    move(6000, 2000);
    expect(screen.getByText("400 cm × 100 cm")).toBeInTheDocument();
  });

  it("refuses a self-intersecting polygon with the engine's reason and keeps the corners", async () => {
    render(<Editor />);
    act(() => state().setTool("trunk"));
    click(1000, 1000);
    click(5000, 3000);
    click(5000, 1000);
    click(1000, 3000);
    await userEvent.keyboard("{Enter}");

    expect(areas()).toHaveLength(0);
    expect(screen.getByRole("status", { name: "" })).toHaveTextContent(/intersects itself/);
    // Backspace takes the last corner back; the rest still closes.
    await userEvent.keyboard("{Backspace}");
    await userEvent.keyboard("{Enter}");
    expect(areas()).toHaveLength(1);
  });

  it("refuses an area under 0.05 m2", async () => {
    render(<Editor />);
    act(() => state().setTool("trunk"));
    drag([2000, 1000], [2200, 1200]);
    expect(areas()).toHaveLength(0);
    expect(screen.getByText(/at least 0\.05 m²/)).toBeInTheDocument();
  });

  it("does not draw a polygon from fewer than 3 corners on Enter", async () => {
    render(<Editor />);
    act(() => state().setTool("trunk"));
    click(1000, 1000);
    click(3000, 1000);
    await userEvent.keyboard("{Enter}");
    expect(areas()).toHaveLength(0);
    expect(screen.getByText(/at least 3 corners/)).toBeInTheDocument();
  });

  it("drops the polygon on Escape", async () => {
    const { container } = render(<Editor />);
    act(() => state().setTool("trunk"));
    click(1000, 1000);
    click(3000, 1000);
    expect(container.querySelectorAll("[data-draft-corner]")).toHaveLength(2);
    await userEvent.keyboard("{Escape}");
    expect(container.querySelectorAll("[data-draft-corner]")).toHaveLength(0);
    expect(areas()).toHaveLength(0);
  });
});

describe("snapping while drawing", () => {
  it("names the snap in the status bar: area corner, area edge, grid", () => {
    render(<Editor />);
    addArea("trunk", box(2000, 1000, 3000, 1500));
    act(() => state().setTool("avoid"));

    move(2030, 1020);
    expect(snapText()).toBe("Area corner");
    move(3000, 1030);
    expect(snapText()).toBe("On area edge");
    move(7013, 4021);
    expect(snapText()).toBe("10 cm grid");
  });

  it("puts a corner on the other area's corner, edge or the grid", () => {
    render(<Editor />);
    addArea("trunk", box(2000, 1000, 3000, 1500));
    act(() => state().setTool("keepOut"));
    click(2030, 1020);
    click(3010, 1030);
    click(7013, 4021);
    click(2030, 1020);

    expect(areas().at(-1)!.polygon).toEqual([
      { x: 2000, y: 1000 },
      { x: 3010, y: 1000 },
      { x: 7000, y: 4000 },
    ]);
  });

  it("places the corner exactly under the cursor while Alt is held", () => {
    render(<Editor />);
    act(() => state().setTool("trunk"));
    move(2013, 1021, { altKey: true });
    expect(snapText()).toBe("Snapping off");
    click(2013, 1021, { altKey: true });
    click(5013, 1021, { altKey: true });
    click(5013, 2521, { altKey: true });
    click(2013, 1021, { altKey: true });
    expect(areas()[0]!.polygon[0]).toEqual({ x: 2013, y: 1021 });
  });

  it("holds the angle from the last corner unless Shift is held", () => {
    render(<Editor />);
    act(() => state().setTool("trunk"));
    click(2000, 1000);
    move(5000, 1030);
    expect(snapText()).toBe("Horizontal");
    move(5000, 1030, { shiftKey: true });
    expect(snapText()).toBe("10 cm grid");
  });
});

describe("selecting and editing areas", () => {
  const trunk = box(2000, 1000, 4000, 2000);

  it("selects an area on a click and clears on empty ground", () => {
    render(<Editor />);
    addArea("trunk", trunk);
    click(4000, 2000);
    expect(state().selection).toEqual([{ kind: "attic-area", id: areas()[0]!.id }]);
    click(9000, 5000);
    expect(state().selection).toEqual([]);
  });

  it("drags an area whole, snapping to the grid, as one undo step", () => {
    render(<Editor />);
    addArea("trunk", trunk);
    drag([4000, 2000], [4510, 2510]);
    expect(polygons()[0]![0]).toEqual([2500, 1500]);
    expect(areas()[0]!.polygon).toHaveLength(4);
    act(() => state().undo());
    expect(polygons()[0]![0]).toEqual([2000, 1000]);
  });

  it("drags a corner and keeps the others", () => {
    render(<Editor />);
    addArea("trunk", trunk);
    drag([6000, 3000], [7000, 4000]);
    expect(polygons()[0]).toEqual([
      [2000, 1000],
      [6000, 1000],
      [7000, 4000],
      [2000, 3000],
    ]);
    act(() => state().undo());
    expect(polygons()[0]![2]).toEqual([6000, 3000]);
  });

  it("drags an edge parallel to itself, as one undo step", () => {
    render(<Editor />);
    addArea("trunk", trunk);
    const before = state().history!.past.length;
    // The top edge, grabbed in the middle, pulled up by 70 cm and a little sideways.
    drag([4000, 1000], [4300, 300]);
    const [a, b, c, d] = areas()[0]!.polygon;
    expect(a!.y).toBe(b!.y);
    expect(b!.x - a!.x).toBe(4000);
    expect(a!.y).toBeCloseTo(300, -2);
    expect([c, d]).toEqual([
      { x: 6000, y: 3000 },
      { x: 2000, y: 3000 },
    ]);
    expect(state().history!.past.length).toBe(before + 1);
    act(() => state().undo());
    expect(state().history!.past.length).toBe(before);
    expect(areas()[0]!.polygon[0]).toEqual({ x: 2000, y: 1000 });
  });

  it("adds a corner on a double click on an edge, as one undo step", () => {
    render(<Editor />);
    addArea("trunk", trunk);
    const before = state().history!.past.length;
    click(4000, 1000);
    fireEvent.doubleClick(canvas(), at(4000, 1000));
    expect(areas()[0]!.polygon).toHaveLength(5);
    expect(areas()[0]!.polygon[1]).toEqual({ x: 4000, y: 1000 });
    expect(state().history!.past.length).toBe(before + 1);
    act(() => state().undo());
    expect(areas()[0]!.polygon).toHaveLength(4);
  });

  it("deletes a picked corner on Delete, down to 3 corners, then the area", async () => {
    render(<Editor />);
    addArea("trunk", trunk);
    click(6000, 3000);
    await userEvent.keyboard("{Delete}");
    expect(areas()[0]!.polygon).toEqual([
      { x: 2000, y: 1000 },
      { x: 6000, y: 1000 },
      { x: 2000, y: 3000 },
    ]);
    // Three corners left: picking one and pressing Delete removes the area.
    click(6000, 1000);
    await userEvent.keyboard("{Delete}");
    expect(areas()).toHaveLength(0);
    act(() => state().undo());
    expect(areas()).toHaveLength(1);
  });

  it("deletes the whole area when the inside is picked", async () => {
    render(<Editor />);
    addArea("trunk", trunk);
    click(4000, 2000);
    await userEvent.keyboard("{Delete}");
    expect(areas()).toHaveLength(0);
  });

  it("refuses a drag that would make the polygon cross itself, and drops it", () => {
    render(<Editor />);
    addArea("trunk", trunk);
    // The top right corner dragged down past the bottom edge: the first edge now crosses the third.
    drag([6000, 1000], [3000, 4000]);
    expect(areas()[0]!.polygon[1]).toEqual({ x: 6000, y: 1000 });
    expect(screen.getByRole("status", { name: "" })).toHaveTextContent(/intersects itself/);
  });

  it("changes the kind from the inspector, keeping the area", async () => {
    render(<Editor />);
    addArea("avoid", trunk);
    const id = areas()[0]!.id;
    click(4000, 2000);
    await userEvent.selectOptions(screen.getByLabelText("Kind"), "keep-out");
    expect(areas()).toMatchObject([{ id, kind: "keep-out" }]);
    expect(screen.getByLabelText("Kind")).toHaveValue("keep-out");
  });
});

describe("drawing the areas", () => {
  it("draws the kind of each area at its centre, and only in Attic mode", () => {
    const { container } = render(<Editor />);
    addArea("trunk", box(1000, 1000, 2000, 1000));
    addArea("keep-out", box(5000, 1000, 1000, 1000));
    expect(container.querySelector("[data-attic-area][data-kind=trunk]")).not.toBeNull();
    expect(screen.getByText("Trunk")).toBeInTheDocument();
    expect(screen.getByText("Keep-out")).toBeInTheDocument();
    act(() => state().setMode("floor"));
    expect(container.querySelector("[data-attic-area]")).toBeNull();
  });

  it("draws the strongest kind last, so it shows where areas overlap", () => {
    const { container } = render(<Editor />);
    addArea("keep-out", box(1000, 1000, 3000, 2000));
    addArea("trunk", box(1000, 1000, 6000, 2000));
    const kinds = [...container.querySelectorAll("[data-attic-area]")].map((g) =>
      g.getAttribute("data-kind"),
    );
    expect(kinds).toEqual(["trunk", "keep-out"]);
  });
});

describe("Warning: attic area outside the building", () => {
  it("is raised for an area poking out, shown in Attic mode, and cleared once it is dragged inside", () => {
    const { container } = render(<Editor />);
    addArea("trunk", box(8000, 1000, 4000, 1000));
    const warnings = () =>
      derive(state().plan!).warnings.filter((w) => w.ruleId === "attic-area-outside-building");
    expect(warnings()).toHaveLength(1);
    expect(container.querySelector("[data-warning-area]")).not.toBeNull();

    drag([9000, 1500], [6000, 1500]);
    expect(warnings()).toHaveLength(0);
    expect(container.querySelector("[data-warning-area]")).toBeNull();
  });
});

describe("the Attic areas switch", () => {
  const square = [
    { x: 1000, y: 1000 },
    { x: 5000, y: 1000 },
    { x: 5000, y: 3000 },
    { x: 1000, y: 3000 },
  ];

  it("is on when the app opens; off draws no area in 2D", () => {
    expect(view3dStore.getState().atticAreas).toBe(true);
    addArea("trunk", square);
    const { container } = render(<Editor />);
    expect(container.querySelector("[data-attic-areas]")).not.toBeNull();
    act(() => view3dStore.getState().setAtticAreas(false));
    expect(container.querySelector("[data-attic-areas]")).toBeNull();
    act(() => view3dStore.getState().setAtticAreas(true));
    expect(container.querySelector("[data-attic-areas]")).not.toBeNull();
  });

  it("hidden areas cannot be selected", () => {
    addArea("trunk", square);
    render(<Editor />);
    act(() => view3dStore.getState().setAtticAreas(false));
    click(3000, 2000);
    expect(state().selection).toEqual([]);
  });

  it("arming a Trunk, Avoid or Keep-out tool turns it back on", () => {
    for (const tool of ["trunk", "avoid", "keepOut"] as const) {
      act(() => view3dStore.getState().setAtticAreas(false));
      act(() => state().setTool(tool));
      expect(view3dStore.getState().atticAreas).toBe(true);
      act(() => state().setTool("select"));
    }
  });

  it("does not change what routing sees", () => {
    addArea("keep-out", square);
    const before = state().plan!.atticAreas;
    act(() => view3dStore.getState().setAtticAreas(false));
    expect(state().plan!.atticAreas).toBe(before);
  });
});
