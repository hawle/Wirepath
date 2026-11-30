import { applyEdit, createMemoryFolder, createProjectFromSample } from "@wirepath/engine";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionStore } from "../session/store.ts";
import { SnapshotsPopover } from "./SnapshotsPopover.tsx";

const state = () => sessionStore.getState();
const setUnit = (lengthUnit: "mm" | "cm" | "m") =>
  act(() =>
    state().commitPlan(applyEdit(state().plan!, { type: "setPreferences", preferences: { lengthUnit } })),
  );

beforeEach(async () => {
  state().closeProject();
  state().openProject(await createProjectFromSample(createMemoryFolder()), {
    storage: { kind: "zip", flush: async () => {} },
  });
});
afterEach(() => vi.restoreAllMocks());

const open = async () => {
  render(<SnapshotsPopover />);
  await userEvent.click(screen.getByRole("button", { name: "Snapshots" }));
  return screen.getByRole("dialog", { name: "Snapshots" });
};
const nameField = () => screen.getByRole("textbox", { name: "Snapshot name" });
const save = async (name?: string) => {
  if (name !== undefined) {
    await userEvent.clear(nameField());
    await userEvent.type(nameField(), name);
  }
  await userEvent.click(screen.getByRole("button", { name: "Save Snapshot" }));
};
const rows = () => screen.getAllByRole("listitem").map((li) => li.textContent ?? "");

describe("the Snapshots popover", () => {
  it("suggests v1 in a project without Snapshots and says there are none", async () => {
    const popover = await open();
    expect(nameField()).toHaveValue("v1");
    expect(popover).toHaveTextContent("No Snapshots yet");
  });

  it("saves the suggested name, lists it, and suggests the next one", async () => {
    await open();
    await save();
    expect(await screen.findByRole("listitem")).toHaveTextContent("v1");
    expect(nameField()).toHaveValue("v2");
  });

  it("lists newest first, each with its parent and a date", async () => {
    await open();
    await save();
    await screen.findByRole("listitem");
    await save();
    await vi.waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(2));
    const [newest, oldest] = rows();
    expect(newest).toMatch(/^v2 ← v1/);
    expect(newest).toMatch(/\d{4}/);
    expect(oldest).toMatch(/^v1/);
    expect(oldest).not.toContain("←");
  });

  it("marks the source Snapshot, and says 'changed since' after an edit", async () => {
    await open();
    await save();
    const item = await screen.findByRole("listitem");
    expect(item).toHaveTextContent("working state from here");
    expect(item).not.toHaveTextContent("changed since");
    setUnit("cm");
    expect(await screen.findByRole("listitem")).toHaveTextContent("working state from here, changed since");
  });

  it("keeps a Snapshot taken after an edit, and the undo stack, intact", async () => {
    setUnit("cm");
    await open();
    await save();
    await screen.findByRole("listitem");
    expect(state().canUndo).toBe(true);
  });

  it("explains when the name is empty", async () => {
    await open();
    await save("{Backspace}");
    expect(await screen.findByRole("alert")).toHaveTextContent("Give the Snapshot a name.");
  });

  describe("restoring", () => {
    const withTwoSnapshots = async () => {
      await open();
      await save();
      await screen.findByRole("listitem");
      setUnit("cm");
      await save();
      await vi.waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(2));
      setUnit("m");
    };

    it("asks first, naming where the current work is kept; declining changes nothing", async () => {
      await withTwoSnapshots();
      const ask = vi.spyOn(window, "confirm").mockReturnValue(false);
      await userEvent.click(screen.getByRole("button", { name: "Restore v1" }));
      expect(ask).toHaveBeenCalledTimes(1);
      expect(ask.mock.calls[0]![0]).toContain("Before restoring v1");
      expect(state().plan!.preferences.lengthUnit).toBe("m");
      expect(state().canUndo).toBe(true);
    });

    it("replaces the Working state, clears undo, keeps the work, and moves the marker", async () => {
      await withTwoSnapshots();
      vi.spyOn(window, "confirm").mockReturnValue(true);
      await userEvent.click(screen.getByRole("button", { name: "Restore v1" }));
      await vi.waitFor(() => expect(state().plan!.preferences.lengthUnit).toBe("mm"));
      expect(state().canUndo).toBe(false);
      await vi.waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(3));
      expect(rows()[0]).toMatch(/^Before restoring v1/);
      const v1 = screen.getByRole("button", { name: "Restore v1" }).closest("li")!;
      expect(within(v1).getByText(/working state from here/)).toBeInTheDocument();
    });
  });
});
