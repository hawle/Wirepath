import { applyEdit, createMemoryFolder, createProjectFromSample, type Plan } from "@wirepath/engine";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../keymap/useGlobalKeys.ts";
import { sessionStore } from "../session/store.ts";
import { Inspector } from "../workbench/Inspector.tsx";
import { WarningsButton } from "../warnings/WarningsButton.tsx";
import { WarningsDrawer } from "../warnings/WarningsDrawer.tsx";
import { atticView } from "./atticStore.ts";

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

const state = () => sessionStore.getState();
const plan = (): Plan => state().plan!;
const roof = () => plan().levels[0]!.roof!;

function Editor() {
  useGlobalKeys();
  return (
    <>
      <PlanCanvas />
      <Inspector />
      <WarningsButton />
      <WarningsDrawer />
    </>
  );
}

beforeEach(() => {
  state().closeProject();
  atticView.setState({ headroomShown: true });
  state().openProject(sample);
  // 0.1 px per mm, origin at the top left: client (x, y) is plan (10x, 10y).
  sessionStore.setState({ view: { scale: 0.1, x: 0, y: 0 }, needsFit: false });
});

const press = (key: string, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document.body, { key, ...init });
const canvas = () => screen.getByRole("img");
const midpoint = (faceId: string) => {
  const f = plan().wallFaces.find((x) => x.id === faceId)!;
  return { x: (f.a.x + f.b.x) / 2, y: (f.a.y + f.b.y) / 2 };
};
const click = (p: { x: number; y: number }) => {
  const at = { button: 0, pointerId: 1, clientX: p.x / 10, clientY: p.y / 10 };
  fireEvent.pointerMove(canvas(), at);
  fireEvent.pointerDown(canvas(), at);
  fireEvent.pointerUp(canvas(), at);
};
/** A face of the Level that is not an Eave face. */
const gableFace = () => {
  const eaves = new Set(roof().eaveWallFaceIds);
  return plan().wallFaces.find((f) => !eaves.has(f.id) && f.a.x === f.b.x)!.id;
};
const withoutEaves = (p: Plan): Plan =>
  p.levels[0]!.roof!.eaveWallFaceIds!.reduce(
    (acc, faceId) => applyEdit(acc, { type: "setEaveFace", faceId, eave: false }),
    p,
  );

describe("Eave face tool", () => {
  beforeEach(() => {
    act(() => {
      state().setMode("attic");
      state().setTool("eave");
    });
  });

  it("marks a clicked face as an Eave face and unmarks it on a second click, one undo step each", () => {
    render(<Editor />);
    const id = gableFace();
    click(midpoint(id));
    expect(roof().eaveWallFaceIds).toContain(id);
    click(midpoint(id));
    expect(roof().eaveWallFaceIds).not.toContain(id);
    act(() => state().undo());
    expect(roof().eaveWallFaceIds).toContain(id);
  });

  it("does nothing when the click is not on a face", () => {
    render(<Editor />);
    const before = plan();
    click({ x: -3000, y: -3000 });
    expect(plan()).toBe(before);
  });

  it("highlights the face under the pointer", () => {
    const { container } = render(<Editor />);
    const id = gableFace();
    const p = midpoint(id);
    fireEvent.pointerMove(canvas(), { pointerId: 1, clientX: p.x / 10, clientY: p.y / 10 });
    expect(container.querySelector(`[data-hover="${id}"]`)).not.toBeNull();
  });

  it("draws the Eave faces marked in the plan", () => {
    const { container } = render(<Editor />);
    for (const id of roof().eaveWallFaceIds!) {
      expect(container.querySelector(`[data-face="${id}"]`)?.getAttribute("data-eave")).toBe("true");
    }
  });
});

describe("keys apply only in their own mode", () => {
  beforeEach(() => {
    render(<Editor />);
  });

  it("floor keys do nothing in Attic mode", () => {
    act(() => state().setMode("attic"));
    for (const key of ["w", "r", "d", "m", "o", "c"]) {
      press(key);
      expect(state().tool).toBe("select");
    }
  });

  it("attic keys do nothing in Floor mode, and E means another tool", () => {
    for (const key of ["t", "a", "k"]) {
      press(key);
      expect(state().tool).toBe("select");
    }
    press("e");
    expect(state().tool).toBe("device");
  });

  it("PageUp from the top Level enters Attic mode and PageDown returns", () => {
    press("PageUp");
    expect(state().mode).toBe("attic");
    press("PageDown");
    expect(state().mode).toBe("floor");
  });
});

describe("headroom shading", () => {
  it("shows in Attic mode only, and the Roof and attic toggle hides it", async () => {
    const { container } = render(<Editor />);
    expect(container.querySelector("[data-headroom]")).toBeNull();
    // The sample's 600 mm Knee wall leaves no band below 0.5 m; a gentler roof shows all three.
    act(() =>
      state().applyEdit({
        type: "setRoof",
        levelId: "level-1",
        changes: { pitchDegrees: 25, kneeWallMm: 300 },
      }),
    );
    act(() => state().setMode("attic"));
    expect(container.querySelector('[data-headroom="eaves"]')).not.toBeNull();
    for (const band of ["none", "crawl", "walk"]) {
      expect(container.querySelector(`[data-band="${band}"]`)).not.toBeNull();
    }
    await userEvent.click(screen.getByRole("checkbox", { name: "Headroom shading" }));
    expect(container.querySelector("[data-headroom]")).toBeNull();
  });

  it("is one band on a flat roof, and gone for a gable roof without eaves", () => {
    const { container } = render(<Editor />);
    act(() => state().setMode("attic"));
    act(() =>
      state().applyEdit({ type: "setRoof", levelId: "level-1", changes: { kind: "flat", kneeWallMm: 1500 } }),
    );
    expect(container.querySelector('[data-headroom="uniform"] [data-band="walk"]')).not.toBeNull();
    act(() => state().applyEdit({ type: "setRoof", levelId: "level-1", changes: { kind: "gable" } }));
    act(() => state().commitPlan(withoutEaves(plan())));
    expect(container.querySelector("[data-headroom]")).toBeNull();
  });
});

describe("Roof and attic inspector section", () => {
  const section = () => screen.getByRole("group", { name: "Roof and attic" });

  it("edits kind, pitch, knee wall height and attic cable plane through the engine", async () => {
    act(() => state().setMode("attic"));
    render(<Editor />);
    const inside = within(section());

    await userEvent.selectOptions(inside.getByRole("combobox", { name: "Roof" }), "flat");
    expect(roof().kind).toBe("flat");
    expect(inside.queryByRole("textbox", { name: "Pitch" })).toBeNull();
    await userEvent.selectOptions(inside.getByRole("combobox", { name: "Roof" }), "gable");

    const pitch = inside.getByRole("textbox", { name: "Pitch" });
    await userEvent.clear(pitch);
    await userEvent.type(pitch, "40°{Enter}");
    expect(roof().pitchDegrees).toBe(40);

    const knee = inside.getByRole("textbox", { name: "Knee wall height" });
    await userEvent.clear(knee);
    await userEvent.type(knee, "1200{Enter}");
    expect(roof().kneeWallMm).toBe(1200);

    const plane = inside.getByRole("textbox", { name: "Attic cable plane" });
    await userEvent.clear(plane);
    await userEvent.type(plane, "3000{Enter}");
    expect(plan().levels[0]!.atticCablePlaneMm).toBe(3000);
  });

  it("refuses a pitch that is not an angle from 0 to 90", async () => {
    act(() => state().setMode("attic"));
    render(<Editor />);
    const pitch = within(section()).getByRole("textbox", { name: "Pitch" });
    const before = plan();
    await userEvent.clear(pitch);
    await userEvent.type(pitch, "95{Enter}");
    expect(plan()).toBe(before);
    expect(within(section()).getByRole("alert")).toBeInTheDocument();
  });

  it("is open in Attic mode, collapsed on the floor, and counts the Eave faces", () => {
    render(<Editor />);
    expect(screen.getByText("Roof and attic").closest("details")).not.toHaveAttribute("open");
    act(() => state().setMode("attic"));
    expect(section()).toHaveAttribute("open");
    expect(within(section()).getByText(`${roof().eaveWallFaceIds!.length} marked`)).toBeInTheDocument();
  });

  it("Pick goes to Attic mode and arms the Eave face tool", async () => {
    render(<Editor />);
    await userEvent.click(screen.getByText("Roof and attic"));
    await userEvent.click(within(section()).getByRole("button", { name: "Pick" }));
    expect(state().mode).toBe("attic");
    expect(state().tool).toBe("eave");
  });

  /** The sample with no roof saved: the tool proposes one from its walls. */
  const proposed = () => {
    const { roof: _roof, ...bare } = sample.plan.levels[0]!;
    act(() => state().commitPlan({ ...sample.plan, levels: [bare] }));
  };
  /** The faces the canvas draws as Eave faces. */
  const drawnEaves = (container: HTMLElement) =>
    [...container.querySelectorAll('[data-face][data-eave="true"]')].map((e) => e.getAttribute("data-face"));

  it("shows the proposed roof of a top Level with walls and no saved roof, with an open padlock", () => {
    proposed();
    act(() => state().setMode("attic"));
    const { container } = render(<Editor />);
    const inside = within(section());
    expect(inside.queryByRole("button", { name: "Add roof" })).toBeNull();
    expect(inside.getByRole("combobox", { name: "Roof" })).toHaveValue("gable");
    expect(inside.getByRole("textbox", { name: "Pitch" })).toHaveValue("35°");
    expect(drawnEaves(container).length).toBeGreaterThan(0);
    expect(inside.getByText(`${drawnEaves(container).length} proposed`)).toBeInTheDocument();
    expect(inside.getByRole("button", { name: "Lock the Eave faces" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("locks the proposed Eave faces as they are with the padlock, and unlocks them again", async () => {
    proposed();
    act(() => state().setMode("attic"));
    const { container } = render(<Editor />);
    const shown = drawnEaves(container);
    await userEvent.click(within(section()).getByRole("button", { name: "Lock the Eave faces" }));
    expect(roof().eaveWallFaceIds).toEqual(shown);
    expect(within(section()).getByText(`${shown.length} marked`)).toBeInTheDocument();
    await userEvent.click(within(section()).getByRole("button", { name: "Unlock the Eave faces" }));
    expect(roof().eaveWallFaceIds).toBeUndefined();
    expect(within(section()).getByText(`${shown.length} proposed`)).toBeInTheDocument();
  });

  it("locks the Eave faces when the Eave face tool picks one", () => {
    proposed();
    act(() => {
      state().setMode("attic");
      state().setTool("eave");
    });
    const { container } = render(<Editor />);
    const face = plan().wallFaces.find((f) => f.a.x === f.b.x && !drawnEaves(container).includes(f.id))!.id;
    click(midpoint(face));
    expect(roof().eaveWallFaceIds).toContain(face);
    expect(within(section()).getByRole("button", { name: "Unlock the Eave faces" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("offers a default roof to a top Level whose walls propose none", async () => {
    // A Level with no Wall faces yet: nothing to put a roof on.
    const { roof: _roof, ...bare } = sample.plan.levels[0]!;
    act(() =>
      state().commitPlan({
        ...sample.plan,
        levels: [bare],
        wallFaces: [],
        walls: [],
        openings: [],
        devices: [],
        roomDividers: [],
        atticAreas: [],
      }),
    );
    act(() => state().setMode("attic"));
    render(<Editor />);
    await userEvent.click(within(section()).getByRole("button", { name: "Add roof" }));
    expect(roof()).toEqual({ kind: "gable", pitchDegrees: 35, kneeWallMm: 300 });
  });

  it("is not shown on a Level below the top one", () => {
    act(() =>
      state().commitPlan(
        applyEdit(plan(), {
          type: "addLevel",
          level: { name: "Upper", elevationMm: 5000, ceilingHeightMm: 2500 },
        }),
      ),
    );
    act(() => state().setActiveLevel("level-1"));
    render(<Editor />);
    expect(screen.queryByText("Roof and attic")).toBeNull();
  });
});

describe("roof has no eaves Warning", () => {
  it("lists as its own kind with the attic named, and its row opens Attic mode with the Eave face tool armed", async () => {
    act(() => state().commitPlan(withoutEaves(plan())));
    render(<Editor />);
    // The attic Warning counts on the Floor / Attic toggle of the other view.
    await userEvent.click(screen.getByRole("button", { name: /^Warnings \(\d+\)$/ }));
    const list = screen.getByRole("dialog", { name: /^Warnings/ });
    expect(within(list).getByRole("region", { name: "Roof has no eaves" })).toHaveTextContent(/attic/);
    await userEvent.click(within(list).getByRole("button", { name: /Roof has no eaves/ }));
    expect(state().mode).toBe("attic");
    expect(state().tool).toBe("eave");

    // Marking a face clears it.
    click(midpoint(gableFace()));
    expect(plan().levels[0]!.roof!.eaveWallFaceIds).toHaveLength(1);
  });
});
