import { applyEdit, createMemoryFolder, createProject, type Plan, type Project } from "@wirepath/engine";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { useGlobalKeys } from "../keymap/useGlobalKeys.ts";
import { sessionStore } from "../session/store.ts";
import { MergeRoomsDialog } from "./MergeRoomsDialog.tsx";

const p = (x: number, y: number) => ({ x, y });

/**
 * A 6 x 4 m room split by a Room divider at x = 4000: Kitchen (space-2, 4 x 4 m) and Kitchen 2
 * (space-3, 2 x 4 m), with one ceiling light in Kitchen 2.
 */
let project: Project;
beforeAll(async () => {
  project = await createProject(createMemoryFolder(), { name: "House" });
  project.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
  const corners = [p(0, 0), p(6000, 0), p(6000, 4000), p(0, 4000)];
  const split = applyEdit(project.plan, {
    type: "batch",
    edits: [
      {
        type: "addWallFaces",
        levelId: "level-1",
        faces: corners.map((a, i) => ({ a, b: corners[(i + 1) % 4]! })),
      },
      { type: "addRoom", levelId: "level-1", point: p(1000, 1000), name: "Kitchen", roomType: "kitchen" },
      { type: "addRoomDivider", levelId: "level-1", polyline: [p(4000, 0), p(4000, 4000)] },
    ],
  });
  // Devices have no edit yet (the device ticket adds them): the fixture puts one in directly.
  const type = split.catalog.deviceTypes[0]!.id;
  project.setPlan({
    ...split,
    devices: [{ id: "device-1", type, spaceId: "space-3", mount: "ceiling", position: p(5000, 2000) }],
  });
});

const state = () => sessionStore.getState();
const roomNames = (plan: Plan | null) => plan!.spaces.filter((s) => s.kind === "room").map((s) => s.name);

function Editor() {
  useGlobalKeys();
  return <MergeRoomsDialog />;
}

beforeEach(() => {
  state().closeProject();
  state().openProject(project);
  state().select([{ kind: "divider", id: "room-divider-1" }]);
});

describe("deleting a Room divider between two rooms", () => {
  it("asks which room to keep, the larger one first, and how many devices move", async () => {
    render(<Editor />);
    await userEvent.keyboard("{Delete}");

    const dialog = screen.getByRole("alertdialog", { name: "Merge Kitchen and Kitchen 2?" });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /^Kitchen,/ })).toBeChecked();
    expect(screen.getByText("1 device moves to Kitchen")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("radio", { name: /^Kitchen 2,/ }));
    expect(screen.getByText("No devices move")).toBeInTheDocument();
  });

  it("merges into the room chosen, as one undo step", async () => {
    render(<Editor />);
    await userEvent.keyboard("{Delete}");
    await userEvent.click(screen.getByRole("button", { name: "Merge" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(roomNames(state().plan)).toEqual(["Kitchen"]);
    expect(state().plan!.devices[0]!.spaceId).toBe("space-2");
    act(() => state().undo());
    expect(state().plan).toBe(project.plan);
  });

  it("cancel, or Esc, leaves the Plan unchanged and adds no undo step", async () => {
    render(<Editor />);
    await userEvent.keyboard("{Delete}");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(state().plan).toBe(project.plan);
    expect(state().canUndo).toBe(false);

    await userEvent.keyboard("{Delete}");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(state().plan).toBe(project.plan);
    expect(state().canUndo).toBe(false);
  });
});
